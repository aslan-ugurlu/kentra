"""Hybrid, key-less data layer.

1. Live: Open-Meteo Historical Weather API (climate of the last full year) and
   Open-Meteo Elevation API (5-point DEM stencil for slope).
2. Local pilot dataset (``pilot_data.json``): satellite-derived LST / NDVI /
   impervious profiles + climate normals for 10 Turkish districts.
3. Offline fallback: if the live API is unreachable, climate & elevation are
   taken from the nearest pilot profile and the source is reported as
   ``LOCAL_CACHED_DATASET``. If neither is available, fields stay ``None`` and
   the engine returns ``GRAY`` / ``DATA_MISSING`` — nothing is invented.
"""
from __future__ import annotations

import json
import math
import os
import threading
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Optional

import httpx

from engine import approx_climate_zone, slope_from_elevations
from models import AnalyzeRequest, SiteData

DATA_DIR = Path(__file__).resolve().parent
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"
NEIGHBOR_SPACING_M = 100.0

_state_lock = threading.Lock()
_state = {"last_data_source": None, "live_ok": None}
_live_cache: dict[tuple, Optional[dict]] = {}


def offline_forced() -> bool:
    return os.getenv("KENTRA_OFFLINE", "0").strip() in {"1", "true", "yes"}


def live_timeout() -> float:
    try:
        return float(os.getenv("KENTRA_LIVE_TIMEOUT", "6"))
    except ValueError:
        return 6.0


def get_state() -> dict:
    with _state_lock:
        return dict(_state)


def _set_state(**kw) -> None:
    with _state_lock:
        _state.update(kw)


@lru_cache(maxsize=1)
def load_pilot() -> dict:
    with open(DATA_DIR / "pilot_data.json", encoding="utf-8") as fh:
        return json.load(fh)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    rad = math.radians
    dlat, dlon = rad(lat2 - lat1), rad(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.sin(dlon / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(a))


def nearest_pilot(lat: float, lon: float) -> tuple[Optional[dict], Optional[float]]:
    data = load_pilot()
    best, best_d = None, None
    for d in data["districts"]:
        dist = haversine_km(lat, lon, d["lat"], d["lon"])
        if best_d is None or dist < best_d:
            best, best_d = d, dist
    if best is None or best_d > data["coverage_radius_km"]:
        return None, best_d
    return best, best_d


# --------------------------------------------------------------------------- #
# Live Open-Meteo
# --------------------------------------------------------------------------- #
def _neighbors(lat: float, lon: float, spacing_m: float = NEIGHBOR_SPACING_M) -> dict[str, tuple[float, float]]:
    dlat = spacing_m / 111_320.0
    dlon = spacing_m / (111_320.0 * math.cos(math.radians(lat)))
    return {
        "center": (lat, lon), "north": (lat + dlat, lon), "south": (lat - dlat, lon),
        "east": (lat, lon + dlon), "west": (lat, lon - dlon),
    }


def fetch_live_elevation(lat: float, lon: float, client: httpx.Client) -> Optional[dict]:
    pts = _neighbors(lat, lon)
    params = {
        "latitude": ",".join(f"{p[0]:.6f}" for p in pts.values()),
        "longitude": ",".join(f"{p[1]:.6f}" for p in pts.values()),
    }
    resp = client.get(ELEVATION_URL, params=params)
    resp.raise_for_status()
    elev = resp.json().get("elevation")
    if not elev or len(elev) != 5 or any(e is None for e in elev):
        return None
    named = dict(zip(pts.keys(), (float(e) for e in elev)))
    slope = slope_from_elevations(named["center"], named["north"], named["south"], named["east"], named["west"],
                                  NEIGHBOR_SPACING_M)
    return {"elevation_m": named["center"], "neighbors": named, "slope_pct": slope}


def fetch_live_climate(lat: float, lon: float, client: httpx.Client) -> Optional[dict]:
    year = date.today().year - 1
    params = {
        "latitude": f"{lat:.4f}", "longitude": f"{lon:.4f}",
        "start_date": f"{year}-01-01", "end_date": f"{year}-12-31",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration,shortwave_radiation_sum",
        "timezone": "auto",
    }
    resp = client.get(ARCHIVE_URL, params=params)
    resp.raise_for_status()
    daily = resp.json().get("daily") or {}
    days = daily.get("time") or []
    if len(days) < 300:
        return None

    def col(name):
        return daily.get(name) or []

    tmax, tmin = col("temperature_2m_max"), col("temperature_2m_min")
    precip, et0, rad = col("precipitation_sum"), col("et0_fao_evapotranspiration"), col("shortwave_radiation_sum")
    summer = [v for d, v in zip(days, tmax) if d[5:7] in {"06", "07", "08"} and v is not None]
    winter = [v for d, v in zip(days, tmin) if d[5:7] in {"12", "01", "02"} and v is not None]
    if not summer or not winter:
        return None
    rad_vals = [v for v in rad if v is not None]
    return {
        "year": year,
        "annual_precip_mm": round(sum(v for v in precip if v is not None), 1),
        "et0_annual_mm": round(sum(v for v in et0 if v is not None), 1),
        "summer_tmax_c": round(sum(summer) / len(summer), 2),
        "winter_min_c": round(sum(winter) / len(winter), 2),
        "solar_kwh_m2_day": round(sum(rad_vals) / len(rad_vals) / 3.6, 2) if rad_vals else None,
    }


def fetch_live(lat: float, lon: float) -> Optional[dict]:
    key = (round(lat, 3), round(lon, 3))
    if key in _live_cache:
        return _live_cache[key]
    try:
        with httpx.Client(timeout=live_timeout(), headers={"User-Agent": "KENTRA/1.0 (open-source)"}) as client:
            climate = fetch_live_climate(lat, lon, client)
            elevation = fetch_live_elevation(lat, lon, client)
        result = {"climate": climate, "elevation": elevation} if climate else None
        _set_state(live_ok=result is not None)
    except (httpx.HTTPError, ValueError, KeyError):
        result = None
        _set_state(live_ok=False)
    if result is not None:
        _live_cache[key] = result
    return result


# --------------------------------------------------------------------------- #
# Resolution
# --------------------------------------------------------------------------- #
def resolve_site_data(req: AnalyzeRequest) -> SiteData:
    site = SiteData(lat=req.lat, lon=req.lon)
    pilot, dist = nearest_pilot(req.lat, req.lon)

    live = None
    if not (req.force_offline or offline_forced()):
        live = fetch_live(req.lat, req.lon)

    # Satellite-derived surface metrics: pilot profile, then user overrides
    if pilot:
        site.pilot_id = pilot["id"]
        site.pilot_name = f"{pilot['city']} / {pilot['district']}"
        site.pilot_distance_km = round(dist, 2)
        site.climate_zone = pilot["climate_zone"]
        site.lst_summer_c = pilot["lst_summer_c"]
        site.rural_ref_c = pilot["rural_ref_c"]
        site.ndvi = pilot["ndvi"]
        site.impervious_pct = pilot["impervious_pct"]
        site.provenance["surface"] = f"PILOT_DATASET:{pilot['id']} (Landsat/Sentinel-based profile)"
    else:
        site.climate_zone = approx_climate_zone(req.lat, req.lon)
        site.notes.append("No pilot profile within coverage radius; climate zone approximated from coordinates.")
    if req.lst_summer_c is not None:
        site.lst_summer_c = req.lst_summer_c
        site.provenance["lst"] = "USER_INPUT"
    if req.ndvi is not None:
        site.ndvi = req.ndvi
        site.provenance["ndvi"] = "USER_INPUT"
    if req.impervious_pct is not None:
        site.impervious_pct = req.impervious_pct
        site.provenance["impervious"] = "USER_INPUT"

    # Climate + elevation: live first, pilot fallback
    if live and live.get("climate"):
        c = live["climate"]
        site.annual_precip_mm = c["annual_precip_mm"]
        site.et0_annual_mm = c["et0_annual_mm"]
        site.summer_tmax_c = c["summer_tmax_c"]
        site.winter_min_c = c["winter_min_c"]
        site.solar_kwh_m2_day = c["solar_kwh_m2_day"]
        site.data_source = "LIVE_OPEN_METEO"
        site.provenance["climate"] = f"LIVE_OPEN_METEO:archive {c['year']}"
    elif pilot:
        for f in ("annual_precip_mm", "et0_annual_mm", "summer_tmax_c", "winter_min_c", "solar_kwh_m2_day"):
            setattr(site, f, pilot[f])
        site.data_source = "LOCAL_CACHED_DATASET"
        site.provenance["climate"] = f"LOCAL_CACHED_DATASET:{pilot['id']} (climate normals)"
    else:
        site.data_source = "DATA_MISSING"

    if live and live.get("elevation"):
        e = live["elevation"]
        site.elevation_m = e["elevation_m"]
        site.neighbor_elevations_m = e["neighbors"]
        site.slope_pct = e["slope_pct"]
        site.provenance["elevation"] = "LIVE_OPEN_METEO:elevation (Copernicus DEM GLO-90)"
    elif pilot:
        site.elevation_m = pilot["elevation_m"]
        site.slope_pct = pilot["slope_pct"]
        site.provenance["elevation"] = f"LOCAL_CACHED_DATASET:{pilot['id']}"

    # Rural reference when only a user LST override is available
    if site.rural_ref_c is None and site.lst_summer_c is not None and site.summer_tmax_c is not None:
        site.rural_ref_c = round(site.summer_tmax_c + 6.0, 1)
        site.provenance["rural_ref"] = "ASSUMED: summer air Tmax + 6 °C (rural bare-surface LST proxy)"

    _set_state(last_data_source=site.data_source)
    return site

"""Hybrid, key-less data layer.

1. Live: Open-Meteo Historical Weather API (climate of the last full year) and
   Open-Meteo Elevation API (5-point DEM stencil for slope).
2. Local pilot dataset (``pilot_data.json``): *representative* district-scale
   LST / NDVI / impervious profiles (illustrative values compiled from ranges
   published in Landsat/Sentinel-based UHI studies — KENTRA does not download
   or process satellite imagery) + rounded long-term climate values.
3. Offline fallback: if the live API is unreachable, climate & elevation are
   taken from the nearest pilot profile and the source is reported as
   ``LOCAL_CACHED_DATASET``. If neither is available, fields stay ``None`` and
   the engine returns ``GRAY`` / ``DATA_MISSING`` — nothing is invented.
4. Integrity: daily Open-Meteo series are checked (dates, lengths, leap years,
   duplicates, order, coverage, NaN/inf, negative rainfall/ET0, Tmax < Tmin)
   before annual values are produced. Missing days are never treated as zero.
"""
from __future__ import annotations

import calendar
import json
import math
import os
import threading
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Optional

import httpx

from engine import approx_climate_zone, slope_from_elevations
from models import AnalyzeRequest, ClimateQuality, Reason, SiteData, VariableCoverage
from validation import check_number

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
# Source classes reported per field (SiteData.field_sources)
SRC_OPEN_METEO = "OPEN_METEO_HISTORICAL"
SRC_DEM = "OPEN_METEO_ELEVATION_DEM"
SRC_PILOT = "PILOT_REPRESENTATIVE"
SRC_USER = "USER_INPUT"
SRC_ASSUMED = "MODEL_ASSUMPTION"

# Daily variables → validation range key. Annual totals (precipitation, ET0) are sums:
# a single missing day makes the sum unknown, so they require 100 % valid days.
SUM_VARS = {"precipitation_sum": "daily_precip_mm", "et0_fao_evapotranspiration": "daily_et0_mm"}
TEMP_VARS = {"temperature_2m_max": "daily_tmax_c", "temperature_2m_min": "daily_tmin_c"}
OPTIONAL_VARS = {"shortwave_radiation_sum": "daily_shortwave_mj_m2"}
ALL_VARS = {**SUM_VARS, **TEMP_VARS, **OPTIONAL_VARS}
SUMMER_MONTHS = {6, 7, 8}
WINTER_MONTHS = {12, 1, 2}


class LiveDataError(Exception):
    """A live API answered, but its data failed the integrity checks."""

    def __init__(self, code: str, detail: str = "", quality: Optional[ClimateQuality] = None):
        self.code = code
        self.detail = detail
        self.quality = quality
        super().__init__(f"{code}: {detail}" if detail else code)


def _neighbors(lat: float, lon: float, spacing_m: float = NEIGHBOR_SPACING_M) -> dict[str, tuple[float, float]]:
    dlat = spacing_m / 111_320.0
    dlon = spacing_m / (111_320.0 * math.cos(math.radians(lat)))
    return {
        "center": (lat, lon), "north": (lat + dlat, lon), "south": (lat - dlat, lon),
        "east": (lat, lon + dlon), "west": (lat, lon - dlon),
    }


def parse_elevation_payload(payload: object) -> dict:
    """Validate an Elevation API body: exactly five finite, plausible elevations."""
    if not isinstance(payload, dict):
        raise LiveDataError("MALFORMED_RESPONSE", "elevation body is not a JSON object")
    elev = payload.get("elevation")
    if not isinstance(elev, list) or len(elev) != 5:
        n = len(elev) if isinstance(elev, list) else 0
        raise LiveDataError("INVALID_ELEVATION", f"expected 5 elevation values, got {n}")
    bad = [(i, v, check_number("elevation_m", v)) for i, v in enumerate(elev)]
    bad = [b for b in bad if b[2]]
    if bad:
        raise LiveDataError("INVALID_ELEVATION", "; ".join(f"point {i}: {v!r} ({why})" for i, v, why in bad))
    named = dict(zip(("center", "north", "south", "east", "west"), (float(e) for e in elev)))
    slope = slope_from_elevations(named["center"], named["north"], named["south"], named["east"], named["west"],
                                  NEIGHBOR_SPACING_M)
    return {"elevation_m": named["center"], "neighbors": named, "slope_pct": slope}


def fetch_live_elevation(lat: float, lon: float, client: httpx.Client) -> dict:
    pts = _neighbors(lat, lon)
    params = {
        "latitude": ",".join(f"{p[0]:.6f}" for p in pts.values()),
        "longitude": ",".join(f"{p[1]:.6f}" for p in pts.values()),
    }
    resp = client.get(ELEVATION_URL, params=params)
    resp.raise_for_status()
    return parse_elevation_payload(resp.json())


def assess_daily_series(daily: object, year: int) -> tuple[ClimateQuality, dict[str, dict[date, float]]]:
    """Integrity check of Open-Meteo ``daily`` arrays for one calendar year.

    Returns the quality report and, per variable, the valid values keyed by date
    (only for variables whose array is aligned with the date array).
    """
    expected = 366 if calendar.isleap(year) else 365
    first, last = date(year, 1, 1), date(year, 12, 31)
    q = ClimateQuality(source="Open-Meteo Historical Weather API (archive)",
                       period=f"{year}-01-01/{year}-12-31", year=year, leap_year=calendar.isleap(year),
                       expected_days=expected, received_dates=0, valid_unique_dates=0, missing_dates=expected,
                       duplicate_dates=0, invalid_dates=0, out_of_period_dates=0, unordered=False)
    reasons: list[str] = []
    if not isinstance(daily, dict):
        q.rejection_reasons = ["MALFORMED_RESPONSE"]
        return q, {}
    times = daily.get("time")
    times = times if isinstance(times, list) else []
    q.received_dates = len(times)

    parsed: list[Optional[date]] = []
    for t in times:
        try:
            parsed.append(date.fromisoformat(t) if isinstance(t, str) else None)
        except ValueError:
            parsed.append(None)
    q.invalid_dates = sum(d is None for d in parsed)
    q.out_of_period_dates = sum(1 for d in parsed if d is not None and not (first <= d <= last))
    seen: set[date] = set()
    first_index: dict[date, int] = {}
    prev: Optional[date] = None
    for i, d in enumerate(parsed):
        if d is None:
            continue
        if d in seen:
            q.duplicate_dates += 1
        else:
            seen.add(d)
            if first <= d <= last:
                first_index[d] = i
        if prev is not None and d <= prev:
            q.unordered = True
        prev = d
    q.valid_unique_dates = len(first_index)
    q.missing_dates = expected - len(first_index)

    if not times:
        reasons.append("EMPTY_SERIES")
    if q.invalid_dates:
        reasons.append("INVALID_DATES")
    if q.out_of_period_dates:
        reasons.append("OUT_OF_PERIOD_DATES")
    if q.duplicate_dates:
        reasons.append("DUPLICATE_DATES")
    if q.unordered:
        reasons.append("UNORDERED_DATES")
    if q.missing_dates and times:
        reasons.append("MISSING_DATES")

    values: dict[str, dict[date, float]] = {}
    for var, key in ALL_VARS.items():
        arr = daily.get(var)
        if not isinstance(arr, list) or len(arr) != len(times):
            q.length_mismatch[var] = len(arr) if isinstance(arr, list) else -1
            q.coverage[var] = VariableCoverage(received=max(q.length_mismatch[var], 0), valid_days=0,
                                               missing_days=expected, invalid_values=0, coverage_pct=0.0)
            if var not in OPTIONAL_VARS:
                reasons.append(f"LENGTH_MISMATCH:{var}")
            continue
        good: dict[date, float] = {}
        n_missing = n_invalid = 0
        for d, i in first_index.items():
            v = arr[i]
            why = check_number(var, v, range_key=key)
            if why == "MISSING":
                n_missing += 1
            elif why:
                n_invalid += 1
            else:
                good[d] = float(v)
        values[var] = good
        q.coverage[var] = VariableCoverage(received=len(arr), valid_days=len(good),
                                           missing_days=n_missing + q.missing_dates, invalid_values=n_invalid,
                                           coverage_pct=round(100.0 * len(good) / expected, 2))

    # Physical consistency: daily maximum must not be below the daily minimum
    tmax, tmin = values.get("temperature_2m_max", {}), values.get("temperature_2m_min", {})
    bad_days = [d for d in tmax if d in tmin and tmax[d] < tmin[d]]
    q.tmax_below_tmin_days = len(bad_days)
    if bad_days:
        reasons.append("TMAX_BELOW_TMIN")

    for var in SUM_VARS:
        cov = q.coverage[var]
        if var not in q.length_mismatch and cov.valid_days < expected:
            reasons.append(f"INCOMPLETE:{var}")
    for var, months in (("temperature_2m_max", SUMMER_MONTHS), ("temperature_2m_min", WINTER_MONTHS)):
        if var in q.length_mismatch:
            continue
        season = [first + timedelta(days=k) for k in range(expected)]
        season = [d for d in season if d.month in months]
        if any(d not in values[var] for d in season):
            reasons.append(f"INCOMPLETE_SEASON:{var}")

    q.rejection_reasons = list(dict.fromkeys(reasons))
    q.accepted = not q.rejection_reasons
    return q, values


def climate_from_daily(daily: object, year: int) -> dict:
    """Annual climate values from validated daily data, or ``LiveDataError``."""
    q, v = assess_daily_series(daily, year)
    if not q.accepted:
        raise LiveDataError("CLIMATE_DATA_REJECTED", ", ".join(q.rejection_reasons), q)
    precip, et0 = v["precipitation_sum"], v["et0_fao_evapotranspiration"]
    summer = [x for d, x in v["temperature_2m_max"].items() if d.month in SUMMER_MONTHS]
    winter = [x for d, x in v["temperature_2m_min"].items() if d.month in WINTER_MONTHS]
    rad = list(v.get("shortwave_radiation_sum", {}).values())
    et0_total = sum(et0.values())
    if et0_total <= 0:
        raise LiveDataError("CLIMATE_DATA_REJECTED", "annual ET0 is not positive", q)
    return {
        "year": year,
        "annual_precip_mm": round(sum(precip.values()), 1),
        "et0_annual_mm": round(et0_total, 1),
        "summer_tmax_c": round(sum(summer) / len(summer), 2),
        "winter_min_c": round(sum(winter) / len(winter), 2),
        # optional, not used by the model; mean of the valid days (coverage is reported)
        "solar_kwh_m2_day": round(sum(rad) / len(rad) / 3.6, 2) if rad else None,
        "quality": q,
    }


def fetch_live_climate(lat: float, lon: float, client: httpx.Client, year: Optional[int] = None) -> dict:
    """Last complete calendar year from the Open-Meteo archive (a single year, not a climate normal)."""
    year = year or date.today().year - 1
    params = {
        "latitude": f"{lat:.4f}", "longitude": f"{lon:.4f}",
        "start_date": f"{year}-01-01", "end_date": f"{year}-12-31",
        "daily": ",".join(ALL_VARS),
        "timezone": "auto",
    }
    resp = client.get(ARCHIVE_URL, params=params)
    resp.raise_for_status()
    body = resp.json()
    if not isinstance(body, dict):
        raise LiveDataError("MALFORMED_RESPONSE", "archive body is not a JSON object")
    return climate_from_daily(body.get("daily"), year)


def fetch_live(lat: float, lon: float) -> Optional[dict]:
    """Live climate + elevation. Returns ``None`` only when the API is unreachable.

    Otherwise ``{"climate": dict|None, "elevation": dict|None, "errors": {part: LiveDataError}}``.
    Only fully valid results are cached.
    """
    key = (round(lat, 3), round(lon, 3))
    if key in _live_cache:
        return _live_cache[key]
    result: dict = {"climate": None, "elevation": None, "errors": {}}
    reached = False
    with httpx.Client(timeout=live_timeout(), headers={"User-Agent": "KENTRA/1.0 (open-source)"}) as client:
        for part, fn in (("climate", fetch_live_climate), ("elevation", fetch_live_elevation)):
            try:
                result[part] = fn(lat, lon, client)
                reached = True
            except LiveDataError as exc:
                result["errors"][part] = exc
                reached = True
            except (httpx.HTTPError, ValueError, KeyError, TypeError):
                result["errors"][part] = LiveDataError("UNAVAILABLE", f"{part} request failed")
    _set_state(live_ok=result["climate"] is not None)
    if not reached:
        return None
    if result["climate"] is not None and result["elevation"] is not None:
        _live_cache[key] = result
    return result


# --------------------------------------------------------------------------- #
# Resolution
# --------------------------------------------------------------------------- #
PILOT_SURFACE = ("lst_summer_c", "rural_ref_c", "ndvi", "impervious_pct")
PILOT_CLIMATE = ("annual_precip_mm", "et0_annual_mm", "summer_tmax_c", "winter_min_c", "solar_kwh_m2_day")
PILOT_TERRAIN = ("elevation_m", "slope_pct")


def _issue(code: str, tr: str, en: str) -> Reason:
    return Reason(code=code, tr=tr, en=en)


def _valid_pilot_values(pilot: dict, fields: tuple[str, ...]) -> tuple[dict, list[str]]:
    ok, bad = {}, []
    for f in fields:
        v = pilot.get(f)
        if check_number(f, v):
            bad.append(f)
        else:
            ok[f] = float(v)
    return ok, bad


def _coverage_text(q: Optional[ClimateQuality]) -> str:
    if q is None:
        return ""
    return ", ".join(f"{k} {c.coverage_pct:.1f}%" for k, c in q.coverage.items())


def resolve_site_data(req: AnalyzeRequest) -> SiteData:
    site = SiteData(lat=req.lat, lon=req.lon)
    pilot, dist = nearest_pilot(req.lat, req.lon)
    fs = site.field_sources

    live = None
    live_requested = not (req.force_offline or offline_forced())
    if live_requested:
        live = fetch_live(req.lat, req.lon)
        if live is None:
            site.data_issues.append(_issue(
                "LIVE_API_UNAVAILABLE", "Open-Meteo canlı API'sine ulaşılamadı; yerel veri seti kullanılıyor (varsa).",
                "The live Open-Meteo API could not be reached; the local dataset is used (if available)."))

    # ---- Surface metrics: representative pilot profile, then engineer overrides ------------
    if pilot:
        surface, bad = _valid_pilot_values(pilot, PILOT_SURFACE)
        site.pilot_id = pilot["id"]
        site.pilot_name = f"{pilot['city']} / {pilot['district']}"
        site.pilot_distance_km = round(dist, 2)
        site.climate_zone = pilot["climate_zone"]
        for f, v in surface.items():
            setattr(site, f, v)
            fs[f] = SRC_PILOT
        site.provenance["surface"] = (f"PILOT_DATASET:{pilot['id']} (representative district profile; illustrative "
                                      "values from published Landsat/Sentinel UHI study ranges — not a satellite retrieval)")
        if bad:
            site.data_issues.append(_issue(
                "PILOT_VALUE_INVALID", f"Pilot profilinde geçersiz değer(ler): {', '.join(bad)}; kullanılmadı.",
                f"Invalid value(s) in the pilot profile: {', '.join(bad)}; not used."))
    else:
        site.climate_zone = approx_climate_zone(req.lat, req.lon)
        site.notes.append("No pilot profile within coverage radius; climate zone approximated from coordinates.")
        near = f"{dist:.0f} km" if dist is not None else "—"
        site.data_issues.append(_issue(
            "NO_PILOT_PROFILE",
            f"Kapsama yarıçapında pilot profil yok (en yakın profil {near}); LST/NDVI bilinmiyor, iklim bölgesi koordinattan yaklaşık belirlendi.",
            f"No pilot profile within the coverage radius (nearest {near}); LST/NDVI unknown, climate zone approximated from coordinates."))
    for f, src_key in (("lst_summer_c", "lst"), ("ndvi", "ndvi"), ("impervious_pct", "impervious")):
        v = getattr(req, f)
        if v is not None:
            setattr(site, f, v)
            site.provenance[src_key] = "USER_INPUT"
            fs[f] = SRC_USER
    if pilot and any(fs.get(f) == SRC_PILOT for f in ("lst_summer_c", "ndvi", "impervious_pct")):
        site.data_issues.append(_issue(
            "PILOT_PROFILE_REPRESENTATIVE",
            f"Yüzey metrikleri (LST, NDVI, geçirimsiz yüzey) '{site.pilot_name}' pilot profilinden alındı; profil "
            f"merkezi seçilen noktaya {site.pilot_distance_km:.1f} km uzaklıkta. Bunlar ilçe ölçeğinde temsili "
            "değerlerdir, noktaya özgü uydu ölçümü değildir. Noktadaki gerçek koşullar farklı olabilir ve profil "
            "merkezinden uzaklaştıkça temsil gücü azalır; 25 km kapsama yarıçapı doğrulanmış bir güvenilirlik eşiği değildir.",
            f"Surface metrics (LST, NDVI, impervious share) come from the '{site.pilot_name}' pilot profile, whose "
            f"centre is {site.pilot_distance_km:.1f} km from the selected point. They are representative "
            "district-scale values, not a point-specific satellite measurement. Actual conditions at the point may "
            "differ and representativeness decreases with distance; the 25 km coverage radius is not a validated "
            "reliability threshold."))

    # ---- Climate: live (validated) first, pilot fallback -----------------------------------
    climate_err = (live or {}).get("errors", {}).get("climate")
    if live and live.get("climate"):
        c = live["climate"]
        for f in PILOT_CLIMATE:
            setattr(site, f, c[f])
            if c[f] is not None:
                fs[f] = SRC_OPEN_METEO
        site.climate_quality = c["quality"]
        site.climate_period = f"{c['year']} calendar year (single year — not a long-term climate normal)"
        site.data_source = "LIVE_OPEN_METEO"
        site.provenance["climate"] = f"LIVE_OPEN_METEO:archive {c['year']} (single calendar year)"
    else:
        if climate_err is not None and climate_err.code != "UNAVAILABLE":
            site.climate_quality = climate_err.quality
            cov = _coverage_text(climate_err.quality)
            site.data_issues.append(_issue(
                "LIVE_CLIMATE_REJECTED",
                f"Open-Meteo iklim verisi bütünlük kontrolünden geçmedi ({climate_err.detail}"
                f"{'; kapsama: ' + cov if cov else ''}). Eksik günler sıfır kabul edilmedi; yıllık toplam üretilmedi.",
                f"Open-Meteo climate data failed the integrity check ({climate_err.detail}"
                f"{'; coverage: ' + cov if cov else ''}). Missing days were not treated as zero; no annual total was produced."))
        pilot_climate, bad = _valid_pilot_values(pilot, PILOT_CLIMATE) if pilot else ({}, [])
        required_ok = pilot and all(f in pilot_climate for f in PILOT_CLIMATE if f != "solar_kwh_m2_day")
        if required_ok:
            for f, v in pilot_climate.items():
                setattr(site, f, v)
                fs[f] = SRC_PILOT
            site.data_source = "LOCAL_CACHED_DATASET"
            site.climate_period = "pilot dataset: rounded representative long-term values (not station-verified)"
            site.provenance["climate"] = f"LOCAL_CACHED_DATASET:{pilot['id']} (rounded representative long-term values)"
            if climate_err is not None:
                site.data_issues.append(_issue(
                    "CLIMATE_FALLBACK_LOCAL",
                    f"İklim değerleri için yerel pilot veri setine ({site.pilot_name}) güvenli şekilde dönüldü.",
                    f"Climate values safely fell back to the local pilot dataset ({site.pilot_name})."))
        else:
            site.data_source = "DATA_MISSING"
            if pilot and bad:
                site.data_issues.append(_issue(
                    "PILOT_CLIMATE_INVALID", f"Yerel pilot iklim verisi geçersiz ({', '.join(bad)}); kullanılmadı.",
                    f"Local pilot climate data are invalid ({', '.join(bad)}); not used."))
            site.data_issues.append(_issue(
                "NO_VALID_CLIMATE", "Geçerli iklim verisi yok (canlı veri geçersiz/erişilemez ve yerel veri yetersiz).",
                "No valid climate data (live data invalid/unreachable and local data insufficient)."))

    # ---- Elevation & slope: live (validated) first, pilot fallback ------------------------
    elev_err = (live or {}).get("errors", {}).get("elevation")
    if live and live.get("elevation"):
        e = live["elevation"]
        site.elevation_m = e["elevation_m"]
        site.neighbor_elevations_m = e["neighbors"]
        site.slope_pct = e["slope_pct"]
        fs["elevation_m"] = fs["slope_pct"] = SRC_DEM
        site.provenance["elevation"] = "LIVE_OPEN_METEO:elevation (Copernicus DEM GLO-90)"
    else:
        if elev_err is not None and elev_err.code != "UNAVAILABLE":
            site.data_issues.append(_issue(
                "LIVE_ELEVATION_REJECTED", f"Yükselti API yanıtı geçersiz ({elev_err.detail}); kullanılmadı.",
                f"Elevation API response invalid ({elev_err.detail}); not used."))
        if pilot:
            terrain, _ = _valid_pilot_values(pilot, PILOT_TERRAIN)
            for f, v in terrain.items():
                setattr(site, f, v)
                fs[f] = SRC_PILOT
            site.provenance["elevation"] = f"LOCAL_CACHED_DATASET:{pilot['id']}"

    # ---- Rural reference when only a user LST override is available -----------------------
    if site.rural_ref_c is None and site.lst_summer_c is not None and site.summer_tmax_c is not None:
        site.rural_ref_c = round(site.summer_tmax_c + 6.0, 1)
        fs["rural_ref_c"] = SRC_ASSUMED
        site.provenance["rural_ref"] = "ASSUMED: summer air Tmax + 6 °C (rural bare-surface LST proxy)"
        site.data_issues.append(_issue(
            "RURAL_REF_ASSUMED",
            f"Kırsal referans yüzey sıcaklığı ölçülmedi; model varsayımıyla hesaplandı (yaz Tmax + 6 °C = {site.rural_ref_c} °C).",
            f"The rural reference surface temperature was not measured; it is a model assumption (summer Tmax + 6 °C = {site.rural_ref_c} °C)."))

    _set_state(last_data_source=site.data_source)
    return site

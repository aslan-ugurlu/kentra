"""KENTRA scientific model & decision engine.

All functions in this module are pure (no network / disk I/O apart from loading
the bundled species database) so that they can be unit-tested deterministically.

The model is a transparent *screening* model. Every coefficient is listed in
``ASSUMPTIONS`` and surfaced to the user in Engineer mode.
"""
from __future__ import annotations

import json
import math
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Iterable, Optional

import numpy as np

from models import (
    AnalyzeRequest,
    AnalyzeResponse,
    CompareItem,
    CompareResponse,
    CompareResultItem,
    CoreMetrics,
    MixItem,
    PlantingPlan,
    PublicSummary,
    Reason,
    ScenarioOutcome,
    SiteData,
    SpeciesFactors,
    SpeciesScore,
    TimelinePoint,
    Verdict,
)
from validation import InvalidInputError, find_non_finite, require_finite, require_number, site_issues

DATA_DIR = Path(__file__).resolve().parent

TR_BOUNDS = {"lat_min": 35.8, "lat_max": 42.2, "lon_min": 25.6, "lon_max": 44.9}

# --------------------------------------------------------------------------- #
# Model coefficients (documented, surfaced in Engineer mode)
# --------------------------------------------------------------------------- #
IRRIGATION_RELIEF = {"none": 1.0, "limited": 0.75, "regular": 0.35}
IRRIGATION_WATER_MM = {"none": 0.0, "limited": 150.0, "regular": 500.0}
IRRIGATION_SUPPLY_LEVEL = {"none": 0, "limited": 1, "regular": 3}
IRRIGATION_NEED_LEVEL = {"none": 0, "low": 1, "medium": 2, "high": 3}
IRRIGATION_GAP_FACTOR = {0: 1.0, 1: 0.75, 2: 0.45, 3: 0.2}
ESTABLISHMENT_PENALTY = {"none": 0.30, "limited": 0.10, "regular": 0.03}
PLANTING_DENSITY = {"none": 1.5, "limited": 2.5, "regular": 3.0}  # saplings / m²
PLANTED_FRACTION = {"park": 0.5, "okul_bahcesi": 0.3, "refuj": 0.7, "bos_arsa": 0.65, "kampus": 0.4}
DEFAULT_IMPERVIOUS = {"park": 60, "okul_bahcesi": 75, "refuj": 90, "bos_arsa": 45, "kampus": 65}
BUILDING_INFLUENCE = {"park": 2.0, "okul_bahcesi": 1.2, "refuj": 3.0, "bos_arsa": 1.5, "kampus": 1.5}
SOIL_PREP_MULT = {"unknown": 1.3, "killi": 1.2, "kumlu": 1.1, "kirecli": 1.15, "kentsel_dolgu": 1.8}
LAYER_SHARES = {"canopy": 0.40, "sub_canopy": 0.35, "shrub": 0.25}
SURVIVAL_CURVE = [0.50, 0.78, 0.90, 0.96, 1.00]  # share of 5-yr mortality realised by year y
WATER_M3_PER_TREE_YEAR = {"none": 0.2, "low": 0.5, "medium": 1.2, "high": 3.0}  # summer supplementary demand

SOIL_PREP_TRY_M2 = 90.0
MULCH_TRY_M2 = 40.0
IRRIGATION_TRY_M2 = {"none": 0.0, "limited": 45.0, "regular": 140.0}
MAINTENANCE_TRY_M2_YEAR = 25.0
HOUSEHOLD_COOLING_KWH = 700.0  # annual AC electricity of a typical Turkish household
COOLING_SAVING_PER_C = 0.06  # 6 % cooling-energy saving per 1 °C air temp. drop
SLOPE_RED_PCT = 30.0
SLOPE_OK_PCT = 20.0
NDVI_ALREADY_GREEN = 0.6
GREEN_MIN_UHI = 50.0
GREEN_MIN_SURVIVAL = 0.75
RED_MAX_MORTALITY = 0.50
MIN_SPECIES_SCORE = 40.0

ASSUMPTIONS = [
    "UHI = 100·(0.35·ΔT/10 + 0.25·(LST−30)/20 + 0.20·(1−NDVI/0.6) + 0.20·impervious), each term clipped to [0,1].",
    "Water stress = 100·(0.5·(0.9−AI)/0.7 + 0.3·(Tmax−28)/14 + 0.2·(700−P)/500), AI = P/ET0 (UNEP aridity index).",
    "Conservative scenario: precipitation −30 %, summer Tmax +2 °C, ET0 +8 % (dry year / +2 °C climate stress test). "
    "It is a deterministic what-if scenario, not a statistical confidence interval.",
    "Slope from 5-point DEM stencil (centre + 4 neighbours at 100 m): slope = √(dz/dx² + dz/dy²)·100.",
    "Species score = weighted fit (drought 0.28, heat 0.14, rainfall 0.14, cold 0.16, slope 0.10, irrigation 0.18) × native × soil × invasive multipliers; a limiting factor f < 0.5 multiplies the score by (0.3 + 1.4·f) (Liebig penalty).",
    "Survival = (0.15 + 0.80·score/100) × (1 − establishment penalty[irrigation] × clip(WSI/70, 0.3, 1.3)).",
    "Planting density (saplings/m²): none 1.5, limited 2.5, regular 3.0 (Miyawaki-inspired, adapted to water availability).",
    "Canopy radius grows as r5·(y/5)^0.9; canopy cover = planted fraction × (1 − e^(−Σ crown area / planted area)).",
    "Surface cooling ΔLST = cover%/10 × 1.1 × cooling factor × (0.7 + 0.6·UHI/100), capped at 10 °C; air cooling = 0.25 × ΔLST.",
    "Carbon: annual uptake per tree = mature rate × min(1, (age/20)^1.3); conservative growth −20 %.",
    "Energy: affected floor area = site area × influence ratio; baseline cooling = clip(10 + 3·(Tmax−27), 5, 45) kWh/m²·yr; saving 6 % per °C air cooling.",
    "Household equivalent = 700 kWh/yr air-conditioning electricity.",
    "Supplementary water demand (m³/tree·yr, mature-ish year 5): none 0.2, low 0.5, medium 1.2, high 3.0, × (1 + WSI/100).",
    "Costs are indicative 2026 TL unit prices (sapling + soil preparation + mulch + irrigation + 5-year maintenance).",
    "All coefficients above (e.g. air/surface cooling 0.25, energy saving 0.06/°C, carbon growth exponent 1.3, "
    "maturity reference 20 yr, dry-year growth 0.8, UHI and species-fit weights) are model assumptions that still "
    "need scientific calibration against local field measurements.",
    "Invalid inputs (NaN, ±inf, negative rainfall, ET0 ≤ 0, values outside physical/model ranges) are rejected: "
    "the verdict becomes GRAY and no species mix, plan or simulation is produced.",
]

DISCLAIMER_TR = (
    "KENTRA bir ön eleme ve karar destek aracıdır; kesin saha mühendisliği garantisi vermez. "
    "Uygulama öncesinde toprak etüdü, altyapı taraması ve yerel orman mühendisliği görüşü alınmalıdır."
)
DISCLAIMER_EN = (
    "KENTRA is a pre-screening and decision-support tool; it does not provide a field-engineering guarantee. "
    "A soil survey, utility scan and local forestry expert review are required before implementation."
)

REQUIRED_FIELDS = (
    "lst_summer_c",
    "rural_ref_c",
    "ndvi",
    "annual_precip_mm",
    "summer_tmax_c",
    "winter_min_c",
    "et0_annual_mm",
    "slope_pct",
)


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #
def clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    """Clip a *finite* value to [lo, hi].

    NaN / ±inf are rejected instead of being turned into a valid-looking bound
    (``max(0, min(1, nan))`` used to return 1.0 and hid corrupt inputs).
    """
    if not math.isfinite(x):
        raise InvalidInputError("clamp", x, "NOT_FINITE")
    return max(lo, min(hi, x))


def r(x: float, nd: int = 2) -> float:
    return float(round(x, nd))


@lru_cache(maxsize=1)
def load_species_db() -> dict:
    with open(DATA_DIR / "species_db.json", encoding="utf-8") as fh:
        return json.load(fh)


def load_species() -> list[dict]:
    return load_species_db()["species"]


def in_turkey(lat: float, lon: float) -> bool:
    b = TR_BOUNDS
    return b["lat_min"] <= lat <= b["lat_max"] and b["lon_min"] <= lon <= b["lon_max"]


def approx_climate_zone(lat: float, lon: float) -> str:
    """Coarse lat/lon rule used only when no pilot profile is nearby."""
    if lon < 30.0 and lat > 40.2:
        return "marmara"
    if lat > 40.7 and lon >= 30.0:
        return "black_sea"
    if lon < 30.0 and lat <= 39.6:
        return "aegean"
    if lat < 37.6 and 29.0 <= lon < 36.6:
        return "mediterranean"
    if 36.6 <= lon < 42.5 and lat < 38.3:
        return "southeast_anatolia"
    if lon >= 38.5:
        return "east_anatolia"
    return "central_anatolia"


# --------------------------------------------------------------------------- #
# 1. Urban Heat Island score
# --------------------------------------------------------------------------- #
def uhi_score(lst_c: float, rural_ref_c: float, ndvi: float, impervious_pct: float) -> float:
    lst_c = require_number("lst_summer_c", lst_c)
    rural_ref_c = require_number("rural_ref_c", rural_ref_c)
    ndvi = require_number("ndvi", ndvi)
    impervious_pct = require_number("impervious_pct", impervious_pct)
    delta = lst_c - rural_ref_c
    s_delta = clamp(delta / 10.0)
    s_lst = clamp((lst_c - 30.0) / 20.0)
    s_veg = 1.0 - clamp(ndvi / 0.6)
    s_imp = clamp(impervious_pct / 100.0)
    return r(100.0 * (0.35 * s_delta + 0.25 * s_lst + 0.20 * s_veg + 0.20 * s_imp), 1)


# --------------------------------------------------------------------------- #
# 2. Drought / water stress
# --------------------------------------------------------------------------- #
def aridity_index(precip_mm: float, et0_mm: float) -> float:
    """UNEP aridity index P / ET0.

    Precipitation must be a finite value ≥ 0 and ET0 a finite value > 0; any
    other input raises ``InvalidInputError`` (it used to return 0.0 for
    ET0 = 0 and a negative index for negative rainfall).
    """
    precip_mm = require_number("annual_precip_mm", precip_mm)
    et0_mm = require_number("et0_annual_mm", et0_mm)
    return precip_mm / et0_mm


def aridity_class(ai: float) -> str:
    if ai < 0.05:
        return "hyper_arid"
    if ai < 0.20:
        return "arid"
    if ai < 0.50:
        return "semi_arid"
    if ai < 0.65:
        return "dry_sub_humid"
    return "humid"


def water_stress_index(precip_mm: float, tmax_c: float, et0_mm: float) -> float:
    tmax_c = require_finite("summer_tmax_c", tmax_c)  # may be the stress-test Tmax (+2 °C)
    ai = aridity_index(precip_mm, et0_mm)
    s_ai = clamp((0.9 - ai) / 0.7)
    s_t = clamp((tmax_c - 28.0) / 14.0)
    s_p = clamp((700.0 - precip_mm) / 500.0)
    return r(100.0 * (0.5 * s_ai + 0.3 * s_t + 0.2 * s_p), 1)


def stressed_climate(precip_mm: float, tmax_c: float, et0_mm: float) -> tuple[float, float, float]:
    """Dry year / +2 °C stress-test climate."""
    return precip_mm * 0.70, tmax_c + 2.0, et0_mm * 1.08


# --------------------------------------------------------------------------- #
# 3. Slope
# --------------------------------------------------------------------------- #
def slope_from_elevations(center: float, north: float, south: float, east: float, west: float,
                          spacing_m: float = 100.0) -> float:
    """Central-difference slope (%) from a 5-point stencil.

    ``center`` is kept in the signature for telemetry/symmetry; a pure central
    difference is less sensitive to single-cell DEM noise than one-sided terms.
    """
    for name, v in (("center", center), ("north", north), ("south", south), ("east", east), ("west", west)):
        require_number(f"elevation_{name}", v, range_key="elevation_m")
    if not (math.isfinite(spacing_m) and spacing_m > 0):
        raise InvalidInputError("spacing_m", spacing_m, "NOT_POSITIVE")
    dzdx = (east - west) / (2.0 * spacing_m)
    dzdy = (north - south) / (2.0 * spacing_m)
    return r(100.0 * math.hypot(dzdx, dzdy), 1)


def cold_need(winter_min_c: float) -> float:
    winter_min_c = require_number("winter_min_c", winter_min_c)
    return r(clamp(1.0 + (4.0 - winter_min_c) / 3.0, 1.0, 5.0), 2)


def heat_need(tmax_c: float) -> float:
    tmax_c = require_finite("summer_tmax_c", tmax_c)  # may be the stress-test Tmax (+2 °C)
    return r(1.0 + 4.0 * clamp((tmax_c - 26.0) / 16.0), 2)


# --------------------------------------------------------------------------- #
# 4. Species matching
# --------------------------------------------------------------------------- #
@dataclass
class ClimateContext:
    precip: float
    tmax: float
    et0: float
    water_stress: float
    cold_need: float
    slope: float
    soil: str
    irrigation: str
    climate_zone: str


def score_species(sp: dict, ctx: ClimateContext) -> tuple[float, float, SpeciesFactors]:
    """Return (score 0-100, survival 0-1, factor breakdown)."""
    eff_stress = ctx.water_stress * IRRIGATION_RELIEF[ctx.irrigation]
    need_d = 1.0 + 4.0 * eff_stress / 100.0
    f_d = clamp(1.0 - max(0.0, need_d - sp["drought_tolerance"]) / 2.5)

    need_h = heat_need(ctx.tmax)
    f_h = clamp(1.0 - max(0.0, need_h - sp["heat_tolerance"]) / 2.5)

    eff_rain = ctx.precip + IRRIGATION_WATER_MM[ctx.irrigation]
    min_rain = sp["min_rainfall_mm"]
    f_r = 1.0 if eff_rain >= min_rain else clamp(1.0 - 1.5 * (min_rain - eff_rain) / min_rain)

    f_c = clamp(1.0 - max(0.0, ctx.cold_need - sp["cold_tolerance"]) / 2.0)

    max_slope = sp["max_slope_pct"]
    f_s = 1.0 if ctx.slope <= max_slope else clamp(1.0 - (ctx.slope - max_slope) / max(max_slope, 1.0))

    gap = IRRIGATION_NEED_LEVEL[sp["irrigation_need"]] - IRRIGATION_SUPPLY_LEVEL[ctx.irrigation]
    f_i = IRRIGATION_GAP_FACTOR[max(0, min(3, gap))]

    base = 0.28 * f_d + 0.14 * f_h + 0.14 * f_r + 0.16 * f_c + 0.10 * f_s + 0.18 * f_i
    limiting = min(f_d, f_h, f_r, f_c, f_s, f_i)
    if limiting < 0.5:
        base *= 0.3 + 1.4 * limiting  # Liebig's law of the minimum (continuous at 0.5)

    native = 1.0 if ctx.climate_zone in sp["native_regions"] else 0.85
    soil = 1.0 if ctx.soil == "unknown" or ctx.soil in sp["soil_tolerance"] else 0.85
    invasive = 0.7 if sp.get("invasive") else 1.0

    score = clamp(100.0 * base * native * soil * invasive, 0.0, 100.0)
    penalty = ESTABLISHMENT_PENALTY[ctx.irrigation] * clamp(ctx.water_stress / 70.0, 0.3, 1.3)
    survival = clamp((0.15 + 0.80 * score / 100.0) * (1.0 - penalty), 0.0, 0.97)

    factors = SpeciesFactors(
        drought=r(f_d), heat=r(f_h), rainfall=r(f_r), cold=r(f_c), slope=r(f_s), irrigation=r(f_i),
        native_multiplier=native, soil_multiplier=soil, invasive_multiplier=invasive,
    )
    return r(score, 1), survival, factors


def build_contexts(site: SiteData, req: AnalyzeRequest) -> tuple[ClimateContext, ClimateContext]:
    soil = req.soil_type
    zone = site.climate_zone or approx_climate_zone(site.lat, site.lon)
    cn = cold_need(site.winter_min_c)
    nominal = ClimateContext(
        precip=site.annual_precip_mm, tmax=site.summer_tmax_c, et0=site.et0_annual_mm,
        water_stress=water_stress_index(site.annual_precip_mm, site.summer_tmax_c, site.et0_annual_mm),
        cold_need=cn, slope=site.slope_pct, soil=soil, irrigation=req.irrigation_access, climate_zone=zone,
    )
    p, t, e = stressed_climate(site.annual_precip_mm, site.summer_tmax_c, site.et0_annual_mm)
    conservative = ClimateContext(
        precip=p, tmax=t, et0=e, water_stress=water_stress_index(p, t, e),
        cold_need=cn, slope=site.slope_pct, soil=soil, irrigation=req.irrigation_access, climate_zone=zone,
    )
    return nominal, conservative


def rank_species(nominal: ClimateContext, conservative: ClimateContext,
                 mode: str) -> list[tuple[dict, SpeciesScore, float, float]]:
    """Score every species in both scenarios; returns list sorted by selected-mode score."""
    rows = []
    for sp in load_species():
        s_n, surv_n, f_n = score_species(sp, nominal)
        s_c, surv_c, f_c = score_species(sp, conservative)
        selected_factors = f_c if mode == "conservative" else f_n
        selected_score = s_c if mode == "conservative" else s_n
        excluded = None
        if sp.get("invasive"):
            excluded = "INVASIVE"  # never part of a default planting recommendation
        elif selected_score < MIN_SPECIES_SCORE:
            excluded = "LOW_SCORE"
        row = SpeciesScore(
            id=sp["id"], scientific_name=sp["scientific_name"], name_tr=sp["name_tr"], name_en=sp["name_en"],
            layer=sp["layer"], score_nominal=s_n, score_conservative=s_c,
            survival_nominal_pct=r(100 * surv_n, 1), survival_conservative_pct=r(100 * surv_c, 1),
            factors=selected_factors, invasive=bool(sp.get("invasive")), excluded_reason=excluded,
        )
        rows.append((sp, row, surv_n, surv_c))
    key = (lambda x: x[1].score_conservative) if mode == "conservative" else (lambda x: x[1].score_nominal)
    rows.sort(key=key, reverse=True)
    return rows


def select_mix(ranked: list[tuple[dict, SpeciesScore, float, float]], mode: str
               ) -> list[tuple[dict, SpeciesScore, float, float, float]]:
    """Pick the best eligible species per Miyawaki layer. Returns (sp, row, surv_n, surv_c, share).

    Only species without an ``excluded_reason`` are eligible. Invasive species are
    never re-admitted as a "last resort"; a layer without an eligible species is
    simply left empty and the shares of the remaining layers are renormalised
    proportionally to their default weights. An empty list means no species fits.
    """
    picks: dict[str, tuple] = {}
    for layer in LAYER_SHARES:
        candidates = [x for x in ranked if x[0]["layer"] == layer and x[1].excluded_reason is None
                      and not x[0].get("invasive")]
        if candidates:
            picks[layer] = candidates[0]
    if not picks:
        return []
    total = sum(LAYER_SHARES[layer] for layer in picks)
    return [(*picks[layer], LAYER_SHARES[layer] / total) for layer in LAYER_SHARES if layer in picks]


# --------------------------------------------------------------------------- #
# 5. Five-year simulation
# --------------------------------------------------------------------------- #
@dataclass
class SimResult:
    survival: np.ndarray  # shape (5,)
    alive: np.ndarray
    cover_pct: np.ndarray
    lst_drop: np.ndarray
    air_drop: np.ndarray
    co2_cum_t: np.ndarray
    energy_kwh: np.ndarray


def simulate(components: list[tuple[dict, float, float]], saplings: int, planted_area: float,
             planted_fraction: float, uhi: float, site_area: float, site_type: str, tmax: float,
             water_stress: float, conservative: bool) -> SimResult:
    """components: list of (species, share, five_year_survival)."""
    years = np.arange(1, 6, dtype=float)
    curve = np.array(SURVIVAL_CURVE)
    alive_total = np.zeros(5)
    crown_area = np.zeros(5)
    co2_annual = np.zeros(5)
    cooling_weight = 0.0
    growth_mult = 0.8 if conservative else 1.0
    for sp, share, s5 in components:
        n0 = saplings * share
        surv_y = 1.0 - (1.0 - s5) * curve
        alive = n0 * surv_y
        radius = sp["canopy_radius_5y_m"] * (years / 5.0) ** 0.9 * (0.9 if conservative else 1.0)
        crown_area += alive * math.pi * radius ** 2
        co2_annual += alive * sp["co2_kg_per_year_mature"] * np.minimum(1.0, (years / 20.0) ** 1.3) * growth_mult
        alive_total += alive
        cooling_weight += share * sp["cooling_factor"]
    survival = alive_total / max(saplings, 1)
    cover_frac = planted_fraction * (1.0 - np.exp(-crown_area / max(planted_area, 1.0)))
    cover_pct = 100.0 * cover_frac
    cf = cooling_weight * ((1.0 - 0.25 * water_stress / 100.0) if conservative else 1.0)
    lst_drop = np.minimum(10.0, cover_pct / 10.0 * 1.1 * cf * (0.7 + 0.6 * uhi / 100.0))
    air_drop = 0.25 * lst_drop
    co2_cum_t = np.cumsum(co2_annual) / 1000.0
    floor_area = site_area * BUILDING_INFLUENCE[site_type]
    baseline = clamp(10.0 + 3.0 * (tmax - 27.0), 5.0, 45.0)
    energy = floor_area * baseline * COOLING_SAVING_PER_C * air_drop
    return SimResult(survival, alive_total, cover_pct, lst_drop, air_drop, co2_cum_t, energy)


def water_demand_m3(components: list[tuple[dict, int]], water_stress: float) -> float:
    """Year-5 supplementary irrigation water demand of the surviving trees (m³/yr)."""
    return r(sum(WATER_M3_PER_TREE_YEAR[sp["irrigation_need"]] * n for sp, n in components) * (1 + water_stress / 100.0), 0)


def estimate_cost(saplings_by_species: Iterable[tuple[dict, int]], planted_area: float, site_area: float,
                  soil: str, irrigation: str) -> tuple[float, dict[str, float]]:
    saplings = sum(sp["unit_cost_try"] * n for sp, n in saplings_by_species)
    soil_prep = planted_area * SOIL_PREP_TRY_M2 * SOIL_PREP_MULT[soil]
    mulch = planted_area * MULCH_TRY_M2
    irrig = planted_area * IRRIGATION_TRY_M2[irrigation]
    maint = planted_area * MAINTENANCE_TRY_M2_YEAR * 5
    breakdown = {
        "saplings": r(saplings, 0), "soil_preparation": r(soil_prep, 0), "mulch": r(mulch, 0),
        "irrigation": r(irrig, 0), "maintenance_5y": r(maint, 0),
    }
    return r(sum(breakdown.values()), 0), breakdown


# --------------------------------------------------------------------------- #
# 6. Verdict
# --------------------------------------------------------------------------- #
def R(code: str, tr: str, en: str) -> Reason:
    return Reason(code=code, tr=tr, en=en)


def decide(uhi: float, ndvi: float, slope: float, irrigation: str, survival_cons: float
           ) -> tuple[str, list[Reason], str]:
    red: list[Reason] = []
    if slope > SLOPE_RED_PCT:
        red.append(R("SLOPE_TOO_STEEP", f"Eğim %{slope:.0f} > %30: erozyon ve dikim güvenliği riski.",
                     f"Slope {slope:.0f}% > 30%: erosion and planting-safety risk."))
    if irrigation == "none" and (1.0 - survival_cons) > RED_MAX_MORTALITY:
        red.append(R("DIEBACK_RISK", f"Sulamasız kurak yıl senaryosunda kuruma riski %{100 * (1 - survival_cons):.0f} (> %50).",
                     f"Without irrigation, dry-year die-back risk is {100 * (1 - survival_cons):.0f}% (> 50%)."))
    if ndvi > NDVI_ALREADY_GREEN:
        red.append(R("ALREADY_GREEN", f"Alan zaten yoğun yeşil (NDVI {ndvi:.2f} > 0.60); ağaçlandırma önceliği yok.",
                     f"Area is already densely vegetated (NDVI {ndvi:.2f} > 0.60); no afforestation priority."))
    if red:
        return "RED", red, "high"

    if uhi >= GREEN_MIN_UHI and survival_cons >= GREEN_MIN_SURVIVAL and slope <= SLOPE_OK_PCT:
        return "GREEN", [
            R("HIGH_UHI_NEED", f"Yüksek ısı adası ihtiyacı (UHI {uhi:.0f}/100).", f"High heat-island need (UHI {uhi:.0f}/100)."),
            R("ROBUST_SURVIVAL", f"Kurak yıl senaryosunda bile hayatta kalma %{100 * survival_cons:.0f}.",
              f"Survival stays at {100 * survival_cons:.0f}% even in the dry-year scenario."),
            R("SLOPE_OK", f"Eğim uygun (%{slope:.0f}).", f"Slope is suitable ({slope:.0f}%)."),
        ], "high" if survival_cons >= 0.82 else "medium"

    reasons: list[Reason] = []
    if uhi < GREEN_MIN_UHI:
        reasons.append(R("LOW_UHI_PRIORITY", f"Isı adası şiddeti orta/düşük (UHI {uhi:.0f}/100); öncelik sınırlı.",
                         f"Heat-island intensity is moderate/low (UHI {uhi:.0f}/100); limited priority."))
    else:
        reasons.append(R("HIGH_UHI_NEED", f"Yüksek ısı adası ihtiyacı (UHI {uhi:.0f}/100).",
                         f"High heat-island need (UHI {uhi:.0f}/100)."))
    if survival_cons < GREEN_MIN_SURVIVAL:
        reasons.append(R("NEEDS_SUPPORT", f"Kurak yıl senaryosunda hayatta kalma %{100 * survival_cons:.0f} (< %75): "
                                          "can suyu / damla sulama veya toprak ıslahı gerekli.",
                         f"Dry-year survival {100 * survival_cons:.0f}% (< 75%): establishment watering, "
                         "drip irrigation or soil improvement needed."))
    if slope > SLOPE_OK_PCT:
        reasons.append(R("SLOPE_TERRACING", f"Eğim %{slope:.0f}: teraslama/erozyon önlemi önerilir.",
                         f"Slope {slope:.0f}%: terracing / erosion control recommended."))
    return "YELLOW", reasons, "medium"


def gray_response(req: AnalyzeRequest, site: SiteData, reasons: list[Reason],
                  warnings: Optional[list[Reason]] = None) -> AnalyzeResponse:
    """GRAY verdict: no metrics, species mix, plan or simulation is produced."""
    return AnalyzeResponse(
        analysis_id=uuid.uuid4().hex[:12], created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        request=req, verdict=Verdict(code="GRAY", reasons=reasons, confidence="none"),
        data_source="DATA_MISSING" if site.data_source == "DATA_MISSING" else site.data_source, site=site,
        warnings=list(warnings if warnings is not None else site.data_issues),
        assumptions=ASSUMPTIONS, disclaimer_tr=DISCLAIMER_TR, disclaimer_en=DISCLAIMER_EN,
    )


_ISSUE_TEXT = {
    "MISSING": ("eksik", "missing"),
    "NOT_A_NUMBER": ("sayı değil", "not a number"),
    "NAN": ("NaN", "NaN"),
    "INFINITE": ("sonsuz", "infinite"),
    "NOT_FINITE": ("sonlu değil", "not finite"),
    "BELOW_RANGE": ("geçerli aralığın altında", "below valid range"),
    "ABOVE_RANGE": ("geçerli aralığın üstünde", "above valid range"),
    "NOT_POSITIVE": ("pozitif değil", "not positive"),
    "WINTER_MIN_ABOVE_SUMMER_TMAX": ("kış minimumu yaz maksimumundan yüksek", "winter minimum above summer maximum"),
}


def invalid_data_reason(issues: list[tuple[str, object, str]]) -> Reason:
    def fmt(lang: int) -> str:
        return "; ".join(f"{f}={v!r} ({_ISSUE_TEXT.get(code, (code, code))[lang]})" for f, v, code in issues)
    return R("INVALID_DATA",
             f"Geçersiz veya fiziksel olarak tutarsız veri: {fmt(0)}. Karar, tür önerisi ve simülasyon üretilmedi.",
             f"Invalid or physically inconsistent data: {fmt(1)}. No verdict, species mix or simulation was produced.")


# --------------------------------------------------------------------------- #
# Orchestration
# --------------------------------------------------------------------------- #
def analyze(req: AnalyzeRequest, site: SiteData) -> AnalyzeResponse:
    # ---- GRAY gates: coverage + data completeness + data validity -------------
    if not in_turkey(req.lat, req.lon):
        return gray_response(req, site, [R(
            "OUT_OF_COVERAGE", "Koordinat Türkiye kapsama alanı dışında (lat 35.8–42.2, lon 25.6–44.9).",
            "Coordinate is outside the Turkey coverage area (lat 35.8–42.2, lon 25.6–44.9).")])
    missing = [f for f in REQUIRED_FIELDS if getattr(site, f) is None]
    if missing:
        return gray_response(req, site, [R(
            "DATA_MISSING", f"Temel veri eksik: {', '.join(missing)}. Sahte sonuç üretilmedi.",
            f"Essential data missing: {', '.join(missing)}. No synthetic result was produced.")])
    issues = site_issues(site)
    if issues:
        return gray_response(req, site, [invalid_data_reason(issues)])
    if not load_species():
        return gray_response(req, site, [R(
            "SPECIES_DATA_MISSING", "Tür veri tabanı boş veya okunamadı; tür önerisi üretilemez.",
            "The species database is empty or unreadable; no species recommendation can be made.")])
    try:
        res = _analyze_valid(req, site)
    except InvalidInputError as exc:  # defensive: any invalid value reaching the model → GRAY
        return gray_response(req, site, [invalid_data_reason([(exc.field, exc.value, exc.reason)])])
    bad = find_non_finite(res.model_dump())
    if bad:
        return gray_response(req, site, [R(
            "NON_FINITE_RESULT", f"Model sonlu olmayan değer üretti ({', '.join(bad[:5])}); sonuç gösterilmedi.",
            f"The model produced non-finite values ({', '.join(bad[:5])}); no result is shown.")])
    return res


def _analyze_valid(req: AnalyzeRequest, site: SiteData) -> AnalyzeResponse:
    """Full analysis on complete, validated site data."""
    impervious = site.impervious_pct if site.impervious_pct is not None else DEFAULT_IMPERVIOUS[req.site_type]
    warnings: list[Reason] = list(site.data_issues)
    if site.impervious_pct is None:
        site.field_sources["impervious_pct"] = "MODEL_ASSUMPTION"
        warnings.append(R("IMPERVIOUS_ASSUMED", f"Geçirimsiz yüzey oranı alan tipinden varsayıldı (%{impervious}).",
                          f"Impervious share assumed from site type ({impervious}%)."))

    # ---- Core metrics ----------------------------------------------------------
    uhi = uhi_score(site.lst_summer_c, site.rural_ref_c, site.ndvi, impervious)
    nom_ctx, cons_ctx = build_contexts(site, req)
    ai = aridity_index(site.annual_precip_mm, site.et0_annual_mm)
    metrics = CoreMetrics(
        uhi_score=uhi, delta_uhi_c=r(site.lst_summer_c - site.rural_ref_c, 1),
        water_stress_index=nom_ctx.water_stress, water_stress_index_conservative=cons_ctx.water_stress,
        aridity_index=r(ai, 3), aridity_class=aridity_class(ai), slope_pct=r(site.slope_pct, 1),
        slope_warning=site.slope_pct > SLOPE_RED_PCT, cold_need=nom_ctx.cold_need, heat_need=heat_need(nom_ctx.tmax),
    )
    if metrics.slope_warning:
        warnings.append(R("EROSION_WARNING", "Eğim %30'un üzerinde: erozyon ve dikim uyarısı.",
                          "Slope above 30%: erosion and planting warning."))

    # ---- Species ----------------------------------------------------------------
    ranked = rank_species(nom_ctx, cons_ctx, req.uncertainty_mode)
    mix = select_mix(ranked, req.uncertainty_mode)
    if not mix:
        # Data are complete and valid (checked above), so an empty mix is an ecological
        # finding, not a data gap: RED without a planting plan or simulated benefits.
        confidence = "low" if site.pilot_id is None else "medium"
        return AnalyzeResponse(
            analysis_id=uuid.uuid4().hex[:12], created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            request=req, verdict=Verdict(code="RED", reasons=[R(
                "NO_SUITABLE_SPECIES",
                f"Veriler tam ve geçerli; ancak istilacı olmayan hiçbir tür bu koşullarda minimum uygunluk "
                f"skorunu ({MIN_SPECIES_SCORE:.0f}) sağlamıyor (ekolojik uygunsuzluk). Dikim önerilmez.",
                f"Data are complete and valid, but no non-invasive species reaches the minimum suitability "
                f"score ({MIN_SPECIES_SCORE:.0f}) under these conditions (ecological unsuitability). Planting is not recommended.",
            )], confidence=confidence),
            data_source=site.data_source, site=site, metrics=metrics,
            species_matrix=[row for _, row, _, _ in ranked], warnings=warnings, assumptions=ASSUMPTIONS,
            disclaimer_tr=DISCLAIMER_TR, disclaimer_en=DISCLAIMER_EN,
        )
    missing_layers = [layer for layer in LAYER_SHARES if layer not in {sp["layer"] for sp, *_ in mix}]
    if missing_layers:
        warnings.append(R(
            "LAYER_WITHOUT_SPECIES",
            f"Uygun tür bulunamayan katman(lar): {', '.join(missing_layers)}. Bu katmanlar boş bırakıldı; "
            "kalan katmanların payları varsayılan oranlarına göre yeniden ölçeklendi.",
            f"Layer(s) without a suitable species: {', '.join(missing_layers)}. They were left empty and the "
            "remaining layers' shares were rescaled in proportion to their default weights."))

    planted_fraction = PLANTED_FRACTION[req.site_type]
    planted_area = req.area_m2 * planted_fraction
    density = PLANTING_DENSITY[req.irrigation_access]
    saplings = int(round(planted_area * density))

    counts = [(sp, int(round(saplings * share))) for sp, _, _, _, share in mix]
    cost, breakdown = estimate_cost(counts, planted_area, req.area_m2, req.soil_type, req.irrigation_access)

    common = dict(saplings=saplings, planted_area=planted_area, planted_fraction=planted_fraction, uhi=uhi,
                  site_area=req.area_m2, site_type=req.site_type)
    sim_n = simulate([(sp, share, sn) for sp, _, sn, _, share in mix], tmax=nom_ctx.tmax,
                     water_stress=nom_ctx.water_stress, conservative=False, **common)
    sim_c = simulate([(sp, share, sc) for sp, _, _, sc, share in mix], tmax=cons_ctx.tmax,
                     water_stress=cons_ctx.water_stress, conservative=True, **common)

    survival_cons_5y = float(sim_c.survival[-1])
    code, reasons, confidence = decide(uhi, site.ndvi, site.slope_pct, req.irrigation_access, survival_cons_5y)
    if site.data_source == "LOCAL_CACHED_DATASET" and confidence == "high":
        confidence = "medium"
    if site.pilot_id is None and confidence != "low":
        confidence = "low"  # satellite metrics come from user overrides only

    if req.budget_try is not None and req.budget_try < cost:
        warnings.append(R("BUDGET_GAP", f"Tahmini maliyet ({cost:,.0f} TL) bütçenin üzerinde.",
                          f"Estimated cost ({cost:,.0f} TRY) exceeds the budget."))

    sel = sim_c if req.uncertainty_mode == "conservative" else sim_n
    mix_items = []
    for (sp, row, sn, sc, share), (_, n) in zip(mix, counts):
        mix_items.append(MixItem(
            id=sp["id"], scientific_name=sp["scientific_name"], name_tr=sp["name_tr"], name_en=sp["name_en"],
            layer=sp["layer"], share_pct=r(100 * share, 1), count=n,
            score=row.score_conservative if req.uncertainty_mode == "conservative" else row.score_nominal,
            survival_pct=r(100 * (sc if req.uncertainty_mode == "conservative" else sn), 1),
            unit_cost_try=sp["unit_cost_try"], notes_tr=sp["notes_tr"], notes_en=sp["notes_en"],
            invasive=bool(sp.get("invasive")),
        ))

    timeline = [
        TimelinePoint(
            year=y + 1,
            survival_pct_nominal=r(100 * sim_n.survival[y], 1), survival_pct_conservative=r(100 * sim_c.survival[y], 1),
            alive_saplings_nominal=int(sim_n.alive[y]), alive_saplings_conservative=int(sim_c.alive[y]),
            canopy_cover_pct_nominal=r(sim_n.cover_pct[y], 1), canopy_cover_pct_conservative=r(sim_c.cover_pct[y], 1),
            lst_drop_c_nominal=r(sim_n.lst_drop[y]), lst_drop_c_conservative=r(sim_c.lst_drop[y]),
            air_drop_c_nominal=r(sim_n.air_drop[y]), air_drop_c_conservative=r(sim_c.air_drop[y]),
            co2_cum_t_nominal=r(sim_n.co2_cum_t[y]), co2_cum_t_conservative=r(sim_c.co2_cum_t[y]),
            energy_kwh_nominal=r(sim_n.energy_kwh[y], 0), energy_kwh_conservative=r(sim_c.energy_kwh[y], 0),
        )
        for y in range(5)
    ]

    plan = PlantingPlan(
        planted_area_m2=r(planted_area, 0), planted_fraction=planted_fraction, density_per_m2=density,
        saplings_total=saplings, estimated_cost_try=cost, cost_breakdown_try=breakdown, budget_try=req.budget_try,
        budget_coverage_pct=r(100 * req.budget_try / cost, 1) if req.budget_try and cost > 0 else None,
    )
    summary = PublicSummary(
        cooling_lst_c=r(sel.lst_drop[-1], 1), cooling_air_c=r(sel.air_drop[-1], 2),
        households_equivalent=int(sel.energy_kwh[-1] // HOUSEHOLD_COOLING_KWH),
        energy_kwh_y5=r(sel.energy_kwh[-1], 0), co2_5y_t=r(sel.co2_cum_t[-1], 1),
        survival_pct=r(100 * sel.survival[-1], 1), trees=int(sel.alive[-1]), cost_try=cost,
    )

    # ---- "Wrong species" baseline: thirsty Platanus monoculture -----------------
    ctx_sel = cons_ctx if req.uncertainty_mode == "conservative" else nom_ctx
    platanus = next(sp for sp in load_species() if sp["id"] == "platanus_orientalis")
    _, p_surv, _ = score_species(platanus, ctx_sel)
    sim_w = simulate([(platanus, 1.0, p_surv)], tmax=ctx_sel.tmax, water_stress=ctx_sel.water_stress,
                     conservative=req.uncertainty_mode == "conservative", **common)
    w_cost, _ = estimate_cost([(platanus, saplings)], planted_area, req.area_m2, req.soil_type, req.irrigation_access)
    wrong = ScenarioOutcome(
        label="platanus_monoculture", species_ids=["platanus_orientalis"], survival_pct=r(100 * sim_w.survival[-1], 1),
        lst_drop_c=r(sim_w.lst_drop[-1], 2), air_drop_c=r(sim_w.air_drop[-1], 2), co2_5y_t=r(sim_w.co2_cum_t[-1], 2),
        energy_kwh_y5=r(sim_w.energy_kwh[-1], 0), cost_try=w_cost,
        water_m3_per_year=water_demand_m3([(platanus, int(sim_w.alive[-1]))], ctx_sel.water_stress),
    )
    kentra = ScenarioOutcome(
        label="kentra_mix", species_ids=[m.id for m in mix_items], survival_pct=summary.survival_pct,
        lst_drop_c=r(sel.lst_drop[-1], 2), air_drop_c=r(sel.air_drop[-1], 2), co2_5y_t=r(sel.co2_cum_t[-1], 2),
        energy_kwh_y5=r(sel.energy_kwh[-1], 0), cost_try=cost,
        water_m3_per_year=water_demand_m3(
            [(sp, int(n * sel.survival[-1])) for sp, n in counts], ctx_sel.water_stress),
    )

    return AnalyzeResponse(
        analysis_id=uuid.uuid4().hex[:12], created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        request=req, verdict=Verdict(code=code, reasons=reasons, confidence=confidence),
        data_source=site.data_source, site=site, metrics=metrics, species_mix=mix_items,
        species_matrix=[row for _, row, _, _ in ranked], plan=plan, timeline=timeline, summary=summary,
        wrong_species_baseline=wrong, kentra_scenario=kentra, warnings=warnings, assumptions=ASSUMPTIONS,
        disclaimer_tr=DISCLAIMER_TR, disclaimer_en=DISCLAIMER_EN,
    )


# --------------------------------------------------------------------------- #
# Pareto comparison
# --------------------------------------------------------------------------- #
OBJECTIVES = {
    "cost_try": "min",
    "cooling_5y_c": "max",
    "carbon_5y_t": "max",
    "survival_pct": "max",
}


def _dominates(a: np.ndarray, b: np.ndarray) -> bool:
    """a dominates b (all objectives expressed as minimisation)."""
    return bool(np.all(a <= b) and np.any(a < b))


# Investment-ranking policy (verdict → treatment)
RANKABLE_VERDICTS = {"GREEN": "eligible", "YELLOW": "conditional"}
RANKING_POLICY = {
    "GREEN": "ranked (eligible candidate)",
    "YELLOW": "ranked as a conditional candidate (support measures required)",
    "RED": "not ranked: not suitable for investment; shown with its reasons",
    "GRAY": "not ranked: insufficient or invalid data; shown with its reasons",
    "metrics": "cost > 0, cooling ≥ 0, carbon ≥ 0 and 0 ≤ survival ≤ 100, all finite; otherwise not ranked",
}
# Physical validity of each objective value: (lower, lower_inclusive, upper)
_OBJECTIVE_BOUNDS = {
    "cost_try": (0.0, False, None),
    "cooling_5y_c": (0.0, True, None),
    "carbon_5y_t": (0.0, True, None),
    "survival_pct": (0.0, True, 100.0),
}


def _metric_problems(it: CompareItem) -> tuple[list[str], list[str]]:
    """Return (missing fields, invalid fields) of the Pareto objectives."""
    missing, invalid = [], []
    for k in OBJECTIVES:
        v = getattr(it, k, None)
        if v is None:
            missing.append(k)
            continue
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            invalid.append(k)
            continue
        lo, lo_inc, hi = _OBJECTIVE_BOUNDS[k]
        if v < lo or (not lo_inc and v <= lo) or (hi is not None and v > hi):
            invalid.append(k)
    return missing, invalid


def pareto_compare(items: list[CompareItem]) -> CompareResponse:
    notes: list[str] = []
    exclusion: dict[int, tuple[str, list[str]]] = {}
    for i, it in enumerate(items):
        if it.verdict not in RANKABLE_VERDICTS:
            exclusion[i] = (f"VERDICT_{it.verdict}", [])
            continue
        missing, invalid = _metric_problems(it)
        if invalid:
            exclusion[i] = ("INVALID_METRICS", invalid + missing)
        elif missing:
            exclusion[i] = ("MISSING_METRICS", missing)
    eligible_idx = [i for i in range(len(items)) if i not in exclusion]
    codes = {code for code, _ in exclusion.values()}
    if "VERDICT_RED" in codes:
        notes.append("RED sites are not investment candidates and are excluded from the Pareto ranking.")
    if "VERDICT_GRAY" in codes:
        notes.append("GRAY sites (insufficient or invalid data) are excluded from the Pareto ranking.")
    if codes & {"MISSING_METRICS", "INVALID_METRICS"}:
        notes.append("Sites with missing, non-finite or physically invalid metrics are excluded from the Pareto ranking.")
    if any(items[i].verdict == "YELLOW" for i in eligible_idx):
        notes.append("YELLOW sites are ranked as conditional candidates: support measures are required.")
    if not eligible_idx:
        notes.append("No eligible investment candidate: no Pareto ranking was produced.")

    fronts: dict[int, int] = {}
    dominated_by: dict[int, list[str]] = {i: [] for i in range(len(items))}
    distance: dict[int, float] = {}

    if eligible_idx:
        mat = np.array([[getattr(items[i], k) * (1 if d == "min" else -1) for k, d in OBJECTIVES.items()]
                        for i in eligible_idx], dtype=float)
        for a_pos, a in enumerate(eligible_idx):
            for b_pos, b in enumerate(eligible_idx):
                if a != b and _dominates(mat[b_pos], mat[a_pos]):
                    dominated_by[a].append(items[b].id)
        # non-dominated sorting
        remaining = set(range(len(eligible_idx)))
        front = 1
        while remaining:
            current = {p for p in remaining
                       if not any(_dominates(mat[q], mat[p]) for q in remaining if q != p)}
            for p in current:
                fronts[eligible_idx[p]] = front
            remaining -= current
            front += 1
        # normalised distance to the utopia point (tie-breaker inside a front)
        mins, maxs = mat.min(axis=0), mat.max(axis=0)
        span = np.where(maxs - mins > 0, maxs - mins, 1.0)
        norm = (mat - mins) / span
        for pos, i in enumerate(eligible_idx):
            distance[i] = float(np.linalg.norm(norm[pos]) / math.sqrt(len(OBJECTIVES)))

    order = sorted(eligible_idx, key=lambda i: (fronts[i], distance[i]))
    rank = {i: n + 1 for n, i in enumerate(order)}

    def safe(v):  # never echo NaN / ±inf back into the JSON response
        return v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None

    out = []
    for i, it in enumerate(items):
        ok = i in fronts
        reason, fields = exclusion.get(i, (None, []))
        out.append(CompareResultItem(
            id=it.id, label=it.label, verdict=it.verdict, cost_try=safe(it.cost_try), cooling_5y_c=safe(it.cooling_5y_c),
            carbon_5y_t=safe(it.carbon_5y_t), survival_pct=safe(it.survival_pct), eligible=ok,
            pareto_optimal=ok and fronts[i] == 1, pareto_front=fronts.get(i), dominated_by=dominated_by[i],
            utopia_distance=r(distance[i], 3) if ok else None, rank=rank.get(i),
            conditional=ok and RANKABLE_VERDICTS.get(it.verdict) == "conditional",
            exclusion_reason=reason, exclusion_fields=fields,
        ))
    out.sort(key=lambda x: (x.rank is None, x.rank or 0))
    return CompareResponse(
        objectives=OBJECTIVES, items=out, pareto_ids=[x.id for x in out if x.pareto_optimal], notes=notes,
        eligible_count=len(eligible_idx), ranking_policy=RANKING_POLICY,
    )

"""Pydantic v2 schemas for the KENTRA API."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

SiteType = Literal["park", "okul_bahcesi", "refuj", "bos_arsa", "kampus"]
Irrigation = Literal["none", "limited", "regular"]
SoilType = Literal["unknown", "killi", "kumlu", "kirecli", "kentsel_dolgu"]
UncertaintyMode = Literal["nominal", "conservative"]
VerdictCode = Literal["GREEN", "YELLOW", "RED", "GRAY"]
DataSourceMode = Literal["LIVE_OPEN_METEO", "LOCAL_CACHED_DATASET", "DATA_MISSING"]


# --------------------------------------------------------------------------- #
# Requests
# --------------------------------------------------------------------------- #
class AnalyzeRequest(BaseModel):
    # NaN / ±Infinity are not valid JSON numbers; reject them with HTTP 422.
    model_config = ConfigDict(allow_inf_nan=False)

    lat: float = Field(..., ge=-90, le=90, description="Latitude (Turkey: 35.8–42.2)")
    lon: float = Field(..., ge=-180, le=180, description="Longitude (Turkey: 25.6–44.9)")
    area_m2: float = Field(..., ge=100, le=200_000, description="Area to afforest (m²)")
    site_type: SiteType = "park"
    irrigation_access: Irrigation = "limited"
    soil_type: SoilType = "unknown"
    budget_try: Optional[float] = Field(default=None, ge=0)
    uncertainty_mode: UncertaintyMode = "nominal"
    label: Optional[str] = Field(default=None, max_length=120)
    # Optional engineer overrides (e.g. from a site-specific Landsat analysis)
    lst_summer_c: Optional[float] = Field(default=None, ge=10, le=75)
    ndvi: Optional[float] = Field(default=None, ge=-0.2, le=1.0)
    impervious_pct: Optional[float] = Field(default=None, ge=0, le=100)
    force_offline: bool = Field(default=False, description="Skip live API, use pilot dataset")


class CompareItem(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    id: str
    label: str
    verdict: VerdictCode = "YELLOW"
    cost_try: Optional[float] = None
    cooling_5y_c: Optional[float] = None
    carbon_5y_t: Optional[float] = None
    survival_pct: Optional[float] = None


class CompareRequest(BaseModel):
    items: list[CompareItem] = Field(..., min_length=2, max_length=6)


# --------------------------------------------------------------------------- #
# Site data (resolved from live API / pilot dataset / user overrides)
# --------------------------------------------------------------------------- #
class Reason(BaseModel):
    code: str
    tr: str
    en: str


class VariableCoverage(BaseModel):
    """Completeness of one daily meteorological variable for the requested period."""
    received: int  # length of the array returned by the API
    valid_days: int  # finite, physically valid values on valid, unique, in-period dates
    missing_days: int  # null values or dates absent from the series
    invalid_values: int  # NaN, ±inf, non-numeric or physically impossible values
    coverage_pct: float  # valid_days / expected_days · 100


class ClimateQuality(BaseModel):
    """Integrity report of the Open-Meteo daily series used for annual climate values."""
    source: str
    period: str
    year: int
    leap_year: bool
    expected_days: int
    received_dates: int
    valid_unique_dates: int
    missing_dates: int
    duplicate_dates: int
    invalid_dates: int
    out_of_period_dates: int
    unordered: bool
    length_mismatch: dict[str, int] = Field(default_factory=dict)
    coverage: dict[str, VariableCoverage] = Field(default_factory=dict)
    tmax_below_tmin_days: int = 0
    accepted: bool = False
    rejection_reasons: list[str] = Field(default_factory=list)


class SiteData(BaseModel):
    lat: float
    lon: float
    climate_zone: Optional[str] = None
    pilot_id: Optional[str] = None
    pilot_name: Optional[str] = None
    pilot_distance_km: Optional[float] = None
    lst_summer_c: Optional[float] = None
    rural_ref_c: Optional[float] = None
    ndvi: Optional[float] = None
    impervious_pct: Optional[float] = None
    annual_precip_mm: Optional[float] = None
    summer_tmax_c: Optional[float] = None
    winter_min_c: Optional[float] = None
    et0_annual_mm: Optional[float] = None
    solar_kwh_m2_day: Optional[float] = None
    elevation_m: Optional[float] = None
    neighbor_elevations_m: Optional[dict[str, float]] = None
    slope_pct: Optional[float] = None
    data_source: DataSourceMode = "DATA_MISSING"
    provenance: dict[str, str] = Field(default_factory=dict)
    notes: list[str] = Field(default_factory=list)
    # Source class of every value: OPEN_METEO_HISTORICAL, OPEN_METEO_ELEVATION_DEM,
    # PILOT_REPRESENTATIVE, USER_INPUT or MODEL_ASSUMPTION.
    field_sources: dict[str, str] = Field(default_factory=dict)
    climate_period: Optional[str] = None
    climate_quality: Optional[ClimateQuality] = None
    data_issues: list[Reason] = Field(default_factory=list)


# --------------------------------------------------------------------------- #
# Responses
# --------------------------------------------------------------------------- #
class Verdict(BaseModel):
    code: VerdictCode
    reasons: list[Reason]
    confidence: Literal["high", "medium", "low", "none"]


class CoreMetrics(BaseModel):
    uhi_score: float
    delta_uhi_c: float
    water_stress_index: float
    water_stress_index_conservative: float
    aridity_index: float
    aridity_class: str
    slope_pct: float
    slope_warning: bool
    cold_need: float
    heat_need: float


class SpeciesFactors(BaseModel):
    drought: float
    heat: float
    rainfall: float
    cold: float
    slope: float
    irrigation: float
    native_multiplier: float
    soil_multiplier: float
    invasive_multiplier: float


class SpeciesScore(BaseModel):
    id: str
    scientific_name: str
    name_tr: str
    name_en: str
    layer: str
    score_nominal: float
    score_conservative: float
    survival_nominal_pct: float
    survival_conservative_pct: float
    factors: SpeciesFactors
    invasive: bool
    excluded_reason: Optional[str] = None


class MixItem(BaseModel):
    id: str
    scientific_name: str
    name_tr: str
    name_en: str
    layer: str
    share_pct: float
    count: int
    score: float
    survival_pct: float
    unit_cost_try: float
    notes_tr: str
    notes_en: str
    invasive: bool


class PlantingPlan(BaseModel):
    planted_area_m2: float
    planted_fraction: float
    density_per_m2: float
    saplings_total: int
    estimated_cost_try: float
    cost_breakdown_try: dict[str, float]
    budget_try: Optional[float] = None
    budget_coverage_pct: Optional[float] = None


class TimelinePoint(BaseModel):
    year: int
    survival_pct_nominal: float
    survival_pct_conservative: float
    alive_saplings_nominal: int
    alive_saplings_conservative: int
    canopy_cover_pct_nominal: float
    canopy_cover_pct_conservative: float
    lst_drop_c_nominal: float
    lst_drop_c_conservative: float
    air_drop_c_nominal: float
    air_drop_c_conservative: float
    co2_cum_t_nominal: float
    co2_cum_t_conservative: float
    energy_kwh_nominal: float
    energy_kwh_conservative: float


class ScenarioOutcome(BaseModel):
    label: str
    species_ids: list[str]
    survival_pct: float
    lst_drop_c: float
    air_drop_c: float
    co2_5y_t: float
    energy_kwh_y5: float
    cost_try: float
    water_m3_per_year: float


class PublicSummary(BaseModel):
    cooling_lst_c: float
    cooling_air_c: float
    households_equivalent: int
    energy_kwh_y5: float
    co2_5y_t: float
    survival_pct: float
    trees: int
    cost_try: float


class AnalyzeResponse(BaseModel):
    analysis_id: str
    created_at: str
    request: AnalyzeRequest
    verdict: Verdict
    data_source: DataSourceMode
    site: SiteData
    metrics: Optional[CoreMetrics] = None
    species_mix: list[MixItem] = Field(default_factory=list)
    species_matrix: list[SpeciesScore] = Field(default_factory=list)
    plan: Optional[PlantingPlan] = None
    timeline: list[TimelinePoint] = Field(default_factory=list)
    summary: Optional[PublicSummary] = None
    wrong_species_baseline: Optional[ScenarioOutcome] = None
    kentra_scenario: Optional[ScenarioOutcome] = None
    warnings: list[Reason] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    disclaimer_tr: str
    disclaimer_en: str


class CompareResultItem(BaseModel):
    id: str
    label: str
    verdict: VerdictCode
    cost_try: Optional[float]
    cooling_5y_c: Optional[float]
    carbon_5y_t: Optional[float]
    survival_pct: Optional[float]
    eligible: bool
    pareto_optimal: bool
    pareto_front: Optional[int]
    dominated_by: list[str]
    utopia_distance: Optional[float]
    rank: Optional[int]
    # Investment-ranking policy: only GREEN (eligible) and YELLOW (conditionally eligible)
    # sites with complete, finite, physically valid metrics are ranked.
    conditional: bool = False
    exclusion_reason: Optional[str] = None  # VERDICT_RED | VERDICT_GRAY | MISSING_METRICS | INVALID_METRICS
    exclusion_fields: list[str] = Field(default_factory=list)


class CompareResponse(BaseModel):
    objectives: dict[str, str]
    items: list[CompareResultItem]
    pareto_ids: list[str]
    notes: list[str]
    eligible_count: int = 0
    ranking_policy: dict[str, str] = Field(default_factory=dict)

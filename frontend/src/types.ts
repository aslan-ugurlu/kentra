export type SiteType = 'park' | 'okul_bahcesi' | 'refuj' | 'bos_arsa' | 'kampus'
export type Irrigation = 'none' | 'limited' | 'regular'
export type SoilType = 'unknown' | 'killi' | 'kumlu' | 'kirecli' | 'kentsel_dolgu'
export type UncertaintyMode = 'nominal' | 'conservative'
export type VerdictCode = 'GREEN' | 'YELLOW' | 'RED' | 'GRAY'
export type DataSourceMode = 'LIVE_OPEN_METEO' | 'LOCAL_CACHED_DATASET' | 'DATA_MISSING'
export type Lang = 'tr' | 'en'
export type ViewMode = 'public' | 'engineer'

export interface AnalyzeRequest {
  lat: number
  lon: number
  area_m2: number
  site_type: SiteType
  irrigation_access: Irrigation
  soil_type: SoilType
  budget_try?: number | null
  uncertainty_mode: UncertaintyMode
  label?: string | null
  lst_summer_c?: number | null
  ndvi?: number | null
  impervious_pct?: number | null
  force_offline?: boolean
}

export interface Reason {
  code: string
  tr: string
  en: string
}

export interface SiteData {
  lat: number
  lon: number
  climate_zone: string | null
  pilot_id: string | null
  pilot_name: string | null
  pilot_distance_km: number | null
  lst_summer_c: number | null
  rural_ref_c: number | null
  ndvi: number | null
  impervious_pct: number | null
  annual_precip_mm: number | null
  summer_tmax_c: number | null
  winter_min_c: number | null
  et0_annual_mm: number | null
  solar_kwh_m2_day: number | null
  elevation_m: number | null
  neighbor_elevations_m: Record<string, number> | null
  slope_pct: number | null
  data_source: DataSourceMode
  provenance: Record<string, string>
  notes: string[]
  field_sources: Record<string, FieldSourceClass>
  climate_period: string | null
  climate_quality: ClimateQuality | null
  data_issues: Reason[]
}

export type FieldSourceClass =
  | 'OPEN_METEO_HISTORICAL'
  | 'OPEN_METEO_ELEVATION_DEM'
  | 'PILOT_REPRESENTATIVE'
  | 'USER_INPUT'
  | 'MODEL_ASSUMPTION'

export interface VariableCoverage {
  received: number
  valid_days: number
  missing_days: number
  invalid_values: number
  coverage_pct: number
}

export interface ClimateQuality {
  source: string
  period: string
  year: number
  leap_year: boolean
  expected_days: number
  received_dates: number
  valid_unique_dates: number
  missing_dates: number
  duplicate_dates: number
  invalid_dates: number
  out_of_period_dates: number
  unordered: boolean
  length_mismatch: Record<string, number>
  coverage: Record<string, VariableCoverage>
  tmax_below_tmin_days: number
  accepted: boolean
  rejection_reasons: string[]
}

export interface CoreMetrics {
  uhi_score: number
  delta_uhi_c: number
  water_stress_index: number
  water_stress_index_conservative: number
  aridity_index: number
  aridity_class: string
  slope_pct: number
  slope_warning: boolean
  cold_need: number
  heat_need: number
}

export interface SpeciesFactors {
  drought: number
  heat: number
  rainfall: number
  cold: number
  slope: number
  irrigation: number
  native_multiplier: number
  soil_multiplier: number
  invasive_multiplier: number
}

export interface SpeciesScore {
  id: string
  scientific_name: string
  name_tr: string
  name_en: string
  layer: string
  score_nominal: number
  score_conservative: number
  survival_nominal_pct: number
  survival_conservative_pct: number
  factors: SpeciesFactors
  invasive: boolean
  excluded_reason: string | null
}

export interface MixItem {
  id: string
  scientific_name: string
  name_tr: string
  name_en: string
  layer: string
  share_pct: number
  count: number
  score: number
  survival_pct: number
  unit_cost_try: number
  notes_tr: string
  notes_en: string
  invasive: boolean
}

export interface PlantingPlan {
  planted_area_m2: number
  planted_fraction: number
  density_per_m2: number
  saplings_total: number
  estimated_cost_try: number
  cost_breakdown_try: Record<string, number>
  budget_try: number | null
  budget_coverage_pct: number | null
}

export interface TimelinePoint {
  year: number
  survival_pct_nominal: number
  survival_pct_conservative: number
  alive_saplings_nominal: number
  alive_saplings_conservative: number
  canopy_cover_pct_nominal: number
  canopy_cover_pct_conservative: number
  lst_drop_c_nominal: number
  lst_drop_c_conservative: number
  air_drop_c_nominal: number
  air_drop_c_conservative: number
  co2_cum_t_nominal: number
  co2_cum_t_conservative: number
  energy_kwh_nominal: number
  energy_kwh_conservative: number
}

export interface ScenarioOutcome {
  label: string
  species_ids: string[]
  survival_pct: number
  lst_drop_c: number
  air_drop_c: number
  co2_5y_t: number
  energy_kwh_y5: number
  cost_try: number
  water_m3_per_year: number
}

export interface PublicSummary {
  cooling_lst_c: number
  cooling_air_c: number
  households_equivalent: number
  energy_kwh_y5: number
  co2_5y_t: number
  survival_pct: number
  trees: number
  cost_try: number
}

export interface AnalyzeResponse {
  analysis_id: string
  created_at: string
  request: AnalyzeRequest
  verdict: { code: VerdictCode; reasons: Reason[]; confidence: 'high' | 'medium' | 'low' | 'none' }
  data_source: DataSourceMode
  site: SiteData
  metrics: CoreMetrics | null
  species_mix: MixItem[]
  species_matrix: SpeciesScore[]
  plan: PlantingPlan | null
  timeline: TimelinePoint[]
  summary: PublicSummary | null
  wrong_species_baseline: ScenarioOutcome | null
  kentra_scenario: ScenarioOutcome | null
  warnings: Reason[]
  assumptions: string[]
  disclaimer_tr: string
  disclaimer_en: string
}

export interface Preset {
  id: string
  pilot_id: string
  name_tr: string
  name_en: string
  lat: number
  lon: number
  area_m2: number
  site_type: SiteType
  irrigation_access: Irrigation
  soil_type: SoilType
  budget_try: number | null
  expected_tr: string
  expected_en: string
}

export interface District {
  id: string
  city: string
  district: string
  lat: number
  lon: number
  lst_summer_c: number
  ndvi: number
}

export interface PresetsResponse {
  presets: Preset[]
  districts: District[]
  coverage_radius_km: number
}

export interface Health {
  status: string
  version: string
  data_source_mode: DataSourceMode
  live_api_enabled: boolean
  live_api_last_ok: boolean | null
  species_count: number
  pilot_districts: number
}

export interface CompareItem {
  id: string
  label: string
  verdict: VerdictCode
  cost_try: number | null
  cooling_5y_c: number | null
  carbon_5y_t: number | null
  survival_pct: number | null
}

export interface CompareResultItem extends CompareItem {
  eligible: boolean
  pareto_optimal: boolean
  pareto_front: number | null
  dominated_by: string[]
  utopia_distance: number | null
  rank: number | null
  conditional: boolean
  exclusion_reason: 'VERDICT_RED' | 'VERDICT_GRAY' | 'MISSING_METRICS' | 'INVALID_METRICS' | null
  exclusion_fields: string[]
}

export interface CompareResponse {
  objectives: Record<string, string>
  items: CompareResultItem[]
  pareto_ids: string[]
  notes: string[]
  eligible_count: number
  ranking_policy: Record<string, string>
}

export interface SavedAnalysis {
  id: string
  label: string
  result: AnalyzeResponse
}

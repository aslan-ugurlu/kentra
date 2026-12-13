"""Unit tests for the KENTRA decision engine (offline, deterministic)."""
import pytest

import engine
from models import AnalyzeRequest, CompareItem, SiteData


def make_site(**overrides) -> SiteData:
    """A hot, paved Mediterranean site (Adana-like) with complete data."""
    base = dict(
        lat=36.99, lon=35.33, climate_zone="mediterranean", pilot_id="test_site", pilot_name="Test",
        lst_summer_c=50.0, rural_ref_c=41.0, ndvi=0.14, impervious_pct=85,
        annual_precip_mm=650, summer_tmax_c=35.0, winter_min_c=5.5, et0_annual_mm=1450,
        solar_kwh_m2_day=5.0, elevation_m=25, slope_pct=2.0, data_source="LOCAL_CACHED_DATASET",
    )
    base.update(overrides)
    return SiteData(**base)


def make_req(**overrides) -> AnalyzeRequest:
    base = dict(lat=36.99, lon=35.33, area_m2=5000, site_type="park", irrigation_access="limited",
                soil_type="killi", uncertainty_mode="nominal", force_offline=True)
    base.update(overrides)
    return AnalyzeRequest(**base)


# --------------------------------------------------------------------------- #
# Verdict tests
# --------------------------------------------------------------------------- #
def test_green_hot_paved_site_with_establishment_watering():
    res = engine.analyze(make_req(), make_site())
    assert res.verdict.code == "GREEN"
    assert res.metrics.uhi_score >= engine.GREEN_MIN_UHI
    assert res.timeline[-1].survival_pct_conservative >= 75
    assert len(res.species_mix) == 3
    assert {m.layer for m in res.species_mix} == {"canopy", "sub_canopy", "shrub"}
    assert abs(sum(m.share_pct for m in res.species_mix) - 100) < 0.5


def test_red_when_already_green():
    res = engine.analyze(make_req(), make_site(ndvi=0.78, lst_summer_c=31.5, rural_ref_c=36.0, impervious_pct=4))
    assert res.verdict.code == "RED"
    assert "ALREADY_GREEN" in {r.code for r in res.verdict.reasons}


def test_red_when_slope_exceeds_30_pct():
    res = engine.analyze(make_req(), make_site(slope_pct=38.0))
    assert res.verdict.code == "RED"
    codes = {r.code for r in res.verdict.reasons}
    assert "SLOPE_TOO_STEEP" in codes
    assert res.metrics.slope_warning is True
    assert "EROSION_WARNING" in {w.code for w in res.warnings}


def test_red_when_unirrigated_dieback_risk_above_50_pct():
    arid = make_site(climate_zone="central_anatolia", annual_precip_mm=180, summer_tmax_c=38.0,
                     et0_annual_mm=1700, winter_min_c=-9.0)
    res = engine.analyze(make_req(irrigation_access="none", soil_type="kentsel_dolgu"), arid)
    assert res.verdict.code == "RED"
    assert "DIEBACK_RISK" in {r.code for r in res.verdict.reasons}
    assert res.timeline[-1].survival_pct_conservative < 50


def test_yellow_when_unirrigated_hot_site_needs_support():
    res = engine.analyze(make_req(irrigation_access="none"), make_site(annual_precip_mm=520, summer_tmax_c=36.5,
                                                                       et0_annual_mm=1500))
    assert res.verdict.code == "YELLOW"
    assert "NEEDS_SUPPORT" in {r.code for r in res.verdict.reasons}


def test_gray_when_essential_data_missing():
    res = engine.analyze(make_req(), make_site(lst_summer_c=None, ndvi=None))
    assert res.verdict.code == "GRAY"
    assert res.verdict.reasons[0].code == "DATA_MISSING"
    assert res.summary is None and res.timeline == []  # no fabricated numbers


def test_gray_when_outside_turkey():
    res = engine.analyze(make_req(lat=48.85, lon=2.35), make_site(lat=48.85, lon=2.35))
    assert res.verdict.code == "GRAY"
    assert res.verdict.reasons[0].code == "OUT_OF_COVERAGE"


# --------------------------------------------------------------------------- #
# Dry-year stress test
# --------------------------------------------------------------------------- #
def test_conservative_dry_year_is_never_better_than_nominal():
    res = engine.analyze(make_req(irrigation_access="none"), make_site())
    assert res.metrics.water_stress_index_conservative > res.metrics.water_stress_index
    for p in res.timeline:
        assert p.survival_pct_conservative <= p.survival_pct_nominal
        assert p.lst_drop_c_conservative <= p.lst_drop_c_nominal
        assert p.co2_cum_t_conservative <= p.co2_cum_t_nominal


def test_stress_test_can_downgrade_green_to_yellow():
    req = make_req(irrigation_access="none")
    site = make_site(annual_precip_mm=640, summer_tmax_c=33.0, et0_annual_mm=1250)
    res = engine.analyze(req, site)
    nominal_final = res.timeline[-1].survival_pct_nominal
    conservative_final = res.timeline[-1].survival_pct_conservative
    assert nominal_final >= 75 > conservative_final  # passes nominally, fails the dry year
    assert res.verdict.code == "YELLOW"


def test_thirsty_platanus_loses_to_kentra_mix_without_irrigation():
    res = engine.analyze(make_req(irrigation_access="none"), make_site())
    assert res.wrong_species_baseline.survival_pct < res.kentra_scenario.survival_pct
    platanus = next(s for s in res.species_matrix if s.id == "platanus_orientalis")
    assert platanus.excluded_reason == "LOW_SCORE"


def test_invasive_species_never_selected_when_alternatives_exist():
    res = engine.analyze(make_req(), make_site())
    assert all(not m.invasive for m in res.species_mix)


def test_timeline_is_monotonic_for_carbon_and_canopy():
    res = engine.analyze(make_req(), make_site())
    co2 = [p.co2_cum_t_nominal for p in res.timeline]
    cover = [p.canopy_cover_pct_nominal for p in res.timeline]
    assert co2 == sorted(co2) and cover == sorted(cover)
    assert len(res.timeline) == 5


# --------------------------------------------------------------------------- #
# Core metric helpers
# --------------------------------------------------------------------------- #
def test_slope_from_elevations():
    assert engine.slope_from_elevations(100, 100, 100, 100, 100) == 0.0
    # 20 m rise over 200 m east-west => 10 %
    assert engine.slope_from_elevations(100, 100, 100, 110, 90) == pytest.approx(10.0)


def test_uhi_score_orders_sites_sensibly():
    hot = engine.uhi_score(50, 40, 0.1, 90)
    green = engine.uhi_score(32, 36, 0.75, 5)
    assert 0 <= green < 20 < 80 < hot <= 100


# --------------------------------------------------------------------------- #
# Pareto comparison
# --------------------------------------------------------------------------- #
def test_pareto_compare_identifies_front_and_dominance():
    items = [
        CompareItem(id="a", label="A", verdict="GREEN", cost_try=1_000_000, cooling_5y_c=4.0, carbon_5y_t=30, survival_pct=88),
        CompareItem(id="b", label="B", verdict="GREEN", cost_try=2_000_000, cooling_5y_c=3.0, carbon_5y_t=20, survival_pct=80),
        CompareItem(id="c", label="C", verdict="YELLOW", cost_try=500_000, cooling_5y_c=2.0, carbon_5y_t=10, survival_pct=70),
        CompareItem(id="g", label="G", verdict="GRAY"),
    ]
    res = engine.pareto_compare(items)
    by_id = {i.id: i for i in res.items}
    assert set(res.pareto_ids) == {"a", "c"}  # c is cheapest, a is best otherwise
    assert by_id["b"].pareto_optimal is False and "a" in by_id["b"].dominated_by
    assert by_id["b"].pareto_front == 2
    assert by_id["g"].eligible is False and by_id["g"].rank is None
    assert res.items[0].id in {"a", "c"}

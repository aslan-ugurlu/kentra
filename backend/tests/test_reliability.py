"""Regression tests for data validity, Open-Meteo integrity, Pareto policy and species safety.

All external HTTP calls are mocked with ``httpx.MockTransport``; no test needs the internet.
"""
import copy
import json
import math
from datetime import date, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

import data_sources
import engine
from main import app
from models import AnalyzeRequest, CompareItem
from tests.test_engine import make_req, make_site
from validation import InvalidInputError

client = TestClient(app)
_RealClient = httpx.Client
NAN, INF = float("nan"), float("inf")


# --------------------------------------------------------------------------- #
# Helpers: synthetic Open-Meteo payloads
# --------------------------------------------------------------------------- #
def daily_payload(year: int = 2023, **override) -> dict:
    """A complete, physically valid daily series for one calendar year."""
    first = date(year, 1, 1)
    n = (date(year + 1, 1, 1) - first).days
    days = [first + timedelta(days=i) for i in range(n)]
    daily = {
        "time": [d.isoformat() for d in days],
        "temperature_2m_max": [12.0 + 18.0 * (d.month in (6, 7, 8)) for d in days],
        "temperature_2m_min": [2.0 + 14.0 * (d.month in (6, 7, 8)) for d in days],
        "precipitation_sum": [1.5 if d.day % 3 == 0 else 0.0 for d in days],  # real zeros on dry days
        "et0_fao_evapotranspiration": [3.0] * n,
        "shortwave_radiation_sum": [15.0] * n,
    }
    daily.update(override)
    return daily


def mock_client(archive_daily=None, elevation=None, archive_status: int = 200) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        if "archive" in request.url.host:
            return httpx.Response(archive_status, json={"daily": archive_daily})
        return httpx.Response(200, json={"elevation": elevation})
    return _RealClient(transport=httpx.MockTransport(handler))


@pytest.fixture
def live_api(monkeypatch):
    """Enable the live path but route every request to a mock transport."""
    state: dict = {"daily": daily_payload(date.today().year - 1), "elevation": [75.0, 75.0, 75.0, 75.0, 75.0]}

    def factory(*args, **kwargs):
        kwargs.pop("transport", None)
        return mock_client(state["daily"], state["elevation"])

    monkeypatch.setenv("KENTRA_OFFLINE", "0")
    monkeypatch.setattr(data_sources.httpx, "Client", factory)
    data_sources._live_cache.clear()
    yield state
    data_sources._live_cache.clear()


def strict_json(text: str):
    """Parse JSON and fail on NaN / Infinity literals."""
    def bad(token):
        raise AssertionError(f"non-finite JSON literal {token}")
    return json.loads(text, parse_constant=bad)


# --------------------------------------------------------------------------- #
# 1. Invalid numeric data
# --------------------------------------------------------------------------- #
def test_nan_lst_is_rejected():
    with pytest.raises(InvalidInputError):
        engine.uhi_score(NAN, 36, 0.12, 88)
    res = engine.analyze(make_req(), make_site(lst_summer_c=NAN))
    assert res.verdict.code == "GRAY" and res.verdict.reasons[0].code == "INVALID_DATA"


@pytest.mark.parametrize("call", [
    lambda: engine.uhi_score(INF, 36, 0.12, 88),
    lambda: engine.uhi_score(45, 36, -INF, 88),
    lambda: engine.aridity_index(INF, 1000),
    lambda: engine.aridity_index(500, INF),
    lambda: engine.water_stress_index(500, INF, 1000),
    lambda: engine.slope_from_elevations(100, INF, 100, 100, 100),
    lambda: engine.clamp(NAN),
    lambda: engine.clamp(INF),
])
def test_infinity_and_nan_are_rejected_not_clamped(call):
    with pytest.raises(InvalidInputError):
        call()


def test_infinity_in_request_returns_422_with_valid_json():
    body = '{"lat": 41.0, "lon": 29.0, "area_m2": 4000, "budget_try": Infinity}'
    r = client.post("/api/analyze", content=body, headers={"content-type": "application/json"})
    assert r.status_code == 422
    strict_json(r.text)
    r = client.post("/api/analyze", content='{"lat": NaN, "lon": 29.0, "area_m2": 4000}',
                    headers={"content-type": "application/json"})
    assert r.status_code == 422


def test_out_of_range_user_override_returns_422():
    r = client.post("/api/analyze", json={"lat": 41.0, "lon": 29.0, "area_m2": 4000, "ndvi": 1.7})
    assert r.status_code == 422


def test_negative_precipitation_is_rejected():
    with pytest.raises(InvalidInputError):
        engine.aridity_index(-10, 1000)
    res = engine.analyze(make_req(), make_site(annual_precip_mm=-10))
    assert res.verdict.code == "GRAY"


def test_et0_zero_raises_explicit_error():
    with pytest.raises(InvalidInputError) as exc:
        engine.aridity_index(500, 0)
    assert exc.value.field == "et0_annual_mm"
    with pytest.raises(InvalidInputError):
        engine.water_stress_index(500, 33, 0)
    assert engine.analyze(make_req(), make_site(et0_annual_mm=0)).verdict.code == "GRAY"


@pytest.mark.parametrize("bad", [
    {"lst_summer_c": NAN}, {"rural_ref_c": INF}, {"ndvi": 1.5}, {"impervious_pct": 140},
    {"annual_precip_mm": -1}, {"et0_annual_mm": 0}, {"summer_tmax_c": 70}, {"slope_pct": -3},
    {"winter_min_c": 40.0},  # winter minimum above summer maximum
    {"elevation_m": INF},
])
def test_invalid_site_data_never_produces_green_or_results(bad):
    res = engine.analyze(make_req(), make_site(**bad))
    assert res.verdict.code == "GRAY"
    assert res.verdict.reasons[0].code == "INVALID_DATA"
    assert res.species_mix == [] and res.plan is None and res.timeline == [] and res.summary is None
    assert res.metrics is None and res.kentra_scenario is None


# --------------------------------------------------------------------------- #
# 2. Open-Meteo data integrity
# --------------------------------------------------------------------------- #
def test_all_null_precip_and_et0_response_is_rejected():
    n = 365
    daily = daily_payload(2023, precipitation_sum=[None] * n, et0_fao_evapotranspiration=[None] * n)
    with pytest.raises(data_sources.LiveDataError) as exc:
        data_sources.fetch_live_climate(41.0, 29.0, mock_client(daily), year=2023)
    q = exc.value.quality
    assert "INCOMPLETE:precipitation_sum" in q.rejection_reasons
    assert "INCOMPLETE:et0_fao_evapotranspiration" in q.rejection_reasons
    assert q.coverage["precipitation_sum"].coverage_pct == 0.0


def test_partially_missing_precipitation_is_not_summed_as_zero():
    daily = daily_payload(2023)
    daily["precipitation_sum"][100] = None
    with pytest.raises(data_sources.LiveDataError) as exc:
        data_sources.climate_from_daily(daily, 2023)
    cov = exc.value.quality.coverage["precipitation_sum"]
    assert cov.valid_days == 364 and cov.missing_days == 1 and cov.coverage_pct < 100


def test_real_zero_precipitation_is_accepted_and_distinct_from_missing():
    daily = daily_payload(2023, precipitation_sum=[0.0] * 365)
    c = data_sources.climate_from_daily(daily, 2023)
    assert c["annual_precip_mm"] == 0.0
    assert c["quality"].coverage["precipitation_sum"].coverage_pct == 100.0


def test_partially_missing_optional_radiation_is_handled_safely():
    daily = daily_payload(2023)
    for i in range(0, 30):
        daily["shortwave_radiation_sum"][i] = None
    c = data_sources.climate_from_daily(daily, 2023)
    assert c["quality"].accepted
    assert c["quality"].coverage["shortwave_radiation_sum"].valid_days == 335
    assert c["solar_kwh_m2_day"] == round(15.0 / 3.6, 2)


@pytest.mark.parametrize("field,value,reason", [
    ("precipitation_sum", -2.0, "INCOMPLETE:precipitation_sum"),
    ("et0_fao_evapotranspiration", -0.5, "INCOMPLETE:et0_fao_evapotranspiration"),
    ("precipitation_sum", "abc", "INCOMPLETE:precipitation_sum"),
])
def test_negative_or_non_numeric_daily_values_are_invalid(field, value, reason):
    daily = daily_payload(2023)
    daily[field][10] = value
    q, _ = data_sources.assess_daily_series(daily, 2023)
    assert not q.accepted and reason in q.rejection_reasons
    assert q.coverage[field].invalid_values == 1


def test_tmax_below_tmin_is_detected():
    daily = daily_payload(2023)
    daily["temperature_2m_max"][200] = -5.0
    q, _ = data_sources.assess_daily_series(daily, 2023)
    assert q.tmax_below_tmin_days == 1 and "TMAX_BELOW_TMIN" in q.rejection_reasons


def test_missing_and_duplicate_dates_are_detected():
    daily = daily_payload(2023)
    daily = {k: v[:50] + v[51:] for k, v in daily.items()}  # drop one date everywhere
    q, _ = data_sources.assess_daily_series(daily, 2023)
    assert q.missing_dates == 1 and "MISSING_DATES" in q.rejection_reasons

    daily = daily_payload(2023)
    daily = {k: v[:20] + [v[19]] + v[21:] for k, v in daily.items()}  # 2023-01-20 twice, 01-21 gone
    q, _ = data_sources.assess_daily_series(daily, 2023)
    assert q.duplicate_dates == 1 and "DUPLICATE_DATES" in q.rejection_reasons
    assert q.missing_dates == 1


def test_unordered_invalid_and_out_of_period_dates_are_detected():
    daily = daily_payload(2023)
    t = daily["time"]
    t[5], t[6] = t[6], t[5]
    q, _ = data_sources.assess_daily_series(daily, 2023)
    assert q.unordered and "UNORDERED_DATES" in q.rejection_reasons

    daily = daily_payload(2023)
    daily["time"][3] = "2023-02-30"
    daily["time"][4] = "2022-12-31"
    q, _ = data_sources.assess_daily_series(daily, 2023)
    assert q.invalid_dates == 1 and q.out_of_period_dates == 1
    assert {"INVALID_DATES", "OUT_OF_PERIOD_DATES"} <= set(q.rejection_reasons)


def test_date_and_value_array_length_mismatch():
    daily = daily_payload(2023)
    daily["et0_fao_evapotranspiration"] = daily["et0_fao_evapotranspiration"][:300]
    q, _ = data_sources.assess_daily_series(daily, 2023)
    assert q.length_mismatch == {"et0_fao_evapotranspiration": 300}
    assert "LENGTH_MISMATCH:et0_fao_evapotranspiration" in q.rejection_reasons
    with pytest.raises(data_sources.LiveDataError):
        data_sources.climate_from_daily(daily, 2023)


def test_leap_year_is_handled():
    c = data_sources.climate_from_daily(daily_payload(2024), 2024)
    q = c["quality"]
    assert q.leap_year and q.expected_days == 366 and q.accepted
    assert c["et0_annual_mm"] == pytest.approx(3.0 * 366)

    # 2024 without 29 February must be flagged
    daily = daily_payload(2024)
    idx = daily["time"].index("2024-02-29")
    daily = {k: v[:idx] + v[idx + 1:] for k, v in daily.items()}
    q, _ = data_sources.assess_daily_series(daily, 2024)
    assert q.missing_dates == 1 and not q.accepted

    # a non-leap year with 365 days is complete
    assert data_sources.climate_from_daily(daily_payload(2023), 2023)["quality"].expected_days == 365


@pytest.mark.parametrize("payload", [
    {"elevation": [10.0, 12.0, 11.0, 13.0]},              # 4 points
    {"elevation": [10.0, None, 11.0, 13.0, 9.0]},         # null
    {"elevation": [10.0, "x", 11.0, 13.0, 9.0]},          # not a number
    {"elevation": [10.0, 1e9, 11.0, 13.0, 9.0]},          # physically impossible
    {"elevation": [10.0, True, 11.0, 13.0, 9.0]},         # boolean
    {},                                                   # missing key
    [1, 2, 3],                                            # not an object
])
def test_invalid_elevation_response_is_rejected(payload):
    with pytest.raises(data_sources.LiveDataError):
        data_sources.parse_elevation_payload(payload)


def test_valid_elevation_response_gives_slope():
    e = data_sources.parse_elevation_payload({"elevation": [100.0, 100.0, 100.0, 110.0, 90.0]})
    assert e["slope_pct"] == pytest.approx(10.0)


def test_invalid_live_climate_falls_back_to_local_dataset(live_api):
    n = len(live_api["daily"]["time"])
    live_api["daily"]["precipitation_sum"] = [None] * n
    req = AnalyzeRequest(lat=36.9914, lon=35.3308, area_m2=6000, irrigation_access="limited", soil_type="killi")
    site = data_sources.resolve_site_data(req)
    assert site.data_source == "LOCAL_CACHED_DATASET"
    assert site.annual_precip_mm == 650  # pilot value, never 0 from the null series
    assert site.field_sources["annual_precip_mm"] == "PILOT_REPRESENTATIVE"
    assert site.field_sources["elevation_m"] == "OPEN_METEO_ELEVATION_DEM"  # live elevation was valid
    codes = {i.code for i in site.data_issues}
    assert {"LIVE_CLIMATE_REJECTED", "CLIMATE_FALLBACK_LOCAL"} <= codes
    assert site.climate_quality is not None and not site.climate_quality.accepted
    res = engine.analyze(req, site)
    assert res.verdict.code in {"GREEN", "YELLOW"}
    assert "LIVE_CLIMATE_REJECTED" in {w.code for w in res.warnings}


def test_valid_live_data_is_used_and_labelled_as_single_year(live_api):
    req = AnalyzeRequest(lat=36.9914, lon=35.3308, area_m2=6000)
    site = data_sources.resolve_site_data(req)
    assert site.data_source == "LIVE_OPEN_METEO"
    assert site.climate_quality.accepted
    assert "not a long-term climate normal" in site.climate_period
    assert site.field_sources["annual_precip_mm"] == "OPEN_METEO_HISTORICAL"


def test_gray_when_live_and_local_data_are_both_invalid(live_api, monkeypatch):
    live_api["daily"] = {"time": []}
    # (a) outside pilot coverage: no local fallback at all
    req = AnalyzeRequest(lat=38.5, lon=43.4, area_m2=2000, lst_summer_c=45, ndvi=0.1)
    site = data_sources.resolve_site_data(req)
    res = engine.analyze(req, site)
    assert site.data_source == "DATA_MISSING" and res.verdict.code == "GRAY"
    assert "NO_VALID_CLIMATE" in {w.code for w in res.warnings}

    # (b) inside coverage, but the local pilot climate is corrupt
    pilot = copy.deepcopy(data_sources.load_pilot())
    for d in pilot["districts"]:
        d["et0_annual_mm"] = -1
    monkeypatch.setattr(data_sources, "load_pilot", lambda: pilot)
    data_sources._live_cache.clear()
    req = AnalyzeRequest(lat=36.9914, lon=35.3308, area_m2=6000)
    site = data_sources.resolve_site_data(req)
    res = engine.analyze(req, site)
    assert res.verdict.code == "GRAY" and res.data_source == "DATA_MISSING"
    assert {"PILOT_CLIMATE_INVALID", "NO_VALID_CLIMATE"} <= {w.code for w in res.warnings}


def test_rural_reference_assumption_is_flagged(live_api):
    req = AnalyzeRequest(lat=38.5, lon=43.4, area_m2=2000, lst_summer_c=45, ndvi=0.1)
    site = data_sources.resolve_site_data(req)
    assert site.field_sources["rural_ref_c"] == "MODEL_ASSUMPTION"
    assert site.field_sources["lst_summer_c"] == "USER_INPUT"
    assert "RURAL_REF_ASSUMED" in {i.code for i in site.data_issues}


# --------------------------------------------------------------------------- #
# 3. Pareto investment ranking policy
# --------------------------------------------------------------------------- #
def _item(id_, verdict, cost=1e6, cool=3.0, carbon=20.0, surv=85.0):
    return CompareItem(id=id_, label=id_.upper(), verdict=verdict, cost_try=cost, cooling_5y_c=cool,
                       carbon_5y_t=carbon, survival_pct=surv)


def test_red_and_gray_sites_are_excluded_from_pareto_ranking():
    items = [
        _item("red", "RED", cost=100_000, cool=9.0, carbon=90, surv=99),  # would dominate everything
        _item("g1", "GREEN", cost=1_000_000, cool=4.0, carbon=30, surv=88),
        _item("y1", "YELLOW", cost=600_000, cool=2.0, carbon=10, surv=70),
        CompareItem(id="gray", label="GRAY", verdict="GRAY"),
    ]
    res = engine.pareto_compare(items)
    by = {i.id: i for i in res.items}
    assert by["red"].eligible is False and by["red"].rank is None and by["red"].exclusion_reason == "VERDICT_RED"
    assert by["gray"].exclusion_reason == "VERDICT_GRAY" and by["gray"].rank is None
    assert "red" not in res.pareto_ids and set(res.pareto_ids) == {"g1", "y1"}
    assert by["g1"].dominated_by == [] and by["y1"].conditional is True and by["g1"].conditional is False
    assert res.items[0].id in {"g1", "y1"} and res.eligible_count == 2
    assert {i.id for i in res.items} == {"red", "g1", "y1", "gray"}  # still visible to the user


def test_invalid_pareto_metrics_are_excluded():
    items = [
        _item("neg_cost", "GREEN", cost=-5),
        _item("surv_150", "GREEN", surv=150),
        _item("neg_cool", "YELLOW", cool=-1),
        CompareItem.model_construct(id="nan", label="NaN", verdict="GREEN", cost_try=NAN, cooling_5y_c=3.0,
                                    carbon_5y_t=20.0, survival_pct=80.0),
        CompareItem.model_construct(id="inf", label="Inf", verdict="GREEN", cost_try=1e6, cooling_5y_c=INF,
                                    carbon_5y_t=20.0, survival_pct=80.0),
        CompareItem(id="missing", label="M", verdict="GREEN", cost_try=1e6, cooling_5y_c=None,
                    carbon_5y_t=20.0, survival_pct=80.0),
        _item("ok", "GREEN"),
    ]
    res = engine.pareto_compare(items)
    by = {i.id: i for i in res.items}
    for bad in ("neg_cost", "surv_150", "neg_cool", "nan", "inf"):
        assert by[bad].exclusion_reason == "INVALID_METRICS" and by[bad].rank is None
    assert by["nan"].exclusion_fields == ["cost_try"] and by["nan"].cost_try is None
    assert by["missing"].exclusion_reason == "MISSING_METRICS"
    assert res.pareto_ids == ["ok"] and by["ok"].rank == 1
    strict_json(res.model_dump_json())


def test_nan_metric_in_compare_request_returns_422():
    body = ('{"items": [{"id": "a", "label": "A", "verdict": "GREEN", "cost_try": NaN, "cooling_5y_c": 1, '
            '"carbon_5y_t": 1, "survival_pct": 80}, {"id": "b", "label": "B", "verdict": "GREEN", '
            '"cost_try": 1, "cooling_5y_c": 1, "carbon_5y_t": 1, "survival_pct": 80}]}')
    r = client.post("/api/compare", content=body, headers={"content-type": "application/json"})
    assert r.status_code == 422
    strict_json(r.text)


def test_no_eligible_pareto_candidates_is_handled():
    items = [_item("r1", "RED"), _item("r2", "RED", cost=2e6), CompareItem(id="g", label="G", verdict="GRAY")]
    res = engine.pareto_compare(items)
    assert res.pareto_ids == [] and res.eligible_count == 0
    assert all(i.rank is None and not i.eligible for i in res.items)
    assert any("No eligible" in n for n in res.notes)


# --------------------------------------------------------------------------- #
# 4. Invasive species and missing species
# --------------------------------------------------------------------------- #
def test_invasive_species_never_enter_the_mix(monkeypatch):
    # Make every non-invasive canopy species fail, so only the invasive Robinia could fill the layer
    nominal, conservative = engine.build_contexts(make_site(), make_req())
    ranked = engine.rank_species(nominal, conservative, "nominal")
    for _, row, _, _ in ranked:
        if row.layer == "canopy" and not row.invasive:
            row.excluded_reason = "LOW_SCORE"
    mix = engine.select_mix(ranked, "nominal")
    assert all(not sp.get("invasive") for sp, *_ in mix)
    assert "canopy" not in {sp["layer"] for sp, *_ in mix}
    assert sum(share for *_, share in mix) == pytest.approx(1.0)
    robinia = next(row for _, row, _, _ in ranked if row.id == "robinia_pseudoacacia")
    assert robinia.excluded_reason == "INVASIVE"  # still visible in the engineer matrix, with its reason


def test_layer_without_species_is_renormalised_and_reported(monkeypatch):
    species = [s for s in engine.load_species() if s["layer"] != "shrub"]
    monkeypatch.setattr(engine, "load_species", lambda: species)
    res = engine.analyze(make_req(), make_site())
    assert {m.layer for m in res.species_mix} == {"canopy", "sub_canopy"}
    assert sum(m.share_pct for m in res.species_mix) == pytest.approx(100, abs=0.5)
    assert "LAYER_WITHOUT_SPECIES" in {w.code for w in res.warnings}


def test_no_suitable_species_on_valid_data_is_red_without_recommendation(monkeypatch):
    monkeypatch.setattr(engine, "MIN_SPECIES_SCORE", 101.0)
    res = engine.analyze(make_req(), make_site())
    assert res.verdict.code == "RED" and res.verdict.reasons[0].code == "NO_SUITABLE_SPECIES"
    assert res.species_mix == [] and res.plan is None and res.summary is None and res.timeline == []
    assert res.metrics is not None and len(res.species_matrix) == len(engine.load_species())


def test_empty_species_database_is_a_data_gap(monkeypatch):
    monkeypatch.setattr(engine, "load_species", lambda: [])
    res = engine.analyze(make_req(), make_site())
    assert res.verdict.code == "GRAY" and res.verdict.reasons[0].code == "SPECIES_DATA_MISSING"


# --------------------------------------------------------------------------- #
# 5. API responses and the six demo sites
# --------------------------------------------------------------------------- #
EXPECTED_DEMO = {
    "istanbul_bagcilar_meydan": "GREEN",
    "ankara_mamak_okul": "GREEN",
    "izmir_bornova_sanayi": "YELLOW",
    "adana_seyhan_park": "GREEN",
    "konya_selcuklu_arsa": "YELLOW",
    "istanbul_belgrad_orman": "RED",
}


@pytest.mark.parametrize("mode", ["nominal", "conservative"])
def test_six_demo_sites_still_work_and_responses_are_finite(mode):
    presets = client.get("/api/presets").json()["presets"]
    assert {p["id"] for p in presets} == set(EXPECTED_DEMO)
    items = []
    for p in presets:
        payload = {k: p[k] for k in ("lat", "lon", "area_m2", "site_type", "irrigation_access", "soil_type", "budget_try")}
        payload["uncertainty_mode"] = mode
        r = client.post("/api/analyze", json=payload)
        assert r.status_code == 200
        body = strict_json(r.text)  # no NaN / Infinity anywhere
        assert body["verdict"]["code"] == EXPECTED_DEMO[p["id"]], p["id"]
        assert body["data_source"] == "LOCAL_CACHED_DATASET"
        assert len(body["species_mix"]) == 3 and not any(m["invasive"] for m in body["species_mix"])
        assert "PILOT_PROFILE_REPRESENTATIVE" in {w["code"] for w in body["warnings"]}
        tl = body["timeline"][-1]
        assert tl["survival_pct_conservative"] <= tl["survival_pct_nominal"]
        s = body["summary"]
        items.append({"id": p["id"], "label": p["id"], "verdict": body["verdict"]["code"], "cost_try": s["cost_try"],
                      "cooling_5y_c": s["cooling_lst_c"], "carbon_5y_t": s["co2_5y_t"], "survival_pct": s["survival_pct"]})
    r = client.post("/api/compare", json={"items": items})
    assert r.status_code == 200
    cmp = strict_json(r.text)
    belgrad = next(i for i in cmp["items"] if i["id"] == "istanbul_belgrad_orman")
    assert belgrad["rank"] is None and belgrad["exclusion_reason"] == "VERDICT_RED"
    assert cmp["eligible_count"] == 5


def test_gray_api_response_has_no_non_finite_numbers():
    r = client.post("/api/analyze", json={"lat": 38.5, "lon": 43.4, "area_m2": 2000})
    body = strict_json(r.text)
    assert body["verdict"]["code"] == "GRAY"
    assert all(isinstance(v, (int, float)) and math.isfinite(v)
               for v in (body["request"]["lat"], body["request"]["lon"]))

"""API tests via FastAPI TestClient (offline mode, pilot dataset)."""
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health_reports_mode_and_species():
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["data_source_mode"] == "LOCAL_CACHED_DATASET"
    assert body["species_count"] >= 12


def test_presets_has_six_points_including_belgrad():
    presets = client.get("/api/presets").json()["presets"]
    assert len(presets) == 6
    assert any(p["id"] == "istanbul_belgrad_orman" for p in presets)


def test_analyze_belgrad_forest_is_red_from_cached_dataset():
    preset = next(p for p in client.get("/api/presets").json()["presets"] if p["id"] == "istanbul_belgrad_orman")
    payload = {k: preset[k] for k in ("lat", "lon", "area_m2", "site_type", "irrigation_access", "soil_type")}
    body = client.post("/api/analyze", json=payload).json()
    assert body["verdict"]["code"] == "RED"
    assert body["data_source"] == "LOCAL_CACHED_DATASET"


def test_analyze_outside_pilot_coverage_without_data_is_gray():
    # Van (east Turkey): in bounds but no pilot profile and no live API in tests
    body = client.post("/api/analyze", json={"lat": 38.5, "lon": 43.4, "area_m2": 2000}).json()
    assert body["verdict"]["code"] == "GRAY"
    assert body["data_source"] == "DATA_MISSING"


def test_compare_endpoint_validates_item_count():
    one = [{"id": "a", "label": "A", "verdict": "GREEN", "cost_try": 1, "cooling_5y_c": 1,
            "carbon_5y_t": 1, "survival_pct": 80}]
    assert client.post("/api/compare", json={"items": one}).status_code == 422

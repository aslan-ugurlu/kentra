"""KENTRA FastAPI application.

Run (from the ``backend`` folder):  uvicorn main:app --reload
If ``frontend/dist`` exists (after ``npm run build``) the UI is also served at ``/``.
"""
from __future__ import annotations

import math
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import data_sources
import engine
from models import AnalyzeRequest, AnalyzeResponse, CompareRequest, CompareResponse

APP_VERSION = "1.0.0"

app = FastAPI(
    title="KENTRA API",
    version=APP_VERSION,
    description="Urban heat island & drought-aware micro-forest decision engine — by Nexorion. "
                "Weather & elevation data by Open-Meteo.com (CC BY 4.0).",
)

origins = [o.strip() for o in os.getenv(
    "KENTRA_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["*"])


def _json_safe(obj):
    """Replace NaN / ±inf (not representable in JSON) with explicit strings."""
    if isinstance(obj, float) and not math.isfinite(obj):
        return "NaN" if math.isnan(obj) else ("Infinity" if obj > 0 else "-Infinity")
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    return obj


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    """HTTP 422 for invalid user input; non-finite inputs are echoed as strings so the body stays valid JSON."""
    return JSONResponse(status_code=422, content={"detail": _json_safe(jsonable_encoder(exc.errors()))})


@app.get("/api/health")
def health() -> dict:
    state = data_sources.get_state()
    offline = data_sources.offline_forced()
    if offline:
        mode = "LOCAL_CACHED_DATASET"
    elif state["last_data_source"]:
        mode = state["last_data_source"]
    else:
        mode = "LIVE_OPEN_METEO"
    return {
        "status": "ok",
        "service": "KENTRA",
        "by": "Nexorion",
        "version": APP_VERSION,
        "data_source_mode": mode,
        "live_api_enabled": not offline,
        "live_api_last_ok": state["live_ok"],
        "species_count": len(engine.load_species()),
        "pilot_districts": len(data_sources.load_pilot()["districts"]),
        "attribution": "Weather & elevation data by Open-Meteo.com (CC BY 4.0)",
    }


@app.get("/api/presets")
def presets() -> dict:
    pilot = data_sources.load_pilot()
    return {"presets": pilot["presets"], "coverage_radius_km": pilot["coverage_radius_km"],
            "districts": [{k: d[k] for k in ("id", "city", "district", "lat", "lon", "lst_summer_c", "ndvi")} for d in pilot["districts"]]}


@app.get("/api/species")
def species() -> dict:
    return {"species": engine.load_species()}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze(req: AnalyzeRequest) -> AnalyzeResponse:
    site = data_sources.resolve_site_data(req)
    return engine.analyze(req, site)


@app.post("/api/compare", response_model=CompareResponse)
def compare(req: CompareRequest) -> CompareResponse:
    return engine.pareto_compare(req.items)


# --------------------------------------------------------------------------- #
# Optional: serve the built frontend (single-command deployment)
# --------------------------------------------------------------------------- #
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        candidate = DIST / full_path
        if full_path and candidate.is_file() and DIST in candidate.resolve().parents:
            return FileResponse(candidate)
        return FileResponse(DIST / "index.html")

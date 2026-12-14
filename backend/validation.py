"""Central numeric validation for KENTRA.

Every number that enters the scientific model is checked here *before* it is
used. Invalid values (NaN, ±infinity, wrong type, physically impossible or
outside the model's documented input range) are rejected with an explicit
``InvalidInputError`` — they are never silently repaired with ``clamp()`` or
replaced by zero.

The bounds below are plausibility / definitional limits, not new scientific
thresholds:

* Definitional: precipitation ≥ 0, ET0 > 0 (needed for P/ET0), impervious
  share 0–100 %, slope ≥ 0, distances ≥ 0.
* Existing model input ranges: LST 10–75 °C and NDVI −0.2–1.0 are the same
  ranges already enforced on engineer overrides in ``models.AnalyzeRequest``.
* Global observed records (WMO Weather & Climate Extremes Archive): air
  temperature −89.2 °C (Vostok, 1983) … 56.7 °C (Death Valley, 1913);
  12-month rainfall 26 470 mm (Cherrapunji, 1860–61); terrain elevation
  ≈ −430 m (Dead Sea shore) … 8 849 m (Everest).
"""
from __future__ import annotations

import math
from numbers import Real
from typing import Any, Iterable, Optional

# (lower, upper, lower_inclusive) — upper is always inclusive; None = unbounded
PHYSICAL_RANGES: dict[str, tuple[Optional[float], Optional[float], bool]] = {
    "lat": (-90.0, 90.0, True),
    "lon": (-180.0, 180.0, True),
    "lst_summer_c": (10.0, 75.0, True),
    "rural_ref_c": (10.0, 75.0, True),
    "ndvi": (-0.2, 1.0, True),
    "impervious_pct": (0.0, 100.0, True),
    "annual_precip_mm": (0.0, 26_470.0, True),
    "et0_annual_mm": (0.0, None, False),  # strictly positive
    "summer_tmax_c": (-89.2, 56.7, True),
    "winter_min_c": (-89.2, 56.7, True),
    "solar_kwh_m2_day": (0.0, None, True),
    "elevation_m": (-430.0, 8_849.0, True),
    "slope_pct": (0.0, None, True),
    "pilot_distance_km": (0.0, None, True),
    # daily meteorological values (Open-Meteo)
    "daily_precip_mm": (0.0, None, True),
    "daily_et0_mm": (0.0, None, True),
    "daily_tmax_c": (-89.2, 56.7, True),
    "daily_tmin_c": (-89.2, 56.7, True),
    "daily_shortwave_mj_m2": (0.0, None, True),
}


class InvalidInputError(ValueError):
    """A numeric input is missing, non-finite or physically invalid."""

    def __init__(self, field: str, value: Any, reason: str):
        self.field = field
        self.value = value
        self.reason = reason
        super().__init__(f"{field}={value!r}: {reason}")


def is_finite_number(x: Any) -> bool:
    """True for real, finite numbers (bool is rejected on purpose)."""
    return isinstance(x, Real) and not isinstance(x, bool) and math.isfinite(float(x))


def check_number(field: str, x: Any, *, allow_none: bool = False,
                 range_key: Optional[str] = None) -> Optional[str]:
    """Return ``None`` when valid, otherwise a short machine reason code."""
    if x is None:
        return None if allow_none else "MISSING"
    if not isinstance(x, Real) or isinstance(x, bool):
        return "NOT_A_NUMBER"
    xf = float(x)
    if math.isnan(xf):
        return "NAN"
    if math.isinf(xf):
        return "INFINITE"
    bounds = PHYSICAL_RANGES.get(range_key or field)
    if bounds:
        lo, hi, lo_inclusive = bounds
        if lo is not None and (xf < lo or (not lo_inclusive and xf <= lo)):
            return "BELOW_RANGE"
        if hi is not None and xf > hi:
            return "ABOVE_RANGE"
    return None


def require_number(field: str, x: Any, *, range_key: Optional[str] = None) -> float:
    """Return ``float(x)`` or raise ``InvalidInputError``."""
    reason = check_number(field, x, range_key=range_key)
    if reason:
        raise InvalidInputError(field, x, reason)
    return float(x)


def require_finite(field: str, x: Any) -> float:
    """Finite real number, no range check (for model-internal quantities)."""
    if not is_finite_number(x):
        raise InvalidInputError(field, x, "NAN" if isinstance(x, Real) and math.isnan(float(x)) else "NOT_FINITE")
    return float(x)


SITE_NUMERIC_FIELDS = (
    "lat", "lon", "lst_summer_c", "rural_ref_c", "ndvi", "impervious_pct", "annual_precip_mm",
    "summer_tmax_c", "winter_min_c", "et0_annual_mm", "solar_kwh_m2_day", "elevation_m", "slope_pct",
    "pilot_distance_km",
)


def site_issues(site: Any, fields: Iterable[str] = SITE_NUMERIC_FIELDS) -> list[tuple[str, Any, str]]:
    """Validate every *present* numeric field of a ``SiteData``.

    Missing (``None``) values are not reported here — completeness is checked
    separately so that GRAY/DATA_MISSING and GRAY/INVALID_DATA stay distinct.
    """
    issues: list[tuple[str, Any, str]] = []
    for f in fields:
        v = getattr(site, f, None)
        reason = check_number(f, v, allow_none=True)
        if reason:
            issues.append((f, v, reason))
    nb = getattr(site, "neighbor_elevations_m", None)
    if nb:
        for k, v in nb.items():
            reason = check_number(f"neighbor_elevations_m.{k}", v, range_key="elevation_m")
            if reason:
                issues.append((f"neighbor_elevations_m.{k}", v, reason))
    tmax, tmin = getattr(site, "summer_tmax_c", None), getattr(site, "winter_min_c", None)
    if is_finite_number(tmax) and is_finite_number(tmin) and tmin > tmax:
        issues.append(("winter_min_c", tmin, "WINTER_MIN_ABOVE_SUMMER_TMAX"))
    return issues


def find_non_finite(obj: Any, path: str = "") -> list[str]:
    """Paths of every NaN / ±inf float inside a nested dict/list structure."""
    bad: list[str] = []
    if isinstance(obj, float):
        if not math.isfinite(obj):
            bad.append(path or "<root>")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            bad.extend(find_non_finite(v, f"{path}.{k}" if path else str(k)))
    elif isinstance(obj, (list, tuple)):
        for i, v in enumerate(obj):
            bad.extend(find_non_finite(v, f"{path}[{i}]"))
    return bad

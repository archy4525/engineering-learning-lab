"""Whitelisted SymPy electrical engineering formula verifier.

Security invariant: NEVER calls eval(), exec(), or sympy.sympify() on untrusted text.
Only explicit, whitelisted symbolic formulas with typed numeric parameters are evaluated.
"""
from __future__ import annotations

import math
from typing import Any, Callable

import sympy as sp


def _num(params: dict[str, Any], key: str) -> sp.Float:
    val = params.get(key)
    if val is None or isinstance(val, bool) or not isinstance(val, (int, float)):
        raise ValueError(f"missing or non-numeric parameter: {key}")
    if not math.isfinite(float(val)):
        raise ValueError(f"non-finite parameter: {key}")
    return sp.Float(str(val), 15)


def _num_list(params: dict[str, Any], key: str) -> list[sp.Float]:
    vals = params.get(key)
    if not isinstance(vals, list) or not vals:
        raise ValueError(f"missing or empty list parameter: {key}")
    out = []
    for v in vals:
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(float(v)):
            raise ValueError(f"non-numeric list item in {key}")
        out.append(sp.Float(str(v), 15))
    return out


def _ohm_current(p: dict[str, Any]) -> tuple[float, str, str]:
    v, r = _num(p, "V"), _num(p, "R")
    if r <= 0:
        raise ValueError("R must be > 0")
    val = float(sp.N(v / r, 12))
    return val, "A", r"I = \frac{V}{R}"


def _ohm_voltage(p: dict[str, Any]) -> tuple[float, str, str]:
    i, r = _num(p, "I"), _num(p, "R")
    val = float(sp.N(i * r, 12))
    return val, "V", r"V = I \cdot R"


def _ohm_resistance(p: dict[str, Any]) -> tuple[float, str, str]:
    v, i = _num(p, "V"), _num(p, "I")
    if i == 0:
        raise ValueError("I must be != 0")
    val = float(sp.N(v / i, 12))
    return val, "Ω", r"R = \frac{V}{I}"


def _series_r(p: dict[str, Any]) -> tuple[float, str, str]:
    rs = _num_list(p, "R")
    val = float(sp.N(sum(rs), 12))
    return val, "Ω", r"R_{eq} = \sum R_i"


def _parallel_r(p: dict[str, Any]) -> tuple[float, str, str]:
    rs = _num_list(p, "R")
    if any(r <= 0 for r in rs):
        raise ValueError("all R must be > 0")
    inv = sum(sp.Integer(1) / r for r in rs)
    val = float(sp.N(sp.Integer(1) / inv, 12))
    return val, "Ω", r"\frac{1}{R_{eq}} = \sum \frac{1}{R_i}"


def _voltage_divider(p: dict[str, Any]) -> tuple[float, str, str]:
    vin, r1, r2 = _num(p, "Vin"), _num(p, "R1"), _num(p, "R2")
    if r1 + r2 <= 0:
        raise ValueError("R1 + R2 must be > 0")
    val = float(sp.N(vin * r2 / (r1 + r2), 12))
    return val, "V", r"V_{out} = V_{in}\frac{R_2}{R_1 + R_2}"


def _current_divider(p: dict[str, Any]) -> tuple[float, str, str]:
    it, r1, r2 = _num(p, "I"), _num(p, "R1"), _num(p, "R2")
    if r1 + r2 <= 0:
        raise ValueError("R1 + R2 must be > 0")
    val = float(sp.N(it * r2 / (r1 + r2), 12))
    return val, "A", r"I_1 = I\frac{R_2}{R_1 + R_2}"


def _power_vi(p: dict[str, Any]) -> tuple[float, str, str]:
    return float(sp.N(_num(p, "V") * _num(p, "I"), 12)), "W", r"P = V \cdot I"


def _power_v2r(p: dict[str, Any]) -> tuple[float, str, str]:
    v, r = _num(p, "V"), _num(p, "R")
    if r <= 0:
        raise ValueError("R must be > 0")
    return float(sp.N(v * v / r, 12)), "W", r"P = \frac{V^2}{R}"


def _rc_tau(p: dict[str, Any]) -> tuple[float, str, str]:
    r, c = _num(p, "R"), _num(p, "C")
    if r < 0 or c < 0:
        raise ValueError("R and C must be >= 0")
    return float(sp.N(r * c, 12)), "s", r"\tau = R C"


def _rc_charge_ratio(p: dict[str, Any]) -> tuple[float, str, str]:
    t, r, c = _num(p, "t"), _num(p, "R"), _num(p, "C")
    if r <= 0 or c <= 0:
        raise ValueError("R and C must be > 0")
    ratio = sp.Integer(1) - sp.exp(-t / (r * c))
    vs = _num(p, "Vs") if "Vs" in p else sp.Integer(100)
    unit = "V" if "Vs" in p else "%"
    return float(sp.N(vs * ratio, 12)), unit, r"V(t) = V_s\left(1 - e^{-t/RC}\right)"


def _rc_discharge(p: dict[str, Any]) -> tuple[float, str, str]:
    t, r, c, v0 = _num(p, "t"), _num(p, "R"), _num(p, "C"), _num(p, "V0")
    if r <= 0 or c <= 0:
        raise ValueError("R and C must be > 0")
    return float(sp.N(v0 * sp.exp(-t / (r * c)), 12)), "V", r"V(t) = V_0 e^{-t/RC}"


def _rl_tau(p: dict[str, Any]) -> tuple[float, str, str]:
    l_val, r = _num(p, "L"), _num(p, "R")
    if r <= 0:
        raise ValueError("R must be > 0")
    return float(sp.N(l_val / r, 12)), "s", r"\tau = \frac{L}{R}"


def _ac_rms(p: dict[str, Any]) -> tuple[float, str, str]:
    vp = _num(p, "Vpeak")
    val = float(sp.N(vp / sp.sqrt(2), 12))
    return val, "V", r"V_{rms} = \frac{V_{peak}}{\sqrt{2}}"


def _max_power(p: dict[str, Any]) -> tuple[float, str, str]:
    vth, rth = _num(p, "Vth"), _num(p, "Rth")
    if rth <= 0:
        raise ValueError("Rth must be > 0")
    return float(sp.N(vth * vth / (4 * rth), 12)), "W", r"P_{max} = \frac{V_{th}^2}{4 R_{th}}"


def _wheatstone(p: dict[str, Any]) -> tuple[float, str, str]:
    r1, r2, r3 = _num(p, "R1"), _num(p, "R2"), _num(p, "R3")
    if r1 <= 0:
        raise ValueError("R1 must be > 0")
    return float(sp.N(r2 * r3 / r1, 12)), "Ω", r"R_x = \frac{R_2 R_3}{R_1}"


WHITELIST: dict[str, Callable[[dict[str, Any]], tuple[float, str, str]]] = {
    "ohm_current": _ohm_current,
    "ohm_voltage": _ohm_voltage,
    "ohm_resistance": _ohm_resistance,
    "series_resistance": _series_r,
    "parallel_resistance": _parallel_r,
    "voltage_divider": _voltage_divider,
    "current_divider": _current_divider,
    "power_vi": _power_vi,
    "power_v2r": _power_v2r,
    "rc_tau": _rc_tau,
    "rc_charge": _rc_charge_ratio,
    "rc_discharge": _rc_discharge,
    "rl_tau": _rl_tau,
    "ac_rms": _ac_rms,
    "max_power": _max_power,
    "wheatstone_balance": _wheatstone,
}


def list_verifiers() -> list[str]:
    return sorted(WHITELIST.keys())


def verify_formula(
    verifier_key: str,
    params: dict[str, Any],
    claimed: float | None = None,
    rel_tol: float = 0.01,
    abs_tol: float = 1e-3,
) -> dict[str, Any]:
    """Evaluate a whitelisted formula and optionally compare against a claimed numeric answer."""
    fn = WHITELIST.get(verifier_key)
    if fn is None:
        return {"ok": False, "error": f"verifier_key not in whitelist: {verifier_key}", "whitelisted": False}
    try:
        expected, unit, latex = fn(params)
    except Exception as exc:
        return {"ok": False, "error": str(exc), "whitelisted": True}
    out: dict[str, Any] = {
        "ok": True,
        "whitelisted": True,
        "verifier_key": verifier_key,
        "expected": expected,
        "unit": unit,
        "latex": latex,
    }
    if claimed is not None:
        tol = max(abs(expected) * rel_tol, abs_tol)
        diff = abs(float(claimed) - expected)
        out["claimed"] = float(claimed)
        out["diff"] = diff
        out["matches"] = diff <= tol
        out["ok"] = out["matches"]
    return out

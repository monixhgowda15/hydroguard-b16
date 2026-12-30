"""BIS IS 10500:2012 Drinking Water Quality & Mineral-Balance Engine.

Course: 1BCP308, Batch B16, BIT Bengaluru (HydroGuard B16).
Pure, side-effect-free compliance evaluation and Water Quality Index (WQI) logic.
"""

from __future__ import annotations

from typing import Any, Literal

ALLOWED_SITE_IDS: tuple[str, ...] = (
    "PG-1 (V.V. Puram)",
    "PG-2 (V.V. Puram)",
    "Campus Floor 2",
)

STANDARD_NAME = "BIS IS 10500:2012"

# Centralized BIS IS 10500:2012 thresholds (no duplicated magic constants elsewhere)
BIS_THRESHOLDS: dict[str, dict[str, Any]] = {
    "tds": {
        "unit": "mg/L",
        "over_purified_max": 50.0,
        "optimal_max": 300.0,
        "acceptable_max": 500.0,
        "permissible_max": 2000.0,
        "bis_acceptable": "<= 500 mg/L",
        "bis_permissible": "<= 2000 mg/L (in absence of alternate source)",
    },
    "ph": {
        "unit": "pH",
        "min_safe": 6.5,
        "max_safe": 8.5,
        "bis_acceptable": "6.5 - 8.5",
        "bis_permissible": "No relaxation",
    },
    "turbidity": {
        "unit": "NTU",
        "acceptable_max": 1.0,
        "permissible_max": 5.0,
        "bis_acceptable": "<= 1.0 NTU",
        "bis_permissible": "<= 5.0 NTU",
    },
    "hardness": {
        "unit": "mg/L as CaCO3",
        "acceptable_max": 200.0,
        "permissible_max": 600.0,
        "bis_acceptable": "<= 200 mg/L",
        "bis_permissible": "<= 600 mg/L",
    },
    "chlorine": {
        "unit": "mg/L",
        "min_safe": 0.2,
        "max_safe": 1.0,
        "bis_acceptable": ">= 0.2 mg/L (min residual)",
        "bis_permissible": "<= 1.0 mg/L (when viral protection needed)",
    },
}

DataSource = Literal["MEASURED_FIELD", "SIMULATED_ESTIMATED"]


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _lerp(x: float, x0: float, x1: float, y0: float, y1: float) -> float:
    if x1 == x0:
        return y0
    t = _clamp((x - x0) / (x1 - x0), 0.0, 1.0)
    return y0 + t * (y1 - y0)


def classify_tds(tds: float) -> tuple[str, str]:
    t = BIS_THRESHOLDS["tds"]
    if tds < t["over_purified_max"]:
        return (
            "OVER_PURIFIED",
            "Warning: mineral-depleted RO water; low essential Ca/Mg ions, flat taste.",
        )
    if tds <= t["optimal_max"]:
        return (
            "OPTIMAL_BALANCED",
            "Ideal drinking range with balanced dissolved minerals.",
        )
    if tds <= t["acceptable_max"]:
        return (
            "ACCEPTABLE",
            "Within BIS IS 10500:2012 acceptable limit.",
        )
    if tds <= t["permissible_max"]:
        return (
            "PERMISSIBLE_HIGH",
            "Permissible only in absence of alternate source; RO recommended.",
        )
    return (
        "UNSAFE",
        "Exceeds BIS IS 10500:2012 permissible limit (> 2000 mg/L).",
    )


def classify_ph(ph: float) -> tuple[str, str]:
    p = BIS_THRESHOLDS["ph"]
    if ph < p["min_safe"]:
        return (
            "UNSAFE_ACIDIC",
            "Below BIS IS 10500:2012 lower limit (6.5); acidic water risks corrosion and flat/sour taste.",
        )
    if ph > p["max_safe"]:
        return (
            "UNSAFE_ALKALINE",
            "Above BIS IS 10500:2012 upper limit (8.5); alkaline scaling and bitter taste likely.",
        )
    return (
        "SAFE",
        "Within BIS IS 10500:2012 acceptable pH range (6.5 - 8.5).",
    )


def classify_turbidity(turbidity: float) -> tuple[str, str]:
    tb = BIS_THRESHOLDS["turbidity"]
    if turbidity <= tb["acceptable_max"]:
        return ("ACCEPTABLE", "Clear water within BIS acceptable limit (<= 1.0 NTU).")
    if turbidity <= tb["permissible_max"]:
        return (
            "PERMISSIBLE",
            "Noticeable suspended particles (1.01 - 5.0 NTU); sediment filtration recommended.",
        )
    return (
        "UNSAFE",
        "Exceeds BIS permissible limit (> 5.0 NTU); shields microbes and degrades UV-C disinfection.",
    )


def classify_hardness(hardness: float) -> tuple[str, str]:
    h = BIS_THRESHOLDS["hardness"]
    if hardness <= h["acceptable_max"]:
        return ("ACCEPTABLE", "Soft-to-moderate hardness within BIS acceptable limit.")
    if hardness <= h["permissible_max"]:
        return (
            "PERMISSIBLE",
            "Hard water (201 - 600 mg/L as CaCO3); expect mild scaling on kettles and heating elements.",
        )
    return (
        "UNSAFE",
        "Exceeds BIS permissible limit (> 600 mg/L as CaCO3); heavy scaling and poor palatability.",
    )


def classify_chlorine(chlorine: float, uv_disinfected: bool = False) -> tuple[str, str]:
    c = BIS_THRESHOLDS["chlorine"]
    if chlorine < c["min_safe"]:
        if uv_disinfected:
            return (
                "LOW_RESIDUAL_RISK",
                "Free residual chlorine < 0.2 mg/L; point-of-use UV-C active, avoid long tank storage.",
            )
        return (
            "LOW_RESIDUAL_RISK",
            "Free residual chlorine < 0.2 mg/L; limited protection against microbial regrowth.",
        )
    if chlorine <= c["max_safe"]:
        return (
            "SAFE_DISINFECTED",
            "Optimal free residual chlorine (0.2 - 1.0 mg/L) for safe disinfection.",
        )
    return (
        "EXCESS_CHLORINE",
        "Free residual chlorine exceeds 1.0 mg/L; activated carbon filtration recommended.",
    )


def assess_mineral_balance(tds: float, hardness: float, ph: float) -> dict[str, str]:
    if tds < 50.0:
        return {
            "status": "MINERAL_DEPLETED",
            "summary": (
                "Over-purified water (< 50 mg/L TDS) lacks adequate dissolved electrolytes "
                "such as calcium and magnesium; consider remineralization or TDS bypass blending."
            ),
            "estimated_ca_mg_profile": "Very low (depleted Ca2+/Mg2+ ions; flat taste profile)",
        }
    if tds <= 300.0:
        return {
            "status": "BALANCED_MINERALS",
            "summary": (
                "Ideal drinking mineral balance (50 - 300 mg/L TDS) supporting palatability "
                "and essential ionic retention."
            ),
            "estimated_ca_mg_profile": (
                "Balanced moderate Ca2+/Mg2+ profile"
                if hardness >= 40.0
                else "Light mineral profile within optimal TDS band"
            ),
        }
    if tds <= 500.0:
        return {
            "status": "MINERAL_RICH_ACCEPTABLE",
            "summary": (
                "Mineral-rich water (301 - 500 mg/L TDS) within BIS IS 10500:2012 acceptable limit; "
                "safe for regular consumption."
            ),
            "estimated_ca_mg_profile": "High-normal Ca2+/Mg2+ dissolved mineral load",
        }
    if tds <= 2000.0:
        return {
            "status": "EXCESS_DISSOLVED_SOLIDS",
            "summary": (
                "Elevated dissolved solids (501 - 2000 mg/L TDS); permissible only if no alternate "
                "source exists. Selective RO + remineralization advised."
            ),
            "estimated_ca_mg_profile": "Excess dissolved salts; likely elevated hardness/bicarbonates",
        }
    return {
        "status": "SEVERELY_ELEVATED_SOLIDS",
        "summary": (
            "Dissolved solids exceed BIS maximum permissible limit (> 2000 mg/L). "
            "Not suitable for direct drinking without high-rejection desalination."
        ),
        "estimated_ca_mg_profile": "Excessive dissolved ionic load (unsafe for direct consumption)",
    }


def compute_wqi(
    tds: float,
    ph: float,
    turbidity: float,
    hardness: float,
    chlorine: float,
    uv_disinfected: bool = False,
) -> float:
    """Compute a 0-100 BIS-weighted Water Quality Index (WQI)."""
    # TDS sub-index (weight 0.30)
    if tds < 50.0:
        si_tds = _lerp(tds, 0.0, 50.0, 52.0, 82.0)
    elif tds <= 300.0:
        si_tds = 100.0
    elif tds <= 500.0:
        si_tds = _lerp(tds, 300.0, 500.0, 96.0, 80.0)
    elif tds <= 2000.0:
        si_tds = _lerp(tds, 500.0, 2000.0, 80.0, 32.0)
    else:
        si_tds = _lerp(tds, 2000.0, 3500.0, 32.0, 0.0)

    # pH sub-index (weight 0.25)
    if 6.8 <= ph <= 7.8:
        si_ph = 100.0
    elif 6.5 <= ph < 6.8:
        si_ph = _lerp(ph, 6.5, 6.8, 86.0, 100.0)
    elif 7.8 < ph <= 8.5:
        si_ph = _lerp(ph, 7.8, 8.5, 100.0, 86.0)
    elif ph < 6.5:
        si_ph = _lerp(ph, 4.5, 6.5, 0.0, 55.0)
    else:
        si_ph = _lerp(ph, 8.5, 10.5, 55.0, 0.0)

    # Turbidity sub-index (weight 0.20)
    if turbidity <= 1.0:
        si_turb = _lerp(turbidity, 0.0, 1.0, 100.0, 90.0)
    elif turbidity <= 5.0:
        si_turb = _lerp(turbidity, 1.0, 5.0, 90.0, 52.0)
    else:
        si_turb = _lerp(turbidity, 5.0, 15.0, 52.0, 0.0)

    # Hardness sub-index (weight 0.15)
    if hardness <= 50.0:
        si_hard = _lerp(hardness, 0.0, 50.0, 84.0, 98.0)
    elif hardness <= 200.0:
        si_hard = _lerp(hardness, 50.0, 200.0, 98.0, 86.0)
    elif hardness <= 600.0:
        si_hard = _lerp(hardness, 200.0, 600.0, 86.0, 44.0)
    else:
        si_hard = _lerp(hardness, 600.0, 1200.0, 44.0, 0.0)

    # Free residual chlorine sub-index (weight 0.10)
    if 0.2 <= chlorine <= 1.0:
        si_chl = 100.0
    elif chlorine < 0.2:
        si_chl = 95.0 if uv_disinfected else _lerp(chlorine, 0.0, 0.2, 58.0, 82.0)
    else:
        si_chl = _lerp(chlorine, 1.0, 3.0, 74.0, 10.0)

    weighted = (
        0.30 * si_tds
        + 0.25 * si_ph
        + 0.20 * si_turb
        + 0.15 * si_hard
        + 0.10 * si_chl
    )
    return round(_clamp(weighted, 0.0, 100.0), 1)


def _build_recommendation(
    overall_verdict: str,
    tds_status: str,
    ph_status: str,
    turb_status: str,
    hard_status: str,
    chl_status: str,
    uv_disinfected: bool,
) -> str:
    actions: list[str] = []

    if overall_verdict == "SAFE_BALANCED":
        if uv_disinfected and chl_status == "LOW_RESIDUAL_RISK":
            return (
                "Water is safe and mineral-balanced under BIS IS 10500:2012 with UV-C microbial "
                "protection active. Consume directly and avoid long open storage."
            )
        return (
            "Water is safe, disinfected, and mineral-balanced under BIS IS 10500:2012. "
            "No RO membrane required; maintain routine sediment/carbon/tank cleaning schedules."
        )

    if tds_status == "UNSAFE":
        actions.append("Stop direct consumption; deploy RO desalination with pre-filtration and test output.")
    elif tds_status == "PERMISSIBLE_HIGH":
        actions.append("Use Sediment + Activated Carbon + RO with optional 10-15% TDS bypass or remineralizer.")
    elif tds_status == "OVER_PURIFIED":
        actions.append("Add an alkaline/calcite remineralizer (+35 to +55 mg/L) or adjust RO TDS controller bypass to reach 50-300 mg/L.")

    if ph_status == "UNSAFE_ACIDIC":
        actions.append("Correct acidic pH (< 6.5) using calcite/alkaline remineralization media.")
    elif ph_status == "UNSAFE_ALKALINE":
        actions.append("Investigate alkaline source (> 8.5 pH); neutralize or treat before consumption.")

    if turb_status == "UNSAFE":
        actions.append("Install/replace 5-micron PP sediment filter immediately before UV-C or RO stages.")
    elif turb_status == "PERMISSIBLE":
        actions.append("Add sediment pre-filtration to lower turbidity below 1.0 NTU.")

    if hard_status == "UNSAFE":
        actions.append("Apply RO or water softening to bring hardness below 200 mg/L as CaCO3.")
    elif hard_status == "PERMISSIBLE":
        actions.append("Monitor boiler/kettle scaling; consider hardness reduction if TDS also exceeds 500 mg/L.")

    if chl_status == "EXCESS_CHLORINE":
        actions.append("Use GAC/CTO activated carbon block to strip excess free chlorine.")
    elif chl_status == "LOW_RESIDUAL_RISK" and not uv_disinfected:
        actions.append("Add UV-C sterilization or maintain 0.2-0.5 mg/L residual chlorine for microbial safety.")

    return " ".join(actions) if actions else "Review water parameters and repeat sampling."


def analyze_water(
    tds: float,
    ph: float,
    turbidity: float = 0.5,
    hardness: float = 120.0,
    chlorine: float = 0.3,
    temp_c: float = 25.0,
    uv_disinfected: bool = False,
    data_source: DataSource = "SIMULATED_ESTIMATED",
) -> dict[str, Any]:
    """Evaluate water sample against BIS IS 10500:2012 limits and return full report."""
    tds_status, tds_note = classify_tds(tds)
    ph_status, ph_note = classify_ph(ph)
    turb_status, turb_note = classify_turbidity(turbidity)
    hard_status, hard_note = classify_hardness(hardness)
    chl_status, chl_note = classify_chlorine(chlorine, uv_disinfected=uv_disinfected)

    flags: list[str] = []
    if tds_status != "OPTIMAL_BALANCED" and tds_status != "ACCEPTABLE":
        flags.append(f"TDS:{tds_status}")
    if ph_status != "SAFE":
        flags.append(f"PH:{ph_status}")
    if turb_status != "ACCEPTABLE":
        flags.append(f"TURBIDITY:{turb_status}")
    if hard_status != "ACCEPTABLE":
        flags.append(f"HARDNESS:{hard_status}")
    if chl_status == "EXCESS_CHLORINE" or (chl_status == "LOW_RESIDUAL_RISK" and not uv_disinfected):
        flags.append(f"CHLORINE:{chl_status}")

    # Verdict priority: UNSAFE > CAUTION_PERMISSIBLE > MINERAL_DEPLETED > SAFE_BALANCED
    if (
        tds_status == "UNSAFE"
        or ph_status in ("UNSAFE_ACIDIC", "UNSAFE_ALKALINE")
        or turb_status == "UNSAFE"
        or hard_status == "UNSAFE"
    ):
        overall_verdict = "UNSAFE"
    elif (
        tds_status == "PERMISSIBLE_HIGH"
        or turb_status == "PERMISSIBLE"
        or hard_status == "PERMISSIBLE"
        or chl_status == "EXCESS_CHLORINE"
        or (chl_status == "LOW_RESIDUAL_RISK" and not uv_disinfected)
    ):
        overall_verdict = "CAUTION_PERMISSIBLE"
    elif tds_status == "OVER_PURIFIED":
        overall_verdict = "MINERAL_DEPLETED"
    else:
        overall_verdict = "SAFE_BALANCED"

    wqi_score = compute_wqi(
        tds=tds,
        ph=ph,
        turbidity=turbidity,
        hardness=hardness,
        chlorine=chlorine,
        uv_disinfected=uv_disinfected,
    )
    mineral_balance = assess_mineral_balance(tds=tds, hardness=hardness, ph=ph)
    recommendation = _build_recommendation(
        overall_verdict=overall_verdict,
        tds_status=tds_status,
        ph_status=ph_status,
        turb_status=turb_status,
        hard_status=hard_status,
        chl_status=chl_status,
        uv_disinfected=uv_disinfected,
    )

    return {
        "data_source": data_source,
        "standard": STANDARD_NAME,
        "overall_verdict": overall_verdict,
        "wqi_score": wqi_score,
        "wqi_data_source": "SIMULATED_ESTIMATED",
        "mineral_balance": mineral_balance,
        "parameters": {
            "tds": {
                "value": round(float(tds), 1),
                "unit": BIS_THRESHOLDS["tds"]["unit"],
                "status": tds_status,
                "bis_acceptable": BIS_THRESHOLDS["tds"]["bis_acceptable"],
                "bis_permissible": BIS_THRESHOLDS["tds"]["bis_permissible"],
                "note": tds_note,
            },
            "ph": {
                "value": round(float(ph), 2),
                "unit": BIS_THRESHOLDS["ph"]["unit"],
                "status": ph_status,
                "bis_acceptable": BIS_THRESHOLDS["ph"]["bis_acceptable"],
                "bis_permissible": BIS_THRESHOLDS["ph"]["bis_permissible"],
                "note": ph_note,
            },
            "turbidity": {
                "value": round(float(turbidity), 2),
                "unit": BIS_THRESHOLDS["turbidity"]["unit"],
                "status": turb_status,
                "bis_acceptable": BIS_THRESHOLDS["turbidity"]["bis_acceptable"],
                "bis_permissible": BIS_THRESHOLDS["turbidity"]["bis_permissible"],
                "note": turb_note,
            },
            "hardness": {
                "value": round(float(hardness), 1),
                "unit": BIS_THRESHOLDS["hardness"]["unit"],
                "status": hard_status,
                "bis_acceptable": BIS_THRESHOLDS["hardness"]["bis_acceptable"],
                "bis_permissible": BIS_THRESHOLDS["hardness"]["bis_permissible"],
                "note": hard_note,
            },
            "chlorine": {
                "value": round(float(chlorine), 2),
                "unit": BIS_THRESHOLDS["chlorine"]["unit"],
                "status": chl_status,
                "bis_acceptable": BIS_THRESHOLDS["chlorine"]["bis_acceptable"],
                "bis_permissible": BIS_THRESHOLDS["chlorine"]["bis_permissible"],
                "note": chl_note,
            },
        },
        "recommendation": recommendation,
        "flags": flags,
    }

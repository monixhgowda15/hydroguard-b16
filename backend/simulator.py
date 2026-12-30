"""Interactive Filtration Train, Smart Recommender & Maintenance Estimator.

All outputs from this module carry ``data_source: "SIMULATED_ESTIMATED"``
per 1BCP308 data integrity rules (never blended with ``MEASURED_FIELD`` logs).
"""

from __future__ import annotations

from typing import Any

from backend.standards import analyze_water

RO_RECOVERY_PCT = 28.0
RO_REJECT_PCT = 72.0
RO_REJECT_PER_LITER_PURIFIED = round(RO_REJECT_PCT / RO_RECOVERY_PCT, 2)  # 2.57 L/L

# Anonymised baseline water source presets for simulation & digital twin demo
WATER_PRESETS: dict[str, dict[str, Any]] = {
    "cauvery_municipal": {
        "label": "Cauvery Municipal Supply",
        "description": "Low-TDS Bengaluru municipal water; UV-C + Sediment/Carbon typically ideal (no RO needed).",
        "tds": 140.0,
        "ph": 7.3,
        "turbidity": 0.8,
        "hardness": 85.0,
        "chlorine": 0.35,
        "temp_c": 25.0,
    },
    "bengaluru_borewell": {
        "label": "Moderate Borewell (V.V. Puram Typical)",
        "description": "Moderately hard borewell feed exceeding BIS acceptable TDS (500 mg/L).",
        "tds": 780.0,
        "ph": 7.6,
        "turbidity": 2.4,
        "hardness": 380.0,
        "chlorine": 0.05,
        "temp_c": 26.2,
    },
    "hard_borewell_high_tds": {
        "label": "High-TDS Hard Borewell",
        "description": "Heavy dissolved solids and scaling risk; RO + remineralizer / bypass recommended.",
        "tds": 1240.0,
        "ph": 7.9,
        "turbidity": 4.2,
        "hardness": 560.0,
        "chlorine": 0.02,
        "temp_c": 26.8,
    },
    "over_purified_ro": {
        "label": "Over-Purified RO Permeate",
        "description": "Mineral-depleted RO output (< 50 mg/L TDS, mildly acidic); remineralization advised.",
        "tds": 34.0,
        "ph": 6.3,
        "turbidity": 0.2,
        "hardness": 18.0,
        "chlorine": 0.0,
        "temp_c": 24.8,
    },
    "turbid_tank_water": {
        "label": "Turbid Overhead Tank Feed",
        "description": "Elevated suspended solids (> 5 NTU) capable of shadowing UV-C sterilization.",
        "tds": 420.0,
        "ph": 7.2,
        "turbidity": 8.5,
        "hardness": 210.0,
        "chlorine": 0.05,
        "temp_c": 27.1,
    },
    "extreme_unsafe_borewell": {
        "label": "Extreme Non-Compliant Borewell",
        "description": "Exceeds BIS permissible TDS (> 2000 mg/L), alkaline pH, and high hardness.",
        "tds": 2250.0,
        "ph": 8.8,
        "turbidity": 6.5,
        "hardness": 720.0,
        "chlorine": 0.0,
        "temp_c": 27.5,
    },
}


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def recommend_filtration_train(
    tds: float,
    ph: float,
    turbidity: float = 0.8,
    hardness: float = 120.0,
    chlorine: float = 0.3,
    temp_c: float = 25.0,
) -> dict[str, Any]:
    """Return the minimum optimal filtration train for the given raw water."""
    rationale: list[str] = []

    use_sediment = turbidity > 0.5 or tds > 300.0
    use_carbon = chlorine > 0.2 or turbidity > 1.0 or tds > 300.0
    use_ro = tds > 500.0 or hardness > 300.0
    use_uv = True
    use_remineralizer = False
    bypass_pct = 0.0

    # Ensure sediment precedes UV when turbidity risks shadowing UV-C (> 5 NTU)
    if turbidity > 5.0:
        use_sediment = True
        rationale.append(
            f"Raw turbidity ({turbidity:.1f} NTU) exceeds 5.0 NTU; 5-micron sediment filtration is mandatory before UV-C or RO."
        )
    elif use_sediment:
        rationale.append(
            "5-micron PP sediment stage protects downstream cartridges from silt and particulate fouling."
        )

    if use_carbon:
        if chlorine > 0.2:
            rationale.append(
                f"Activated carbon removes residual chlorine ({chlorine:.2f} mg/L) to improve taste and protect membranes."
            )
        else:
            rationale.append(
                "Activated carbon polishes odor, organics, and residual turbidity prior to disinfection."
            )

    sim_tds = float(tds)
    sim_ph = float(ph)
    if use_carbon:
        sim_tds *= 0.97

    if use_ro:
        if tds > 500.0:
            rationale.append(
                f"Raw TDS ({tds:.0f} mg/L) exceeds BIS acceptable limit (500 mg/L); RO membrane is recommended."
            )
        if hardness > 300.0:
            rationale.append(
                f"Hardness ({hardness:.0f} mg/L as CaCO3) is elevated; RO prevents heavy scaling and improves palatability."
            )

        pure_ro_tds = sim_tds * 0.10
        pure_ro_ph = _clamp(sim_ph - 0.35, 0.0, 14.0)

        # If pure RO would strip minerals below 50 mg/L or drop pH below 6.5, restore balance
        if 500.0 < tds <= 1200.0 and hardness <= 500.0 and pure_ro_tds < 95.0:
            bypass_pct = 12.0 if tds <= 900.0 else 8.0
            b = bypass_pct / 100.0
            sim_tds = (1.0 - b) * pure_ro_tds + b * sim_tds
            sim_ph = (1.0 - b) * pure_ro_ph + b * sim_ph
            rationale.append(
                f"Configure TDS controller bypass (~{bypass_pct:.0f}%) to avoid over-purified water and reduce reject waste."
            )
        else:
            sim_tds = pure_ro_tds
            sim_ph = pure_ro_ph

        if sim_tds < 50.0 or sim_ph < 6.5:
            use_remineralizer = True
            delta_tds = 55.0 if sim_tds < 50.0 else (45.0 if sim_tds <= 150.0 else 35.0)
            sim_tds += delta_tds
            sim_ph = sim_ph if sim_ph > 8.2 else min(8.2, sim_ph + 0.45)
            rationale.append(
                "Add alkaline/calcite remineralizer to restore essential Ca/Mg minerals and lift pH back into 6.5-8.5."
            )
        water_saved = round(bypass_pct / 100.0 * RO_REJECT_PER_LITER_PURIFIED, 2)
    else:
        bypass_ro_msg = (
            f"Bypass RO membrane: raw TDS ({tds:.0f} mg/L) and hardness ({hardness:.0f} mg/L) "
            f"are already within acceptable bounds; bypassing RO preserves natural minerals and "
            f"saves ~{RO_REJECT_PER_LITER_PURIFIED:.2f} L reject water per 1 L purified."
        )
        rationale.append(bypass_ro_msg)
        if sim_tds < 50.0 or sim_ph < 6.5:
            use_remineralizer = True
            delta_tds = 55.0 if sim_tds < 50.0 else 45.0
            sim_tds += delta_tds
            sim_ph = sim_ph if sim_ph > 8.2 else min(8.2, sim_ph + 0.45)
            rationale.append(
                "Input water is already mineral-depleted or mildly acidic; add remineralizer media to rebalance minerals and pH."
            )
        water_saved = RO_REJECT_PER_LITER_PURIFIED

    rationale.append(
        "Keep 11W UV-C sterilizer enabled as a zero-waste microbial barrier (effective when incoming turbidity <= 5.0 NTU)."
    )

    stage_names = []
    if use_sediment:
        stage_names.append("Sediment")
    if use_carbon:
        stage_names.append("Carbon")
    if use_ro:
        stage_names.append("RO")
    if use_uv:
        stage_names.append("UV-C")
    if use_remineralizer:
        stage_names.append("Remineralizer")

    if not use_ro:
        summary = (
            f"Recommended minimum train: {' + '.join(stage_names)}. "
            f"Bypass RO to preserve minerals and prevent ~{RO_REJECT_PER_LITER_PURIFIED:.2f} L/L reject-water waste."
        )
    else:
        summary = (
            f"Recommended minimum train: {' + '.join(stage_names)}"
            + (f" ({bypass_pct:.0f}% TDS bypass)" if bypass_pct > 0 else "")
            + "."
        )

    return {
        "data_source": "SIMULATED_ESTIMATED",
        "recommended_stages": {
            "sediment": use_sediment,
            "activated_carbon": use_carbon,
            "ro_membrane": use_ro,
            "uv_sterilizer": use_uv,
            "remineralizer": use_remineralizer,
        },
        "recommended_tds_bypass_pct": round(bypass_pct, 1),
        "bypass_ro": not use_ro,
        "projected_output_tds": round(sim_tds, 1),
        "projected_output_ph": round(sim_ph, 2),
        "water_saved_liters_per_liter": water_saved,
        "summary": summary,
        "rationale": rationale,
    }


def simulate_filtration(
    tds: float,
    ph: float,
    turbidity: float = 0.8,
    hardness: float = 120.0,
    chlorine: float = 0.3,
    temp_c: float = 25.0,
    stages: dict[str, bool] | None = None,
    tds_controller_bypass_pct: float = 0.0,
) -> dict[str, Any]:
    """Simulate stage-by-stage water filtration physics with intermediate traces."""
    active_stages = {
        "sediment": True,
        "activated_carbon": True,
        "ro_membrane": False,
        "uv_sterilizer": True,
        "remineralizer": False,
    }
    if stages:
        for key in active_stages:
            if key in stages:
                active_stages[key] = bool(stages[key])

    bypass_pct = _clamp(float(tds_controller_bypass_pct), 0.0, 30.0)

    cur_tds = float(tds)
    cur_ph = float(ph)
    cur_turb = float(turbidity)
    cur_hard = float(hardness)
    cur_chl = float(chlorine)
    cur_temp = float(temp_c)

    microbial_safety = "UNSTERILIZED (no UV-C stage active)"
    uv_effective = False
    warnings: list[str] = []

    raw_analysis = analyze_water(
        tds=cur_tds,
        ph=cur_ph,
        turbidity=cur_turb,
        hardness=cur_hard,
        chlorine=cur_chl,
        temp_c=cur_temp,
        uv_disinfected=False,
        data_source="SIMULATED_ESTIMATED",
    )

    stages_trace: list[dict[str, Any]] = [
        {
            "stage_key": "raw_input",
            "stage_name": "Raw Feed Water",
            "step_index": 0,
            "active": True,
            "tds": round(cur_tds, 1),
            "ph": round(cur_ph, 2),
            "turbidity": round(cur_turb, 2),
            "hardness": round(cur_hard, 1),
            "chlorine": round(cur_chl, 2),
            "temp_c": round(cur_temp, 1),
            "delta_tds": 0.0,
            "delta_ph": 0.0,
            "delta_turbidity": 0.0,
            "microbial_safety": microbial_safety,
            "warning": None,
            "note": "Unfiltered inlet sample before treatment stages.",
        }
    ]

    step = 0

    def _record_stage(
        key: str,
        name: str,
        prev_tds: float,
        prev_ph: float,
        prev_turb: float,
        note: str,
        warning: str | None = None,
    ) -> None:
        nonlocal step
        step += 1
        if warning:
            warnings.append(warning)
        stages_trace.append(
            {
                "stage_key": key,
                "stage_name": name,
                "step_index": step,
                "active": True,
                "tds": round(cur_tds, 1),
                "ph": round(cur_ph, 2),
                "turbidity": round(cur_turb, 2),
                "hardness": round(cur_hard, 1),
                "chlorine": round(cur_chl, 2),
                "temp_c": round(cur_temp, 1),
                "delta_tds": round(cur_tds - prev_tds, 1),
                "delta_ph": round(cur_ph - prev_ph, 2),
                "delta_turbidity": round(cur_turb - prev_turb, 2),
                "microbial_safety": microbial_safety,
                "warning": warning,
                "note": note,
            }
        )

    # 1. Sediment Filter (5-micron PP)
    if active_stages["sediment"]:
        p_tds, p_ph, p_turb = cur_tds, cur_ph, cur_turb
        cur_turb *= 0.30
        _record_stage(
            "sediment",
            "Sediment Filter (5-micron PP)",
            p_tds,
            p_ph,
            p_turb,
            "Reduces turbidity by 70%; dissolved solids (TDS) unchanged.",
        )

    # 2. Activated Carbon (GAC/CTO)
    if active_stages["activated_carbon"]:
        p_tds, p_ph, p_turb = cur_tds, cur_ph, cur_turb
        cur_chl *= 0.10
        cur_turb *= 0.70
        cur_tds *= 0.97
        _record_stage(
            "activated_carbon",
            "Activated Carbon (GAC/CTO)",
            p_tds,
            p_ph,
            p_turb,
            "Reduces free chlorine by 90%, turbidity by 30%, and TDS by 3%.",
        )

    # 3. RO Membrane (75-100 GPD TFC)
    ro_active = active_stages["ro_membrane"]
    if ro_active:
        p_tds, p_ph, p_turb = cur_tds, cur_ph, cur_turb
        pre_ro_tds = cur_tds
        pre_ro_hard = cur_hard
        pre_ro_turb = cur_turb
        pre_ro_chl = cur_chl
        pre_ro_ph = cur_ph

        perm_tds = pre_ro_tds * 0.10
        perm_hard = pre_ro_hard * 0.08
        perm_turb = pre_ro_turb * 0.15
        perm_ph = _clamp(pre_ro_ph - 0.35, 0.0, 14.0)
        perm_chl = pre_ro_chl * 0.15

        b = bypass_pct / 100.0
        cur_tds = (1.0 - b) * perm_tds + b * pre_ro_tds
        cur_hard = (1.0 - b) * perm_hard + b * pre_ro_hard
        cur_turb = (1.0 - b) * perm_turb + b * pre_ro_turb
        cur_ph = _clamp((1.0 - b) * perm_ph + b * pre_ro_ph, 0.0, 14.0)
        cur_chl = (1.0 - b) * perm_chl + b * pre_ro_chl

        ro_warning = None
        if not active_stages["sediment"] and pre_ro_turb > 2.0:
            ro_warning = (
                "RO membrane operated without sediment pre-filter on elevated turbidity; "
                "expect accelerated membrane fouling."
            )
        elif not active_stages["activated_carbon"] and pre_ro_chl > 0.2:
            ro_warning = (
                "Free chlorine entering TFC RO membrane without activated carbon can oxidize "
                "and permanently damage the membrane."
            )

        bypass_note = (
            f" TDS controller bypass set to {bypass_pct:.0f}% blending pre-RO water."
            if bypass_pct > 0.0
            else ""
        )
        _record_stage(
            "ro_membrane",
            "RO Membrane (75-100 GPD TFC)",
            p_tds,
            p_ph,
            p_turb,
            (
                "Reduces TDS by 90%, hardness by 92%, turbidity by 85%, and lowers pH by 0.35 "
                "(dissolved CO2 shift). Recovery 28% / reject 72% (~2.57 L wasted per 1 L purified)."
                + bypass_note
            ),
            warning=ro_warning,
        )

    # 4. UV-C Sterilizer (11W)
    if active_stages["uv_sterilizer"]:
        p_tds, p_ph, p_turb = cur_tds, cur_ph, cur_turb
        uv_warning = None
        if cur_turb <= 5.0:
            microbial_safety = "STERILIZED (99.9% estimated log-reduction)"
            uv_effective = True
            uv_note = (
                f"Incoming turbidity ({cur_turb:.2f} NTU <= 5.0 NTU) allows effective 11W UV-C "
                "penetration without altering TDS or pH."
            )
        else:
            microbial_safety = "UV_SHADOWING_WARNING (turbidity > 5.0 NTU)"
            uv_effective = False
            uv_warning = (
                f"UV-C effectiveness degraded: incoming turbidity is {cur_turb:.2f} NTU (> 5.0 NTU). "
                "Suspended particles shield pathogens; add Sediment filtration upstream."
            )
            uv_note = "UV-C stage active, but suspended turbidity exceeds 5.0 NTU threshold."

        _record_stage(
            "uv_sterilizer",
            "UV-C Sterilizer (11W)",
            p_tds,
            p_ph,
            p_turb,
            uv_note,
            warning=uv_warning,
        )

    # 5. Remineralizer (Alkaline / Calcite Cartridge)
    if active_stages["remineralizer"]:
        p_tds, p_ph, p_turb = cur_tds, cur_ph, cur_turb
        # Deterministic calcite dissolution between +35 and +55 mg/L
        if cur_tds < 50.0:
            mineral_add = 55.0
        elif cur_tds <= 150.0:
            mineral_add = 45.0
        else:
            mineral_add = 35.0
        cur_tds += mineral_add
        cur_hard += round(mineral_add * 0.5, 1)
        if cur_ph <= 8.2:
            cur_ph = min(8.2, cur_ph + 0.45)

        _record_stage(
            "remineralizer",
            "Alkaline / Calcite Remineralizer",
            p_tds,
            p_ph,
            p_turb,
            (
                f"Restores +{mineral_add:.0f} mg/L beneficial Ca/Mg mineral TDS and lifts pH "
                "by +0.45 (clamped <= 8.2) to counter over-purified flat RO water."
            ),
        )

    final_analysis = analyze_water(
        tds=cur_tds,
        ph=cur_ph,
        turbidity=cur_turb,
        hardness=cur_hard,
        chlorine=cur_chl,
        temp_c=cur_temp,
        uv_disinfected=uv_effective,
        data_source="SIMULATED_ESTIMATED",
    )

    if ro_active:
        effective_reject = round(
            (1.0 - bypass_pct / 100.0) * RO_REJECT_PER_LITER_PURIFIED, 2
        )
        ro_reject_metrics = {
            "ro_active": True,
            "recovery_rate_pct": RO_RECOVERY_PCT,
            "reject_rate_pct": RO_REJECT_PCT,
            "reject_liters_per_liter_purified": RO_REJECT_PER_LITER_PURIFIED,
            "tds_controller_bypass_pct": round(bypass_pct, 1),
            "effective_reject_liters_per_liter_output": effective_reject,
        }
    else:
        ro_reject_metrics = {
            "ro_active": False,
            "recovery_rate_pct": 100.0,
            "reject_rate_pct": 0.0,
            "reject_liters_per_liter_purified": 0.0,
            "tds_controller_bypass_pct": 0.0,
            "effective_reject_liters_per_liter_output": 0.0,
        }

    smart_rec = recommend_filtration_train(
        tds=tds,
        ph=ph,
        turbidity=turbidity,
        hardness=hardness,
        chlorine=chlorine,
        temp_c=temp_c,
    )

    return {
        "data_source": "SIMULATED_ESTIMATED",
        "stages_trace": stages_trace,
        "raw_analysis": raw_analysis,
        "final_analysis": final_analysis,
        "ro_reject_metrics": ro_reject_metrics,
        "microbial_safety": microbial_safety,
        "warnings": warnings,
        "smart_recommendation": smart_rec,
    }


def _status_badge(remaining_pct: float, is_overdue: bool) -> str:
    if is_overdue or remaining_pct < 15.0:
        return "RED"
    if remaining_pct <= 35.0:
        return "AMBER"
    return "GREEN"


def estimate_maintenance(
    residents: int = 40,
    liters_per_person_day: float = 3.5,
    input_tds: float = 780.0,
    turbidity: float = 1.5,
    days_since_sediment: int = 0,
    days_since_carbon: int = 0,
    days_since_ro: int = 0,
    days_since_tank_clean: int = 0,
    uses_ro: bool = True,
) -> dict[str, Any]:
    """Estimate daily demand, RO reject water, filter life, and INR cost savings."""
    daily_purified = round(float(residents) * float(liters_per_person_day), 1)
    monthly_purified = round(daily_purified * 30.0, 1)

    if uses_ro:
        daily_reject = round(daily_purified * (RO_REJECT_PCT / RO_RECOVERY_PCT), 1)
        monthly_reject = round(daily_reject * 30.0, 1)
    else:
        daily_reject = 0.0
        monthly_reject = 0.0

    # Load-adjusted cycle lengths (inversely scaled with TDS / turbidity load)
    turb_factor = 1.0 if turbidity <= 1.0 else (1.0 + 0.15 * min(turbidity - 1.0, 9.0))
    tds_sed_factor = 1.0 if input_tds <= 500.0 else (1.0 + 0.0004 * (input_tds - 500.0))
    eff_sed_days = max(30, round(120.0 / (turb_factor * tds_sed_factor)))

    sed_overdue = days_since_sediment >= eff_sed_days
    sed_rem_pct = round(_clamp((1.0 - days_since_sediment / eff_sed_days) * 100.0, 0.0, 100.0), 1)

    tds_carbon_factor = 1.0 if input_tds <= 700.0 else (1.0 + 0.0002 * (input_tds - 700.0))
    carbon_turb_penalty = 1.15 if sed_overdue else 1.0
    eff_carbon_days = max(60, round(240.0 / (tds_carbon_factor * carbon_turb_penalty)))
    carbon_overdue = days_since_carbon >= eff_carbon_days
    carbon_rem_pct = round(
        _clamp((1.0 - days_since_carbon / eff_carbon_days) * 100.0, 0.0, 100.0), 1
    )

    tds_ro_factor = 1.0 if input_tds <= 800.0 else (1.0 + 0.0007 * (input_tds - 800.0))
    ro_fouling_penalty = 1.35 if sed_overdue else 1.0
    eff_ro_days = max(120, round(540.0 / (tds_ro_factor * ro_fouling_penalty)))
    ro_overdue = days_since_ro >= eff_ro_days
    ro_rem_pct = round(_clamp((1.0 - days_since_ro / eff_ro_days) * 100.0, 0.0, 100.0), 1)

    eff_tank_days = 90
    tank_overdue = days_since_tank_clean >= eff_tank_days
    tank_rem_pct = round(
        _clamp((1.0 - days_since_tank_clean / eff_tank_days) * 100.0, 0.0, 100.0), 1
    )

    def _component(
        key: str,
        name: str,
        base_days: int,
        eff_days: int,
        elapsed: int,
        rem_pct: float,
        overdue: bool,
        unit_cost_inr: int,
        note: str,
    ) -> dict[str, Any]:
        remaining = max(0, eff_days - elapsed)
        days_past = max(0, elapsed - eff_days)
        return {
            "component_key": key,
            "component_name": name,
            "base_cycle_days": base_days,
            "effective_cycle_days": eff_days,
            "days_elapsed": elapsed,
            "days_remaining": remaining,
            "days_overdue": days_past,
            "remaining_life_pct": rem_pct,
            "status": _status_badge(rem_pct, overdue),
            "unit_cost_inr": unit_cost_inr,
            "notes": note,
        }

    sed_cost = 350
    carbon_cost = 550
    ro_cost = 2200
    tank_cost = 1500

    components = [
        _component(
            "sediment",
            "Sediment Filter (5-micron PP)",
            120,
            eff_sed_days,
            days_since_sediment,
            sed_rem_pct,
            sed_overdue,
            sed_cost,
            (
                f"Adjusted from 120d baseline for {turbidity:.1f} NTU turbidity and {input_tds:.0f} mg/L TDS."
                + (" Overdue: replace now to protect downstream RO/carbon stages." if sed_overdue else "")
            ),
        ),
        _component(
            "activated_carbon",
            "Activated Carbon Block (GAC/CTO)",
            240,
            eff_carbon_days,
            days_since_carbon,
            carbon_rem_pct,
            carbon_overdue,
            carbon_cost,
            (
                "Adjusted from 240d baseline for dissolved load."
                + (" Accelerated depletion due to overdue sediment filter." if sed_overdue else "")
            ),
        ),
    ]

    if uses_ro:
        components.append(
            _component(
                "ro_membrane",
                "RO Membrane (75-100 GPD TFC)",
                540,
                eff_ro_days,
                days_since_ro,
                ro_rem_pct,
                ro_overdue,
                ro_cost,
                (
                    f"Adjusted from 540d baseline for {input_tds:.0f} mg/L feed TDS."
                    + (
                        " Accelerated fouling penalty applied because sediment filter is overdue."
                        if sed_overdue
                        else ""
                    )
                ),
            )
        )

    components.append(
        _component(
            "overhead_tank",
            "Overhead Storage Tank Cleaning",
            90,
            eff_tank_days,
            days_since_tank_clean,
            tank_rem_pct,
            tank_overdue,
            tank_cost,
            "Standard 90-day hygiene disinfection cycle for PG/hostel overhead storage tanks.",
        )
    )

    statuses = {c["status"] for c in components}
    if "RED" in statuses:
        overall_status = "RED"
    elif "AMBER" in statuses:
        overall_status = "AMBER"
    else:
        overall_status = "GREEN"

    # Estimated annualized INR servicing cost vs reactive fouling cost
    preventive_annual = (
        (365.0 / eff_sed_days) * sed_cost
        + (365.0 / eff_carbon_days) * carbon_cost
        + ((365.0 / eff_ro_days) * ro_cost if uses_ro else 0.0)
        + (365.0 / eff_tank_days) * tank_cost
    )
    if uses_ro:
        # Reactive scenario: skipped sediment changes cause ~2.2x premature RO membrane failures + service callouts
        reactive_annual = (
            (365.0 / (eff_sed_days * 1.4)) * sed_cost
            + (365.0 / (eff_carbon_days * 1.2)) * carbon_cost
            + (365.0 / max(120.0, eff_ro_days / 2.2)) * ro_cost
            + (365.0 / eff_tank_days) * tank_cost
            + 1200.0  # emergency service/descaling visits
        )
    else:
        # Non-RO reactive scenario: skipped tank/pre-filter cleaning -> emergency sanitization + callout
        reactive_annual = preventive_annual + 1400.0

    preventive_inr = round(preventive_annual)
    reactive_inr = max(preventive_inr, round(reactive_annual))
    savings_inr = reactive_inr - preventive_inr

    return {
        "data_source": "SIMULATED_ESTIMATED",
        "residents": residents,
        "liters_per_person_day": float(liters_per_person_day),
        "daily_purified_liters": daily_purified,
        "monthly_purified_liters": monthly_purified,
        "daily_reject_liters": daily_reject,
        "monthly_reject_liters": monthly_reject,
        "uses_ro": uses_ro,
        "components": components,
        "overall_status": overall_status,
        "estimated_annual_preventive_cost_inr": preventive_inr,
        "estimated_annual_reactive_cost_inr": reactive_inr,
        "estimated_preventive_savings_inr": savings_inr,
        "currency": "INR",
        "cost_assumptions": (
            "Illustrative Bengaluru PG-scale INR estimates: Sediment Rs 350, Carbon Rs 550, "
            "RO Membrane Rs 2,200, Tank Clean Rs 1,500; reactive scenario assumes premature RO "
            "membrane fouling and emergency service callouts."
        ),
    }

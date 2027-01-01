"""Comprehensive unit & API verification suite for HydroGuard B16 backend."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
import sys
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.database import (
    create_field_log,
    init_db,
    list_field_logs,
    list_sites,
)
from backend.hardware_bridge import (
    HardwareBridge,
    format_lcd_lines,
    format_serial_packet,
    parse_serial_packet,
)
from backend.main import app
from backend.simulator import (
    estimate_maintenance,
    recommend_filtration_train,
    simulate_filtration,
)
from backend.standards import ALLOWED_SITE_IDS, analyze_water

VALID_SOURCES = {"MEASURED_FIELD", "SIMULATED_ESTIMATED"}


@pytest.fixture()
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db_file = tmp_path / "test_hydroguard.db"
    monkeypatch.setenv("HYDROGUARD_DB_PATH", str(db_file))
    init_db(db_file)
    return db_file


@pytest.fixture()
def client(isolated_db: Path) -> TestClient:
    with TestClient(app) as tc:
        yield tc


@pytest.fixture()
def admin_headers(client: TestClient) -> dict[str, str]:
    resp = client.post("/api/admin/login", json={"pin": "B16-ADMIN"})
    assert resp.status_code == 200
    return {"X-Admin-Token": resp.json()["token"]}


# ---------------------------------------------------------------------------
# 1. BIS IS 10500:2012 Standards Engine
# ---------------------------------------------------------------------------


def test_tds_over_purified_mineral_depleted():
    res = analyze_water(tds=35, ph=7.0, turbidity=0.2, hardness=20, chlorine=0.3)
    assert res["parameters"]["tds"]["status"] == "OVER_PURIFIED"
    assert res["mineral_balance"]["status"] == "MINERAL_DEPLETED"
    assert res["overall_verdict"] == "MINERAL_DEPLETED"
    assert res["data_source"] == "SIMULATED_ESTIMATED"
    assert 0 <= res["wqi_score"] < 100


def test_tds_optimal_balanced():
    res = analyze_water(tds=180, ph=7.3, turbidity=0.5, hardness=110, chlorine=0.35)
    assert res["parameters"]["tds"]["status"] == "OPTIMAL_BALANCED"
    assert res["parameters"]["ph"]["status"] == "SAFE"
    assert res["parameters"]["turbidity"]["status"] == "ACCEPTABLE"
    assert res["parameters"]["hardness"]["status"] == "ACCEPTABLE"
    assert res["parameters"]["chlorine"]["status"] == "SAFE_DISINFECTED"
    assert res["overall_verdict"] == "SAFE_BALANCED"
    assert res["wqi_score"] >= 90.0


@pytest.mark.parametrize(
    ("tds", "expected_tds_status", "expected_verdict"),
    [
        (49.9, "OVER_PURIFIED", "MINERAL_DEPLETED"),
        (50.0, "OPTIMAL_BALANCED", "SAFE_BALANCED"),
        (300.0, "OPTIMAL_BALANCED", "SAFE_BALANCED"),
        (301.0, "ACCEPTABLE", "SAFE_BALANCED"),
        (500.0, "ACCEPTABLE", "SAFE_BALANCED"),
        (501.0, "PERMISSIBLE_HIGH", "CAUTION_PERMISSIBLE"),
        (1200.0, "PERMISSIBLE_HIGH", "CAUTION_PERMISSIBLE"),
        (2000.0, "PERMISSIBLE_HIGH", "CAUTION_PERMISSIBLE"),
        (2001.0, "UNSAFE", "UNSAFE"),
    ],
)
def test_tds_boundaries(tds: float, expected_tds_status: str, expected_verdict: str):
    res = analyze_water(tds=tds, ph=7.2, turbidity=0.5, hardness=120, chlorine=0.3)
    assert res["parameters"]["tds"]["status"] == expected_tds_status
    assert res["overall_verdict"] == expected_verdict


def test_ph_turbidity_hardness_chlorine_edge_cases():
    acid = analyze_water(tds=180, ph=6.4)
    assert acid["parameters"]["ph"]["status"] == "UNSAFE_ACIDIC"
    assert acid["overall_verdict"] == "UNSAFE"

    alk = analyze_water(tds=180, ph=8.6)
    assert alk["parameters"]["ph"]["status"] == "UNSAFE_ALKALINE"
    assert alk["overall_verdict"] == "UNSAFE"

    # UNSAFE overrides MINERAL_DEPLETED
    combo = analyze_water(tds=30, ph=5.8)
    assert combo["overall_verdict"] == "UNSAFE"

    # Turbidity boundaries
    assert analyze_water(tds=180, ph=7.2, turbidity=1.0)["parameters"]["turbidity"]["status"] == "ACCEPTABLE"
    assert analyze_water(tds=180, ph=7.2, turbidity=3.5)["parameters"]["turbidity"]["status"] == "PERMISSIBLE"
    turb_hi = analyze_water(tds=180, ph=7.2, turbidity=5.1)
    assert turb_hi["parameters"]["turbidity"]["status"] == "UNSAFE"
    assert turb_hi["overall_verdict"] == "UNSAFE"

    # Hardness boundaries
    assert analyze_water(tds=180, ph=7.2, hardness=200)["parameters"]["hardness"]["status"] == "ACCEPTABLE"
    assert analyze_water(tds=180, ph=7.2, hardness=450)["parameters"]["hardness"]["status"] == "PERMISSIBLE"
    hard_hi = analyze_water(tds=180, ph=7.2, hardness=601)
    assert hard_hi["parameters"]["hardness"]["status"] == "UNSAFE"
    assert hard_hi["overall_verdict"] == "UNSAFE"

    # Chlorine boundaries
    assert analyze_water(tds=180, ph=7.2, chlorine=0.1)["parameters"]["chlorine"]["status"] == "LOW_RESIDUAL_RISK"
    assert analyze_water(tds=180, ph=7.2, chlorine=0.5)["parameters"]["chlorine"]["status"] == "SAFE_DISINFECTED"
    assert analyze_water(tds=180, ph=7.2, chlorine=1.4)["parameters"]["chlorine"]["status"] == "EXCESS_CHLORINE"

    # UV disinfection prevents false CAUTION for zero residual chlorine
    uv_ok = analyze_water(tds=180, ph=7.2, chlorine=0.0, uv_disinfected=True)
    assert uv_ok["overall_verdict"] == "SAFE_BALANCED"

    # MEASURED_FIELD source tag preserved
    measured = analyze_water(tds=180, ph=7.2, data_source="MEASURED_FIELD")
    assert measured["data_source"] == "MEASURED_FIELD"


# ---------------------------------------------------------------------------
# 2. Filtration Simulator & Maintenance Estimator
# ---------------------------------------------------------------------------


def test_individual_filtration_stage_physics():
    # Sediment: turbidity -70%, TDS unchanged
    s_sed = simulate_filtration(
        tds=500, ph=7.5, turbidity=10.0, hardness=200, chlorine=0.5,
        stages={"sediment": True, "activated_carbon": False, "ro_membrane": False, "uv_sterilizer": False, "remineralizer": False},
    )
    out = s_sed["stages_trace"][-1]
    assert out["tds"] == pytest.approx(500.0, abs=0.1)
    assert out["turbidity"] == pytest.approx(3.0, abs=0.01)
    assert s_sed["data_source"] == "SIMULATED_ESTIMATED"

    # Activated carbon: chlorine -90%, turbidity -30%, TDS -3%
    s_carb = simulate_filtration(
        tds=500, ph=7.5, turbidity=2.0, hardness=200, chlorine=1.0,
        stages={"sediment": False, "activated_carbon": True, "ro_membrane": False, "uv_sterilizer": False, "remineralizer": False},
    )
    out = s_carb["stages_trace"][-1]
    assert out["chlorine"] == pytest.approx(0.1, abs=0.01)
    assert out["turbidity"] == pytest.approx(1.4, abs=0.01)
    assert out["tds"] == pytest.approx(485.0, abs=0.1)

    # RO membrane (0% bypass): TDS -90%, hardness -92%, turbidity -85%, pH -0.35, 28/72 recovery
    s_ro = simulate_filtration(
        tds=1000, ph=7.5, turbidity=10.0, hardness=500, chlorine=0.5,
        stages={"sediment": False, "activated_carbon": False, "ro_membrane": True, "uv_sterilizer": False, "remineralizer": False},
        tds_controller_bypass_pct=0.0,
    )
    out = s_ro["stages_trace"][-1]
    assert out["tds"] == pytest.approx(100.0, abs=0.1)
    assert out["hardness"] == pytest.approx(40.0, abs=0.1)
    assert out["turbidity"] == pytest.approx(1.5, abs=0.01)
    assert out["ph"] == pytest.approx(7.15, abs=0.01)
    reject = s_ro["ro_reject_metrics"]
    assert reject["recovery_rate_pct"] == pytest.approx(28.0)
    assert reject["reject_rate_pct"] == pytest.approx(72.0)
    assert reject["reject_liters_per_liter_purified"] == pytest.approx(2.57, abs=0.01)

    # RO with 20% bypass preserves higher TDS and lowers effective reject ratio
    s_ro_bp = simulate_filtration(
        tds=1000, ph=7.5, turbidity=1.0, hardness=500, chlorine=0.1,
        stages={"sediment": False, "activated_carbon": False, "ro_membrane": True, "uv_sterilizer": False, "remineralizer": False},
        tds_controller_bypass_pct=20.0,
    )
    assert s_ro_bp["stages_trace"][-1]["tds"] == pytest.approx(280.0, abs=0.2)
    assert s_ro_bp["ro_reject_metrics"]["effective_reject_liters_per_liter_output"] < 2.57

    # Remineralizer: adds +35 to +55 mg/L, lifts pH by +0.45 clamped <= 8.2
    s_rem = simulate_filtration(
        tds=40, ph=6.5, turbidity=0.2, hardness=20, chlorine=0.0,
        stages={"sediment": False, "activated_carbon": False, "ro_membrane": False, "uv_sterilizer": False, "remineralizer": True},
    )
    delta_tds = s_rem["stages_trace"][-1]["tds"] - 40.0
    assert 35.0 <= delta_tds <= 55.0
    assert s_rem["stages_trace"][-1]["ph"] == pytest.approx(6.95, abs=0.01)

    s_rem_clamp = simulate_filtration(
        tds=120, ph=7.95, turbidity=0.2, hardness=50, chlorine=0.0,
        stages={"sediment": False, "activated_carbon": False, "ro_membrane": False, "uv_sterilizer": False, "remineralizer": True},
    )
    assert s_rem_clamp["stages_trace"][-1]["ph"] == pytest.approx(8.2, abs=0.01)


def test_uv_turbidity_shadowing_and_full_trace():
    # Effective UV when turbidity <= 5.0
    ok = simulate_filtration(
        tds=140, ph=7.3, turbidity=0.8, hardness=85, chlorine=0.35,
        stages={"sediment": True, "activated_carbon": True, "ro_membrane": False, "uv_sterilizer": True, "remineralizer": False},
    )
    assert len(ok["stages_trace"]) == 4  # raw + sediment + carbon + uv
    assert ok["microbial_safety"] == "STERILIZED (99.9% estimated log-reduction)"
    assert ok["final_analysis"]["overall_verdict"] == "SAFE_BALANCED"
    assert not ok["warnings"]

    # High turbidity without sediment triggers UV warning
    warn = simulate_filtration(
        tds=200, ph=7.2, turbidity=7.5, hardness=120, chlorine=0.1,
        stages={"sediment": False, "activated_carbon": False, "ro_membrane": False, "uv_sterilizer": True, "remineralizer": False},
    )
    assert "UV_SHADOWING" in warn["microbial_safety"]
    assert any("5.0 NTU" in w for w in warn["warnings"])


def test_smart_recommender_cauvery_bypasses_ro():
    rec = recommend_filtration_train(tds=140, ph=7.3, turbidity=0.8, hardness=85, chlorine=0.35)
    assert rec["data_source"] == "SIMULATED_ESTIMATED"
    assert rec["bypass_ro"] is True
    assert rec["recommended_stages"]["ro_membrane"] is False
    assert rec["recommended_stages"]["sediment"] is True
    assert rec["recommended_stages"]["activated_carbon"] is True
    assert rec["recommended_stages"]["uv_sterilizer"] is True
    assert "bypass" in rec["summary"].lower()

    rec_bore = recommend_filtration_train(tds=1240, ph=7.9, turbidity=4.2, hardness=560, chlorine=0.02)
    assert rec_bore["bypass_ro"] is False
    assert rec_bore["recommended_stages"]["ro_membrane"] is True


def test_maintenance_estimator_and_reject_water():
    base = estimate_maintenance(
        residents=40,
        liters_per_person_day=3.5,
        input_tds=450,
        turbidity=0.8,
        days_since_sediment=10,
        days_since_carbon=20,
        days_since_ro=40,
        days_since_tank_clean=10,
        uses_ro=True,
    )
    assert base["data_source"] == "SIMULATED_ESTIMATED"
    assert base["daily_purified_liters"] == pytest.approx(140.0)
    assert base["monthly_purified_liters"] == pytest.approx(4200.0)
    assert base["daily_reject_liters"] == pytest.approx(360.0, abs=0.5)
    assert base["monthly_reject_liters"] == pytest.approx(10800.0, abs=15.0)
    assert base["overall_status"] == "GREEN"
    assert base["estimated_preventive_savings_inr"] > 0

    # High TDS + overdue sediment accelerates RO fouling & raises RED badge
    stressed = estimate_maintenance(
        residents=40,
        liters_per_person_day=3.5,
        input_tds=1600,
        turbidity=6.0,
        days_since_sediment=130,
        days_since_carbon=200,
        days_since_ro=100,
        days_since_tank_clean=70,
        uses_ro=True,
    )
    comp_map_base = {c["component_key"]: c for c in base["components"]}
    comp_map_stressed = {c["component_key"]: c for c in stressed["components"]}
    assert comp_map_stressed["sediment"]["status"] == "RED"
    assert comp_map_stressed["sediment"]["effective_cycle_days"] < comp_map_base["sediment"]["effective_cycle_days"]
    assert comp_map_stressed["ro_membrane"]["effective_cycle_days"] < comp_map_base["ro_membrane"]["effective_cycle_days"]
    assert stressed["overall_status"] == "RED"
    # Tank at 70/90 -> ~22.2% -> AMBER
    assert comp_map_stressed["overhead_tank"]["status"] == "AMBER"

    # Non-RO site produces zero reject water
    no_ro = estimate_maintenance(residents=100, liters_per_person_day=2.0, uses_ro=False)
    assert no_ro["daily_reject_liters"] == 0.0
    assert no_ro["monthly_reject_liters"] == 0.0


# ---------------------------------------------------------------------------
# 3. Hardware Digital Twin & Serial Packet Bridge
# ---------------------------------------------------------------------------


def test_serial_packet_format_and_parse_roundtrip():
    line = "TDS:168.4,PH:7.32,TURB:0.85,TEMP:26.4,ADC_TDS:342,ADC_PH:518,RELAY:ON"
    parsed = parse_serial_packet(line)
    assert parsed["tds"] == pytest.approx(168.4)
    assert parsed["ph"] == pytest.approx(7.32)
    assert parsed["turbidity"] == pytest.approx(0.85)
    assert parsed["temp_c"] == pytest.approx(26.4)
    assert parsed["adc_tds"] == 342
    assert parsed["adc_ph"] == 518
    assert parsed["relay_on"] is True

    rebuilt = format_serial_packet(
        tds=parsed["tds"],
        ph=parsed["ph"],
        turb=parsed["turbidity"],
        temp_c=parsed["temp_c"],
        adc_tds=parsed["adc_tds"],
        adc_ph=parsed["adc_ph"],
        relay_on=parsed["relay_on"],
    )
    assert rebuilt == line

    with pytest.raises(ValueError):
        parse_serial_packet("BAD_PACKET_NO_KEYS")


def test_lcd_lines_exact_length():
    for tds, verdict in [(168, "SAFE_BALANCED"), (1240, "CAUTION_PERMISSIBLE"), (35, "MINERAL_DEPLETED"), (2400, "UNSAFE")]:
        lines = format_lcd_lines(tds, 7.32, verdict)
        assert len(lines) == 2
        assert len(lines[0]) == 16
        assert len(lines[1]) == 16


def test_hardware_bridge_simulation_overrides_and_graceful_fallback():
    bridge = HardwareBridge()
    pkt = bridge.get_telemetry()
    assert pkt["data_source"] == "SIMULATED_ESTIMATED"
    assert pkt["mode"] == "SIMULATION"
    assert 0 <= pkt["adc"]["adc_tds"] <= 1023
    assert 0 <= pkt["adc"]["adc_ph"] <= 1023
    assert 0.0 <= pkt["voltages"]["v_tds"] <= 5.0
    # Raw serial packet emitted by Digital Twin must be valid and parseable
    parsed = parse_serial_packet(pkt["raw_serial"])
    assert "tds" in parsed

    # Actuator overrides ('G', 'A', 'R', 'V', 'X')
    pkt_r = bridge.configure(actuator_command="R")
    assert pkt_r["pins"]["D8_led_red"] is True
    assert pkt_r["pins"]["D9_buzzer"] is True
    assert pkt_r["pins"]["D10_relay_valve"] is False

    pkt_v = bridge.configure(actuator_command="V")
    assert pkt_v["pins"]["D10_relay_valve"] is True

    pkt_g = bridge.configure(actuator_command="G")
    assert pkt_g["pins"]["D6_led_green"] is True
    assert pkt_g["pins"]["D8_led_red"] is False

    pkt_x = bridge.configure(actuator_command="X")
    assert pkt_x["override_mode"] == "AUTO"

    # Attempting ARDUINO_LIVE with no COM ports must gracefully fall back
    with patch("backend.hardware_bridge.list_serial_ports", return_value=[]):
        fb = bridge.configure(mode="ARDUINO_LIVE")
    assert fb["mode"] == "SIMULATION"
    assert fb["data_source"] == "SIMULATED_ESTIMATED"
    assert fb["hardware_connected"] is False
    assert "falling back" in fb["status_message"].lower()


# ---------------------------------------------------------------------------
# 4. SQLite Database & Privacy / Data Separation
# ---------------------------------------------------------------------------


def test_database_seed_idempotency_and_separation(isolated_db: Path):
    # Re-init must not duplicate seeded demo rows
    init_db(isolated_db)
    sites = list_sites(isolated_db)
    assert sites["data_source"] == "SIMULATED_ESTIMATED"
    assert len(sites["sites"]) == 3
    for s in sites["sites"]:
        assert s["site_id"] in ALLOWED_SITE_IDS
        assert s["data_source"] == "SIMULATED_ESTIMATED"

    logs_initial = list_field_logs(db_path=isolated_db)
    assert logs_initial["source_counts"]["SIMULATED_ESTIMATED"] == 3
    assert logs_initial["source_counts"]["MEASURED_FIELD"] == 0

    # Insert one genuine MEASURED_FIELD reading and verify summaries stay strictly separated
    create_field_log(
        {
            "site_id": "PG-1 (V.V. Puram)",
            "source_type": "Actual Tap Meter Reading",
            "raw_tds": 620.0,
            "post_tds": 110.0,
            "raw_ph": 7.4,
            "post_ph": 7.1,
            "turbidity": 1.1,
            "hardness": 260.0,
            "chlorine": 0.25,
            "notes": "Measured with calibrated handheld TDS meter",
            "data_source": "MEASURED_FIELD",
        },
        db_path=isolated_db,
    )
    mixed = list_field_logs(db_path=isolated_db)
    assert mixed["mixed_collection"] is True
    assert mixed["measured_field_summary"]["count"] == 1
    assert mixed["measured_field_summary"]["avg_raw_tds"] == pytest.approx(620.0)
    assert mixed["simulated_estimated_summary"]["count"] == 3
    assert mixed["simulated_estimated_summary"]["avg_raw_tds"] != pytest.approx(620.0)


# ---------------------------------------------------------------------------
# 5. FastAPI Endpoints & WebSocket Verification
# ---------------------------------------------------------------------------


def test_api_endpoints_and_data_source_compliance(
    client: TestClient, admin_headers: dict[str, str]
):
    # Health
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["data_source"] in VALID_SOURCES

    # Presets
    r = client.get("/api/presets")
    assert r.status_code == 200
    assert r.json()["data_source"] == "SIMULATED_ESTIMATED"
    assert "cauvery_municipal" in r.json()["presets"]

    # Analyze
    r = client.post(
        "/api/analyze",
        json={"tds": 180, "ph": 7.3, "turbidity": 0.4, "hardness": 95, "chlorine": 0.35, "data_source": "MEASURED_FIELD"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["data_source"] == "MEASURED_FIELD"
    assert body["overall_verdict"] == "SAFE_BALANCED"

    # Simulate
    r = client.post(
        "/api/simulate",
        json={
            "tds": 1200,
            "ph": 7.8,
            "turbidity": 3.0,
            "hardness": 520,
            "chlorine": 0.4,
            "stages": {
                "sediment": True,
                "activated_carbon": True,
                "ro_membrane": True,
                "uv_sterilizer": True,
                "remineralizer": True,
            },
            "tds_controller_bypass_pct": 10.0,
        },
    )
    assert r.status_code == 200
    sim = r.json()
    assert sim["data_source"] == "SIMULATED_ESTIMATED"
    assert len(sim["stages_trace"]) == 6  # raw + 5 active stages

    # Maintenance estimate
    r = client.post("/api/maintenance/estimate", json={"residents": 40, "liters_per_person_day": 3.5})
    assert r.status_code == 200
    assert r.json()["data_source"] == "SIMULATED_ESTIMATED"
    assert r.json()["daily_purified_liters"] == pytest.approx(140.0)

    # Hardware status & config
    r = client.get("/api/hardware/status")
    assert r.status_code == 200
    assert r.json()["data_source"] in VALID_SOURCES

    r = client.post("/api/hardware/config", json={"preset": "hard_borewell_high_tds"})
    assert r.status_code == 200
    assert r.json()["active_preset"] == "hard_borewell_high_tds"
    assert r.json()["data_source"] == "SIMULATED_ESTIMATED"

    r_bad_preset = client.post("/api/hardware/config", json={"preset": "nonexistent"})
    assert r_bad_preset.status_code == 400

    # WebSocket telemetry
    with client.websocket_connect("/ws/telemetry") as ws:
        ws_pkt = ws.receive_json()
        assert ws_pkt["data_source"] in VALID_SOURCES
        assert "raw_serial" in ws_pkt
        assert len(ws_pkt["lcd_lines"]) == 2
        parse_serial_packet(ws_pkt["raw_serial"])

    # CRUD field logs
    create_resp = client.post(
        "/api/logs",
        json={
            "site_id": "Campus Floor 2",
            "source_type": "Handheld Meter Check",
            "raw_tds": 148.0,
            "post_tds": 145.0,
            "raw_ph": 7.25,
            "post_ph": 7.25,
            "turbidity": 0.6,
            "hardness": 88.0,
            "chlorine": 0.3,
            "notes": "Verified demo flow",
            "data_source": "MEASURED_FIELD",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["data_source"] == "MEASURED_FIELD"
    log_id = created["id"]

    # Reject email / phone / blank whitespace in log site_id (privacy + non-empty guard)
    bad_site_email = client.post(
        "/api/logs",
        json={
            "site_id": "resident@example.com",
            "source_type": "Tap",
            "raw_tds": 200,
            "raw_ph": 7.2,
        },
    )
    assert bad_site_email.status_code == 422

    bad_site_blank = client.post(
        "/api/logs",
        json={
            "site_id": "   ",
            "source_type": "Tap",
            "raw_tds": 200,
            "raw_ph": 7.2,
        },
    )
    assert bad_site_blank.status_code == 422

    # Filtered list returns strictly MEASURED_FIELD
    meas_resp = client.get("/api/logs", params={"data_source": "MEASURED_FIELD"})
    assert meas_resp.status_code == 200
    assert meas_resp.json()["data_source"] == "MEASURED_FIELD"
    assert len(meas_resp.json()["logs"]) == 1

    # Delete log (Admin only)
    assert client.delete(f"/api/logs/{log_id}").status_code == 401
    del_resp = client.delete(f"/api/logs/{log_id}", headers=admin_headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True
    assert del_resp.json()["data_source"] == "MEASURED_FIELD"

    del_missing = client.delete(f"/api/logs/{log_id}", headers=admin_headers)
    assert del_missing.status_code == 404

    # Sites GET (public) & PUT (admin only)
    sites_resp = client.get("/api/sites")
    assert sites_resp.status_code == 200
    assert sites_resp.json()["data_source"] == "SIMULATED_ESTIMATED"
    assert len(sites_resp.json()["sites"]) == 3

    new_sed_date = (date.today() - timedelta(days=5)).isoformat()
    assert (
        client.put(
            "/api/sites/PG-1%20(V.V.%20Puram)",
            json={"residents": 45, "last_sediment_date": new_sed_date},
        ).status_code
        == 401
    )
    put_resp = client.put(
        "/api/sites/PG-1%20(V.V.%20Puram)",
        json={"residents": 45, "last_sediment_date": new_sed_date},
        headers=admin_headers,
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["residents"] == 45
    assert put_resp.json()["last_sediment_date"] == new_sed_date

    bad_date = client.put(
        "/api/sites/PG-1%20(V.V.%20Puram)",
        json={"last_sediment_date": "not-a-date"},
        headers=admin_headers,
    )
    assert bad_date.status_code == 400

    unknown_site = client.put(
        "/api/sites/Unknown%20PG",
        json={"residents": 10},
        headers=admin_headers,
    )
    assert unknown_site.status_code == 404

    # Reset singleton bridge preset cleanly
    client.post(
        "/api/hardware/config",
        json={"preset": "cauvery_municipal", "actuator_command": "X", "auto_fluctuate": False},
    )


def test_hardware_locked_default_drift_toggle_and_randomize(client: TestClient):
    # Reset cleanly and confirm auto_fluctuate defaults to False (locked)
    bridge = HardwareBridge()
    s1 = bridge.get_telemetry()
    s2 = bridge.get_telemetry()
    s3 = bridge.get_telemetry()
    assert s1["auto_fluctuate"] is False
    assert s1["readings"] == s2["readings"] == s3["readings"]
    assert s1["adc"] == s2["adc"] == s3["adc"]
    assert s1["voltages"] == s2["voltages"] == s3["voltages"]

    # Enabling auto_fluctuate produces subtle micro-fluctuations
    bridge.configure(auto_fluctuate=True)
    drifting = [bridge.get_telemetry()["readings"] for _ in range(8)]
    assert len({(r["tds"], r["ph"], r["turbidity"], r["temp_c"]) for r in drifting}) > 1

    # Turning auto_fluctuate back OFF snaps cleanly back to exact locked base values
    locked_a = bridge.configure(auto_fluctuate=False)
    locked_b = bridge.get_telemetry()
    assert locked_a["auto_fluctuate"] is False
    assert locked_a["readings"] == locked_b["readings"]
    assert locked_a["adc"] == locked_b["adc"]

    # Randomize once produces a fresh sample and remains locked onto it afterward
    rand_1 = bridge.randomize_sample()
    rand_1_hold = bridge.get_telemetry()
    assert rand_1["active_preset"] == "custom_random"
    assert rand_1["readings"] == rand_1_hold["readings"]
    assert rand_1["readings"] != locked_a["readings"]

    # API routes: auto_fluctuate toggle + /api/hardware/randomize + action: randomize_once
    cfg_lock = client.post(
        "/api/hardware/config",
        json={"preset": "bengaluru_borewell", "auto_fluctuate": False},
    )
    assert cfg_lock.status_code == 200
    assert cfg_lock.json()["auto_fluctuate"] is False
    r_a = client.get("/api/hardware/status").json()
    r_b = client.get("/api/hardware/status").json()
    assert r_a["readings"] == r_b["readings"]
    assert r_a["adc"] == r_b["adc"]

    r_rand = client.post("/api/hardware/randomize")
    assert r_rand.status_code == 200
    rand_body = r_rand.json()
    assert rand_body["data_source"] == "SIMULATED_ESTIMATED"
    assert rand_body["auto_fluctuate"] is False
    assert rand_body["readings"] == client.get("/api/hardware/status").json()["readings"]

    r_act = client.post("/api/hardware/config", json={"action": "randomize_once"})
    assert r_act.status_code == 200
    assert r_act.json()["active_preset"] == "custom_random"
    assert r_act.json()["readings"] == client.get("/api/hardware/status").json()["readings"]

    # Clean up singleton
    client.post(
        "/api/hardware/config",
        json={"preset": "cauvery_municipal", "actuator_command": "X", "auto_fluctuate": False},
    )


def test_sites_full_crud_privacy_and_log_sync(
    client: TestClient, admin_headers: dict[str, str]
):
    today_iso = date.today().isoformat()
    old_date = (date.today() - timedelta(days=40)).isoformat()

    # Reject email / phone in site_id (1BCP308 privacy guard)
    bad_phone = client.post(
        "/api/sites",
        json={
            "site_id": "PG-9 9876543210",
            "area": "V.V. Puram",
            "water_source": "Borewell",
            "residents": 30,
            "latest_raw_tds": 600,
            "latest_ph": 7.3,
            "latest_turbidity": 1.1,
            "last_sediment_date": old_date,
            "last_carbon_date": old_date,
            "last_ro_date": old_date,
            "last_tank_clean_date": old_date,
        },
        headers=admin_headers,
    )
    assert bad_phone.status_code == 422

    # Invalid ISO date -> 400
    bad_dt = client.post(
        "/api/sites",
        json={
            "site_id": "PG-3 (V.V. Puram)",
            "area": "V.V. Puram",
            "water_source": "Tanker",
            "residents": 30,
            "latest_raw_tds": 680,
            "latest_ph": 7.4,
            "latest_turbidity": 1.5,
            "last_sediment_date": "bad-date",
            "last_carbon_date": old_date,
            "last_ro_date": old_date,
            "last_tank_clean_date": old_date,
        },
        headers=admin_headers,
    )
    assert bad_dt.status_code == 400

    # Create brand-new PG (201)
    create_site_resp = client.post(
        "/api/sites",
        json={
            "site_id": "PG-3 (V.V. Puram)",
            "display_name": "PG-3 (V.V. Puram)",
            "area": "V.V. Puram",
            "water_source": "Tanker",
            "residents": 54,
            "liters_per_person_day": 3.5,
            "latest_raw_tds": 690.0,
            "latest_post_tds": 125.0,
            "latest_ph": 7.4,
            "latest_turbidity": 1.4,
            "last_sediment_date": old_date,
            "last_carbon_date": old_date,
            "last_ro_date": old_date,
            "last_tank_clean_date": today_iso,
            "data_source": "MEASURED_FIELD",
            "notes": "Tanker feed with RO + remineralizer",
        },
        headers=admin_headers,
    )
    assert create_site_resp.status_code == 201
    created = create_site_resp.json()
    assert created["site_id"] == "PG-3 (V.V. Puram)"
    assert created["water_source"] == "Tanker"
    assert created["data_source"] == "MEASURED_FIELD"
    assert created["water_analysis"]["data_source"] == "MEASURED_FIELD"
    assert created["maintenance_estimate"]["data_source"] == "SIMULATED_ESTIMATED"

    # Duplicate creation -> 409 Conflict
    dup_resp = client.post(
        "/api/sites",
        json={
            "site_id": "PG-3 (V.V. Puram)",
            "area": "V.V. Puram",
            "water_source": "Mixed",
            "residents": 20,
            "latest_raw_tds": 300,
            "latest_ph": 7.2,
            "latest_turbidity": 0.9,
            "last_sediment_date": old_date,
            "last_carbon_date": old_date,
            "last_ro_date": old_date,
            "last_tank_clean_date": old_date,
        },
        headers=admin_headers,
    )
    assert dup_resp.status_code == 409

    # Public visitor CAN submit a new field reading against the newly added PG -> 201 (no admin header!)
    new_log = client.post(
        "/api/logs",
        json={
            "site_id": "PG-3 (V.V. Puram)",
            "source_type": "Dispenser Meter Reading",
            "raw_tds": 695.0,
            "post_tds": 122.0,
            "raw_ph": 7.45,
            "post_ph": 7.2,
            "turbidity": 0.7,
            "hardness": 290.0,
            "data_source": "MEASURED_FIELD",
        },
    )
    assert new_log.status_code == 201

    # Update all editable fields of PG-3 and verify persistence across GET /api/sites
    upd = client.put(
        "/api/sites/PG-3%20(V.V.%20Puram)",
        json={
            "display_name": "PG-3 (Updated)",
            "area": "Basavanagudi",
            "water_source": "Mixed",
            "residents": 60,
            "latest_raw_tds": 480.0,
            "latest_post_tds": 180.0,
            "latest_ph": 7.15,
            "latest_turbidity": 0.6,
            "notes": "Updated profile",
        },
        headers=admin_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["area"] == "Basavanagudi"
    assert upd.json()["input_tds"] == pytest.approx(480.0)
    assert upd.json()["latest_raw_tds"] == pytest.approx(480.0)
    assert upd.json()["latest_post_tds"] == pytest.approx(180.0)
    assert upd.json()["residents"] == 60

    listed = client.get("/api/sites").json()["sites"]
    match = next(s for s in listed if s["site_id"] == "PG-3 (V.V. Puram)")
    assert match["display_name"] == "PG-3 (Updated)"
    assert match["water_source"] == "Mixed"
    assert match["latest_turbidity"] == pytest.approx(0.6)

    # Delete PG-3 -> 200, second delete -> 404
    d1 = client.delete("/api/sites/PG-3%20(V.V.%20Puram)", headers=admin_headers)
    assert d1.status_code == 200
    assert d1.json()["deleted"] is True
    assert client.delete("/api/sites/PG-3%20(V.V.%20Puram)", headers=admin_headers).status_code == 404

    # Historical field log remains preserved even after site deletion
    logs_after = client.get("/api/logs", params={"site_id": "PG-3 (V.V. Puram)"}).json()["logs"]
    assert len(logs_after) == 1

    # Refuse deleting the last remaining site -> 409
    assert client.delete("/api/sites/PG-2%20(V.V.%20Puram)", headers=admin_headers).status_code == 200
    assert client.delete("/api/sites/Campus%20Floor%202", headers=admin_headers).status_code == 200
    last_del = client.delete("/api/sites/PG-1%20(V.V.%20Puram)", headers=admin_headers)
    assert last_del.status_code == 409


def test_legacy_sqlite_schema_migration(tmp_path: Path):
    """Ensure an older 12-column hydroguard.db migrates cleanly without losing rows."""
    import sqlite3

    legacy_db = tmp_path / "legacy_hydroguard.db"
    d = (date.today() - timedelta(days=20)).isoformat()
    with sqlite3.connect(str(legacy_db)) as conn:
        conn.execute(
            """
            CREATE TABLE maintenance_sites (
                site_id TEXT PRIMARY KEY,
                display_label TEXT NOT NULL,
                residents INTEGER NOT NULL,
                liters_per_person_day REAL NOT NULL DEFAULT 3.5,
                input_tds REAL NOT NULL DEFAULT 500.0,
                turbidity REAL NOT NULL DEFAULT 1.5,
                last_sediment_date TEXT NOT NULL,
                last_carbon_date TEXT NOT NULL,
                last_ro_date TEXT NOT NULL,
                last_tank_clean_date TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                data_source TEXT NOT NULL
            )
            """
        )
        conn.executemany(
            """
            INSERT INTO maintenance_sites VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                ("PG-1 (V.V. Puram)", "PG-1 Demo", 42, 3.5, 780.0, 2.4, d, d, d, d, "legacy 1", "SIMULATED_ESTIMATED"),
                ("PG-2 (V.V. Puram)", "PG-2 Demo", 36, 3.5, 1240.0, 4.2, d, d, d, d, "legacy 2", "SIMULATED_ESTIMATED"),
                ("Campus Floor 2", "Campus Demo", 120, 2.0, 145.0, 0.8, d, d, d, d, "legacy 3", "SIMULATED_ESTIMATED"),
            ],
        )
        conn.commit()

    # Running init_db twice must be idempotent and crash-free
    init_db(legacy_db)
    init_db(legacy_db)

    res = list_sites(legacy_db)
    assert len(res["sites"]) == 3
    by_id = {s["site_id"]: s for s in res["sites"]}
    assert by_id["PG-1 (V.V. Puram)"]["display_name"] == "PG-1 Demo"
    assert by_id["PG-1 (V.V. Puram)"]["latest_raw_tds"] == pytest.approx(780.0)
    assert by_id["PG-1 (V.V. Puram)"]["latest_post_tds"] == pytest.approx(78.0)
    assert by_id["PG-1 (V.V. Puram)"]["water_source"] == "Borewell"
    assert by_id["Campus Floor 2"]["area"] == "BIT Campus"
    assert by_id["Campus Floor 2"]["water_source"] == "Cauvery"
    assert by_id["PG-2 (V.V. Puram)"]["latest_ph"] == pytest.approx(6.3)


def test_invalid_numeric_edge_cases(client: TestClient):
    # Negative TDS / out-of-range pH rejected cleanly with 422
    assert client.post("/api/analyze", json={"tds": -5, "ph": 7.0}).status_code == 422
    assert client.post("/api/analyze", json={"tds": 150, "ph": 15.5}).status_code == 422
    # Zero residents rejected cleanly (prevents division-by-zero / nonsensical output)
    assert client.post("/api/maintenance/estimate", json={"residents": 0}).status_code == 422


def test_rbac_public_vs_admin_enforcement(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    from backend.auth import create_admin_token

    monkeypatch.setenv("HYDROGUARD_ADMIN_PIN", "TEAM-SECRET-2026")
    monkeypatch.setenv("HYDROGUARD_SECRET_KEY", "unit-test-signing-key-32-bytes-ok")

    # Unauthenticated status is PUBLIC
    st_pub = client.get("/api/admin/status")
    assert st_pub.status_code == 200
    assert st_pub.json() == {"is_admin": False, "role": "PUBLIC"}

    # Wrong PIN fails with 401 (including old default when env var overrides it)
    assert client.post("/api/admin/login", json={"pin": "B16-ADMIN"}).status_code == 401
    assert client.post("/api/admin/login", json={"pin": "wrong-pin"}).status_code == 401

    # Public endpoints work without token (including POST /api/logs)
    pub_log = client.post(
        "/api/logs",
        json={
            "site_id": "PG-1 (V.V. Puram)",
            "source_type": "QR Visitor Meter Submission",
            "raw_tds": 755.0,
            "raw_ph": 7.4,
            "data_source": "MEASURED_FIELD",
        },
    )
    assert pub_log.status_code == 201
    pub_log_id = pub_log.json()["id"]

    # Blank whitespace source_type rejected
    blank_src = client.post(
        "/api/logs",
        json={
            "site_id": "PG-1 (V.V. Puram)",
            "source_type": "   ",
            "raw_tds": 150.0,
            "raw_ph": 7.2,
        },
    )
    assert blank_src.status_code == 422

    # Admin-only endpoints reject missing & tampered tokens with 401
    old_date = (date.today() - timedelta(days=10)).isoformat()
    site_payload = {
        "site_id": "PG-7 (V.V. Puram)",
        "area": "V.V. Puram",
        "water_source": "Mixed",
        "residents": 28,
        "latest_raw_tds": 320.0,
        "latest_ph": 7.3,
        "latest_turbidity": 0.9,
        "last_sediment_date": old_date,
        "last_carbon_date": old_date,
        "last_ro_date": old_date,
        "last_tank_clean_date": old_date,
    }
    for bad_hdr in ({}, {"X-Admin-Token": "invalid.token"}):
        assert client.delete(f"/api/logs/{pub_log_id}", headers=bad_hdr).status_code == 401
        assert client.post("/api/sites", json=site_payload, headers=bad_hdr).status_code == 401
        assert client.put("/api/sites/PG-1%20(V.V.%20Puram)", json={"residents": 99}, headers=bad_hdr).status_code == 401
        assert client.delete("/api/sites/PG-1%20(V.V.%20Puram)", headers=bad_hdr).status_code == 401

    # Confirm no PUT/PATCH log overwrite route is exposed publicly
    assert client.put(f"/api/logs/{pub_log_id}", json={"raw_tds": 1.0}).status_code == 405
    assert client.patch(f"/api/logs/{pub_log_id}", json={"raw_tds": 1.0}).status_code == 405

    # Expired token fails with 401 and status returns PUBLIC
    expired_tok = create_admin_token(ttl_seconds=-5)
    assert client.get("/api/admin/status", headers={"X-Admin-Token": expired_tok}).json() == {
        "is_admin": False,
        "role": "PUBLIC",
    }
    assert client.delete(f"/api/logs/{pub_log_id}", headers={"X-Admin-Token": expired_tok}).status_code == 401

    # Valid login unlocks admin status and protected endpoints
    login_ok = client.post("/api/admin/login", json={"pin": "TEAM-SECRET-2026"})
    assert login_ok.status_code == 200
    tok = login_ok.json()["token"]
    hdr = {"X-Admin-Token": tok}
    assert client.get("/api/admin/status", headers=hdr).json() == {"is_admin": True, "role": "ADMIN"}

    # Tampered signature fails
    tampered = tok[:-2] + ("AA" if tok[-2:] != "AA" else "BB")
    assert client.get("/api/admin/status", headers={"X-Admin-Token": tampered}).json()["is_admin"] is False

    # Valid admin token deletes the public log cleanly
    assert client.delete(f"/api/logs/{pub_log_id}", headers=hdr).status_code == 200
    assert client.post("/api/admin/logout").json()["role"] == "PUBLIC"


def test_cloud_hosted_flag_disables_usb_gracefully(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("RENDER", "true")
    st = client.get("/api/hardware/status")
    assert st.status_code == 200
    assert st.json()["cloud_hosted"] is True
    assert st.json()["mode"] == "SIMULATION"
    assert st.json()["available_ports"] == []

    attempt_live = client.post("/api/hardware/config", json={"mode": "ARDUINO_LIVE"})
    assert attempt_live.status_code == 200
    body = attempt_live.json()
    assert body["cloud_hosted"] is True
    assert body["mode"] == "SIMULATION"
    assert "simulation twin active on cloud" in body["status_message"].lower()

    # Reset singleton cleanly
    client.post("/api/hardware/config", json={"mode": "SIMULATION"})


def test_public_custom_site_and_source_type_logging(client: TestClient):
    """Public users can log arbitrary custom site/source strings without mutating sites."""
    sites_before = [s["site_id"] for s in client.get("/api/sites").json()["sites"]]
    assert len(sites_before) == 3

    # Trimmed custom site + custom source succeeds without Admin token
    resp = client.post(
        "/api/logs",
        json={
            "site_id": "  Custom Home Tap - Indiranagar  ",
            "source_type": "  Apartment Sump  ",
            "raw_tds": 612.5,
            "post_tds": 148.0,
            "raw_ph": 7.45,
            "post_ph": 7.22,
            "turbidity": 1.1,
            "hardness": 265.0,
            "chlorine": 0.15,
            "notes": "Public visitor test",
            "data_source": "MEASURED_FIELD",
        },
    )
    assert resp.status_code == 201
    created = resp.json()
    assert created["site_id"] == "Custom Home Tap - Indiranagar"
    assert created["source_type"] == "Apartment Sump"
    assert created["data_source"] == "MEASURED_FIELD"

    # GET /api/logs returns the saved custom log (both unfiltered & site-filtered)
    all_logs = client.get("/api/logs").json()["logs"]
    assert any(
        r["id"] == created["id"]
        and r["site_id"] == "Custom Home Tap - Indiranagar"
        and r["source_type"] == "Apartment Sump"
        for r in all_logs
    )
    filtered = client.get(
        "/api/logs", params={"site_id": "Custom Home Tap - Indiranagar"}
    ).json()["logs"]
    assert len(filtered) == 1
    assert filtered[0]["source_type"] == "Apartment Sump"

    # Official PG dispenser sites remain strictly unchanged
    sites_after = [s["site_id"] for s in client.get("/api/sites").json()["sites"]]
    assert sites_after == sites_before

    # Validation edge cases: empty/whitespace, phone number, email, over-max length
    for bad_payload in (
        {"site_id": "   ", "source_type": "Well Water", "raw_tds": 200, "raw_ph": 7.2},
        {"site_id": "Hostel Block B", "source_type": "   ", "raw_tds": 200, "raw_ph": 7.2},
        {"site_id": "PG 9876543210", "source_type": "Borewell", "raw_tds": 200, "raw_ph": 7.2},
        {"site_id": "user@mail.com", "source_type": "Borewell", "raw_tds": 200, "raw_ph": 7.2},
        {"site_id": "x" * 81, "source_type": "Borewell", "raw_tds": 200, "raw_ph": 7.2},
        {"site_id": "Hostel Block B", "source_type": "y" * 61, "raw_tds": 200, "raw_ph": 7.2},
    ):
        assert client.post("/api/logs", json=bad_payload).status_code == 422


def test_survey_summary_public_measured_field_and_fallback(
    client: TestClient, tmp_path: Path
):
    from backend.survey import get_survey_summary

    # Public route requires no Admin token
    resp = client.get("/api/survey/summary")
    assert resp.status_code == 200
    data = resp.json()

    assert data["data_source"] == "MEASURED_FIELD"
    assert data["anonymised"] is True
    assert data["source_mode"] == "csv_file"
    assert data["total_raw_rows"] == 42
    assert data["blank_rows_excluded"] == 1
    assert data["valid_responses"] == 41
    assert data["q2_answered"] == 40
    assert data["q2_skipped"] == 1
    assert data["collection_window"] == "29–30 Dec 2026"

    # Q1 counts
    q1 = {item["label"]: item["count"] for item in data["q1_primary_source"]["items"]}
    assert q1["PG's installed RO/UV water purifier"] == 29
    assert q1["20L water cans provided by the PG"] == 4
    assert q1["Self-purchased bottled water or personal 20L cans"] == 4
    assert q1["Direct tap / boiled tap water"] == 4

    # Q2 counts & overlap-aware derived metrics
    q2_sec = data["q2_observed_issues"]
    q2 = {item["label"]: item["count"] for item in q2_sec["items"]}
    assert q2["Unusual taste (flat, salty, metallic, or bitter)"] == 16
    assert q2["Foul smell or chlorine odour"] == 10
    assert q2["Cloudiness / visible particles / white deposits in bottles"] == 9
    assert q2["No issues noticed"] == 9
    assert q2_sec["respondents_with_any_issue"] == 32
    assert q2_sec["respondents_no_issues_only"] == 8
    assert q2_sec["overlap_count"] == 1

    # Q4 & Q5 derived metrics
    assert data["q4_health_impact"]["any_suspected_health_impact"] == 28
    assert data["q5_qr_acceptance"]["positive_or_open_acceptance"] == 36

    # RO/UV cross-tab insight
    ro = data["ro_uv_subset"]
    assert ro["ro_users_total"] == 29
    assert ro["ro_users_q2_answered"] == 28
    assert ro["ro_users_noticing_issues"] == 22
    assert ro["ro_users_suspected_health_impact"] == 18

    # Zero raw rows / timestamps / email addresses leaked
    raw_text = resp.text
    assert "GMT+5:30" not in raw_text
    assert "@" not in raw_text

    # Missing CSV falls back seamlessly to verified snapshot with identical figures
    fallback = get_survey_summary(tmp_path / "does_not_exist.csv")
    assert fallback["source_mode"] == "verified_fallback"
    assert fallback["data_source"] == "MEASURED_FIELD"
    assert fallback["valid_responses"] == 41
    assert fallback["blank_rows_excluded"] == 1
    assert fallback["q2_observed_issues"]["respondents_with_any_issue"] == 32
    assert fallback["q4_health_impact"]["any_suspected_health_impact"] == 28
    assert fallback["q5_qr_acceptance"]["positive_or_open_acceptance"] == 36
    assert fallback["ro_uv_subset"] == ro


def test_verification_tier_and_legacy_field_logs_migration(
    client: TestClient, admin_headers: dict[str, str], tmp_path: Path
):
    import sqlite3

    # Public POST /api/logs -> RESIDENT_LOGGED
    pub_r = client.post(
        "/api/logs",
        json={
            "site_id": "PG-1 (V.V. Puram)",
            "source_type": "Handheld Meter",
            "raw_tds": 420.0,
            "raw_ph": 7.3,
            "data_source": "MEASURED_FIELD",
        },
    )
    assert pub_r.status_code == 201
    assert pub_r.json()["data_source"] == "MEASURED_FIELD"
    assert pub_r.json()["verification_tier"] == "RESIDENT_LOGGED"

    # Admin POST /api/logs -> TEAM_VERIFIED
    adm_r = client.post(
        "/api/logs",
        json={
            "site_id": "Campus Floor 2",
            "source_type": "Calibrated Lab Probe",
            "raw_tds": 148.0,
            "raw_ph": 7.25,
            "data_source": "MEASURED_FIELD",
        },
        headers=admin_headers,
    )
    assert adm_r.status_code == 201
    assert adm_r.json()["verification_tier"] == "TEAM_VERIFIED"

    # Legacy field_logs table without verification_tier migrates cleanly
    old_db = tmp_path / "legacy_logs.db"
    with sqlite3.connect(str(old_db)) as conn:
        conn.execute(
            """
            CREATE TABLE field_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                site_id TEXT NOT NULL,
                source_type TEXT NOT NULL,
                raw_tds REAL NOT NULL,
                post_tds REAL,
                raw_ph REAL NOT NULL,
                post_ph REAL,
                turbidity REAL NOT NULL,
                hardness REAL NOT NULL,
                chlorine REAL NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                data_source TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "INSERT INTO field_logs (timestamp, site_id, source_type, raw_tds, raw_ph, turbidity, hardness, chlorine, notes, data_source) "
            "VALUES ('2026-12-29T00:00:00+00:00', 'PG-1 (V.V. Puram)', 'Tap', 200.0, 7.2, 0.5, 100.0, 0.3, 'legacy', 'MEASURED_FIELD')"
        )
        conn.commit()
    init_db(old_db)
    init_db(old_db)
    migrated = list_field_logs(db_path=old_db)["logs"]
    assert len(migrated) == 1
    assert migrated[0]["verification_tier"] == "TEAM_VERIFIED"


def test_symptom_reports_crowd_observation_and_rbac(
    client: TestClient, admin_headers: dict[str, str]
):
    logs_before = client.get("/api/logs").json()["logs"]
    sites_before = [s["site_id"] for s in client.get("/api/sites").json()["sites"]]

    # Public user submits report for registered site + custom location
    r1 = client.post(
        "/api/reports",
        json={
            "site_id": "PG-1 (V.V. Puram)",
            "source_type": "RO Output",
            "symptoms": ["Chlorine or chemical smell", "Cloudy or white particles"],
            "notes": "Noticed after tank refill",
        },
    )
    assert r1.status_code == 201
    rep1 = r1.json()
    assert rep1["data_source"] == "CROWD_OBSERVATION"
    assert rep1["status"] == "OPEN"
    assert len(rep1["symptoms"]) == 2

    r2 = client.post(
        "/api/reports",
        json={
            "site_id": "  Custom Hostel - Koramangala  ",
            "source_type": "  Tanker  ",
            "symptoms": ["Foul or sewage smell"],
            "notes": "Strong odour",
        },
    )
    assert r2.status_code == 201
    rep2 = r2.json()
    assert rep2["site_id"] == "Custom Hostel - Koramangala"
    assert rep2["source_type"] == "Tanker"
    assert rep2["data_source"] == "CROWD_OBSERVATION"

    # Must NOT pollute field_logs or maintenance_sites
    assert client.get("/api/logs").json()["logs"] == logs_before
    assert [s["site_id"] for s in client.get("/api/sites").json()["sites"]] == sites_before

    # Public GET /api/reports with optional site_id filter
    all_reps = client.get("/api/reports").json()
    assert all_reps["data_source"] == "CROWD_OBSERVATION"
    assert all_reps["total"] == 2
    assert all_reps["open_count"] == 2

    filtered = client.get("/api/reports", params={"site_id": "Custom Hostel - Koramangala"}).json()
    assert filtered["total"] == 1
    assert filtered["reports"][0]["id"] == rep2["id"]

    # Validation rejections (empty symptoms, unknown symptom, PII phone)
    for bad in (
        {"site_id": "PG-1", "source_type": "Tap", "symptoms": []},
        {"site_id": "PG-1", "source_type": "Tap", "symptoms": ["Unrecognized symptom"]},
        {"site_id": "PG 9876543210", "source_type": "Tap", "symptoms": ["Salty or bitter taste"]},
        {"site_id": "PG-1", "source_type": "Tap", "symptoms": ["Salty or bitter taste"], "notes": "x" * 301},
    ):
        assert client.post("/api/reports", json=bad).status_code == 422

    # RBAC: Public receives 401 on verify & delete
    assert client.patch(f"/api/reports/{rep1['id']}/verify").status_code == 401
    assert client.delete(f"/api/reports/{rep1['id']}").status_code == 401

    # Admin succeeds on verify (200 -> ACKNOWLEDGED) and delete (200 -> 404 repeat)
    v = client.patch(f"/api/reports/{rep1['id']}/verify", headers=admin_headers)
    assert v.status_code == 200
    assert v.json()["status"] == "ACKNOWLEDGED"
    assert client.get("/api/reports").json()["open_count"] == 1

    assert client.patch("/api/reports/99999/verify", headers=admin_headers).status_code == 404
    assert client.delete(f"/api/reports/{rep1['id']}", headers=admin_headers).status_code == 200
    assert client.delete(f"/api/reports/{rep1['id']}", headers=admin_headers).status_code == 404


def test_community_feedback_poll_and_rbac(
    client: TestClient, admin_headers: dict[str, str]
):
    # Empty initial summary
    empty = client.get("/api/feedback/summary")
    assert empty.status_code == 200
    assert empty.json()["data_source"] == "MEASURED_FIELD"
    assert empty.json()["total_responses"] == 0

    # Invalid enums -> 422
    assert client.post(
        "/api/feedback",
        json={"helpful_rating": "BAD_VALUE", "will_ask_warden": "YES_DEFINITELY"},
    ).status_code == 422
    assert client.post(
        "/api/feedback",
        json={"helpful_rating": "YES_CLEARLY", "will_ask_warden": "INVALID"},
    ).status_code == 422

    # Public submissions (no Admin token)
    f1 = client.post(
        "/api/feedback",
        json={"helpful_rating": "YES_CLEARLY", "will_ask_warden": "YES_DEFINITELY", "language": "kn"},
    )
    assert f1.status_code == 201
    f1_id = f1.json()["id"]
    assert f1.json()["total_responses"] == 1

    f2 = client.post(
        "/api/feedback",
        json={"helpful_rating": "SOMEWHAT", "will_ask_warden": "MAYBE", "language": "en"},
    )
    assert f2.status_code == 201

    summ = client.get("/api/feedback/summary").json()
    assert summ["data_source"] == "MEASURED_FIELD"
    assert summ["total_responses"] == 2
    h_map = {b["key"]: b for b in summ["helpful_breakdown"]}
    w_map = {b["key"]: b for b in summ["warden_action_breakdown"]}
    assert h_map["YES_CLEARLY"] == {"key": "YES_CLEARLY", "count": 1, "pct": 50.0}
    assert h_map["SOMEWHAT"] == {"key": "SOMEWHAT", "count": 1, "pct": 50.0}
    assert h_map["NOT_REALLY"] == {"key": "NOT_REALLY", "count": 0, "pct": 0.0}
    assert w_map["YES_DEFINITELY"]["count"] == 1
    assert w_map["MAYBE"]["count"] == 1

    # RBAC: Public cannot delete feedback; Admin can
    assert client.delete(f"/api/feedback/{f1_id}").status_code == 401
    assert client.delete(f"/api/feedback/{f1_id}", headers=admin_headers).status_code == 200
    assert client.delete(f"/api/feedback/{f1_id}", headers=admin_headers).status_code == 404
    assert client.get("/api/feedback/summary").json()["total_responses"] == 1


def test_arduino_reference_sketch_contract():
    sketch = Path(__file__).resolve().parent.parent / "arduino" / "hydroguard_node.ino"
    assert sketch.is_file()
    content = sketch.read_text(encoding="utf-8")
    for token in (
        "PIN_TDS", "A0",
        "PIN_PH", "A1",
        "PIN_TURBIDITY", "A2",
        "PIN_TEMP_OW", "0x27",
        "PIN_LED_GREEN", "PIN_LED_AMBER", "PIN_LED_RED", "PIN_BUZZER", "PIN_RELAY",
        "Serial.begin(9600)",
        "TDS:", ",PH:", ",TURB:", ",TEMP:", ",ADC_TDS:", ",ADC_PH:", ",RELAY:",
    ):
        assert token in content

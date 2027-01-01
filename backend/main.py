"""FastAPI entrypoint serving HydroGuard B16 API, WebSocket & static frontend.

Run with:
    uvicorn backend.main:app --reload
"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.auth import (
    DEFAULT_TOKEN_TTL_SECONDS,
    create_admin_token,
    log_auth_startup_notice,
    require_admin,
    verify_admin_pin,
    verify_admin_token,
)
from backend.database import (
    SiteConflictError,
    UnknownSiteError,
    create_feedback,
    create_field_log,
    create_site,
    create_symptom_report,
    delete_feedback,
    delete_field_log,
    delete_site,
    delete_symptom_report,
    get_feedback_summary,
    init_db,
    list_field_logs,
    list_sites,
    list_symptom_reports,
    update_site,
    verify_symptom_report,
)
from backend.hardware_bridge import hardware_bridge
from backend.models import (
    AdminLoginRequest,
    AdminLoginResponse,
    AdminLogoutResponse,
    AdminStatusResponse,
    DataSource,
    FeedbackCreate,
    FeedbackCreateResponse,
    FeedbackDeleteResponse,
    FeedbackSummaryResponse,
    FieldLogCreate,
    FieldLogDeleteResponse,
    FieldLogListResponse,
    FieldLogRecord,
    HardwareConfigRequest,
    HardwareStatusResponse,
    HealthResponse,
    MaintenanceRequest,
    MaintenanceResponse,
    SimulationRequest,
    SimulationResponse,
    SiteCreateRequest,
    SiteDeleteResponse,
    SiteListResponse,
    SiteRecord,
    SiteUpdateRequest,
    SurveySummaryResponse,
    SymptomReportCreate,
    SymptomReportDeleteResponse,
    SymptomReportListResponse,
    SymptomReportRecord,
    WaterAnalysisResponse,
    WaterSampleInput,
)
from backend.simulator import WATER_PRESETS, estimate_maintenance, simulate_filtration
from backend.standards import ALLOWED_SITE_IDS, analyze_water
from backend.survey import get_survey_summary

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
ARDUINO_SKETCH_PATH = BASE_DIR / "arduino" / "hydroguard_node.ino"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    log_auth_startup_notice()
    try:
        yield
    finally:
        hardware_bridge.close()


app = FastAPI(
    title="HydroGuard B16 API",
    description=(
        "Safe Drinking Water Quality (BIS IS 10500:2012), Filtration Simulation, "
        "Maintenance Monitoring & Arduino Digital Twin API (1BCP308, Batch B16, BIT Bengaluru)."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

# Local offline demo CORS convenience (no credentials)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Public vs. Admin Role-Based Access Control (RBAC)
# ---------------------------------------------------------------------------


@app.post("/api/admin/login", response_model=AdminLoginResponse)
async def api_admin_login(req: AdminLoginRequest) -> AdminLoginResponse:
    if not verify_admin_pin(req.pin):
        raise HTTPException(status_code=401, detail="Invalid admin passcode.")
    token = create_admin_token(DEFAULT_TOKEN_TTL_SECONDS)
    return AdminLoginResponse(
        authenticated=True,
        token=token,
        role="ADMIN",
        expires_in_seconds=DEFAULT_TOKEN_TTL_SECONDS,
    )


@app.post("/api/admin/logout", response_model=AdminLogoutResponse)
async def api_admin_logout() -> AdminLogoutResponse:
    return AdminLogoutResponse(authenticated=False, role="PUBLIC")


@app.get("/api/admin/status", response_model=AdminStatusResponse)
async def api_admin_status(
    x_admin_token: Optional[str] = Header(default=None, alias="X-Admin-Token"),
) -> AdminStatusResponse:
    if verify_admin_token(x_admin_token):
        return AdminStatusResponse(is_admin=True, role="ADMIN")
    return AdminStatusResponse(is_admin=False, role="PUBLIC")


# ---------------------------------------------------------------------------
# System & Presets
# ---------------------------------------------------------------------------


@app.get("/api/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    hw = hardware_bridge.get_telemetry()
    return HealthResponse(
        status="ok",
        service="HydroGuard B16",
        course="1BCP308",
        batch="B16",
        data_source="SIMULATED_ESTIMATED",
        hardware_mode=hw["mode"],
        allowed_site_ids=list(ALLOWED_SITE_IDS),
    )


@app.get("/api/presets")
async def get_water_presets() -> dict:
    return {
        "data_source": "SIMULATED_ESTIMATED",
        "presets": WATER_PRESETS,
    }


@app.get("/api/survey/summary", response_model=SurveySummaryResponse)
async def api_survey_summary() -> dict:
    """Return anonymised PG resident field survey aggregates (PUBLIC, MEASURED_FIELD)."""
    return get_survey_summary()


@app.get("/api/firmware")
async def get_arduino_firmware() -> dict:
    if not ARDUINO_SKETCH_PATH.is_file():
        raise HTTPException(status_code=404, detail="Arduino reference sketch not found.")
    return {
        "data_source": "SIMULATED_ESTIMATED",
        "filename": "arduino/hydroguard_node.ino",
        "controller": "Arduino Uno R3 (ATmega328P)",
        "baudrate": 9600,
        "source_code": ARDUINO_SKETCH_PATH.read_text(encoding="utf-8"),
    }


# ---------------------------------------------------------------------------
# BIS IS 10500:2012 Water Analyzer & Filtration Simulator
# ---------------------------------------------------------------------------


@app.post("/api/analyze", response_model=WaterAnalysisResponse)
async def api_analyze_water(sample: WaterSampleInput) -> dict:
    return analyze_water(
        tds=sample.tds,
        ph=sample.ph,
        turbidity=sample.turbidity,
        hardness=sample.hardness,
        chlorine=sample.chlorine,
        temp_c=sample.temp_c,
        uv_disinfected=sample.uv_disinfected,
        data_source=sample.data_source,
    )


@app.post("/api/simulate", response_model=SimulationResponse)
async def api_simulate_filtration(req: SimulationRequest) -> dict:
    return simulate_filtration(
        tds=req.tds,
        ph=req.ph,
        turbidity=req.turbidity,
        hardness=req.hardness,
        chlorine=req.chlorine,
        temp_c=req.temp_c,
        stages=req.stages.model_dump(),
        tds_controller_bypass_pct=req.tds_controller_bypass_pct,
    )


@app.post("/api/maintenance/estimate", response_model=MaintenanceResponse)
async def api_estimate_maintenance(req: MaintenanceRequest) -> dict:
    return estimate_maintenance(
        residents=req.residents,
        liters_per_person_day=req.liters_per_person_day,
        input_tds=req.input_tds,
        turbidity=req.turbidity,
        days_since_sediment=req.days_since_sediment,
        days_since_carbon=req.days_since_carbon,
        days_since_ro=req.days_since_ro,
        days_since_tank_clean=req.days_since_tank_clean,
        uses_ro=req.uses_ro,
    )


# ---------------------------------------------------------------------------
# Hardware Digital Twin & Real Arduino (pyserial) Bridge
# ---------------------------------------------------------------------------


@app.get("/api/hardware/status", response_model=HardwareStatusResponse)
async def api_hardware_status() -> dict:
    return hardware_bridge.get_telemetry()


@app.post("/api/hardware/config", response_model=HardwareStatusResponse)
async def api_hardware_config(req: HardwareConfigRequest) -> dict:
    try:
        return hardware_bridge.configure(
            mode=req.mode,
            port=req.port,
            baudrate=req.baudrate,
            preset=req.preset,
            manual_values=req.manual_values,
            clear_manual_values=req.clear_manual_values,
            actuator_command=req.actuator_command,
            buzzer_test=req.buzzer_test,
            auto_fluctuate=req.auto_fluctuate,
            action=req.action,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/hardware/randomize", response_model=HardwareStatusResponse)
async def api_hardware_randomize() -> dict:
    try:
        return hardware_bridge.randomize_sample()
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.websocket("/ws/telemetry")
async def ws_telemetry(websocket: WebSocket) -> None:
    await websocket.accept()
    try:
        while True:
            packet = hardware_bridge.get_telemetry()
            await websocket.send_json(packet)
            await asyncio.sleep(1.0)
    except WebSocketDisconnect:
        return
    except Exception:
        return


# ---------------------------------------------------------------------------
# Field Logs & Anonymised PG / Campus Sites (SQLite)
# ---------------------------------------------------------------------------


@app.get("/api/logs", response_model=FieldLogListResponse)
async def api_list_logs(
    site_id: Optional[str] = Query(None, description="Filter by anonymised site ID"),
    data_source: Optional[DataSource] = Query(
        None, description="Filter strictly by MEASURED_FIELD or SIMULATED_ESTIMATED"
    ),
) -> dict:
    return list_field_logs(site_id=site_id, data_source=data_source)


@app.post("/api/logs", response_model=FieldLogRecord, status_code=201)
async def api_create_log(
    payload: FieldLogCreate,
    x_admin_token: Optional[str] = Header(default=None, alias="X-Admin-Token"),
) -> dict:
    try:
        data = payload.model_dump()
        data["verification_tier"] = (
            "TEAM_VERIFIED" if verify_admin_token(x_admin_token) else "RESIDENT_LOGGED"
        )
        return create_field_log(data)
    except UnknownSiteError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Resident Symptom / Issue Reports (CROWD_OBSERVATION)
# ---------------------------------------------------------------------------


@app.post("/api/reports", response_model=SymptomReportRecord, status_code=201)
async def api_create_report(payload: SymptomReportCreate) -> dict:
    """PUBLIC endpoint: non-meter crowd symptom reports kept separate from field_logs."""
    try:
        return create_symptom_report(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/reports", response_model=SymptomReportListResponse)
async def api_list_reports(
    site_id: Optional[str] = Query(None, description="Filter by location label"),
) -> dict:
    return list_symptom_reports(site_id=site_id)


@app.patch(
    "/api/reports/{report_id}/verify",
    response_model=SymptomReportRecord,
    dependencies=[Depends(require_admin)],
)
async def api_verify_report(report_id: int) -> dict:
    updated = verify_symptom_report(report_id)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Symptom report {report_id} not found.")
    return updated


@app.delete(
    "/api/reports/{report_id}",
    response_model=SymptomReportDeleteResponse,
    dependencies=[Depends(require_admin)],
)
async def api_delete_report(report_id: int) -> dict:
    deleted = delete_symptom_report(report_id)
    if deleted is None:
        raise HTTPException(status_code=404, detail=f"Symptom report {report_id} not found.")
    return deleted


# ---------------------------------------------------------------------------
# Anonymous Community Feedback Micro-Poll (MEASURED_FIELD)
# ---------------------------------------------------------------------------


@app.post("/api/feedback", response_model=FeedbackCreateResponse, status_code=201)
async def api_create_feedback(payload: FeedbackCreate) -> dict:
    """PUBLIC endpoint: anonymous 2-question post-use community poll."""
    return create_feedback(payload.model_dump())


@app.get("/api/feedback/summary", response_model=FeedbackSummaryResponse)
async def api_feedback_summary() -> dict:
    return get_feedback_summary()


@app.delete(
    "/api/feedback/{feedback_id}",
    response_model=FeedbackDeleteResponse,
    dependencies=[Depends(require_admin)],
)
async def api_delete_feedback(feedback_id: int) -> dict:
    deleted = delete_feedback(feedback_id)
    if deleted is None:
        raise HTTPException(status_code=404, detail=f"Feedback entry {feedback_id} not found.")
    return deleted


@app.delete(
    "/api/logs/{log_id}",
    response_model=FieldLogDeleteResponse,
    dependencies=[Depends(require_admin)],
)
async def api_delete_log(log_id: int) -> dict:
    result = delete_field_log(log_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Field log {log_id} not found.")
    return result


@app.get("/api/sites", response_model=SiteListResponse)
async def api_list_sites() -> dict:
    return list_sites()


@app.post(
    "/api/sites",
    response_model=SiteRecord,
    status_code=201,
    dependencies=[Depends(require_admin)],
)
async def api_create_site(payload: SiteCreateRequest) -> dict:
    try:
        return create_site(payload.model_dump())
    except SiteConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.put(
    "/api/sites/{site_id}",
    response_model=SiteRecord,
    dependencies=[Depends(require_admin)],
)
async def api_update_site(site_id: str, payload: SiteUpdateRequest) -> dict:
    try:
        updated = update_site(site_id, payload.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(
            status_code=404,
            detail=f"Site {site_id!r} not found.",
        )
    return updated


@app.delete(
    "/api/sites/{site_id}",
    response_model=SiteDeleteResponse,
    dependencies=[Depends(require_admin)],
)
async def api_delete_site(site_id: str) -> dict:
    try:
        result = delete_site(site_id)
    except SiteConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if result is None:
        raise HTTPException(status_code=404, detail=f"Site {site_id!r} not found.")
    return result


# ---------------------------------------------------------------------------
# Static Frontend Serving (Offline Single-Command Execution)
# ---------------------------------------------------------------------------

if (FRONTEND_DIR / "css").is_dir():
    app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
if (FRONTEND_DIR / "js").is_dir():
    app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")


@app.get("/", include_in_schema=False)
async def serve_frontend_root():
    index_path = FRONTEND_DIR / "index.html"
    if index_path.is_file():
        return FileResponse(str(index_path))
    return JSONResponse(
        {
            "status": "backend_ready",
            "service": "HydroGuard B16",
            "data_source": "SIMULATED_ESTIMATED",
            "message": "Frontend index.html has not been added yet; API is active at /docs.",
        }
    )

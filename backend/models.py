"""Pydantic request and response schemas for HydroGuard B16."""

from __future__ import annotations

import re
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator

DataSource = Literal["MEASURED_FIELD", "SIMULATED_ESTIMATED"]
VerificationTier = Literal["TEAM_VERIFIED", "RESIDENT_LOGGED"]
ReportStatus = Literal["OPEN", "ACKNOWLEDGED"]
HelpfulRating = Literal["YES_CLEARLY", "SOMEWHAT", "NOT_REALLY"]
WardenActionRating = Literal["YES_DEFINITELY", "MAYBE", "ALREADY_KNOW"]

ALLOWED_SYMPTOMS: tuple[str, ...] = (
    "Salty or bitter taste",
    "Flat or metallic taste",
    "Chlorine or chemical smell",
    "Foul or sewage smell",
    "Cloudy or white particles",
    "Rusty or yellowish tint",
    "Slow flow or overdue filter",
    "Stomach or throat discomfort",
)
_ALLOWED_SYMPTOMS_SET = set(ALLOWED_SYMPTOMS)
WaterSource = Literal["Cauvery", "Borewell", "Tanker", "Mixed"]
OverallVerdict = Literal[
    "SAFE_BALANCED",
    "MINERAL_DEPLETED",
    "CAUTION_PERMISSIBLE",
    "UNSAFE",
]
MaintenanceBadge = Literal["GREEN", "AMBER", "RED"]
HardwareMode = Literal["SIMULATION", "ARDUINO_LIVE"]
ActuatorCommand = Literal["G", "A", "R", "V", "X"]
HardwareAction = Literal["randomize_once"]

_PHONE_PATTERN = re.compile(r"\d{10,}")


def _validate_anonymised_site_id(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) < 2 or len(cleaned) > 64:
        raise ValueError("site_id must be between 2 and 64 characters.")
    if any(ord(ch) < 32 for ch in cleaned):
        raise ValueError("site_id must not contain control characters.")
    if "@" in cleaned:
        raise ValueError("Use an anonymised site ID only (no email addresses).")
    compact_digits = re.sub(r"[\s\-()+]", "", cleaned)
    if _PHONE_PATTERN.search(compact_digits):
        raise ValueError("Use an anonymised site ID only (no phone numbers).")
    return cleaned


def _validate_log_site_id(value: str) -> str:
    cleaned = value.strip()
    if len(cleaned) < 1 or len(cleaned) > 80:
        raise ValueError("site_id must be between 1 and 80 characters.")
    if any(ord(ch) < 32 for ch in cleaned):
        raise ValueError("site_id must not contain control characters.")
    if "@" in cleaned:
        raise ValueError("Use a location label only (no email addresses).")
    compact_digits = re.sub(r"[\s\-()+]", "", cleaned)
    if _PHONE_PATTERN.search(compact_digits):
        raise ValueError("Use a location label only (no phone numbers).")
    return cleaned


# ---------------------------------------------------------------------------
# Water Quality Analysis (BIS IS 10500:2012)
# ---------------------------------------------------------------------------


class WaterSampleInput(BaseModel):
    tds: float = Field(..., ge=0.0, le=10000.0, description="Total Dissolved Solids (mg/L)")
    ph: float = Field(..., ge=0.0, le=14.0, description="pH value (0-14)")
    turbidity: float = Field(0.5, ge=0.0, le=200.0, description="Turbidity (NTU)")
    hardness: float = Field(
        120.0, ge=0.0, le=5000.0, description="Total Hardness as CaCO3 (mg/L)"
    )
    chlorine: float = Field(
        0.3, ge=0.0, le=20.0, description="Free Residual Chlorine (mg/L)"
    )
    temp_c: float = Field(25.0, ge=0.0, le=60.0, description="Water temperature (°C)")
    uv_disinfected: bool = Field(
        False,
        description="True when water has passed through an effective UV-C stage (<= 5 NTU)",
    )
    data_source: DataSource = Field(
        "SIMULATED_ESTIMATED",
        description="Explicit 1BCP308 source tag; never blended across sources.",
    )


class ParameterAssessment(BaseModel):
    value: float
    unit: str
    status: str
    bis_acceptable: str
    bis_permissible: str
    note: str


class MineralBalanceAssessment(BaseModel):
    status: str
    summary: str
    estimated_ca_mg_profile: str


class WaterAnalysisResponse(BaseModel):
    data_source: DataSource
    standard: str
    overall_verdict: OverallVerdict
    wqi_score: float = Field(..., ge=0.0, le=100.0)
    wqi_data_source: Literal["SIMULATED_ESTIMATED"] = "SIMULATED_ESTIMATED"
    mineral_balance: MineralBalanceAssessment
    parameters: dict[str, ParameterAssessment]
    recommendation: str
    flags: list[str]


# ---------------------------------------------------------------------------
# Filtration Simulation & Smart Recommender
# ---------------------------------------------------------------------------


class FiltrationStages(BaseModel):
    sediment: bool = True
    activated_carbon: bool = True
    ro_membrane: bool = False
    uv_sterilizer: bool = True
    remineralizer: bool = False


class SimulationRequest(BaseModel):
    tds: float = Field(..., ge=0.0, le=10000.0)
    ph: float = Field(..., ge=0.0, le=14.0)
    turbidity: float = Field(0.8, ge=0.0, le=200.0)
    hardness: float = Field(120.0, ge=0.0, le=5000.0)
    chlorine: float = Field(0.3, ge=0.0, le=20.0)
    temp_c: float = Field(25.0, ge=0.0, le=60.0)
    stages: FiltrationStages = Field(default_factory=FiltrationStages)
    tds_controller_bypass_pct: float = Field(
        0.0, ge=0.0, le=30.0, description="Optional RO bypass blend percentage (0-30%)"
    )


class StageReading(BaseModel):
    stage_key: str
    stage_name: str
    step_index: int
    active: bool
    tds: float
    ph: float
    turbidity: float
    hardness: float
    chlorine: float
    temp_c: float
    delta_tds: float
    delta_ph: float
    delta_turbidity: float
    microbial_safety: str
    warning: Optional[str] = None
    note: str


class RORejectMetrics(BaseModel):
    ro_active: bool
    recovery_rate_pct: float
    reject_rate_pct: float
    reject_liters_per_liter_purified: float
    tds_controller_bypass_pct: float
    effective_reject_liters_per_liter_output: float


class SmartRecommendation(BaseModel):
    data_source: Literal["SIMULATED_ESTIMATED"] = "SIMULATED_ESTIMATED"
    recommended_stages: FiltrationStages
    recommended_tds_bypass_pct: float
    bypass_ro: bool
    projected_output_tds: float
    projected_output_ph: float
    water_saved_liters_per_liter: float
    summary: str
    rationale: list[str]


class SimulationResponse(BaseModel):
    data_source: Literal["SIMULATED_ESTIMATED"] = "SIMULATED_ESTIMATED"
    stages_trace: list[StageReading]
    raw_analysis: WaterAnalysisResponse
    final_analysis: WaterAnalysisResponse
    ro_reject_metrics: RORejectMetrics
    microbial_safety: str
    warnings: list[str]
    smart_recommendation: SmartRecommendation


# ---------------------------------------------------------------------------
# Maintenance & Filter-Life Estimator
# ---------------------------------------------------------------------------


class MaintenanceRequest(BaseModel):
    residents: int = Field(40, ge=1, le=2000)
    liters_per_person_day: float = Field(3.5, gt=0.0, le=50.0)
    input_tds: float = Field(780.0, ge=0.0, le=10000.0)
    turbidity: float = Field(1.5, ge=0.0, le=200.0)
    days_since_sediment: int = Field(0, ge=0, le=3650)
    days_since_carbon: int = Field(0, ge=0, le=3650)
    days_since_ro: int = Field(0, ge=0, le=3650)
    days_since_tank_clean: int = Field(0, ge=0, le=3650)
    uses_ro: bool = True


class ComponentLifeEstimate(BaseModel):
    component_key: str
    component_name: str
    base_cycle_days: int
    effective_cycle_days: int
    days_elapsed: int
    days_remaining: int
    days_overdue: int
    remaining_life_pct: float
    status: MaintenanceBadge
    unit_cost_inr: int
    notes: str


class MaintenanceResponse(BaseModel):
    data_source: Literal["SIMULATED_ESTIMATED"] = "SIMULATED_ESTIMATED"
    residents: int
    liters_per_person_day: float
    daily_purified_liters: float
    monthly_purified_liters: float
    daily_reject_liters: float
    monthly_reject_liters: float
    uses_ro: bool
    components: list[ComponentLifeEstimate]
    overall_status: MaintenanceBadge
    estimated_annual_preventive_cost_inr: int
    estimated_annual_reactive_cost_inr: int
    estimated_preventive_savings_inr: int
    currency: str = "INR"
    cost_assumptions: str


# ---------------------------------------------------------------------------
# Hardware Digital Twin & Arduino Serial Bridge
# ---------------------------------------------------------------------------


class HardwareConfigRequest(BaseModel):
    mode: Optional[HardwareMode] = None
    port: Optional[str] = None
    baudrate: Optional[int] = Field(None, ge=1200, le=115200)
    preset: Optional[str] = None
    manual_values: Optional[dict[str, float]] = None
    clear_manual_values: bool = False
    actuator_command: Optional[ActuatorCommand] = None
    buzzer_test: Optional[bool] = None
    auto_fluctuate: Optional[bool] = None
    action: Optional[HardwareAction] = None

    @field_validator("port")
    @classmethod
    def strip_port(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() if isinstance(v, str) else v


class HardwareStatusResponse(BaseModel):
    data_source: DataSource
    mode: HardwareMode
    requested_mode: HardwareMode
    hardware_connected: bool
    cloud_hosted: bool = False
    auto_fluctuate: bool = False
    port: Optional[str]
    baudrate: int
    available_ports: list[dict[str, str]]
    status_message: str
    active_preset: Optional[str]
    override_mode: str
    timestamp: str
    controller: str
    readings: dict[str, float]
    adc: dict[str, int]
    voltages: dict[str, float]
    pins: dict[str, Any]
    lcd_lines: list[str]
    raw_serial: str
    verdict: OverallVerdict
    wqi_score: float


# ---------------------------------------------------------------------------
# Field Logs & Anonymised PG / Campus Sites (SQLite)
# ---------------------------------------------------------------------------


class FieldLogCreate(BaseModel):
    site_id: str = Field(..., min_length=1, max_length=80)
    source_type: str = Field(..., min_length=1, max_length=60)
    raw_tds: float = Field(..., ge=0.0, le=10000.0)
    post_tds: Optional[float] = Field(None, ge=0.0, le=10000.0)
    raw_ph: float = Field(..., ge=0.0, le=14.0)
    post_ph: Optional[float] = Field(None, ge=0.0, le=14.0)
    turbidity: float = Field(0.5, ge=0.0, le=200.0)
    hardness: float = Field(120.0, ge=0.0, le=5000.0)
    chlorine: float = Field(0.3, ge=0.0, le=20.0)
    notes: str = Field("", max_length=500)
    data_source: DataSource = "MEASURED_FIELD"
    timestamp: Optional[str] = None

    @field_validator("site_id", mode="before")
    @classmethod
    def strip_site_id_before(cls, v: Any) -> Any:
        return v.strip() if isinstance(v, str) else v

    @field_validator("site_id")
    @classmethod
    def check_site_id(cls, v: str) -> str:
        return _validate_log_site_id(v)

    @field_validator("source_type", mode="before")
    @classmethod
    def strip_source_type_before(cls, v: Any) -> Any:
        return v.strip() if isinstance(v, str) else v

    @field_validator("source_type")
    @classmethod
    def check_source_type(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 1 or len(cleaned) > 60:
            raise ValueError("source_type must be between 1 and 60 non-whitespace characters.")
        if any(ord(ch) < 32 for ch in cleaned):
            raise ValueError("source_type must not contain control characters.")
        return cleaned

    @field_validator("notes")
    @classmethod
    def strip_notes(cls, v: str) -> str:
        return v.strip()


class FieldLogRecord(BaseModel):
    id: int
    timestamp: str
    site_id: str
    source_type: str
    raw_tds: float
    post_tds: Optional[float]
    raw_ph: float
    post_ph: Optional[float]
    turbidity: float
    hardness: float
    chlorine: float
    notes: str
    data_source: DataSource
    verification_tier: VerificationTier = "TEAM_VERIFIED"


class SourceAverageSummary(BaseModel):
    count: int
    avg_raw_tds: Optional[float]
    avg_post_tds: Optional[float]
    avg_raw_ph: Optional[float]
    avg_post_ph: Optional[float]


class FieldLogListResponse(BaseModel):
    data_source: DataSource
    data_source_policy: str = "SEPARATED_NEVER_BLENDED"
    mixed_collection: bool
    source_counts: dict[str, int]
    measured_field_summary: SourceAverageSummary
    simulated_estimated_summary: SourceAverageSummary
    logs: list[FieldLogRecord]


class FieldLogDeleteResponse(BaseModel):
    deleted: bool
    id: int
    data_source: DataSource


class SiteCreateRequest(BaseModel):
    site_id: str = Field(..., min_length=2, max_length=64)
    display_name: Optional[str] = Field(None, max_length=100)
    area: str = Field("V.V. Puram", min_length=1, max_length=64)
    water_source: WaterSource = "Mixed"
    residents: int = Field(40, ge=1, le=2000)
    liters_per_person_day: float = Field(3.5, gt=0.0, le=50.0)
    latest_raw_tds: float = Field(500.0, ge=0.0, le=10000.0)
    latest_post_tds: Optional[float] = Field(None, ge=0.0, le=10000.0)
    latest_ph: float = Field(7.3, ge=0.0, le=14.0)
    latest_turbidity: float = Field(1.0, ge=0.0, le=200.0)
    last_sediment_date: str
    last_carbon_date: str
    last_ro_date: str
    last_tank_clean_date: str
    data_source: DataSource = "SIMULATED_ESTIMATED"
    notes: str = Field("", max_length=500)

    @field_validator("site_id")
    @classmethod
    def check_site_id(cls, v: str) -> str:
        return _validate_anonymised_site_id(v)

    @field_validator("notes")
    @classmethod
    def strip_notes(cls, v: str) -> str:
        return v.strip()

    @field_validator("area", "display_name")
    @classmethod
    def strip_text(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() if isinstance(v, str) else v


class SiteUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(None, min_length=1, max_length=100)
    area: Optional[str] = Field(None, min_length=1, max_length=64)
    water_source: Optional[WaterSource] = None
    residents: Optional[int] = Field(None, ge=1, le=2000)
    liters_per_person_day: Optional[float] = Field(None, gt=0.0, le=50.0)
    latest_raw_tds: Optional[float] = Field(None, ge=0.0, le=10000.0)
    latest_post_tds: Optional[float] = Field(None, ge=0.0, le=10000.0)
    latest_ph: Optional[float] = Field(None, ge=0.0, le=14.0)
    latest_turbidity: Optional[float] = Field(None, ge=0.0, le=200.0)
    input_tds: Optional[float] = Field(None, ge=0.0, le=10000.0)
    turbidity: Optional[float] = Field(None, ge=0.0, le=200.0)
    last_sediment_date: Optional[str] = None
    last_carbon_date: Optional[str] = None
    last_ro_date: Optional[str] = None
    last_tank_clean_date: Optional[str] = None
    data_source: Optional[DataSource] = None
    notes: Optional[str] = Field(None, max_length=500)

    @field_validator("area", "display_name")
    @classmethod
    def strip_text(cls, v: Optional[str]) -> Optional[str]:
        return v.strip() if isinstance(v, str) else v


class SiteRecord(BaseModel):
    site_id: str
    display_name: str
    display_label: str
    area: str
    water_source: WaterSource
    residents: int
    liters_per_person_day: float
    input_tds: float
    turbidity: float
    latest_raw_tds: float
    latest_post_tds: float
    latest_ph: float
    latest_turbidity: float
    last_sediment_date: str
    last_carbon_date: str
    last_ro_date: str
    last_tank_clean_date: str
    notes: str
    data_source: DataSource
    maintenance_estimate: MaintenanceResponse
    water_analysis: WaterAnalysisResponse


class SiteDeleteResponse(BaseModel):
    deleted: bool
    site_id: str
    data_source: DataSource


class SiteListResponse(BaseModel):
    data_source: Literal["SIMULATED_ESTIMATED"] = "SIMULATED_ESTIMATED"
    sites: list[SiteRecord]


class HealthResponse(BaseModel):
    status: str
    service: str
    course: str
    batch: str
    data_source: Literal["SIMULATED_ESTIMATED"] = "SIMULATED_ESTIMATED"
    hardware_mode: HardwareMode
    allowed_site_ids: list[str]


class AdminLoginRequest(BaseModel):
    pin: str = Field(..., min_length=1, max_length=128)


class AdminLoginResponse(BaseModel):
    authenticated: bool
    token: str
    role: Literal["ADMIN"] = "ADMIN"
    expires_in_seconds: int


class AdminStatusResponse(BaseModel):
    is_admin: bool
    role: Literal["ADMIN", "PUBLIC"]


class AdminLogoutResponse(BaseModel):
    authenticated: bool = False
    role: Literal["PUBLIC"] = "PUBLIC"


# ---------------------------------------------------------------------------
# Anonymised PG Resident Field Survey Summary (1BCP308 MEASURED_FIELD)
# ---------------------------------------------------------------------------


class SurveyOptionStat(BaseModel):
    label: str
    count: int = Field(..., ge=0)
    pct: float = Field(..., ge=0.0, le=100.0)


class SurveyQuestionSummary(BaseModel):
    question_id: str
    title: str
    prompt: str
    denominator: int = Field(..., ge=0)
    multi_select: bool = False
    items: list[SurveyOptionStat]


class SurveyQ2Summary(SurveyQuestionSummary):
    skipped: int = Field(..., ge=0)
    respondents_with_any_issue: int = Field(..., ge=0)
    respondents_with_any_issue_pct: float = Field(..., ge=0.0, le=100.0)
    respondents_no_issues_only: int = Field(..., ge=0)
    respondents_no_issues_only_pct: float = Field(..., ge=0.0, le=100.0)
    overlap_count: int = Field(..., ge=0)
    overlap_note: str


class SurveyQ4Summary(SurveyQuestionSummary):
    any_suspected_health_impact: int = Field(..., ge=0)
    any_suspected_health_impact_pct: float = Field(..., ge=0.0, le=100.0)


class SurveyQ5Summary(SurveyQuestionSummary):
    positive_or_open_acceptance: int = Field(..., ge=0)
    positive_or_open_acceptance_pct: float = Field(..., ge=0.0, le=100.0)


class SurveyRoSubset(BaseModel):
    ro_users_total: int = Field(..., ge=0)
    ro_users_pct: float = Field(..., ge=0.0, le=100.0)
    ro_users_q2_answered: int = Field(..., ge=0)
    ro_users_noticing_issues: int = Field(..., ge=0)
    ro_users_noticing_issues_pct: float = Field(..., ge=0.0, le=100.0)
    ro_users_suspected_health_impact: int = Field(..., ge=0)
    ro_users_suspected_health_impact_pct: float = Field(..., ge=0.0, le=100.0)


class SurveySummaryResponse(BaseModel):
    data_source: Literal["MEASURED_FIELD"] = "MEASURED_FIELD"
    source_mode: Literal["csv_file", "verified_fallback"]
    anonymised: bool = True
    survey_instrument: str
    collection_window: str
    total_raw_rows: int = Field(..., ge=0)
    blank_rows_excluded: int = Field(..., ge=0)
    valid_responses: int = Field(..., ge=0)
    q2_answered: int = Field(..., ge=0)
    q2_skipped: int = Field(..., ge=0)
    q1_primary_source: SurveyQuestionSummary
    q2_observed_issues: SurveyQ2Summary
    q3_issue_timing: SurveyQuestionSummary
    q4_health_impact: SurveyQ4Summary
    q5_qr_acceptance: SurveyQ5Summary
    ro_uv_subset: SurveyRoSubset


# ---------------------------------------------------------------------------
# Resident Symptom / Issue Reports (CROWD_OBSERVATION)
# ---------------------------------------------------------------------------


class SymptomReportCreate(BaseModel):
    site_id: str = Field(..., min_length=1, max_length=80)
    source_type: str = Field(..., min_length=1, max_length=60)
    symptoms: list[str] = Field(..., min_length=1, max_length=8)
    notes: str = Field("", max_length=300)

    @field_validator("site_id", mode="before")
    @classmethod
    def strip_report_site_before(cls, v: Any) -> Any:
        return v.strip() if isinstance(v, str) else v

    @field_validator("site_id")
    @classmethod
    def validate_report_site(cls, v: str) -> str:
        return _validate_log_site_id(v)

    @field_validator("source_type", mode="before")
    @classmethod
    def strip_report_source_before(cls, v: Any) -> Any:
        return v.strip() if isinstance(v, str) else v

    @field_validator("source_type")
    @classmethod
    def validate_report_source(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 1 or len(cleaned) > 60:
            raise ValueError("source_type must be between 1 and 60 non-whitespace characters.")
        if any(ord(ch) < 32 for ch in cleaned):
            raise ValueError("source_type must not contain control characters.")
        return cleaned

    @field_validator("symptoms")
    @classmethod
    def validate_symptoms(cls, values: list[str]) -> list[str]:
        if not values:
            raise ValueError("Select at least one symptom or water issue.")
        cleaned_list: list[str] = []
        seen: set[str] = set()
        for raw in values:
            item = raw.strip() if isinstance(raw, str) else ""
            if item not in _ALLOWED_SYMPTOMS_SET:
                raise ValueError(f"Invalid symptom value: {item!r}")
            if item not in seen:
                seen.add(item)
                cleaned_list.append(item)
        if not (1 <= len(cleaned_list) <= 8):
            raise ValueError("Provide between 1 and 8 unique symptoms.")
        return cleaned_list

    @field_validator("notes", mode="before")
    @classmethod
    def strip_report_notes(cls, v: Any) -> Any:
        return v.strip() if isinstance(v, str) else ""


class SymptomReportRecord(BaseModel):
    id: int
    site_id: str
    source_type: str
    symptoms: list[str]
    notes: str
    data_source: Literal["CROWD_OBSERVATION"] = "CROWD_OBSERVATION"
    status: ReportStatus
    created_at: str


class SymptomReportListResponse(BaseModel):
    data_source: Literal["CROWD_OBSERVATION"] = "CROWD_OBSERVATION"
    total: int
    open_count: int
    reports: list[SymptomReportRecord]


class SymptomReportDeleteResponse(BaseModel):
    deleted: bool
    id: int
    data_source: Literal["CROWD_OBSERVATION"] = "CROWD_OBSERVATION"


# ---------------------------------------------------------------------------
# Anonymous Community Feedback Micro-Poll (MEASURED_FIELD)
# ---------------------------------------------------------------------------


class FeedbackCreate(BaseModel):
    helpful_rating: HelpfulRating
    will_ask_warden: WardenActionRating
    language: Literal["en", "kn"] = "en"


class FeedbackBucket(BaseModel):
    key: str
    count: int = Field(..., ge=0)
    pct: float = Field(..., ge=0.0, le=100.0)


class FeedbackSummaryResponse(BaseModel):
    data_source: Literal["MEASURED_FIELD"] = "MEASURED_FIELD"
    total_responses: int = Field(..., ge=0)
    helpful_breakdown: list[FeedbackBucket]
    warden_action_breakdown: list[FeedbackBucket]


class FeedbackCreateResponse(FeedbackSummaryResponse):
    id: int
    created_at: str


class FeedbackDeleteResponse(BaseModel):
    deleted: bool
    id: int
    data_source: Literal["MEASURED_FIELD"] = "MEASURED_FIELD"

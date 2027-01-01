"""Anonymised PG resident drinking-water survey analytics (1BCP308 MEASURED_FIELD).

Dynamically aggregates ``data/pg_survey.csv`` when present using Python's stdlib
``csv`` module (dropping blank rows and handling ``;``-separated multi-select Q2
responses). If the CSV file is absent (e.g. a fresh deploy without the export),
falls back to the verified summary computed from the team's Google Form export.

Privacy: zero raw rows, zero timestamps, zero names/emails/phones/PG identifiers
are ever returned by this module.
"""

from __future__ import annotations

import csv
import re
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

DEFAULT_SURVEY_CSV_PATH = (
    Path(__file__).resolve().parent.parent / "data" / "pg_survey.csv"
)

SURVEY_INSTRUMENT = "1BCP308 PG Residents Drinking Water Google Form"
DEFAULT_COLLECTION_WINDOW = "29–30 Dec 2026"
NO_ISSUES_LABEL = "No issues noticed"
RO_SOURCE_PREFIX = "PG's installed RO/UV water purifier"

_Q1_ORDER = (
    "PG's installed RO/UV water purifier",
    "20L water cans provided by the PG",
    "Self-purchased bottled water or personal 20L cans",
    "Direct tap / boiled tap water",
)
_Q2_ORDER = (
    "Unusual taste (flat, salty, metallic, or bitter)",
    "Foul smell or chlorine odour",
    "Cloudiness / visible particles / white deposits in bottles",
    "No issues noticed",
)
_Q3_ORDER = (
    "When the PG switches to tanker/borewell water",
    "Randomly / throughout the month",
    "Not applicable",
    "After heavy rains or seasonal changes",
)
_Q4_ORDER = (
    "Yes (frequently)",
    "Yes (once or twice)",
    "No",
    "Not Sure",
)
_Q5_ORDER = (
    "Yes, definitely",
    "Maybe",
    "No",
)

_TS_DATE_RE = re.compile(r"(\d{4})/(\d{1,2})/(\d{1,2})")


def _pct(count: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((count / total) * 100.0, 1)


def _format_ordered_items(
    counts: Counter[str],
    preferred_order: tuple[str, ...],
    denominator: int,
) -> list[dict[str, Any]]:
    ordered_labels = [lbl for lbl in preferred_order if lbl in counts]
    extras = sorted(
        (lbl for lbl in counts if lbl not in preferred_order),
        key=lambda lbl: (-counts[lbl], lbl),
    )
    items: list[dict[str, Any]] = []
    for lbl in ordered_labels + extras:
        c = int(counts[lbl])
        items.append({"label": lbl, "count": c, "pct": _pct(c, denominator)})
    # Ensure canonical labels with 0 count stay visible in charts/tables
    seen = {item["label"] for item in items}
    if not extras:
        rebuilt: list[dict[str, Any]] = []
        for lbl in preferred_order:
            c = int(counts.get(lbl, 0))
            rebuilt.append({"label": lbl, "count": c, "pct": _pct(c, denominator)})
        for item in items:
            if item["label"] not in set(preferred_order) and item["label"] in seen:
                rebuilt.append(item)
        return rebuilt
    return items


def _derive_collection_window(timestamps: list[str]) -> str:
    dates = []
    for raw in timestamps:
        m = _TS_DATE_RE.search(raw)
        if not m:
            continue
        try:
            dates.append(datetime(int(m.group(1)), int(m.group(2)), int(m.group(3))))
        except ValueError:
            continue
    if not dates:
        return DEFAULT_COLLECTION_WINDOW
    first, last = min(dates), max(dates)
    if first.year == last.year and first.month == last.month:
        if first.day == last.day:
            return f"{first.day} {first.strftime('%b %Y')}"
        return f"{first.day}–{last.day} {last.strftime('%b %Y')}"
    if first.year == last.year:
        return f"{first.day} {first.strftime('%b')}–{last.day} {last.strftime('%b %Y')}"
    return f"{first.strftime('%d %b %Y')}–{last.strftime('%d %b %Y')}"


def _verified_fallback_summary() -> dict[str, Any]:
    """Exact verified summary from the team's 1BCP308 Google Form export."""
    return {
        "data_source": "MEASURED_FIELD",
        "source_mode": "verified_fallback",
        "anonymised": True,
        "survey_instrument": SURVEY_INSTRUMENT,
        "collection_window": DEFAULT_COLLECTION_WINDOW,
        "total_raw_rows": 42,
        "blank_rows_excluded": 1,
        "valid_responses": 41,
        "q2_answered": 40,
        "q2_skipped": 1,
        "q1_primary_source": {
            "question_id": "Q1",
            "title": "Primary Drinking Water Source",
            "prompt": "What is your main source of drinking water in the PG?",
            "denominator": 41,
            "multi_select": False,
            "items": [
                {"label": "PG's installed RO/UV water purifier", "count": 29, "pct": 70.7},
                {"label": "20L water cans provided by the PG", "count": 4, "pct": 9.8},
                {"label": "Self-purchased bottled water or personal 20L cans", "count": 4, "pct": 9.8},
                {"label": "Direct tap / boiled tap water", "count": 4, "pct": 9.8},
            ],
        },
        "q2_observed_issues": {
            "question_id": "Q2",
            "title": "Observed Water Issues (Last 3 Months)",
            "prompt": "Which of the following have you noticed in the last 3 months? (Multi-select)",
            "denominator": 40,
            "multi_select": True,
            "skipped": 1,
            "items": [
                {"label": "Unusual taste (flat, salty, metallic, or bitter)", "count": 16, "pct": 40.0},
                {"label": "Foul smell or chlorine odour", "count": 10, "pct": 25.0},
                {"label": "Cloudiness / visible particles / white deposits in bottles", "count": 9, "pct": 22.5},
                {"label": "No issues noticed", "count": 9, "pct": 22.5},
            ],
            "respondents_with_any_issue": 32,
            "respondents_with_any_issue_pct": 80.0,
            "respondents_no_issues_only": 8,
            "respondents_no_issues_only_pct": 20.0,
            "overlap_count": 1,
            "overlap_note": (
                "1 respondent selected both a water issue and \"No issues noticed\", "
                "so respondents noticing >= 1 issue = 32 (80.0%) and \"No issues noticed\" only = 8 (20.0%)."
            ),
        },
        "q3_issue_timing": {
            "question_id": "Q3",
            "title": "Timing of Water Issues",
            "prompt": "If you noticed any water quality issues, when do they usually happen?",
            "denominator": 41,
            "multi_select": False,
            "items": [
                {"label": "When the PG switches to tanker/borewell water", "count": 15, "pct": 36.6},
                {"label": "Randomly / throughout the month", "count": 11, "pct": 26.8},
                {"label": "Not applicable", "count": 9, "pct": 22.0},
                {"label": "After heavy rains or seasonal changes", "count": 6, "pct": 14.6},
            ],
        },
        "q4_health_impact": {
            "question_id": "Q4",
            "title": "Suspected Health Impact (Past 6 Months)",
            "prompt": (
                "Stomach upset, acidity, or throat irritation suspected to be linked "
                "to the PG's drinking water."
            ),
            "denominator": 41,
            "multi_select": False,
            "items": [
                {"label": "Yes (frequently)", "count": 15, "pct": 36.6},
                {"label": "Yes (once or twice)", "count": 13, "pct": 31.7},
                {"label": "No", "count": 8, "pct": 19.5},
                {"label": "Not Sure", "count": 5, "pct": 12.2},
            ],
            "any_suspected_health_impact": 28,
            "any_suspected_health_impact_pct": 68.3,
        },
        "q5_qr_acceptance": {
            "question_id": "Q5",
            "title": "QR Transparency Card Acceptance",
            "prompt": (
                "Would a monthly water-quality sticker/QR code showing latest TDS/pH "
                "and next filter-change due date increase confidence?"
            ),
            "denominator": 41,
            "multi_select": False,
            "items": [
                {"label": "Yes, definitely", "count": 21, "pct": 51.2},
                {"label": "Maybe", "count": 15, "pct": 36.6},
                {"label": "No", "count": 5, "pct": 12.2},
            ],
            "positive_or_open_acceptance": 36,
            "positive_or_open_acceptance_pct": 87.8,
        },
        "ro_uv_subset": {
            "ro_users_total": 29,
            "ro_users_pct": 70.7,
            "ro_users_q2_answered": 28,
            "ro_users_noticing_issues": 22,
            "ro_users_noticing_issues_pct": 78.6,
            "ro_users_suspected_health_impact": 18,
            "ro_users_suspected_health_impact_pct": 62.1,
        },
    }


def _parse_survey_csv(csv_path: Path) -> dict[str, Any]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.reader(fh))

    if len(rows) < 2:
        raise ValueError("Survey CSV contains no data rows.")

    data_rows = rows[1:]
    total_raw_rows = len(data_rows)

    valid_rows: list[list[str]] = []
    timestamps: list[str] = []
    for row in data_rows:
        padded = list(row) + [""] * max(0, 6 - len(row))
        q_cells = [c.strip() for c in padded[1:6]]
        if not any(q_cells):
            continue
        valid_rows.append(q_cells)
        if padded[0].strip():
            timestamps.append(padded[0].strip())

    valid_n = len(valid_rows)
    if valid_n == 0:
        raise ValueError("Survey CSV has no non-blank responses.")

    blank_excluded = total_raw_rows - valid_n

    q1_counts: Counter[str] = Counter()
    q2_counts: Counter[str] = Counter()
    q3_counts: Counter[str] = Counter()
    q4_counts: Counter[str] = Counter()
    q5_counts: Counter[str] = Counter()

    q2_answered = 0
    respondents_with_any_issue = 0
    respondents_no_issues_only = 0
    overlap_count = 0
    any_health = 0
    qr_yes_or_maybe = 0

    ro_total = 0
    ro_q2_answered = 0
    ro_with_issue = 0
    ro_health = 0

    for q1, q2, q3, q4, q5 in valid_rows:
        if q1:
            q1_counts[q1] += 1
        if q3:
            q3_counts[q3] += 1
        if q4:
            q4_counts[q4] += 1
        if q5:
            q5_counts[q5] += 1

        is_ro = q1.startswith(RO_SOURCE_PREFIX)
        if is_ro:
            ro_total += 1

        if q4.startswith("Yes"):
            any_health += 1
            if is_ro:
                ro_health += 1

        if q5 in {"Yes, definitely", "Maybe"}:
            qr_yes_or_maybe += 1

        if q2:
            q2_answered += 1
            if is_ro:
                ro_q2_answered += 1
            selected = [opt.strip() for opt in q2.split(";") if opt.strip()]
            # Deduplicate per respondent while preserving count accuracy
            unique_opts = list(dict.fromkeys(selected))
            for opt in unique_opts:
                q2_counts[opt] += 1
            has_real_issue = any(opt != NO_ISSUES_LABEL for opt in unique_opts)
            has_no_issue = NO_ISSUES_LABEL in unique_opts
            if has_real_issue:
                respondents_with_any_issue += 1
                if is_ro:
                    ro_with_issue += 1
                if has_no_issue:
                    overlap_count += 1
            elif has_no_issue:
                respondents_no_issues_only += 1

    q2_skipped = valid_n - q2_answered
    overlap_note = (
        f"{overlap_count} respondent(s) selected both a water issue and \"{NO_ISSUES_LABEL}\", "
        f"so respondents noticing >= 1 issue = {respondents_with_any_issue} "
        f"({_pct(respondents_with_any_issue, q2_answered)}%) and \"{NO_ISSUES_LABEL}\" only = "
        f"{respondents_no_issues_only} ({_pct(respondents_no_issues_only, q2_answered)}%)."
        if overlap_count > 0
        else (
            f"Respondents noticing >= 1 issue = {respondents_with_any_issue} "
            f"({_pct(respondents_with_any_issue, q2_answered)}%); \"{NO_ISSUES_LABEL}\" only = "
            f"{respondents_no_issues_only} ({_pct(respondents_no_issues_only, q2_answered)}%)."
        )
    )

    return {
        "data_source": "MEASURED_FIELD",
        "source_mode": "csv_file",
        "anonymised": True,
        "survey_instrument": SURVEY_INSTRUMENT,
        "collection_window": _derive_collection_window(timestamps),
        "total_raw_rows": total_raw_rows,
        "blank_rows_excluded": blank_excluded,
        "valid_responses": valid_n,
        "q2_answered": q2_answered,
        "q2_skipped": q2_skipped,
        "q1_primary_source": {
            "question_id": "Q1",
            "title": "Primary Drinking Water Source",
            "prompt": "What is your main source of drinking water in the PG?",
            "denominator": valid_n,
            "multi_select": False,
            "items": _format_ordered_items(q1_counts, _Q1_ORDER, valid_n),
        },
        "q2_observed_issues": {
            "question_id": "Q2",
            "title": "Observed Water Issues (Last 3 Months)",
            "prompt": "Which of the following have you noticed in the last 3 months? (Multi-select)",
            "denominator": q2_answered,
            "multi_select": True,
            "skipped": q2_skipped,
            "items": _format_ordered_items(q2_counts, _Q2_ORDER, q2_answered),
            "respondents_with_any_issue": respondents_with_any_issue,
            "respondents_with_any_issue_pct": _pct(respondents_with_any_issue, q2_answered),
            "respondents_no_issues_only": respondents_no_issues_only,
            "respondents_no_issues_only_pct": _pct(respondents_no_issues_only, q2_answered),
            "overlap_count": overlap_count,
            "overlap_note": overlap_note,
        },
        "q3_issue_timing": {
            "question_id": "Q3",
            "title": "Timing of Water Issues",
            "prompt": "If you noticed any water quality issues, when do they usually happen?",
            "denominator": valid_n,
            "multi_select": False,
            "items": _format_ordered_items(q3_counts, _Q3_ORDER, valid_n),
        },
        "q4_health_impact": {
            "question_id": "Q4",
            "title": "Suspected Health Impact (Past 6 Months)",
            "prompt": (
                "Stomach upset, acidity, or throat irritation suspected to be linked "
                "to the PG's drinking water."
            ),
            "denominator": valid_n,
            "multi_select": False,
            "items": _format_ordered_items(q4_counts, _Q4_ORDER, valid_n),
            "any_suspected_health_impact": any_health,
            "any_suspected_health_impact_pct": _pct(any_health, valid_n),
        },
        "q5_qr_acceptance": {
            "question_id": "Q5",
            "title": "QR Transparency Card Acceptance",
            "prompt": (
                "Would a monthly water-quality sticker/QR code showing latest TDS/pH "
                "and next filter-change due date increase confidence?"
            ),
            "denominator": valid_n,
            "multi_select": False,
            "items": _format_ordered_items(q5_counts, _Q5_ORDER, valid_n),
            "positive_or_open_acceptance": qr_yes_or_maybe,
            "positive_or_open_acceptance_pct": _pct(qr_yes_or_maybe, valid_n),
        },
        "ro_uv_subset": {
            "ro_users_total": ro_total,
            "ro_users_pct": _pct(ro_total, valid_n),
            "ro_users_q2_answered": ro_q2_answered,
            "ro_users_noticing_issues": ro_with_issue,
            "ro_users_noticing_issues_pct": _pct(ro_with_issue, ro_q2_answered),
            "ro_users_suspected_health_impact": ro_health,
            "ro_users_suspected_health_impact_pct": _pct(ro_health, ro_total),
        },
    }


def get_survey_summary(csv_path: Optional[Path] = None) -> dict[str, Any]:
    """Return anonymised survey summary from CSV if present, else verified fallback."""
    target = csv_path if csv_path is not None else DEFAULT_SURVEY_CSV_PATH
    if target.is_file():
        return _parse_survey_csv(target)
    return _verified_fallback_summary()

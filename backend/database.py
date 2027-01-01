"""SQLite persistence layer for HydroGuard B16 field logs & maintenance sites.

Privacy Rule (1BCP308): Default seed rows use only anonymised location IDs:
``PG-1 (V.V. Puram)``, ``PG-2 (V.V. Puram)``, and ``Campus Floor 2``.
Users may add additional anonymised PG/site profiles via ``POST /api/sites``.

Data Integrity Rule (1BCP308): Seeds ONLY clearly labeled
``"SIMULATED_ESTIMATED"`` demo baseline presets on first run, leaving
``"MEASURED_FIELD"`` records clean for actual measured readings.
"""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

from backend.simulator import estimate_maintenance
from backend.standards import analyze_water

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "data" / "hydroguard.db"

VALID_WATER_SOURCES = ("Cauvery", "Borewell", "Tanker", "Mixed")
VALID_DATA_SOURCES = ("MEASURED_FIELD", "SIMULATED_ESTIMATED")


class SiteConflictError(ValueError):
    """Raised on duplicate site_id creation or deleting the last remaining site."""


class UnknownSiteError(ValueError):
    """Raised when logging a reading against an unregistered site_id."""


def get_db_path(db_path: Optional[Path | str] = None) -> Path:
    if db_path is not None:
        return Path(db_path)
    env_path = os.environ.get("HYDROGUARD_DB_PATH")
    if env_path:
        return Path(env_path)
    return DEFAULT_DB_PATH


@contextmanager
def _connect(db_path: Optional[Path | str] = None) -> Iterator[sqlite3.Connection]:
    target = get_db_path(db_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target))
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _migrate_maintenance_sites(conn: sqlite3.Connection) -> None:
    """Safely add new PG profile columns to legacy hydroguard.db files idempotently."""
    existing_cols = {
        row[1] for row in conn.execute("PRAGMA table_info(maintenance_sites)").fetchall()
    }
    additions = [
        ("display_name", "TEXT NOT NULL DEFAULT ''"),
        ("area", "TEXT NOT NULL DEFAULT 'V.V. Puram'"),
        ("water_source", "TEXT NOT NULL DEFAULT 'Mixed'"),
        ("latest_raw_tds", "REAL NOT NULL DEFAULT 500.0"),
        ("latest_post_tds", "REAL NOT NULL DEFAULT 120.0"),
        ("latest_ph", "REAL NOT NULL DEFAULT 7.3"),
        ("latest_turbidity", "REAL NOT NULL DEFAULT 1.5"),
    ]
    added: set[str] = set()
    for col_name, col_def in additions:
        if col_name not in existing_cols:
            conn.execute(f"ALTER TABLE maintenance_sites ADD COLUMN {col_name} {col_def}")
            added.add(col_name)

    if not added:
        return

    if "display_name" in added:
        conn.execute(
            """
            UPDATE maintenance_sites
            SET display_name = CASE
                WHEN display_label IS NOT NULL AND TRIM(display_label) != '' THEN display_label
                ELSE site_id
            END
            """
        )
    if "area" in added:
        conn.execute(
            """
            UPDATE maintenance_sites
            SET area = CASE
                WHEN site_id = 'Campus Floor 2' THEN 'BIT Campus'
                ELSE 'V.V. Puram'
            END
            """
        )
    if "water_source" in added:
        conn.execute(
            """
            UPDATE maintenance_sites
            SET water_source = CASE
                WHEN site_id = 'Campus Floor 2' THEN 'Cauvery'
                WHEN site_id LIKE 'PG-%' THEN 'Borewell'
                ELSE 'Mixed'
            END
            """
        )
    if "latest_raw_tds" in added:
        conn.execute("UPDATE maintenance_sites SET latest_raw_tds = input_tds")
    if "latest_turbidity" in added:
        conn.execute("UPDATE maintenance_sites SET latest_turbidity = turbidity")
    if "latest_post_tds" in added:
        conn.execute(
            """
            UPDATE maintenance_sites
            SET latest_post_tds = CASE
                WHEN site_id = 'PG-1 (V.V. Puram)' THEN 78.0
                WHEN site_id = 'PG-2 (V.V. Puram)' THEN 38.0
                WHEN site_id = 'Campus Floor 2' THEN 138.0
                WHEN input_tds > 500.0 THEN ROUND(input_tds * 0.12, 1)
                ELSE input_tds
            END
            """
        )
    if "latest_ph" in added:
        conn.execute(
            """
            UPDATE maintenance_sites
            SET latest_ph = CASE
                WHEN site_id = 'PG-1 (V.V. Puram)' THEN 7.25
                WHEN site_id = 'PG-2 (V.V. Puram)' THEN 6.3
                WHEN site_id = 'Campus Floor 2' THEN 7.3
                ELSE 7.3
            END
            """
        )


def _migrate_field_logs(conn: sqlite3.Connection) -> None:
    """Safely add verification_tier column to legacy field_logs tables idempotently."""
    existing_cols = {
        row[1] for row in conn.execute("PRAGMA table_info(field_logs)").fetchall()
    }
    if "verification_tier" not in existing_cols:
        conn.execute(
            "ALTER TABLE field_logs ADD COLUMN verification_tier TEXT NOT NULL DEFAULT 'TEAM_VERIFIED'"
        )


def _validate_iso_date(field: str, value: str) -> str:
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(
            f"Invalid ISO date format for {field}: {value!r} (expected YYYY-MM-DD)"
        ) from exc
    return value


def init_db(db_path: Optional[Path | str] = None) -> Path:
    """Create tables idempotently, migrate legacy columns, and seed demo presets if empty."""
    target = get_db_path(db_path)
    today = date.today()
    now_iso = datetime.now(timezone.utc).isoformat()

    with _connect(target) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS field_logs (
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
                    CHECK(data_source IN ('MEASURED_FIELD', 'SIMULATED_ESTIMATED')),
                verification_tier TEXT NOT NULL DEFAULT 'TEAM_VERIFIED'
                    CHECK(verification_tier IN ('TEAM_VERIFIED', 'RESIDENT_LOGGED'))
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS symptom_reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                site_id TEXT NOT NULL,
                source_type TEXT NOT NULL,
                symptoms_json TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                data_source TEXT NOT NULL DEFAULT 'CROWD_OBSERVATION'
                    CHECK(data_source = 'CROWD_OBSERVATION'),
                status TEXT NOT NULL DEFAULT 'OPEN'
                    CHECK(status IN ('OPEN', 'ACKNOWLEDGED')),
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS community_feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                helpful_rating TEXT NOT NULL
                    CHECK(helpful_rating IN ('YES_CLEARLY', 'SOMEWHAT', 'NOT_REALLY')),
                will_ask_warden TEXT NOT NULL
                    CHECK(will_ask_warden IN ('YES_DEFINITELY', 'MAYBE', 'ALREADY_KNOW')),
                language TEXT NOT NULL DEFAULT 'en',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS maintenance_sites (
                site_id TEXT PRIMARY KEY,
                display_label TEXT NOT NULL,
                display_name TEXT NOT NULL DEFAULT '',
                area TEXT NOT NULL DEFAULT 'V.V. Puram',
                water_source TEXT NOT NULL DEFAULT 'Mixed',
                residents INTEGER NOT NULL,
                liters_per_person_day REAL NOT NULL DEFAULT 3.5,
                input_tds REAL NOT NULL DEFAULT 500.0,
                turbidity REAL NOT NULL DEFAULT 1.5,
                latest_raw_tds REAL NOT NULL DEFAULT 500.0,
                latest_post_tds REAL NOT NULL DEFAULT 120.0,
                latest_ph REAL NOT NULL DEFAULT 7.3,
                latest_turbidity REAL NOT NULL DEFAULT 1.5,
                last_sediment_date TEXT NOT NULL,
                last_carbon_date TEXT NOT NULL,
                last_ro_date TEXT NOT NULL,
                last_tank_clean_date TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                data_source TEXT NOT NULL
                    CHECK(data_source IN ('MEASURED_FIELD', 'SIMULATED_ESTIMATED')),
                verification_tier TEXT NOT NULL DEFAULT 'TEAM_VERIFIED'
                    CHECK(verification_tier IN ('TEAM_VERIFIED', 'RESIDENT_LOGGED'))
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS symptom_reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                site_id TEXT NOT NULL,
                source_type TEXT NOT NULL,
                symptoms_json TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                data_source TEXT NOT NULL DEFAULT 'CROWD_OBSERVATION'
                    CHECK(data_source = 'CROWD_OBSERVATION'),
                status TEXT NOT NULL DEFAULT 'OPEN'
                    CHECK(status IN ('OPEN', 'ACKNOWLEDGED')),
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS community_feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                helpful_rating TEXT NOT NULL
                    CHECK(helpful_rating IN ('YES_CLEARLY', 'SOMEWHAT', 'NOT_REALLY')),
                will_ask_warden TEXT NOT NULL
                    CHECK(will_ask_warden IN ('YES_DEFINITELY', 'MAYBE', 'ALREADY_KNOW')),
                language TEXT NOT NULL DEFAULT 'en',
                created_at TEXT NOT NULL
            )
            """
        )

        # Safe idempotent migrations for pre-existing hydroguard.db schemas
        _migrate_field_logs(conn)
        _migrate_maintenance_sites(conn)

        # Seed maintenance_sites ONLY if table is empty (idempotent)
        site_count = conn.execute("SELECT COUNT(*) FROM maintenance_sites").fetchone()[0]
        if site_count == 0:
            seed_sites = [
                (
                    "PG-1 (V.V. Puram)",
                    "PG-1 (V.V. Puram)",
                    "PG-1 (V.V. Puram)",
                    "V.V. Puram",
                    "Borewell",
                    42,
                    3.5,
                    780.0,
                    2.4,
                    780.0,
                    78.0,
                    7.25,
                    2.4,
                    (today - timedelta(days=68)).isoformat(),
                    (today - timedelta(days=110)).isoformat(),
                    (today - timedelta(days=260)).isoformat(),
                    (today - timedelta(days=52)).isoformat(),
                    "DEMO PRESET (SIMULATED_ESTIMATED): Replace with verified service log dates.",
                    "SIMULATED_ESTIMATED",
                ),
                (
                    "PG-2 (V.V. Puram)",
                    "PG-2 (V.V. Puram)",
                    "PG-2 (V.V. Puram)",
                    "V.V. Puram",
                    "Borewell",
                    36,
                    3.5,
                    1240.0,
                    4.2,
                    1240.0,
                    38.0,
                    6.3,
                    4.2,
                    (today - timedelta(days=74)).isoformat(),
                    (today - timedelta(days=175)).isoformat(),
                    (today - timedelta(days=340)).isoformat(),
                    (today - timedelta(days=82)).isoformat(),
                    "DEMO PRESET (SIMULATED_ESTIMATED): High-TDS borewell load scenario.",
                    "SIMULATED_ESTIMATED",
                ),
                (
                    "Campus Floor 2",
                    "Campus Floor 2",
                    "Campus Floor 2",
                    "BIT Campus",
                    "Cauvery",
                    120,
                    2.0,
                    145.0,
                    0.8,
                    145.0,
                    138.0,
                    7.3,
                    0.8,
                    (today - timedelta(days=30)).isoformat(),
                    (today - timedelta(days=65)).isoformat(),
                    (today - timedelta(days=90)).isoformat(),
                    (today - timedelta(days=22)).isoformat(),
                    "DEMO PRESET (SIMULATED_ESTIMATED): Cauvery municipal UV baseline (no RO needed).",
                    "SIMULATED_ESTIMATED",
                ),
            ]
            conn.executemany(
                """
                INSERT INTO maintenance_sites (
                    site_id, display_label, display_name, area, water_source,
                    residents, liters_per_person_day, input_tds, turbidity,
                    latest_raw_tds, latest_post_tds, latest_ph, latest_turbidity,
                    last_sediment_date, last_carbon_date, last_ro_date, last_tank_clean_date,
                    notes, data_source
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                seed_sites,
            )

        # Seed field_logs ONLY with SIMULATED_ESTIMATED demo presets if empty
        # Keeps MEASURED_FIELD clean for genuine student field readings
        log_count = conn.execute("SELECT COUNT(*) FROM field_logs").fetchone()[0]
        if log_count == 0:
            seed_logs = [
                (
                    now_iso,
                    "PG-1 (V.V. Puram)",
                    "Borewell + RO (Demo Preset)",
                    780.0,
                    78.0,
                    7.6,
                    7.25,
                    2.4,
                    380.0,
                    0.05,
                    "PG-1 (V.V. Puram) — Demo Preset baseline; awaiting actual field TDS/pH reading.",
                    "SIMULATED_ESTIMATED",
                ),
                (
                    now_iso,
                    "PG-2 (V.V. Puram)",
                    "Hard Borewell + RO (Demo Preset)",
                    1240.0,
                    38.0,
                    7.9,
                    6.3,
                    4.2,
                    560.0,
                    0.02,
                    "PG-2 (V.V. Puram) — Demo Preset showing mineral-depleted RO (<50 mg/L TDS).",
                    "SIMULATED_ESTIMATED",
                ),
                (
                    now_iso,
                    "Campus Floor 2",
                    "Cauvery Municipal + UV (Demo Preset)",
                    142.0,
                    138.0,
                    7.3,
                    7.3,
                    0.8,
                    85.0,
                    0.35,
                    "Campus Floor 2 — Demo Preset municipal baseline (RO bypassed to retain minerals).",
                    "SIMULATED_ESTIMATED",
                ),
            ]
            conn.executemany(
                """
                INSERT INTO field_logs (
                    timestamp, site_id, source_type, raw_tds, post_tds,
                    raw_ph, post_ph, turbidity, hardness, chlorine, notes, data_source
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                seed_logs,
            )

        conn.commit()
    return target


def _avg(values: list[float]) -> Optional[float]:
    if not values:
        return None
    return round(sum(values) / len(values), 2)


def _summarize_source(rows: list[dict[str, Any]]) -> dict[str, Any]:
    raw_tds_vals = [float(r["raw_tds"]) for r in rows]
    post_tds_vals = [float(r["post_tds"]) for r in rows if r["post_tds"] is not None]
    raw_ph_vals = [float(r["raw_ph"]) for r in rows]
    post_ph_vals = [float(r["post_ph"]) for r in rows if r["post_ph"] is not None]
    return {
        "count": len(rows),
        "avg_raw_tds": _avg(raw_tds_vals),
        "avg_post_tds": _avg(post_tds_vals),
        "avg_raw_ph": _avg(raw_ph_vals),
        "avg_post_ph": _avg(post_ph_vals),
    }


def list_field_logs(
    site_id: Optional[str] = None,
    data_source: Optional[str] = None,
    db_path: Optional[Path | str] = None,
) -> dict[str, Any]:
    """Fetch field logs while strictly separating MEASURED_FIELD vs SIMULATED_ESTIMATED summaries."""
    clauses: list[str] = []
    params: list[Any] = []

    if site_id:
        clauses.append("site_id = ?")
        params.append(site_id)
    if data_source:
        clauses.append("data_source = ?")
        params.append(data_source)

    sql = "SELECT * FROM field_logs"
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY id DESC"

    with _connect(db_path) as conn:
        rows = [dict(r) for r in conn.execute(sql, params).fetchall()]

    measured_rows = [r for r in rows if r["data_source"] == "MEASURED_FIELD"]
    simulated_rows = [r for r in rows if r["data_source"] == "SIMULATED_ESTIMATED"]

    if data_source in ("MEASURED_FIELD", "SIMULATED_ESTIMATED"):
        envelope_source = data_source
    elif measured_rows and not simulated_rows:
        envelope_source = "MEASURED_FIELD"
    else:
        envelope_source = "SIMULATED_ESTIMATED"

    return {
        "data_source": envelope_source,
        "data_source_policy": "SEPARATED_NEVER_BLENDED",
        "mixed_collection": bool(measured_rows and simulated_rows),
        "source_counts": {
            "MEASURED_FIELD": len(measured_rows),
            "SIMULATED_ESTIMATED": len(simulated_rows),
        },
        "measured_field_summary": _summarize_source(measured_rows),
        "simulated_estimated_summary": _summarize_source(simulated_rows),
        "logs": rows,
    }


def create_field_log(
    payload: dict[str, Any], db_path: Optional[Path | str] = None
) -> dict[str, Any]:
    """Insert a water reading log (supports both official PG sites and custom typed locations).

    Never creates or modifies rows in ``maintenance_sites`` (Admin-only).
    """
    ts = payload.get("timestamp") or datetime.now(timezone.utc).isoformat()
    tier = payload.get("verification_tier") or "TEAM_VERIFIED"
    if tier not in ("TEAM_VERIFIED", "RESIDENT_LOGGED"):
        tier = "RESIDENT_LOGGED"
    with _connect(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO field_logs (
                timestamp, site_id, source_type, raw_tds, post_tds,
                raw_ph, post_ph, turbidity, hardness, chlorine, notes, data_source,
                verification_tier
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ts,
                payload["site_id"],
                payload["source_type"],
                float(payload["raw_tds"]),
                float(payload["post_tds"]) if payload.get("post_tds") is not None else None,
                float(payload["raw_ph"]),
                float(payload["post_ph"]) if payload.get("post_ph") is not None else None,
                float(payload.get("turbidity", 0.5)),
                float(payload.get("hardness", 120.0)),
                float(payload.get("chlorine", 0.3)),
                payload.get("notes", ""),
                payload["data_source"],
                tier,
            ),
        )
        new_id = cursor.lastrowid
        row = conn.execute(
            "SELECT * FROM field_logs WHERE id = ?", (new_id,)
        ).fetchone()
        conn.commit()
    return dict(row)


def delete_field_log(
    log_id: int, db_path: Optional[Path | str] = None
) -> Optional[dict[str, Any]]:
    with _connect(db_path) as conn:
        row = conn.execute(
            "SELECT id, data_source FROM field_logs WHERE id = ?", (log_id,)
        ).fetchone()
        if row is None:
            return None
        conn.execute("DELETE FROM field_logs WHERE id = ?", (log_id,))
        conn.commit()
        return {
            "deleted": True,
            "id": int(row["id"]),
            "data_source": row["data_source"],
        }


def _days_since(iso_date: str, ref_today: Optional[date] = None) -> int:
    today = ref_today or date.today()
    parsed = date.fromisoformat(iso_date)
    return max(0, (today - parsed).days)


def _enrich_site_row(row: dict[str, Any]) -> dict[str, Any]:
    today = date.today()
    raw_tds = float(row.get("latest_raw_tds") if row.get("latest_raw_tds") is not None else row["input_tds"])
    post_tds = float(row.get("latest_post_tds") if row.get("latest_post_tds") is not None else raw_tds)
    ph = float(row.get("latest_ph") if row.get("latest_ph") is not None else 7.3)
    turb = float(row.get("latest_turbidity") if row.get("latest_turbidity") is not None else row["turbidity"])
    display_name = (row.get("display_name") or "").strip() or (row.get("display_label") or row["site_id"])
    area = (row.get("area") or "").strip() or ("BIT Campus" if row["site_id"] == "Campus Floor 2" else "V.V. Puram")
    water_source = row.get("water_source") if row.get("water_source") in VALID_WATER_SOURCES else "Mixed"
    uses_ro = raw_tds > 500.0 or (water_source == "Borewell" and raw_tds > 350.0)

    estimate = estimate_maintenance(
        residents=int(row["residents"]),
        liters_per_person_day=float(row["liters_per_person_day"]),
        input_tds=raw_tds,
        turbidity=turb,
        days_since_sediment=_days_since(row["last_sediment_date"], today),
        days_since_carbon=_days_since(row["last_carbon_date"], today),
        days_since_ro=_days_since(row["last_ro_date"], today),
        days_since_tank_clean=_days_since(row["last_tank_clean_date"], today),
        uses_ro=uses_ro,
    )
    est_hardness = 85.0 if post_tds <= 200.0 else min(600.0, round(post_tds * 0.45, 1))
    analysis = analyze_water(
        tds=post_tds,
        ph=ph,
        turbidity=turb,
        hardness=est_hardness,
        chlorine=0.25,
        uv_disinfected=not uses_ro,
        data_source=row["data_source"],
    )
    return {
        **row,
        "display_name": display_name,
        "display_label": row.get("display_label") or display_name,
        "area": area,
        "water_source": water_source,
        "latest_raw_tds": raw_tds,
        "latest_post_tds": post_tds,
        "latest_ph": ph,
        "latest_turbidity": turb,
        "input_tds": raw_tds,
        "turbidity": turb,
        "maintenance_estimate": estimate,
        "water_analysis": analysis,
    }


def list_sites(db_path: Optional[Path | str] = None) -> dict[str, Any]:
    with _connect(db_path) as conn:
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM maintenance_sites ORDER BY rowid ASC"
            ).fetchall()
        ]
    return {
        "data_source": "SIMULATED_ESTIMATED",
        "sites": [_enrich_site_row(r) for r in rows],
    }


def create_site(
    payload: dict[str, Any],
    db_path: Optional[Path | str] = None,
) -> dict[str, Any]:
    date_fields = (
        "last_sediment_date",
        "last_carbon_date",
        "last_ro_date",
        "last_tank_clean_date",
    )
    for field in date_fields:
        _validate_iso_date(field, payload[field])

    site_id = payload["site_id"].strip()
    display_name = (payload.get("display_name") or "").strip() or site_id
    area = (payload.get("area") or "V.V. Puram").strip() or "V.V. Puram"
    water_source = payload.get("water_source", "Mixed")
    if water_source not in VALID_WATER_SOURCES:
        raise ValueError(f"Invalid water_source: {water_source!r}")
    data_source = payload.get("data_source", "SIMULATED_ESTIMATED")
    if data_source not in VALID_DATA_SOURCES:
        raise ValueError(f"Invalid data_source: {data_source!r}")

    raw_tds = float(payload["latest_raw_tds"])
    post_tds = (
        float(payload["latest_post_tds"])
        if payload.get("latest_post_tds") is not None
        else (round(raw_tds * 0.12, 1) if raw_tds > 500.0 else raw_tds)
    )
    ph = float(payload.get("latest_ph", 7.3))
    turb = float(payload.get("latest_turbidity", 1.0))

    with _connect(db_path) as conn:
        exists = conn.execute(
            "SELECT 1 FROM maintenance_sites WHERE site_id = ?", (site_id,)
        ).fetchone()
        if exists is not None:
            raise SiteConflictError(f"Site {site_id!r} already exists.")

        conn.execute(
            """
            INSERT INTO maintenance_sites (
                site_id, display_label, display_name, area, water_source,
                residents, liters_per_person_day, input_tds, turbidity,
                latest_raw_tds, latest_post_tds, latest_ph, latest_turbidity,
                last_sediment_date, last_carbon_date, last_ro_date, last_tank_clean_date,
                notes, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                site_id,
                display_name,
                display_name,
                area,
                water_source,
                int(payload["residents"]),
                float(payload.get("liters_per_person_day", 3.5)),
                raw_tds,
                turb,
                raw_tds,
                post_tds,
                ph,
                turb,
                payload["last_sediment_date"],
                payload["last_carbon_date"],
                payload["last_ro_date"],
                payload["last_tank_clean_date"],
                payload.get("notes", ""),
                data_source,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM maintenance_sites WHERE site_id = ?", (site_id,)
        ).fetchone()
    return _enrich_site_row(dict(row))


def update_site(
    site_id: str,
    updates: dict[str, Any],
    db_path: Optional[Path | str] = None,
) -> Optional[dict[str, Any]]:
    date_fields = (
        "last_sediment_date",
        "last_carbon_date",
        "last_ro_date",
        "last_tank_clean_date",
    )
    for field in date_fields:
        if field in updates and updates[field] is not None:
            _validate_iso_date(field, updates[field])

    normalized = dict(updates)
    # Keep legacy and new columns synchronized regardless of which key caller sent
    if normalized.get("latest_raw_tds") is not None:
        normalized["input_tds"] = float(normalized["latest_raw_tds"])
    elif normalized.get("input_tds") is not None:
        normalized["latest_raw_tds"] = float(normalized["input_tds"])

    if normalized.get("latest_turbidity") is not None:
        normalized["turbidity"] = float(normalized["latest_turbidity"])
    elif normalized.get("turbidity") is not None:
        normalized["latest_turbidity"] = float(normalized["turbidity"])

    if normalized.get("display_name") is not None:
        normalized["display_label"] = normalized["display_name"]

    if "water_source" in normalized and normalized["water_source"] not in VALID_WATER_SOURCES:
        raise ValueError(f"Invalid water_source: {normalized['water_source']!r}")
    if "data_source" in normalized and normalized["data_source"] not in VALID_DATA_SOURCES:
        raise ValueError(f"Invalid data_source: {normalized['data_source']!r}")

    allowed_cols = (
        "display_label",
        "display_name",
        "area",
        "water_source",
        "residents",
        "liters_per_person_day",
        "input_tds",
        "turbidity",
        "latest_raw_tds",
        "latest_post_tds",
        "latest_ph",
        "latest_turbidity",
        "last_sediment_date",
        "last_carbon_date",
        "last_ro_date",
        "last_tank_clean_date",
        "notes",
        "data_source",
    )
    set_clauses: list[str] = []
    params: list[Any] = []
    for col in allowed_cols:
        if col in normalized and normalized[col] is not None:
            set_clauses.append(f"{col} = ?")
            params.append(normalized[col])

    with _connect(db_path) as conn:
        existing = conn.execute(
            "SELECT * FROM maintenance_sites WHERE site_id = ?", (site_id,)
        ).fetchone()
        if existing is None:
            return None

        if set_clauses:
            params.append(site_id)
            conn.execute(
                f"UPDATE maintenance_sites SET {', '.join(set_clauses)} WHERE site_id = ?",
                params,
            )
            conn.commit()

        row = conn.execute(
            "SELECT * FROM maintenance_sites WHERE site_id = ?", (site_id,)
        ).fetchone()
    return _enrich_site_row(dict(row))


def delete_site(
    site_id: str,
    db_path: Optional[Path | str] = None,
) -> Optional[dict[str, Any]]:
    with _connect(db_path) as conn:
        existing = conn.execute(
            "SELECT site_id, data_source FROM maintenance_sites WHERE site_id = ?",
            (site_id,),
        ).fetchone()
        if existing is None:
            return None
        total = conn.execute("SELECT COUNT(*) FROM maintenance_sites").fetchone()[0]
        if total <= 1:
            raise SiteConflictError("Cannot delete the last remaining PG/site.")
        conn.execute("DELETE FROM maintenance_sites WHERE site_id = ?", (site_id,))
        conn.commit()
        return {
            "deleted": True,
            "site_id": existing["site_id"],
            "data_source": existing["data_source"],
        }


# ---------------------------------------------------------------------------
# Resident Symptom / Issue Reports (CROWD_OBSERVATION — isolated from logs)
# ---------------------------------------------------------------------------


def _serialize_report_row(row: sqlite3.Row) -> dict[str, Any]:
    raw_symptoms = row["symptoms_json"]
    try:
        parsed = json.loads(raw_symptoms)
        symptoms = [str(s) for s in parsed] if isinstance(parsed, list) else []
    except (ValueError, TypeError):
        symptoms = []
    return {
        "id": int(row["id"]),
        "site_id": row["site_id"],
        "source_type": row["source_type"],
        "symptoms": symptoms,
        "notes": row["notes"] or "",
        "data_source": "CROWD_OBSERVATION",
        "status": row["status"],
        "created_at": row["created_at"],
    }


def create_symptom_report(
    payload: dict[str, Any], db_path: Optional[Path | str] = None
) -> dict[str, Any]:
    created_at = datetime.now(timezone.utc).isoformat()
    symptoms_json = json.dumps(list(payload["symptoms"]), ensure_ascii=False)
    with _connect(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO symptom_reports (
                site_id, source_type, symptoms_json, notes, data_source, status, created_at
            ) VALUES (?, ?, ?, ?, 'CROWD_OBSERVATION', 'OPEN', ?)
            """,
            (
                payload["site_id"],
                payload["source_type"],
                symptoms_json,
                payload.get("notes", ""),
                created_at,
            ),
        )
        new_id = cursor.lastrowid
        row = conn.execute(
            "SELECT * FROM symptom_reports WHERE id = ?", (new_id,)
        ).fetchone()
        conn.commit()
    return _serialize_report_row(row)


def list_symptom_reports(
    site_id: Optional[str] = None, db_path: Optional[Path | str] = None
) -> dict[str, Any]:
    sql = "SELECT * FROM symptom_reports"
    params: list[Any] = []
    if site_id:
        sql += " WHERE site_id = ?"
        params.append(site_id)
    sql += " ORDER BY id DESC"
    with _connect(db_path) as conn:
        rows = conn.execute(sql, params).fetchall()
    reports = [_serialize_report_row(r) for r in rows]
    open_count = sum(1 for r in reports if r["status"] == "OPEN")
    return {
        "data_source": "CROWD_OBSERVATION",
        "total": len(reports),
        "open_count": open_count,
        "reports": reports,
    }


def verify_symptom_report(
    report_id: int, db_path: Optional[Path | str] = None
) -> Optional[dict[str, Any]]:
    with _connect(db_path) as conn:
        existing = conn.execute(
            "SELECT * FROM symptom_reports WHERE id = ?", (report_id,)
        ).fetchone()
        if existing is None:
            return None
        conn.execute(
            "UPDATE symptom_reports SET status = 'ACKNOWLEDGED' WHERE id = ?",
            (report_id,),
        )
        conn.commit()
        updated = conn.execute(
            "SELECT * FROM symptom_reports WHERE id = ?", (report_id,)
        ).fetchone()
    return _serialize_report_row(updated)


def delete_symptom_report(
    report_id: int, db_path: Optional[Path | str] = None
) -> Optional[dict[str, Any]]:
    with _connect(db_path) as conn:
        existing = conn.execute(
            "SELECT id, data_source FROM symptom_reports WHERE id = ?", (report_id,)
        ).fetchone()
        if existing is None:
            return None
        conn.execute("DELETE FROM symptom_reports WHERE id = ?", (report_id,))
        conn.commit()
        return {
            "deleted": True,
            "id": int(existing["id"]),
            "data_source": existing["data_source"],
        }


# ---------------------------------------------------------------------------
# Anonymous Community Feedback Micro-Poll (MEASURED_FIELD)
# ---------------------------------------------------------------------------

_HELPFUL_KEYS = ("YES_CLEARLY", "SOMEWHAT", "NOT_REALLY")
_WARDEN_KEYS = ("YES_DEFINITELY", "MAYBE", "ALREADY_KNOW")


def _pct_round(count: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((count / total) * 100.0, 1)


def get_feedback_summary(db_path: Optional[Path | str] = None) -> dict[str, Any]:
    with _connect(db_path) as conn:
        total = int(conn.execute("SELECT COUNT(*) FROM community_feedback").fetchone()[0])
        helpful_rows = conn.execute(
            "SELECT helpful_rating, COUNT(*) AS cnt FROM community_feedback GROUP BY helpful_rating"
        ).fetchall()
        warden_rows = conn.execute(
            "SELECT will_ask_warden, COUNT(*) AS cnt FROM community_feedback GROUP BY will_ask_warden"
        ).fetchall()

    h_map = {r["helpful_rating"]: int(r["cnt"]) for r in helpful_rows}
    w_map = {r["will_ask_warden"]: int(r["cnt"]) for r in warden_rows}

    helpful_breakdown = [
        {"key": k, "count": h_map.get(k, 0), "pct": _pct_round(h_map.get(k, 0), total)}
        for k in _HELPFUL_KEYS
    ]
    warden_action_breakdown = [
        {"key": k, "count": w_map.get(k, 0), "pct": _pct_round(w_map.get(k, 0), total)}
        for k in _WARDEN_KEYS
    ]

    return {
        "data_source": "MEASURED_FIELD",
        "total_responses": total,
        "helpful_breakdown": helpful_breakdown,
        "warden_action_breakdown": warden_action_breakdown,
    }


def create_feedback(
    payload: dict[str, Any], db_path: Optional[Path | str] = None
) -> dict[str, Any]:
    created_at = datetime.now(timezone.utc).isoformat()
    lang = (payload.get("language") or "en").strip().lower()
    if lang not in ("en", "kn"):
        lang = "en"
    with _connect(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO community_feedback (helpful_rating, will_ask_warden, language, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                payload["helpful_rating"],
                payload["will_ask_warden"],
                lang,
                created_at,
            ),
        )
        new_id = int(cursor.lastrowid)
        conn.commit()
    summary = get_feedback_summary(db_path=db_path)
    return {
        "id": new_id,
        "created_at": created_at,
        **summary,
    }


def delete_feedback(
    feedback_id: int, db_path: Optional[Path | str] = None
) -> Optional[dict[str, Any]]:
    with _connect(db_path) as conn:
        existing = conn.execute(
            "SELECT id FROM community_feedback WHERE id = ?", (feedback_id,)
        ).fetchone()
        if existing is None:
            return None
        conn.execute("DELETE FROM community_feedback WHERE id = ?", (feedback_id,))
        conn.commit()
        return {
            "deleted": True,
            "id": int(existing["id"]),
            "data_source": "MEASURED_FIELD",
        }

# HydroGuard B16 — AGENTS.md

## Project Overview

**HydroGuard B16** is a full-stack Safe Drinking Water Quality, Filtration Simulation, and Maintenance Monitoring platform built for an undergraduate Electronics/VLSI Engineering Community Project.

- **Course:** 1BCP308, Batch B16 — BIT Bengaluru
- **Primary SDG:** SDG 6 (Clean Water and Sanitation)
- **Supporting SDG:** SDG 3 (Good Health and Well-Being)
- **Root Folder:** `aqua-monitor-b16/`
- **Status:** Project scaffold only (folders, `AGENTS.md`, `requirements.txt`). Do not add application code until instructed.

---

## Technology Stack

- **Backend:** Python, FastAPI, Uvicorn (`uvicorn[standard]`), Pydantic
- **Persistence:** SQLite via Python's built-in `sqlite3` module (local file database, zero external DB servers)
- **Hardware Interface:** `pyserial` for live USB serial telemetry from Arduino, paired with a software Digital Twin generator
- **Frontend:** Vanilla HTML5, CSS3, ES6 JavaScript modules/scripts
- **Charting:** Chart.js via CDN only
- **Hardware Firmware:** Arduino C/C++ sketch (`arduino/hydroguard_node.ino`)
- **Testing:** `pytest` and `httpx` (FastAPI test client)

---

## Planned Folder Structure

```text
aqua-monitor-b16/
├── AGENTS.md
├── requirements.txt
├── backend/
│   ├── __init__.py
│   ├── main.py               # FastAPI app serving API + static frontend
│   ├── standards.py          # BIS IS 10500:2012 thresholds & mineral-balance rules
│   ├── simulator.py          # Filtration train math, filter-life & reject-water engine
│   ├── hardware_bridge.py    # Digital Twin telemetry generator + Arduino pyserial reader
│   ├── database.py           # SQLite persistence for field logs & maintenance records
│   └── models.py             # Pydantic request/response schemas
├── frontend/
│   ├── index.html            # App shell + 5 dedicated views with smooth transitions
│   ├── css/
│   │   ├── tokens.css        # Design tokens (clinical/hydrological palette & typography)
│   │   ├── layout.css        # Shell, sidebar/topbar, view transition animations
│   │   └── components.css    # Cards, hardware SVG schematic, gauges, tables, QR card
│   └── js/
│       ├── api.js            # Clean Fetch/WebSocket wrapper to FastAPI backend
│       ├── router.js         # Page-to-page navigation & transition controller
│       ├── hardware_twin.js  # Interactive Arduino + Sensor + LCD + LED SVG renderer
│       ├── simulator_ui.js   # Water analyzer, filtration stage toggles & Chart.js logic
│       ├── maintenance_ui.js # Filter-life estimator, logs table & QR PG status card
│       └── app.js            # App bootstrap & global Simulation/Arduino mode switch
├── arduino/
│   └── hydroguard_node.ino   # Reference Arduino sketch matching the exact serial packet format
└── tests/
    └── test_backend.py       # Pytest verification suite for all math & API endpoints
```

---

## Setup & Run Commands

Run all commands from inside `aqua-monitor-b16/`:

```powershell
# 1. Create and activate a virtual environment (PowerShell)
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install Python dependencies
pip install -r requirements.txt

# 3. Start the full-stack app (API + static frontend) with a single command
uvicorn backend.main:app --reload

# 4. Run the verification test suite
pytest
```

The FastAPI application in `backend/main.py` must mount and serve `frontend/` directly so the entire platform runs from the single `uvicorn` command.

---

## Strict Constraints (Non-Negotiable)

### 1. Stack & Offline Demo-Day Rule
- Backend: Python FastAPI + SQLite (`sqlite3`) + `pyserial`.
- Frontend: Vanilla HTML5 / CSS3 / ES6 JS (Chart.js via CDN only).
- **Forbidden:** NO React, NO Vite, NO Tailwind, NO Node/npm build steps, NO external database servers (PostgreSQL, MySQL, MongoDB, Redis, etc.).
- Everything must run offline on demo day with a single command: `uvicorn backend.main:app --reload`.
  - Keep core UI layout, SVG icons, navigation, tables, forms, and the hardware digital twin fully functional even if the CDN is unreachable.

### 2. Data Integrity Rule (1BCP308 Compliance)
- **Every UI metric and every API response MUST carry a `data_source` field** with an exact literal value of either:
  - `"MEASURED_FIELD"` — actual logged TDS/pH readings captured in the field
  - `"SIMULATED_ESTIMATED"` — model projections, filtration math outputs, filter life estimates, reject-water calculations, and simulated Arduino streams
- **Never blend the two sources.** Do not average, merge, overwrite, or display a combined value that mixes measured field readings with simulated/estimated projections.
- Visually distinguish `"MEASURED_FIELD"` vs `"SIMULATED_ESTIMATED"` badges on every card, gauge, chart dataset, and table row.

### 3. Privacy Rule
- Use **only anonymised location IDs**:
  - `PG-1 (V.V. Puram)`
  - `PG-2 (V.V. Puram)`
  - `Campus Floor 2`
- **Never** include real PG names, hostel/building names, street addresses, phone numbers, or student names in code, seed data, logs, tests, or UI copy.

### 4. Visual Anti-Slop Rule
- Use a **clinical / hydrological** design system defined in `frontend/css/tokens.css` (clean light/neutral surfaces, clear contrast, crisp tabular numerals for readings, calm hydrological accents).
- **Forbidden:**
  - NO dark cyberpunk purple/pink neon gradients
  - NO generic glassmorphism (`backdrop-filter: blur(...)` frosted cards)
  - NO emojis as UI icons — use crisp inline `<svg>` icons only

---

## Coding Standards

### Python / Backend
- Use explicit type hints and Pydantic models (`backend/models.py`) for all API request and response payloads. Enforce `Literal["MEASURED_FIELD", "SIMULATED_ESTIMATED"]` on `data_source`.
- Keep domain thresholds and BIS IS 10500:2012 references centralized in `backend/standards.py` — do not duplicate magic threshold constants across files.
- Keep pure calculation logic (`standards.py`, `simulator.py`) decoupled from FastAPI routes and SQLite I/O so it is cleanly unit-testable.
- Use parameterized SQLite queries in `backend/database.py` (never string-interpolated SQL). Ensure tables initialize cleanly on startup with idempotent schema creation.
- Handle missing/disconnected serial ports gracefully in `backend/hardware_bridge.py` without crashing the server; clearly report hardware vs. simulation mode and never silently spoof live hardware data as `"MEASURED_FIELD"`.
- Return clear HTTP status codes and structured JSON errors for invalid input or unavailable serial hardware.

### Frontend (HTML / CSS / ES6 JS)
- Keep design tokens (colors, spacing, radius, shadows, typography) strictly in `frontend/css/tokens.css`; layout shell and view transitions in `frontend/css/layout.css`; reusable components in `frontend/css/components.css`.
- Keep API and WebSocket calls centralized in `frontend/js/api.js` (no scattered raw `fetch` calls across UI modules).
- Always render the `data_source` badge directly from the API payload; never hardcode `"MEASURED_FIELD"` for simulated values.
- Use crisp inline SVG elements for all icons and for the interactive hardware schematic (`hardware_twin.js`).
- Keep DOM updates safe (prefer `textContent` / controlled DOM builders over unsafe `innerHTML` with untrusted data).
- Maintain accessible contrast, keyboard-navigable controls, semantic HTML landmarks, and responsive layout behavior.

### Arduino Reference Firmware
- Keep `arduino/hydroguard_node.ino` strictly synchronized with the serial packet schema, delimiter/JSON format, baud rate, and units parsed by `backend/hardware_bridge.py`.
- Document pin mappings, sensor assumptions, and packet format clearly in header comments.

### Testing
- `tests/test_backend.py` must verify:
  - BIS IS 10500:2012 classification and mineral-balance rules (`standards.py`)
  - Filtration stage math, filter-life estimation, and reject-water engine (`simulator.py`)
  - Hardware bridge Digital Twin telemetry output and packet parsing (`hardware_bridge.py`)
  - SQLite persistence and anonymised location validation (`database.py`)
  - FastAPI endpoints via `httpx` / `TestClient`, asserting presence and correctness of `data_source` on every response and verifying no privacy-violating identifiers appear in seed/response data.
- Tests must run offline with no physical Arduino attached.

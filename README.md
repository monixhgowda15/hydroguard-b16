# HydroGuard B16

Full-stack **Safe Drinking Water Quality (BIS IS 10500:2012)**, **Multi-Stage Filtration Simulation**, **Filter-Life & Reject-Water Maintenance Monitoring**, and **Arduino Uno R3 Hardware Digital Twin** platform.

- **Course:** 1BCP308, Batch B16 — BIT Bengaluru
- **Primary SDG:** SDG 6 (Clean Water and Sanitation)
- **Supporting SDG:** SDG 3 (Good Health and Well-Being)

---

## Key Features (5 Views)

1. **Water Quality Overview (`#/overview`)** — Live 1 Hz telemetry gauges (TDS, pH, Turbidity, BIS-weighted WQI), rolling 30-second Chart.js trend, 1-click Bengaluru water source presets, mineral-balance alerts, and BIS IS 10500:2012 compliance breakdown.
2. **Arduino Hardware Digital Twin (`#/hardware-twin`)** — Interactive ATmega328P SVG schematic (A0 TDS, A1 pH, A2 Turbidity, D2 DS18B20, I2C `0x27` 16x2 LCD, D6–D8 status LEDs, D9 buzzer, D10 relay/solenoid valve), 10-bit ADC readouts, actuator override buttons, 9600-baud Serial Monitor, and built-in `arduino/hydroguard_node.ino` viewer.
   - **Locked Simulation by Default:** Readings stay rock-steady (`Live Drift: OFF (Locked)`) for presentations, with synchronized **`Live Drift: ON (Fluctuating)`** and **`Randomize Sample`** controls across the Top Bar, Overview, and Hardware Twin.
3. **Multi-Stage Filtration Simulator (`#/filtration-sim`)** — Interactive toggleable Sediment (5 µm), Activated Carbon (GAC/CTO), RO Membrane (28% recovery / 72% reject), UV-C (11W with turbidity shadowing guard), and Remineralizer stages, TDS controller bypass slider, smart optimal train recommender, and pre- vs. post-filtration comparison chart.
4. **Maintenance & Waste (`#/maintenance`)** — Load-adjusted filter-life projections, overhead tank cleaning schedule, daily/monthly RO reject-water waste, preventive vs. reactive INR cost estimates, and quick-load selector synced with saved PG/campus sites.
5. **Field Test Logbook & QR Card (`#/pg-portal`)** — SQLite field logger strictly separating `MEASURED_FIELD` vs `SIMULATED_ESTIMATED` records (never blended), CSV export, full **PG / Site Manager CRUD** (`+ Add New PG`, `Edit PG`, `Delete` with safe schema migration), and offline pure-JS **printable QR dispenser transparency stickers**.

---

## Tech Stack

- **Backend:** Python 3.11, FastAPI, Uvicorn (`uvicorn[standard]`), Pydantic, SQLite (`sqlite3`), `pyserial`
- **Frontend:** Vanilla HTML5, CSS3, ES6 JavaScript modules (Chart.js via CDN with offline fallback)
- **Firmware:** Arduino C/C++ reference sketch ([`arduino/hydroguard_node.ino`](arduino/hydroguard_node.ino))
- **Tests:** `pytest`, `httpx` (26 automated unit & API tests)

---

## Data Integrity & Privacy (1BCP308)

- Every metric and API payload carries an explicit `data_source` literal: `"MEASURED_FIELD"` or `"SIMULATED_ESTIMATED"`. The two sources are **never averaged or blended**.
- Only anonymised site identifiers are seeded and recommended (`PG-1 (V.V. Puram)`, `PG-2 (V.V. Puram)`, `Campus Floor 2`).

---

## Local Setup & Run

```powershell
# 1. Create and activate a virtual environment (Windows PowerShell)
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install dependencies
pip install -r requirements.txt

# 3. Start the full-stack server (API + WebSocket + static frontend)
uvicorn backend.main:app --reload
```

Open **`http://127.0.0.1:8000`** in your browser. *(API docs available at `/docs`.)*

### Run Tests

```powershell
pytest -v
```

---

## Public vs. Admin Access Control (RBAC)

Any visitor scanning a PG QR sticker or opening the Render URL lands in **Public View** (no login required):

| Role | Allowed Actions |
|---|---|
| **Public / Resident** *(no token)* | Browse all 5 views, test sliders/presets/filtration/digital twin, read sites & logs, export CSV, print QR card, **submit new field readings (`POST /api/logs`)** |
| **Admin** *(`X-Admin-Token`)* | Everything above **plus** `DELETE /api/logs/{id}`, `POST /api/sites`, `PUT /api/sites/{site_id}`, `DELETE /api/sites/{site_id}` |

Admin authentication uses pure-stdlib HMAC-SHA256 signed session tokens with constant-time `hmac.compare_digest` verification (`backend/auth.py`).

### Auth Environment Variables
- `HYDROGUARD_ADMIN_PIN` — Admin passcode (defaults to `B16-ADMIN` for **local dev only** with a startup warning; always set a strong secret value on Render).
- `HYDROGUARD_SECRET_KEY` — Token signing secret (auto-generated on Render via `generateValue: true`; ephemeral per process locally if unset).

---

## Deploy on Render (WebSocket + FastAPI)

This repository includes [`render.yaml`](render.yaml) for one-click deployment on Render:

1. Push this repo to GitHub (already done).
2. In Render, choose **New → Blueprint** and select this GitHub repository.
3. Render automatically builds and starts:
   - **Build:** `pip install -r requirements.txt`
   - **Start:** `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check:** `/api/health`
4. When prompted for **`HYDROGUARD_ADMIN_PIN`**, enter your private team/warden passcode (`HYDROGUARD_SECRET_KEY` is generated automatically).

> **Cloud note:** Render sets `RENDER=true`, which keeps the app safely in **Simulation Twin** mode (`cloud_hosted: true`, no USB COM port access attempted). Local runs retain full `pyserial` Arduino USB support. On Render's free tier, SQLite (`data/hydroguard.db`) re-initializes with the 3 seeded demo sites on redeploy; attach a Render Persistent Disk and set `HYDROGUARD_DB_PATH` to its mount path for durable cloud persistence.

---

## Project Structure

```text
aqua-monitor-b16/
├── render.yaml
├── requirements.txt
├── backend/
│   ├── main.py               # FastAPI app, REST routes, /ws/telemetry & static mount
│   ├── standards.py          # BIS IS 10500:2012 rules & WQI engine
│   ├── simulator.py          # Filtration train, smart recommender & maintenance math
│   ├── hardware_bridge.py    # Locked/drift Digital Twin + Arduino pyserial bridge
│   ├── database.py           # SQLite persistence, safe migration & site CRUD
│   └── models.py             # Pydantic schemas
├── frontend/
│   ├── index.html            # 5-view shell & modals
│   ├── css/                  # tokens.css, layout.css, components.css
│   └── js/                   # api.js, router.js, app.js, hardware_twin.js, simulator_ui.js, maintenance_ui.js
├── arduino/
│   └── hydroguard_node.ino   # Reference Arduino Uno R3 sketch (9600 baud)
└── tests/
    └── test_backend.py       # 26 offline unit & API tests
```

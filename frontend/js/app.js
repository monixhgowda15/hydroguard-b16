/**
 * HydroGuard B16 — Application Bootstrap & Overview Telemetry Console
 * Coordinates hash routing, global Simulation/Arduino mode switch, WebSocket 1 Hz stream,
 * Overview arc gauges + Chart.js live trend + BIS table, and all sub-view modules.
 */

import {
  api,
  buildWhatsAppUrl,
  clearAdminToken,
  connectTelemetryStream,
  getAdminToken,
  setAdminToken,
  setUnauthorizedHandler,
} from "./api.js";
import { createRouter } from "./router.js";
import { initHardwareTwin } from "./hardware_twin.js";
import { initSimulatorUI } from "./simulator_ui.js";
import { initMaintenanceUI, initPgPortalUI } from "./maintenance_ui.js";
import { initWaterGuideUI } from "./water_guide_ui.js";
import { initTestingGuideUI } from "./testing_guide_ui.js";
import { initSurveyUI } from "./survey_ui.js";
import { bindLangToggleButtons } from "./i18n_kn.js";

const SYMPTOM_OPTIONS = [
  "Salty or bitter taste",
  "Flat or metallic taste",
  "Chlorine or chemical smell",
  "Foul or sewage smell",
  "Cloudy or white particles",
  "Rusty or yellowish tint",
  "Slow flow or overdue filter",
  "Stomach or throat discomfort",
];

const SYMPTOM_GUIDANCE = {
  "Salty or bitter taste": "Likely high dissolved salts / TDS (> 500 mg/L) or exhausted RO membrane. Request TDS check and inspect RO membrane rejection.",
  "Flat or metallic taste": "Often over-purified RO water (< 50 mg/L TDS) or slightly acidic pH (< 6.5). Ask technician to adjust TDS controller to 80–180 mg/L or add a remineralizer.",
  "Chlorine or chemical smell": "Activated Carbon (GAC/CTO) filter is likely exhausted or chlorine residual is high (> 1.0 mg/L). Replace carbon cartridge before drinking.",
  "Foul or sewage smell": "CRITICAL: Stop drinking immediately. Boil water at a rolling boil >= 1 min (or use BIS IS 14543 sealed water), check sump for cracks/cross-contamination, and escalate to BWSSB 1916.",
  "Cloudy or white particles": "High turbidity or scaling. Do NOT rely on UV-C alone; clean overhead tank/sump and replace the 5-micron sediment filter / inspect RO.",
  "Rusty or yellowish tint": "Pipeline rust, silt, or elevated iron. Flush tap, clean storage tanks, replace sediment filter, and consider an RDW&SD / NABL lab chemical check.",
  "Slow flow or overdue filter": "Clogged 5-micron sediment filter, carbon block, or fouled RO membrane. Check the Maintenance Tracker and request overdue cartridge replacement.",
  "Stomach or throat discomfort": "Stop direct consumption until verified. Use boiled or certified sealed water, alert PG management promptly, and call Karnataka Health Helpline (104) if multiple residents fall ill.",
};

const OVERVIEW_SCENARIOS = [
  {
    key: "cauvery",
    name: "Cauvery Municipal Supply",
    spec: "TDS 145 · pH 7.3 · 0.9 NTU",
    values: { tds: 145, ph: 7.3, turbidity: 0.9, hardness: 85, chlorine: 0.35, temp_c: 25.0 },
  },
  {
    key: "borewell",
    name: "V.V. Puram Borewell",
    spec: "TDS 980 · pH 7.6 · 3.2 NTU",
    values: { tds: 980, ph: 7.6, turbidity: 3.2, hardness: 460, chlorine: 0.05, temp_c: 26.2 },
  },
  {
    key: "tanker",
    name: "Private Tanker (Mixed)",
    spec: "TDS 690 · pH 7.8 · 4.8 NTU",
    values: { tds: 690, ph: 7.8, turbidity: 4.8, hardness: 310, chlorine: 0.05, temp_c: 26.8 },
  },
  {
    key: "overro",
    name: "Over-Purified PG RO",
    spec: "TDS 24 · pH 6.1 · 0.2 NTU",
    values: { tds: 24, ph: 6.1, turbidity: 0.2, hardness: 14, chlorine: 0.0, temp_c: 24.8 },
  },
  {
    key: "tank",
    name: "Contaminated Overhead Tank",
    spec: "TDS 540 · pH 6.4 · 7.5 NTU",
    values: { tds: 540, ph: 6.4, turbidity: 7.5, hardness: 240, chlorine: 0.0, temp_c: 27.5 },
  },
];

// Semi-circular arc length for radius=40 in viewBox 0 0 100 60 -> pi * 40
const ARC_LENGTH = Math.PI * 40;

function toast(message, kind = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast ${kind === "error" ? "is-error" : (kind === "success" ? "is-success" : "")}`;
  el.textContent = message;
  container.appendChild(el);
  window.setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 3600);
}

function setArc(pathId, fraction, stateKind) {
  const el = document.getElementById(pathId);
  if (!el) return;
  const clamped = Math.max(0, Math.min(1, fraction));
  el.setAttribute("stroke-dasharray", `${ARC_LENGTH}`);
  el.setAttribute("stroke-dashoffset", `${ARC_LENGTH * (1 - clamped)}`);
  const color = stateKind === "unsafe"
    ? "#B91C1C"
    : (stateKind === "caution" ? "#B45309" : "#15803D");
  el.setAttribute("stroke", color);
}

function stateKindFromStatus(status) {
  if (!status) return "safe";
  if (status.includes("UNSAFE")) return "unsafe";
  if (status === "SAFE" || status === "SAFE_BALANCED" || status === "OPTIMAL_BALANCED" || status === "ACCEPTABLE" || status === "SAFE_DISINFECTED") {
    return "safe";
  }
  return "caution";
}

function badgeClassFromKind(kind) {
  if (kind === "unsafe") return "badge-unsafe";
  if (kind === "caution") return "badge-caution";
  return "badge-safe";
}

function updateSourceBadge(el, dataSource) {
  if (!el || el.dataset.source === dataSource) return;
  el.dataset.source = dataSource;
  const isMeas = dataSource === "MEASURED_FIELD";
  el.className = `badge ${isMeas ? "badge-measured" : "badge-sim"}`;
  let dot = el.querySelector(".badge-dot");
  if (!dot) {
    dot = document.createElement("span");
    dot.className = "badge-dot";
    el.appendChild(dot);
  }
  let txtNode = dot.nextSibling;
  if (!txtNode || txtNode.nodeType !== Node.TEXT_NODE) {
    txtNode = document.createTextNode("");
    el.appendChild(txtNode);
  }
  txtNode.nodeValue = isMeas ? "MEASURED FIELD" : "SIMULATED / ESTIMATED";
}

// ---------------------------------------------------------------------------
// Overview Rolling 30-Second Chart.js Trend (Zero Animation / Zero Reflow)
// ---------------------------------------------------------------------------

function createTrendController() {
  const fallbackEl = document.getElementById("overview-chart-fallback");
  const canvas = document.getElementById("overview-trend-chart");
  const labels = [];
  const tdsData = [];
  const phData = [];
  let chart = null;
  let currentYMax = 600;

  function pushPoint(tsLabel, tds, ph) {
    labels.push(tsLabel);
    tdsData.push(tds);
    phData.push(ph);
    if (labels.length > 30) {
      labels.shift();
      tdsData.shift();
      phData.shift();
    }

    if (!window.Chart) {
      if (fallbackEl) {
        fallbackEl.hidden = false;
        fallbackEl.textContent = `Chart.js CDN unavailable offline. Latest live sample: TDS ${tds.toFixed(1)} mg/L · pH ${ph.toFixed(2)}`;
      }
      if (canvas) canvas.hidden = true;
      return;
    }
    if (!canvas) return;
    if (fallbackEl) fallbackEl.hidden = true;
    canvas.hidden = false;

    const bisAcceptableTds = labels.map(() => 500);
    const bisPermissibleTds = labels.map(() => 2000);

    if (!chart) {
      const initMax = Math.max(600, Math.ceil((Math.max(550, ...tdsData) * 1.15) / 200) * 200);
      currentYMax = initMax;
      chart = new window.Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "TDS (mg/L)",
              data: tdsData,
              yAxisID: "yTds",
              borderColor: "#0D7A8A",
              backgroundColor: "rgba(13, 122, 138, 0.08)",
              borderWidth: 2,
              pointRadius: 2,
              tension: 0.25,
              fill: true,
            },
            {
              label: "pH Level",
              data: phData,
              yAxisID: "yPh",
              borderColor: "#0F2940",
              borderWidth: 1.8,
              pointRadius: 1.5,
              tension: 0.25,
            },
            {
              label: "BIS Accept (500)",
              data: bisAcceptableTds,
              yAxisID: "yTds",
              borderColor: "#15803D",
              borderWidth: 1.2,
              borderDash: [5, 4],
              pointRadius: 0,
              fill: false,
            },
            {
              label: "BIS Max (2000)",
              data: bisPermissibleTds,
              yAxisID: "yTds",
              borderColor: "#B91C1C",
              borderWidth: 1.2,
              borderDash: [4, 4],
              pointRadius: 0,
              fill: false,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: {
              position: "bottom",
              labels: { boxWidth: 12, font: { family: "JetBrains Mono", size: 9.5 } },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { maxTicksLimit: 6, font: { family: "JetBrains Mono", size: 9.5 } },
            },
            yTds: {
              type: "linear",
              position: "left",
              beginAtZero: true,
              suggestedMax: currentYMax,
              grid: { color: "#EBF0F4" },
              title: { display: true, text: "TDS (mg/L)", font: { family: "JetBrains Mono", size: 10 } },
              ticks: { font: { family: "JetBrains Mono", size: 9.5 } },
            },
            yPh: {
              type: "linear",
              position: "right",
              min: 4,
              max: 11,
              grid: { drawOnChartArea: false },
              title: { display: true, text: "pH", font: { family: "JetBrains Mono", size: 10 } },
              ticks: { font: { family: "JetBrains Mono", size: 9.5 } },
            },
          },
        },
      });
    } else {
      chart.data.datasets[2].data = bisAcceptableTds;
      chart.data.datasets[3].data = bisPermissibleTds;
      // Only step ceiling up/down in wide 200 mg/L buckets to avoid Y-axis tick jitter.
      const neededMax = Math.max(600, Math.ceil((Math.max(550, ...tdsData) * 1.15) / 200) * 200);
      if (neededMax > currentYMax || neededMax < currentYMax - 400) {
        currentYMax = neededMax;
        chart.options.scales.yTds.suggestedMax = currentYMax;
      }
      chart.update("none");
    }
  }

  return {
    pushPoint,
    resize: () => {
      if (chart && canvas && canvas.offsetParent !== null) {
        chart.resize();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Overview Renderer (In-Place Text/Attribute Updates — Never Rebuilds Rows)
// ---------------------------------------------------------------------------

const BIS_ROW_ORDER = [
  ["tds", "TDS"],
  ["ph", "pH"],
  ["turbidity", "Turbidity"],
  ["hardness", "Hardness (CaCO3)"],
  ["chlorine", "Free Chlorine"],
];
let bisRowRefs = null;

function ensureBisRows(tbody) {
  if (bisRowRefs) return bisRowRefs;
  tbody.textContent = "";
  bisRowRefs = {};
  BIS_ROW_ORDER.forEach(([key, label]) => {
    const tr = document.createElement("tr");

    const tdName = document.createElement("td");
    tdName.style.fontWeight = "600";
    tdName.textContent = label;

    const tdVal = document.createElement("td");
    tdVal.className = "mono";

    const tdAcc = document.createElement("td");
    tdAcc.className = "mono";
    tdAcc.style.fontSize = "0.73rem";

    const tdPerm = document.createElement("td");
    tdPerm.className = "mono";
    tdPerm.style.fontSize = "0.73rem";

    const tdStat = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "badge badge-neutral";
    tdStat.appendChild(badge);

    tr.appendChild(tdName);
    tr.appendChild(tdVal);
    tr.appendChild(tdAcc);
    tr.appendChild(tdPerm);
    tr.appendChild(tdStat);
    tbody.appendChild(tr);

    bisRowRefs[key] = { tdVal, tdAcc, tdPerm, badge };
  });
  return bisRowRefs;
}

function setTextIfChanged(el, nextText) {
  if (el && el.textContent !== nextText) {
    el.textContent = nextText;
  }
}

function compactBisLimit(raw) {
  if (!raw) return "--";
  return String(raw).replace(/\s*\([^)]*\)\s*$/, "").trim();
}

function renderAnalysisIntoOverview(analysis) {
  const verdict = analysis.overall_verdict;
  const vKind = stateKindFromStatus(verdict);
  const params = analysis.parameters;

  const globalVerdict = document.getElementById("global-verdict-badge");
  if (globalVerdict) {
    const nextCls = `badge ${badgeClassFromKind(vKind)}`;
    if (globalVerdict.className !== nextCls) globalVerdict.className = nextCls;
    setTextIfChanged(globalVerdict, verdict);
  }

  const callout = document.getElementById("overview-callout");
  const cTitle = document.getElementById("overview-callout-title");
  const cBody = document.getElementById("overview-callout-body");
  if (callout && cTitle && cBody) {
    const nextCls = `callout callout-${vKind}`;
    if (callout.className !== nextCls) callout.className = nextCls;
    const mineralAlert = params.tds.status === "OVER_PURIFIED" ? " · MINERAL-DEPLETION ALERT" : "";
    setTextIfChanged(cTitle, `Verdict: ${verdict}${mineralAlert} — ${analysis.mineral_balance.status}`);
    setTextIfChanged(cBody, `${analysis.recommendation} (${analysis.mineral_balance.estimated_ca_mg_profile})`);
  }

  // KPI Card updates (attribute/text only)
  const tdsKind = stateKindFromStatus(params.tds.status);
  const phKind = stateKindFromStatus(params.ph.status);
  const turbKind = stateKindFromStatus(params.turbidity.status);
  const wqiKind = analysis.wqi_score >= 80 ? "safe" : (analysis.wqi_score >= 55 ? "caution" : "unsafe");

  const setCardState = (id, kind) => {
    const el = document.getElementById(id);
    const nextCls = `kpi-card state-${kind}`;
    if (el && el.className !== nextCls) el.className = nextCls;
  };
  setCardState("kpi-card-tds", tdsKind);
  setCardState("kpi-card-ph", phKind);
  setCardState("kpi-card-turb", turbKind);
  setCardState("kpi-card-wqi", wqiKind);

  setTextIfChanged(document.getElementById("kpi-val-tds"), params.tds.value.toFixed(1));
  setTextIfChanged(document.getElementById("kpi-status-tds"), params.tds.status);
  setArc("arc-tds", Math.min(1, params.tds.value / 2000), tdsKind);

  setTextIfChanged(document.getElementById("kpi-val-ph"), params.ph.value.toFixed(2));
  setTextIfChanged(document.getElementById("kpi-status-ph"), params.ph.status);
  setArc("arc-ph", params.ph.value / 14, phKind);

  setTextIfChanged(document.getElementById("kpi-val-turb"), params.turbidity.value.toFixed(2));
  setTextIfChanged(document.getElementById("kpi-status-turb"), params.turbidity.status);
  setArc("arc-turb", Math.min(1, params.turbidity.value / 10), turbKind);

  setTextIfChanged(document.getElementById("kpi-val-wqi"), analysis.wqi_score.toFixed(1));
  setTextIfChanged(
    document.getElementById("kpi-status-wqi"),
    analysis.wqi_score >= 80 ? "HIGH QUALITY" : (analysis.wqi_score >= 55 ? "MODERATE" : "POOR")
  );
  setArc("arc-wqi", analysis.wqi_score / 100, wqiKind);

  // Source badges inside KPI cards (only touch when data_source changes)
  const isMeas = analysis.data_source === "MEASURED_FIELD";
  document.querySelectorAll('#overview-kpi-grid [data-role="source-badge"]').forEach((el) => {
    if (el.dataset.source === analysis.data_source) return;
    el.dataset.source = analysis.data_source;
    el.className = `badge ${isMeas ? "badge-measured" : "badge-sim"}`;
    el.textContent = isMeas ? "MEASURED" : "SIMULATED";
  });

  // Mineral badge + detail
  const minBadge = document.getElementById("overview-mineral-badge");
  if (minBadge) {
    const mKind = analysis.mineral_balance.status === "BALANCED_MINERALS" || analysis.mineral_balance.status === "MINERAL_RICH_ACCEPTABLE"
      ? "safe" : "caution";
    const nextCls = `badge ${badgeClassFromKind(mKind)}`;
    if (minBadge.className !== nextCls) minBadge.className = nextCls;
    setTextIfChanged(minBadge, analysis.mineral_balance.status);
  }
  setTextIfChanged(document.getElementById("overview-mineral-detail"), analysis.mineral_balance.summary);

  // Patch existing BIS compliance table rows without rebuilding DOM
  const tbody = document.getElementById("overview-bis-tbody");
  if (!tbody) return;
  const refs = ensureBisRows(tbody);
  BIS_ROW_ORDER.forEach(([key]) => {
    const p = params[key];
    const row = refs[key];
    if (!p || !row) return;
    const unitShort = key === "ph" ? "" : ` ${p.unit.split(" ")[0]}`;
    const formatted = key === "ph" || key === "turbidity" || key === "chlorine"
      ? p.value.toFixed(2)
      : p.value.toFixed(1);
    setTextIfChanged(row.tdVal, `${formatted}${unitShort}`);
    row.tdVal.title = `${formatted}${unitShort}`;
    setTextIfChanged(row.tdAcc, compactBisLimit(p.bis_acceptable));
    row.tdAcc.title = p.bis_acceptable || "";
    setTextIfChanged(row.tdPerm, compactBisLimit(p.bis_permissible));
    row.tdPerm.title = p.bis_permissible || "";
    const nextBadgeCls = `badge ${badgeClassFromKind(stateKindFromStatus(p.status))}`;
    if (row.badge.className !== nextBadgeCls) row.badge.className = nextBadgeCls;
    setTextIfChanged(row.badge, p.status);
  });
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

document.addEventListener("DOMContentLoaded", () => {
  const modeBtnSim = document.getElementById("mode-btn-sim");
  const modeBtnLive = document.getElementById("mode-btn-live");
  const portSelect = document.getElementById("com-port-select");
  const connDot = document.getElementById("conn-dot");
  const connLabel = document.getElementById("conn-label");
  const globalSourceBadge = document.getElementById("global-source-badge");
  const noticeBar = document.getElementById("topbar-notice");
  const noticeText = document.getElementById("topbar-notice-text");
  const noticeClose = document.getElementById("topbar-notice-close");
  const presetBar = document.getElementById("overview-preset-bar");
  const mobileBtn = document.getElementById("mobile-menu-btn");
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");

  if (mobileBtn && sidebar && backdrop) {
    mobileBtn.addEventListener("click", () => {
      sidebar.classList.toggle("is-open");
      backdrop.classList.toggle("is-open");
    });
    backdrop.addEventListener("click", () => {
      sidebar.classList.remove("is-open");
      backdrop.classList.remove("is-open");
    });
  }
  if (noticeClose && noticeBar) {
    noticeClose.addEventListener("click", () => { noticeBar.hidden = true; });
  }

  const STATE_STORAGE_KEY = "hydroguard_active_sample_v1";

  let analyzeSeq = 0;
  let lastAnalysisKey = "";
  let lastNotice = "";
  let currentAutoFluctuate = false;
  let currentMode = "SIMULATION";
  let currentCloudHosted = false;
  let isAdminMode = false;
  let routeResizeTimer = null;
  let sitesListCache = [];
  let lastAppliedDeepSite = "";

  const enteredBanner = document.getElementById("overview-entered-banner");
  const enteredBannerText = document.getElementById("overview-entered-text");
  const btnResetEntered = document.getElementById("btn-reset-entered");

  // Quick Water Data Entry modal elements (accessible to Public & Admin)
  const entryModal = document.getElementById("water-entry-modal");
  const entryForm = document.getElementById("water-entry-form");
  const entryError = document.getElementById("entry-form-error");
  const entrySite = document.getElementById("entry-site");
  const entrySiteHint = document.getElementById("entry-site-hint");
  const entrySourceType = document.getElementById("entry-source-type");
  const entryDataSource = document.getElementById("entry-data-source");
  const entryRawTds = document.getElementById("entry-raw-tds");
  const entryPostTds = document.getElementById("entry-post-tds");
  const entryPh = document.getElementById("entry-ph");
  const entryTurb = document.getElementById("entry-turb");
  const entryHard = document.getElementById("entry-hard");
  const entryChl = document.getElementById("entry-chl");
  const entryTemp = document.getElementById("entry-temp");
  const entryNotes = document.getElementById("entry-notes");
  const btnCloseEntryModal = document.getElementById("btn-close-entry-modal");
  const btnCancelEntryModal = document.getElementById("btn-cancel-entry-modal");
  const btnSubmitEntry = document.getElementById("btn-submit-entry");

  // Centralized shared active-sample state store (sessionStorage-backed)
  const state = window.HydroGuardState || {
    activeSample: null,
    userEnteredLock: false,
    loadedDispenser: null,
    twinPacket: null,
    updatedAt: null,
  };
  window.HydroGuardState = state;

  function loadPersistedState() {
    try {
      const raw = window.sessionStorage.getItem(STATE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.activeSample && typeof parsed.activeSample === "object") {
        return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return null;
  }

  function persistAndBroadcastState() {
    state.updatedAt = new Date().toISOString();
    try {
      window.sessionStorage.setItem(
        STATE_STORAGE_KEY,
        JSON.stringify({
          activeSample: state.activeSample,
          userEnteredLock: Boolean(state.userEnteredLock),
          loadedDispenser: state.loadedDispenser || null,
          updatedAt: state.updatedAt,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(
      new CustomEvent("hydroguard:sample-updated", { detail: { ...state } })
    );
  }

  function syncEnteredBannerUI() {
    if (!enteredBanner) return;
    const show = Boolean(state.userEnteredLock && state.activeSample);
    enteredBanner.hidden = !show;
    if (show && enteredBannerText) {
      const s = state.activeSample;
      const label = state.loadedDispenser || s.site_id || "Custom Sample";
      const srcSuffix = s.source_type && s.source_type !== label ? ` (${s.source_type})` : "";
      enteredBannerText.textContent =
        `${label}${srcSuffix} · TDS ${Number(s.tds).toFixed(1)} mg/L · pH ${Number(s.ph).toFixed(2)} · ${s.data_source}`;
    }
  }

  function syncEntrySiteOptions(sites) {
    sitesListCache = Array.isArray(sites) ? sites : [];
    const dl = document.getElementById("hydroguard-site-options");
    if (dl) {
      dl.textContent = "";
      sitesListCache.forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s.site_id;
        dl.appendChild(opt);
      });
    }
    if (entrySite && !entrySite.value.trim() && sitesListCache.length > 0) {
      entrySite.value = sitesListCache[0].site_id;
    }
    updateEntrySiteHint();
  }

  function updateEntrySiteHint() {
    if (!entrySiteHint || !entrySite) return;
    const typed = entrySite.value.trim();
    const isOfficial = sitesListCache.some((s) => s.site_id === typed);
    if (!typed || isOfficial) {
      entrySiteHint.textContent =
        "Saved to the Field Test Logbook via POST /api/logs (Public allowed). Custom locations never alter official Admin-managed PG dispenser profiles.";
    } else {
      entrySiteHint.textContent =
        `"${typed}" will be saved to the Field Test Logbook without adding or editing official PG dispenser profiles.`;
    }
  }

  function showEntryError(msg) {
    if (!entryError) return;
    if (!msg) {
      entryError.hidden = true;
      entryError.textContent = "";
    } else {
      entryError.hidden = false;
      entryError.textContent = msg;
    }
  }

  function openEntryModal(prefillSample = null, initialTab = "meter") {
    showEntryError("");
    const src = prefillSample || state.activeSample;
    if (src) {
      if (entryRawTds && src.raw_tds != null) entryRawTds.value = String(src.raw_tds);
      else if (entryRawTds && src.tds != null) entryRawTds.value = String(src.tds);
      if (entryPostTds) entryPostTds.value = "";
      if (entryPh && src.ph != null) entryPh.value = String(Number(src.ph).toFixed(2));
      if (entryTurb && src.turbidity != null) entryTurb.value = String(src.turbidity);
      if (entryHard && src.hardness != null) entryHard.value = String(src.hardness);
      if (entryChl && src.chlorine != null) entryChl.value = String(src.chlorine);
      if (entryTemp && src.temp_c != null) entryTemp.value = String(src.temp_c);
    }
    updateEntrySiteHint();
    setEntryModalTab(initialTab);
    if (entryModal) entryModal.hidden = false;
    window.setTimeout(() => {
      if (initialTab === "issue") {
        const symSite = document.getElementById("symptom-site");
        if (symSite) symSite.focus();
      } else if (entryRawTds) {
        entryRawTds.focus();
      }
    }, 20);
  }

  function closeEntryModal() {
    if (entryModal) entryModal.hidden = true;
    showEntryError("");
  }

  function readGuideSiteFromHash() {
    const hash = window.location.hash || "";
    const routePart = hash.replace(/^#\/?/, "").split("?")[0].trim();
    if (routePart !== "water-guide") return "";
    const qIdx = hash.indexOf("?");
    if (qIdx === -1) return "";
    try {
      return (new URLSearchParams(hash.slice(qIdx + 1)).get("site") || "").trim();
    } catch {
      return "";
    }
  }

  function matchSiteId(rawParam, sites) {
    if (!rawParam || !Array.isArray(sites) || sites.length === 0) return null;
    const needle = rawParam.trim().toLowerCase();
    return (
      sites.find((s) => s.site_id.toLowerCase() === needle) ||
      sites.find((s) => s.site_id.toLowerCase().startsWith(needle + " ")) ||
      sites.find((s) => s.site_id.toLowerCase().startsWith(needle)) ||
      null
    );
  }

  const authRoleBadge = document.getElementById("auth-role-badge");
  const btnAuthToggle = document.getElementById("btn-auth-toggle");
  const btnAuthLabel = document.getElementById("btn-auth-label");
  const authToggleIcon = document.getElementById("auth-toggle-icon");
  const adminModal = document.getElementById("admin-login-modal");
  const adminForm = document.getElementById("admin-login-form");
  const adminPinInput = document.getElementById("admin-pin-input");
  const adminError = document.getElementById("admin-login-error");
  const btnCloseAdminModal = document.getElementById("btn-close-admin-modal");
  const btnCancelAdminModal = document.getElementById("btn-cancel-admin-modal");
  const btnSubmitAdminLogin = document.getElementById("btn-submit-admin-login");

  const driftToggleBtns = Array.from(document.querySelectorAll('[data-role="btn-drift-toggle"]'));
  const randomizeBtns = Array.from(document.querySelectorAll('[data-role="btn-randomize-sample"]'));

  const trend = createTrendController();
  const simUI = initSimulatorUI({ toast });
  const maintUI = initMaintenanceUI({ toast });
  const portalUI = initPgPortalUI({
    toast,
    onSitesChanged: (sites) => {
      maintUI.syncSites(sites);
      syncEntrySiteOptions(sites);
    },
    onSampleSubmitted: async (submitted) => {
      await applyUnifiedSample(submitted, {
        lock: true,
        showBanner: true,
        loadedLabel: submitted.site_id,
        syncHardware: true,
        redirectToOverview: true,
        toastMsg: "Water data logged — displaying results across all views",
      });
    },
  });

  function showAdminError(msg) {
    if (!adminError) return;
    if (!msg) {
      adminError.hidden = true;
      adminError.textContent = "";
    } else {
      adminError.hidden = false;
      adminError.textContent = msg;
    }
  }

  function openAdminModal() {
    showAdminError("");
    if (adminPinInput) adminPinInput.value = "";
    if (adminModal) adminModal.hidden = false;
    window.setTimeout(() => { if (adminPinInput) adminPinInput.focus(); }, 20);
  }

  function closeAdminModal() {
    if (adminModal) adminModal.hidden = true;
    showAdminError("");
    if (adminPinInput) adminPinInput.value = "";
  }

  function applyAdminState(isAdmin) {
    isAdminMode = Boolean(isAdmin);
    document.body.classList.toggle("is-admin", isAdminMode);
    if (authRoleBadge) {
      authRoleBadge.className = `badge auth-role-badge ${isAdminMode ? "is-admin" : "is-public"}`;
      authRoleBadge.textContent = isAdminMode ? "Admin Mode" : "Public View";
    }
    if (btnAuthLabel) {
      btnAuthLabel.textContent = isAdminMode ? "Lock / Logout" : "Admin Login";
    }
    if (btnAuthToggle) {
      btnAuthToggle.title = isAdminMode
        ? "Return to read-only Public View"
        : "Sign in as Admin to manage PGs and delete logs";
    }
    if (authToggleIcon) {
      authToggleIcon.innerHTML = isAdminMode
        ? '<rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path>'
        : '<rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>';
    }
    portalUI.setAdminMode(isAdminMode);
  }

  setUnauthorizedHandler(() => {
    const wasAdmin = isAdminMode;
    applyAdminState(false);
    if (wasAdmin) {
      toast("Admin session expired — reverted to Public View.", "error");
    } else {
      toast("Admin authorization required for that action.", "error");
    }
  });

  if (btnAuthToggle) {
    btnAuthToggle.addEventListener("click", () => {
      if (isAdminMode) {
        clearAdminToken();
        api.adminLogout().catch(() => {});
        applyAdminState(false);
        toast("Locked back to Public View.", "success");
      } else {
        openAdminModal();
      }
    });
  }
  if (btnCloseAdminModal) btnCloseAdminModal.addEventListener("click", closeAdminModal);
  if (btnCancelAdminModal) btnCancelAdminModal.addEventListener("click", closeAdminModal);
  if (adminModal) {
    adminModal.addEventListener("click", (e) => {
      if (e.target === adminModal) closeAdminModal();
    });
  }
  if (adminForm) {
    adminForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAdminError("");
      const pin = (adminPinInput?.value || "").trim();
      if (!pin) {
        showAdminError("Enter the admin passcode.");
        return;
      }
      if (btnSubmitAdminLogin) btnSubmitAdminLogin.disabled = true;
      try {
        const res = await api.adminLogin(pin);
        if (res && res.token) {
          setAdminToken(res.token);
          closeAdminModal();
          applyAdminState(true);
          toast("Admin Mode unlocked.", "success");
        } else {
          showAdminError("Invalid admin passcode.");
        }
      } catch (err) {
        showAdminError(err.message || "Invalid admin passcode.");
      } finally {
        if (btnSubmitAdminLogin) btnSubmitAdminLogin.disabled = false;
      }
    });
  }

  function syncDriftControls(autoFluctuate, isLive) {
    currentAutoFluctuate = Boolean(autoFluctuate);
    const label = currentAutoFluctuate ? "Live Drift: ON (Fluctuating)" : "Live Drift: OFF (Locked)";

    driftToggleBtns.forEach((btn) => {
      const isTopbar = btn.classList.contains("topbar-ctl-btn");
      btn.disabled = isLive;
      btn.setAttribute("aria-pressed", currentAutoFluctuate ? "true" : "false");
      btn.title = isLive
        ? "Disabled while live Arduino USB hardware is connected"
        : "Toggle continuous sensor micro-fluctuation on/off";
      if (isTopbar) {
        btn.classList.toggle("is-drift-on", currentAutoFluctuate);
      } else {
        btn.classList.toggle("is-on", currentAutoFluctuate);
        btn.classList.toggle("is-locked", !currentAutoFluctuate);
      }
      const lbl = btn.querySelector('[data-role="drift-label"]');
      if (lbl && lbl.textContent !== label) lbl.textContent = label;
    });

    randomizeBtns.forEach((btn) => {
      btn.disabled = isLive;
      btn.title = isLive
        ? "Disabled while live Arduino USB hardware is connected"
        : "Generate one fresh random realistic water sample and hold steady";
    });
  }

  driftToggleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (currentMode === "ARDUINO_LIVE") return;
      clearEnteredLock({ refreshHardware: false });
      const next = !currentAutoFluctuate;
      api.configHardware({ auto_fluctuate: next })
        .then((pkt) => {
          handleTelemetryPacket(pkt);
          toast(
            next
              ? "Live Drift ON — subtle sensor fluctuation active."
              : "Live Drift OFF — values locked rock-steady.",
            "success"
          );
        })
        .catch((err) => toast(err.message, "error"));
    });
  });

  randomizeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (currentMode === "ARDUINO_LIVE") return;
      clearEnteredLock({ refreshHardware: false });
      presetBar?.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("is-active"));
      api.randomizeSample()
        .then((pkt) => {
          handleTelemetryPacket(pkt);
          const r = pkt.readings || {};
          toast(
            `Randomized sample: TDS ${Number(r.tds ?? 0).toFixed(1)} mg/L · pH ${Number(r.ph ?? 0).toFixed(2)}` +
              (pkt.auto_fluctuate ? "" : " (locked)"),
            "success"
          );
        })
        .catch((err) => toast(err.message, "error"));
    });
  });

  // Escape closes any open modal or About drawer cleanly
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    ["firmware-modal", "site-modal", "delete-site-modal", "admin-login-modal", "water-entry-modal", "about-drawer", "about-drawer-backdrop"].forEach((id) => {
      const m = document.getElementById(id);
      if (m && !m.hidden) m.hidden = true;
    });
  });

  function refreshPorts(ports, selectedPort) {
    if (!portSelect) return;
    const current = selectedPort || portSelect.value;
    const sig = (ports || []).map((p) => p.device).join("|");
    if (portSelect.dataset.sig === sig) return;
    portSelect.dataset.sig = sig;
    portSelect.innerHTML = "";
    const autoOpt = document.createElement("option");
    autoOpt.value = "";
    autoOpt.textContent = ports && ports.length > 0 ? "Auto COM Port" : "No Arduino COM";
    portSelect.appendChild(autoOpt);
    (ports || []).forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.device;
      opt.textContent = `${p.device} — ${p.description}`.slice(0, 32);
      if (p.device === current) opt.selected = true;
      portSelect.appendChild(opt);
    });
  }

  function clearEnteredLock({ refreshHardware = true } = {}) {
    state.userEnteredLock = false;
    state.loadedDispenser = null;
    lastAppliedDeepSite = "";
    try {
      window.sessionStorage.removeItem(STATE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    syncEnteredBannerUI();
    waterGuideUI.setLoadedDispenser("");
    window.dispatchEvent(
      new CustomEvent("hydroguard:sample-updated", { detail: { ...state } })
    );
    if (refreshHardware) {
      lastAnalysisKey = "";
      api.configHardware({ preset: "cauvery_municipal", actuator_command: "X", auto_fluctuate: false })
        .then((pkt) => {
          handleTelemetryPacket(pkt);
          const r = pkt.readings || {};
          simUI.loadSample({
            tds: r.tds,
            ph: r.ph,
            turbidity: r.turbidity,
            hardness: r.hardness,
            chlorine: r.chlorine,
            temp_c: r.temp_c,
          });
          maintUI.syncEnteredSample({
            raw_tds: r.tds,
            tds: r.tds,
            turbidity: r.turbidity,
          });
          presetBar?.querySelectorAll(".preset-btn").forEach((b, idx) => {
            b.classList.toggle("is-active", idx === 0);
          });
          toast("Reset to Cauvery preset — live sync resumed.", "success");
        })
        .catch((err) => toast(err.message, "error"));
    }
  }

  async function applyUnifiedSample(
    rawInput,
    {
      lock = true,
      showBanner = true,
      loadedLabel = null,
      syncHardware = true,
      redirectToOverview = false,
      toastMsg = "",
    } = {}
  ) {
    const rawTdsVal = rawInput.raw_tds != null ? Number(rawInput.raw_tds) : Number(rawInput.tds ?? 145);
    const testedTdsVal = rawInput.post_tds != null ? Number(rawInput.post_tds) : Number(rawInput.tds ?? rawTdsVal);
    const rawPhVal = rawInput.raw_ph != null ? Number(rawInput.raw_ph) : Number(rawInput.ph ?? 7.3);
    const activePhVal = rawInput.post_ph != null ? Number(rawInput.post_ph) : Number(rawInput.ph ?? rawPhVal);
    const turbVal = Number(rawInput.turbidity ?? 0.8);
    const hardVal = rawInput.hardness != null ? Number(rawInput.hardness) : 120.0;
    const chlVal = rawInput.chlorine != null ? Number(rawInput.chlorine) : 0.3;
    const tempVal = Number(rawInput.temp_c ?? 25.0);
    const sourceTag = rawInput.data_source === "MEASURED_FIELD" ? "MEASURED_FIELD" : "SIMULATED_ESTIMATED";

    const unified = {
      tds: Number.isFinite(testedTdsVal) ? testedTdsVal : rawTdsVal,
      raw_tds: Number.isFinite(rawTdsVal) ? rawTdsVal : testedTdsVal,
      ph: Number.isFinite(activePhVal) ? activePhVal : rawPhVal,
      raw_ph: Number.isFinite(rawPhVal) ? rawPhVal : activePhVal,
      turbidity: Number.isFinite(turbVal) ? turbVal : 0.8,
      hardness: Number.isFinite(hardVal) ? hardVal : 120.0,
      chlorine: Number.isFinite(chlVal) ? chlVal : 0.3,
      temp_c: Number.isFinite(tempVal) ? tempVal : 25.0,
      site_id: rawInput.site_id || "Custom Sample",
      source_type: rawInput.source_type || "User Reading",
      data_source: sourceTag,
    };

    state.activeSample = unified;
    state.userEnteredLock = Boolean(lock);
    state.loadedDispenser = loadedLabel || (lock ? unified.site_id : null);
    persistAndBroadcastState();

    // Update Page 1 pill & Page 2 entered-data banner (safe textContent only)
    waterGuideUI.setLoadedDispenser(state.loadedDispenser || "", unified.source_type);
    if (showBanner) syncEnteredBannerUI();
    else if (enteredBanner) enteredBanner.hidden = true;

    presetBar?.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("is-active"));
    updateSourceBadge(globalSourceBadge, unified.data_source);

    // Page 1: Water & Nutrients Guide Live Translator
    waterGuideUI.updateFromTelemetry({
      data_source: unified.data_source,
      readings: {
        tds: unified.tds,
        ph: unified.ph,
        turbidity: unified.turbidity,
        hardness: unified.hardness,
        chlorine: unified.chlorine,
        temp_c: unified.temp_c,
      },
    });

    // Page 2: Water Testing & Authority Guide (diagnostic banner + complaint template)
    testingGuideUI.updateFromSample(unified);

    // Page 5: Filtration Simulator (raw source water feed)
    simUI.loadSample({
      tds: unified.raw_tds,
      ph: unified.raw_ph,
      turbidity: unified.turbidity,
      hardness: unified.hardness,
      chlorine: unified.chlorine,
      temp_c: unified.temp_c,
    });

    // Page 6: Maintenance Tracker
    maintUI.syncEnteredSample({
      raw_tds: unified.raw_tds,
      tds: unified.tds,
      turbidity: unified.turbidity,
      site_id: unified.site_id,
      source_type: unified.source_type,
    });

    // Page 3: Overview trend point + authoritative /api/analyze breakdown
    const nowLabel = new Date().toTimeString().slice(0, 8);
    trend.pushPoint(nowLabel, unified.tds, unified.ph);
    lastAnalysisKey = `${unified.data_source}|${unified.tds}|${unified.ph}|${unified.turbidity}|${unified.hardness}|${unified.chlorine}|${unified.temp_c}`;
    const mySeq = ++analyzeSeq;
    api.analyzeWater({
      tds: unified.tds,
      ph: unified.ph,
      turbidity: unified.turbidity,
      hardness: unified.hardness,
      chlorine: unified.chlorine,
      temp_c: unified.temp_c,
      data_source: unified.data_source,
    })
      .then((analysis) => { if (mySeq === analyzeSeq) renderAnalysisIntoOverview(analysis); })
      .catch(() => {});

    // Page 4: Sync backend Hardware Digital Twin (locked, zero drift) for exact ADC/LCD/LED/Relay packet
    if (syncHardware) {
      try {
        const pkt = await api.configHardware({
          auto_fluctuate: false,
          actuator_command: "X",
          manual_values: {
            tds: unified.tds,
            ph: unified.ph,
            turbidity: unified.turbidity,
            hardness: unified.hardness,
            chlorine: unified.chlorine,
            temp_c: unified.temp_c,
          },
        });
        const twinDisplayPkt = {
          ...pkt,
          data_source: unified.data_source,
        };
        state.twinPacket = twinDisplayPkt;
        hwTwin.updateFromTelemetry(twinDisplayPkt);
        syncDriftControls(false, pkt.mode === "ARDUINO_LIVE");
      } catch {
        // Keep UI synced even if backend hardware call fails temporarily
      }
    }

    if (toastMsg) toast(toastMsg, "success");
    if (redirectToOverview) router.navigate("overview");
  }

  function handleTelemetryPacket(packet, opts = {}) {
    if (!packet) return;

    if (opts.releaseEnteredLock && state.userEnteredLock) {
      clearEnteredLock({ refreshHardware: false });
    }

    const isLive = packet.mode === "ARDUINO_LIVE";
    currentMode = packet.mode || "SIMULATION";
    currentCloudHosted = Boolean(packet.cloud_hosted);
    modeBtnSim.classList.toggle("is-active", !isLive);
    modeBtnLive.classList.toggle("is-active", isLive);
    if (modeBtnLive) {
      modeBtnLive.title = currentCloudHosted
        ? "USB Arduino requires running locally; Simulation Twin active on cloud"
        : "Switch to live Arduino USB serial telemetry";
    }
    syncDriftControls(Boolean(packet.auto_fluctuate), isLive);
    refreshPorts(packet.available_ports, packet.port);

    if (connDot && connLabel) {
      const dotCls = `conn-dot ${isLive ? "is-live" : "is-sim"}`;
      if (connDot.className !== dotCls) connDot.className = dotCls;
      setTextIfChanged(connLabel, isLive ? `LIVE · ${packet.port}` : "SIM TWIN · 1 Hz");
    }

    if (packet.status_message && packet.status_message.toLowerCase().includes("falling back") && packet.status_message !== lastNotice) {
      lastNotice = packet.status_message;
      if (noticeBar && noticeText) {
        noticeText.textContent = packet.status_message;
        noticeBar.hidden = false;
      }
    }

    // Never allow background server WebSocket ticks to overwrite a visitor's locked entered/QR sample.
    if (opts.fromWebSocket && state.userEnteredLock) {
      return;
    }

    updateSourceBadge(globalSourceBadge, packet.data_source);
    hwTwin.updateFromTelemetry(packet);
    waterGuideUI.updateFromTelemetry(packet);

    const r = packet.readings || {};
    state.activeSample = {
      tds: Number(r.tds ?? 140),
      raw_tds: Number(r.tds ?? 140),
      ph: Number(r.ph ?? 7.3),
      raw_ph: Number(r.ph ?? 7.3),
      turbidity: Number(r.turbidity ?? 0.8),
      hardness: r.hardness != null ? Number(r.hardness) : null,
      chlorine: r.chlorine != null ? Number(r.chlorine) : null,
      temp_c: Number(r.temp_c ?? 25.0),
      site_id: state.activeSample?.site_id || "Custom Sample",
      source_type: state.activeSample?.source_type || "Live Telemetry",
      data_source: packet.data_source,
    };
    testingGuideUI.updateFromSample(state.activeSample);

    const nowLabel = new Date().toTimeString().slice(0, 8);
    if (r.tds != null && r.ph != null) {
      trend.pushPoint(nowLabel, Number(r.tds), Number(r.ph));
    }

    // Skip redundant /api/analyze requests while values are locked unchanged
    const payload = {
      tds: Number(r.tds ?? 140),
      ph: Number(r.ph ?? 7.3),
      turbidity: Number(r.turbidity ?? 0.8),
      hardness: Number(r.hardness ?? 120.0),
      chlorine: Number(r.chlorine ?? 0.3),
      temp_c: Number(r.temp_c ?? 25.0),
      data_source: packet.data_source,
    };
    const key = `${payload.data_source}|${payload.tds}|${payload.ph}|${payload.turbidity}|${payload.hardness}|${payload.chlorine}|${payload.temp_c}`;
    if (key === lastAnalysisKey) return;
    lastAnalysisKey = key;

    const mySeq = ++analyzeSeq;
    api.analyzeWater(payload)
      .then((analysis) => { if (mySeq === analyzeSeq) renderAnalysisIntoOverview(analysis); })
      .catch(() => { lastAnalysisKey = ""; });
  }

  async function tryApplyGuideDeepLink() {
    const rawSite = readGuideSiteFromHash();
    if (!rawSite || rawSite === lastAppliedDeepSite) return;
    try {
      const [sitesRes, logsRes] = await Promise.all([api.getSites(), api.getLogs()]);
      const sites = sitesRes.sites || [];
      syncEntrySiteOptions(sites);
      const matched = matchSiteId(rawSite, sites);
      if (!matched) return;
      lastAppliedDeepSite = rawSite;

      // Prefer newest MEASURED_FIELD log for this site (strictly unblended!)
      const siteMeasured = (logsRes.logs || []).find(
        (l) => l.site_id === matched.site_id && l.data_source === "MEASURED_FIELD"
      );
      if (siteMeasured) {
        await applyUnifiedSample(
          {
            site_id: matched.site_id,
            source_type: siteMeasured.source_type,
            raw_tds: siteMeasured.raw_tds,
            post_tds: siteMeasured.post_tds,
            raw_ph: siteMeasured.raw_ph,
            post_ph: siteMeasured.post_ph,
            turbidity: siteMeasured.turbidity,
            hardness: siteMeasured.hardness,
            chlorine: siteMeasured.chlorine,
            temp_c: 25.0,
            data_source: "MEASURED_FIELD",
          },
          {
            lock: true,
            showBanner: true,
            loadedLabel: matched.site_id,
            syncHardware: true,
            redirectToOverview: false,
          }
        );
      } else {
        const postTds = matched.latest_post_tds != null ? matched.latest_post_tds : matched.latest_raw_tds;
        await applyUnifiedSample(
          {
            site_id: matched.site_id,
            source_type: matched.water_source || "Mixed",
            raw_tds: matched.latest_raw_tds,
            post_tds: postTds,
            raw_ph: matched.latest_ph,
            post_ph: matched.latest_ph,
            turbidity: matched.latest_turbidity,
            hardness: postTds <= 200 ? 85 : Math.min(600, Math.round(postTds * 0.45)),
            chlorine: matched.water_source === "Cauvery" ? 0.35 : 0.1,
            temp_c: 25.0,
            data_source: matched.data_source || "SIMULATED_ESTIMATED",
          },
          {
            lock: true,
            showBanner: true,
            loadedLabel: matched.site_id,
            syncHardware: true,
            redirectToOverview: false,
          }
        );
      }
    } catch {
      // Keep page 1 functional even if deep-link fetch fails
    }
  }

  const hwTwin = initHardwareTwin({
    toast,
    onTelemetryOverride: handleTelemetryPacket,
  });

  // Render 1-click Overview Bengaluru PG scenario presets
  if (presetBar) {
    OVERVIEW_SCENARIOS.forEach((sc, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `preset-btn ${idx === 0 ? "is-active" : ""}`;
      btn.dataset.scenario = sc.key;

      const nm = document.createElement("span");
      nm.className = "preset-name";
      nm.textContent = sc.name;

      const sp = document.createElement("span");
      sp.className = "preset-spec";
      sp.textContent = sc.spec;

      btn.appendChild(nm);
      btn.appendChild(sp);

      btn.addEventListener("click", () => {
        clearEnteredLock({ refreshHardware: false });
        presetBar.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        api.configHardware({ actuator_command: "X", manual_values: sc.values })
          .then((pkt) => {
            handleTelemetryPacket(pkt);
            simUI.loadSample(sc.values);
            maintUI.syncEnteredSample({
              raw_tds: sc.values.tds,
              tds: sc.values.tds,
              turbidity: sc.values.turbidity,
            });
            toast(`Scenario applied: ${sc.name}`, "success");
          })
          .catch((err) => toast(err.message, "error"));
      });
      presetBar.appendChild(btn);
    });
  }

  // Global Mode Toggle (SIMULATION TWIN vs ARDUINO USB LIVE)
  function switchMode(targetMode) {
    lastNotice = "";
    if (targetMode === "ARDUINO_LIVE" && currentCloudHosted) {
      toast("USB Arduino requires running locally; Simulation Twin active on cloud.", "info");
      return;
    }
    api.configHardware({ mode: targetMode, port: portSelect ? portSelect.value || null : null })
      .then((pkt) => {
        handleTelemetryPacket(pkt);
        if (targetMode === "ARDUINO_LIVE" && pkt.mode !== "ARDUINO_LIVE") {
          toast("No Arduino detected — gracefully kept in SIMULATION mode.", "error");
        } else {
          toast(`Switched to ${pkt.mode} mode.`, "success");
        }
      })
      .catch((err) => toast(err.message, "error"));
  }
  if (modeBtnSim) modeBtnSim.addEventListener("click", () => switchMode("SIMULATION"));
  if (modeBtnLive) modeBtnLive.addEventListener("click", () => switchMode("ARDUINO_LIVE"));

  // Router setup (single cleared resize timer prevents stale callbacks on rapid clicks)
  const router = createRouter({
    onRouteChange: (routeKey) => {
      if (routeResizeTimer !== null) {
        window.clearTimeout(routeResizeTimer);
        routeResizeTimer = null;
      }
      if (routeKey === "overview") {
        routeResizeTimer = window.setTimeout(() => {
          routeResizeTimer = null;
          if (router.getActiveRoute() === "overview") trend.resize();
        }, 120);
      } else if (routeKey === "filtration-sim") {
        simUI.refresh();
        routeResizeTimer = window.setTimeout(() => {
          routeResizeTimer = null;
          if (router.getActiveRoute() === "filtration-sim") simUI.resizeChart();
        }, 140);
      } else if (routeKey === "maintenance") {
        maintUI.refresh();
      } else if (routeKey === "pg-portal") {
        portalUI.refresh();
      } else if (routeKey === "testing-guide") {
        testingGuideUI.refresh();
      } else if (routeKey === "survey-insights") {
        surveyUI.load().then(() => {
          if (router.getActiveRoute() === "survey-insights") surveyUI.resizeCharts();
        });
        routeResizeTimer = window.setTimeout(() => {
          routeResizeTimer = null;
          if (router.getActiveRoute() === "survey-insights") surveyUI.resizeCharts();
        }, 160);
      } else if (routeKey === "water-guide") {
        // Pure client-side view driven by existing singleton WebSocket packet
      }
    },
  });

  if (btnResetEntered) {
    btnResetEntered.addEventListener("click", () => clearEnteredLock({ refreshHardware: true }));
  }

  // Quick Water Data Entry modal bindings (pick-or-type comboboxes + clear buttons)
  const btnClearEntrySite = document.getElementById("btn-clear-entry-site");
  const btnClearEntrySource = document.getElementById("btn-clear-entry-source");
  if (btnClearEntrySite && entrySite) {
    btnClearEntrySite.addEventListener("click", () => {
      entrySite.value = "";
      updateEntrySiteHint();
      entrySite.focus();
    });
  }
  if (btnClearEntrySource && entrySourceType) {
    btnClearEntrySource.addEventListener("click", () => {
      entrySourceType.value = "";
      entrySourceType.focus();
    });
  }
  if (entrySite) {
    entrySite.addEventListener("input", updateEntrySiteHint);
    entrySite.addEventListener("change", updateEntrySiteHint);
  }
  if (btnCloseEntryModal) btnCloseEntryModal.addEventListener("click", closeEntryModal);
  if (btnCancelEntryModal) btnCancelEntryModal.addEventListener("click", closeEntryModal);
  if (entryModal) {
    entryModal.addEventListener("click", (e) => {
      if (e.target === entryModal) closeEntryModal();
    });
  }
  if (entryForm) {
    entryForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      showEntryError("");

      const siteId = (entrySite?.value || "").trim();
      const sourceType = (entrySourceType?.value || "").trim();
      if (!siteId) {
        showEntryError("Please select an existing site or type a custom location.");
        if (entrySite) entrySite.focus();
        return;
      }
      if (siteId.length > 80) {
        showEntryError("Site / Location must be 80 characters or fewer.");
        return;
      }
      if (siteId.includes("@") || /\d{10,}/.test(siteId.replace(/[\s\-()+]/g, ""))) {
        showEntryError("Use a location label only (no email addresses or phone numbers).");
        return;
      }
      if (!sourceType) {
        showEntryError("Please select a water source or type your own.");
        if (entrySourceType) entrySourceType.focus();
        return;
      }
      if (sourceType.length > 60) {
        showEntryError("Water Source Type must be 60 characters or fewer.");
        return;
      }

      const parseNum = (el) => {
        const raw = (el?.value ?? "").trim();
        return raw === "" ? NaN : Number(raw);
      };
      const rawTds = parseNum(entryRawTds);
      const postTdsRaw = (entryPostTds?.value ?? "").trim();
      const postTds = postTdsRaw === "" ? null : Number(postTdsRaw);
      const ph = parseNum(entryPh);
      const turb = parseNum(entryTurb);
      const hard = parseNum(entryHard);
      const chl = parseNum(entryChl);
      const tempC = parseNum(entryTemp);

      if (!Number.isFinite(rawTds) || rawTds < 0 || rawTds > 10000) {
        showEntryError("Raw TDS must be between 0 and 10000 mg/L.");
        return;
      }
      if (postTds !== null && (!Number.isFinite(postTds) || postTds < 0 || postTds > 10000)) {
        showEntryError("Purified / Tested TDS must be between 0 and 10000 mg/L.");
        return;
      }
      if (!Number.isFinite(ph) || ph < 0 || ph > 14) {
        showEntryError("pH must be between 0 and 14.");
        return;
      }
      if (!Number.isFinite(turb) || turb < 0 || turb > 200) {
        showEntryError("Turbidity must be between 0 and 200 NTU.");
        return;
      }
      if (!Number.isFinite(hard) || hard < 0 || hard > 5000) {
        showEntryError("Total Hardness must be between 0 and 5000 mg/L.");
        return;
      }
      if (!Number.isFinite(chl) || chl < 0 || chl > 20) {
        showEntryError("Free Residual Chlorine must be between 0 and 20 mg/L.");
        return;
      }
      if (!Number.isFinite(tempC) || tempC < 0 || tempC > 60) {
        showEntryError("Water temperature must be between 0 and 60 °C.");
        return;
      }

      const dataSource = entryDataSource?.value || "MEASURED_FIELD";
      const notes = (entryNotes?.value || "").trim();

      if (btnSubmitEntry) btnSubmitEntry.disabled = true;
      try {
        await api.createLog({
          site_id: siteId,
          source_type: sourceType,
          raw_tds: rawTds,
          post_tds: postTds,
          raw_ph: ph,
          post_ph: ph,
          turbidity: turb,
          hardness: hard,
          chlorine: chl,
          notes,
          data_source: dataSource,
        });
        await portalUI.refresh(siteId);

        if (entryNotes) entryNotes.value = "";
        closeEntryModal();
        await applyUnifiedSample(
          {
            site_id: siteId,
            source_type: sourceType,
            raw_tds: rawTds,
            post_tds: postTds,
            raw_ph: ph,
            post_ph: ph,
            turbidity: turb,
            hardness: hard,
            chlorine: chl,
            temp_c: tempC,
            data_source: dataSource,
          },
          {
            lock: true,
            showBanner: true,
            loadedLabel: siteId,
            syncHardware: true,
            redirectToOverview: true,
            toastMsg: "Water data logged — displaying results across all views",
          }
        );
      } catch (err) {
        showEntryError(err.message || "Failed to save water reading.");
      } finally {
        if (btnSubmitEntry) btnSubmitEntry.disabled = false;
      }
    });
  }

  window.addEventListener("hashchange", () => {
    if (readGuideSiteFromHash()) {
      tryApplyGuideDeepLink();
    }
  });

  // ---- Dual-Mode Modal: Report Issue (No Meter) vs Enter Meter Reading ----
  const entryTabIssue = document.getElementById("entry-tab-issue");
  const entryTabMeter = document.getElementById("entry-tab-meter");
  const symptomPanel = document.getElementById("symptom-report-panel");
  const meterPanel = document.getElementById("meter-entry-panel");
  const symptomForm = document.getElementById("symptom-report-form");
  const symptomError = document.getElementById("symptom-form-error");
  const symptomSite = document.getElementById("symptom-site");
  const symptomSource = document.getElementById("symptom-source-type");
  const symptomNotes = document.getElementById("symptom-notes");
  const symptomPillsGrid = document.getElementById("symptom-pills-grid");
  const btnClearSymptomSite = document.getElementById("btn-clear-symptom-site");
  const btnClearSymptomSource = document.getElementById("btn-clear-symptom-source");
  const btnCancelSymptom = document.getElementById("btn-cancel-symptom-modal");
  const btnSubmitSymptom = document.getElementById("btn-submit-symptom");
  const symptomGuidanceCard = document.getElementById("symptom-guidance-card");
  const symptomGuidanceSummary = document.getElementById("symptom-guidance-summary");
  const symptomGuidanceList = document.getElementById("symptom-guidance-list");
  const btnSymptomReportAnother = document.getElementById("btn-symptom-report-another");
  const btnSymptomWa = document.getElementById("btn-symptom-wa");
  const btnSymptomToTesting = document.getElementById("btn-symptom-to-testing");

  const selectedSymptoms = new Set();

  function setEntryModalTab(tab) {
    const isIssue = tab === "issue";
    if (entryTabIssue) {
      entryTabIssue.classList.toggle("is-active", isIssue);
      entryTabIssue.setAttribute("aria-selected", isIssue ? "true" : "false");
    }
    if (entryTabMeter) {
      entryTabMeter.classList.toggle("is-active", !isIssue);
      entryTabMeter.setAttribute("aria-selected", !isIssue ? "true" : "false");
    }
    if (symptomPanel) symptomPanel.hidden = !isIssue;
    if (meterPanel) meterPanel.hidden = isIssue;
    if (isIssue && symptomForm && symptomGuidanceCard) {
      symptomForm.hidden = false;
      symptomGuidanceCard.hidden = true;
      if (symptomError) symptomError.hidden = true;
    }
  }

  function renderSymptomPills() {
    if (!symptomPillsGrid) return;
    symptomPillsGrid.textContent = "";
    SYMPTOM_OPTIONS.forEach((sym) => {
      const active = selectedSymptoms.has(sym);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `symptom-pill ${active ? "is-selected" : ""}`;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.textContent = sym;
      btn.addEventListener("click", () => {
        if (selectedSymptoms.has(sym)) selectedSymptoms.delete(sym);
        else selectedSymptoms.add(sym);
        btn.classList.toggle("is-selected", selectedSymptoms.has(sym));
        btn.setAttribute("aria-pressed", selectedSymptoms.has(sym) ? "true" : "false");
        if (symptomError) symptomError.hidden = true;
      });
      symptomPillsGrid.appendChild(btn);
    });
  }
  renderSymptomPills();

  if (entryTabIssue) entryTabIssue.addEventListener("click", () => setEntryModalTab("issue"));
  if (entryTabMeter) entryTabMeter.addEventListener("click", () => setEntryModalTab("meter"));
  if (btnCancelSymptom) btnCancelSymptom.addEventListener("click", closeEntryModal);
  if (btnClearSymptomSite && symptomSite) {
    btnClearSymptomSite.addEventListener("click", () => { symptomSite.value = ""; symptomSite.focus(); });
  }
  if (btnClearSymptomSource && symptomSource) {
    btnClearSymptomSource.addEventListener("click", () => { symptomSource.value = ""; symptomSource.focus(); });
  }
  if (btnSymptomReportAnother) {
    btnSymptomReportAnother.addEventListener("click", () => {
      selectedSymptoms.clear();
      renderSymptomPills();
      if (symptomNotes) symptomNotes.value = "";
      if (symptomGuidanceCard) symptomGuidanceCard.hidden = true;
      if (symptomForm) symptomForm.hidden = false;
    });
  }
  if (btnSymptomToTesting) {
    btnSymptomToTesting.addEventListener("click", () => {
      closeEntryModal();
      router.navigate("testing-guide");
    });
  }

  if (symptomForm) {
    symptomForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (symptomError) { symptomError.hidden = true; symptomError.textContent = ""; }
      const showSymErr = (msg) => {
        if (symptomError) { symptomError.hidden = false; symptomError.textContent = msg; }
      };

      const siteId = (symptomSite?.value || "").trim();
      const sourceType = (symptomSource?.value || "").trim();
      const symptoms = Array.from(selectedSymptoms);
      const notes = (symptomNotes?.value || "").trim();

      if (!siteId) { showSymErr("Please select an existing site or type a location."); return; }
      if (siteId.includes("@") || /\d{10,}/.test(siteId.replace(/[\s\-()+]/g, ""))) {
        showSymErr("Use a location label only (no email addresses or phone numbers).");
        return;
      }
      if (!sourceType) { showSymErr("Please select a water source or type your own."); return; }
      if (symptoms.length === 0) { showSymErr("Select at least one symptom or water issue."); return; }

      if (btnSubmitSymptom) btnSubmitSymptom.disabled = true;
      try {
        const saved = await api.createReport({
          site_id: siteId,
          source_type: sourceType,
          symptoms,
          notes,
        });
        portalUI.refreshReports();

        // Show Instant Actionable Guidance Card inside modal (never overwrites numeric telemetry)
        if (symptomGuidanceSummary) {
          symptomGuidanceSummary.textContent =
            `${saved.site_id} (${saved.source_type}) — ${saved.symptoms.join(", ")}. Recorded as CROWD_OBSERVATION, separate from verified meter data.`;
        }
        if (symptomGuidanceList) {
          symptomGuidanceList.textContent = "";
          saved.symptoms.forEach((sym) => {
            const li = document.createElement("li");
            const strong = document.createElement("strong");
            strong.textContent = `${sym}: `;
            const span = document.createElement("span");
            span.textContent = SYMPTOM_GUIDANCE[sym] || "Check tank cleanliness, filter service dates, and consider official BIS lab testing.";
            li.appendChild(strong);
            li.appendChild(span);
            symptomGuidanceList.appendChild(li);
          });
        }
        if (btnSymptomWa) {
          const waMsg = [
            `HydroGuard B16 Resident Water Issue Report`,
            `Location: ${saved.site_id} (${saved.source_type})`,
            `Reported Issues: ${saved.symptoms.join(", ")}`,
            notes ? `Notes: ${notes}` : "",
            `Kindly inspect the filter/tank status and share an update.`,
            `Testing & Escalation Guide: ${window.location.origin}/#/testing-guide`,
          ].filter(Boolean).join("\n");
          btnSymptomWa.setAttribute("href", buildWhatsAppUrl(waMsg));
        }

        symptomForm.hidden = true;
        if (symptomGuidanceCard) symptomGuidanceCard.hidden = false;
        toast("Issue report submitted (CROWD OBSERVATION).", "success");
      } catch (err) {
        showSymErr(err.message || "Failed to submit symptom report.");
      } finally {
        if (btnSubmitSymptom) btnSubmitSymptom.disabled = false;
      }
    });
  }

  // ---- About Project (1BCP308 Batch B16) Slide-Over Drawer ----
  const aboutDrawer = document.getElementById("about-drawer");
  const aboutBackdrop = document.getElementById("about-drawer-backdrop");
  const btnAboutSidebar = document.getElementById("btn-about-project");
  const btnAboutTop = document.getElementById("btn-about-project-top");
  const btnCloseAbout = document.getElementById("btn-close-about-drawer");

  function openAboutDrawer() {
    if (aboutBackdrop) aboutBackdrop.hidden = false;
    if (aboutDrawer) aboutDrawer.hidden = false;
  }
  function closeAboutDrawer() {
    if (aboutBackdrop) aboutBackdrop.hidden = true;
    if (aboutDrawer) aboutDrawer.hidden = true;
  }
  if (btnAboutSidebar) btnAboutSidebar.addEventListener("click", openAboutDrawer);
  if (btnAboutTop) btnAboutTop.addEventListener("click", openAboutDrawer);
  if (btnCloseAbout) btnCloseAbout.addEventListener("click", closeAboutDrawer);
  if (aboutBackdrop) aboutBackdrop.addEventListener("click", closeAboutDrawer);

  // Bind shared EN / Kannada language toggle buttons across Pages 1 & 2
  bindLangToggleButtons();

  const waterGuideUI = initWaterGuideUI({
    onTestInSimulator: (sample) => {
      simUI.loadSample(sample);
      router.navigate("filtration-sim");
      toast(
        `Loaded active sample into Filtration Simulator (TDS ${Number(sample.tds).toFixed(1)} mg/L · pH ${Number(sample.ph).toFixed(2)}).`,
        "success"
      );
    },
    onOpenEntryModal: (sample) => openEntryModal(sample, "meter"),
    onOpenReportModal: (sample) => openEntryModal(sample, "issue"),
  });

  const testingGuideUI = initTestingGuideUI({
    toast,
    onOpenEntryModal: (sample) => openEntryModal(sample),
    onSimulateFix: (sample) => {
      simUI.loadSample(sample);
      router.navigate("filtration-sim");
      toast(
        `Loaded active sample into Filtration Simulator (TDS ${Number(sample.tds ?? 0).toFixed(1)} mg/L · pH ${Number(sample.ph ?? 0).toFixed(2)}).`,
        "success"
      );
    },
  });

  const surveyUI = initSurveyUI({ toast });

  // Start in Public View by default; validate any existing sessionStorage token cleanly
  applyAdminState(false);
  if (getAdminToken()) {
    api.getAdminStatus()
      .then((st) => {
        if (st && st.is_admin) {
          applyAdminState(true);
        } else {
          clearAdminToken();
          applyAdminState(false);
        }
      })
      .catch(() => {
        clearAdminToken();
        applyAdminState(false);
      });
  }

  // Start initial fetches + singleton WebSocket stream
  syncDriftControls(false, false);
  router.start();

  const deepSiteParam = readGuideSiteFromHash();
  const persisted = !deepSiteParam ? loadPersistedState() : null;
  if (deepSiteParam) {
    tryApplyGuideDeepLink();
    maintUI.refresh();
    portalUI.refresh();
  } else if (persisted && persisted.userEnteredLock && persisted.activeSample) {
    applyUnifiedSample(persisted.activeSample, {
      lock: true,
      showBanner: true,
      loadedLabel: persisted.loadedDispenser || persisted.activeSample.site_id,
      syncHardware: true,
      redirectToOverview: false,
    });
    portalUI.refresh();
  } else {
    api.getHardwareStatus().then(handleTelemetryPacket).catch(() => {});
    simUI.refresh();
    maintUI.refresh();
    portalUI.refresh();
  }

  connectTelemetryStream({
    onPacket: (pkt) => handleTelemetryPacket(pkt, { fromWebSocket: true }),
    onState: (state) => {
      if (!connDot || !connLabel) return;
      if (state === "connecting") {
        connDot.className = "conn-dot is-warn";
        connLabel.textContent = "Connecting...";
      } else if (state === "disconnected") {
        connDot.className = "conn-dot is-warn";
        connLabel.textContent = "Reconnecting...";
      }
    },
  });
});

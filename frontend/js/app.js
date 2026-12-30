/**
 * HydroGuard B16 — Application Bootstrap & Overview Telemetry Console
 * Coordinates hash routing, global Simulation/Arduino mode switch, WebSocket 1 Hz stream,
 * Overview arc gauges + Chart.js live trend + BIS table, and all sub-view modules.
 */

import {
  api,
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

  let analyzeSeq = 0;
  let lastAnalysisKey = "";
  let lastNotice = "";
  let currentAutoFluctuate = false;
  let currentMode = "SIMULATION";
  let currentCloudHosted = false;
  let isAdminMode = false;
  let routeResizeTimer = null;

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
    onSitesChanged: (sites) => maintUI.syncSites(sites),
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

  // Escape closes any open modal cleanly
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    ["firmware-modal", "site-modal", "delete-site-modal", "admin-login-modal"].forEach((id) => {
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

  function handleTelemetryPacket(packet) {
    if (!packet) return;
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
    updateSourceBadge(globalSourceBadge, packet.data_source);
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

    hwTwin.updateFromTelemetry(packet);
    waterGuideUI.updateFromTelemetry(packet);

    const r = packet.readings || {};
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
        presetBar.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        api.configHardware({ actuator_command: "X", manual_values: sc.values })
          .then((pkt) => {
            handleTelemetryPacket(pkt);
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
      } else if (routeKey === "water-guide") {
        // Pure client-side view driven by existing singleton WebSocket packet
      }
    },
  });

  const waterGuideUI = initWaterGuideUI({
    onTestInSimulator: (sample) => {
      simUI.loadSample(sample);
      router.navigate("filtration-sim");
      toast(
        `Loaded active sample into Filtration Simulator (TDS ${Number(sample.tds).toFixed(1)} mg/L · pH ${Number(sample.ph).toFixed(2)}).`,
        "success"
      );
    },
  });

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
  api.getHardwareStatus().then(handleTelemetryPacket).catch(() => {});
  simUI.refresh();
  maintUI.refresh();
  portalUI.refresh();

  connectTelemetryStream({
    onPacket: handleTelemetryPacket,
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

/**
 * HydroGuard B16 — Multi-Stage Filtration Simulator UI
 * Connects directly to POST /api/simulate (zero hardcoded frontend math).
 */

import { api } from "./api.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const STAGE_DEFS = [
  { key: "sediment", short: "1. Sediment 5µm", spec: "Turb -70%" },
  { key: "activated_carbon", short: "2. Activated Carbon", spec: "Cl -90% · TDS -3%" },
  { key: "ro_membrane", short: "3. RO Membrane", spec: "TDS -90% · 72% rej" },
  { key: "uv_sterilizer", short: "4. UV-C Sterilizer", spec: "11W · <=5 NTU" },
  { key: "remineralizer", short: "5. Remineralizer", spec: "+35..55 mg/L Ca/Mg" },
];

const SIM_PRESETS = {
  cauvery: { tds: 145, ph: 7.3, turbidity: 0.9, hardness: 85, chlorine: 0.35 },
  borewell: { tds: 980, ph: 7.6, turbidity: 3.2, hardness: 460, chlorine: 0.05 },
  tanker: { tds: 690, ph: 7.8, turbidity: 4.8, hardness: 310, chlorine: 0.05 },
  overro: { tds: 24, ph: 6.1, turbidity: 0.2, hardness: 14, chlorine: 0.0 },
  turbid: { tds: 540, ph: 6.4, turbidity: 7.5, hardness: 240, chlorine: 0.0 },
};

function svgEl(tag, attrs = {}, text = "") {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
  if (text !== "") el.textContent = text;
  return el;
}

function parseBoundedNumber(raw, fallback, min, max) {
  if (raw === "" || raw === null || raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function verdictBadgeClass(verdict) {
  if (verdict === "SAFE_BALANCED") return "badge-safe";
  if (verdict === "UNSAFE") return "badge-unsafe";
  return "badge-caution";
}

export function initSimulatorUI({ toast }) {
  const inTds = document.getElementById("sim-in-tds");
  const inPh = document.getElementById("sim-in-ph");
  const inTurb = document.getElementById("sim-in-turb");
  const inHard = document.getElementById("sim-in-hard");
  const inChl = document.getElementById("sim-in-chl");
  const inBypass = document.getElementById("sim-in-bypass");
  const bypassVal = document.getElementById("sim-bypass-val");
  const presetSelect = document.getElementById("sim-preset-select");
  const btnSmart = document.getElementById("btn-apply-smart-train");

  const svgContainer = document.getElementById("sim-svg-container");
  const toggleStrip = document.getElementById("sim-toggle-strip");
  const microbialBadge = document.getElementById("sim-microbial-badge");
  const verdictBadge = document.getElementById("sim-verdict-badge");
  const smartTitle = document.getElementById("sim-smart-title");
  const smartBody = document.getElementById("sim-smart-body");
  const warnBox = document.getElementById("sim-warning-box");
  const warnText = document.getElementById("sim-warning-text");
  const chartFallback = document.getElementById("sim-chart-fallback");

  const outTds = document.getElementById("sim-out-tds");
  const outTdsDelta = document.getElementById("sim-out-tds-delta");
  const outPh = document.getElementById("sim-out-ph");
  const outPhDelta = document.getElementById("sim-out-ph-delta");
  const outRecovery = document.getElementById("sim-out-recovery");
  const outRejectRatio = document.getElementById("sim-out-reject-ratio");
  const outWqi = document.getElementById("sim-out-wqi");
  const outWqiDelta = document.getElementById("sim-out-wqi-delta");
  const mineralBadge = document.getElementById("sim-mineral-badge");
  const mineralSummary = document.getElementById("sim-mineral-summary");
  const rationaleList = document.getElementById("sim-rationale-list");

  const state = {
    stages: {
      sediment: true,
      activated_carbon: true,
      ro_membrane: true,
      uv_sterilizer: true,
      remineralizer: false,
    },
    temp_c: 25.5,
    lastResult: null,
    chart: null,
  };

  let runSeq = 0;
  let debounceTimer = null;

  function renderPipeDiagram(res) {
    if (!svgContainer) return;
    const svg = svgEl("svg", {
      viewBox: "0 0 880 238",
      class: "sim-svg",
      role: "img",
      "aria-label": "Interactive 5-stage filtration train schematic",
    });

    const traceByKey = {};
    (res.stages_trace || []).forEach((s) => { traceByKey[s.stage_key] = s; });
    const raw = traceByKey.raw_input || { tds: 0, turbidity: 0 };

    // Inlet raw block
    svg.appendChild(svgEl("rect", { x: 10, y: 46, width: 78, height: 84, rx: 6, fill: "#E6EEF4", stroke: "#647788", "stroke-width": 1.6 }));
    svg.appendChild(svgEl("text", { x: 49, y: 69, "text-anchor": "middle", fill: "#0F2940", "font-size": 9.5, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, "RAW FEED"));
    svg.appendChild(svgEl("text", { x: 49, y: 92, "text-anchor": "middle", fill: "#0F2940", "font-size": 11, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, `${raw.tds} ppm`));
    svg.appendChild(svgEl("text", { x: 49, y: 110, "text-anchor": "middle", fill: "#435668", "font-size": 9, "font-family": "JetBrains Mono, monospace" }, `${raw.turbidity} NTU`));

    let lastReading = raw;
    let prevX = 88;

    STAGE_DEFS.forEach((def, idx) => {
      const boxX = 116 + idx * 134;
      const boxW = 108;
      const active = Boolean(state.stages[def.key]);
      const stageData = active ? (traceByKey[def.key] || lastReading) : lastReading;
      if (active) lastReading = stageData;

      // Connecting pipe from previous module
      svg.appendChild(svgEl("line", { x1: prevX, y1: 88, x2: boxX, y2: 88, stroke: "#CBD5E1", "stroke-width": 8 }));
      svg.appendChild(svgEl("line", {
        x1: prevX, y1: 88, x2: boxX, y2: 88,
        stroke: active ? "#0D7A8A" : "#647788",
        "stroke-width": 3,
        class: "anim-flow",
      }));

      // Bypass overhead arc when stage is OFF
      if (!active) {
        svg.appendChild(svgEl("path", {
          d: `M ${boxX - 10} 88 L ${boxX - 10} 26 L ${boxX + boxW + 10} 26 L ${boxX + boxW + 10} 88`,
          fill: "none",
          stroke: "#0D7A8A",
          "stroke-width": 2.4,
          "stroke-dasharray": "5 4",
        }));
        svg.appendChild(svgEl("text", { x: boxX + boxW / 2, y: 19, "text-anchor": "middle", fill: "#0D7A8A", "font-size": 8.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, "BYPASSED"));
      }

      // Clickable cartridge body
      const g = svgEl("g", { style: "cursor: pointer;" });
      g.addEventListener("click", () => toggleStage(def.key));
      g.appendChild(svgEl("rect", {
        x: boxX, y: 40, width: boxW, height: 96, rx: 8,
        fill: active ? "#FFFFFF" : "#F1F5F9",
        stroke: active ? "#0D7A8A" : "#94A3B8",
        "stroke-width": active ? 2 : 1.4,
        "stroke-dasharray": active ? "" : "4 3",
      }));
      g.appendChild(svgEl("rect", {
        x: boxX, y: 40, width: boxW, height: 24, rx: 7,
        fill: active ? "#0F2940" : "#94A3B8",
      }));
      g.appendChild(svgEl("text", { x: boxX + boxW / 2, y: 56, "text-anchor": "middle", fill: "#FFFFFF", "font-size": 8.8, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, def.short));
      g.appendChild(svgEl("text", { x: boxX + boxW / 2, y: 84, "text-anchor": "middle", fill: active ? "#0F2940" : "#64748B", "font-size": 10.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, active ? "ACTIVE" : "OFF"));
      g.appendChild(svgEl("text", { x: boxX + boxW / 2, y: 102, "text-anchor": "middle", fill: "#435668", "font-size": 7.6, "font-family": "JetBrains Mono, monospace" }, def.spec));
      g.appendChild(svgEl("text", { x: boxX + boxW / 2, y: 122, "text-anchor": "middle", fill: active ? "#0D7A8A" : "#94A3B8", "font-size": 7.6, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, "Click to toggle"));
      svg.appendChild(g);

      // Intermediate TDS & NTU badge directly underneath cartridge
      svg.appendChild(svgEl("rect", {
        x: boxX + 4, y: 144, width: boxW - 8, height: 34, rx: 5,
        fill: active ? "#EFF6FF" : "#F8FAFC",
        stroke: active ? "#93C5FD" : "#D8E2E8",
        "stroke-width": 1,
        "stroke-dasharray": "3 2",
      }));
      svg.appendChild(svgEl("text", { x: boxX + boxW / 2, y: 158, "text-anchor": "middle", fill: "#0F2940", "font-size": 8.8, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, `${stageData.tds} mg/L`));
      svg.appendChild(svgEl("text", { x: boxX + boxW / 2, y: 171, "text-anchor": "middle", fill: "#435668", "font-size": 8, "font-family": "JetBrains Mono, monospace" }, `${stageData.turbidity} NTU · pH ${stageData.ph}`));

      // RO Reject Water Drain Branch (Stage index 2)
      if (def.key === "ro_membrane" && active) {
        const cx = boxX + boxW / 2;
        const rejectRatio = res.ro_reject_metrics?.effective_reject_liters_per_liter_output ?? 2.57;
        const wasteDay = Math.round(rejectRatio * 140); // Baseline 40 residents x 3.5 L/day = 140 L
        svg.appendChild(svgEl("line", { x1: cx, y1: 178, x2: cx, y2: 202, stroke: "#B45309", "stroke-width": 3, class: "anim-flow" }));
        svg.appendChild(svgEl("rect", { x: cx - 78, y: 200, width: 156, height: 30, rx: 5, fill: "#FFFBEB", stroke: "#FCD34D", "stroke-width": 1.3 }));
        svg.appendChild(svgEl("text", { x: cx, y: 213, "text-anchor": "middle", fill: "#B45309", "font-size": 8.3, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, `REJECT DRAIN · ~${wasteDay} L/day*`));
        svg.appendChild(svgEl("text", { x: cx, y: 224, "text-anchor": "middle", fill: "#92400E", "font-size": 7.4, "font-family": "JetBrains Mono, monospace" }, `Recovery 28% (${rejectRatio} L/L)`));
      }

      prevX = boxX + boxW;
    });

    // Outlet treated water block
    const outX = 788;
    svg.appendChild(svgEl("line", { x1: prevX, y1: 88, x2: outX, y2: 88, stroke: "#CBD5E1", "stroke-width": 8 }));
    svg.appendChild(svgEl("line", { x1: prevX, y1: 88, x2: outX, y2: 88, stroke: "#15803D", "stroke-width": 3, class: "anim-flow" }));

    const fVerdict = res.final_analysis?.overall_verdict || "SAFE_BALANCED";
    const outFill = fVerdict === "SAFE_BALANCED" ? "#ECFDF3" : (fVerdict === "UNSAFE" ? "#FEF2F2" : "#FFFBEB");
    const outStroke = fVerdict === "SAFE_BALANCED" ? "#15803D" : (fVerdict === "UNSAFE" ? "#B91C1C" : "#B45309");
    svg.appendChild(svgEl("rect", { x: outX, y: 46, width: 82, height: 84, rx: 6, fill: outFill, stroke: outStroke, "stroke-width": 1.8 }));
    svg.appendChild(svgEl("text", { x: outX + 41, y: 69, "text-anchor": "middle", fill: outStroke, "font-size": 9.2, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, "OUTPUT"));
    svg.appendChild(svgEl("text", { x: outX + 41, y: 92, "text-anchor": "middle", fill: "#0F2940", "font-size": 11, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, `${lastReading.tds} ppm`));
    svg.appendChild(svgEl("text", { x: outX + 41, y: 110, "text-anchor": "middle", fill: "#435668", "font-size": 9, "font-family": "JetBrains Mono, monospace" }, `pH ${lastReading.ph}`));

    if (res.ro_reject_metrics?.ro_active) {
      svg.appendChild(svgEl("text", { x: 10, y: 229, fill: "#647788", "font-size": 7.6, "font-family": "JetBrains Mono, monospace" }, "*Est. daily reject based on 40 residents x 3.5 L/day (140 L purified/day)"));
    }

    svgContainer.innerHTML = "";
    svgContainer.appendChild(svg);
  }

  function renderToggleStrip(res) {
    if (!toggleStrip) return;
    const traceByKey = {};
    (res.stages_trace || []).forEach((s) => { traceByKey[s.stage_key] = s; });

    toggleStrip.innerHTML = "";
    STAGE_DEFS.forEach((def) => {
      const isOn = Boolean(state.stages[def.key]);
      const data = traceByKey[def.key];

      const card = document.createElement("div");
      card.className = `stage-card ${isOn ? "is-on" : ""}`;

      const head = document.createElement("div");
      head.className = "stage-card-head";

      const title = document.createElement("span");
      title.className = "stage-card-title";
      title.textContent = def.short;

      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "stage-switch";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", isOn ? "true" : "false");
      sw.setAttribute("aria-label", `Toggle ${def.short}`);
      sw.addEventListener("click", () => toggleStage(def.key));

      head.appendChild(title);
      head.appendChild(sw);

      const metric = document.createElement("div");
      metric.className = "stage-metric";
      metric.textContent = isOn && data
        ? `Out: ${data.tds} mg/L | ${data.turbidity} NTU`
        : `Bypassed (${def.spec})`;

      card.appendChild(head);
      card.appendChild(metric);
      toggleStrip.appendChild(card);
    });
  }

  function renderCompareChart(res) {
    const canvas = document.getElementById("sim-compare-chart");
    if (!window.Chart) {
      if (chartFallback) {
        chartFallback.hidden = false;
        chartFallback.textContent = `Chart.js CDN unavailable offline. Raw TDS: ${res.raw_analysis.parameters.tds.value} mg/L -> Post: ${res.final_analysis.parameters.tds.value} mg/L.`;
      }
      if (canvas) canvas.hidden = true;
      return;
    }
    if (!canvas) return;
    if (chartFallback) chartFallback.hidden = true;
    canvas.hidden = false;

    const r = res.raw_analysis.parameters;
    const f = res.final_analysis.parameters;

    const labels = ["TDS (mg/L)", "Hardness (mg/L)", "Turbidity (x10 NTU)", "pH (x10)"];
    const rawVals = [r.tds.value, r.hardness.value, r.turbidity.value * 10, r.ph.value * 10];
    const postVals = [f.tds.value, f.hardness.value, f.turbidity.value * 10, f.ph.value * 10];
    const bisVals = [500, 200, 10, 85];

    if (!state.chart) {
      state.chart = new window.Chart(canvas.getContext("2d"), {
        type: "bar",
        data: {
          labels,
          datasets: [
            { label: "Raw Feed", data: rawVals, backgroundColor: "#64748B", borderRadius: 4 },
            { label: "Post-Filtration", data: postVals, backgroundColor: "#0D7A8A", borderRadius: 4 },
            { label: "BIS Acceptable Max", data: bisVals, backgroundColor: "#E2E8F0", borderColor: "#0F2940", borderWidth: 1, borderRadius: 4 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          layout: {
            padding: { left: 10, right: 6, top: 6, bottom: 2 },
          },
          plugins: {
            legend: { position: "bottom", labels: { boxWidth: 11, font: { family: "JetBrains Mono", size: 10 } } },
            tooltip: {
              callbacks: {
                label(ctx) {
                  const idx = ctx.dataIndex;
                  const val = ctx.parsed.y;
                  if (idx === 2) return `${ctx.dataset.label}: ${(val / 10).toFixed(2)} NTU`;
                  if (idx === 3) return `${ctx.dataset.label}: ${(val / 10).toFixed(2)} pH`;
                  return `${ctx.dataset.label}: ${val.toFixed(1)} mg/L`;
                },
              },
            },
          },
          scales: {
            x: { grid: { display: false }, ticks: { font: { family: "JetBrains Mono", size: 10 } } },
            y: { beginAtZero: true, grid: { color: "#EBF0F4" }, ticks: { font: { family: "JetBrains Mono", size: 9.5 } } },
          },
        },
      });
    } else {
      state.chart.data.datasets[0].data = rawVals;
      state.chart.data.datasets[1].data = postVals;
      state.chart.update("none");
    }
  }

  function renderResult(res) {
    state.lastResult = res;
    renderPipeDiagram(res);
    renderToggleStrip(res);
    renderCompareChart(res);

    const r = res.raw_analysis;
    const f = res.final_analysis;
    const rej = res.ro_reject_metrics;

    if (microbialBadge) {
      const ok = res.microbial_safety.startsWith("STERILIZED");
      microbialBadge.className = `badge ${ok ? "badge-safe" : "badge-caution"}`;
      microbialBadge.textContent = ok ? "UV: STERILIZED 99.9%" : (res.microbial_safety.includes("SHADOW") ? "UV: SHADOW WARNING" : "UV: INACTIVE");
    }
    if (verdictBadge) {
      verdictBadge.className = `badge ${verdictBadgeClass(f.overall_verdict)}`;
      verdictBadge.textContent = f.overall_verdict;
    }

    if (outTds) outTds.textContent = `${f.parameters.tds.value.toFixed(1)} mg/L`;
    if (outTdsDelta) outTdsDelta.textContent = `Delta: ${(f.parameters.tds.value - r.parameters.tds.value).toFixed(1)} mg/L (${f.parameters.tds.status})`;
    if (outPh) outPh.textContent = f.parameters.ph.value.toFixed(2);
    if (outPhDelta) outPhDelta.textContent = `Delta: ${(f.parameters.ph.value - r.parameters.ph.value >= 0 ? "+" : "")}${(f.parameters.ph.value - r.parameters.ph.value).toFixed(2)} pH`;
    if (outRecovery) outRecovery.textContent = `${rej.recovery_rate_pct.toFixed(0)}%`;
    if (outRejectRatio) outRejectRatio.textContent = rej.ro_active ? `${rej.effective_reject_liters_per_liter_output.toFixed(2)} L reject / 1 L out` : "0.00 L wasted (RO bypassed)";
    if (outWqi) outWqi.textContent = `${f.wqi_score.toFixed(1)}`;
    if (outWqiDelta) outWqiDelta.textContent = `From ${r.wqi_score.toFixed(1)} (${(f.wqi_score - r.wqi_score >= 0 ? "+" : "")}${(f.wqi_score - r.wqi_score).toFixed(1)})`;

    if (mineralBadge) {
      const mStatus = f.mineral_balance.status;
      mineralBadge.className = `badge ${mStatus === "BALANCED_MINERALS" || mStatus === "MINERAL_RICH_ACCEPTABLE" ? "badge-safe" : "badge-caution"}`;
      mineralBadge.textContent = mStatus;
    }
    if (mineralSummary) mineralSummary.textContent = f.mineral_balance.summary;

    const rec = res.smart_recommendation;
    if (smartTitle) smartTitle.textContent = rec.bypass_ro ? "Smart Recommendation: Bypass RO Membrane" : "Smart Recommendation: Optimal Multi-Stage Train";
    if (smartBody) smartBody.textContent = rec.summary;
    if (rationaleList) {
      rationaleList.innerHTML = "";
      (rec.rationale || []).forEach((line) => {
        const li = document.createElement("li");
        li.textContent = line;
        rationaleList.appendChild(li);
      });
    }

    if (warnBox && warnText) {
      if (res.warnings && res.warnings.length > 0) {
        warnBox.hidden = false;
        warnText.textContent = res.warnings.join(" ");
      } else {
        warnBox.hidden = true;
      }
    }
  }

  function runSimulation() {
    const payload = {
      tds: parseBoundedNumber(inTds?.value, 980, 0, 10000),
      ph: parseBoundedNumber(inPh?.value, 7.6, 0, 14),
      turbidity: parseBoundedNumber(inTurb?.value, 3.2, 0, 200),
      hardness: parseBoundedNumber(inHard?.value, 460, 0, 5000),
      chlorine: parseBoundedNumber(inChl?.value, 0.05, 0, 20),
      temp_c: state.temp_c,
      stages: { ...state.stages },
      tds_controller_bypass_pct: parseBoundedNumber(inBypass?.value, 0, 0, 30),
    };
    const seq = ++runSeq;
    api.simulateFiltration(payload)
      .then((res) => {
        if (seq !== runSeq) return;
        renderResult(res);
      })
      .catch((err) => toast(`Simulation error: ${err.message}`, "error"));
  }

  function toggleStage(key) {
    state.stages[key] = !state.stages[key];
    runSimulation();
  }

  [inTds, inPh, inTurb, inHard, inChl].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", () => {
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(runSimulation, 140);
    });
  });

  if (inBypass) {
    inBypass.addEventListener("input", () => {
      if (bypassVal) bypassVal.textContent = `${inBypass.value}%`;
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(runSimulation, 120);
    });
  }

  if (presetSelect) {
    presetSelect.addEventListener("change", () => {
      const p = SIM_PRESETS[presetSelect.value];
      if (!p) return;
      inTds.value = String(p.tds);
      inPh.value = String(p.ph);
      inTurb.value = String(p.turbidity);
      inHard.value = String(p.hardness);
      inChl.value = String(p.chlorine);
      runSimulation();
    });
  }

  if (btnSmart) {
    btnSmart.addEventListener("click", () => {
      const rec = state.lastResult?.smart_recommendation;
      if (!rec) return;
      state.stages = { ...rec.recommended_stages };
      if (inBypass) {
        inBypass.value = String(Math.round(rec.recommended_tds_bypass_pct || 0));
        if (bypassVal) bypassVal.textContent = `${inBypass.value}%`;
      }
      runSimulation();
      toast(rec.bypass_ro ? "Applied optimal train (RO bypassed to preserve minerals)." : "Applied optimal multi-stage train.", "success");
    });
  }

  function loadSample(values = {}) {
    if (inTds && values.tds != null && Number.isFinite(Number(values.tds))) {
      inTds.value = String(Math.max(0, Math.min(5000, Math.round(Number(values.tds) * 10) / 10)));
    }
    if (inPh && values.ph != null && Number.isFinite(Number(values.ph))) {
      inPh.value = String(Math.max(0, Math.min(14, Math.round(Number(values.ph) * 100) / 100)));
    }
    if (inTurb && values.turbidity != null && Number.isFinite(Number(values.turbidity))) {
      inTurb.value = String(Math.max(0, Math.min(50, Math.round(Number(values.turbidity) * 100) / 100)));
    }
    if (inHard && values.hardness != null && Number.isFinite(Number(values.hardness))) {
      inHard.value = String(Math.max(0, Math.min(2000, Math.round(Number(values.hardness) * 10) / 10)));
    }
    if (inChl && values.chlorine != null && Number.isFinite(Number(values.chlorine))) {
      inChl.value = String(Math.max(0, Math.min(5, Math.round(Number(values.chlorine) * 100) / 100)));
    }
    if (values.temp_c != null && Number.isFinite(Number(values.temp_c))) {
      state.temp_c = Math.max(0, Math.min(60, Math.round(Number(values.temp_c) * 10) / 10));
    }
    if (presetSelect) presetSelect.value = "";
    runSimulation();
  }

  return {
    refresh: runSimulation,
    loadSample,
    resizeChart: () => {
      const canvas = document.getElementById("sim-compare-chart");
      if (state.chart && canvas && canvas.offsetParent !== null) {
        state.chart.resize();
      }
    },
  };
}

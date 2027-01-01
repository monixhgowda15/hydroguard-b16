/**
 * HydroGuard B16 — Page 8: Field Survey Insights (#/survey-insights)
 * Visualizes the team's real anonymised Google Form PG resident survey (N = 41,
 * strictly badged MEASURED_FIELD) with 4 KPI cards, 5 Chart.js charts (fixed height,
 * zero jitter/reflow), RO Maintenance Paradox callout, and breakdown table.
 *
 * Uses safe DOM builders (textContent only) and centralized api.getSurveySummary().
 */

import { api } from "./api.js";
import { I18N } from "./i18n_kn.js";

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === "className") node.className = String(v);
    else if (k === "textContent") node.textContent = String(v);
    else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, String(v));
  });
  children.forEach((child) => {
    if (child == null) return;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  });
  return node;
}

function csvSafeCell(value) {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildSummaryCsv(data) {
  const rows = [
    ["Question ID", "Question", "Option", "Count", "Denominator", "Percentage (%)", "Multi-Select", "Data Source"],
  ];
  const sections = [
    data.q1_primary_source,
    data.q2_observed_issues,
    data.q3_issue_timing,
    data.q4_health_impact,
    data.q5_qr_acceptance,
  ];
  sections.forEach((sec) => {
    if (!sec) return;
    sec.items.forEach((item) => {
      rows.push([
        sec.question_id,
        sec.title,
        item.label,
        item.count,
        sec.denominator,
        item.pct.toFixed(1),
        sec.multi_select ? "Yes" : "No",
        data.data_source,
      ]);
    });
  });
  return rows.map((r) => r.map(csvSafeCell).join(",")).join("\n");
}

function truncateLabel(label, maxLen = 30) {
  if (!label || label.length <= maxLen) return label;
  return `${label.slice(0, maxLen - 1).trimEnd()}\u2026`;
}

export function initSurveyUI({ toast } = {}) {
  const elBadge = document.getElementById("survey-source-badge");
  const elWindow = document.getElementById("survey-collection-window");
  const elSampleNote = document.getElementById("survey-sample-note");
  const elStatusBar = document.getElementById("survey-status-bar");
  const elStatusMsg = document.getElementById("survey-status-msg");
  const btnRetry = document.getElementById("btn-survey-retry");
  const btnDlJson = document.getElementById("btn-survey-dl-json");
  const btnDlCsv = document.getElementById("btn-survey-dl-csv");

  const kpiValid = document.getElementById("survey-kpi-valid");
  const kpiValidSub = document.getElementById("survey-kpi-valid-sub");
  const kpiIssues = document.getElementById("survey-kpi-issues");
  const kpiIssuesSub = document.getElementById("survey-kpi-issues-sub");
  const kpiHealth = document.getElementById("survey-kpi-health");
  const kpiHealthSub = document.getElementById("survey-kpi-health-sub");
  const kpiQr = document.getElementById("survey-kpi-qr");
  const kpiQrSub = document.getElementById("survey-kpi-qr-sub");

  const paradoxBody = document.getElementById("survey-paradox-body");
  const paradoxStats = document.getElementById("survey-paradox-stats");
  const breakdownBody = document.getElementById("survey-breakdown-tbody");
  const overlapNote = document.getElementById("survey-overlap-note");
  const liveFbBadge = document.getElementById("survey-fb-count-badge");
  const liveFbBars = document.getElementById("survey-live-feedback-bars");

  const chartSpecs = {
    q1: { canvasId: "survey-chart-q1", fallbackId: "survey-fb-q1" },
    q2: { canvasId: "survey-chart-q2", fallbackId: "survey-fb-q2" },
    q3: { canvasId: "survey-chart-q3", fallbackId: "survey-fb-q3" },
    q4: { canvasId: "survey-chart-q4", fallbackId: "survey-fb-q4" },
    q5: { canvasId: "survey-chart-q5", fallbackId: "survey-fb-q5" },
  };

  let cachedData = null;
  let isLoading = false;
  const chartInstances = {};

  function destroyCharts() {
    Object.keys(chartInstances).forEach((k) => {
      try {
        chartInstances[k].destroy();
      } catch {
        // Ignore teardown issues
      }
      delete chartInstances[k];
    });
  }

  function showFallback(spec, message) {
    const canvas = document.getElementById(spec.canvasId);
    const fb = document.getElementById(spec.fallbackId);
    if (canvas) canvas.hidden = true;
    if (fb) {
      fb.hidden = false;
      fb.textContent = message;
    }
  }

  function hideFallback(spec) {
    const canvas = document.getElementById(spec.canvasId);
    const fb = document.getElementById(spec.fallbackId);
    if (canvas) canvas.hidden = false;
    if (fb) fb.hidden = true;
  }

  function makeDoughnut(key, items, colors, denominator) {
    const spec = chartSpecs[key];
    const canvas = document.getElementById(spec.canvasId);
    if (!canvas) return;
    if (!window.Chart) {
      const summary = items.map((i) => `${i.label}: ${i.count} (${i.pct.toFixed(1)}%)`).join(" · ");
      showFallback(spec, `Chart.js CDN unavailable offline. ${summary}`);
      return;
    }
    hideFallback(spec);
    if (chartInstances[key]) {
      chartInstances[key].destroy();
      delete chartInstances[key];
    }
    chartInstances[key] = new window.Chart(canvas.getContext("2d"), {
      type: "doughnut",
      data: {
        labels: items.map((i) => i.label),
        datasets: [
          {
            data: items.map((i) => i.count),
            backgroundColor: colors,
            borderColor: "#FFFFFF",
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        cutout: "58%",
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              boxWidth: 11,
              padding: 10,
              font: { family: "Plus Jakarta Sans", size: 11 },
              color: "#112233",
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const count = ctx.parsed;
                const pct = denominator > 0 ? ((count / denominator) * 100).toFixed(1) : "0.0";
                return ` ${ctx.label}: ${count} / ${denominator} (${pct}%)`;
              },
            },
          },
        },
      },
    });
  }

  function makeHorizontalBar(key, items, colors, denominator, maxPct = 100) {
    const spec = chartSpecs[key];
    const canvas = document.getElementById(spec.canvasId);
    if (!canvas) return;
    if (!window.Chart) {
      const summary = items.map((i) => `${i.label}: ${i.count} (${i.pct.toFixed(1)}%)`).join(" · ");
      showFallback(spec, `Chart.js CDN unavailable offline. ${summary}`);
      return;
    }
    hideFallback(spec);
    if (chartInstances[key]) {
      chartInstances[key].destroy();
      delete chartInstances[key];
    }
    chartInstances[key] = new window.Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: items.map((i) => truncateLabel(i.label, 34)),
        datasets: [
          {
            label: "% of respondents",
            data: items.map((i) => i.pct),
            backgroundColor: colors,
            borderRadius: 4,
            barThickness: 22,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (entries) => {
                const idx = entries[0]?.dataIndex ?? 0;
                return items[idx]?.label || "";
              },
              label: (ctx) => {
                const item = items[ctx.dataIndex];
                if (!item) return "";
                return ` ${item.pct.toFixed(1)}% (${item.count} / ${denominator})`;
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            max: maxPct,
            grid: { color: "#EBF0F4" },
            ticks: {
              callback: (v) => `${v}%`,
              font: { family: "JetBrains Mono", size: 10 },
              color: "#435668",
            },
          },
          y: {
            grid: { display: false },
            ticks: {
              font: { family: "Plus Jakarta Sans", size: 11 },
              color: "#112233",
            },
          },
        },
      },
    });
  }

  function renderCharts(data) {
    // Q1: Primary Drinking Water Source (Doughnut)
    makeDoughnut(
      "q1",
      data.q1_primary_source.items,
      ["#0F2940", "#0D7A8A", "#647788", "#B45309"],
      data.q1_primary_source.denominator
    );

    // Q2: Observed Water Issues — Multi-select Horizontal Bar
    makeHorizontalBar(
      "q2",
      data.q2_observed_issues.items,
      ["#B45309", "#B91C1C", "#0D7A8A", "#15803D"],
      data.q2_observed_issues.denominator,
      60
    );

    // Q3: Timing of Water Issues — Horizontal Bar
    makeHorizontalBar(
      "q3",
      data.q3_issue_timing.items,
      ["#0F2940", "#B45309", "#647788", "#0D7A8A"],
      data.q3_issue_timing.denominator,
      50
    );

    // Q4: Suspected Health Impact — Doughnut (semantic alert tokens)
    makeDoughnut(
      "q4",
      data.q4_health_impact.items,
      ["#B91C1C", "#B45309", "#15803D", "#647788"],
      data.q4_health_impact.denominator
    );

    // Q5: QR Transparency Sticker Acceptance — Horizontal Bar
    makeHorizontalBar(
      "q5",
      data.q5_qr_acceptance.items,
      ["#15803D", "#0D7A8A", "#647788"],
      data.q5_qr_acceptance.denominator,
      70
    );
  }

  function renderData(data) {
    if (elBadge) {
      elBadge.className = "badge badge-measured";
      elBadge.textContent = "MEASURED (FIELD DATA)";
    }
    if (elWindow) elWindow.textContent = data.collection_window || "29–30 Dec 2026";
    if (elSampleNote) {
      elSampleNote.textContent =
        `N = ${data.valid_responses} valid anonymised PG responses; ${data.blank_rows_excluded} blank submission excluded` +
        (data.source_mode === "verified_fallback" ? " (verified snapshot)" : " (live CSV aggregate)");
    }

    const ro = data.ro_uv_subset;
    const q2 = data.q2_observed_issues;
    const q4 = data.q4_health_impact;
    const q5 = data.q5_qr_acceptance;

    const yesDefItem = q5.items.find((i) => i.label === "Yes, definitely");
    const maybeItem = q5.items.find((i) => i.label === "Maybe");

    if (kpiValid) kpiValid.textContent = String(data.valid_responses);
    if (kpiValidSub) kpiValidSub.textContent = `${ro.ro_users_pct.toFixed(1)}% on PG RO/UV purifiers`;

    if (kpiIssues) kpiIssues.textContent = `${q2.respondents_with_any_issue_pct.toFixed(1)}%`;
    if (kpiIssuesSub) kpiIssuesSub.textContent = `${q2.respondents_with_any_issue} / ${q2.denominator} in past 3 months`;

    if (kpiHealth) kpiHealth.textContent = `${q4.any_suspected_health_impact_pct.toFixed(1)}%`;
    if (kpiHealthSub) kpiHealthSub.textContent = `${q4.any_suspected_health_impact} / ${q4.denominator} frequent or occasional`;

    if (kpiQr) kpiQr.textContent = `${q5.positive_or_open_acceptance_pct.toFixed(1)}%`;
    if (kpiQrSub) {
      const yPct = yesDefItem ? yesDefItem.pct.toFixed(1) : "0.0";
      const mPct = maybeItem ? maybeItem.pct.toFixed(1) : "0.0";
      kpiQrSub.textContent = `${yPct}% Yes definitely + ${mPct}% Maybe`;
    }

    if (paradoxBody) {
      paradoxBody.textContent =
        `${ro.ro_users_pct.toFixed(1)}% of surveyed PG residents already drink from an installed RO/UV purifier—yet ` +
        `${ro.ro_users_noticing_issues_pct.toFixed(1)}% of those RO/UV users still experienced unusual taste, odour, or cloudiness, ` +
        `and ${ro.ro_users_suspected_health_impact_pct.toFixed(1)}% suspected water-linked health symptoms. ` +
        "Installing a purifier without periodic TDS/pH verification, timely filter changes, and visible maintenance transparency fails to guarantee safe drinking water.";
    }
    if (paradoxStats) {
      paradoxStats.textContent = "";
      [
        { label: "RO/UV Users", val: `${ro.ro_users_total} / ${data.valid_responses} (${ro.ro_users_pct.toFixed(1)}%)` },
        { label: "Noticed Issues (Q2)", val: `${ro.ro_users_noticing_issues} / ${ro.ro_users_q2_answered} (${ro.ro_users_noticing_issues_pct.toFixed(1)}%)` },
        { label: "Health Discomfort (Q4)", val: `${ro.ro_users_suspected_health_impact} / ${ro.ro_users_total} (${ro.ro_users_suspected_health_impact_pct.toFixed(1)}%)` },
      ].forEach((s) => {
        paradoxStats.appendChild(
          el("div", { className: "paradox-stat" }, [
            el("span", { className: "paradox-stat-label", textContent: s.label }),
            el("span", { className: "paradox-stat-val mono", textContent: s.val }),
          ])
        );
      });
    }

    // Compact Anonymised Breakdown Table
    if (breakdownBody) {
      breakdownBody.textContent = "";
      const sections = [
        data.q1_primary_source,
        data.q2_observed_issues,
        data.q3_issue_timing,
        data.q4_health_impact,
        data.q5_qr_acceptance,
      ];
      sections.forEach((sec) => {
        sec.items.forEach((item, idx) => {
          const tr = el("tr", {}, [
            el("td", { className: "mono", style: "font-weight: 700; color: var(--color-navy);" }, [
              idx === 0 ? sec.question_id : "",
            ]),
            el("td", {}, [
              idx === 0
                ? el("div", {}, [
                    el("strong", { textContent: sec.title }),
                    sec.multi_select
                      ? el("span", { className: "badge badge-neutral", style: "margin-left: 6px;", textContent: "MULTI" })
                      : null,
                  ])
                : el("span", { className: "muted", textContent: "\u21B3" }),
            ]),
            el("td", { textContent: item.label }),
            el("td", { className: "mono", textContent: String(item.count) }),
            el("td", { className: "mono muted", textContent: `n = ${sec.denominator}` }),
            el("td", { className: "mono", style: "font-weight: 600;", textContent: `${item.pct.toFixed(1)}%` }),
          ]);
          breakdownBody.appendChild(tr);
        });
      });
    }

    if (overlapNote) {
      overlapNote.textContent =
        `Note: Q2 was skipped by ${q2.skipped} respondent(s) (n = ${q2.denominator}). ` +
        `Multi-select percentages can sum above 100%. ${q2.overlap_note}`;
    }

    if (btnDlJson) btnDlJson.disabled = false;
    if (btnDlCsv) btnDlCsv.disabled = false;
    if (elStatusBar) elStatusBar.hidden = true;

    renderCharts(data);
  }

  function renderLiveFeedback(summary) {
    if (!liveFbBars || !summary) return;
    if (liveFbBadge) {
      liveFbBadge.textContent = `N = ${summary.total_responses} response${summary.total_responses === 1 ? "" : "s"}`;
    }
    liveFbBars.textContent = "";
    const enPoll = I18N.waterGuide.en.poll;
    const makeGroup = (title, items, labels) => {
      const box = el("div", { className: "fb-bar-group" }, [
        el("div", { className: "fb-bar-head" }, [
          el("span", { textContent: title }),
          el("span", { className: "mono muted", textContent: `N = ${summary.total_responses}` }),
        ]),
      ]);
      if (summary.total_responses === 0) {
        box.appendChild(el("div", { className: "muted", textContent: "No QR visitor responses submitted yet." }));
        return box;
      }
      items.forEach((r) => {
        box.appendChild(
          el("div", { className: "fb-bar-row" }, [
            el("div", { className: "fb-bar-meta" }, [
              el("span", { textContent: labels[r.key] || r.key }),
              el("span", { className: "mono", textContent: `${r.count} (${r.pct.toFixed(1)}%)` }),
            ]),
            el("div", { className: "fb-bar-track" }, [
              el("div", { className: "fb-bar-fill", style: `width: ${r.pct.toFixed(1)}%;` }),
            ]),
          ])
        );
      });
      return box;
    };
    liveFbBars.appendChild(makeGroup(enPoll.q1, summary.helpful_breakdown || [], enPoll.q1Opts));
    liveFbBars.appendChild(makeGroup(enPoll.q2, summary.warden_action_breakdown || [], enPoll.q2Opts));
  }

  async function loadLiveFeedback() {
    try {
      const fb = await api.getFeedbackSummary();
      renderLiveFeedback(fb);
    } catch {
      if (liveFbBars) {
        liveFbBars.textContent = "";
        liveFbBars.appendChild(el("div", { className: "muted", textContent: "Live community feedback unavailable offline." }));
      }
    }
  }

  window.addEventListener("hydroguard:feedback-updated", (ev) => {
    if (ev?.detail) renderLiveFeedback(ev.detail);
  });

  async function load({ force = false } = {}) {
    loadLiveFeedback();
    if (cachedData && !force) {
      renderCharts(cachedData);
      return;
    }
    if (isLoading) return;
    isLoading = true;
    if (elStatusBar && elStatusMsg) {
      elStatusBar.hidden = false;
      elStatusMsg.textContent = "Loading anonymised PG survey summary...";
    }
    try {
      const data = await api.getSurveySummary();
      cachedData = data;
      renderData(data);
    } catch (err) {
      if (elStatusBar && elStatusMsg) {
        elStatusBar.hidden = false;
        elStatusMsg.textContent = `Could not load survey summary (${err.message || "network error"}).`;
      }
      if (toast) toast("Failed to load field survey summary.", "error");
    } finally {
      isLoading = false;
    }
  }

  function resizeCharts() {
    Object.values(chartInstances).forEach((ch) => {
      try {
        if (ch && ch.canvas && ch.canvas.offsetParent !== null) ch.resize();
      } catch {
        // Ignore hidden canvas resize
      }
    });
  }

  if (btnRetry) {
    btnRetry.addEventListener("click", () => load({ force: true }));
  }

  if (btnDlJson) {
    btnDlJson.addEventListener("click", () => {
      if (!cachedData) return;
      triggerDownload(
        "hydroguard_b16_survey_summary_anonymised.json",
        JSON.stringify(cachedData, null, 2),
        "application/json;charset=utf-8"
      );
      if (toast) toast("Downloaded anonymised survey summary JSON.", "success");
    });
  }

  if (btnDlCsv) {
    btnDlCsv.addEventListener("click", () => {
      if (!cachedData) return;
      triggerDownload(
        "hydroguard_b16_survey_summary_anonymised.csv",
        buildSummaryCsv(cachedData),
        "text/csv;charset=utf-8"
      );
      if (toast) toast("Downloaded anonymised survey summary CSV.", "success");
    });
  }

  return { load, resizeCharts, destroyCharts };
}

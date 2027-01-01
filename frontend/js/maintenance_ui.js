/**
 * HydroGuard B16 — Maintenance Tracker, Field Logbook & QR Dispenser Card
 * Includes a self-contained pure-JS Byte-mode QR Code SVG generator (Versions 1-4, EC-L)
 * so QR stickers render offline with zero external dependencies.
 */

import { api, buildWhatsAppUrl } from "./api.js";

// ---------------------------------------------------------------------------
// Compact Pure-JS Standards-Compliant QR Code SVG Generator (EC Level L, V1-V4)
// ---------------------------------------------------------------------------

const QR_VERSIONS = [
  // [version, size, dataCodewords, ecCodewords, alignmentCoords] — all single RS block (EC-L)
  null,
  { ver: 1, size: 21, dataCW: 19, ecCW: 7, align: [] },
  { ver: 2, size: 25, dataCW: 34, ecCW: 10, align: [6, 18] },
  { ver: 3, size: 29, dataCW: 55, ecCW: 15, align: [6, 22] },
  { ver: 4, size: 33, dataCW: 80, ecCW: 20, align: [6, 26] },
  { ver: 5, size: 37, dataCW: 108, ecCW: 26, align: [6, 30] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Array(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift();
    rem.push(0);
    for (let i = 0; i < ecLen; i++) {
      rem[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return rem;
}

function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  const spec = QR_VERSIONS.slice(1).find((v) => bytes.length + 2 <= v.dataCW) || QR_VERSIONS[5];
  const maxBytes = spec.dataCW - 2;
  const payload = bytes.length > maxBytes ? bytes.slice(0, maxBytes) : bytes;

  // Build bitstream: Byte mode (0100) + 8-bit length + bytes + terminator
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  for (let i = 0; i < 4 && bits.length < spec.dataCW * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let j = 0; j < 8; j++) cw = (cw << 1) | bits[i + j];
    codewords.push(cw);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.dataCW) {
    codewords.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  const allBytes = codewords.concat(rsEncode(codewords, spec.ecCW));
  const dataBits = [];
  for (const b of allBytes) {
    for (let i = 7; i >= 0; i--) dataBits.push((b >> i) & 1);
  }

  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Array(n).fill(false));
  const isFunc = Array.from({ length: n }, () => new Array(n).fill(false));

  const setFunc = (r, c, v) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      modules[r][c] = Boolean(v);
      isFunc[r][c] = true;
    }
  };

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const on =
          inside &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r0 + dr, c0 + dc, on);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment pattern (Versions 2-4 have one center-bottom-right alignment)
  if (spec.align.length >= 2) {
    const a = spec.align[1];
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        setFunc(a + dr, a + dc, on);
      }
    }
  }

  // Dark module & reserve format info strips
  setFunc(n - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunc[8][i] = true;
      isFunc[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][n - 1 - i] = true;
    isFunc[n - 1 - i][8] = true;
  }

  // Zigzag place data bits
  let bitIdx = 0;
  let upward = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (!isFunc[r][c]) {
          modules[r][c] = bitIdx < dataBits.length ? dataBits[bitIdx] === 1 : false;
          bitIdx++;
        }
      }
    }
    upward = !upward;
  }

  // Format bits for EC Level L (01) + mask pattern 0 (000) -> BCH + XOR 0x5412
  // Precomputed exact 15-bit format code for EC-L mask 0: 0b111011111000100 (0x77C4)
  const formatBits = 0b111011111000100;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!isFunc[r][c] && (r + c) % 2 === 0) modules[r][c] = !modules[r][c];
    }
  }

  const getFmt = (i) => ((formatBits >> i) & 1) === 1;
  // Top-left copy
  for (let i = 0; i <= 5; i++) modules[8][i] = getFmt(14 - i);
  modules[8][7] = getFmt(8);
  modules[8][8] = getFmt(7);
  modules[7][8] = getFmt(6);
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = getFmt(5 - i);
  // Bottom-left & top-right copy
  for (let i = 0; i <= 6; i++) modules[n - 1 - i][8] = getFmt(14 - i);
  for (let i = 0; i <= 7; i++) modules[8][n - 8 + i] = getFmt(7 - i);

  return modules;
}

function renderQrSvg(text, targetEl) {
  if (!targetEl) return;
  const mat = encodeQrMatrix(text);
  const quiet = 2;
  const total = mat.length + quiet * 2;
  let pathD = "";
  for (let r = 0; r < mat.length; r++) {
    for (let c = 0; c < mat.length; c++) {
      if (mat[r][c]) pathD += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${total} ${total}`);
  svg.setAttribute("shape-rendering", "crispEdges");

  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("width", String(total));
  bg.setAttribute("height", String(total));
  bg.setAttribute("fill", "#FFFFFF");
  svg.appendChild(bg);

  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", pathD);
  p.setAttribute("fill", "#0F2940");
  svg.appendChild(p);

  targetEl.textContent = "";
  targetEl.appendChild(svg);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function badgeClassForMaint(status) {
  if (status === "GREEN") return "badge-safe";
  if (status === "RED") return "badge-unsafe";
  return "badge-caution";
}

function formatInr(amount) {
  return `Rs ${Number(amount || 0).toLocaleString("en-IN")}`;
}

function parseBoundedNumber(raw, fallback, min, max) {
  if (raw === "" || raw === null || raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function daysSinceIso(isoStr) {
  if (!isoStr) return 0;
  const parsed = new Date(`${isoStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 0;
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diffMs = todayMidnight.getTime() - parsed.getTime();
  return Math.max(0, Math.round(diffMs / 86400000));
}

function readSiteFromHash() {
  const hash = window.location.hash || "";
  const qIdx = hash.indexOf("?");
  if (qIdx === -1) return "";
  try {
    const params = new URLSearchParams(hash.slice(qIdx + 1));
    return (params.get("site") || "").trim();
  } catch {
    return "";
  }
}

function findMatchingSiteId(rawParam, sites) {
  if (!rawParam || !Array.isArray(sites) || sites.length === 0) return "";
  const needle = rawParam.trim();
  const lower = needle.toLowerCase();
  const exact = sites.find((s) => s.site_id === needle);
  if (exact) return exact.site_id;
  const ci = sites.find((s) => s.site_id.toLowerCase() === lower);
  if (ci) return ci.site_id;
  const prefix = sites.find((s) => s.site_id.toLowerCase().startsWith(lower + " ") || s.site_id.toLowerCase().startsWith(lower));
  return prefix ? prefix.site_id : "";
}

function suggestNextPgId(sites) {
  let maxNum = 0;
  (sites || []).forEach((s) => {
    const m = String(s.site_id || "").match(/PG[-\s]*(\d+)/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  });
  return `PG-${maxNum + 1} (V.V. Puram)`;
}

function setSliderValueSafe(inputEl, value) {
  if (!inputEl) return;
  const n = Math.max(0, Math.round(Number(value) || 0));
  if (n > Number(inputEl.max || 1000)) {
    inputEl.max = String(n);
  }
  inputEl.value = String(n);
}

function csvEscape(val) {
  const s = val == null ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

function syncSiteDatalist(sites) {
  const dl = document.getElementById("hydroguard-site-options");
  if (!dl) return;
  dl.textContent = "";
  (sites || []).forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.site_id;
    dl.appendChild(opt);
  });
}

function bindClearButton(btnId, inputEl) {
  const btn = document.getElementById(btnId);
  if (!btn || !inputEl) return;
  btn.addEventListener("click", () => {
    inputEl.value = "";
    inputEl.focus();
  });
}

function syncSelectOptions(selectEl, sites, { placeholder = "", preserveValue = true } = {}) {
  if (!selectEl) return "";
  const prev = preserveValue ? selectEl.value : "";
  selectEl.textContent = "";
  if (placeholder) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = placeholder;
    selectEl.appendChild(opt);
  }
  (sites || []).forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.site_id;
    opt.textContent = s.site_id;
    selectEl.appendChild(opt);
  });
  if (prev && sites.some((s) => s.site_id === prev)) {
    selectEl.value = prev;
  } else if (!placeholder && sites.length > 0) {
    selectEl.value = sites[0].site_id;
  }
  return selectEl.value;
}

// ---------------------------------------------------------------------------
// Maintenance Tracker (Page 4)
// ---------------------------------------------------------------------------

export function initMaintenanceUI({ toast }) {
  const siteSelect = document.getElementById("maint-site-select");
  const usesRo = document.getElementById("maint-uses-ro");
  const residents = document.getElementById("maint-residents");
  const residentsVal = document.getElementById("maint-residents-val");
  const lppd = document.getElementById("maint-lppd");
  const inputTds = document.getElementById("maint-tds");
  const daysSed = document.getElementById("maint-days-sed");
  const daysCarb = document.getElementById("maint-days-carb");
  const daysRo = document.getElementById("maint-days-ro");
  const daysTank = document.getElementById("maint-days-tank");

  const daysSedVal = document.getElementById("maint-days-sed-val");
  const daysCarbVal = document.getElementById("maint-days-carb-val");
  const daysRoVal = document.getElementById("maint-days-ro-val");
  const daysTankVal = document.getElementById("maint-days-tank-val");

  const overallBadge = document.getElementById("maint-overall-badge");
  const dailyPurified = document.getElementById("maint-daily-purified");
  const monthlyPurified = document.getElementById("maint-monthly-purified");
  const monthlyReject = document.getElementById("maint-monthly-reject");
  const graywaterNote = document.getElementById("maint-graywater-note");
  const costPrev = document.getElementById("maint-cost-prev");
  const costSave = document.getElementById("maint-cost-save");
  const costReact = document.getElementById("maint-cost-react");
  const costAssumptions = document.getElementById("maint-cost-assumptions");
  const compGrid = document.getElementById("maint-component-grid");

  let seq = 0;
  let timer = null;
  let sitesCache = [];
  let overrideTurbidity = null;

  function syncSites(sites) {
    sitesCache = Array.isArray(sites) ? sites : [];
    syncSelectOptions(siteSelect, sitesCache, {
      placeholder: "Load saved PG / site...",
      preserveValue: true,
    });
  }

  function syncEnteredSample(sample) {
    if (!sample) return;
    const rawTds = sample.raw_tds != null ? Number(sample.raw_tds) : Number(sample.tds);
    const matched = sample.site_id ? sitesCache.find((s) => s.site_id === sample.site_id) : null;
    if (matched) {
      if (siteSelect) siteSelect.value = matched.site_id;
      if (residents) {
        if (matched.residents > Number(residents.max || 150)) residents.max = String(matched.residents);
        residents.value = String(matched.residents);
      }
      if (lppd) lppd.value = String(matched.liters_per_person_day ?? 3.5);
      setSliderValueSafe(daysSed, daysSinceIso(matched.last_sediment_date));
      setSliderValueSafe(daysCarb, daysSinceIso(matched.last_carbon_date));
      setSliderValueSafe(daysRo, daysSinceIso(matched.last_ro_date));
      setSliderValueSafe(daysTank, daysSinceIso(matched.last_tank_clean_date));
    } else {
      // Custom/unregistered location: fall back gracefully to default occupancy (40 residents).
      if (siteSelect) siteSelect.value = "";
      if (residents) residents.value = "40";
      if (lppd) lppd.value = "3.5";
    }
    if (inputTds && Number.isFinite(rawTds)) {
      inputTds.value = String(Math.max(0, Math.min(10000, Math.round(rawTds * 10) / 10)));
    }
    if (usesRo && Number.isFinite(rawTds)) {
      const src = matched?.water_source || sample.source_type || "Mixed";
      usesRo.checked = rawTds > 500 || (src === "Borewell" && rawTds > 350);
    }
    overrideTurbidity = sample.turbidity != null && Number.isFinite(Number(sample.turbidity))
      ? Math.max(0, Math.min(200, Number(sample.turbidity)))
      : null;
    refresh();
  }

  function applySiteProfile(site) {
    if (!site) return;
    const rawTds = site.latest_raw_tds ?? site.input_tds ?? 500;
    const waterSrc = site.water_source || "Mixed";
    if (residents) {
      if (site.residents > Number(residents.max || 150)) residents.max = String(site.residents);
      residents.value = String(site.residents);
    }
    if (lppd) lppd.value = String(site.liters_per_person_day ?? 3.5);
    if (inputTds) inputTds.value = String(rawTds);
    if (usesRo) usesRo.checked = rawTds > 500 || (waterSrc === "Borewell" && rawTds > 350);

    setSliderValueSafe(daysSed, daysSinceIso(site.last_sediment_date));
    setSliderValueSafe(daysCarb, daysSinceIso(site.last_carbon_date));
    setSliderValueSafe(daysRo, daysSinceIso(site.last_ro_date));
    setSliderValueSafe(daysTank, daysSinceIso(site.last_tank_clean_date));
    refresh();
    toast(`Loaded ${site.site_id} into maintenance estimator.`, "success");
  }

  if (siteSelect) {
    siteSelect.addEventListener("change", () => {
      const selected = sitesCache.find((s) => s.site_id === siteSelect.value);
      if (selected) applySiteProfile(selected);
    });
  }

  function render(res) {
    if (overallBadge) {
      overallBadge.className = `badge ${badgeClassForMaint(res.overall_status)}`;
      overallBadge.textContent = `OVERALL: ${res.overall_status}`;
    }
    if (dailyPurified) dailyPurified.textContent = `${res.daily_purified_liters.toLocaleString("en-IN")} L`;
    if (monthlyPurified) monthlyPurified.textContent = `${res.monthly_purified_liters.toLocaleString("en-IN")} L / month`;
    if (monthlyReject) monthlyReject.textContent = `${res.monthly_reject_liters.toLocaleString("en-IN")} L`;
    if (graywaterNote) {
      graywaterNote.textContent = res.uses_ro
        ? `~${res.daily_reject_liters} L/day reject; reuse for floor mopping, flushing, or gardening.`
        : "No RO membrane active; zero reject-water waste.";
    }
    if (costPrev) costPrev.textContent = formatInr(res.estimated_annual_preventive_cost_inr);
    if (costSave) costSave.textContent = formatInr(res.estimated_preventive_savings_inr);
    if (costReact) costReact.textContent = `vs. ${formatInr(res.estimated_annual_reactive_cost_inr)} reactive`;
    if (costAssumptions) costAssumptions.textContent = res.cost_assumptions;

    if (compGrid) {
      compGrid.textContent = "";
      (res.components || []).forEach((c) => {
        const card = document.createElement("div");
        card.className = "health-card";

        const head = document.createElement("div");
        head.className = "health-head";
        const title = document.createElement("span");
        title.className = "health-title";
        title.textContent = c.component_name;
        const badge = document.createElement("span");
        badge.className = `badge ${badgeClassForMaint(c.status)}`;
        badge.textContent = c.status;
        head.appendChild(title);
        head.appendChild(badge);

        const track = document.createElement("div");
        track.className = "progress-track";
        const fill = document.createElement("div");
        fill.className = `progress-fill ${c.status === "AMBER" ? "is-amber" : (c.status === "RED" ? "is-red" : "")}`;
        fill.style.width = `${c.remaining_life_pct}%`;
        track.appendChild(fill);

        const stats = document.createElement("div");
        stats.className = "health-stats";
        const left = document.createElement("span");
        left.textContent = `${c.remaining_life_pct.toFixed(1)}% life`;
        const right = document.createElement("span");
        right.textContent = c.days_overdue > 0 ? `${c.days_overdue}d overdue` : `${c.days_remaining}d left`;
        stats.appendChild(left);
        stats.appendChild(right);

        const cycle = document.createElement("div");
        cycle.className = "mono muted";
        cycle.style.fontSize = "0.7rem";
        cycle.textContent = `Cycle: ${c.effective_cycle_days}d (base ${c.base_cycle_days}d) · ${formatInr(c.unit_cost_inr)}`;

        const note = document.createElement("div");
        note.className = "muted";
        note.style.fontSize = "0.74rem";
        note.textContent = c.notes;

        card.appendChild(head);
        card.appendChild(track);
        card.appendChild(stats);
        card.appendChild(cycle);
        card.appendChild(note);
        compGrid.appendChild(card);
      });
    }
  }

  function refresh() {
    if (residentsVal) residentsVal.textContent = residents.value;
    if (daysSedVal) daysSedVal.textContent = `${daysSed.value} d`;
    if (daysCarbVal) daysCarbVal.textContent = `${daysCarb.value} d`;
    if (daysRoVal) daysRoVal.textContent = `${daysRo.value} d`;
    if (daysTankVal) daysTankVal.textContent = `${daysTank.value} d`;

    const tdsNum = parseBoundedNumber(inputTds?.value, 780, 0, 10000);
    const effTurb = overrideTurbidity != null ? overrideTurbidity : (tdsNum > 700 ? 2.5 : 1.0);
    const payload = {
      residents: Math.round(parseBoundedNumber(residents?.value, 40, 1, 2000)),
      liters_per_person_day: parseBoundedNumber(lppd?.value, 3.5, 0.5, 50),
      input_tds: tdsNum,
      turbidity: effTurb,
      days_since_sediment: Math.round(parseBoundedNumber(daysSed?.value, 0, 0, 3650)),
      days_since_carbon: Math.round(parseBoundedNumber(daysCarb?.value, 0, 0, 3650)),
      days_since_ro: Math.round(parseBoundedNumber(daysRo?.value, 0, 0, 3650)),
      days_since_tank_clean: Math.round(parseBoundedNumber(daysTank?.value, 0, 0, 3650)),
      uses_ro: Boolean(usesRo?.checked),
    };
    const mySeq = ++seq;
    api.estimateMaintenance(payload)
      .then((res) => { if (mySeq === seq) render(res); })
      .catch((err) => toast(`Maintenance model error: ${err.message}`, "error"));
  }

  [usesRo, residents, lppd, inputTds, daysSed, daysCarb, daysRo, daysTank].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", () => {
      if (el === inputTds) overrideTurbidity = null;
      if (residentsVal) residentsVal.textContent = residents.value;
      if (daysSedVal) daysSedVal.textContent = `${daysSed.value} d`;
      if (daysCarbVal) daysCarbVal.textContent = `${daysCarb.value} d`;
      if (daysRoVal) daysRoVal.textContent = `${daysRo.value} d`;
      if (daysTankVal) daysTankVal.textContent = `${daysTank.value} d`;
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 130);
    });
    el.addEventListener("change", refresh);
  });

  return { refresh, syncSites, syncEnteredSample };
}

// ---------------------------------------------------------------------------
// PG Portal: Site Manager, Field Logbook & Printable QR Transparency Card (Page 6)
// ---------------------------------------------------------------------------

export function initPgPortalUI({ toast, onSitesChanged, onSampleSubmitted }) {
  const form = document.getElementById("log-form");
  const logSiteInput = document.getElementById("log-site");
  const logSourceTypeInput = document.getElementById("log-source-type");
  const filterSiteSelect = document.getElementById("filter-log-site");
  const filterSelect = document.getElementById("filter-log-source");
  const tbody = document.getElementById("logs-tbody");
  const btnCsv = document.getElementById("btn-export-csv");
  const btnPrint = document.getElementById("btn-print-sticker");
  const qrSiteSelect = document.getElementById("qr-site-select");
  const sitePillsBar = document.getElementById("site-pills-bar");

  const btnAddSite = document.getElementById("btn-add-site");
  const btnEditSite = document.getElementById("btn-edit-site");
  const btnDeleteSite = document.getElementById("btn-delete-site");

  // Add/Edit PG modal elements
  const siteModal = document.getElementById("site-modal");
  const siteModalTitle = document.getElementById("site-modal-title");
  const siteForm = document.getElementById("site-form");
  const siteFormError = document.getElementById("site-form-error");
  const btnCloseSiteModal = document.getElementById("btn-close-site-modal");
  const btnCancelSiteModal = document.getElementById("btn-cancel-site-modal");
  const btnSaveSite = document.getElementById("btn-save-site");

  const fId = document.getElementById("site-f-id");
  const fIdHint = document.getElementById("site-f-id-hint");
  const fName = document.getElementById("site-f-name");
  const fArea = document.getElementById("site-f-area");
  const fWaterSrc = document.getElementById("site-f-water-source");
  const fDataSrc = document.getElementById("site-f-data-source");
  const fResidents = document.getElementById("site-f-residents");
  const fLppd = document.getElementById("site-f-lppd");
  const fTurb = document.getElementById("site-f-turb");
  const fRawTds = document.getElementById("site-f-raw-tds");
  const fPostTds = document.getElementById("site-f-post-tds");
  const fPh = document.getElementById("site-f-ph");
  const fSedDate = document.getElementById("site-f-sed-date");
  const fCarbDate = document.getElementById("site-f-carb-date");
  const fRoDate = document.getElementById("site-f-ro-date");
  const fTankDate = document.getElementById("site-f-tank-date");
  const fNotes = document.getElementById("site-f-notes");

  // Delete confirmation modal elements
  const deleteModal = document.getElementById("delete-site-modal");
  const deleteSiteName = document.getElementById("delete-site-name");
  const btnCloseDeleteModal = document.getElementById("btn-close-delete-modal");
  const btnCancelDeleteSite = document.getElementById("btn-cancel-delete-site");
  const btnConfirmDeleteSite = document.getElementById("btn-confirm-delete-site");

  const sumMeasCount = document.getElementById("sum-meas-count");
  const sumMeasStats = document.getElementById("sum-meas-stats");
  const sumSimCount = document.getElementById("sum-sim-count");
  const sumSimStats = document.getElementById("sum-sim-stats");

  const qrCardSite = document.getElementById("qr-card-site");
  const qrCardMeta = document.getElementById("qr-card-meta");
  const qrCardSrcBadge = document.getElementById("qr-card-source-badge");
  const qrCardMinBadge = document.getElementById("qr-card-mineral-badge");
  const qrCardTds = document.getElementById("qr-card-tds");
  const qrCardPh = document.getElementById("qr-card-ph");
  const qrCardTank = document.getElementById("qr-card-tank");
  const qrCardNext = document.getElementById("qr-card-next");
  const qrCardUrl = document.getElementById("qr-card-url");
  const qrSvgBox = document.getElementById("qr-svg-container");
  const btnQrWhatsApp = document.getElementById("btn-qr-whatsapp");
  const btnPrintTechSheet = document.getElementById("btn-print-tech-sheet");
  const techSheetContainer = document.getElementById("tech-log-print-sheet");

  const portalTabLogs = document.getElementById("portal-tab-logs");
  const portalTabReports = document.getElementById("portal-tab-reports");
  const portalPanelLogs = document.getElementById("portal-panel-logs");
  const portalPanelReports = document.getElementById("portal-panel-reports");
  const reportsBadge = document.getElementById("portal-reports-badge");
  const reportsTbody = document.getElementById("reports-tbody");

  let allLogsCache = [];
  let allReportsCache = [];
  let lastFilteredResponse = null;
  let sitesCache = [];
  let selectedSiteId = readSiteFromHash() || "";
  let modalMode = "create"; // "create" | "edit"
  let editingSiteId = null;
  let isAdmin = false;

  function showSiteError(msg) {
    if (!siteFormError) return;
    if (!msg) {
      siteFormError.hidden = true;
      siteFormError.textContent = "";
    } else {
      siteFormError.hidden = false;
      siteFormError.textContent = msg;
    }
  }

  function renderSitePills() {
    if (!sitePillsBar) return;
    sitePillsBar.textContent = "";
    sitesCache.forEach((site) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `site-pill ${site.site_id === selectedSiteId ? "is-active" : ""}`;
      btn.setAttribute("aria-pressed", site.site_id === selectedSiteId ? "true" : "false");

      const dot = document.createElement("span");
      dot.className = `site-pill-src ${site.data_source === "MEASURED_FIELD" ? "is-measured" : ""}`;
      btn.appendChild(dot);

      const label = document.createElement("span");
      label.textContent = site.site_id;
      btn.appendChild(label);

      btn.addEventListener("click", () => {
        selectedSiteId = site.site_id;
        if (qrSiteSelect) qrSiteSelect.value = site.site_id;
        renderSitePills();
        renderQrCard();
      });
      sitePillsBar.appendChild(btn);
    });

    if (btnDeleteSite) {
      btnDeleteSite.disabled = sitesCache.length <= 1;
      btnDeleteSite.title = sitesCache.length <= 1
        ? "Cannot delete the last remaining PG/site"
        : `Delete ${selectedSiteId}`;
    }
    if (btnEditSite) {
      btnEditSite.disabled = sitesCache.length === 0;
    }
  }

  bindClearButton("btn-clear-log-site", logSiteInput);
  bindClearButton("btn-clear-log-source", logSourceTypeInput);

  function syncLogSiteFilterOptions() {
    if (!filterSiteSelect) return;
    const prev = filterSiteSelect.value;
    const seen = new Set();
    const names = [];
    sitesCache.forEach((s) => {
      if (s.site_id && !seen.has(s.site_id)) {
        seen.add(s.site_id);
        names.push(s.site_id);
      }
    });
    allLogsCache.forEach((row) => {
      if (row.site_id && !seen.has(row.site_id)) {
        seen.add(row.site_id);
        names.push(row.site_id);
      }
    });

    filterSiteSelect.textContent = "";
    const allOpt = document.createElement("option");
    allOpt.value = "";
    allOpt.textContent = "All Sites";
    filterSiteSelect.appendChild(allOpt);

    names.forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      filterSiteSelect.appendChild(opt);
    });

    if (prev && seen.has(prev)) filterSiteSelect.value = prev;
  }

  function syncSiteSelectors(preferredSiteId = "") {
    const resolvedPref = findMatchingSiteId(preferredSiteId, sitesCache);
    if (resolvedPref) {
      selectedSiteId = resolvedPref;
    } else if (!selectedSiteId || !sitesCache.some((s) => s.site_id === selectedSiteId)) {
      const fromHash = findMatchingSiteId(readSiteFromHash(), sitesCache);
      selectedSiteId = fromHash || sitesCache[0]?.site_id || "";
    }

    syncSelectOptions(qrSiteSelect, sitesCache, { preserveValue: false });
    if (qrSiteSelect && selectedSiteId) qrSiteSelect.value = selectedSiteId;

    syncSiteDatalist(sitesCache);
    syncLogSiteFilterOptions();
    renderSitePills();

    if (onSitesChanged) onSitesChanged(sitesCache);
  }

  function renderQrCard() {
    const siteInfo = sitesCache.find((s) => s.site_id === selectedSiteId) || sitesCache[0] || null;
    if (!siteInfo) {
      if (qrCardSite) qrCardSite.textContent = "No Site Selected";
      if (qrCardTds) qrCardTds.textContent = "-- mg/L";
      if (qrCardPh) qrCardPh.textContent = "-- pH";
      if (qrCardTank) qrCardTank.textContent = "--";
      if (qrCardNext) qrCardNext.textContent = "--";
      return;
    }
    selectedSiteId = siteInfo.site_id;

    // Strictly prefer genuine MEASURED_FIELD log for this site if present; never blend!
    const siteLogs = allLogsCache.filter((l) => l.site_id === selectedSiteId);
    const measuredLog = siteLogs.find((l) => l.data_source === "MEASURED_FIELD");

    const displayName = siteInfo.display_name || siteInfo.site_id;
    if (qrCardSite) qrCardSite.textContent = displayName;
    if (qrCardMeta) {
      qrCardMeta.textContent = `${siteInfo.area || "V.V. Puram"} · ${siteInfo.water_source || "Mixed"} · ${siteInfo.residents} residents`;
    }

    const useMeasuredLog = Boolean(measuredLog);
    const tdsVal = useMeasuredLog
      ? (measuredLog.post_tds != null ? measuredLog.post_tds : measuredLog.raw_tds)
      : (siteInfo.latest_post_tds != null ? siteInfo.latest_post_tds : siteInfo.latest_raw_tds);
    const phVal = useMeasuredLog
      ? (measuredLog.post_ph != null ? measuredLog.post_ph : measuredLog.raw_ph)
      : (siteInfo.latest_ph ?? 7.3);
    const activeSource = useMeasuredLog ? "MEASURED_FIELD" : (siteInfo.data_source || "SIMULATED_ESTIMATED");
    const isMeas = activeSource === "MEASURED_FIELD";

    if (qrCardTds) qrCardTds.textContent = `${Number(tdsVal).toFixed(0)} mg/L`;
    if (qrCardPh) qrCardPh.textContent = `${Number(phVal).toFixed(2)} pH`;
    if (qrCardSrcBadge) {
      qrCardSrcBadge.textContent = isMeas ? "MEASURED FIELD" : "SIMULATED / EST";
      qrCardSrcBadge.className = `badge qr-source-badge ${isMeas ? "is-measured" : "is-sim"}`;
    }

    if (qrCardMinBadge) {
      if (!useMeasuredLog && siteInfo.water_analysis) {
        const verdict = siteInfo.water_analysis.overall_verdict;
        if (verdict === "MINERAL_DEPLETED") {
          qrCardMinBadge.className = "badge badge-caution";
          qrCardMinBadge.textContent = "LOW MINERALS";
        } else if (verdict === "SAFE_BALANCED") {
          qrCardMinBadge.className = "badge badge-safe";
          qrCardMinBadge.textContent = "SAFE BALANCED";
        } else if (verdict === "UNSAFE") {
          qrCardMinBadge.className = "badge badge-unsafe";
          qrCardMinBadge.textContent = "ALERT / UNSAFE";
        } else {
          qrCardMinBadge.className = "badge badge-caution";
          qrCardMinBadge.textContent = "CAUTION";
        }
      } else if (tdsVal < 50) {
        qrCardMinBadge.className = "badge badge-caution";
        qrCardMinBadge.textContent = "LOW MINERALS";
      } else if (tdsVal > 2000 || phVal < 6.5 || phVal > 8.5) {
        qrCardMinBadge.className = "badge badge-unsafe";
        qrCardMinBadge.textContent = "ALERT / UNSAFE";
      } else if (tdsVal <= 500) {
        qrCardMinBadge.className = "badge badge-safe";
        qrCardMinBadge.textContent = "SAFE BALANCED";
      } else {
        qrCardMinBadge.className = "badge badge-caution";
        qrCardMinBadge.textContent = "CAUTION";
      }
    }

    if (qrCardTank) qrCardTank.textContent = siteInfo.last_tank_clean_date || "--";
    const comps = siteInfo.maintenance_estimate?.components || [];
    if (comps.length > 0 && qrCardNext) {
      const soonest = comps.reduce((min, cur) =>
        cur.days_remaining < min.days_remaining ? cur : min
      );
      qrCardNext.textContent = soonest.days_overdue > 0
        ? `DUE NOW (${soonest.component_key.replace("_", " ")})`
        : `In ${soonest.days_remaining}d (${soonest.component_key.replace("_", " ")})`;
    } else if (qrCardNext) {
      qrCardNext.textContent = "--";
    }

    const encodedSite = encodeURIComponent(selectedSiteId);
    const link = `${window.location.origin}/#/water-guide?site=${encodedSite}`;
    if (qrCardUrl) qrCardUrl.textContent = link;
    renderQrSvg(link, qrSvgBox);

    if (btnQrWhatsApp) {
      const soonestText = qrCardNext ? qrCardNext.textContent : "Check schedule";
      const verdictText = qrCardMinBadge ? qrCardMinBadge.textContent : "CHECK";
      const waMsg = [
        `HydroGuard B16 Water Status Update - ${displayName}`,
        `Source: ${siteInfo.water_source || "Mixed"} | Data Tag: ${activeSource}`,
        `Latest TDS: ${Number(tdsVal).toFixed(0)} mg/L | pH: ${Number(phVal).toFixed(2)} | Status: ${verdictText}`,
        `Last Tank Clean: ${siteInfo.last_tank_clean_date || "Not logged"} | Next Service: ${soonestText}`,
        `Live Guide & Status: ${link}`,
      ].join("\n");
      btnQrWhatsApp.setAttribute("href", buildWhatsAppUrl(waMsg));
    }
  }

  function populateTechPrintSheet() {
    if (!techSheetContainer) return;
    const siteInfo = sitesCache.find((s) => s.site_id === selectedSiteId) || sitesCache[0] || null;
    const siteLabel = siteInfo ? (siteInfo.display_name || siteInfo.site_id) : (selectedSiteId || "PG Drinking Water Dispenser");
    const waterSrc = siteInfo ? (siteInfo.water_source || "Mixed") : "Mixed";
    const encodedSite = encodeURIComponent(siteInfo ? siteInfo.site_id : siteLabel);
    const link = `${window.location.origin}/#/water-guide?site=${encodedSite}`;

    const mk = (tag, attrs = {}, children = []) => {
      const node = document.createElement(tag);
      Object.entries(attrs).forEach(([k, v]) => {
        if (k === "className") node.className = String(v);
        else if (k === "textContent") node.textContent = String(v);
        else if (v != null) node.setAttribute(k, String(v));
      });
      children.forEach((c) => {
        if (c == null) return;
        node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
      });
      return node;
    };

    techSheetContainer.textContent = "";

    const qrHolder = mk("div", { className: "tps-qr-box" });
    renderQrSvg(link, qrHolder);

    const header = mk("div", { className: "tps-header" }, [
      mk("div", { className: "tps-title-col" }, [
        mk("div", { className: "tps-eyebrow mono", textContent: "HYDROGUARD B16 · 1BCP308 · BIT BENGALURU" }),
        mk("h1", { className: "tps-title", textContent: "HydroGuard B16 — PG Drinking Water Transparency & Technician Service Log" }),
        mk("div", { className: "tps-meta" }, [
          mk("span", {}, [mk("strong", { textContent: "Site ID: " }), siteLabel]),
          mk("span", {}, [mk("strong", { textContent: "Water Source: " }), waterSrc]),
          mk("span", {}, [mk("strong", { textContent: "BIS IS 10500:2012 Targets: " }), "TDS 50–500 mg/L | pH 6.5–8.5 | Tank Clean: Every 90 Days"]),
        ]),
      ]),
      mk("div", { className: "tps-qr-col" }, [
        qrHolder,
        mk("div", { className: "tps-qr-caption", textContent: "Scan for Water Guide & Status" }),
        mk("div", { className: "tps-qr-caption-kn", textContent: "ನೀರಿನ ಮಾಹಿತಿಗಾಗಿ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ" }),
      ]),
    ]);

    const colHeaders = [
      "Date",
      "Service Done (Sediment / Carbon / RO / Tank)",
      "Raw TDS",
      "Output TDS",
      "pH",
      "Next Due Date",
      "Technician Name & Sign",
    ];
    const thead = mk("thead", {}, [
      mk("tr", {}, colHeaders.map((h) => mk("th", { textContent: h }))),
    ]);
    const tbody = mk("tbody");
    for (let i = 0; i < 12; i++) {
      tbody.appendChild(
        mk("tr", {}, colHeaders.map(() => mk("td", { className: "tps-blank-cell", textContent: "\u00A0" })))
      );
    }
    const table = mk("table", { className: "tps-table" }, [thead, tbody]);

    const footer = mk("div", { className: "tps-footer" }, [
      mk("span", { textContent: "1BCP308 Community Project · Batch B16 · Dept. of ECE (VLSI), BIT Bengaluru · Anonymised Public Hygiene Record" }),
      mk("span", { className: "mono", textContent: link }),
    ]);

    techSheetContainer.appendChild(header);
    techSheetContainer.appendChild(table);
    techSheetContainer.appendChild(footer);
  }

  function renderReports() {
    if (reportsBadge) {
      const openCount = allReportsCache.filter((r) => r.status === "OPEN").length;
      reportsBadge.textContent = `${openCount} open`;
      reportsBadge.className = `badge ${openCount > 0 ? "badge-caution" : "badge-safe"}`;
      reportsBadge.style.marginLeft = "6px";
    }
    if (!reportsTbody) return;
    reportsTbody.textContent = "";
    if (allReportsCache.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = isAdmin ? 6 : 5;
      td.className = "muted";
      td.textContent = "No crowd symptom reports logged yet.";
      tr.appendChild(td);
      reportsTbody.appendChild(tr);
      return;
    }

    allReportsCache.forEach((rep) => {
      const tr = document.createElement("tr");

      const tdSite = document.createElement("td");
      tdSite.style.fontWeight = "600";
      tdSite.textContent = rep.site_id;
      const srcSub = document.createElement("div");
      srcSub.className = "muted";
      srcSub.style.fontSize = "0.7rem";
      srcSub.textContent = rep.source_type;
      tdSite.appendChild(srcSub);

      const tdSym = document.createElement("td");
      const pillWrap = document.createElement("div");
      pillWrap.className = "row-gap";
      (rep.symptoms || []).forEach((s) => {
        const sp = document.createElement("span");
        sp.className = "symptom-tag";
        sp.textContent = s;
        pillWrap.appendChild(sp);
      });
      tdSym.appendChild(pillWrap);

      const tdNotes = document.createElement("td");
      tdNotes.className = "muted";
      tdNotes.textContent = rep.notes || "--";

      const tdStatus = document.createElement("td");
      const stBadge = document.createElement("span");
      const ack = rep.status === "ACKNOWLEDGED";
      stBadge.className = `badge ${ack ? "badge-safe" : "badge-caution"}`;
      stBadge.textContent = ack ? "ACKNOWLEDGED" : "OPEN";
      tdStatus.appendChild(stBadge);

      const tdTime = document.createElement("td");
      tdTime.className = "mono muted";
      tdTime.style.fontSize = "0.7rem";
      try {
        tdTime.textContent = new Date(rep.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
      } catch {
        tdTime.textContent = "--";
      }

      tr.appendChild(tdSite);
      tr.appendChild(tdSym);
      tr.appendChild(tdNotes);
      tr.appendChild(tdStatus);
      tr.appendChild(tdTime);

      if (isAdmin) {
        const tdAct = document.createElement("td");
        tdAct.className = "admin-only";
        const actWrap = document.createElement("div");
        actWrap.className = "row-gap";
        if (!ack) {
          const ackBtn = document.createElement("button");
          ackBtn.type = "button";
          ackBtn.className = "btn btn-sm";
          ackBtn.textContent = "Acknowledge";
          ackBtn.addEventListener("click", async () => {
            try {
              await api.verifyReport(rep.id);
              toast(`Acknowledged report #${rep.id}.`, "success");
              await refreshReports();
            } catch (err) {
              toast(`Verify failed: ${err.message}`, "error");
            }
          });
          actWrap.appendChild(ackBtn);
        }
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-sm btn-danger";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
          try {
            await api.deleteReport(rep.id);
            toast(`Deleted report #${rep.id}.`, "success");
            await refreshReports();
          } catch (err) {
            toast(`Delete failed: ${err.message}`, "error");
          }
        });
        actWrap.appendChild(delBtn);
        tdAct.appendChild(actWrap);
        tr.appendChild(tdAct);
      }
      reportsTbody.appendChild(tr);
    });
  }

  async function refreshReports() {
    try {
      const res = await api.getReports();
      allReportsCache = res.reports || [];
      renderReports();
    } catch {
      // Keep portal usable even if reports call fails
    }
  }

  function renderLogs(res) {
    const m = res.measured_field_summary;
    const s = res.simulated_estimated_summary;

    if (sumMeasCount) sumMeasCount.textContent = `${m.count} logs`;
    if (sumMeasStats) {
      sumMeasStats.textContent = m.count > 0
        ? `Avg Raw TDS: ${m.avg_raw_tds} mg/L · Avg pH: ${m.avg_raw_ph}`
        : "No field measurements logged yet.";
    }
    if (sumSimCount) sumSimCount.textContent = `${s.count} logs`;
    if (sumSimStats) {
      sumSimStats.textContent = s.count > 0
        ? `Avg Raw TDS: ${s.avg_raw_tds} mg/L · Avg pH: ${s.avg_raw_ph}`
        : "No simulated preset logs.";
    }

    if (!tbody) return;
    tbody.textContent = "";
    const rows = res.logs || [];
    if (rows.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = isAdmin ? 7 : 6;
      td.className = "muted";
      td.textContent = "No records match the current source filter.";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    rows.forEach((row) => {
      const tr = document.createElement("tr");

      const tdSite = document.createElement("td");
      tdSite.style.fontWeight = "600";
      tdSite.textContent = row.site_id;
      const subSrc = document.createElement("div");
      subSrc.className = "muted";
      subSrc.style.fontSize = "0.7rem";
      subSrc.textContent = row.source_type;
      tdSite.appendChild(subSrc);

      const tdTag = document.createElement("td");
      const tagWrap = document.createElement("div");
      tagWrap.className = "tier-stack";
      const badge = document.createElement("span");
      const isMeas = row.data_source === "MEASURED_FIELD";
      badge.className = `badge ${isMeas ? "badge-measured" : "badge-sim"}`;
      badge.textContent = isMeas ? "MEASURED" : "SIMULATED";
      tagWrap.appendChild(badge);
      if (isMeas) {
        const tierBadge = document.createElement("span");
        const isTeam = row.verification_tier === "TEAM_VERIFIED";
        tierBadge.className = `tier-pill ${isTeam ? "is-team" : "is-resident"}`;
        tierBadge.textContent = isTeam ? "Team Verified" : "Resident Logged";
        tagWrap.appendChild(tierBadge);
      }
      tdTag.appendChild(tagWrap);

      const tdTds = document.createElement("td");
      tdTds.className = "mono";
      tdTds.textContent = `${row.raw_tds} / ${row.post_tds != null ? row.post_tds : "--"} mg/L`;

      const tdPh = document.createElement("td");
      tdPh.className = "mono";
      tdPh.textContent = `${row.raw_ph} / ${row.post_ph != null ? row.post_ph : "--"}`;

      const tdTurb = document.createElement("td");
      tdTurb.className = "mono";
      tdTurb.textContent = `${row.turbidity} NTU`;

      const tdNotes = document.createElement("td");
      tdNotes.className = "muted";
      tdNotes.textContent = row.notes || "--";

      tr.appendChild(tdSite);
      tr.appendChild(tdTag);
      tr.appendChild(tdTds);
      tr.appendChild(tdPh);
      tr.appendChild(tdTurb);
      tr.appendChild(tdNotes);

      if (isAdmin) {
        const tdAct = document.createElement("td");
        tdAct.className = "admin-only";
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-sm btn-danger";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
          if (!isAdmin) return;
          try {
            await api.deleteLog(row.id);
            toast(`Deleted log #${row.id}.`, "success");
            await refresh();
          } catch (err) {
            toast(`Delete failed: ${err.message}`, "error");
          }
        });
        tdAct.appendChild(delBtn);
        tr.appendChild(tdAct);
      }
      tbody.appendChild(tr);
    });
  }

  async function refresh(preferredSiteId = "") {
    const filterSource = filterSelect ? filterSelect.value : "";
    const filterSite = filterSiteSelect ? filterSiteSelect.value : "";
    try {
      const [allRes, filteredRes, sitesRes, reportsRes] = await Promise.all([
        api.getLogs(),
        (filterSource || filterSite)
          ? api.getLogs({ siteId: filterSite, dataSource: filterSource })
          : Promise.resolve(null),
        api.getSites(),
        api.getReports().catch(() => ({ reports: [] })),
      ]);
      allLogsCache = allRes.logs || [];
      allReportsCache = reportsRes.reports || [];
      sitesCache = sitesRes.sites || [];
      lastFilteredResponse = filteredRes || allRes;
      syncSiteSelectors(preferredSiteId);
      renderLogs(lastFilteredResponse);
      renderReports();
      renderQrCard();
    } catch (err) {
      toast(`Failed to load PG portal data: ${err.message}`, "error");
    }
  }

  // Open Add / Edit PG modal (Admin-only guard)
  function openCreateModal() {
    if (!isAdmin) return;
    modalMode = "create";
    editingSiteId = null;
    const suggested = suggestNextPgId(sitesCache);
    if (siteModalTitle) siteModalTitle.textContent = "Add New PG / Site";
    if (btnSaveSite) btnSaveSite.textContent = "Create PG Site";
    showSiteError("");
    if (fId) { fId.value = suggested; fId.readOnly = false; fId.disabled = false; }
    if (fIdHint) fIdHint.textContent = "Auto-suggested next ID. Keep anonymised (no real names or phone numbers).";
    if (fName) fName.value = suggested;
    if (fArea) fArea.value = "V.V. Puram";
    if (fWaterSrc) fWaterSrc.value = "Borewell";
    if (fDataSrc) fDataSrc.value = "SIMULATED_ESTIMATED";
    if (fResidents) fResidents.value = "35";
    if (fLppd) fLppd.value = "3.5";
    if (fTurb) fTurb.value = "1.2";
    if (fRawTds) fRawTds.value = "650";
    if (fPostTds) fPostTds.value = "110";
    if (fPh) fPh.value = "7.30";
    if (fSedDate) fSedDate.value = isoDaysAgo(25);
    if (fCarbDate) fCarbDate.value = isoDaysAgo(45);
    if (fRoDate) fRoDate.value = isoDaysAgo(90);
    if (fTankDate) fTankDate.value = isoDaysAgo(20);
    if (fNotes) fNotes.value = "";
    if (siteModal) siteModal.hidden = false;
    window.setTimeout(() => { if (fId) fId.focus(); }, 20);
  }

  function openEditModal() {
    if (!isAdmin) return;
    const site = sitesCache.find((s) => s.site_id === selectedSiteId);
    if (!site) return;
    modalMode = "edit";
    editingSiteId = site.site_id;
    if (siteModalTitle) siteModalTitle.textContent = `Edit PG / Site — ${site.site_id}`;
    if (btnSaveSite) btnSaveSite.textContent = "Save Changes";
    showSiteError("");
    if (fId) { fId.value = site.site_id; fId.readOnly = true; fId.disabled = true; }
    if (fIdHint) fIdHint.textContent = "Site ID is locked after creation to preserve linked Field Test Logbook records.";
    if (fName) fName.value = site.display_name || site.site_id;
    if (fArea) fArea.value = site.area || "V.V. Puram";
    if (fWaterSrc) fWaterSrc.value = site.water_source || "Mixed";
    if (fDataSrc) fDataSrc.value = site.data_source || "SIMULATED_ESTIMATED";
    if (fResidents) fResidents.value = String(site.residents ?? 40);
    if (fLppd) fLppd.value = String(site.liters_per_person_day ?? 3.5);
    if (fTurb) fTurb.value = String(site.latest_turbidity ?? site.turbidity ?? 1.0);
    if (fRawTds) fRawTds.value = String(site.latest_raw_tds ?? site.input_tds ?? 500);
    if (fPostTds) fPostTds.value = String(site.latest_post_tds ?? site.latest_raw_tds ?? 120);
    if (fPh) fPh.value = String(site.latest_ph ?? 7.3);
    if (fSedDate) fSedDate.value = site.last_sediment_date || isoDaysAgo(30);
    if (fCarbDate) fCarbDate.value = site.last_carbon_date || isoDaysAgo(60);
    if (fRoDate) fRoDate.value = site.last_ro_date || isoDaysAgo(120);
    if (fTankDate) fTankDate.value = site.last_tank_clean_date || isoDaysAgo(30);
    if (fNotes) fNotes.value = site.notes || "";
    if (siteModal) siteModal.hidden = false;
    window.setTimeout(() => { if (fName) fName.focus(); }, 20);
  }

  function closeSiteModal() {
    if (siteModal) siteModal.hidden = true;
    showSiteError("");
  }

  if (btnAddSite) btnAddSite.addEventListener("click", openCreateModal);
  if (btnEditSite) btnEditSite.addEventListener("click", openEditModal);
  if (btnCloseSiteModal) btnCloseSiteModal.addEventListener("click", closeSiteModal);
  if (btnCancelSiteModal) btnCancelSiteModal.addEventListener("click", closeSiteModal);
  if (siteModal) {
    siteModal.addEventListener("click", (e) => {
      if (e.target === siteModal) closeSiteModal();
    });
  }

  if (siteForm) {
    siteForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      showSiteError("");

      const siteId = (fId?.value || "").trim();
      const displayName = (fName?.value || "").trim() || siteId;
      const area = (fArea?.value || "").trim();
      const parseStrict = (el) => {
        const raw = (el?.value ?? "").trim();
        return raw === "" ? NaN : Number(raw);
      };
      const residentsNum = parseStrict(fResidents);
      const lppdNum = parseStrict(fLppd);
      const rawTdsNum = parseStrict(fRawTds);
      const postTdsNum = parseStrict(fPostTds);
      const phNum = parseStrict(fPh);
      const turbNum = parseStrict(fTurb);

      if (modalMode === "create") {
        if (siteId.length < 2 || siteId.length > 64) {
          showSiteError("Site ID must be between 2 and 64 characters.");
          return;
        }
        if (siteId.includes("@") || /\d{10,}/.test(siteId.replace(/[\s\-()+]/g, ""))) {
          showSiteError("Use an anonymised ID only (no email addresses or phone numbers).");
          return;
        }
      }
      if (!area) {
        showSiteError("Area is required.");
        return;
      }
      if (!Number.isFinite(residentsNum) || residentsNum < 1 || residentsNum > 2000) {
        showSiteError("Residents must be between 1 and 2000.");
        return;
      }
      if (!Number.isFinite(lppdNum) || lppdNum <= 0 || lppdNum > 50) {
        showSiteError("Intake (L/person/day) must be between 0.1 and 50.");
        return;
      }
      if (!Number.isFinite(rawTdsNum) || rawTdsNum < 0 || rawTdsNum > 10000) {
        showSiteError("Latest Raw TDS must be between 0 and 10000 mg/L.");
        return;
      }
      if (!Number.isFinite(postTdsNum) || postTdsNum < 0 || postTdsNum > 10000) {
        showSiteError("Latest Post-Filter TDS must be between 0 and 10000 mg/L.");
        return;
      }
      if (!Number.isFinite(phNum) || phNum < 0 || phNum > 14) {
        showSiteError("Latest pH must be between 0 and 14.");
        return;
      }
      if (!Number.isFinite(turbNum) || turbNum < 0 || turbNum > 200) {
        showSiteError("Latest Turbidity must be between 0 and 200 NTU.");
        return;
      }
      if (!fSedDate?.value || !fCarbDate?.value || !fRoDate?.value || !fTankDate?.value) {
        showSiteError("All four last-maintenance dates are required.");
        return;
      }

      const body = {
        display_name: displayName,
        area,
        water_source: fWaterSrc?.value || "Mixed",
        data_source: fDataSrc?.value || "SIMULATED_ESTIMATED",
        residents: Math.round(residentsNum),
        liters_per_person_day: lppdNum,
        latest_raw_tds: rawTdsNum,
        latest_post_tds: postTdsNum,
        latest_ph: phNum,
        latest_turbidity: turbNum,
        last_sediment_date: fSedDate.value,
        last_carbon_date: fCarbDate.value,
        last_ro_date: fRoDate.value,
        last_tank_clean_date: fTankDate.value,
        notes: (fNotes?.value || "").trim(),
      };

      if (btnSaveSite) btnSaveSite.disabled = true;
      try {
        if (modalMode === "create") {
          const created = await api.createSite({ site_id: siteId, ...body });
          closeSiteModal();
          toast(`Added new site: ${created.site_id}`, "success");
          await refresh(created.site_id);
        } else {
          const updated = await api.updateSite(editingSiteId, body);
          closeSiteModal();
          toast(`Updated site: ${updated.site_id}`, "success");
          await refresh(updated.site_id);
        }
      } catch (err) {
        showSiteError(err.message || "Failed to save PG site.");
      } finally {
        if (btnSaveSite) btnSaveSite.disabled = false;
      }
    });
  }

  // Delete confirmation modal (Admin-only guard)
  function openDeleteModal() {
    if (!isAdmin) return;
    if (!selectedSiteId || sitesCache.length <= 1) {
      toast("Cannot delete the last remaining PG/site.", "error");
      return;
    }
    if (deleteSiteName) deleteSiteName.textContent = selectedSiteId;
    if (deleteModal) deleteModal.hidden = false;
  }
  function closeDeleteModal() {
    if (deleteModal) deleteModal.hidden = true;
  }
  if (btnDeleteSite) btnDeleteSite.addEventListener("click", openDeleteModal);
  if (btnCloseDeleteModal) btnCloseDeleteModal.addEventListener("click", closeDeleteModal);
  if (btnCancelDeleteSite) btnCancelDeleteSite.addEventListener("click", closeDeleteModal);
  if (deleteModal) {
    deleteModal.addEventListener("click", (e) => {
      if (e.target === deleteModal) closeDeleteModal();
    });
  }
  if (btnConfirmDeleteSite) {
    btnConfirmDeleteSite.addEventListener("click", async () => {
      if (!selectedSiteId) return;
      btnConfirmDeleteSite.disabled = true;
      try {
        const res = await api.deleteSite(selectedSiteId);
        closeDeleteModal();
        toast(`Deleted site: ${res.site_id}`, "success");
        selectedSiteId = "";
        await refresh();
      } catch (err) {
        closeDeleteModal();
        toast(`Delete failed: ${err.message}`, "error");
      } finally {
        btnConfirmDeleteSite.disabled = false;
      }
    });
  }

  // Sync deep-linked ?site=... when navigating via QR URL
  window.addEventListener("hashchange", () => {
    const deepSite = findMatchingSiteId(readSiteFromHash(), sitesCache);
    if (deepSite && deepSite !== selectedSiteId) {
      selectedSiteId = deepSite;
      if (qrSiteSelect) qrSiteSelect.value = deepSite;
      renderSitePills();
      renderQrCard();
    }
  });

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const siteIdVal = (logSiteInput?.value || "").trim();
      const sourceTypeVal = (logSourceTypeInput?.value || "").trim();
      if (!siteIdVal) {
        toast("Please select or type a Site / Location.", "error");
        if (logSiteInput) logSiteInput.focus();
        return;
      }
      if (siteIdVal.length > 80) {
        toast("Site / Location must be 80 characters or fewer.", "error");
        return;
      }
      if (siteIdVal.includes("@") || /\d{10,}/.test(siteIdVal.replace(/[\s\-()+]/g, ""))) {
        toast("Use a location label only (no email addresses or phone numbers).", "error");
        return;
      }
      if (!sourceTypeVal) {
        toast("Please select or type a Water Source Type.", "error");
        if (logSourceTypeInput) logSourceTypeInput.focus();
        return;
      }
      if (sourceTypeVal.length > 60) {
        toast("Water Source Type must be 60 characters or fewer.", "error");
        return;
      }

      const rawTdsStr = document.getElementById("log-raw-tds").value.trim();
      const rawPhStr = document.getElementById("log-raw-ph").value.trim();
      const postTdsRaw = document.getElementById("log-post-tds").value.trim();
      const postPhRaw = document.getElementById("log-post-ph").value.trim();
      const turbStr = document.getElementById("log-turb").value.trim();
      const hardStr = document.getElementById("log-hardness").value.trim();
      const rawTds = rawTdsStr === "" ? NaN : Number(rawTdsStr);
      const rawPh = rawPhStr === "" ? NaN : Number(rawPhStr);
      const postTds = postTdsRaw === "" ? null : Number(postTdsRaw);
      const postPh = postPhRaw === "" ? null : Number(postPhRaw);
      const turb = turbStr === "" ? NaN : Number(turbStr);
      const hard = hardStr === "" ? NaN : Number(hardStr);

      if (!Number.isFinite(rawTds) || rawTds < 0 || rawTds > 10000) {
        toast("Raw TDS must be a number between 0 and 10000 mg/L.", "error");
        return;
      }
      if (!Number.isFinite(rawPh) || rawPh < 0 || rawPh > 14) {
        toast("Raw pH must be a number between 0 and 14.", "error");
        return;
      }
      if (postTds !== null && (!Number.isFinite(postTds) || postTds < 0 || postTds > 10000)) {
        toast("Post-Filter TDS must be between 0 and 10000 mg/L.", "error");
        return;
      }
      if (postPh !== null && (!Number.isFinite(postPh) || postPh < 0 || postPh > 14)) {
        toast("Post-Filter pH must be between 0 and 14.", "error");
        return;
      }
      if (!Number.isFinite(turb) || turb < 0 || turb > 200) {
        toast("Turbidity must be between 0 and 200 NTU.", "error");
        return;
      }
      if (!Number.isFinite(hard) || hard < 0 || hard > 5000) {
        toast("Hardness must be between 0 and 5000 mg/L.", "error");
        return;
      }

      const payload = {
        site_id: siteIdVal,
        data_source: document.getElementById("log-data-source").value,
        source_type: sourceTypeVal,
        raw_tds: rawTds,
        post_tds: postTds,
        raw_ph: rawPh,
        post_ph: postPh,
        turbidity: turb,
        hardness: hard,
        chlorine: 0.2,
        notes: document.getElementById("log-notes").value.trim(),
      };
      try {
        const saved = await api.createLog(payload);
        document.getElementById("log-notes").value = "";
        await refresh(saved.site_id);
        if (onSampleSubmitted) {
          await onSampleSubmitted({
            site_id: saved.site_id,
            source_type: saved.source_type,
            raw_tds: saved.raw_tds,
            post_tds: saved.post_tds,
            raw_ph: saved.raw_ph,
            post_ph: saved.post_ph,
            turbidity: saved.turbidity,
            hardness: saved.hardness,
            chlorine: saved.chlorine,
            temp_c: 25.0,
            data_source: saved.data_source,
            savedLog: saved,
          });
        } else {
          toast(`Saved ${saved.data_source} reading #${saved.id} for ${saved.site_id}.`, "success");
        }
      } catch (err) {
        toast(`Failed to save reading: ${err.message}`, "error");
      }
    });
  }

  if (filterSiteSelect) filterSiteSelect.addEventListener("change", () => refresh());
  if (filterSelect) filterSelect.addEventListener("change", () => refresh());
  if (qrSiteSelect) {
    qrSiteSelect.addEventListener("change", () => {
      selectedSiteId = qrSiteSelect.value;
      renderSitePills();
      renderQrCard();
    });
  }

  if (btnCsv) {
    btnCsv.addEventListener("click", () => {
      const headers = [
        "id", "timestamp", "site_id", "data_source", "source_type",
        "raw_tds", "post_tds", "raw_ph", "post_ph", "turbidity", "hardness", "chlorine", "notes",
      ];
      const lines = [headers.join(",")];
      allLogsCache.forEach((r) => {
        lines.push(headers.map((h) => csvEscape(r[h])).join(","));
      });
      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hydroguard_b16_field_logs.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast(`Exported ${allLogsCache.length} rows to CSV (sources separated).`, "success");
    });
  }

  if (portalTabLogs && portalTabReports && portalPanelLogs && portalPanelReports) {
    const switchPortalTab = (showReports) => {
      portalTabLogs.classList.toggle("is-active", !showReports);
      portalTabLogs.setAttribute("aria-selected", !showReports ? "true" : "false");
      portalTabReports.classList.toggle("is-active", showReports);
      portalTabReports.setAttribute("aria-selected", showReports ? "true" : "false");
      portalPanelLogs.hidden = showReports;
      portalPanelReports.hidden = !showReports;
      if (showReports) refreshReports();
    };
    portalTabLogs.addEventListener("click", () => switchPortalTab(false));
    portalTabReports.addEventListener("click", () => switchPortalTab(true));
  }

  if (btnPrint) {
    btnPrint.addEventListener("click", () => {
      document.body.classList.remove("printing-tech-sheet");
      window.print();
    });
  }

  if (btnPrintTechSheet) {
    btnPrintTechSheet.addEventListener("click", () => {
      populateTechPrintSheet();
      document.body.classList.add("printing-tech-sheet");
      const cleanup = () => {
        document.body.classList.remove("printing-tech-sheet");
        window.removeEventListener("afterprint", cleanup);
      };
      window.addEventListener("afterprint", cleanup);
      window.print();
    });
  }

  function setAdminMode(nextAdmin) {
    isAdmin = Boolean(nextAdmin);
    if (!isAdmin) {
      closeSiteModal();
      closeDeleteModal();
    }
    if (lastFilteredResponse) {
      renderLogs(lastFilteredResponse);
    }
    renderReports();
  }

  return { refresh, refreshReports, setAdminMode };
}

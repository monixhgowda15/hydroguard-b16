/**
 * HydroGuard B16 — Water & Nutrients Educational Guide (#/water-guide)
 * Plain-English guide to essential dissolved minerals, BIS IS 10500:2012 parameters,
 * RO myth checks, and filtration stage mapping for PG residents, guests, and faculty.
 *
 * Zero extra WebSocket connections: receives already-fetched telemetry packets from app.js.
 * Strict 1BCP308 compliance: mirrors packet.data_source directly, never blends sources.
 */

import { api } from "./api.js";
import { I18N, getLang } from "./i18n_kn.js";

const SVG_NS = "http://www.w3.org/2000/svg";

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

function sup(text) {
  return el("sup", { textContent: text });
}

function sub(text) {
  return el("sub", { textContent: text });
}

function createIcon(pathDefs, { size = 18 } = {}) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  pathDefs.forEach(([tag, attrs]) => {
    const child = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => child.setAttribute(k, String(v)));
    svg.appendChild(child);
  });
  return svg;
}

// ---------------------------------------------------------------------------
// Section B: Essential Minerals ("Nutrients") in Drinking Water
// ---------------------------------------------------------------------------

const ESSENTIAL_MINERALS = [
  {
    key: "calcium",
    symbolLabel: () => ["Ca", sup("2+")],
    title: "Calcium",
    subtitle: "Calcium Ions",
    icon: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M12 8v8M8 12h8" }]],
    bodyRole: "Supports bone and dental strength, muscle contraction, and normal cardiovascular signaling.",
    waterRole: "Contributes to natural crisp taste and protective mineral balance; excessive levels cause white hardness scaling in kettles and RO membranes.",
    contextTag: "BIS acceptable <= 75 mg/L (permissible 200 mg/L)",
    tone: "teal",
  },
  {
    key: "magnesium",
    symbolLabel: () => ["Mg", sup("2+")],
    title: "Magnesium",
    subtitle: "Magnesium Ions",
    icon: [["path", { d: "M13 2L3 14h9l-1 8 10-12h-9l1-8z" }]],
    bodyRole: "Essential for over 300 enzyme reactions, nerve stability, energy metabolism, and heart rhythm.",
    waterRole: "Gives drinking water a fresh, clean mouthfeel; deficiency in demineralized water contributes to flat taste.",
    contextTag: "BIS acceptable <= 30 mg/L (permissible 100 mg/L)",
    tone: "teal",
  },
  {
    key: "bicarbonates",
    symbolLabel: () => ["HCO", sub("3"), sup("-")],
    title: "Bicarbonates",
    subtitle: "Natural pH Buffer",
    icon: [["path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }], ["path", { d: "m9 12 2 2 4-4" }]],
    bodyRole: "Aids natural acid-base balance and mild digestive comfort.",
    waterRole: "Acts as water's natural pH buffer—keeping pH stable in the healthy 6.5–8.5 band and preventing acidic pipe corrosion.",
    contextTag: "Buffers pH inside BIS 6.5 – 8.5 safe band",
    tone: "safe",
  },
  {
    key: "sodium_potassium",
    symbolLabel: () => ["Na", sup("+"), " / K", sup("+")],
    title: "Trace Sodium & Potassium",
    subtitle: "Electrolyte Balance",
    icon: [["path", { d: "M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" }]],
    bodyRole: "Regulate cellular hydration, nerve impulses, and fluid balance.",
    waterRole: "Beneficial in small natural trace amounts; overly high sodium (often from saline borewells or salt-based softeners) makes water taste salty and is discouraged for hypertension.",
    contextTag: "Trace natural amounts ideal; avoid salty excess",
    tone: "caution",
  },
  {
    key: "fluoride",
    symbolLabel: () => ["F", sup("-")],
    title: "Trace Fluoride",
    subtitle: "Enamel Balance Mineral",
    icon: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M9 12h6M12 9v6" }]],
    bodyRole: "Strengthens tooth enamel and prevents cavities at low trace levels (~0.5–1.0 mg/L).",
    waterRole: "A classic \"balance\" mineral—beneficial in trace amounts, but excess (> 1.5 mg/L) risks dental and skeletal fluorosis. Educational context (not directly probed by the Arduino node).",
    contextTag: "BIS acceptable <= 1.0 mg/L (permissible 1.5 mg/L)",
    tone: "caution",
  },
];

// ---------------------------------------------------------------------------
// RO & Myth Check Panel (3 concise everyday clarifications)
// ---------------------------------------------------------------------------

const MYTH_CHECKS = [
  {
    myth: "Zero or 20 mg/L TDS RO water is always the purest and healthiest.",
    fact: "Ultra-low TDS (< 50 mg/L) strips away natural Calcium, Magnesium, and Bicarbonates. It can taste flat, drift slightly acidic (pH < 6.5), and misses balanced electrolyte nutrition. Aim for 50–300 mg/L.",
    tag: "TDS MYTH",
  },
  {
    myth: "Boiling high-TDS borewell water lowers its TDS and hardness.",
    fact: "Boiling kills bacteria and viruses, but dissolved salts do not evaporate—water turns to steam and leaves salts behind, slightly increasing TDS. Only RO desalination lowers dissolved TDS.",
    tag: "HARDNESS MYTH",
  },
  {
    myth: "A UV-C purifier sterilizes water equally well even if it looks cloudy.",
    fact: "Suspended silt, clay, and rust above 5.0 NTU act like physical shields that block UV-C rays from reaching microbes. Always run cloudy water through a 5 µm sediment filter first.",
    tag: "UV-C MYTH",
  },
];

// ---------------------------------------------------------------------------
// Section C: 6 Monitored Parameters (Exact BIS IS 10500:2012 + DS18B20 Match)
// ---------------------------------------------------------------------------

const PARAMETER_GUIDES = [
  {
    key: "tds",
    name: "TDS — Total Dissolved Solids",
    unit: "mg/L",
    decimals: 1,
    definition: "Total amount of dissolved minerals (Calcium, Magnesium, Bicarbonates) and salts in your water.",
    probeTag: "Gravity Analog TDS Probe (A0) / Handheld TDS Meter",
    note: "High TDS does not tell you which specific salts are present, but signals heavy borewell/tanker mineral load; ultra-low TDS signals stripped essential minerals.",
    zones: [
      { label: "< 50", name: "Over-Purified", min: 0, max: 50, widthPct: 14, color: "caution" },
      { label: "50–300", name: "Optimal", min: 50, max: 300, widthPct: 24, color: "safe" },
      { label: "301–500", name: "Acceptable", min: 300, max: 500, widthPct: 18, color: "accent" },
      { label: "501–2000", name: "Permissible High", min: 500, max: 2000, widthPct: 28, color: "caution" },
      { label: "> 2000", name: "Unsafe", min: 2000, max: 2500, widthPct: 16, color: "unsafe" },
    ],
    tooLow: "< 50 mg/L — Over-purified RO output. Beneficial Ca/Mg minerals stripped too low; flat taste and mildly acidic drift risk.",
    ideal: "50–300 mg/L (optimal balanced) · up to 500 mg/L BIS acceptable. Crisp natural taste with healthy dissolved minerals.",
    tooHigh: "501–2000 mg/L permissible only if no alternate source (RO recommended); > 2000 mg/L unsafe for direct drinking.",
    classifyStatus(v) {
      if (v < 50) return { label: "OVER-PURIFIED", cls: "badge-caution" };
      if (v <= 300) return { label: "OPTIMAL", cls: "badge-safe" };
      if (v <= 500) return { label: "ACCEPTABLE", cls: "badge-safe" };
      if (v <= 2000) return { label: "PERMISSIBLE HIGH", cls: "badge-caution" };
      return { label: "UNSAFE", cls: "badge-unsafe" };
    },
  },
  {
    key: "ph",
    name: "pH — Acidity vs. Alkalinity",
    unit: "pH",
    decimals: 2,
    definition: "How acidic (< 7), neutral (7), or alkaline (> 7) the water is on a 0–14 scale.",
    probeTag: "Analog pH Module (A1) / Handheld pH Meter",
    note: "BIS IS 10500:2012 permits no relaxation outside 6.5–8.5 because extreme pH affects taste, plumbing safety, and disinfection.",
    zones: [
      { label: "< 6.5", name: "Acidic (Unsafe)", min: 4.5, max: 6.5, widthPct: 30, color: "unsafe" },
      { label: "6.5–8.5", name: "BIS Safe Band", min: 6.5, max: 8.5, widthPct: 40, color: "safe" },
      { label: "> 8.5", name: "Alkaline (Unsafe)", min: 8.5, max: 10.5, widthPct: 30, color: "unsafe" },
    ],
    tooLow: "< 6.5 — Acidic water. Metallic or sour taste; can slowly corrode metal pipes and leach trace metals into water.",
    ideal: "6.5–8.5 — BIS safe band (6.8–7.8 feels freshest). Balanced chemistry and comfortable on teeth, pipes, and stomach.",
    tooHigh: "> 8.5 — Too alkaline. Bitter or soapy taste, heavy mineral scaling, and reduced chlorine disinfection effectiveness.",
    classifyStatus(v) {
      if (v < 6.5) return { label: "ACIDIC (UNSAFE)", cls: "badge-unsafe" };
      if (v > 8.5) return { label: "ALKALINE (UNSAFE)", cls: "badge-unsafe" };
      return { label: "SAFE BAND", cls: "badge-safe" };
    },
  },
  {
    key: "turbidity",
    name: "Turbidity — Water Cloudiness",
    unit: "NTU",
    decimals: 2,
    definition: "Suspended silt, clay, rust, or organic particles floating in water and scattering light.",
    probeTag: "Optical Turbidity Sensor (A2)",
    note: "Beyond looking dirty, suspended particles act like physical shields that block UV-C light, making UV sterilizers ineffective when turbidity exceeds 5 NTU.",
    zones: [
      { label: "<= 1.0", name: "Acceptable", min: 0, max: 1.0, widthPct: 28, color: "safe" },
      { label: "1.01–5.0", name: "Permissible", min: 1.0, max: 5.0, widthPct: 38, color: "caution" },
      { label: "> 5.0", name: "Unsafe", min: 5.0, max: 10.0, widthPct: 34, color: "unsafe" },
    ],
    tooLow: "Near 0 NTU is ideal—there is no downside to crystal-clear drinking water.",
    ideal: "<= 1.0 NTU — Crystal clear BIS acceptable range; UV-C light penetrates cleanly for effective sterilization.",
    tooHigh: "1.01–5.0 NTU noticeable haze (sediment filter recommended); > 5.0 NTU unsafe—shields microbes and fouls RO membranes.",
    classifyStatus(v) {
      if (v <= 1.0) return { label: "ACCEPTABLE", cls: "badge-safe" };
      if (v <= 5.0) return { label: "PERMISSIBLE", cls: "badge-caution" };
      return { label: "UNSAFE", cls: "badge-unsafe" };
    },
  },
  {
    key: "hardness",
    name: "Total Hardness — as CaCO3",
    unit: "mg/L",
    decimals: 1,
    hasSubFormula: true,
    definition: "Combined concentration of dissolved Calcium and Magnesium salts in the water.",
    probeTag: "Titration / Source Context Estimate (Non-A0/A1 Input)",
    note: "Moderate hardness supplies useful dietary minerals, while very hard borewell water leaves chalky white scale in kettles and clogs RO membranes early.",
    zones: [
      { label: "<= 200", name: "Acceptable", min: 0, max: 200, widthPct: 32, color: "safe" },
      { label: "201–600", name: "Permissible", min: 200, max: 600, widthPct: 40, color: "caution" },
      { label: "> 600", name: "Unsafe", min: 600, max: 1000, widthPct: 28, color: "unsafe" },
    ],
    tooLow: "Very soft water (< 30 mg/L) often pairs with low-TDS RO water and contributes fewer dietary Calcium/Magnesium ions.",
    ideal: "<= 200 mg/L as CaCO3 — BIS acceptable range; balanced mineral feel with minimal kettle or tap scaling.",
    tooHigh: "201–600 mg/L leaves white deposits and reduces soap lather; > 600 mg/L unsafe with heavy scaling and early RO fouling.",
    classifyStatus(v) {
      if (v <= 200) return { label: "ACCEPTABLE", cls: "badge-safe" };
      if (v <= 600) return { label: "PERMISSIBLE", cls: "badge-caution" };
      return { label: "UNSAFE", cls: "badge-unsafe" };
    },
  },
  {
    key: "chlorine",
    name: "Free Residual Chlorine",
    unit: "mg/L",
    decimals: 2,
    definition: "Small protective amount of active chlorine left after municipal water treatment.",
    probeTag: "Colorimetric Test Strip / Source Context Input",
    note: "Municipal Cauvery water keeps a tiny residual so bacteria do not regrow while traveling through pipes and overhead PG tanks.",
    zones: [
      { label: "< 0.2", name: "Low Residual Risk", min: 0, max: 0.2, widthPct: 28, color: "caution" },
      { label: "0.2–1.0", name: "Safe Disinfected", min: 0.2, max: 1.0, widthPct: 44, color: "safe" },
      { label: "> 1.0", name: "Excess Chlorine", min: 1.0, max: 2.0, widthPct: 28, color: "unsafe" },
    ],
    tooLow: "< 0.2 mg/L — Limited protection against bacteria regrowing in overhead tanks or long pipelines (use UV-C at the tap).",
    ideal: "0.2–1.0 mg/L — Safe disinfected residual keeping stored municipal water protected without overpowering taste.",
    tooHigh: "> 1.0 mg/L — Harsh chemical smell and taste; easily removed by an Activated Carbon (GAC/CTO) filter stage.",
    classifyStatus(v) {
      if (v < 0.2) return { label: "LOW RESIDUAL", cls: "badge-caution" };
      if (v <= 1.0) return { label: "DISINFECTED", cls: "badge-safe" };
      return { label: "EXCESS", cls: "badge-unsafe" };
    },
  },
  {
    key: "temp_c",
    name: "Water Temperature",
    unit: "°C",
    decimals: 1,
    definition: "Thermal state of the water sample measured at the intake chamber.",
    probeTag: "DS18B20 Digital Probe (Pin D2, OneWire)",
    note: "Electrical conductivity rises ~2% per °C, so HydroGuard measures temperature to apply automatic compensation for accurate TDS readings.",
    zones: [
      { label: "< 15 °C", name: "Cool", min: 5, max: 15, widthPct: 24, color: "accent" },
      { label: "15–30 °C", name: "Typical Ambient", min: 15, max: 30, widthPct: 48, color: "safe" },
      { label: "> 30 °C", name: "Warm Tank Risk", min: 30, max: 42, widthPct: 28, color: "caution" },
    ],
    tooLow: "Cool water (< 15 °C) tastes refreshing and slows microbial growth, though uncompensated TDS meters can read slightly low.",
    ideal: "15–30 °C — Typical Bengaluru ambient drinking range (TDS polynomial calibrated to 25.0 °C reference).",
    tooHigh: "Warm stagnant rooftop tanks (> 30 °C) taste flat and encourage faster microbial regrowth—clean tanks every 90 days.",
    classifyStatus(v) {
      if (v < 15) return { label: "COOL", cls: "badge-neutral" };
      if (v <= 30) return { label: "AMBIENT", cls: "badge-safe" };
      return { label: "WARM STORAGE", cls: "badge-caution" };
    },
  },
];

// ---------------------------------------------------------------------------
// Section D: Everyday Problem -> Filter Stage Quick Reference
// ---------------------------------------------------------------------------

const FILTER_MAP_ROWS = [
  {
    problem: "Muddy or rusty water",
    clue: "Visible haze, silt, or orange specks (> 1 NTU)",
    stage: "Sediment Filter (5 µm PP)",
    effect: "Traps sand, clay, silt & rust (-70% turbidity)",
    note: "Essential before UV-C and RO to prevent shadowing and fouling.",
    badge: "STAGE 1",
    badgeCls: "badge-neutral",
  },
  {
    problem: "Chlorine smell or off-taste",
    clue: "Swimming-pool odor (> 1.0 mg/L free chlorine)",
    stage: "Activated Carbon (GAC/CTO)",
    effect: "Strips chlorine (-90%), odors & organics (-3% TDS)",
    note: "Protects TFC RO membranes from chlorine oxidation damage.",
    badge: "STAGE 2",
    badgeCls: "badge-neutral",
  },
  {
    problem: "High borewell TDS or hardness",
    clue: "Salty taste, kettle scaling (> 500 mg/L TDS)",
    stage: "RO Membrane (75–100 GPD)",
    effect: "Reduces TDS (-90%) & hardness (-92%)",
    note: "Produces ~72% reject water (~2.57 L wasted per 1 L out); use bypass or reuse drain water.",
    badge: "STAGE 3",
    badgeCls: "badge-caution",
  },
  {
    problem: "Bacteria or microbes",
    clue: "Overhead tank storage or low residual chlorine",
    stage: "UV-C Sterilizer (11W)",
    effect: "99.9% estimated microbial inactivation",
    note: "Zero water wasted and preserves minerals; requires turbidity <= 5.0 NTU.",
    badge: "STAGE 4",
    badgeCls: "badge-safe",
  },
  {
    problem: "Flat, low-TDS RO water",
    clue: "TDS < 50 mg/L or slightly acidic pH (< 6.5)",
    stage: "Remineralizer (Calcite)",
    effect: "Restores +35 to +55 mg/L Ca/Mg & lifts pH (+0.45)",
    note: "Brings over-purified RO output back into balanced drinking taste.",
    badge: "STAGE 5",
    badgeCls: "badge-safe",
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function computePiecewisePercent(value, zones) {
  const num = Number(value);
  if (!Number.isFinite(num) || !zones || zones.length === 0) return 50;
  const first = zones[0];
  const last = zones[zones.length - 1];
  if (num <= first.min) return 1.5;
  if (num >= last.max) return 98.5;

  let offset = 0;
  for (const z of zones) {
    if (num <= z.max) {
      const span = z.max - z.min || 1;
      const frac = Math.max(0, Math.min(1, (num - z.min) / span));
      return Math.max(1.5, Math.min(98.5, offset + frac * z.widthPct));
    }
    offset += z.widthPct;
  }
  return 98.5;
}

function buildPlainEnglishSummary(sample) {
  const tds = Number(sample.tds ?? 140);
  const ph = Number(sample.ph ?? 7.3);
  const turb = Number(sample.turbidity ?? 0.8);
  const hard = sample.hardness != null ? Number(sample.hardness) : null;
  const chl = sample.chlorine != null ? Number(sample.chlorine) : null;
  const temp = Number(sample.temp_c ?? 25);

  const head = `Your current sample (TDS ${tds.toFixed(0)} mg/L, pH ${ph.toFixed(2)}, ${turb.toFixed(1)} NTU)`;
  const unsafeReasons = [];
  if (tds > 2000) unsafeReasons.push("extremely high dissolved salts (> 2000 mg/L)");
  if (ph < 6.5) unsafeReasons.push("acidic pH (< 6.5)");
  if (ph > 8.5) unsafeReasons.push("strongly alkaline pH (> 8.5)");
  if (turb > 5.0) unsafeReasons.push("heavy cloudiness (> 5.0 NTU, which blocks UV-C light)");
  if (hard != null && hard > 600) unsafeReasons.push("very high hardness (> 600 mg/L)");

  if (unsafeReasons.length > 0) {
    const joined = unsafeReasons.join(", ");
    const overPurifiedNote = tds < 50
      ? " TDS is also below 50 mg/L, meaning beneficial minerals are depleted."
      : "";
    return {
      tone: "unsafe",
      headline: "Needs Treatment Before Drinking",
      body: `${head} is outside safe BIS IS 10500:2012 limits due to ${joined}.${overPurifiedNote} Treat the source and confirm safe readings before drinking directly.`,
    };
  }

  if (tds < 50) {
    return {
      tone: "caution",
      headline: "Over-Purified (Low Minerals)",
      body: `${head} is over-purified. While contaminants are removed, beneficial minerals like Calcium and Magnesium have been stripped too low, which can taste flat and drift mildly acidic. A calcite remineralizer or slight RO TDS bypass brings it back into the ideal 50–300 mg/L band.`,
    };
  }

  const cautionNotes = [];
  if (tds > 500) cautionNotes.push("elevated dissolved solids typical of borewell or tanker water—RO with optional TDS bypass is recommended");
  if (turb > 1.0) cautionNotes.push("mild cloudiness—a 5 µm sediment filter will sharpen clarity and protect UV-C");
  if (hard != null && hard > 200) cautionNotes.push("moderate-to-high hardness that can leave white kettle scaling");
  if (chl != null && chl > 1.0) cautionNotes.push("strong chlorine taste—activated carbon removes it quickly");
  if (chl != null && chl < 0.2) cautionNotes.push("low residual chlorine—use point-of-use UV-C so microbes do not regrow in tank storage");

  if (cautionNotes.length > 0) {
    const warmNote = temp > 30 ? " Warm storage (> 30 °C) can also accelerate microbial growth in overhead tanks." : "";
    return {
      tone: "caution",
      headline: "Usable With Targeted Filtration",
      body: `${head} is within emergency or permissible limits but shows ${cautionNotes[0]}.${cautionNotes.length > 1 ? ` Also note: ${cautionNotes[1]}.` : ""}${warmNote}`,
    };
  }

  return {
    tone: "safe",
    headline: "Balanced & Ready to Drink",
    body: `${head} sits right inside the healthy BIS IS 10500:2012 zone with natural Calcium, Magnesium, and Bicarbonates preserved. No RO membrane is needed here—routine sediment, carbon, and UV-C care keeps it safe without wasting reject water.`,
  };
}

// ---------------------------------------------------------------------------
// Module Initializer
// ---------------------------------------------------------------------------

export function initWaterGuideUI({ onTestInSimulator, onOpenEntryModal, onOpenReportModal } = {}) {
  const pageTitle = document.getElementById("title-water-guide");
  const pageSubtitle = pageTitle ? pageTitle.nextElementSibling : null;
  const translatorKicker = document.querySelector("#guide-translator .guide-translator-kicker");
  const translatorBox = document.getElementById("guide-translator");
  const translatorHeadline = document.getElementById("guide-translator-headline");
  const translatorText = document.getElementById("guide-translator-text");
  const translatorSourceBadge = document.getElementById("guide-source-badge");
  const dispenserPill = document.getElementById("guide-dispenser-pill");
  const chipTds = document.getElementById("guide-chip-tds");
  const chipPh = document.getElementById("guide-chip-ph");
  const chipTurb = document.getElementById("guide-chip-turb");
  const chipTemp = document.getElementById("guide-chip-temp");
  const btnTestSim = document.getElementById("btn-guide-test-sim");
  const btnEnterData = document.getElementById("btn-guide-enter-data");
  const lblEnterData = document.getElementById("lbl-guide-enter-data");
  const btnReportIssue = document.getElementById("btn-guide-report-issue");
  const lblReportIssue = document.getElementById("lbl-guide-report-issue");
  const roCalloutTitle = document.getElementById("heading-ro-callout");
  const roCalloutBody = document.querySelector("#guide-sec-ro-callout .guide-ro-text");
  const paramsHeading = document.getElementById("heading-guide-params");
  const paramsSub = paramsHeading ? paramsHeading.nextElementSibling : null;

  // Community Feedback Micro-Poll elements
  const fbTitle = document.getElementById("heading-feedback-poll");
  const fbSub = document.getElementById("feedback-subtitle");
  const fbQ1Label = document.getElementById("feedback-q1-label");
  const fbQ2Label = document.getElementById("feedback-q2-label");
  const fbQ1Opts = document.getElementById("feedback-q1-opts");
  const fbQ2Opts = document.getElementById("feedback-q2-opts");
  const fbError = document.getElementById("feedback-error-msg");
  const fbFormArea = document.getElementById("feedback-form-area");
  const fbResultsArea = document.getElementById("feedback-results-area");
  const fbThanksTitle = document.getElementById("feedback-thanks-title");
  const fbThanksSub = document.getElementById("feedback-thanks-sub");
  const fbBarsGrid = document.getElementById("feedback-bars-grid");
  const btnFbSubmit = document.getElementById("btn-feedback-submit");

  const tabsContainer = document.getElementById("guide-category-tabs");
  const secMinerals = document.getElementById("guide-sec-minerals");
  const secRoCallout = document.getElementById("guide-sec-ro-callout");
  const secParams = document.getElementById("guide-sec-parameters");
  const secMyths = document.getElementById("guide-sec-myths");
  const secFilters = document.getElementById("guide-sec-filters");

  const mineralGrid = document.getElementById("guide-mineral-grid");
  const mythGrid = document.getElementById("guide-myth-grid");
  const paramGrid = document.getElementById("guide-param-grid");
  const filterTbody = document.getElementById("guide-filter-tbody");
  const btnToggleAllParams = document.getElementById("btn-guide-toggle-all");

  let activeSample = {
    tds: 145,
    ph: 7.3,
    turbidity: 0.9,
    hardness: 85,
    chlorine: 0.35,
    temp_c: 25.0,
    data_source: "SIMULATED_ESTIMATED",
  };
  let lastRenderKey = "";
  let allExpanded = false;

  const paramRefs = {};

  // ---- Build Static Section B: Essential Mineral Cards ----
  function buildMineralCards() {
    if (!mineralGrid) return;
    mineralGrid.textContent = "";
    ESSENTIAL_MINERALS.forEach((m) => {
      const symbolBadge = el("span", { className: `mineral-symbol is-${m.tone}` }, m.symbolLabel());
      const header = el("div", { className: "mineral-card-head" }, [
        el("div", { className: "mineral-title-wrap" }, [
          el("div", { className: `mineral-icon is-${m.tone}` }, [createIcon(m.icon, { size: 17 })]),
          el("div", {}, [
            el("h3", { className: "mineral-name", textContent: m.title }),
            el("span", { className: "mineral-subtitle", textContent: m.subtitle }),
          ]),
        ]),
        symbolBadge,
      ]);

      const rows = el("div", { className: "mineral-rows" }, [
        el("div", { className: "mineral-row" }, [
          el("span", { className: "mineral-row-label", textContent: "Role in the Body" }),
          el("p", { className: "mineral-row-text", textContent: m.bodyRole }),
        ]),
        el("div", { className: "mineral-row" }, [
          el("span", { className: "mineral-row-label", textContent: "Role in Water" }),
          el("p", { className: "mineral-row-text", textContent: m.waterRole }),
        ]),
      ]);

      const foot = el("div", { className: "mineral-context" }, [
        el("span", { className: "mineral-context-label", textContent: "Healthy Context" }),
        el("span", { className: "mineral-context-val mono", textContent: m.contextTag }),
      ]);

      mineralGrid.appendChild(el("article", { className: `mineral-card tone-${m.tone}` }, [header, rows, foot]));
    });
  }

  // ---- Build Static RO & Myth Check Cards ----
  function buildMythCards() {
    if (!mythGrid) return;
    mythGrid.textContent = "";
    MYTH_CHECKS.forEach((item) => {
      const card = el("article", { className: "myth-card" }, [
        el("div", { className: "myth-card-top" }, [
          el("span", { className: "badge badge-caution", textContent: item.tag }),
        ]),
        el("div", { className: "myth-block" }, [
          el("span", { className: "myth-kicker is-myth", textContent: "Common Myth" }),
          el("p", { className: "myth-text", textContent: item.myth }),
        ]),
        el("div", { className: "myth-block is-fact" }, [
          el("span", { className: "myth-kicker is-fact", textContent: "Water Science Fact" }),
          el("p", { className: "myth-text", textContent: item.fact }),
        ]),
      ]);
      mythGrid.appendChild(card);
    });
  }

  // ---- Build Section C: 6 Expandable Parameter Cards with Live Range Bars ----
  function buildParameterCards() {
    if (!paramGrid) return;
    paramGrid.textContent = "";

    PARAMETER_GUIDES.forEach((p, idx) => {
      const startOpen = idx === 0; // First card (TDS) expanded by default; others collapsed
      const bodyId = `guide-param-body-${p.key}`;

      const statusBadge = el("span", { className: "badge badge-neutral", textContent: "--" });
      const liveValueText = el("span", { className: "param-live-val mono", textContent: `-- ${p.unit}` });
      const chevron = createIcon([["polyline", { points: "6 9 12 15 18 9" }]], { size: 16 });
      chevron.classList.add("param-chevron");

      const titleChildren = p.hasSubFormula
        ? ["Total Hardness — as CaCO", sub("3")]
        : [p.name];

      const toggleBtn = el("button", {
        type: "button",
        className: "param-card-toggle",
        "aria-expanded": startOpen ? "true" : "false",
        "aria-controls": bodyId,
      }, [
        el("div", { className: "param-toggle-left" }, [
          el("div", { className: "param-title-row" }, [
            el("h3", { className: "param-name" }, titleChildren),
            el("span", { className: "param-unit-tag mono", textContent: p.unit }),
          ]),
          el("p", { className: "param-def", textContent: p.definition }),
        ]),
        el("div", { className: "param-toggle-right" }, [
          liveValueText,
          statusBadge,
          chevron,
        ]),
      ]);

      // Horizontal BIS zoned range bar (always visible for instant scanning)
      const marker = el("div", {
        className: "param-range-marker",
        title: "Current active water sample",
        "aria-hidden": "true",
      });
      const segments = p.zones.map((z) =>
        el("div", {
          className: `param-range-seg seg-${z.color}`,
          style: `width: ${z.widthPct}%;`,
          title: `${z.name}: ${z.label}`,
        })
      );
      const rangeBar = el("div", { className: "param-range-bar", role: "img", "aria-label": `${p.name} BIS zone scale` }, [
        ...segments,
        marker,
      ]);

      const legend = el("div", { className: "param-zone-legend" },
        p.zones.map((z) =>
          el("div", { className: "param-zone-item", style: `width: ${z.widthPct}%;` }, [
            el("span", { className: `param-zone-range mono text-${z.color}`, textContent: z.label }),
            el("span", { className: "param-zone-name", textContent: z.name }),
          ])
        )
      );

      const barWrap = el("div", { className: "param-bar-wrap" }, [rangeBar, legend]);

      // Expandable guidance rows (If Too Low / Ideal Zone / If Too High + Probe Tag)
      const detailBody = el("div", {
        id: bodyId,
        className: "param-details",
        hidden: !startOpen,
      }, [
        el("div", { className: "param-guidance-grid" }, [
          el("div", { className: "param-guidance-row tone-low" }, [
            el("span", { className: "param-guidance-label", textContent: "If Too Low" }),
            el("p", { className: "param-guidance-text", textContent: p.tooLow }),
          ]),
          el("div", { className: "param-guidance-row tone-ideal" }, [
            el("span", { className: "param-guidance-label", textContent: "Ideal Zone" }),
            el("p", { className: "param-guidance-text", textContent: p.ideal }),
          ]),
          el("div", { className: "param-guidance-row tone-high" }, [
            el("span", { className: "param-guidance-label", textContent: "If Too High" }),
            el("p", { className: "param-guidance-text", textContent: p.tooHigh }),
          ]),
        ]),
        el("div", { className: "param-meta-foot" }, [
          el("p", { className: "param-note", textContent: p.note }),
          el("div", { className: "param-probe-tag mono" }, [
            el("span", { className: "param-probe-kicker", textContent: "HOW HYDROGUARD CHECKS IT:" }),
            el("span", { textContent: p.probeTag }),
          ]),
        ]),
      ]);

      const card = el("article", { className: `param-card ${startOpen ? "is-open" : ""}` }, [
        toggleBtn,
        barWrap,
        detailBody,
      ]);

      toggleBtn.addEventListener("click", () => {
        const nextOpen = toggleBtn.getAttribute("aria-expanded") !== "true";
        toggleBtn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
        detailBody.hidden = !nextOpen;
        card.classList.toggle("is-open", nextOpen);
        syncExpandAllLabel();
      });

      paramRefs[p.key] = {
        guide: p,
        card,
        toggleBtn,
        detailBody,
        statusBadge,
        liveValueText,
        marker,
      };
      paramGrid.appendChild(card);
    });
    syncExpandAllLabel();
  }

  function syncExpandAllLabel() {
    if (!btnToggleAllParams) return;
    const cards = Object.values(paramRefs);
    const openCount = cards.filter((r) => r.toggleBtn.getAttribute("aria-expanded") === "true").length;
    allExpanded = openCount === cards.length;
    btnToggleAllParams.textContent = allExpanded ? "Collapse All" : "Expand All";
  }

  if (btnToggleAllParams) {
    btnToggleAllParams.addEventListener("click", () => {
      const targetOpen = !allExpanded;
      Object.values(paramRefs).forEach((r) => {
        r.toggleBtn.setAttribute("aria-expanded", targetOpen ? "true" : "false");
        r.detailBody.hidden = !targetOpen;
        r.card.classList.toggle("is-open", targetOpen);
      });
      syncExpandAllLabel();
    });
  }

  // ---- Build Static Section D: 5-Row Filter Stage Quick Reference ----
  function buildFilterMapTable() {
    if (!filterTbody) return;
    filterTbody.textContent = "";
    FILTER_MAP_ROWS.forEach((row) => {
      const tr = el("tr", {}, [
        el("td", {}, [
          el("strong", { textContent: row.problem }),
          el("div", { className: "muted", style: "font-size: 0.72rem;", textContent: row.clue }),
        ]),
        el("td", {}, [
          el("div", { className: "guide-stage-cell" }, [
            el("span", { className: `badge ${row.badgeCls}`, textContent: row.badge }),
            el("span", { style: "font-weight: 600; color: var(--color-navy);", textContent: row.stage }),
          ]),
        ]),
        el("td", { className: "mono", style: "font-size: 0.75rem;", textContent: row.effect }),
        el("td", { className: "muted", style: "font-size: 0.76rem;", textContent: row.note }),
      ]);
      filterTbody.appendChild(tr);
    });
  }

  // ---- Category Filter Tabs ----
  function setCategory(cat) {
    if (tabsContainer) {
      tabsContainer.querySelectorAll(".guide-tab").forEach((btn) => {
        const isActive = btn.dataset.category === cat;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-selected", isActive ? "true" : "false");
      });
    }

    if (secMinerals) secMinerals.hidden = !(cat === "all" || cat === "minerals");
    if (secRoCallout) secRoCallout.hidden = !(cat === "all" || cat === "minerals" || cat === "myths");
    if (secParams) secParams.hidden = !(cat === "all" || cat === "parameters");
    if (secMyths) secMyths.hidden = !(cat === "all" || cat === "myths");
    if (secFilters) secFilters.hidden = !(cat === "all" || cat === "myths");
  }

  if (tabsContainer) {
    tabsContainer.querySelectorAll(".guide-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        setCategory(btn.dataset.category || "all");
      });
    });
  }

  if (btnTestSim) {
    btnTestSim.addEventListener("click", () => {
      if (onTestInSimulator) {
        onTestInSimulator({
          tds: activeSample.tds,
          ph: activeSample.ph,
          turbidity: activeSample.turbidity,
          hardness: activeSample.hardness,
          chlorine: activeSample.chlorine,
          temp_c: activeSample.temp_c,
        });
      }
    });
  }

  if (btnEnterData) {
    btnEnterData.addEventListener("click", () => {
      if (onOpenEntryModal) onOpenEntryModal(activeSample);
    });
  }

  if (btnReportIssue) {
    btnReportIssue.addEventListener("click", () => {
      if (onOpenReportModal) onOpenReportModal(activeSample);
    });
  }

  // ---- Community Feedback Micro-Poll (2 Clicks, Anonymous, MEASURED_FIELD) ----
  const FEEDBACK_FLAG_KEY = "hydroguard_feedback_submitted";
  let selectedQ1 = "";
  let selectedQ2 = "";
  let lastFeedbackSummary = null;

  function renderFeedbackPillGroup(container, optionsObj, groupName, selectedVal, onPick) {
    if (!container) return;
    container.textContent = "";
    Object.entries(optionsObj).forEach(([key, label]) => {
      const btn = el("button", {
        type: "button",
        className: `feedback-pill ${selectedVal === key ? "is-selected" : ""}`,
        role: "radio",
        "aria-checked": selectedVal === key ? "true" : "false",
        "data-group": groupName,
        "data-value": key,
        textContent: label,
      });
      btn.addEventListener("click", () => onPick(key));
      container.appendChild(btn);
    });
  }

  function renderFeedbackBars(summary, langPack) {
    if (!fbBarsGrid || !summary) return;
    fbBarsGrid.textContent = "";
    const buildGroup = (heading, rows, labelMap) => {
      const card = el("div", { className: "fb-bar-group" }, [
        el("div", { className: "fb-bar-head" }, [
          el("span", { textContent: heading }),
          el("span", { className: "mono muted", textContent: `N = ${summary.total_responses}` }),
        ]),
      ]);
      rows.forEach((r) => {
        const fill = el("div", { className: "fb-bar-fill", style: `width: ${r.pct.toFixed(1)}%;` });
        card.appendChild(
          el("div", { className: "fb-bar-row" }, [
            el("div", { className: "fb-bar-meta" }, [
              el("span", { textContent: labelMap[r.key] || r.key }),
              el("span", { className: "mono", textContent: `${r.count} (${r.pct.toFixed(1)}%)` }),
            ]),
            el("div", { className: "fb-bar-track" }, [fill]),
          ])
        );
      });
      return card;
    };
    fbBarsGrid.appendChild(buildGroup(langPack.poll.q1, summary.helpful_breakdown || [], langPack.poll.q1Opts));
    fbBarsGrid.appendChild(buildGroup(langPack.poll.q2, summary.warden_action_breakdown || [], langPack.poll.q2Opts));
  }

  function renderFeedbackPollLanguage() {
    const langPack = I18N.waterGuide[getLang()] || I18N.waterGuide.en;
    if (fbTitle) fbTitle.textContent = langPack.poll.title;
    if (fbSub) fbSub.textContent = langPack.poll.sub;
    if (fbQ1Label) fbQ1Label.textContent = langPack.poll.q1;
    if (fbQ2Label) fbQ2Label.textContent = langPack.poll.q2;
    if (btnFbSubmit) btnFbSubmit.textContent = langPack.poll.submit;
    if (fbThanksTitle) fbThanksTitle.textContent = langPack.poll.thanksTitle;
    if (fbThanksSub) fbThanksSub.textContent = langPack.poll.thanksSub;
    renderFeedbackPillGroup(fbQ1Opts, langPack.poll.q1Opts, "q1", selectedQ1, (k) => {
      selectedQ1 = k;
      if (fbError) fbError.hidden = true;
      renderFeedbackPollLanguage();
    });
    renderFeedbackPillGroup(fbQ2Opts, langPack.poll.q2Opts, "q2", selectedQ2, (k) => {
      selectedQ2 = k;
      if (fbError) fbError.hidden = true;
      renderFeedbackPollLanguage();
    });
    if (lastFeedbackSummary) renderFeedbackBars(lastFeedbackSummary, langPack);
  }

  function showFeedbackResults(summary) {
    lastFeedbackSummary = summary;
    if (fbFormArea) fbFormArea.hidden = true;
    if (fbResultsArea) fbResultsArea.hidden = false;
    renderFeedbackBars(summary, I18N.waterGuide[getLang()] || I18N.waterGuide.en);
  }

  if (btnFbSubmit) {
    btnFbSubmit.addEventListener("click", async () => {
      const langPack = I18N.waterGuide[getLang()] || I18N.waterGuide.en;
      if (!selectedQ1 || !selectedQ2) {
        if (fbError) {
          fbError.textContent = langPack.poll.selectBoth;
          fbError.hidden = false;
        }
        return;
      }
      btnFbSubmit.disabled = true;
      try {
        const res = await api.submitFeedback({
          helpful_rating: selectedQ1,
          will_ask_warden: selectedQ2,
          language: getLang(),
        });
        try {
          window.localStorage.setItem(FEEDBACK_FLAG_KEY, "1");
        } catch {
          // Ignore storage restrictions
        }
        showFeedbackResults(res);
        window.dispatchEvent(new CustomEvent("hydroguard:feedback-updated", { detail: res }));
      } catch (err) {
        if (fbError) {
          fbError.textContent = err.message || "Could not submit feedback right now.";
          fbError.hidden = false;
        }
      } finally {
        btnFbSubmit.disabled = false;
      }
    });
  }

  // ---- Bilingual EN / Kannada Rendering ----
  function applyLanguage() {
    const lang = getLang();
    const pack = I18N.waterGuide[lang] || I18N.waterGuide.en;

    if (pageTitle) pageTitle.textContent = pack.title;
    if (pageSubtitle) pageSubtitle.textContent = pack.subtitle;
    if (lblEnterData) lblEnterData.textContent = pack.enterBtn;
    if (lblReportIssue) lblReportIssue.textContent = pack.reportBtn;
    if (translatorKicker) translatorKicker.textContent = pack.translatorKicker;
    if (btnTestSim) btnTestSim.textContent = pack.testSimBtn;

    if (tabsContainer) {
      tabsContainer.querySelectorAll(".guide-tab").forEach((btn) => {
        const cat = btn.dataset.category;
        if (cat && pack.tabs[cat]) btn.textContent = pack.tabs[cat];
      });
    }

    if (roCalloutTitle) roCalloutTitle.textContent = pack.roCalloutTitle;
    if (roCalloutBody) roCalloutBody.textContent = pack.roCalloutBody;
    if (paramsHeading) paramsHeading.textContent = pack.paramsTitle;
    if (paramsSub) paramsSub.textContent = pack.paramsSub;
    if (btnToggleAllParams) {
      btnToggleAllParams.textContent = allExpanded ? pack.collapseAll : pack.expandAll;
    }

    // Update 6 parameter cards cleanly via textContent
    PARAMETER_GUIDES.forEach((p) => {
      const ref = paramRefs[p.key];
      const tr = pack.params[p.key];
      if (!ref || !tr) return;
      const nameNode = ref.card.querySelector(".param-name");
      const defNode = ref.card.querySelector(".param-def");
      if (nameNode) nameNode.textContent = tr.name;
      if (defNode) defNode.textContent = tr.def;
      const lowLabel = ref.card.querySelector(".tone-low .param-guidance-label");
      const idealLabel = ref.card.querySelector(".tone-ideal .param-guidance-label");
      const highLabel = ref.card.querySelector(".tone-high .param-guidance-label");
      if (lowLabel) lowLabel.textContent = pack.lowLabel;
      if (idealLabel) idealLabel.textContent = pack.idealLabel;
      if (highLabel) highLabel.textContent = pack.highLabel;
      const lowTxt = ref.card.querySelector(".tone-low .param-guidance-text");
      const idealTxt = ref.card.querySelector(".tone-ideal .param-guidance-text");
      const highTxt = ref.card.querySelector(".tone-high .param-guidance-text");
      if (lowTxt) lowTxt.textContent = tr.tooLow;
      if (idealTxt) idealTxt.textContent = tr.ideal;
      if (highTxt) highTxt.textContent = tr.tooHigh;
      const noteNode = ref.card.querySelector(".param-note");
      if (noteNode && tr.note) noteNode.textContent = tr.note;
      const probeKicker = ref.card.querySelector(".param-probe-kicker");
      if (probeKicker && pack.probeKicker) probeKicker.textContent = pack.probeKicker;
    });

    // Update 5 Essential Mineral cards (keep chemical ion badges Ca²⁺/Mg²⁺/HCO₃⁻/Na⁺/K⁺/F⁻ intact)
    if (mineralGrid) {
      mineralGrid.querySelectorAll(".mineral-card").forEach((card, idx) => {
        const meta = ESSENTIAL_MINERALS[idx];
        const tr = meta && pack.minerals[meta.key];
        if (!tr) return;
        const nameEl = card.querySelector(".mineral-name");
        const subEl = card.querySelector(".mineral-subtitle");
        const rowLabels = card.querySelectorAll(".mineral-row-label");
        const rowTexts = card.querySelectorAll(".mineral-row-text");
        const ctxLabel = card.querySelector(".mineral-context-label");
        const ctxVal = card.querySelector(".mineral-context-val");
        if (nameEl) nameEl.textContent = tr.title;
        if (subEl) subEl.textContent = tr.subtitle;
        if (rowLabels[0]) rowLabels[0].textContent = pack.mineralLabels.bodyRole;
        if (rowLabels[1]) rowLabels[1].textContent = pack.mineralLabels.waterRole;
        if (rowTexts[0]) rowTexts[0].textContent = tr.bodyRole;
        if (rowTexts[1]) rowTexts[1].textContent = tr.waterRole;
        if (ctxLabel) ctxLabel.textContent = pack.mineralLabels.healthyContext;
        if (ctxVal) ctxVal.textContent = tr.contextTag;
      });
    }

    // Update 5-row Filter Map table (STAGE 1–5 pills + all columns)
    if (filterTbody) {
      filterTbody.querySelectorAll("tr").forEach((trEl, idx) => {
        const row = pack.filterRows[idx];
        if (!row) return;
        const tds = trEl.querySelectorAll("td");
        if (tds[0]) {
          const prob = tds[0].querySelector("strong");
          const clue = tds[0].querySelector("div");
          if (prob) prob.textContent = row.problem;
          if (clue) clue.textContent = row.clue;
        }
        if (tds[1]) {
          const badge = tds[1].querySelector(".badge");
          const stageName = tds[1].querySelector(".guide-stage-cell > span:last-child");
          if (badge) badge.textContent = row.badge;
          if (stageName) stageName.textContent = row.stage;
        }
        if (tds[2]) tds[2].textContent = row.effect;
        if (tds[3]) tds[3].textContent = row.note;
      });
    }

    // Update 3 RO & Myth Check cards
    if (mythGrid) {
      mythGrid.querySelectorAll(".myth-card").forEach((card, idx) => {
        const m = pack.myths[idx];
        if (!m) return;
        const tag = card.querySelector(".myth-card-top .badge");
        const kMyth = card.querySelector(".myth-kicker.is-myth");
        const kFact = card.querySelector(".myth-kicker.is-fact");
        const tBlocks = card.querySelectorAll(".myth-text");
        if (tag) tag.textContent = m.tag;
        if (kMyth) kMyth.textContent = pack.mythLabels.myth;
        if (kFact) kFact.textContent = pack.mythLabels.fact;
        if (tBlocks[0]) tBlocks[0].textContent = m.myth;
        if (tBlocks[1]) tBlocks[1].textContent = m.fact;
      });
    }

    // Update live translator headline & body for active language
    const summary = buildPlainEnglishSummary(activeSample);
    const tdsStr = activeSample.tds.toFixed(0);
    const phStr = activeSample.ph.toFixed(2);
    const turbStr = activeSample.turbidity.toFixed(1);
    if (lang === "kn") {
      if (translatorHeadline) {
        translatorHeadline.textContent =
          summary.tone === "unsafe"
            ? pack.verdicts.unsafeHeadline
            : activeSample.tds < 50
              ? pack.verdicts.overHeadline
              : summary.tone === "caution"
                ? pack.verdicts.cautionHeadline
                : pack.verdicts.safeHeadline;
      }
      if (translatorText) {
        translatorText.textContent =
          summary.tone === "unsafe"
            ? pack.verdicts.unsafeBody(tdsStr, phStr, turbStr)
            : activeSample.tds < 50
              ? pack.verdicts.overBody(tdsStr, phStr, turbStr)
              : summary.tone === "caution"
                ? pack.verdicts.cautionBody(tdsStr, phStr, turbStr)
                : pack.verdicts.safeBody(tdsStr, phStr, turbStr);
      }
    } else {
      if (translatorHeadline) translatorHeadline.textContent = summary.headline;
      if (translatorText) translatorText.textContent = summary.body;
    }

    renderFeedbackPollLanguage();
  }

  window.addEventListener("hydroguard:lang-changed", applyLanguage);

  function setLoadedDispenser(label, sourceType = "") {
    if (!dispenserPill) return;
    const cleanLabel = (label || "").trim();
    const cleanSource = (sourceType || "").trim();
    if (!cleanLabel) {
      dispenserPill.hidden = true;
      dispenserPill.textContent = "";
      return;
    }
    const suffix = cleanSource && cleanSource !== cleanLabel ? ` · ${cleanSource}` : "";
    dispenserPill.textContent = `Loaded Sample: ${cleanLabel}${suffix}`;
    dispenserPill.hidden = false;
  }

  // ---- Telemetry Packet Updater (Updates text & marker positions only) ----
  function updateFromTelemetry(packet) {
    if (!packet || !packet.readings) return;
    const r = packet.readings;
    const nextSample = {
      tds: r.tds != null ? Number(r.tds) : activeSample.tds,
      ph: r.ph != null ? Number(r.ph) : activeSample.ph,
      turbidity: r.turbidity != null ? Number(r.turbidity) : activeSample.turbidity,
      hardness: r.hardness != null ? Number(r.hardness) : null,
      chlorine: r.chlorine != null ? Number(r.chlorine) : null,
      temp_c: r.temp_c != null ? Number(r.temp_c) : activeSample.temp_c,
      data_source: packet.data_source || "SIMULATED_ESTIMATED",
    };

    const key = [
      nextSample.data_source,
      nextSample.tds.toFixed(1),
      nextSample.ph.toFixed(2),
      nextSample.turbidity.toFixed(2),
      nextSample.hardness != null ? nextSample.hardness.toFixed(1) : "null",
      nextSample.chlorine != null ? nextSample.chlorine.toFixed(2) : "null",
      nextSample.temp_c.toFixed(1),
    ].join("|");
    if (key === lastRenderKey) return;
    lastRenderKey = key;
    activeSample = nextSample;

    // Update top Plain-English Translator (respects active EN / KN language)
    const summary = buildPlainEnglishSummary(activeSample);
    const lang = getLang();
    const pack = I18N.waterGuide[lang] || I18N.waterGuide.en;
    if (translatorBox) {
      const nextCls = `guide-translator tone-${summary.tone}`;
      if (translatorBox.className !== nextCls) translatorBox.className = nextCls;
    }
    const nextHeadline = lang === "kn"
      ? (summary.tone === "unsafe"
          ? pack.verdicts.unsafeHeadline
          : activeSample.tds < 50
            ? pack.verdicts.overHeadline
            : summary.tone === "caution"
              ? pack.verdicts.cautionHeadline
              : pack.verdicts.safeHeadline)
      : summary.headline;
    const nextBody = lang === "kn"
      ? (summary.tone === "unsafe"
          ? pack.verdicts.unsafeBody(activeSample.tds.toFixed(0), activeSample.ph.toFixed(2), activeSample.turbidity.toFixed(1))
          : activeSample.tds < 50
            ? pack.verdicts.overBody(activeSample.tds.toFixed(0), activeSample.ph.toFixed(2), activeSample.turbidity.toFixed(1))
            : summary.tone === "caution"
              ? pack.verdicts.cautionBody(activeSample.tds.toFixed(0), activeSample.ph.toFixed(2), activeSample.turbidity.toFixed(1))
              : pack.verdicts.safeBody(activeSample.tds.toFixed(0), activeSample.ph.toFixed(2), activeSample.turbidity.toFixed(1)))
      : summary.body;
    if (translatorHeadline && translatorHeadline.textContent !== nextHeadline) {
      translatorHeadline.textContent = nextHeadline;
    }
    if (translatorText && translatorText.textContent !== nextBody) {
      translatorText.textContent = nextBody;
    }
    if (translatorSourceBadge && translatorSourceBadge.dataset.source !== activeSample.data_source) {
      const isMeas = activeSample.data_source === "MEASURED_FIELD";
      translatorSourceBadge.dataset.source = activeSample.data_source;
      translatorSourceBadge.className = `badge ${isMeas ? "badge-measured" : "badge-sim"}`;
      translatorSourceBadge.textContent = isMeas ? "MEASURED FIELD" : "SIMULATED / ESTIMATED";
    }
    if (chipTds) chipTds.textContent = `TDS ${activeSample.tds.toFixed(1)} mg/L`;
    if (chipPh) chipPh.textContent = `pH ${activeSample.ph.toFixed(2)}`;
    if (chipTurb) chipTurb.textContent = `Turb ${activeSample.turbidity.toFixed(2)} NTU`;
    if (chipTemp) chipTemp.textContent = `Temp ${activeSample.temp_c.toFixed(1)} °C`;

    // Update 6 parameter cards' live value, status badge, and range bar marker
    PARAMETER_GUIDES.forEach((p) => {
      const ref = paramRefs[p.key];
      if (!ref) return;
      const rawVal = activeSample[p.key];
      if (rawVal == null || !Number.isFinite(Number(rawVal))) {
        const naText = `N/A (${p.unit})`;
        if (ref.liveValueText.textContent !== naText) ref.liveValueText.textContent = naText;
        if (ref.statusBadge.className !== "badge badge-neutral") ref.statusBadge.className = "badge badge-neutral";
        if (ref.statusBadge.textContent !== "NOT PROBED") ref.statusBadge.textContent = "NOT PROBED";
        ref.marker.hidden = true;
        return;
      }
      ref.marker.hidden = false;
      const val = Number(rawVal);
      const formatted = `${val.toFixed(p.decimals)} ${p.unit}`;
      if (ref.liveValueText.textContent !== formatted) ref.liveValueText.textContent = formatted;
      const st = p.classifyStatus(val);
      const nextBadgeCls = `badge ${st.cls}`;
      if (ref.statusBadge.className !== nextBadgeCls) ref.statusBadge.className = nextBadgeCls;
      if (ref.statusBadge.textContent !== st.label) ref.statusBadge.textContent = st.label;
      const pct = computePiecewisePercent(val, p.zones);
      ref.marker.style.left = `${pct.toFixed(1)}%`;
    });
  }

  // Initialize DOM immediately (renders cleanly even before first WebSocket frame)
  buildMineralCards();
  buildMythCards();
  buildParameterCards();
  buildFilterMapTable();
  setCategory("all");
  applyLanguage();
  updateFromTelemetry({
    data_source: activeSample.data_source,
    readings: activeSample,
  });

  // If this browser already submitted the 2-click poll, show live results directly
  let alreadyVoted = false;
  try {
    alreadyVoted = window.localStorage.getItem(FEEDBACK_FLAG_KEY) === "1";
  } catch {
    alreadyVoted = false;
  }
  if (alreadyVoted) {
    api.getFeedbackSummary().then(showFeedbackResults).catch(() => {});
  }

  return {
    updateFromSample: updateFromTelemetry,
    updateFromTelemetry,
    setLoadedDispenser,
  };
}

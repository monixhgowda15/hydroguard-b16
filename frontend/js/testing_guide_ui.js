/**
 * HydroGuard B16 — Page 2: Water Testing & Authority Guide (#/testing-guide)
 * Step-by-step official lab testing workflow, BIS IS 10500:2012 failure remediation,
 * Bengaluru/Karnataka authority escalation directory, and one-click complaint generator.
 *
 * Strictly uses safe DOM builders (textContent — zero raw unescaped innerHTML) and
 * mirrors window.HydroGuardState.activeSample.data_source for 1BCP308 compliance.
 */

import { buildWhatsAppUrl } from "./api.js";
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

function createIcon(pathDefs, { size = 16 } = {}) {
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

function buildGmailComposeUrl({ to = "", subject = null, body = null } = {}) {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: to || "",
  });
  if (subject !== null) params.set("su", subject);
  if (body !== null) params.set("body", body);
  return `https://mail.google.com/mail/?${params.toString()}`;
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "readonly");
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(ta);
  if (!ok) throw new Error("Copy command failed");
}

const copiedTimers = new WeakMap();

function flashCopiedLabel(btn, copiedText, originalText) {
  if (!btn) return;
  const prev = copiedTimers.get(btn);
  if (prev) window.clearTimeout(prev);
  btn.textContent = copiedText;
  btn.classList.add("is-copied");
  const timer = window.setTimeout(() => {
    btn.textContent = originalText;
    btn.classList.remove("is-copied");
    copiedTimers.delete(btn);
  }, 1800);
  copiedTimers.set(btn, timer);
}

// ---------------------------------------------------------------------------
// Section A: 5-Step Official Lab Testing Process
// ---------------------------------------------------------------------------

const LAB_STEPS = [
  {
    num: "01",
    title: "Prepare the Right Container",
    timing: "Pre-collection",
    icon: [
      ["path", { d: "M9 3h6M10 3v5l-4.5 9A2 2 0 0 0 7.3 20h9.4a2 2 0 0 0 1.8-3L14 8V3" }],
      ["line", { x1: "7", y1: "14", x2: "17", y2: "14" }],
    ],
    bullets: [
      {
        lead: "Chemical / Physical Tests (TDS, pH, Hardness, Fluoride, Nitrate, Iron): ",
        text: "Use a clean 1-litre food-grade plastic (HDPE) bottle rinsed 2–3 times with the exact sample water.",
      },
      {
        lead: "Microbiological Tests (Total Coliform / E. coli): ",
        text: "Use a sterilized 250–500 mL glass or sterile lab bottle obtained from the testing lab; never touch the inside of the cap or bottle neck.",
      },
    ],
  },
  {
    num: "02",
    title: "Flush & Collect Properly",
    timing: "2–3 min flush",
    icon: [
      ["path", { d: "M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" }],
      ["path", { d: "M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" }],
    ],
    bullets: [
      {
        lead: "Flush the line first: ",
        text: "Run the tap or dispenser for 2–3 minutes to clear stagnant water standing inside the spout/pipe (unless specifically testing first-draw pipe contamination).",
      },
      {
        lead: "Fill gently & cap tightly: ",
        text: "Fill slowly to minimize air bubbles; leave ~2 cm headspace for microbial bottles and cap tightly immediately.",
      },
    ],
  },
  {
    num: "03",
    title: "Label & Transport Within 6 Hours",
    timing: "<= 6 hrs (microbial)",
    icon: [
      ["circle", { cx: "12", cy: "12", r: "10" }],
      ["polyline", { points: "12 6 12 12 16 14" }],
    ],
    bullets: [
      {
        lead: "Required bottle label: ",
        text: "Write Date & Time, Location / Dispenser ID, Source Type (Cauvery / Borewell / Tanker / RO Output), and Pre-filter or Post-filter.",
      },
      {
        lead: "Cold-chain transport: ",
        text: "Keep cool and shaded; deliver within 6 hours (mandatory for accurate bacterial/coliform testing; chemical samples within 24 hours).",
      },
    ],
  },
  {
    num: "04",
    title: "Lab Intake & BIS IS 10500:2012 Test Panel",
    timing: "24–72 hr turnaround",
    icon: [
      ["path", { d: "M9 11l3 3L22 4" }],
      ["path", { d: "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" }],
    ],
    bullets: [
      {
        lead: "Where to submit: ",
        text: "Government District Water Quality Lab (RDW&SD) or an NABL-accredited private lab. RDW&SD tests public sources free and charges a nominal government fee for private properties/PGs; BWSSB tests its own Cauvery supply line free upon complaint.",
      },
      {
        lead: "Standard panel to request: ",
        text: "Physical/chemical (pH, TDS, Turbidity, Total Hardness, Alkalinity, Chloride, Fluoride, Nitrate, Iron, Free Residual Chlorine) + bacteriological (Total Coliform & E. coli — must be Absent/100 mL). Turnaround: 24–72 hours (culture takes 24–48 hrs).",
      },
    ],
  },
  {
    num: "05",
    title: "Verify & Log Results",
    timing: "Save to HydroGuard",
    icon: [
      ["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }],
      ["polyline", { points: "14 2 14 8 20 8" }],
      ["line", { x1: "12", y1: "18", x2: "12", y2: "12" }],
      ["line", { x1: "9", y1: "15", x2: "15", y2: "15" }],
    ],
    bullets: [
      {
        lead: "Compare against BIS IS 10500:2012: ",
        text: "Check Acceptable and Permissible limits plus microbial Absent/100 mL certification before clearing a dispenser.",
      },
      {
        lead: "Log verified values: ",
        text: "Record the lab report as MEASURED_FIELD in HydroGuard so residents see transparent status and history.",
      },
    ],
    actionLabel: "+ Enter Your Water Reading",
  },
];

// ---------------------------------------------------------------------------
// Section B: 6 Failure-Scenario Action Cards
// ---------------------------------------------------------------------------

const FAILURE_SCENARIOS = [
  {
    id: "fail-high-tds",
    badge: "HIGH TDS / HARDNESS",
    badgeCls: "badge-caution",
    tone: "caution",
    title: "High TDS (> 500 mg/L) or High Hardness (> 200 mg/L)",
    trigger: "Salty/bitter taste, chalky white kettle scaling, or TDS approaching 2000 mg/L.",
    actions: [
      "Switch immediately to safe alternate drinking water if TDS exceeds 2000 mg/L.",
      "Inspect RO membrane rejection: if post-RO TDS exceeds 20% of raw TDS, the membrane is fouled or ruptured.",
      "Service Sediment + Carbon pre-filters and replace the RO membrane.",
      "Verify whether tanker or borewell blending changed the raw feed supply.",
    ],
    simHint: true,
  },
  {
    id: "fail-low-tds",
    badge: "LOW TDS / MINERAL DEPLETED",
    badgeCls: "badge-caution",
    tone: "caution",
    title: "Over-Purified / Mineral-Depleted RO Water (TDS < 50 mg/L)",
    trigger: "Flat taste, stripped Calcium/Magnesium, and mildly acidic pH drift.",
    actions: [
      "Not acutely toxic, but stripped of beneficial Calcium/Magnesium and often mildly acidic.",
      "Ask the technician to adjust the TDS Controller / Blending Valve to target 80–180 mg/L.",
      "Install a Calcite / Alkaline Remineralizer post-cartridge after the RO membrane.",
      "Bypass RO on low-TDS Cauvery municipal water (use Sediment + Carbon + UV instead).",
    ],
    simHint: true,
  },
  {
    id: "fail-ph",
    badge: "pH OUT OF BAND",
    badgeCls: "badge-unsafe",
    tone: "unsafe",
    title: "pH Out of Safe Band (< 6.5 Acidic or > 8.5 Alkaline)",
    trigger: "Sour/metallic taste (acidic) or bitter/soapy feel (alkaline).",
    actions: [
      "Stop drinking prolonged extreme-pH water until source chemistry is corrected.",
      "For acidic RO water (< 6.5), add an alkaline remineralizer cartridge.",
      "For alkaline/soapy water (> 8.5) or sudden pH spikes, inspect overhead tank chemical residue or cement leaching.",
      "Run a full BIS IS 10500:2012 lab chemical panel to rule out contamination.",
    ],
    simHint: true,
  },
  {
    id: "fail-turbidity",
    badge: "HIGH TURBIDITY",
    badgeCls: "badge-unsafe",
    tone: "unsafe",
    title: "High Turbidity / Visible Particles (> 5 NTU)",
    trigger: "Cloudy/hazy water, rust specks, silt, or settled sediment in bottles.",
    actions: [
      "Do NOT rely on UV purifiers alone — suspended particles shield bacteria from UV-C light.",
      "Boil plus settle/cloth-filter only as an emergency stopgap.",
      "Immediately scrub the underground sump and overhead tank, then flush all pipelines.",
      "Replace the clogged 5-micron sediment cartridge before restoring normal operation.",
    ],
    simHint: true,
  },
  {
    id: "fail-chlorine",
    badge: "CHLORINE IMBALANCE",
    badgeCls: "badge-caution",
    tone: "caution",
    title: "Low Residual Chlorine (< 0.2 mg/L) or Excess (> 1.0 mg/L)",
    trigger: "Zero residual protection in stored tanks, or harsh swimming-pool odour.",
    actions: [
      "Low chlorine in stored tank water risks bacterial regrowth — verify UV sterilization is working.",
      "Clean underground sumps and overhead storage tanks every 90 days.",
      "Excess chlorine odour (> 1.0 mg/L) indicates an exhausted Activated Carbon (GAC/CTO) filter — replace it promptly.",
    ],
    simHint: true,
  },
  {
    id: "fail-microbial",
    badge: "CRITICAL SAFETY",
    badgeCls: "badge-unsafe",
    tone: "unsafe",
    title: "Microbial Failure (Coliform / E. coli Detected) or Sewage Smell",
    trigger: "Positive lab culture, foul rotten-egg/sewage odour, or suspected resident illness.",
    actions: [
      "STOP consumption immediately.",
      "Boil drinking water at a rolling boil for >= 1 minute, or switch to BIS IS 14543 certified sealed water.",
      "Disinfect the sump and overhead tank with proper chlorination and inspect for underground sump cracks or sewage-line cross-contamination.",
      "Escalate immediately to BWSSB (1916) and GBA (1533); alert Karnataka Health Helpline (104) if residents fall ill.",
    ],
    simHint: false,
  },
];

// ---------------------------------------------------------------------------
// Section C: Escalation Ladder & Official Authority Contact Directory
// ---------------------------------------------------------------------------

const ESCALATION_STEPS = [
  {
    num: "01",
    title: "Document Evidence",
    text: "Photograph water clarity and tank condition, save HydroGuard TDS/pH readings or NABL/RDW&SD lab report, and note exact date, time, and PG/building address.",
  },
  {
    num: "02",
    title: "Notify PG Owner / Building Management",
    text: "Share the HydroGuard summary or lab report in writing via WhatsApp or email requesting filter servicing or tank cleaning within 48–72 hours.",
  },
  {
    num: "03",
    title: "File Official Utility / Regulatory Complaint",
    text: "Report piped supply issues to BWSSB, drainage/sewage stagnation to GBA, unsafe 20L cans/RO shops to FSSAI, or borewell pollution to KSPCB. Always save the Docket / Reference Number.",
  },
  {
    num: "04",
    title: "Escalate Unresolved Issues or Health Outbreaks",
    text: "If unresolved after 7 days, escalate with your docket number on Karnataka Janaspandana (iPGRS — 1902). If multiple residents fall ill, call Karnataka Health Helpline (104) immediately.",
  },
];

const AUTHORITIES = [
  {
    name: "BWSSB (Bangalore Water Supply & Sewerage Board)",
    role: "Utility · Piped Supply",
    when: "Piped Cauvery water contamination, sewage mixing with supply lines, pipeline leaks, or requesting free Cauvery supply-line testing.",
    helpline: "1916",
    helplineNote: "24x7 Toll-Free",
    email: "callcenter@bwssb.gov.in",
    location: "",
    portals: [
      { label: "BWSSB CMS Portal", url: "https://cms.bwssb.gov.in" },
      { label: "bwssb.karnataka.gov.in", url: "https://bwssb.karnataka.gov.in" },
    ],
  },
  {
    name: "RDW&SD District Water Quality Testing Lab — Bengaluru Urban",
    role: "Official Govt Lab",
    when: "Official chemical & bacteriological (BIS IS 10500:2012) water sample testing near BIT / V.V. Puram.",
    helpline: "",
    helplineNote: "",
    email: "",
    location: "Ground Floor, ZP Building, S. Kariyappa Road, Banashankari, Bengaluru – 560070",
    portals: [
      { label: "JJM WQMIS Portal", url: "https://ejalshakti.gov.in/WQMIS" },
      { label: "rdpr.karnataka.gov.in", url: "https://rdpr.karnataka.gov.in" },
    ],
  },
  {
    name: "Greater Bengaluru Authority (GBA)",
    role: "Civic Body (Replaced BBMP, Sept 2025)",
    when: "Ward-level stormwater/sewage stagnation near sumps, public sanitation hazards, or local ward health officer escalation (across 5 Bengaluru City Corporations).",
    helpline: "1533",
    helplineNote: "24x7 Civic Grievance Helpline",
    email: "",
    location: "",
    portals: [
      { label: "Civic / Sahaaya Portal", url: "https://bbmp.gov.in" },
    ],
  },
  {
    name: "Karnataka State Pollution Control Board (KSPCB)",
    role: "Environmental Regulator",
    when: "Suspected industrial or chemical contamination of borewells, groundwater, or nearby water bodies.",
    helpline: "",
    helplineNote: "",
    email: "ho@kspcb.gov.in",
    location: "Parisara Bhavana, #49 Church Street, Bengaluru – 560001",
    portals: [
      { label: "kspcb.karnataka.gov.in", url: "https://kspcb.karnataka.gov.in" },
    ],
  },
  {
    name: "FSSAI (Food Safety & Standards Authority of India)",
    role: "Packaged Water & RO Plants",
    when: "Unsafe/unsealed 20L bubble-top drinking water cans, counterfeit ISI labels, or unhygienic commercial RO refill / water-ATM plants (BIS IS 14543 violations).",
    helpline: "1800-11-2100",
    helplineNote: "Toll-Free",
    email: "compliance@fssai.gov.in",
    location: "",
    portals: [
      { label: "FoSCoS / Food Safety Connect", url: "https://foscos.fssai.gov.in" },
    ],
  },
  {
    name: "Karnataka Janaspandana (iPGRS)",
    role: "State Grievance Escalation",
    when: "Escalating unresolved BWSSB or civic water complaints after 7 days using an existing complaint docket number.",
    helpline: "1902",
    helplineNote: "Integrated Public Grievance System",
    email: "",
    location: "",
    portals: [
      { label: "ipgrs.karnataka.gov.in", url: "https://ipgrs.karnataka.gov.in" },
    ],
  },
  {
    name: "Karnataka Health Helpline (Arogya Sahayavani)",
    role: "Health Alert · Emergency",
    when: "Acute suspected waterborne illness cluster (stomach upset, diarrhea, typhoid symptoms) among PG/hostel residents.",
    helpline: "104",
    helplineNote: "24x7 Toll-Free",
    email: "",
    location: "",
    portals: [],
  },
];

// Recipient mapping for Section D complaint generator
const RECIPIENT_META = {
  BWSSB: {
    label: "BWSSB (Bangalore Water Supply & Sewerage Board)",
    toLine: "The Assistant Executive Engineer / Call Center, Bangalore Water Supply & Sewerage Board (BWSSB)",
    email: "callcenter@bwssb.gov.in",
    portalHint: "Portal backup: https://cms.bwssb.gov.in | Helpline: 1916",
    askLine: "inspect the piped supply line for contamination or cross-connection and conduct an official BIS IS 10500:2012 water quality test.",
  },
  "GBA Ward Office": {
    label: "Greater Bengaluru Authority (GBA) Ward Office",
    toLine: "The Ward Health Officer / Assistant Engineer, Greater Bengaluru Authority (GBA)",
    email: "",
    portalHint: "No single public ward email listed — Gmail opens with 'To' blank, or copy & paste into WhatsApp or the official .gov.in portal (https://bbmp.gov.in | Helpline: 1533).",
    askLine: "inspect nearby stormwater/sewage drainage around the drinking water sump and initiate sanitation remediation.",
  },
  FSSAI: {
    label: "FSSAI (Food Safety & Standards Authority of India)",
    toLine: "The Food Safety Officer, FSSAI (Bengaluru / Karnataka)",
    email: "compliance@fssai.gov.in",
    portalHint: "Portal backup: https://foscos.fssai.gov.in | Helpline: 1800-11-2100",
    askLine: "inspect the packaged 20L water can supplier / commercial RO refill plant for BIS IS 14543 compliance and hygienic handling.",
  },
  "PG Management": {
    label: "PG Owner / Building Management",
    toLine: "PG Owner / Building Management",
    email: "",
    portalHint: "No email preset — Gmail opens with 'To' blank so you can enter your warden/owner's address, or copy & paste into WhatsApp (or an official .gov.in portal if escalating).",
    askLine: "service the Sediment/Carbon/RO cartridges, disinfect the sump and overhead tank, and share updated water quality verification within 48–72 hours.",
  },
};

// ---------------------------------------------------------------------------
// BIS Screening Helper (Matches backend/standards.py thresholds)
// ---------------------------------------------------------------------------

function evaluateActiveSample(sample) {
  const s = sample || {};
  const tds = Number.isFinite(Number(s.tds)) ? Number(s.tds) : 145;
  const ph = Number.isFinite(Number(s.ph)) ? Number(s.ph) : 7.3;
  const turb = Number.isFinite(Number(s.turbidity)) ? Number(s.turbidity) : 0.8;
  const hard = s.hardness != null && Number.isFinite(Number(s.hardness)) ? Number(s.hardness) : null;
  const chl = s.chlorine != null && Number.isFinite(Number(s.chlorine)) ? Number(s.chlorine) : null;

  const issues = [];
  if (tds > 2000) {
    issues.push({
      param: `TDS ${tds.toFixed(1)} mg/L (> 2000 unsafe limit)`,
      severity: "unsafe",
      cardId: "fail-high-tds",
      actionLabel: "High TDS Action",
    });
  } else if (tds > 500) {
    issues.push({
      param: `TDS ${tds.toFixed(1)} mg/L (> 500 acceptable limit)`,
      severity: "caution",
      cardId: "fail-high-tds",
      actionLabel: "High TDS Action",
    });
  } else if (tds < 50) {
    issues.push({
      param: `TDS ${tds.toFixed(1)} mg/L (< 50 mineral-depleted)`,
      severity: "caution",
      cardId: "fail-low-tds",
      actionLabel: "Low TDS / RO Action",
    });
  }

  if (hard !== null && hard > 200) {
    issues.push({
      param: `Hardness ${hard.toFixed(0)} mg/L (> 200 acceptable limit)`,
      severity: hard > 600 ? "unsafe" : "caution",
      cardId: "fail-high-tds",
      actionLabel: "Hardness Action",
    });
  }

  if (ph < 6.5) {
    issues.push({
      param: `pH ${ph.toFixed(2)} (< 6.5 acidic)`,
      severity: "unsafe",
      cardId: "fail-ph",
      actionLabel: "Acidic pH Action",
    });
  } else if (ph > 8.5) {
    issues.push({
      param: `pH ${ph.toFixed(2)} (> 8.5 alkaline)`,
      severity: "unsafe",
      cardId: "fail-ph",
      actionLabel: "Alkaline pH Action",
    });
  }

  if (turb > 5.0) {
    issues.push({
      param: `Turbidity ${turb.toFixed(2)} NTU (> 5.0 max limit)`,
      severity: "unsafe",
      cardId: "fail-turbidity",
      actionLabel: "High Turbidity Action",
    });
  }

  if (chl !== null && chl < 0.2) {
    issues.push({
      param: `Free Chlorine ${chl.toFixed(2)} mg/L (< 0.2 low residual)`,
      severity: "caution",
      cardId: "fail-chlorine",
      actionLabel: "Low Chlorine Action",
    });
  } else if (chl !== null && chl > 1.0) {
    issues.push({
      param: `Free Chlorine ${chl.toFixed(2)} mg/L (> 1.0 excess)`,
      severity: "caution",
      cardId: "fail-chlorine",
      actionLabel: "Excess Chlorine Action",
    });
  }

  const hasUnsafe = issues.some((i) => i.severity === "unsafe");
  const tone = issues.length === 0 ? "safe" : (hasUnsafe ? "unsafe" : "caution");
  return { tds, ph, turb, hard, chl, issues, tone };
}

function getCurrentSampleFallback() {
  const st = window.HydroGuardState;
  if (st && st.activeSample) return st.activeSample;
  return {
    tds: 145,
    ph: 7.3,
    turbidity: 0.9,
    hardness: 85,
    chlorine: 0.35,
    temp_c: 25.0,
    site_id: "PG-1 (V.V. Puram)",
    source_type: "Cauvery",
    data_source: "SIMULATED_ESTIMATED",
  };
}

// ---------------------------------------------------------------------------
// Module Initializer
// ---------------------------------------------------------------------------

export function initTestingGuideUI({ onOpenEntryModal, onSimulateFix, toast } = {}) {
  const jumpTabsWrap = document.getElementById("testing-jump-tabs");
  const stepsGrid = document.getElementById("testing-steps-grid");
  const diagBanner = document.getElementById("testing-diag-banner");
  const diagSourceBadge = document.getElementById("testing-diag-source");
  const diagTitle = document.getElementById("testing-diag-title");
  const diagBody = document.getElementById("testing-diag-body");
  const diagLinks = document.getElementById("testing-diag-links");
  const btnDiagSim = document.getElementById("btn-testing-sim-fix");
  const btnDiagWa = document.getElementById("btn-testing-diag-wa");
  const failureGrid = document.getElementById("testing-failure-grid");
  const escalationGrid = document.getElementById("testing-escalation-grid");
  const authorityGrid = document.getElementById("testing-authority-grid");

  // Complaint generator elements
  const selRecipient = document.getElementById("comp-recipient");
  const inpName = document.getElementById("comp-name");
  const inpAddress = document.getElementById("comp-address");
  const inpDocket = document.getElementById("comp-docket");
  const inpNotes = document.getElementById("comp-notes");
  const txtDraft = document.getElementById("comp-draft-text");
  const metaHint = document.getElementById("comp-recipient-hint");
  const compLangNote = document.getElementById("comp-lang-note");
  const btnRefreshDraft = document.getElementById("btn-comp-refresh");
  const btnCopyDraft = document.getElementById("btn-comp-copy");
  const linkGmail = document.getElementById("btn-comp-gmail");
  const linkWa = document.getElementById("btn-comp-wa");
  const linkMailto = document.getElementById("btn-comp-mailto");

  let activeSample = getCurrentSampleFallback();
  let lastDiagKey = "";
  let userEditedDraft = false;
  let highlightTimer = null;

  function highlightCard(cardId) {
    const target = document.getElementById(cardId);
    if (!target) return;
    document.querySelectorAll(".failure-card.is-highlighted").forEach((n) => {
      n.classList.remove("is-highlighted");
    });
    target.classList.add("is-highlighted");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    if (highlightTimer !== null) window.clearTimeout(highlightTimer);
    highlightTimer = window.setTimeout(() => {
      target.classList.remove("is-highlighted");
      highlightTimer = null;
    }, 2400);
  }

  // ---- Render Section A: 5-Step Lab Testing Process ----
  function renderLabSteps() {
    if (!stepsGrid) return;
    stepsGrid.textContent = "";
    LAB_STEPS.forEach((step) => {
      const list = el(
        "ul",
        { className: "lab-step-list" },
        step.bullets.map((b) =>
          el("li", {}, [
            el("strong", { textContent: b.lead }),
            el("span", { textContent: b.text }),
          ])
        )
      );

      const children = [
        el("div", { className: "lab-step-head" }, [
          el("div", { className: "lab-step-num-wrap" }, [
            el("span", { className: "lab-step-num mono", textContent: step.num }),
            el("span", { className: "lab-step-icon" }, [createIcon(step.icon, { size: 16 })]),
          ]),
          el("span", { className: "badge badge-neutral", textContent: step.timing }),
        ]),
        el("h3", { className: "lab-step-title", textContent: step.title }),
        list,
      ];

      if (step.actionLabel) {
        const btn = el("button", {
          type: "button",
          className: "btn btn-primary btn-sm lab-step-cta",
          textContent: step.actionLabel,
        });
        btn.addEventListener("click", () => {
          if (onOpenEntryModal) onOpenEntryModal(activeSample);
        });
        children.push(btn);
      }

      stepsGrid.appendChild(el("article", { className: "lab-step-card" }, children));
    });
  }

  // ---- Render Section B: 6 Failure-Scenario Action Cards ----
  function renderFailureCards() {
    if (!failureGrid) return;
    failureGrid.textContent = "";
    FAILURE_SCENARIOS.forEach((sc) => {
      const list = el(
        "ul",
        { className: "failure-action-list" },
        sc.actions.map((a) => el("li", { textContent: a }))
      );

      const footerItems = [];
      if (sc.simHint) {
        const simBtn = el("button", {
          type: "button",
          className: "btn btn-sm",
          textContent: "Simulate Fix in Filtration Sim \u2192",
        });
        simBtn.addEventListener("click", () => {
          if (onSimulateFix) onSimulateFix(activeSample);
          else window.location.hash = "#/filtration-sim";
        });
        footerItems.push(simBtn);
      } else {
        const escBtn = el("button", {
          type: "button",
          className: "btn btn-danger btn-sm",
          textContent: "Jump to Authority Contacts \u2193",
        });
        escBtn.addEventListener("click", () => {
          const sec = document.getElementById("testing-sec-authorities");
          if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        footerItems.push(escBtn);
      }

      failureGrid.appendChild(
        el("article", { id: sc.id, className: `failure-card tone-${sc.tone}` }, [
          el("div", { className: "failure-card-head" }, [
            el("span", { className: `badge ${sc.badgeCls}`, textContent: sc.badge }),
          ]),
          el("h3", { className: "failure-card-title", textContent: sc.title }),
          el("p", { className: "failure-card-trigger", textContent: sc.trigger }),
          list,
          el("div", { className: "failure-card-foot" }, footerItems),
        ])
      );
    });
  }

  // ---- Render Section C: 4-Step Escalation Ladder + 7 Authority Cards ----
  function renderAuthorities() {
    if (escalationGrid) {
      escalationGrid.textContent = "";
      ESCALATION_STEPS.forEach((step) => {
        escalationGrid.appendChild(
          el("article", { className: "escalation-card" }, [
            el("span", { className: "escalation-num mono", textContent: `STEP ${step.num}` }),
            el("h3", { className: "escalation-title", textContent: step.title }),
            el("p", { className: "escalation-text", textContent: step.text }),
          ])
        );
      });
    }

    if (authorityGrid) {
      authorityGrid.textContent = "";
      AUTHORITIES.forEach((auth) => {
        const contactRows = [];

        if (auth.helpline) {
          contactRows.push(
            el("div", { className: "auth-contact-row" }, [
              el("span", { className: "auth-contact-key mono", textContent: "Helpline" }),
              el("div", { className: "auth-contact-val" }, [
                el("a", {
                  className: "auth-link mono",
                  href: `tel:${auth.helpline.replace(/[^0-9+]/g, "")}`,
                  textContent: auth.helpline,
                }),
                auth.helplineNote
                  ? el("span", { className: "muted", textContent: ` (${auth.helplineNote})` })
                  : null,
              ]),
            ])
          );
        }

        if (auth.email) {
          const emailCopyBtn = el("button", {
            type: "button",
            className: "auth-copy-btn",
            "aria-label": `Copy ${auth.email}`,
            textContent: "Copy",
          });
          emailCopyBtn.addEventListener("click", async () => {
            const pack = I18N.testingGuide[getLang()] || I18N.testingGuide.en;
            try {
              await copyTextToClipboard(auth.email);
              flashCopiedLabel(emailCopyBtn, pack.contactLabels.copied, pack.contactLabels.copy);
              if (toast) toast(`Copied ${auth.email}.`, "success");
            } catch {
              if (toast) toast("Copy failed — please copy the address manually.", "error");
            }
          });
          contactRows.push(
            el("div", { className: "auth-contact-row" }, [
              el("span", { className: "auth-contact-key mono", textContent: "Email" }),
              el("div", { className: "auth-contact-val auth-email-row" }, [
                el("a", {
                  className: "auth-link mono",
                  href: buildGmailComposeUrl({ to: auth.email }),
                  target: "_blank",
                  rel: "noopener noreferrer",
                  title: `Compose email to ${auth.email} in Gmail Web`,
                  textContent: auth.email,
                }),
                emailCopyBtn,
              ]),
            ])
          );
        }

        if (auth.location) {
          contactRows.push(
            el("div", { className: "auth-contact-row" }, [
              el("span", { className: "auth-contact-key mono", textContent: "Office" }),
              el("span", { className: "auth-contact-val muted", textContent: auth.location }),
            ])
          );
        }

        if (auth.portals.length > 0) {
          contactRows.push(
            el("div", { className: "auth-contact-row" }, [
              el("span", { className: "auth-contact-key mono", textContent: "Portal" }),
              el(
                "div",
                { className: "auth-portal-links" },
                auth.portals.map((p) =>
                  el("a", {
                    className: "auth-portal-pill",
                    href: p.url,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    textContent: `${p.label} \u2197`,
                  })
                )
              ),
            ])
          );
        }

        authorityGrid.appendChild(
          el("article", { className: "authority-card" }, [
            el("div", { className: "authority-card-head" }, [
              el("h3", { className: "authority-name", textContent: auth.name }),
              el("span", { className: "badge badge-neutral", textContent: auth.role }),
            ]),
            el("p", { className: "authority-when", textContent: auth.when }),
            el("div", { className: "authority-contacts" }, contactRows),
          ])
        );
      });
    }
  }

  // ---- Section B Live Diagnostic Banner Updater ----
  function renderDiagnosticBanner(sample) {
    const evalRes = evaluateActiveSample(sample);
    const dataSource = sample?.data_source === "MEASURED_FIELD" ? "MEASURED_FIELD" : "SIMULATED_ESTIMATED";
    const siteLabel = sample?.site_id || "Active Sample";
    const srcLabel = sample?.source_type || "Water Sample";

    const key = [
      dataSource,
      siteLabel,
      srcLabel,
      evalRes.tds.toFixed(1),
      evalRes.ph.toFixed(2),
      evalRes.turb.toFixed(2),
      evalRes.hard === null ? "n" : evalRes.hard.toFixed(1),
      evalRes.chl === null ? "n" : evalRes.chl.toFixed(2),
    ].join("|");
    if (key === lastDiagKey) return;
    lastDiagKey = key;

    if (diagBanner) {
      const nextCls = `testing-diag-banner tone-${evalRes.tone}`;
      if (diagBanner.className !== nextCls) diagBanner.className = nextCls;
    }

    if (diagSourceBadge) {
      const isMeas = dataSource === "MEASURED_FIELD";
      diagSourceBadge.className = `badge ${isMeas ? "badge-measured" : "badge-sim"}`;
      diagSourceBadge.textContent = isMeas ? "MEASURED FIELD" : "SIMULATED / ESTIMATED";
    }

    if (diagLinks) diagLinks.textContent = "";

    const lang = getLang();
    const pack = I18N.testingGuide[lang] || I18N.testingGuide.en;
    const tdsStr = evalRes.tds.toFixed(1);
    const phStr = evalRes.ph.toFixed(2);
    const turbStr = evalRes.turb.toFixed(2);

    if (evalRes.issues.length === 0) {
      if (diagTitle) diagTitle.textContent = pack.diagPassTitle;
      if (diagBody) {
        diagBody.textContent = pack.diagPassBody(siteLabel, srcLabel, tdsStr, phStr, turbStr);
      }
    } else {
      const count = evalRes.issues.length;
      if (diagTitle) {
        diagTitle.textContent = pack.diagWarnTitle(count, evalRes.tone === "unsafe");
      }
      if (diagBody) {
        diagBody.textContent = pack.diagWarnBody(
          siteLabel,
          srcLabel,
          evalRes.issues.map((i) => i.param).join(" · ")
        );
      }
      if (diagLinks) {
        const seen = new Set();
        evalRes.issues.forEach((issue) => {
          const pillKey = `${issue.cardId}|${issue.actionLabel}`;
          if (seen.has(pillKey)) return;
          seen.add(pillKey);
          const btn = el("button", {
            type: "button",
            className: `btn btn-sm ${issue.severity === "unsafe" ? "btn-danger" : ""}`,
            textContent: `View: ${issue.actionLabel} \u2193`,
          });
          btn.addEventListener("click", () => highlightCard(issue.cardId));
          diagLinks.appendChild(btn);
        });
      }
    }

    if (btnDiagWa) {
      const waText = evalRes.issues.length === 0
        ? `HydroGuard B16 Water Update - ${siteLabel} (${srcLabel})\nTDS: ${tdsStr} mg/L | pH: ${phStr} | Turbidity: ${turbStr} NTU\nStatus: Passes BIS IS 10500:2012 screening.\nDetails: ${window.location.origin}/#/water-guide`
        : `HydroGuard B16 Water Alert - ${siteLabel} (${srcLabel})\nTDS: ${tdsStr} mg/L | pH: ${phStr} | Turbidity: ${turbStr} NTU\nFlagged vs BIS IS 10500:2012: ${evalRes.issues.map((i) => i.param).join("; ")}\nRecommended Action: Please inspect filters/tank cleaning status promptly.\nGuide: ${window.location.origin}/#/testing-guide`;
      btnDiagWa.setAttribute("href", buildWhatsAppUrl(waText));
    }
  }

  // ---- Section D: Complaint / Escalation Draft Generator ----
  function buildComplaintDraft(sample) {
    const recipientKey = selRecipient ? selRecipient.value : "BWSSB";
    const meta = RECIPIENT_META[recipientKey] || RECIPIENT_META.BWSSB;
    const evalRes = evaluateActiveSample(sample);

    const applicant = (inpName?.value || "").trim() || "[Your Full Name]";
    const address = (inpAddress?.value || "").trim() || "[Street / Locality / Ward, Bengaluru]";
    const docket = (inpDocket?.value || "").trim();
    const notes = (inpNotes?.value || "").trim();

    const dateStr = new Date().toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const siteLabel = sample?.site_id || "PG Drinking Water Dispenser";
    const sourceType = sample?.source_type || "Drinking Water Source";
    const dataTag = sample?.data_source === "MEASURED_FIELD" ? "MEASURED_FIELD" : "SIMULATED_ESTIMATED (Replace with lab/meter value before formal filing)";

    const statusLine = evalRes.issues.length === 0
      ? "Within BIS IS 10500:2012 screening limits (preventive verification request)"
      : `OUTSIDE BIS IS 10500:2012 limits — ${evalRes.issues.map((i) => i.param).join("; ")}`;

    const subject = `Drinking Water Quality Inspection Request — ${siteLabel} (${dateStr})`;
    const lines = [
      `Date: ${dateStr}`,
      `To: ${meta.toLine}`,
      `Subject: ${subject}`,
      "",
      "Respected Sir/Madam,",
      "",
      "I am writing to report a drinking water quality concern and request timely inspection/remediation at the following location:",
      `- Site / Location Label: ${siteLabel}`,
      `- Street / Locality Address: ${address}`,
      `- Water Source Type: ${sourceType}`,
    ];
    if (docket) lines.push(`- Prior Docket / Reference No.: ${docket}`);
    lines.push(
      "",
      "Recorded Water Quality Screening Summary (HydroGuard B16):",
      `- Data Tag: ${dataTag}`,
      `- TDS: ${evalRes.tds.toFixed(1)} mg/L`,
      `- pH: ${evalRes.ph.toFixed(2)}`,
      `- Turbidity: ${evalRes.turb.toFixed(2)} NTU`
    );
    if (evalRes.hard !== null) lines.push(`- Total Hardness: ${evalRes.hard.toFixed(1)} mg/L as CaCO3`);
    if (evalRes.chl !== null) lines.push(`- Free Residual Chlorine: ${evalRes.chl.toFixed(2)} mg/L`);
    lines.push(`- BIS IS 10500:2012 Screening Status: ${statusLine}`);
    if (notes) {
      lines.push("", `Additional Observations: ${notes}`);
    }
    lines.push(
      "",
      `Request: Kindly ${meta.askLine}`,
      "",
      "Please share an acknowledgement / docket reference number and expected inspection schedule.",
      "",
      "Sincerely,",
      applicant,
      address
    );

    return {
      subject,
      body: lines.join("\n"),
      email: meta.email,
      portalHint: meta.portalHint,
    };
  }

  function updateEmailLinks(subject, body, email) {
    const to = email || "";
    if (linkGmail) {
      linkGmail.setAttribute("href", buildGmailComposeUrl({ to, subject, body }));
      linkGmail.setAttribute(
        "title",
        to ? `Open pre-filled draft to ${to} in Gmail Web` : "Open pre-filled draft in Gmail Web (enter recipient manually)"
      );
    }
    if (linkWa) {
      const evalRes = evaluateActiveSample(activeSample);
      const siteLabel = activeSample?.site_id || "PG Water Dispenser";
      const waSummary = [
        `HydroGuard B16 Water Notice - ${siteLabel}`,
        `TDS: ${evalRes.tds.toFixed(1)} mg/L | pH: ${evalRes.ph.toFixed(2)} | Turbidity: ${evalRes.turb.toFixed(2)} NTU`,
        evalRes.issues.length === 0
          ? "Status: Within BIS IS 10500:2012 screening limits."
          : `BIS Alert: ${evalRes.issues.map((i) => i.param).join("; ")}`,
        `Action: Kindly review filter servicing / tank cleaning schedule.`,
        `Details: ${window.location.origin}/#/testing-guide`,
      ].join("\n");
      linkWa.setAttribute("href", buildWhatsAppUrl(waSummary));
    }
    if (linkMailto) {
      const href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      linkMailto.setAttribute("href", href);
      linkMailto.setAttribute(
        "title",
        to ? `Open draft to ${to} in your default mail app` : "Open draft in your default mail app"
      );
    }
  }

  function refreshComplaintDraft({ force = false } = {}) {
    const built = buildComplaintDraft(activeSample);
    const lang = getLang();
    const pack = I18N.testingGuide[lang] || I18N.testingGuide.en;
    const recKey = selRecipient ? selRecipient.value : "BWSSB";
    if (metaHint) {
      metaHint.textContent =
        lang === "kn" && pack.portalHints && pack.portalHints[recKey]
          ? pack.portalHints[recKey]
          : built.portalHint;
    }
    if (txtDraft && (force || !userEditedDraft)) {
      txtDraft.value = built.body;
      userEditedDraft = false;
    }
    const finalBody = txtDraft ? txtDraft.value : built.body;
    updateEmailLinks(built.subject, finalBody, built.email);
  }

  // ---- Wire Jump Tabs (Scroll without altering hash route) ----
  if (jumpTabsWrap) {
    jumpTabsWrap.querySelectorAll(".guide-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        jumpTabsWrap.querySelectorAll(".guide-tab").forEach((b) => {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        const targetId = btn.dataset.target;
        const target = targetId ? document.getElementById(targetId) : null;
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });
  }

  if (btnDiagSim) {
    btnDiagSim.addEventListener("click", () => {
      if (onSimulateFix) onSimulateFix(activeSample);
      else window.location.hash = "#/filtration-sim";
    });
  }

  // ---- Wire Complaint Generator Inputs & Buttons ----
  [selRecipient, inpName, inpAddress, inpDocket, inpNotes].forEach((node) => {
    if (!node) return;
    node.addEventListener("input", () => refreshComplaintDraft({ force: false }));
    node.addEventListener("change", () => refreshComplaintDraft({ force: false }));
  });

  if (txtDraft) {
    txtDraft.addEventListener("input", () => {
      userEditedDraft = true;
      const built = buildComplaintDraft(activeSample);
      updateEmailLinks(built.subject, txtDraft.value, built.email);
    });
  }

  if (btnRefreshDraft) {
    btnRefreshDraft.addEventListener("click", () => {
      refreshComplaintDraft({ force: true });
      if (toast) toast("Complaint draft refreshed from active sample.", "success");
    });
  }

    if (btnCopyDraft && txtDraft) {
    btnCopyDraft.addEventListener("click", async () => {
      const text = txtDraft.value || "";
      const pack = I18N.testingGuide[getLang()] || I18N.testingGuide.en;
      try {
        await copyTextToClipboard(text);
        flashCopiedLabel(btnCopyDraft, pack.contactLabels.copied, pack.contactLabels.copyComplaint);
        if (toast) toast("Complaint letter copied to clipboard.", "success");
      } catch {
        if (toast) toast("Copy failed — please select text manually.", "error");
      }
    });
  }

  // ---- External Sample Synchronization ----
  function updateFromSample(sample) {
    if (!sample || typeof sample !== "object") return;
    activeSample = { ...sample };
    renderDiagnosticBanner(activeSample);
    refreshComplaintDraft({ force: false });
  }

  window.addEventListener("hydroguard:sample-updated", (ev) => {
    const next = ev?.detail?.activeSample;
    if (next) updateFromSample(next);
  });

  function applyLanguage() {
    const lang = getLang();
    const pack = I18N.testingGuide[lang] || I18N.testingGuide.en;

    const h1 = document.getElementById("title-testing-guide");
    if (h1) h1.textContent = pack.title;
    if (h1 && h1.nextElementSibling) h1.nextElementSibling.textContent = pack.subtitle;

    if (jumpTabsWrap) {
      jumpTabsWrap.querySelectorAll(".guide-tab").forEach((btn, idx) => {
        if (pack.tabs[idx]) btn.textContent = pack.tabs[idx];
      });
    }

    const labH = document.getElementById("heading-testing-lab");
    if (labH) labH.textContent = pack.labTitle;
    if (labH && labH.nextElementSibling) labH.nextElementSibling.textContent = pack.labSub;

    const failH = document.getElementById("heading-testing-failures");
    if (failH) failH.textContent = pack.failuresTitle;
    if (failH && failH.nextElementSibling) failH.nextElementSibling.textContent = pack.failuresSub;

    const authH = document.getElementById("heading-testing-auth");
    if (authH) authH.textContent = pack.authTitle;
    if (authH && authH.nextElementSibling) authH.nextElementSibling.textContent = pack.authSub;

    if (btnDiagSim) btnDiagSim.textContent = pack.simFixBtn;
    if (btnDiagWa) btnDiagWa.textContent = pack.waAlertBtn;

    // 5-Step Lab Testing cards: full detailed bullets + timing pill + Step 5 CTA
    document.querySelectorAll("#testing-steps-grid .lab-step-card").forEach((card, idx) => {
      const t = card.querySelector(".lab-step-title");
      if (t && pack.stepTitles[idx]) t.textContent = pack.stepTitles[idx];
      const metaBadge = card.querySelector(".lab-step-head > .badge");
      if (metaBadge && pack.stepMeta[idx]) metaBadge.textContent = pack.stepMeta[idx];
      const ctaBtn = card.querySelector(".lab-step-cta");
      if (ctaBtn && pack.enterReadingCta) ctaBtn.textContent = pack.enterReadingCta;
      const list = card.querySelector(".lab-step-list");
      if (!list) return;
      list.textContent = "";
      const bulletSource = lang === "kn" && pack.stepBullets && pack.stepBullets[idx]
        ? pack.stepBullets[idx]
        : (LAB_STEPS[idx] ? LAB_STEPS[idx].bullets : []);
      bulletSource.forEach((b) => {
        list.appendChild(el("li", {}, [el("strong", { textContent: b.lead }), el("span", { textContent: b.text })]));
      });
    });

    // 6 Failure-Scenario Action cards: badge + title + trigger + ALL actions + footer buttons
    document.querySelectorAll("#testing-failure-grid .failure-card").forEach((card, idx) => {
      const sc = FAILURE_SCENARIOS[idx];
      const badge = card.querySelector(".failure-card-head .badge");
      if (badge && pack.failureBadges[idx]) badge.textContent = pack.failureBadges[idx];
      const t = card.querySelector(".failure-card-title");
      if (t && pack.failureTitles[idx]) t.textContent = pack.failureTitles[idx];
      const trig = card.querySelector(".failure-card-trigger");
      if (trig) {
        trig.textContent = lang === "kn" && pack.failureTriggers && pack.failureTriggers[idx]
          ? pack.failureTriggers[idx]
          : (sc ? sc.trigger : "");
      }
      const list = card.querySelector(".failure-action-list");
      if (list) {
        list.textContent = "";
        const actions = lang === "kn" && pack.failureActions && pack.failureActions[idx]
          ? pack.failureActions[idx]
          : (sc ? sc.actions : []);
        actions.forEach((a) => list.appendChild(el("li", { textContent: a })));
      }
      const footBtn = card.querySelector(".failure-card-foot button");
      if (footBtn && sc) {
        footBtn.textContent = sc.simHint ? pack.simFixBtn : pack.jumpAuthBtn;
      }
    });

    // 4-Step Escalation Ladder: label + title + full text
    document.querySelectorAll("#testing-escalation-grid .escalation-card").forEach((card, idx) => {
      const num = card.querySelector(".escalation-num");
      if (num && pack.escLabels[idx]) num.textContent = pack.escLabels[idx];
      const t = card.querySelector(".escalation-title");
      if (t && pack.escTitles[idx]) t.textContent = pack.escTitles[idx];
      const body = card.querySelector(".escalation-text");
      if (body && ESCALATION_STEPS[idx]) {
        body.textContent = lang === "kn" && pack.escTexts && pack.escTexts[idx]
          ? pack.escTexts[idx]
          : ESCALATION_STEPS[idx].text;
      }
    });

    // 7 Authority Contact cards: role badge + When to Contact + helpline note + contact keys (acronyms/URLs stay Latin)
    const keyMap = {
      Helpline: pack.contactLabels.helpline,
      Email: pack.contactLabels.email,
      Office: pack.contactLabels.office,
      Portal: pack.contactLabels.portal,
    };
    document.querySelectorAll("#testing-authority-grid .authority-card").forEach((card, idx) => {
      const auth = AUTHORITIES[idx];
      if (!auth) return;
      const roleBadge = card.querySelector(".authority-card-head .badge");
      if (roleBadge) {
        roleBadge.textContent = lang === "kn" && pack.authRoles && pack.authRoles[idx]
          ? pack.authRoles[idx]
          : auth.role;
      }
      const whenEl = card.querySelector(".authority-when");
      if (whenEl) {
        whenEl.textContent = lang === "kn" && pack.authWhens && pack.authWhens[idx]
          ? pack.authWhens[idx]
          : auth.when;
      }
      if (auth.helplineNote) {
        const noteSpan = card.querySelector(".auth-contact-val .muted");
        if (noteSpan) {
          const localized = lang === "kn" && pack.helplineNotes && pack.helplineNotes[auth.helplineNote]
            ? pack.helplineNotes[auth.helplineNote]
            : auth.helplineNote;
          noteSpan.textContent = ` (${localized})`;
        }
      }
    });
    document.querySelectorAll("#testing-authority-grid .auth-copy-btn").forEach((b) => {
      if (!b.classList.contains("is-copied")) b.textContent = pack.contactLabels.copy;
    });
    document.querySelectorAll("#testing-authority-grid .auth-contact-row").forEach((row) => {
      const k = row.querySelector(".auth-contact-key");
      if (!k) return;
      const orig = k.dataset.origKey || k.textContent;
      k.dataset.origKey = orig;
      if (keyMap[orig]) k.textContent = keyMap[orig];
    });

    // Complaint Generator Kannada note & localized recipient hint (draft body stays English!)
    if (compLangNote) {
      if (lang === "kn" && pack.complaintLangNote) {
        compLangNote.textContent = pack.complaintLangNote;
        compLangNote.hidden = false;
      } else {
        compLangNote.hidden = true;
        compLangNote.textContent = "";
      }
    }
    if (metaHint && selRecipient) {
      const recKey = selRecipient.value;
      const meta = RECIPIENT_META[recKey] || RECIPIENT_META.BWSSB;
      metaHint.textContent = lang === "kn" && pack.portalHints && pack.portalHints[recKey]
        ? pack.portalHints[recKey]
        : meta.portalHint;
    }

    // Force banner re-render in active language
    lastDiagKey = "";
    renderDiagnosticBanner(activeSample);
  }

  window.addEventListener("hydroguard:lang-changed", applyLanguage);

  // Initial render
  renderLabSteps();
  renderFailureCards();
  renderAuthorities();
  applyLanguage();
  refreshComplaintDraft({ force: true });

  return {
    updateFromSample,
    refresh: () => {
      const latest = getCurrentSampleFallback();
      updateFromSample(latest);
    },
  };
}

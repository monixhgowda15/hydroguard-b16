/**
 * HydroGuard B16 — Offline English / Kannada (ಕನ್ನಡ) Dictionary & data-i18n Engine
 * Shared by Water & Nutrients Guide (#/water-guide) and Water Testing Guide (#/testing-guide).
 * Persists preference in localStorage ("hydroguard_lang": "en" | "kn") and broadcasts
 * "hydroguard:lang-changed" so both pages stay synchronized.
 *
 * Strictly plain text via textContent (zero innerHTML, zero emojis).
 * Preserves Unicode chemical symbols (H₂O, Ca²⁺, Mg²⁺, HCO₃⁻, Na⁺ / K⁺, F⁻),
 * BIS IS 10500:2012 numeric units (mg/L, NTU, µm, pH), acronyms, emails, and URLs.
 */

const LANG_KEY = "hydroguard_lang";

export function getLang() {
  try {
    const stored = window.localStorage.getItem(LANG_KEY);
    return stored === "kn" ? "kn" : "en";
  } catch {
    return "en";
  }
}

export function setLang(nextLang) {
  const clean = nextLang === "kn" ? "kn" : "en";
  try {
    window.localStorage.setItem(LANG_KEY, clean);
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
  document.documentElement.lang = clean === "kn" ? "kn" : "en";
  document.body.classList.toggle("lang-kn", clean === "kn");
  applyStaticTranslations(clean);
  window.dispatchEvent(new CustomEvent("hydroguard:lang-changed", { detail: { lang: clean } }));
  return clean;
}

/**
 * Applies Kannada translations to all [data-i18n] and [data-i18n-placeholder] nodes
 * using textContent only. Snapshots original English text once in dataset.enText
 * (and dataset.enPlaceholder) so toggling EN <-> ಕನ್ನಡ is 100% lossless.
 */
export function applyStaticTranslations(lang = getLang()) {
  const isKn = lang === "kn";
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.dataset.i18n;
    if (!key) return;
    if (node.dataset.enText === undefined) {
      node.dataset.enText = node.textContent;
    }
    const nextVal = isKn && STATIC_I18N_KN[key] ? STATIC_I18N_KN[key] : node.dataset.enText;
    if (node.textContent !== nextVal) {
      node.textContent = nextVal;
    }
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
    const key = node.dataset.i18nPlaceholder;
    if (!key) return;
    if (node.dataset.enPlaceholder === undefined) {
      node.dataset.enPlaceholder = node.getAttribute("placeholder") || "";
    }
    const nextPh =
      isKn && STATIC_PLACEHOLDERS_KN[key] ? STATIC_PLACEHOLDERS_KN[key] : node.dataset.enPlaceholder;
    if (node.getAttribute("placeholder") !== nextPh) {
      node.setAttribute("placeholder", nextPh);
    }
  });
}

export function bindLangToggleButtons() {
  const buttons = Array.from(document.querySelectorAll("[data-lang-choice]"));
  const syncVisual = (lang) => {
    buttons.forEach((btn) => {
      const isMatch = btn.dataset.langChoice === lang;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
    });
  };

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      setLang(btn.dataset.langChoice || "en");
    });
  });

  window.addEventListener("hydroguard:lang-changed", (ev) => {
    syncVisual(ev?.detail?.lang || getLang());
  });

  const initial = getLang();
  document.documentElement.lang = initial === "kn" ? "kn" : "en";
  document.body.classList.toggle("lang-kn", initial === "kn");
  applyStaticTranslations(initial);
  syncVisual(initial);
}

// ---------------------------------------------------------------------------
// Static HTML data-i18n Map (Pages 1 & 2)
// ---------------------------------------------------------------------------

export const STATIC_I18N_KN = {
  // Page 1: Water & Nutrients Guide
  "wg.minerals.heading": "ಕುಡಿಯುವ ನೀರಿನಲ್ಲಿರುವ ಅಗತ್ಯ ಖನಿಜಾಂಶಗಳು (“ಪೋಷಕಾಂಶಗಳು”)",
  "wg.minerals.sub":
    "ಸಮತೋಲಿತ ಕುಡಿಯುವ ನೀರು ಕೇವಲ ಶುದ್ಧ H₂O ಅಲ್ಲ—ಅದರಲ್ಲಿ ನಿಮ್ಮ ದೇಹ ಪ್ರತಿದಿನ ಬಳಸುವ ಕರಗಿದ ಅಯಾನಿಕ್ ಖನಿಜಗಳು ನೈಸರ್ಗಿಕವಾಗಿರುತ್ತವೆ.",
  "wg.minerals.meta": "5 ಪ್ರಮುಖ ಕರಗಿದ ಖನಿಜಾಂಶಗಳು",
  "wg.filters.heading": "ದೈನಂದಿನ ಸರಳ ಮಾರ್ಗದರ್ಶಿ — ಯಾವ ಫಿಲ್ಟರ್ ಹಂತವು ಯಾವ ಸಮಸ್ಯೆಯನ್ನು ಸರಿಪಡಿಸುತ್ತದೆ?",
  "wg.filters.cta": "ಫಿಲ್ಟ್ರೇಶನ್ ಸಿಮ್ಯುಲೇಟರ್ ತೆರೆಯಿರಿ →",
  "wg.filters.colProblem": "ದೈನಂದಿನ ಸಮಸ್ಯೆ",
  "wg.filters.colStage": "ಸರಿಪಡಿಸುವ ಫಿಲ್ಟರ್ ಹಂತ",
  "wg.filters.colEffect": "ಅದು ಏನು ಮಾಡುತ್ತದೆ",
  "wg.filters.colTip": "ಸರಳ ಸಲಹೆ",
  "wg.myths.heading": "RO ಮತ್ತು ಸಾಮಾನ್ಯ ಕುಡಿಯುವ ನೀರಿನ ತಪ್ಪು ಕಲ್ಪನೆಗಳ ಪರಿಶೀಲನೆ",
  "wg.myths.sub":
    "ಬೆಂಗಳೂರಿನ PG ಗಳು ಮತ್ತು ಹಾಸ್ಟೆಲ್\u200cಗಳಲ್ಲಿ ಇರುವ ಮೂರು ಸಾಮಾನ್ಯ ತಪ್ಪು ತಿಳುವಳಿಕೆಗಳನ್ನು ಸ್ಪಷ್ಟಪಡಿಸುವ ತ್ವರಿತ ಸತ್ಯಾಂಶಗಳು.",
  "wg.footer.caption": "ಸಮುದಾಯ ಮಾರ್ಗದರ್ಶಿ · HydroGuard B16",
  "wg.footer.next": "ಮುಂದಿನ ಹಂತ: ನೀರಿನ ಪರೀಕ್ಷೆ ಮತ್ತು ಅಧಿಕಾರಿಗಳ ಮಾರ್ಗದರ್ಶಿ",

  // Page 2: Water Testing & Authority Guide
  "tg.lab.meta": "5 ಹಂತದ ಪ್ರಕ್ರಿಯೆ",
  "tg.failures.meta": "6 ವೈಫಲ್ಯ ಸನ್ನಿವೇಶಗಳು",
  "tg.diag.kicker": "ಪ್ರಸ್ತುತ ಮಾದರಿಯ BIS ಪರಿಶೀಲನೆ",
  "tg.auth.meta": "7 ಅಧಿಕೃತ ಸಂಸ್ಥೆಗಳು",
  "tg.auth.disclaimer":
    "ಅಧಿಕೃತ ಕಾನೂನು ದೂರುಗಳನ್ನು ಸಲ್ಲಿಸುವ ಮೊದಲು ವಾರ್ಡ್-ಮಟ್ಟದ ಸಹಾಯಕ ಕಾರ್ಯನಿರ್ವಾಹಕ ಅಭಿಯಂತರ (AEE) ದೂರವಾಣಿ ಸಂಖ್ಯೆಗಳು ಅಥವಾ ನವೀಕರಿಸಿದ ಅಧಿಕಾರಿಗಳ ಇಮೇಲ್\u200cಗಳನ್ನು ಲಿಂಕ್ ಮಾಡಲಾದ .gov.in ಪೋರ್ಟಲ್\u200cನಲ್ಲಿ ನೇರವಾಗಿ ಪರಿಶೀಲಿಸಿ.",
  "tg.comp.heading": "ಒಂದು-ಕ್ಲಿಕ್ ಅಧಿಕೃತ ದೂರು / ಮೇಲ್ಮನವಿ ಪತ್ರ ಜನರೇಟರ್",
  "tg.comp.refresh": "ಪ್ರಸ್ತುತ ಮಾದರಿಯಿಂದ ನವೀಕರಿಸಿ",
  "tg.comp.lblRecipient": "ಅಧಿಕಾರಿ / ಸ್ವೀಕರಿಸುವವರು",
  "tg.comp.optBwssb": "BWSSB (ಕಾವೇರಿ / ಚರಂಡಿ ನೀರು ಮಿಶ್ರಣ)",
  "tg.comp.optGba": "GBA ವಾರ್ಡ್ ಕಚೇರಿ (ಒಳಚರಂಡಿ / ನೈರ್ಮಲ್ಯ)",
  "tg.comp.optFssai": "FSSAI (20L ಕ್ಯಾನ್ / RO ರೀಫಿಲ್ ಅಂಗಡಿ)",
  "tg.comp.optPg": "PG ನಿರ್ವಹಣೆ / ಕಟ್ಟಡದ ಮಾಲೀಕರು",
  "tg.comp.lblName": "ಅರ್ಜಿದಾರರ ಹೆಸರು (ಐಚ್ಛಿಕ)",
  "tg.comp.lblDocket": "ಹಿಂದಿನ ದೂರು ಸಂಖ್ಯೆ (ಮೇಲ್ಮನವಿ ಆಗಿದ್ದರೆ)",
  "tg.comp.lblAddress": "ರಸ್ತೆ / ಪ್ರದೇಶ / ವಾರ್ಡ್ ವಿಳಾಸ",
  "tg.comp.lblNotes": "ಹೆಚ್ಚುವರಿ ಅವಲೋಕನಗಳು",
  "tg.comp.lblDraft": "ಸಿದ್ಧವಾದ ದೂರು ಪತ್ರ (ತಿದ್ದುಪಡಿ ಮಾಡಬಹುದು)",
  "tg.comp.privacyNote":
    "ನಿಮ್ಮ ಬ್ರೌಸರ್\u200cನಲ್ಲೇ ಸಿದ್ಧವಾಗುತ್ತದೆ — ಅರ್ಜಿದಾರರ ಹೆಸರು ಮತ್ತು ವಿಳಾಸವನ್ನು HydroGuard ಎಂದಿಗೂ ಅಪ್\u200cಲೋಡ್ ಅಥವಾ ಉಳಿಸುವುದಿಲ್ಲ.",
  "tg.comp.btnGmail": "Gmail ನಲ್ಲಿ ತೆರೆಯಿರಿ",
  "tg.comp.btnWa": "WhatsApp ಮೂಲಕ ಹಂಚಿಕೊಳ್ಳಿ",
  "tg.comp.btnCopy": "ದೂರು ಪಠ್ಯ ಕಾಪಿ ಮಾಡಿ",
  "tg.comp.btnMailto": "ಇತರ ಮೇಲ್ ಅಪ್ಲಿಕೇಶನ್",
  "tg.footer.prev": "ಹಿಂದಿನದು: ನೀರು ಮತ್ತು ಖನಿಜಾಂಶಗಳ ಮಾರ್ಗದರ್ಶಿ",
  "tg.footer.next": "ಮುಂದಿನ ಹಂತ: PG ಪಾರದರ್ಶಕತೆ ಮತ್ತು ಲಾಗ್",
};

export const STATIC_PLACEHOLDERS_KN = {
  "tg.comp.phName": "ಕಳುಹಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಹೆಸರು ನಮೂದಿಸಿ",
  "tg.comp.phDocket": "ಉದಾ., BWSSB-2026-XXXXX",
  "tg.comp.phAddress": "ಸಲ್ಲಿಸುವ ಮೊದಲು PG / ಕಟ್ಟಡದ ವಿಳಾಸ ನಮೂದಿಸಿ",
  "tg.comp.phNotes": "ಉದಾ., ಟ್ಯಾಂಕರ್ ನೀರು ತುಂಬಿದ ನಂತರ ವಾಸನೆ ಕಂಡುಬಂದಿದೆ",
};

// ---------------------------------------------------------------------------
// Dynamic Content Dictionaries (Pages 1 & 2)
// ---------------------------------------------------------------------------

export const I18N = {
  waterGuide: {
    en: {
      title: "Water & Nutrients Guide",
      subtitle:
        "A plain-English guide to essential dissolved minerals, BIS IS 10500:2012 limits, and how HydroGuard B16 checks drinking water quality—designed for PG residents, guests, and evaluators.",
      enterBtn: "Enter Your Water Reading",
      reportBtn: "Report a Water Issue",
      translatorKicker: "Plain-English Live Water Translator",
      testSimBtn: "Test This Water in Filtration Sim \u2192",
      tabs: {
        all: "All",
        minerals: "Essential Minerals",
        parameters: "Measured Parameters",
        myths: "RO & Myth Check",
      },
      mineralLabels: {
        bodyRole: "Role in the Body",
        waterRole: "Role in Water",
        healthyContext: "Healthy Context",
      },
      minerals: {
        calcium: {
          title: "Calcium",
          subtitle: "Calcium Ions",
          bodyRole: "Supports bone and dental strength, muscle contraction, and normal cardiovascular signaling.",
          waterRole:
            "Contributes to natural crisp taste and protective mineral balance; excessive levels cause white hardness scaling in kettles and RO membranes.",
          contextTag: "BIS acceptable <= 75 mg/L (permissible 200 mg/L)",
        },
        magnesium: {
          title: "Magnesium",
          subtitle: "Magnesium Ions",
          bodyRole: "Essential for over 300 enzyme reactions, nerve stability, energy metabolism, and heart rhythm.",
          waterRole:
            "Gives drinking water a fresh, clean mouthfeel; deficiency in demineralized water contributes to flat taste.",
          contextTag: "BIS acceptable <= 30 mg/L (permissible 100 mg/L)",
        },
        bicarbonates: {
          title: "Bicarbonates",
          subtitle: "Natural pH Buffer",
          bodyRole: "Aids natural acid-base balance and mild digestive comfort.",
          waterRole:
            "Acts as water's natural pH buffer—keeping pH stable in the healthy 6.5–8.5 band and preventing acidic pipe corrosion.",
          contextTag: "Buffers pH inside BIS 6.5 – 8.5 safe band",
        },
        sodium_potassium: {
          title: "Trace Sodium & Potassium",
          subtitle: "Electrolyte Balance",
          bodyRole: "Regulate cellular hydration, nerve impulses, and fluid balance.",
          waterRole:
            "Beneficial in small natural trace amounts; overly high sodium (often from saline borewells or salt-based softeners) makes water taste salty and is discouraged for hypertension.",
          contextTag: "Trace natural amounts ideal; avoid salty excess",
        },
        fluoride: {
          title: "Trace Fluoride",
          subtitle: "Enamel Balance Mineral",
          bodyRole: "Strengthens tooth enamel and prevents cavities at low trace levels (~0.5–1.0 mg/L).",
          waterRole:
            "A classic \"balance\" mineral—beneficial in trace amounts, but excess (> 1.5 mg/L) risks dental and skeletal fluorosis. Educational context (not directly probed by the Arduino node).",
          contextTag: "BIS acceptable <= 1.0 mg/L (permissible 1.5 mg/L)",
        },
      },
      filterRows: [
        {
          problem: "Muddy or rusty water",
          clue: "Visible haze, silt, or orange specks (> 1 NTU)",
          badge: "STAGE 1",
          stage: "Sediment Filter (5 µm PP)",
          effect: "Traps sand, clay, silt & rust (-70% turbidity)",
          note: "Essential before UV-C and RO to prevent shadowing and fouling.",
        },
        {
          problem: "Chlorine smell or off-taste",
          clue: "Swimming-pool odor (> 1.0 mg/L free chlorine)",
          badge: "STAGE 2",
          stage: "Activated Carbon (GAC/CTO)",
          effect: "Strips chlorine (-90%), odors & organics (-3% TDS)",
          note: "Protects TFC RO membranes from chlorine oxidation damage.",
        },
        {
          problem: "High borewell TDS or hardness",
          clue: "Salty taste, kettle scaling (> 500 mg/L TDS)",
          badge: "STAGE 3",
          stage: "RO Membrane (75–100 GPD)",
          effect: "Reduces TDS (-90%) & hardness (-92%)",
          note: "Produces ~72% reject water (~2.57 L wasted per 1 L out); use bypass or reuse drain water.",
        },
        {
          problem: "Bacteria or microbes",
          clue: "Overhead tank storage or low residual chlorine",
          badge: "STAGE 4",
          stage: "UV-C Sterilizer (11W)",
          effect: "99.9% estimated microbial inactivation",
          note: "Zero water wasted and preserves minerals; requires turbidity <= 5.0 NTU.",
        },
        {
          problem: "Flat, low-TDS RO water",
          clue: "TDS < 50 mg/L or slightly acidic pH (< 6.5)",
          badge: "STAGE 5",
          stage: "Remineralizer (Calcite)",
          effect: "Restores +35 to +55 mg/L Ca/Mg & lifts pH (+0.45)",
          note: "Brings over-purified RO output back into balanced drinking taste.",
        },
      ],
      mythLabels: {
        myth: "Common Myth",
        fact: "Water Science Fact",
      },
      myths: [
        {
          tag: "TDS MYTH",
          myth: "Zero or 20 mg/L TDS RO water is always the purest and healthiest.",
          fact: "Ultra-low TDS (< 50 mg/L) strips away natural Calcium, Magnesium, and Bicarbonates. It can taste flat, drift slightly acidic (pH < 6.5), and misses balanced electrolyte nutrition. Aim for 50–300 mg/L.",
        },
        {
          tag: "HARDNESS MYTH",
          myth: "Boiling high-TDS borewell water lowers its TDS and hardness.",
          fact: "Boiling kills bacteria and viruses, but dissolved salts do not evaporate—water turns to steam and leaves salts behind, slightly increasing TDS. Only RO desalination lowers dissolved TDS.",
        },
        {
          tag: "UV-C MYTH",
          myth: "A UV-C purifier sterilizes water equally well even if it looks cloudy.",
          fact: "Suspended silt, clay, and rust above 5.0 NTU act like physical shields that block UV-C rays from reaching microbes. Always run cloudy water through a 5 µm sediment filter first.",
        },
      ],
      roCalloutTitle: "Why Zero-TDS RO Water Isn't Always Healthier",
      roCalloutBody:
        "Drinking water is not just H₂O. When an RO purifier pushes TDS below 50 mg/L, it strips away beneficial Calcium (Ca²⁺), Magnesium (Mg²⁺), and Bicarbonates (HCO₃⁻) along with contaminants—leaving water flat-tasting, slightly acidic, and mineral-depleted. A Remineralizer / TDS Controller restores healthy minerals for high-TDS borewell water, while bypassing RO on low-TDS Cauvery water preserves natural balance and avoids ~2.57 L of reject water wasted per liter purified.",
      paramsTitle: "What Each Measured Parameter Tells You",
      paramsSub:
        "The live dot on each BIS IS 10500:2012 range bar tracks the currently active water sample. Select any card to view low, ideal, and high guidance.",
      expandAll: "Expand All",
      collapseAll: "Collapse All",
      lowLabel: "If Too Low",
      idealLabel: "Ideal Zone",
      highLabel: "If Too High",
      probeKicker: "HOW HYDROGUARD CHECKS IT:",
      verdicts: {
        safeHeadline: "Balanced & Ready to Drink",
        safeBody: (tds, ph, turb) =>
          `Your current sample (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) sits right inside the healthy BIS IS 10500:2012 zone with natural Calcium, Magnesium, and Bicarbonates preserved. No RO membrane is needed here—routine sediment, carbon, and UV-C care keeps it safe without wasting reject water.`,
        overHeadline: "Over-Purified (Low Minerals)",
        overBody: (tds, ph, turb) =>
          `Your current sample (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) is over-purified (< 50 mg/L). Beneficial minerals like Calcium and Magnesium have been stripped too low, which can taste flat and drift mildly acidic. A calcite remineralizer or slight RO TDS bypass brings it back into the ideal 50–300 mg/L band.`,
        cautionHeadline: "Usable With Targeted Filtration",
        cautionBody: (tds, ph, turb) =>
          `Your current sample (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) is within permissible or caution limits. Elevated TDS, hardness, chlorine imbalance, or mild cloudiness should be treated with the appropriate filter stage before drinking.`,
        unsafeHeadline: "Needs Treatment Before Drinking",
        unsafeBody: (tds, ph, turb) =>
          `Your current sample (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) is outside safe BIS IS 10500:2012 limits. Treat the water source properly and verify safe readings before drinking directly.`,
      },
      params: {
        tds: {
          name: "TDS — Total Dissolved Solids",
          def: "Total amount of dissolved minerals (Calcium, Magnesium, Bicarbonates) and salts in your water.",
          tooLow: "< 50 mg/L — Over-purified RO output. Beneficial Ca/Mg minerals stripped too low; flat taste and mildly acidic drift risk.",
          ideal: "50–300 mg/L (optimal balanced) · up to 500 mg/L BIS acceptable. Crisp natural taste with healthy dissolved minerals.",
          tooHigh: "501–2000 mg/L permissible only if no alternate source (RO recommended); > 2000 mg/L unsafe for direct drinking.",
          note: "High TDS does not tell you which specific salts are present, but signals heavy borewell/tanker mineral load; ultra-low TDS signals stripped essential minerals.",
        },
        ph: {
          name: "pH — Acidity vs. Alkalinity",
          def: "How acidic (< 7), neutral (7), or alkaline (> 7) the water is on a 0–14 scale.",
          tooLow: "< 6.5 — Acidic water. Metallic or sour taste; can slowly corrode metal pipes and leach trace metals into water.",
          ideal: "6.5–8.5 — BIS safe band (6.8–7.8 feels freshest). Balanced chemistry and comfortable on teeth, pipes, and stomach.",
          tooHigh: "> 8.5 — Too alkaline. Bitter or soapy taste, heavy mineral scaling, and reduced chlorine disinfection effectiveness.",
          note: "BIS IS 10500:2012 permits no relaxation outside 6.5–8.5 because extreme pH affects taste, plumbing safety, and disinfection.",
        },
        turbidity: {
          name: "Turbidity — Water Cloudiness",
          def: "Suspended silt, clay, rust, or organic particles floating in water and scattering light.",
          tooLow: "Near 0 NTU is ideal—there is no downside to crystal-clear drinking water.",
          ideal: "<= 1.0 NTU — Crystal clear BIS acceptable range; UV-C light penetrates cleanly for effective sterilization.",
          tooHigh: "1.01–5.0 NTU noticeable haze (sediment filter recommended); > 5.0 NTU unsafe—shields microbes and fouls RO membranes.",
          note: "Beyond looking dirty, suspended particles act like physical shields that block UV-C light, making UV sterilizers ineffective when turbidity exceeds 5 NTU.",
        },
        hardness: {
          name: "Total Hardness — as CaCO3",
          def: "Combined concentration of dissolved Calcium and Magnesium salts in the water.",
          tooLow: "Very soft water (< 30 mg/L) often pairs with low-TDS RO water and contributes fewer dietary Calcium/Magnesium ions.",
          ideal: "<= 200 mg/L as CaCO3 — BIS acceptable range; balanced mineral feel with minimal kettle or tap scaling.",
          tooHigh: "201–600 mg/L leaves white deposits and reduces soap lather; > 600 mg/L unsafe with heavy scaling and early RO fouling.",
          note: "Moderate hardness supplies useful dietary minerals, while very hard borewell water leaves chalky white scale in kettles and clogs RO membranes early.",
        },
        chlorine: {
          name: "Free Residual Chlorine",
          def: "Small protective amount of active chlorine left after municipal water treatment.",
          tooLow: "< 0.2 mg/L — Limited protection against bacteria regrowing in overhead tanks or long pipelines (use UV-C at the tap).",
          ideal: "0.2–1.0 mg/L — Safe disinfected residual keeping stored municipal water protected without overpowering taste.",
          tooHigh: "> 1.0 mg/L — Harsh chemical smell and taste; easily removed by an Activated Carbon (GAC/CTO) filter stage.",
          note: "Municipal Cauvery water keeps a tiny residual so bacteria do not regrow while traveling through pipes and overhead PG tanks.",
        },
        temp_c: {
          name: "Water Temperature",
          def: "Thermal state of the water sample measured at the intake chamber.",
          tooLow: "Cool water (< 15 °C) tastes refreshing and slows microbial growth, though uncompensated TDS meters can read slightly low.",
          ideal: "15–30 °C — Typical Bengaluru ambient drinking range (TDS polynomial calibrated to 25.0 °C reference).",
          tooHigh: "Warm stagnant rooftop tanks (> 30 °C) taste flat and encourage faster microbial regrowth—clean tanks every 90 days.",
          note: "Electrical conductivity rises ~2% per °C, so HydroGuard measures temperature to apply automatic compensation for accurate TDS readings.",
        },
      },
      poll: {
        title: "Quick Community Feedback (2 Clicks · Anonymous)",
        sub: "Help us evaluate whether HydroGuard B16 makes drinking-water quality easier to understand.",
        q1: "1. Did this guide help you understand your drinking water quality?",
        q2: "2. Will you ask your PG warden/caretaker about the last filter or tank cleaning date?",
        q1Opts: {
          YES_CLEARLY: "Yes, clearly",
          SOMEWHAT: "Somewhat",
          NOT_REALLY: "Not really",
        },
        q2Opts: {
          YES_DEFINITELY: "Yes, definitely",
          MAYBE: "Maybe",
          ALREADY_KNOW: "Already know",
        },
        submit: "Submit Feedback",
        thanksTitle: "Thank you for your feedback!",
        thanksSub: "Your anonymous response is saved as live community evidence (MEASURED_FIELD).",
        selectBoth: "Please select one option for both questions.",
      },
    },
    kn: {
      title: "ನೀರು ಮತ್ತು ಖನಿಜಾಂಶಗಳ ಮಾರ್ಗದರ್ಶಿ",
      subtitle:
        "ಕುಡಿಯುವ ನೀರಿನಲ್ಲಿರುವ ಅಗತ್ಯ ಖನಿಜಾಂಶಗಳು, BIS IS 10500:2012 ಮಿತಿಗಳು ಮತ್ತು HydroGuard B16 ನೀರಿನ ಗುಣಮಟ್ಟವನ್ನು ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತದೆ ಎಂಬುದರ ಸರಳ ಕನ್ನಡ ಮಾರ್ಗದರ್ಶಿ.",
      enterBtn: "ನೀರಿನ ಅಳತೆ ದಾಖಲಿಸಿ",
      reportBtn: "ನೀರಿನ ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ",
      translatorKicker: "ಸರಳ ಲೈವ್ ನೀರಿನ ವಿಶ್ಲೇಷಣೆ",
      testSimBtn: "ಫಿಲ್ಟ್ರೇಶನ್ ಸಿಮ್ಯುಲೇಟರ್\u200cನಲ್ಲಿ ಪರೀಕ್ಷಿಸಿ \u2192",
      tabs: {
        all: "ಎಲ್ಲಾ",
        minerals: "ಅಗತ್ಯ ಖನಿಜಾಂಶಗಳು",
        parameters: "ಅಳೆಯುವ ಮಾನದಂಡಗಳು",
        myths: "RO ಮತ್ತು ಸತ್ಯಾಂಶ",
      },
      mineralLabels: {
        bodyRole: "ದೇಹದಲ್ಲಿ ಪಾತ್ರ",
        waterRole: "ನೀರಿನಲ್ಲಿ ಪಾತ್ರ",
        healthyContext: "ಆರೋಗ್ಯಕರ ಮಿತಿ",
      },
      minerals: {
        calcium: {
          title: "ಕ್ಯಾಲ್ಸಿಯಂ (Calcium)",
          subtitle: "ಕ್ಯಾಲ್ಸಿಯಂ ಅಯಾನುಗಳು",
          bodyRole: "ಮೂಳೆ ಮತ್ತು ಹಲ್ಲುಗಳ ಬಲ, ಸ್ನಾಯುಗಳ ಚಲನೆ ಹಾಗೂ ಸಾಮಾನ್ಯ ಹೃದಯದ ಕಾರ್ಯನಿರ್ವಹಣೆಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ.",
          waterRole:
            "ನೀರಿಗೆ ನೈಸರ್ಗಿಕ ತಾಜಾ ರುಚಿ ಮತ್ತು ಖನಿಜ ಸಮತೋಲನ ನೀಡುತ್ತದೆ; ಅತಿಯಾದ ಪ್ರಮಾಣ ಕೆಟಲ್ ಮತ್ತು RO ಮೆಂಬ್ರೇನ್\u200cನಲ್ಲಿ ಬಿಳಿ ಕಲೆ (ಸ್ಕೇಲಿಂಗ್) ಉಂಟುಮಾಡುತ್ತದೆ.",
          contextTag: "BIS ಸ್ವೀಕಾರಾರ್ಹ <= 75 mg/L (ಅನುಮತಿಸಲ್ಪಟ್ಟ 200 mg/L)",
        },
        magnesium: {
          title: "ಮೆಗ್ನೀಸಿಯಂ (Magnesium)",
          subtitle: "ಮೆಗ್ನೀಸಿಯಂ ಅಯಾನುಗಳು",
          bodyRole: "300 ಕ್ಕೂ ಹೆಚ್ಚು ಕಿಣ್ವ ಕ್ರಿಯೆಗಳು, ನರಗಳ ಸ್ಥಿರತೆ, ಶಕ್ತಿ ಚಯಾಪಚಯ ಮತ್ತು ಹೃದಯದ ಲಯಕ್ಕೆ ಅಗತ್ಯ.",
          waterRole:
            "ಕುಡಿಯುವ ನೀರಿಗೆ ತಾಜಾ ಮತ್ತು ಸ್ವಚ್ಛ ರುಚಿ ನೀಡುತ್ತದೆ; ಖನಿಜರಹಿತ ನೀರಿನಲ್ಲಿ ಇದರ ಕೊರತೆ ರುಚಿ ಸಪ್ಪೆಯಾಗುವಂತೆ ಮಾಡುತ್ತದೆ.",
          contextTag: "BIS ಸ್ವೀಕಾರಾರ್ಹ <= 30 mg/L (ಅನುಮತಿಸಲ್ಪಟ್ಟ 100 mg/L)",
        },
        bicarbonates: {
          title: "ಬೈಕಾರ್ಬೋನೇಟ್ಸ್ (Bicarbonates)",
          subtitle: "ನೈಸರ್ಗಿಕ pH ಬಫರ್",
          bodyRole: "ದೇಹದ ನೈಸರ್ಗಿಕ ಆಮ್ಲ-ಕ್ಷಾರ ಸಮತೋಲನ ಮತ್ತು ಜೀರ್ಣಕ್ರಿಯೆಯ ಆರಾಮಕ್ಕೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ.",
          waterRole:
            "ನೀರಿನ ನೈಸರ್ಗಿಕ pH ಬಫರ್ ಆಗಿ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ—pH ಅನ್ನು 6.5–8.5 ಸುರಕ್ಷಿತ ಮಿತಿಯಲ್ಲಿರಿಸಿ ಆಮ್ಲೀಯ ಪೈಪ್ ತುಕ್ಕು ತಡೆಯುತ್ತದೆ.",
          contextTag: "BIS 6.5–8.5 ಸುರಕ್ಷಿತ ಮಿತಿಯಲ್ಲಿ pH ಸಮತೋಲನ",
        },
        sodium_potassium: {
          title: "ಸೋಡಿಯಂ ಮತ್ತು ಪೊಟ್ಯಾಸಿಯಂ (Trace)",
          subtitle: "ಎಲೆಕ್ಟ್ರೋಲೈಟ್ ಸಮತೋಲನ",
          bodyRole: "ಜೀವಕೋಶಗಳ ಜಲಸಂಚಯನ, ನರ ಸಂಕೇತಗಳು ಮತ್ತು ದ್ರವ ಸಮತೋಲನವನ್ನು ನಿಯಂತ್ರಿಸುತ್ತವೆ.",
          waterRole:
            "ಅಲ್ಪ ನೈಸರ್ಗಿಕ ಪ್ರಮಾಣದಲ್ಲಿ ಉಪಯುಕ್ತ; ಅತಿಯಾದ ಸೋಡಿಯಂ (ಉಪ್ಪು ಬೋರ್\u200cವೆಲ್ ಅಥವಾ ಸಾಫ್ಟ್\u200cನರ್\u200cಗಳಿಂದ) ನೀರನ್ನು ಉಪ್ಪು ರುಚಿಗೆ ತಿರುಗಿಸುತ್ತದೆ ಮತ್ತು ಅಧಿಕ ರಕ್ತದೊತ್ತಡಕ್ಕೆ ಹಿತವಲ್ಲ.",
          contextTag: "ಅಲ್ಪ ನೈಸರ್ಗಿಕ ಪ್ರಮಾಣ ಉತ್ತಮ; ಅಧಿಕ ಉಪ್ಪು ರುಚಿ ತಪ್ಪಿಸಿ",
        },
        fluoride: {
          title: "ಫ್ಲೋರೈಡ್ (Trace Fluoride)",
          subtitle: "ಹಲ್ಲು ಎನಾಮಲ್ ಸಮತೋಲನ ಖನಿಜ",
          bodyRole: "ಕಡಿಮೆ ಪ್ರಮಾಣದಲ್ಲಿ (~0.5–1.0 mg/L) ಹಲ್ಲುಗಳ ಎನಾಮಲ್ ಬಲಪಡಿಸಿ ಕುಳಿಗಳನ್ನು ತಡೆಯುತ್ತದೆ.",
          waterRole:
            "ಇದು ಒಂದು \"ಸಮತೋಲನ\" ಖನಿಜ—ಅಲ್ಪ ಪ್ರಮಾಣದಲ್ಲಿ ಉಪಯುಕ್ತ, ಆದರೆ > 1.5 mg/L ಮೀರಿದರೆ ಹಲ್ಲು ಮತ್ತು ಮೂಳೆಯ ಫ್ಲೋರೋಸಿಸ್ ಅಪಾಯವಿರುತ್ತದೆ. (ಶೈಕ್ಷಣಿಕ ಮಾಹಿತಿ — Arduino ಸೆನ್ಸಾರ್ ನೇರವಾಗಿ ಅಳೆಯುವುದಿಲ್ಲ.)",
          contextTag: "BIS ಸ್ವೀಕಾರಾರ್ಹ <= 1.0 mg/L (ಅನುಮತಿಸಲ್ಪಟ್ಟ 1.5 mg/L)",
        },
      },
      filterRows: [
        {
          problem: "ಮಣ್ಣು ಅಥವಾ ತುಕ್ಕು ಹಿಡಿದ ನೀರು",
          clue: "ಕಾಣುವ ಮಂಜುತನ, ಕೆಸರು ಅಥವಾ ಕಿತ್ತಳೆ ಕಣಗಳು (> 1 NTU)",
          badge: "ಹಂತ 1",
          stage: "ಸೆಡಿಮೆಂಟ್ ಫಿಲ್ಟರ್ (5 µm PP)",
          effect: "ಮರಳು, ಮಣ್ಣು, ಕೆಸರು ಮತ್ತು ತುಕ್ಕನ್ನು ತಡೆಯುತ್ತದೆ (-70% turbidity)",
          note: "UV-C ಮತ್ತು RO ಗೆ ಮೊದಲು ಅಗತ್ಯ—ನೆರಳು ತಡೆ ಮತ್ತು ಮೆಂಬ್ರೇನ್ ಹಾಳಾಗುವುದನ್ನು ತಪ್ಪಿಸುತ್ತದೆ.",
        },
        {
          problem: "ಕ್ಲೋರಿನ್ ವಾಸನೆ ಅಥವಾ ಕೆಟ್ಟ ರುಚಿ",
          clue: "ಈಜುಕೊಳದಂತಹ ರಾಸಾಯನಿಕ ವಾಸನೆ (> 1.0 mg/L ಕ್ಲೋರಿನ್)",
          badge: "ಹಂತ 2",
          stage: "ಆಕ್ಟಿವೇಟೆಡ್ ಕಾರ್ಬನ್ (GAC/CTO)",
          effect: "ಕ್ಲೋರಿನ್ (-90%), ವಾಸನೆ ಮತ್ತು ಸಾವಯವ ಕಣಗಳನ್ನು ತೆಗೆಯುತ್ತದೆ (-3% TDS)",
          note: "TFC RO ಮೆಂಬ್ರೇನ್ ಅನ್ನು ಕ್ಲೋರಿನ್ ಹಾನಿಯಿಂದ ರಕ್ಷಿಸುತ್ತದೆ.",
        },
        {
          problem: "ಹೆಚ್ಚಿನ ಬೋರ್\u200cವೆಲ್ TDS ಅಥವಾ ಗಡಸುತನ",
          clue: "ಉಪ್ಪು ರುಚಿ, ಕೆಟಲ್\u200cನಲ್ಲಿ ಬಿಳಿ ಕಲೆ (> 500 mg/L TDS)",
          badge: "ಹಂತ 3",
          stage: "RO ಮೆಂಬ್ರೇನ್ (75–100 GPD)",
          effect: "TDS (-90%) ಮತ್ತು ಗಡಸುತನ (-92%) ಕಡಿಮೆ ಮಾಡುತ್ತದೆ",
          note: "~72% ತ್ಯಾಜ್ಯ ನೀರು ಉತ್ಪತ್ತಿಯಾಗುತ್ತದೆ (1 L ಗೆ ~2.57 L ವ್ಯರ್ಥ); ಬೈಪಾಸ್ ಅಥವಾ ಮರುಬಳಕೆ ಮಾಡಿ.",
        },
        {
          problem: "ಬ್ಯಾಕ್ಟೀರಿಯಾ ಅಥವಾ ಸೂಕ್ಷ್ಮಾಣುಗಳು",
          clue: "ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್ ಸಂಗ್ರಹ ಅಥವಾ ಕಡಿಮೆ ಉಳಿಕೆ ಕ್ಲೋರಿನ್",
          badge: "ಹಂತ 4",
          stage: "UV-C ಸ್ಟೆರಿಲೈಜರ್ (11W)",
          effect: "ಅಂದಾಜು 99.9% ಸೂಕ್ಷ್ಮಾಣುಗಳ ನಿಷ್ಕ್ರಿಯಗೊಳಿಸುವಿಕೆ",
          note: "ನೀರು ವ್ಯರ್ಥವಾಗುವುದಿಲ್ಲ ಮತ್ತು ಖನಿಜಗಳು ಉಳಿಯುತ್ತವೆ; turbidity <= 5.0 NTU ಇರಬೇಕು.",
        },
        {
          problem: "ಸಪ್ಪೆ, ಕಡಿಮೆ-TDS RO ನೀರು",
          clue: "TDS < 50 mg/L ಅಥವಾ ಸ್ವಲ್ಪ ಆಮ್ಲೀಯ pH (< 6.5)",
          badge: "ಹಂತ 5",
          stage: "ರಿಮಿನರಲೈಜರ್ (Calcite)",
          effect: "+35 ರಿಂದ +55 mg/L Ca/Mg ಮರುಸೇರಿಸಿ pH ಏರಿಸುತ್ತದೆ (+0.45)",
          note: "ಅತಿ-ಶುದ್ಧೀಕರಿಸಿದ RO ನೀರಿಗೆ ಮತ್ತೆ ಸಮತೋಲಿತ ರುಚಿ ನೀಡುತ್ತದೆ.",
        },
      ],
      mythLabels: {
        myth: "ಸಾಮಾನ್ಯ ತಪ್ಪು ಕಲ್ಪನೆ",
        fact: "ನೀರಿನ ವಿಜ್ಞಾನದ ಸತ್ಯ",
      },
      myths: [
        {
          tag: "TDS ತಪ್ಪು ಕಲ್ಪನೆ",
          myth: "ಶೂನ್ಯ ಅಥವಾ 20 mg/L TDS ಇರುವ RO ನೀರು ಯಾವಾಗಲೂ ಅತ್ಯಂತ ಶುದ್ಧ ಮತ್ತು ಆರೋಗ್ಯಕರ.",
          fact: "ಅತಿ ಕಡಿಮೆ TDS (< 50 mg/L) ನೈಸರ್ಗಿಕ ಕ್ಯಾಲ್ಸಿಯಂ, ಮೆಗ್ನೀಸಿಯಂ ಮತ್ತು ಬೈಕಾರ್ಬೋನೇಟ್\u200cಗಳನ್ನು ತೆಗೆದುಹಾಕುತ್ತದೆ. ಇದರಿಂದ ರುಚಿ ಸಪ್ಪೆಯಾಗಿ, ಸ್ವಲ್ಪ ಆಮ್ಲೀಯವಾಗಿ (pH < 6.5) ಮತ್ತು ಖನಿಜಗಳ ಕೊರತೆಯಾಗುತ್ತದೆ. 50–300 mg/L ಗುರಿ ಇಡಿ.",
        },
        {
          tag: "ಗಡಸುತನ ತಪ್ಪು ಕಲ್ಪನೆ",
          myth: "ಅಧಿಕ-TDS ಬೋರ್\u200cವೆಲ್ ನೀರನ್ನು ಕುದಿಸಿದರೆ ಅದರ TDS ಮತ್ತು ಗಡಸುತನ ಕಡಿಮೆಯಾಗುತ್ತದೆ.",
          fact: "ಕುದಿಸುವುದರಿಂದ ಬ್ಯಾಕ್ಟೀರಿಯಾ ಮತ್ತು ವೈರಸ್ ಸಾಯುತ್ತವೆ, ಆದರೆ ಕರಗಿದ ಲವಣಗಳು ಆವಿಯಾಗುವುದಿಲ್ಲ—ನೀರು ಆವಿಯಾಗಿ ಲವಣಗಳು ಉಳಿಯುವುದರಿಂದ TDS ಸ್ವಲ್ಪ ಹೆಚ್ಚಾಗುತ್ತದೆ. RO ಮಾತ್ರ ಕರಗಿದ TDS ಅನ್ನು ಕಡಿಮೆ ಮಾಡುತ್ತದೆ.",
        },
        {
          tag: "UV-C ತಪ್ಪು ಕಲ್ಪನೆ",
          myth: "ನೀರು ಮಂಜಾಗಿದ್ದರೂ UV-C ಪ್ಯೂರಿಫೈಯರ್ ಸೂಕ್ಷ್ಮಾಣುಗಳನ್ನು ಸಮಾನವಾಗಿ ನಾಶಪಡಿಸುತ್ತದೆ.",
          fact: "5.0 NTU ಗಿಂತ ಹೆಚ್ಚಿನ ಮಣ್ಣು, ಕೆಸರು ಮತ್ತು ತುಕ್ಕಿನ ಕಣಗಳು UV-C ಕಿರಣಗಳು ಸೂಕ್ಷ್ಮಾಣುಗಳನ್ನು ತಲುಪದಂತೆ ತಡೆಯುತ್ತವೆ. ಮಂಜಾದ ನೀರನ್ನು ಮೊದಲು 5 µm ಸೆಡಿಮೆಂಟ್ ಫಿಲ್ಟರ್ ಮೂಲಕ ಹರಿಸಿ.",
        },
      ],
      roCalloutTitle: "ಶೂನ್ಯ-TDS RO ನೀರು ಯಾವಾಗಲೂ ಆರೋಗ್ಯಕರವಲ್ಲ ಏಕೆ?",
      roCalloutBody:
        "ಕುಡಿಯುವ ನೀರು ಕೇವಲ H₂O ಮಾತ್ರವಲ್ಲ. RO ಯಂತ್ರವು TDS ಮಟ್ಟವನ್ನು 50 mg/L ಗಿಂತ ಕೆಳಕ್ಕೆ ಇಳಿಸಿದಾಗ, ಹಾನಿಕಾರಕ ಅಂಶಗಳ ಜೊತೆಗೆ ದೇಹಕ್ಕೆ ಅಗತ್ಯವಿರುವ ಕ್ಯಾಲ್ಸಿಯಂ (Ca²⁺), ಮೆಗ್ನೀಸಿಯಂ (Mg²⁺) ಮತ್ತು ಬೈಕಾರ್ಬೋನೇಟ್ (HCO₃⁻) ಖನಿಜಗಳನ್ನೂ ತೆಗೆದುಹಾಕುತ್ತದೆ. ಇದರಿಂದ ನೀರು ರುಚಿಹೀನವಾಗಿ ಮತ್ತು ಸ್ವಲ್ಪ ಆಮ್ಲೀಯವಾಗಿರುತ್ತದೆ. ಅಧಿಕ TDS ಇರುವ ಬೋರ್\u200cವೆಲ್ ನೀರಿಗೆ Remineralizer / TDS Controller ಬಳಸಿ; ಕಡಿಮೆ TDS ಇರುವ ಕಾವೇರಿ ನೀರಿಗೆ RO ತಪ್ಪಿಸಿ ಸೆಡಿಮೆಂಟ್, ಕಾರ್ಬನ್ ಮತ್ತು UV ಬಳಸಿದರೆ ಖನಿಜಗಳು ಉಳಿಯುತ್ತವೆ ಮತ್ತು 1 L ಗೆ ~2.57 L ನೀರು ವ್ಯರ್ಥವಾಗುವುದಿಲ್ಲ.",
      paramsTitle: "ಪ್ರತಿ ಅಳೆಯುವ ಮಾನದಂಡವು ಏನನ್ನು ಸೂಚಿಸುತ್ತದೆ?",
      paramsSub:
        "ಪ್ರತಿ BIS IS 10500:2012 ಪಟ್ಟಿಯ ಮೇಲಿರುವ ಚುಕ್ಕೆ ಪ್ರಸ್ತುತ ನೀರಿನ ಮಾದರಿಯನ್ನು ತೋರಿಸುತ್ತದೆ. ವಿವರ ನೋಡಲು ಯಾವುದೇ ಕಾರ್ಡ್ ಆಯ್ಕೆಮಾಡಿ.",
      expandAll: "ಎಲ್ಲವನ್ನೂ ತೆರೆಯಿರಿ",
      collapseAll: "ಎಲ್ಲವನ್ನೂ ಮುಚ್ಚಿ",
      lowLabel: "ತುಂಬಾ ಕಡಿಮೆಯಿದ್ದರೆ",
      idealLabel: "ಸೂಕ್ತ ಮಿತಿ",
      highLabel: "ತುಂಬಾ ಹೆಚ್ಚಿದ್ದರೆ",
      probeKicker: "HydroGuard ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತದೆ:",
      verdicts: {
        safeHeadline: "ಸಮತೋಲಿತ ಮತ್ತು ಕುಡಿಯಲು ಸುರಕ್ಷಿತ",
        safeBody: (tds, ph, turb) =>
          `ಪ್ರಸ್ತುತ ಮಾದರಿ (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) BIS IS 10500:2012 ಸುರಕ್ಷಿತ ಮಿತಿಯಲ್ಲಿದೆ. ನೈಸರ್ಗಿಕ ಖನಿಜಗಳು ಉಳಿದಿದ್ದು, ಇಲ್ಲಿ RO ಅಗತ್ಯವಿಲ್ಲ—ನಿಯಮಿತ ಸೆಡಿಮೆಂಟ್, ಕಾರ್ಬನ್ ಮತ್ತು UV-C ನಿರ್ವಹಣೆ ಸಾಕು.`,
        overHeadline: "ಅತಿ-ಶುದ್ಧೀಕರಿಸಿದ ನೀರು (ಕಡಿಮೆ ಖನಿಜಾಂಶ)",
        overBody: (tds, ph, turb) =>
          `ಪ್ರಸ್ತುತ ಮಾದರಿ (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) 50 mg/L ಗಿಂತ ಕಡಿಮೆ TDS ಹೊಂದಿದೆ. ಕ್ಯಾಲ್ಸಿಯಂ ಮತ್ತು ಮೆಗ್ನೀಸಿಯಂ ಖನಿಜಗಳು ಬಹಳ ಕಡಿಮೆಯಾಗಿವೆ. TDS Controller ಅಥವಾ Remineralizer ಬಳಸಿ 50–300 mg/L ಮಟ್ಟಕ್ಕೆ ತನ್ನಿ.`,
        cautionHeadline: "ಎಚ್ಚರಿಕೆ — ಸೂಕ್ತ ಫಿಲ್ಟ್ರೇಶನ್ ಅಗತ್ಯ",
        cautionBody: (tds, ph, turb) =>
          `ಪ್ರಸ್ತುತ ಮಾದರಿ (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) ಎಚ್ಚರಿಕೆ/ಅನುಮತಿಸಲ್ಪಟ್ಟ ಮಿತಿಯಲ್ಲಿದೆ. ಕುಡಿಯುವ ಮೊದಲು ಹೆಚ್ಚಿನ TDS, ಗಡಸುತನ, ಕ್ಲೋರಿನ್ ಅಥವಾ ಮಂಜುತನವನ್ನು ಸೂಕ್ತ ಫಿಲ್ಟರ್ ಹಂತದಿಂದ ಸರಿಪಡಿಸಿ.`,
        unsafeHeadline: "ಕುಡಿಯಲು ಅಸುರಕ್ಷಿತ — ತಕ್ಷಣ ಕ್ರಮ ಅಗತ್ಯ",
        unsafeBody: (tds, ph, turb) =>
          `ಪ್ರಸ್ತುತ ಮಾದರಿ (TDS ${tds} mg/L, pH ${ph}, ${turb} NTU) BIS IS 10500:2012 ಸುರಕ್ಷಿತ ಮಿತಿಗಿಂತ ಹೊರಗಿದೆ. ನೇರವಾಗಿ ಕುಡಿಯಬೇಡಿ; ಶುದ್ಧೀಕರಿಸಿ ಅಥವಾ ಪರ್ಯಾಯ ಸುರಕ್ಷಿತ ನೀರು ಬಳಸಿ.`,
      },
      params: {
        tds: {
          name: "TDS — ಕರಗಿದ ಒಟ್ಟು ಘನ ಪದಾರ್ಥಗಳು",
          def: "ನೀರಿನಲ್ಲಿ ಕರಗಿರುವ ಖನಿಜಗಳು (ಕ್ಯಾಲ್ಸಿಯಂ, ಮೆಗ್ನೀಸಿಯಂ, ಬೈಕಾರ್ಬೋನೇಟ್) ಮತ್ತು ಲವಣಗಳ ಒಟ್ಟು ಪ್ರಮಾಣ.",
          tooLow: "< 50 mg/L — ಅತಿ-ಶುದ್ಧೀಕರಿಸಿದ RO ನೀರು. ಉಪಯುಕ್ತ ಖನಿಜಗಳು ಕಡಿಮೆಯಾಗಿ ರುಚಿ ಸಪ್ಪೆಯಾಗುತ್ತದೆ ಮತ್ತು ಸ್ವಲ್ಪ ಆಮ್ಲೀಯವಾಗುವ ಸಾಧ್ಯತೆ ಇದೆ.",
          ideal: "50–300 mg/L (ಅತ್ಯುತ್ತಮ ಸಮತೋಲಿತ) · 500 mg/L ವರೆಗೆ BIS ಸ್ವೀಕಾರಾರ್ಹ ಮಿತಿ. ಶುದ್ಧ ರುಚಿ ಮತ್ತು ಆರೋಗ್ಯಕರ ಖನಿಜಾಂಶಗಳು.",
          tooHigh: "501–2000 mg/L ಪರ್ಯಾಯ ಮೂಲವಿಲ್ಲದಿದ್ದರೆ ಮಾತ್ರ ಅನುಮತಿಸಲ್ಪಟ್ಟಿದೆ (RO ಶಿಫಾರಸು); > 2000 mg/L ಕುಡಿಯಲು ಅಸುರಕ್ಷಿತ.",
          note: "ಹೆಚ್ಚಿನ TDS ಯಾವ ನಿರ್ದಿಷ್ಟ ಲವಣಗಳಿವೆ ಎಂದು ಹೇಳದಿದ್ದರೂ ಭಾರೀ ಬೋರ್\u200cವೆಲ್/ಟ್ಯಾಂಕರ್ ಲೋಡ್ ಸೂಚಿಸುತ್ತದೆ; ಅತಿ ಕಡಿಮೆ TDS ಅಗತ್ಯ ಖನಿಜಗಳ ನಷ್ಟ ಸೂಚಿಸುತ್ತದೆ.",
        },
        ph: {
          name: "pH — ಆಮ್ಲೀಯತೆ / ಕ್ಷಾರೀಯತೆ",
          def: "0–14 ಅಳತೆಯಲ್ಲಿ ನೀರು ಆಮ್ಲೀಯ (< 7), ತಟಸ್ಥ (7) ಅಥವಾ ಕ್ಷಾರೀಯ (> 7) ಆಗಿದೆಯೇ ಎಂಬುದನ್ನು ತೋರಿಸುತ್ತದೆ.",
          tooLow: "< 6.5 — ಆಮ್ಲೀಯ ನೀರು. ಲೋಹದ ಅಥವಾ ಹುಳಿ ರುಚಿ; ಪೈಪ್\u200cಗಳನ್ನು ತುಕ್ಕು ಹಿಡಿಸುವ ಸಾಧ್ಯತೆ ಇರುತ್ತದೆ.",
          ideal: "6.5–8.5 — BIS ಸುರಕ್ಷಿತ ಮಿತಿ (6.8–7.8 ಹೆಚ್ಚು ತಾಜಾ ರುಚಿ). ಹಲ್ಲು, ಪೈಪ್ ಮತ್ತು ಹೊಟ್ಟೆಗೆ ಸುರಕ್ಷಿತ.",
          tooHigh: "> 8.5 — ಹೆಚ್ಚು ಕ್ಷಾರೀಯ. ಕಹಿ/ಸೋಪ್ ರುಚಿ, ಬಿಳಿ ಕಲೆಗಳು ಮತ್ತು ಕ್ಲೋರಿನ್ ಶುದ್ಧೀಕರಣದ ಪರಿಣಾಮ ಕಡಿಮೆಯಾಗುತ್ತದೆ.",
          note: "6.5–8.5 ಮಿತಿಯ ಹೊರಗೆ BIS IS 10500:2012 ಯಾವುದೇ ಸಡಿಲಿಕೆ ನೀಡುವುದಿಲ್ಲ, ಏಕೆಂದರೆ ತೀವ್ರ pH ರುಚಿ, ಪೈಪ್ ಸುರಕ್ಷತೆ ಮತ್ತು ಶುದ್ಧೀಕರಣಕ್ಕೆ ಹಾನಿ ಮಾಡುತ್ತದೆ.",
        },
        turbidity: {
          name: "Turbidity — ನೀರಿನ ಮಂಜುತನ",
          def: "ನೀರಿನಲ್ಲಿ ತೇಲುತ್ತಿರುವ ಮಣ್ಣು, ಕೆಸರು, ತುಕ್ಕು ಅಥವಾ ಸೂಕ್ಷ್ಮ ಕಣಗಳ ಪ್ರಮಾಣ.",
          tooLow: "0 NTU ಗೆ ಹತ್ತಿರವಿರುವುದು ಉತ್ತಮ—ನೀರು ಸಂಪೂರ್ಣ ಸ್ಪಟಿಕದಂತೆ ಸ್ವಚ್ಛವಾಗಿರಬೇಕು.",
          ideal: "<= 1.0 NTU — BIS ಸ್ವೀಕಾರಾರ್ಹ ಮಿತಿ; UV-C ಕಿರಣಗಳು ಸೂಕ್ಷ್ಮಾಣುಗಳನ್ನು ಸುಲಭವಾಗಿ ನಾಶಪಡಿಸುತ್ತವೆ.",
          tooHigh: "1.01–5.0 NTU ಸ್ವಲ್ಪ ಮಂಜುತನ (ಸೆಡಿಮೆಂಟ್ ಫಿಲ್ಟರ್ ಅಗತ್ಯ); > 5.0 NTU ಅಸುರಕ್ಷಿತ—UV-C ಕಿರಣಗಳನ್ನು ತಡೆಯುತ್ತದೆ ಮತ್ತು RO ಹಾಳು ಮಾಡುತ್ತದೆ.",
          note: "ಮಂಜಾದ ನೀರಿನ ಕಣಗಳು UV-C ಬೆಳಕನ್ನು ತಡೆಯುವ ಗುರಾಣಿಯಂತೆ ವರ್ತಿಸುತ್ತವೆ; 5 NTU ಮೀರಿದರೆ UV ಸ್ಟೆರಿಲೈಜರ್ ಪರಿಣಾಮಕಾರಿಯಾಗುವುದಿಲ್ಲ.",
        },
        hardness: {
          name: "ಒಟ್ಟು ಗಡಸುತನ (Total Hardness — CaCO₃)",
          def: "ನೀರಿನಲ್ಲಿ ಕರಗಿರುವ ಕ್ಯಾಲ್ಸಿಯಂ ಮತ್ತು ಮೆಗ್ನೀಸಿಯಂ ಲವಣಗಳ ಒಟ್ಟು ಸಾಂದ್ರತೆ.",
          tooLow: "ಬಹಳ ಮೃದುವಾದ ನೀರು (< 30 mg/L) ಸಾಮಾನ್ಯವಾಗಿ ಕಡಿಮೆ TDS RO ನೀರಿನಲ್ಲಿ ಕಾಣಸಿಗುತ್ತದೆ; ಖನಿಜಾಂಶ ಕಡಿಮೆಯಿರುತ್ತದೆ.",
          ideal: "<= 200 mg/L as CaCO₃ — BIS ಸ್ವೀಕಾರಾರ್ಹ ಮಿತಿ; ಕೆಟಲ್/ಪಾತ್ರೆಗಳಲ್ಲಿ ಬಿಳಿ ಕಲೆ ಕಡಿಮೆ.",
          tooHigh: "201–600 mg/L ಬಿಳಿ ಪುಡಿ/ಕಲೆ ಮೂಡಿಸುತ್ತದೆ; > 600 mg/L ಅಸುರಕ್ಷಿತ ಮತ್ತು RO ಮೆಂಬ್ರೇನ್ ಬೇಗ ಕೆಡಿಸುತ್ತದೆ.",
          note: "ಮಧ್ಯಮ ಗಡಸುತನ ಉಪಯುಕ್ತ ಖನಿಜಗಳನ್ನು ನೀಡುತ್ತದೆ; ಅತಿ ಗಡಸಾದ ಬೋರ್\u200cವೆಲ್ ನೀರು ಕೆಟಲ್\u200cಗಳಲ್ಲಿ ಬಿಳಿ ಕಲೆ ಮತ್ತು RO ಬ್ಲಾಕೇಜ್ ಉಂಟುಮಾಡುತ್ತದೆ.",
        },
        chlorine: {
          name: "ಉಳಿಕೆ ಕ್ಲೋರಿನ್ (Free Residual Chlorine)",
          def: "ಪುರಸಭೆ/ಕಾವೇರಿ ನೀರಿನ ಶುದ್ಧೀಕರಣದ ನಂತರ ಉಳಿದಿರುವ ಸುರಕ್ಷಿತ ಪ್ರಮಾಣದ ಕ್ಲೋರಿನ್.",
          tooLow: "< 0.2 mg/L — ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್ ಮತ್ತು ಪೈಪ್\u200cಗಳಲ್ಲಿ ಬ್ಯಾಕ್ಟೀರಿಯಾ ಬೆಳೆಯುವ ಅಪಾಯ; UV-C ಬಳಸಿ.",
          ideal: "0.2–1.0 mg/L — ಸುರಕ್ಷಿತ ರಕ್ಷಣಾ ಮಟ್ಟ; ರುಚಿಗೆ ತೊಂದರೆಯಾಗದಂತೆ ಬ್ಯಾಕ್ಟೀರಿಯಾ ತಡೆಯುತ್ತದೆ.",
          tooHigh: "> 1.0 mg/L — ತೀವ್ರ ಕ್ಲೋರಿನ್ ವಾಸನೆ ಮತ್ತು ರುಚಿ; Activated Carbon ಫಿಲ್ಟರ್\u200cನಿಂದ ಸುಲಭವಾಗಿ ತೆಗೆಯಬಹುದು.",
          note: "ಪೈಪ್ ಮತ್ತು ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್\u200cಗಳಲ್ಲಿ ಬ್ಯಾಕ್ಟೀರಿಯಾ ಬೆಳೆಯದಂತೆ ಕಾವೇರಿ ನೀರಿನಲ್ಲಿ ಅಲ್ಪ ಪ್ರಮಾಣದ ಕ್ಲೋರಿನ್ ಇರಿಸಲಾಗುತ್ತದೆ.",
        },
        temp_c: {
          name: "ನೀರಿನ ತಾಪಮಾನ (Temperature)",
          def: "ಪರೀಕ್ಷೆಯ ಸಮಯದಲ್ಲಿ ನೀರಿನ ತಾಪಮಾನ (DS18B20 ಸೆನ್ಸಾರ್).",
          tooLow: "< 15 °C ತಣ್ಣಗಿನ ನೀರು ತಾಜಾ ರುಚಿ ನೀಡುತ್ತದೆ; ತಾಪಮಾನ ಸರಿಪಡಿಸದ TDS ಮೀಟರ್ ಸ್ವಲ್ಪ ಕಡಿಮೆ ತೋರಿಸಬಹುದು.",
          ideal: "15–30 °C — ಬೆಂಗಳೂರಿನ ಸಾಮಾನ್ಯ ಕುಡಿಯುವ ನೀರಿನ ತಾಪಮಾನ (25.0 °C ಆಧಾರಿತ TDS ಕ್ಯಾಲಿಬ್ರೇಶನ್).",
          tooHigh: "> 30 °C ಬೆಚ್ಚಗಿನ ಟ್ಯಾಂಕ್ ನೀರಿನಲ್ಲಿ ಸೂಕ್ಷ್ಮಾಣುಗಳ ಬೆಳವಣಿಗೆ ವೇಗವಾಗುತ್ತದೆ—90 ದಿನಗಳಿಗೊಮ್ಮೆ ಟ್ಯಾಂಕ್ ಸ್ವಚ್ಛಗೊಳಿಸಿ.",
          note: "ತಾಪಮಾನ ಪ್ರತಿ °C ಗೆ ವಿದ್ಯುತ್ ವಾಹಕತೆ ~2% ಏರುವುದರಿಂದ ನಿಖರ TDS ಅಳತೆಗೆ HydroGuard ಸ್ವಯಂಚಾಲಿತ ಸರಿಪಡಿಸುವಿಕೆ ಬಳಸುತ್ತದೆ.",
        },
      },
      poll: {
        title: "ಸಣ್ಣ ಸಮುದಾಯ ಪ್ರತಿಕ್ರಿಯೆ (2 ಕ್ಲಿಕ್ · ಅನಾಮಧೇಯ)",
        sub: "ಈ ಮಾರ್ಗದರ್ಶಿಯು ಕುಡಿಯುವ ನೀರಿನ ಗುಣಮಟ್ಟ ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ನಿಮಗೆ ಸಹಾಯ ಮಾಡಿದೆಯೇ ತಿಳಿಸಿ.",
        q1: "1. ನಿಮ್ಮ ಕುಡಿಯುವ ನೀರಿನ ಗುಣಮಟ್ಟವನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ಈ ಮಾರ್ಗದರ್ಶಿ ಸಹಾಯ ಮಾಡಿತೇ?",
        q2: "2. ಕೊನೆಯ ಫಿಲ್ಟರ್ ಬದಲಾವಣೆ ಅಥವಾ ಟ್ಯಾಂಕ್ ಸ್ವಚ್ಛಗೊಳಿಸಿದ ದಿನಾಂಕವನ್ನು PG ವಾರ್ಡನ್ ಬಳಿ ಕೇಳುತ್ತೀರಾ?",
        q1Opts: {
          YES_CLEARLY: "ಹೌದು, ಸ್ಪಷ್ಟವಾಗಿ",
          SOMEWHAT: "ಸ್ವಲ್ಪ ಮಟ್ಟಿಗೆ",
          NOT_REALLY: "ಹೆಚ್ಚಾಗಿ ಇಲ್ಲ",
        },
        q2Opts: {
          YES_DEFINITELY: "ಹೌದು, ಖಂಡಿತ",
          MAYBE: "ಇರಬಹುದು",
          ALREADY_KNOW: "ಈಗಾಗಲೇ ತಿಳಿದಿದೆ",
        },
        submit: "ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ",
        thanksTitle: "ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಗೆ ಧನ್ಯವಾದಗಳು!",
        thanksSub: "ನಿಮ್ಮ ಅನಾಮಧೇಯ ಉತ್ತರವನ್ನು MEASURED_FIELD ಸಮುದಾಯ ಮಾಹಿತಿಯಾಗಿ ದಾಖಲಿಸಲಾಗಿದೆ.",
        selectBoth: "ದಯವಿಟ್ಟು ಎರಡೂ ಪ್ರಶ್ನೆಗಳಿಗೆ ಒಂದೊಂದು ಉತ್ತರ ಆಯ್ಕೆಮಾಡಿ.",
      },
    },
  },

  // -------------------------------------------------------------------------
  // Page 2: Water Testing & Authority Guide (#/testing-guide)
  // -------------------------------------------------------------------------
  testingGuide: {
    en: {
      title: "Water Testing & Authority Guide",
      subtitle:
        "Step-by-step official lab testing instructions, remediation playbooks when water fails BIS IS 10500:2012 limits, verified Bengaluru/Karnataka authority contacts, and a one-click complaint draft generator.",
      tabs: [
        "Lab Testing Process",
        "If Water Fails Standards",
        "Contact Authorities",
        "Complaint Template",
      ],
      labTitle: "How to Get Your Water Officially Tested",
      labSub: "Follow this 5-step field-to-lab checklist for PG dispensers, apartments, and campus drinking water samples.",
      failuresTitle: "What to Do If Water Fails BIS IS 10500:2012 Standards",
      failuresSub: "Live screening reads your active HydroGuard sample first, followed by 6 practical remediation playbooks.",
      authTitle: "How to Escalate to Bengaluru & Karnataka Authorities",
      authSub: "4-step escalation ladder and verified official helplines, emails, and government portals.",
      diagPassTitle: "Current Sample Passes BIS Screening",
      diagPassBody: (site, src, tds, ph, turb) =>
        `${site} (${src}) — TDS ${tds} mg/L, pH ${ph}, Turbidity ${turb} NTU are all within BIS IS 10500:2012 limits. Browse all 6 failure guides below for future reference.`,
      diagWarnTitle: (count, unsafe) =>
        unsafe
          ? `${count} Parameter(s) Outside Safe BIS IS 10500:2012 Limits`
          : `${count} Parameter(s) Need Attention (BIS IS 10500:2012)`,
      diagWarnBody: (site, src, summary) =>
        `Active sample ${site} (${src}): ${summary}. Select a flagged item below to jump straight to the matching remediation guide.`,
      simFixBtn: "Simulate Fix in Filtration Sim \u2192",
      jumpAuthBtn: "Jump to Authority Contacts \u2193",
      waAlertBtn: "Share Alert via WhatsApp",
      enterReadingCta: "+ Enter Your Water Reading",
      complaintLangNote: "",
      stepMeta: [
        "Pre-collection",
        "2–3 min flush",
        "<= 6 hrs (microbial)",
        "24–72 hr turnaround",
        "Save to HydroGuard",
      ],
      stepTitles: [
        "Prepare the Right Container",
        "Flush & Collect Properly",
        "Label & Transport Within 6 Hours",
        "Lab Intake & BIS IS 10500:2012 Test Panel",
        "Verify & Log Results",
      ],
      failureBadges: [
        "HIGH TDS / HARDNESS",
        "LOW TDS / MINERAL DEPLETED",
        "pH OUT OF BAND",
        "HIGH TURBIDITY",
        "CHLORINE IMBALANCE",
        "CRITICAL SAFETY",
      ],
      failureTitles: [
        "High TDS (> 500 mg/L) or High Hardness (> 200 mg/L)",
        "Over-Purified / Mineral-Depleted RO Water (TDS < 50 mg/L)",
        "pH Out of Safe Band (< 6.5 Acidic or > 8.5 Alkaline)",
        "High Turbidity / Visible Particles (> 5 NTU)",
        "Low Residual Chlorine (< 0.2 mg/L) or Excess (> 1.0 mg/L)",
        "Microbial Failure (Coliform / E. coli Detected) or Sewage Smell",
      ],
      escLabels: ["STEP 01", "STEP 02", "STEP 03", "STEP 04"],
      escTitles: [
        "Document Evidence",
        "Notify PG Owner / Building Management",
        "File Official Utility / Regulatory Complaint",
        "Escalate Unresolved Issues or Health Outbreaks",
      ],
      contactLabels: {
        helpline: "Helpline",
        email: "Email",
        office: "Office",
        portal: "Portal",
        copy: "Copy",
        copied: "Copied!",
        copyComplaint: "Copy Complaint Text",
      },
    },
    kn: {
      title: "ನೀರಿನ ಪರೀಕ್ಷೆ ಮತ್ತು ಅಧಿಕಾರಿಗಳ ಮಾರ್ಗದರ್ಶಿ",
      subtitle:
        "ಅಧಿಕೃತ ಪ್ರಯೋಗಾಲಯದಲ್ಲಿ ನೀರು ಪರೀಕ್ಷಿಸುವ ಹಂತ-ಹಂತದ ವಿಧಾನ, BIS IS 10500:2012 ವಿಫಲವಾದಾಗ ತೆಗೆದುಕೊಳ್ಳಬೇಕಾದ ಕ್ರಮಗಳು, ಬೆಂಗಳೂರು/ಕರ್ನಾಟಕ ಅಧಿಕಾರಿಗಳ ಸಂಪರ್ಕಗಳು ಮತ್ತು ದೂರು ಪತ್ರ ಜನರೇಟರ್.",
      tabs: [
        "ಲ್ಯಾಬ್ ಪರೀಕ್ಷಾ ವಿಧಾನ",
        "ಮಿತಿ ವಿಫಲವಾದರೆ ಏನು ಮಾಡಬೇಕು",
        "ಅಧಿಕಾರಿಗಳನ್ನು ಸಂಪರ್ಕಿಸಿ",
        "ದೂರು ಪತ್ರ ಮಾದರಿ",
      ],
      labTitle: "ನಿಮ್ಮ ನೀರನ್ನು ಅಧಿಕೃತವಾಗಿ ಪರೀಕ್ಷಿಸುವ ವಿಧಾನ",
      labSub: "PG ಡಿಸ್ಪೆನ್ಸರ್, ಅಪಾರ್ಟ್\u200cಮೆಂಟ್ ಮತ್ತು ಕ್ಯಾಂಪಸ್ ಕುಡಿಯುವ ನೀರಿನ ಮಾದರಿಗಳಿಗಾಗಿ 5 ಹಂತದ ಪರೀಕ್ಷಾ ಕ್ರಮ.",
      failuresTitle: "ನೀರು BIS IS 10500:2012 ಮಿತಿಗೆ ವಿಫಲವಾದರೆ ಏನು ಮಾಡಬೇಕು?",
      failuresSub: "ಮೇಲಿನ ಲೈವ್ ಪರಿಶೀಲನೆ ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಮಾದರಿಯನ್ನು ತೋರಿಸುತ್ತದೆ; ಕೆಳಗೆ 6 ಪರಿಹಾರ ಮಾರ್ಗಗಳಿವೆ.",
      authTitle: "ಬೆಂಗಳೂರು ಮತ್ತು ಕರ್ನಾಟಕ ಅಧಿಕಾರಿಗಳಿಗೆ ದೂರು ನೀಡುವುದು ಹೇಗೆ",
      authSub: "4 ಹಂತದ ದೂರು ಪ್ರಕ್ರಿಯೆ ಮತ್ತು ಅಧಿಕೃತ ಸಹಾಯವಾಣಿಗಳು (BWSSB 1916, GBA 1533, FSSAI, KSPCB, 1902, 104).",
      diagPassTitle: "ಪ್ರಸ್ತುತ ಮಾದರಿ BIS ಪರಿಶೀಲನೆಯಲ್ಲಿ ಉತ್ತೀರ್ಣವಾಗಿದೆ",
      diagPassBody: (site, src, tds, ph, turb) =>
        `${site} (${src}) — TDS ${tds} mg/L, pH ${ph}, Turbidity ${turb} NTU ಎಲ್ಲವೂ BIS IS 10500:2012 ಸುರಕ್ಷಿತ ಮಿತಿಯಲ್ಲಿವೆ. ಭವಿಷ್ಯದ ಮಾಹಿತಿಗಾಗಿ ಕೆಳಗಿನ 6 ಮಾರ್ಗದರ್ಶಿಗಳನ್ನು ನೋಡಿ.`,
      diagWarnTitle: (count, unsafe) =>
        unsafe
          ? `${count} ಮಾನದಂಡ(ಗಳು) ಸುರಕ್ಷಿತ BIS ಮಿತಿಗಿಂತ ಹೊರಗಿವೆ`
          : `${count} ಮಾನದಂಡ(ಗಳಿಗೆ) ಗಮನ ಅಗತ್ಯ (BIS IS 10500:2012)`,
      diagWarnBody: (site, src, summary) =>
        `ಪ್ರಸ್ತುತ ಮಾದರಿ ${site} (${src}): ${summary}. ಸೂಕ್ತ ಪರಿಹಾರ ನೋಡಲು ಕೆಳಗಿನ ಬಟನ್ ಆಯ್ಕೆಮಾಡಿ.`,
      simFixBtn: "ಫಿಲ್ಟ್ರೇಶನ್ ಸಿಮ್ಯುಲೇಟರ್\u200cನಲ್ಲಿ ಪರೀಕ್ಷಿಸಿ \u2192",
      jumpAuthBtn: "ಅಧಿಕಾರಿಗಳ ಸಂಪರ್ಕಕ್ಕೆ ತೆರಳಿ \u2193",
      waAlertBtn: "WhatsApp ಮೂಲಕ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಿ",
      enterReadingCta: "+ ನಿಮ್ಮ ನೀರಿನ ಅಳತೆ ದಾಖಲಿಸಿ",
      complaintLangNote:
        "ಸೂಚನೆ: ಸರ್ಕಾರಿ ಪೋರ್ಟಲ್\u200cಗಳು, BWSSB ಮತ್ತು FSSAI ಗಳಲ್ಲಿ ಸುಲಭ ಪ್ರಕ್ರಿಯೆಗಾಗಿ ಸಿದ್ಧಪಡಿಸಲಾದ ಅಧಿಕೃತ ದೂರು ಪತ್ರವು ಇಂಗ್ಲಿಷ್\u200cನಲ್ಲೇ ಇರುತ್ತದೆ.",
      stepMeta: [
        "ಸಂಗ್ರಹಣೆಗೂ ಮೊದಲು",
        "2–3 ನಿಮಿಷ ಹರಿಸಿ",
        "<= 6 ಗಂಟೆ (ಬ್ಯಾಕ್ಟೀರಿಯಾ)",
        "24–72 ಗಂಟೆ ವರದಿ",
        "HydroGuard ನಲ್ಲಿ ಉಳಿಸಿ",
      ],
      stepTitles: [
        "ಸರಿಯಾದ ಬಾಟಲಿ ಸಿದ್ಧಪಡಿಸಿ",
        "ಪೈಪ್ ಹರಿಸಿ ಮಾದರಿ ಸಂಗ್ರಹಿಸಿ",
        "ಲೇಬಲ್ ಹಚ್ಚಿ 6 ಗಂಟೆಯೊಳಗೆ ತಲುಪಿಸಿ",
        "ಲ್ಯಾಬ್ ಸಲ್ಲಿಕೆ ಮತ್ತು BIS IS 10500:2012 ಪರೀಕ್ಷೆ",
        "ಫಲಿತಾಂಶ ಪರಿಶೀಲಿಸಿ ದಾಖಲಿಸಿ",
      ],
      stepBullets: [
        [
          {
            lead: "ರಾಸಾಯನಿಕ / ಭೌತಿಕ ಪರೀಕ್ಷೆಗಳು (TDS, pH, ಗಡಸುತನ, ಫ್ಲೋರೈಡ್, ನೈಟ್ರೇಟ್, ಕಬ್ಬಿಣ): ",
            text: "ಅದೇ ನೀರಿನಿಂದ 2–3 ಬಾರಿ ತೊಳೆದ 1 ಲೀಟರ್ ಶುದ್ಧ ಫುಡ್-ಗ್ರೇಡ್ ಪ್ಲಾಸ್ಟಿಕ್ (HDPE) ಬಾಟಲಿ ಬಳಸಿ.",
          },
          {
            lead: "ಮೈಕ್ರೋಬಯಾಲಾಜಿಕಲ್ ಪರೀಕ್ಷೆಗಳು (Total Coliform / E. coli): ",
            text: "ಲ್ಯಾಬ್\u200cನಿಂದ ಪಡೆದ ಸ್ಟೆರಿಲೈಸ್ ಮಾಡಿದ 250–500 mL ಗಾಜಿನ ಅಥವಾ ಸ್ಟೆರೈಲ್ ಬಾಟಲಿ ಬಳಸಿ; ಮುಚ್ಚಳದ ಒಳಭಾಗ ಅಥವಾ ಬಾಟಲಿಯ ಕತ್ತನ್ನು ಮುಟ್ಟಬೇಡಿ.",
          },
        ],
        [
          {
            lead: "ಮೊದಲು ಪೈಪ್ ಹರಿಸಿ: ",
            text: "ಪೈಪ್ ಒಳಗೆ ನಿಂತಿದ್ದ ನೀರನ್ನು ತೆಗೆಯಲು ನಲ್ಲಿ ಅಥವಾ ಡಿಸ್ಪೆನ್ಸರ್ ಅನ್ನು 2–3 ನಿಮಿಷ ಹರಿಸಿ (ಮೊದಲ-ಹರಿವಿನ ಪೈಪ್ ಮಾಲಿನ್ಯ ಪರೀಕ್ಷಿಸುತ್ತಿಲ್ಲದಿದ್ದರೆ).",
          },
          {
            lead: "ನಿಧಾನವಾಗಿ ತುಂಬಿಸಿ ಮುಚ್ಚಿ: ",
            text: "ಗಾಳಿ ಗುಳ್ಳೆಗಳು ಕಡಿಮೆಯಾಗುವಂತೆ ನಿಧಾನವಾಗಿ ತುಂಬಿಸಿ; ಬ್ಯಾಕ್ಟೀರಿಯಾ ಬಾಟಲಿಯಲ್ಲಿ ~2 cm ಖಾಲಿ ಜಾಗ ಬಿಟ್ಟು ತಕ್ಷಣ ಬಿಗಿಯಾಗಿ ಮುಚ್ಚಿ.",
          },
        ],
        [
          {
            lead: "ಅಗತ್ಯ ಬಾಟಲಿ ಲೇಬಲ್: ",
            text: "ದಿನಾಂಕ ಮತ್ತು ಸಮಯ, ಸ್ಥಳ / ಡಿಸ್ಪೆನ್ಸರ್ ID, ನೀರಿನ ಮೂಲ (Cauvery / Borewell / Tanker / RO Output) ಮತ್ತು ಫಿಲ್ಟರ್ ಮೊದಲು ಅಥವಾ ನಂತರ ಎಂದು ಬರೆಯಿರಿ.",
          },
          {
            lead: "ತಂಪಾದ ಸಾಗಣೆ: ",
            text: "ತಂಪಾದ ಮತ್ತು ನೆರಳಿನ ಜಾಗದಲ್ಲಿ ಇರಿಸಿ 6 ಗಂಟೆಯೊಳಗೆ ತಲುಪಿಸಿ (ಬ್ಯಾಕ್ಟೀರಿಯಾ ಪರೀಕ್ಷೆಗೆ ಕಡ್ಡಾಯ; ರಾಸಾಯನಿಕ ಮಾದರಿಗಳಿಗೆ 24 ಗಂಟೆ).",
          },
        ],
        [
          {
            lead: "ಎಲ್ಲಿಗೆ ಸಲ್ಲಿಸಬೇಕು: ",
            text: "ಸರ್ಕಾರಿ ಜಿಲ್ಲಾ ನೀರಿನ ಗುಣಮಟ್ಟ ಲ್ಯಾಬ್ (RDW&SD) ಅಥವಾ NABL-ಮಾನ್ಯತೆ ಪಡೆದ ಖಾಸಗಿ ಲ್ಯಾಬ್. RDW&SD ಸಾರ್ವಜನಿಕ ಮೂಲಗಳನ್ನು ಉಚಿತವಾಗಿ ಮತ್ತು ಖಾಸಗಿ/PG ಮಾದರಿಗಳಿಗೆ ಕಡಿಮೆ ಸರ್ಕಾರಿ ಶುಲ್ಕದಲ್ಲಿ ಪರೀಕ್ಷಿಸುತ್ತದೆ; ದೂರಿನ ಮೇಲೆ BWSSB ತನ್ನ ಕಾವೇರಿ ಸರಬರಾಜು ಲೈನ್ ಅನ್ನು ಉಚಿತವಾಗಿ ಪರೀಕ್ಷಿಸುತ್ತದೆ.",
          },
          {
            lead: "ಕೇಳಬೇಕಾದ ಪರೀಕ್ಷಾ ಪ್ಯಾನೆಲ್: ",
            text: "ಭೌತಿಕ/ರಾಸಾಯನಿಕ (pH, TDS, Turbidity, Total Hardness, Alkalinity, Chloride, Fluoride, Nitrate, Iron, Free Residual Chlorine) + ಬ್ಯಾಕ್ಟೀರಿಯಾ (Total Coliform & E. coli — Absent/100 mL ಇರಬೇಕು). ವರದಿ ಅವಧಿ: 24–72 ಗಂಟೆಗಳು (ಕಲ್ಚರ್ 24–48 ಗಂಟೆ).",
          },
        ],
        [
          {
            lead: "BIS IS 10500:2012 ಜೊತೆ ಹೋಲಿಸಿ: ",
            text: "ಡಿಸ್ಪೆನ್ಸರ್ ಸುರಕ್ಷಿತ ಎಂದು ದೃಢಪಡಿಸುವ ಮೊದಲು ಸ್ವೀಕಾರಾರ್ಹ/ಅನುಮತಿಸಲ್ಪಟ್ಟ ಮಿತಿಗಳು ಮತ್ತು ಬ್ಯಾಕ್ಟೀರಿಯಾ Absent/100 mL ಪ್ರಮಾಣಪತ್ರ ಪರಿಶೀಲಿಸಿ.",
          },
          {
            lead: "ದೃಢೀಕೃತ ಮೌಲ್ಯಗಳನ್ನು ದಾಖಲಿಸಿ: ",
            text: "ನಿವಾಸಿಗಳಿಗೆ ಪಾರದರ್ಶಕ ಸ್ಥಿತಿ ಕಾಣಲು ಲ್ಯಾಬ್ ವರದಿಯನ್ನು HydroGuard ನಲ್ಲಿ MEASURED_FIELD ಆಗಿ ದಾಖಲಿಸಿ.",
          },
        ],
      ],
      failureBadges: [
        "ಹೆಚ್ಚಿನ TDS / ಗಡಸುತನ",
        "ಕಡಿಮೆ TDS / ಖನಿಜ ಕೊರತೆ",
        "pH ಮಿತಿ ಮೀರಿದೆ",
        "ಹೆಚ್ಚಿನ ಮಂಜುತನ",
        "ಕ್ಲೋರಿನ್ ಅಸಮತೋಲನ",
        "ಗಂಭೀರ ಸುರಕ್ಷತಾ ಎಚ್ಚರಿಕೆ",
      ],
      failureTitles: [
        "ಹೆಚ್ಚಿನ TDS (> 500 mg/L) ಅಥವಾ ಗಡಸುತನ (> 200 mg/L)",
        "ಅತಿ-ಶುದ್ಧೀಕರಿಸಿದ RO ನೀರು (TDS < 50 mg/L)",
        "ಸುರಕ್ಷಿತ ಮಿತಿ ಮೀರಿದ pH (< 6.5 ಆಮ್ಲೀಯ / > 8.5 ಕ್ಷಾರೀಯ)",
        "ಹೆಚ್ಚಿನ ಮಂಜುತನ / ಕಣಗಳು (> 5 NTU)",
        "ಕಡಿಮೆ (< 0.2 mg/L) ಅಥವಾ ಅಧಿಕ (> 1.0 mg/L) ಕ್ಲೋರಿನ್",
        "ಬ್ಯಾಕ್ಟೀರಿಯಾ (Coliform / E. coli) ಅಥವಾ ಚರಂಡಿ ವಾಸನೆ",
      ],
      failureTriggers: [
        "ಉಪ್ಪು/ಕಹಿ ರುಚಿ, ಕೆಟಲ್\u200cನಲ್ಲಿ ಬಿಳಿ ಕಲೆಗಳು ಅಥವಾ TDS 2000 mg/L ಗೆ ಸಮೀಪಿಸುತ್ತಿರುವುದು.",
        "ಸಪ್ಪೆ ರುಚಿ, ಕಡಿಮೆಯಾದ ಕ್ಯಾಲ್ಸಿಯಂ/ಮೆಗ್ನೀಸಿಯಂ ಮತ್ತು ಸ್ವಲ್ಪ ಆಮ್ಲೀಯ pH.",
        "ಹುಳಿ/ಲೋಹದ ರುಚಿ (ಆಮ್ಲೀಯ) ಅಥವಾ ಕಹಿ/ಸೋಪ್ ರುಚಿ (ಕ್ಷಾರೀಯ).",
        "ಮಂಜಾದ ನೀರು, ತುಕ್ಕಿನ ಕಣಗಳು, ಮರಳು ಅಥವಾ ಬಾಟಲಿಯಲ್ಲಿ ತಳಸೇರಿದ ಕೆಸರು.",
        "ಸಂಗ್ರಹಿಸಿದ ಟ್ಯಾಂಕ್\u200cನಲ್ಲಿ ಶೂನ್ಯ ರಕ್ಷಣೆ ಅಥವಾ ತೀವ್ರ ಕ್ಲೋರಿನ್ ವಾಸನೆ.",
        "ಪಾಸಿಟಿವ್ ಲ್ಯಾಬ್ ವರದಿ, ಕೊಳೆತ/ಚರಂಡಿ ವಾಸನೆ ಅಥವಾ ನಿವಾಸಿಗಳಲ್ಲಿ ಅನಾರೋಗ್ಯದ ಶಂಕೆ.",
      ],
      failureActions: [
        [
          "TDS 2000 mg/L ಮೀರಿದರೆ ತಕ್ಷಣ ಪರ್ಯಾಯ ಸುರಕ್ಷಿತ ಕುಡಿಯುವ ನೀರಿಗೆ ಬದಲಾಯಿಸಿ.",
          "RO ಮೆಂಬ್ರೇನ್ ತಿರಸ್ಕಾರ ಪರಿಶೀಲಿಸಿ: RO ನಂತರದ TDS ಕಚ್ಚಾ TDS ನ 20% ಮೀರಿದರೆ ಮೆಂಬ್ರೇನ್ ಕೆಟ್ಟಿದೆ ಅಥವಾ ಹರಿದಿದೆ ಎಂದರ್ಥ.",
          "ಸೆಡಿಮೆಂಟ್ + ಕಾರ್ಬನ್ ಪ್ರಿ-ಫಿಲ್ಟರ್ ಸರ್ವೀಸ್ ಮಾಡಿ RO ಮೆಂಬ್ರೇನ್ ಬದಲಾಯಿಸಿ.",
          "ಟ್ಯಾಂಕರ್ ಅಥವಾ ಬೋರ್\u200cವೆಲ್ ಮಿಶ್ರಣದಿಂದ ಕಚ್ಚಾ ನೀರು ಬದಲಾಗಿದೆಯೇ ಪರಿಶೀಲಿಸಿ.",
        ],
        [
          "ಇದು ತೀವ್ರ ವಿಷಕಾರಿಯಲ್ಲ, ಆದರೆ ದೇಹಕ್ಕೆ ಉಪಯುಕ್ತ ಕ್ಯಾಲ್ಸಿಯಂ/ಮೆಗ್ನೀಸಿಯಂ ಕಡಿಮೆಯಾಗಿ ಸ್ವಲ್ಪ ಆಮ್ಲೀಯವಾಗಿರುತ್ತದೆ.",
          "ಟೆಕ್ನಿಷಿಯನ್ ಬಳಿ TDS Controller / Blending Valve ಅನ್ನು 80–180 mg/L ಗೆ ಹೊಂದಿಸಲು ಕೇಳಿ.",
          "RO ಮೆಂಬ್ರೇನ್ ನಂತರ Calcite / Alkaline Remineralizer ಅಳವಡಿಸಿ.",
          "ಕಡಿಮೆ TDS ಕಾವೇರಿ ನೀರಿಗೆ RO ತಪ್ಪಿಸಿ (ಸೆಡಿಮೆಂಟ್ + ಕಾರ್ಬನ್ + UV ಬಳಸಿ).",
        ],
        [
          "ತೀವ್ರ-pH ನೀರನ್ನು ದೀರ್ಘಕಾಲ ಕುಡಿಯುವುದನ್ನು ನಿಲ್ಲಿಸಿ.",
          "ಆಮ್ಲೀಯ RO ನೀರಿಗೆ (< 6.5) ಆಲ್ಕಲೈನ್ ರಿಮಿನರಲೈಜರ್ ಕಾರ್ಟ್ರಿಡ್ಜ್ ಸೇರಿಸಿ.",
          "ಕ್ಷಾರೀಯ/ಸೋಪ್ ರುಚಿ (> 8.5) ಅಥವಾ ಹಠಾತ್ pH ಏರಿಕೆ ಇದ್ದರೆ ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್ ರಾಸಾಯನಿಕ/ಸಿಮೆಂಟ್ ಸೋರಿಕೆ ಪರಿಶೀಲಿಸಿ.",
          "ಮಾಲಿನ್ಯ ಪರಿಶೀಲನೆಗೆ ಸಂಪೂರ್ಣ BIS IS 10500:2012 ಲ್ಯಾಬ್ ಪರೀಕ್ಷೆ ಮಾಡಿಸಿ.",
        ],
        [
          "UV ಪ್ಯೂರಿಫೈಯರ್ ಮೇಲೆ ಮಾತ್ರ ಅವಲಂಬಿತವಾಗಬೇಡಿ — ತೇಲುವ ಕಣಗಳು ಬ್ಯಾಕ್ಟೀರಿಯಾವನ್ನು UV-C ಕಿರಣಗಳಿಂದ ಮರೆಮಾಡುತ್ತವೆ.",
          "ತುರ್ತು ತಾತ್ಕಾಲಿಕ ಕ್ರಮವಾಗಿ ಮಾತ್ರ ನೀರನ್ನು ಕುದಿಸಿ, ತಳಸೇರಿಸಿ/ಬಟ್ಟೆಯಿಂದ ಸೋಸಿ ಬಳಸಿ.",
          "ತಕ್ಷಣ ನೆಲಮಾಳಿಗೆ ಸಂಪು ಮತ್ತು ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್ ಉಜ್ಜಿ ತೊಳೆದು ಪೈಪ್\u200cಗಳನ್ನು ಹರಿಸಿ.",
          "ಸಾಮಾನ್ಯ ಬಳಕೆಗೆ ಮೊದಲು ಅಡಚಣೆಯಾದ 5-micron ಸೆಡಿಮೆಂಟ್ ಫಿಲ್ಟರ್ ಬದಲಾಯಿಸಿ.",
        ],
        [
          "ಸಂಗ್ರಹಿತ ಟ್ಯಾಂಕ್\u200cನಲ್ಲಿ ಕಡಿಮೆ ಕ್ಲೋರಿನ್ ಇದ್ದರೆ ಬ್ಯಾಕ್ಟೀರಿಯಾ ಬೆಳೆಯುವ ಅಪಾಯ — UV ಕೆಲಸ ಮಾಡುತ್ತಿದೆಯೇ ಪರಿಶೀಲಿಸಿ.",
          "ನೆಲಮಾಳಿಗೆ ಸಂಪು ಮತ್ತು ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್ ಅನ್ನು ಪ್ರತಿ 90 ದಿನಗಳಿಗೊಮ್ಮೆ ಸ್ವಚ್ಛಗೊಳಿಸಿ.",
          "ಅಧಿಕ ಕ್ಲೋರಿನ್ ವಾಸನೆ (> 1.0 mg/L) Activated Carbon (GAC/CTO) ಫಿಲ್ಟರ್ ಮುಗಿದಿರುವುದನ್ನು ಸೂಚಿಸುತ್ತದೆ — ತಕ್ಷಣ ಬದಲಾಯಿಸಿ.",
        ],
        [
          "ತಕ್ಷಣ ಕುಡಿಯುವುದನ್ನು ನಿಲ್ಲಿಸಿ.",
          "ನೀರನ್ನು >= 1 ನಿಮಿಷ ಚೆನ್ನಾಗಿ ಕುದಿಸಿ, ಅಥವಾ BIS IS 14543 ಪ್ರಮಾಣಿತ ಸೀಲ್ಡ್ ನೀರಿಗೆ ಬದಲಾಯಿಸಿ.",
          "ಸಂಪು ಮತ್ತು ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್ ಅನ್ನು ಕ್ಲೋರಿನೇಟ್ ಮಾಡಿ ಸೋರಿಕೆ/ಚರಂಡಿ ಮಿಶ್ರಣ ಪರಿಶೀಲಿಸಿ.",
          "ತಕ್ಷಣ BWSSB (1916) ಮತ್ತು GBA (1533) ಗೆ ದೂರು ನೀಡಿ; ನಿವಾಸಿಗಳಿಗೆ ಅನಾರೋಗ್ಯವಿದ್ದರೆ Karnataka Health Helpline (104) ಗೆ ಕರೆ ಮಾಡಿ.",
        ],
      ],
      escLabels: ["ಹಂತ 01", "ಹಂತ 02", "ಹಂತ 03", "ಹಂತ 04"],
      escTitles: [
        "ಸಾಕ್ಷಿ ಸಂಗ್ರಹಿಸಿ",
        "PG ಮಾಲೀಕರಿಗೆ / ನಿರ್ವಹಣೆಗೆ ತಿಳಿಸಿ",
        "ಅಧಿಕೃತ ದೂರು ದಾಖಲಿಸಿ",
        "ಪರಿಹಾರವಾಗದಿದ್ದರೆ / ಅನಾರೋಗ್ಯವಿದ್ದರೆ ಮೇಲ್ಮನವಿ",
      ],
      escTexts: [
        "ನೀರಿನ ಸ್ಪಷ್ಟತೆ/ಟ್ಯಾಂಕ್ ಸ್ಥಿತಿಯ ಫೋಟೋ ತೆಗೆದು, HydroGuard TDS/pH ಅಳತೆ ಅಥವಾ NABL/RDW&SD ಲ್ಯಾಬ್ ವರದಿ ಹಾಗೂ ದಿನಾಂಕ, ಸಮಯ, ವಿಳಾಸ ದಾಖಲಿಸಿ.",
        "WhatsApp ಅಥವಾ ಇಮೇಲ್ ಮೂಲಕ HydroGuard ವರದಿ ಹಂಚಿಕೊಂಡು 48–72 ಗಂಟೆಯೊಳಗೆ ಫಿಲ್ಟರ್ ಸರ್ವೀಸ್ ಅಥವಾ ಟ್ಯಾಂಕ್ ಸ್ವಚ್ಛತೆಗೆ ವಿನಂತಿಸಿ.",
        "ಪೈಪ್ ನೀರಿನ ಸಮಸ್ಯೆಗೆ BWSSB, ಚರಂಡಿ ನಿಲುಗಡೆಗೆ GBA, 20L ಕ್ಯಾನ್/RO ಅಂಗಡಿಗಳಿಗೆ FSSAI, ಬೋರ್\u200cವೆಲ್ ಮಾಲಿನ್ಯಕ್ಕೆ KSPCB ಗೆ ದೂರು ನೀಡಿ Docket ಸಂಖ್ಯೆ ಉಳಿಸಿ.",
        "7 ದಿನಗಳಲ್ಲಿ ಪರಿಹಾರವಾಗದಿದ್ದರೆ Docket ಸಂಖ್ಯೆಯೊಂದಿಗೆ Karnataka Janaspandana (iPGRS — 1902) ಗೆ ಮೇಲ್ಮನವಿ ಸಲ್ಲಿಸಿ; ಅನಾರೋಗ್ಯ ಕಂಡುಬಂದರೆ ತಕ್ಷಣ 104 ಗೆ ಕರೆ ಮಾಡಿ.",
      ],
      authRoles: [
        "ಸರಬರಾಜು ಸಂಸ್ಥೆ · ಪೈಪ್ ನೀರು",
        "ಅಧಿಕೃತ ಸರ್ಕಾರಿ ಲ್ಯಾಬ್",
        "ನಗರ ಪಾಲಿಕೆ (BBMP ಬದಲು, ಸೆಪ್ಟೆಂಬರ್ 2025)",
        "ಪರಿಸರ ನಿಯಂತ್ರಣ ಮಂಡಳಿ",
        "ಪ್ಯಾಕೇಜ್ಡ್ ನೀರು ಮತ್ತು RO ಘಟಕಗಳು",
        "ರಾಜ್ಯ ದೂರು ಮೇಲ್ಮನವಿ",
        "ಆರೋಗ್ಯ ಎಚ್ಚರಿಕೆ · ತುರ್ತು",
      ],
      authWhens: [
        "ಪೈಪ್ ಕಾವೇರಿ ನೀರಿನ ಮಾಲಿನ್ಯ, ಚರಂಡಿ ನೀರು ಮಿಶ್ರಣ, ಪೈಪ್ ಸೋರಿಕೆ ಅಥವಾ ಉಚಿತ ಕಾವೇರಿ ಸರಬರಾಜು ಪರೀಕ್ಷೆ ಕೋರಲು.",
        "BIT / V.V. Puram ಸಮೀಪ ಅಧಿಕೃತ ರಾಸಾಯನಿಕ ಮತ್ತು ಬ್ಯಾಕ್ಟೀರಿಯಾ (BIS IS 10500:2012) ನೀರಿನ ಮಾದರಿ ಪರೀಕ್ಷೆಗೆ.",
        "ಸಂಪುಗಳ ಬಳಿ ಮಳೆ/ಚರಂಡಿ ನೀರು ನಿಲುಗಡೆ, ಸಾರ್ವಜನಿಕ ನೈರ್ಮಲ್ಯ ಅಪಾಯಗಳು ಅಥವಾ ವಾರ್ಡ್ ಆರೋಗ್ಯಾಧಿಕಾರಿ ಮೇಲ್ಮನವಿಗೆ (5 ಬೆಂಗಳೂರು ನಗರ ನಿಗಮಗಳಲ್ಲಿ).",
        "ಬೋರ್\u200cವೆಲ್, ಅಂತರ್ಜಲ ಅಥವಾ ಸಮೀಪದ ಜಲಮೂಲಗಳ ಕೈಗಾರಿಕಾ/ರಾಸಾಯನಿಕ ಮಾಲಿನ್ಯ ಶಂಕೆ ಇದ್ದಾಗ.",
        "ಅಸುರಕ್ಷಿತ/ಸೀಲ್ ಇಲ್ಲದ 20L ನೀರಿನ ಕ್ಯಾನ್, ನಕಲಿ ISI ಲೇಬಲ್ ಅಥವಾ ಅಶುಚಿ ವಾಣಿಜ್ಯ RO ರೀಫಿಲ್ / ವಾಟರ್-ATM ಘಟಕಗಳ ವಿರುದ್ಧ (BIS IS 14543).",
        "7 ದಿನಗಳ ನಂತರವೂ ಪರಿಹಾರವಾಗದ BWSSB ಅಥವಾ ನಾಗರಿಕ ದೂರುಗಳನ್ನು ಅಸ್ತಿತ್ವದಲ್ಲಿರುವ Docket ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಮೇಲ್ಮನವಿ ಸಲ್ಲಿಸಲು.",
        "PG/ಹಾಸ್ಟೆಲ್ ನಿವಾಸಿಗಳಲ್ಲಿ ನೀರಿನಿಂದ ಉಂಟಾಗುವ ಅನಾರೋಗ್ಯದ ಶಂಕೆ (ಹೊಟ್ಟೆನೋವು, ಭೇದಿ, ಟೈಫಾಯಿಡ್ ಲಕ್ಷಣಗಳು) ಕಂಡುಬಂದಾಗ.",
      ],
      helplineNotes: {
        "24x7 Toll-Free": "24x7 ಟೋಲ್-ಫ್ರೀ",
        "24x7 Civic Grievance Helpline": "24x7 ನಾಗರಿಕ ದೂರು ಸಹಾಯವಾಣಿ",
        "Toll-Free": "ಟೋಲ್-ಫ್ರೀ",
        "Integrated Public Grievance System": "ಸಮಗ್ರ ಸಾರ್ವಜನಿಕ ದೂರು ವ್ಯವಸ್ಥೆ",
      },
      portalHints: {
        BWSSB: "ಪೋರ್ಟಲ್ ಬ್ಯಾಕಪ್: https://cms.bwssb.gov.in | ಸಹಾಯವಾಣಿ: 1916",
        "GBA Ward Office":
          "ವಾರ್ಡ್ ಇಮೇಲ್ ಲಭ್ಯವಿಲ್ಲ — Gmail ನಲ್ಲಿ 'To' ಖಾಲಿ ಇರುತ್ತದೆ, ಅಥವಾ WhatsApp / .gov.in ಪೋರ್ಟಲ್ (https://bbmp.gov.in | ಸಹಾಯವಾಣಿ: 1533) ನಲ್ಲಿ ಕಾಪಿ-ಪೇಸ್ಟ್ ಮಾಡಿ.",
        FSSAI: "ಪೋರ್ಟಲ್ ಬ್ಯಾಕಪ್: https://foscos.fssai.gov.in | ಸಹಾಯವಾಣಿ: 1800-11-2100",
        "PG Management":
          "ಇಮೇಲ್ ಮೊದಲೇ ಹೊಂದಿಲ್ಲ — Gmail ನಲ್ಲಿ 'To' ಖಾಲಿ ಇರುತ್ತದೆ, ಅಥವಾ WhatsApp ನಲ್ಲಿ ಕಾಪಿ-ಪೇಸ್ಟ್ ಮಾಡಿ ಕಳುಹಿಸಿ.",
      },
      contactLabels: {
        helpline: "ಸಹಾಯವಾಣಿ",
        email: "ಇಮೇಲ್",
        office: "ಕಚೇರಿ",
        portal: "ಪೋರ್ಟಲ್",
        copy: "ಕಾಪಿ",
        copied: "ಕಾಪಿ ಆಯ್ತು!",
        copyComplaint: "ದೂರು ಪಠ್ಯ ಕಾಪಿ ಮಾಡಿ",
      },
    },
  },
};

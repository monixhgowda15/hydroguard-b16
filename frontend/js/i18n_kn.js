/**
 * HydroGuard B16 — Offline English / Kannada (ಕನ್ನಡ) Dictionary & Language State
 * Shared by Water & Nutrients Guide (#/water-guide) and Water Testing Guide (#/testing-guide).
 * Persists preference in localStorage ("hydroguard_lang": "en" | "kn") and broadcasts
 * "hydroguard:lang-changed" so both pages stay synchronized.
 *
 * Strictly plain text values (zero HTML, zero emojis).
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
  window.dispatchEvent(new CustomEvent("hydroguard:lang-changed", { detail: { lang: clean } }));
  return clean;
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
  syncVisual(initial);
}

export const I18N = {
  // -------------------------------------------------------------------------
  // Page 1: Water & Nutrients Guide (#/water-guide)
  // -------------------------------------------------------------------------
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
      roCalloutTitle: "Why Zero-TDS RO Water Isn't Always Healthier",
      roCalloutBody:
        "Drinking water is not just H2O. When an RO purifier pushes TDS below 50 mg/L, it strips away beneficial Calcium (Ca2+), Magnesium (Mg2+), and Bicarbonates (HCO3-) along with contaminants—leaving water flat-tasting, slightly acidic, and mineral-depleted. A Remineralizer / TDS Controller restores healthy minerals for high-TDS borewell water, while bypassing RO on low-TDS Cauvery water preserves natural balance and avoids ~2.57 L of reject water wasted per liter purified.",
      paramsTitle: "What Each Measured Parameter Tells You",
      paramsSub:
        "The live dot on each BIS IS 10500:2012 range bar tracks the currently active water sample. Select any card to view low, ideal, and high guidance.",
      expandAll: "Expand All",
      collapseAll: "Collapse All",
      lowLabel: "If Too Low",
      idealLabel: "Ideal Zone",
      highLabel: "If Too High",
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
        },
        ph: {
          name: "pH — Acidity vs. Alkalinity",
          def: "How acidic (< 7), neutral (7), or alkaline (> 7) the water is on a 0–14 scale.",
          tooLow: "< 6.5 — Acidic water. Metallic or sour taste; can slowly corrode metal pipes and leach trace metals into water.",
          ideal: "6.5–8.5 — BIS safe band (6.8–7.8 feels freshest). Balanced chemistry and comfortable on teeth, pipes, and stomach.",
          tooHigh: "> 8.5 — Too alkaline. Bitter or soapy taste, heavy mineral scaling, and reduced chlorine disinfection effectiveness.",
        },
        turbidity: {
          name: "Turbidity — Water Cloudiness",
          def: "Suspended silt, clay, rust, or organic particles floating in water and scattering light.",
          tooLow: "Near 0 NTU is ideal—there is no downside to crystal-clear drinking water.",
          ideal: "<= 1.0 NTU — Crystal clear BIS acceptable range; UV-C light penetrates cleanly for effective sterilization.",
          tooHigh: "1.01–5.0 NTU noticeable haze (sediment filter recommended); > 5.0 NTU unsafe—shields microbes and fouls RO membranes.",
        },
        hardness: {
          name: "Total Hardness — as CaCO3",
          def: "Combined concentration of dissolved Calcium and Magnesium salts in the water.",
          tooLow: "Very soft water (< 30 mg/L) often pairs with low-TDS RO water and contributes fewer dietary Calcium/Magnesium ions.",
          ideal: "<= 200 mg/L as CaCO3 — BIS acceptable range; balanced mineral feel with minimal kettle or tap scaling.",
          tooHigh: "201–600 mg/L leaves white deposits and reduces soap lather; > 600 mg/L unsafe with heavy scaling and early RO fouling.",
        },
        chlorine: {
          name: "Free Residual Chlorine",
          def: "Small protective amount of active chlorine left after municipal water treatment.",
          tooLow: "< 0.2 mg/L — Limited protection against bacteria regrowing in overhead tanks or long pipelines (use UV-C at the tap).",
          ideal: "0.2–1.0 mg/L — Safe disinfected residual keeping stored municipal water protected without overpowering taste.",
          tooHigh: "> 1.0 mg/L — Harsh chemical smell and taste; easily removed by an Activated Carbon (GAC/CTO) filter stage.",
        },
        temp_c: {
          name: "Water Temperature",
          def: "Thermal state of the water sample measured at the intake chamber.",
          tooLow: "Cool water (< 15 °C) tastes refreshing and slows microbial growth, though uncompensated TDS meters can read slightly low.",
          ideal: "15–30 °C — Typical Bengaluru ambient drinking range (TDS polynomial calibrated to 25.0 °C reference).",
          tooHigh: "Warm stagnant rooftop tanks (> 30 °C) taste flat and encourage faster microbial regrowth—clean tanks every 90 days.",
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
      roCalloutTitle: "ಶೂನ್ಯ-TDS RO ನೀರು ಯಾವಾಗಲೂ ಆರೋಗ್ಯಕರವಲ್ಲ ಏಕೆ?",
      roCalloutBody:
        "ಕುಡಿಯುವ ನೀರು ಕೇವಲ H2O ಮಾತ್ರವಲ್ಲ. RO ಯಂತ್ರವು TDS ಮಟ್ಟವನ್ನು 50 mg/L ಗಿಂತ ಕೆಳಕ್ಕೆ ಇಳಿಸಿದಾಗ, ಹಾನಿಕಾರಕ ಅಂಶಗಳ ಜೊತೆಗೆ ದೇಹಕ್ಕೆ ಅಗತ್ಯವಿರುವ ಕ್ಯಾಲ್ಸಿಯಂ (Ca2+), ಮೆಗ್ನೀಸಿಯಂ (Mg2+) ಮತ್ತು ಬೈಕಾರ್ಬೋನೇಟ್ (HCO3-) ಖನಿಜಗಳನ್ನೂ ತೆಗೆದುಹಾಕುತ್ತದೆ. ಇದರಿಂದ ನೀರು ರುಚಿಹೀನವಾಗಿ ಮತ್ತು ಸ್ವಲ್ಪ ಆಮ್ಲೀಯವಾಗಿರುತ್ತದೆ. ಅಧಿಕ TDS ಇರುವ ಬೋರ್\u200cವೆಲ್ ನೀರಿಗೆ Remineralizer / TDS Controller ಬಳಸಿ; ಕಡಿಮೆ TDS ಇರುವ ಕಾವೇರಿ ನೀರಿಗೆ RO ತಪ್ಪಿಸಿ ಸೆಡಿಮೆಂಟ್, ಕಾರ್ಬನ್ ಮತ್ತು UV ಬಳಸಿದರೆ ಖನಿಜಗಳು ಉಳಿಯುತ್ತವೆ ಮತ್ತು ನೀರು ವ್ಯರ್ಥವಾಗುವುದಿಲ್ಲ.",
      paramsTitle: "ಪ್ರತಿ ಅಳೆಯುವ ಮಾನದಂಡವು ಏನನ್ನು ಸೂಚಿಸುತ್ತದೆ?",
      paramsSub:
        "ಪ್ರತಿ BIS IS 10500:2012 ಪಟ್ಟಿಯ ಮೇಲಿರುವ ಚುಕ್ಕೆ ಪ್ರಸ್ತುತ ನೀರಿನ ಮಾದರಿಯನ್ನು ತೋರಿಸುತ್ತದೆ. ವಿವರ ನೋಡಲು ಯಾವುದೇ ಕಾರ್ಡ್ ಆಯ್ಕೆಮಾಡಿ.",
      expandAll: "ಎಲ್ಲವನ್ನೂ ತೆರೆಯಿರಿ",
      collapseAll: "ಎಲ್ಲವನ್ನೂ ಮುಚ್ಚಿ",
      lowLabel: "ತುಂಬಾ ಕಡಿಮೆಯಿದ್ದರೆ",
      idealLabel: "ಸೂಕ್ತ ಮಿತಿ",
      highLabel: "ತುಂಬಾ ಹೆಚ್ಚಿದ್ದರೆ",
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
        },
        ph: {
          name: "pH — ಆಮ್ಲೀಯತೆ / ಕ್ಷಾರೀಯತೆ",
          def: "0–14 ಅಳತೆಯಲ್ಲಿ ನೀರು ಆಮ್ಲೀಯ (< 7), ತಟಸ್ಥ (7) ಅಥವಾ ಕ್ಷಾರೀಯ (> 7) ಆಗಿದೆಯೇ ಎಂಬುದನ್ನು ತೋರಿಸುತ್ತದೆ.",
          tooLow: "< 6.5 — ಆಮ್ಲೀಯ ನೀರು. ಲೋಹದ ಅಥವಾ ಹುಳಿ ರುಚಿ; ಪೈಪ್\u200cಗಳನ್ನು ತುಕ್ಕು ಹಿಡಿಸುವ ಸಾಧ್ಯತೆ ಇರುತ್ತದೆ.",
          ideal: "6.5–8.5 — BIS ಸುರಕ್ಷಿತ ಮಿತಿ (6.8–7.8 ಹೆಚ್ಚು ತಾಜಾ ರುಚಿ). ಹಲ್ಲು, ಪೈಪ್ ಮತ್ತು ಹೊಟ್ಟೆಗೆ ಸುರಕ್ಷಿತ.",
          tooHigh: "> 8.5 — ಹೆಚ್ಚು ಕ್ಷಾರೀಯ. ಕಹಿ/ಸೋಪ್ ರುಚಿ, ಬಿಳಿ ಕಲೆಗಳು ಮತ್ತು ಕ್ಲೋರಿನ್ ಶುದ್ಧೀಕರಣದ ಪರಿಣಾಮ ಕಡಿಮೆಯಾಗುತ್ತದೆ.",
        },
        turbidity: {
          name: "Turbidity — ನೀರಿನ ಮಂಜುತನ",
          def: "ನೀರಿನಲ್ಲಿ ತೇಲುತ್ತಿರುವ ಮಣ್ಣು, ಕೆಸರು, ತುಕ್ಕು ಅಥವಾ ಸೂಕ್ಷ್ಮ ಕಣಗಳ ಪ್ರಮಾಣ.",
          tooLow: "0 NTU ಗೆ ಹತ್ತಿರವಿರುವುದು ಉತ್ತಮ—ನೀರು ಸಂಪೂರ್ಣ ಸ್ಪಟಿಕದಂತೆ ಸ್ವಚ್ಛವಾಗಿರಬೇಕು.",
          ideal: "<= 1.0 NTU — BIS ಸ್ವೀಕಾರಾರ್ಹ ಮಿತಿ; UV-C ಕಿರಣಗಳು ಸೂಕ್ಷ್ಮಾಣುಗಳನ್ನು ಸುಲಭವಾಗಿ ನಾಶಪಡಿಸುತ್ತವೆ.",
          tooHigh: "1.01–5.0 NTU ಸ್ವಲ್ಪ ಮಂಜುತನ (ಸೆಡಿಮೆಂಟ್ ಫಿಲ್ಟರ್ ಅಗತ್ಯ); > 5.0 NTU ಅಸುರಕ್ಷಿತ—UV-C ಕಿರಣಗಳನ್ನು ತಡೆಯುತ್ತದೆ ಮತ್ತು RO ಹಾಳು ಮಾಡುತ್ತದೆ.",
        },
        hardness: {
          name: "ಒಟ್ಟು ಗಡಸುತನ (Total Hardness — CaCO3)",
          def: "ನೀರಿನಲ್ಲಿ ಕರಗಿರುವ ಕ್ಯಾಲ್ಸಿಯಂ ಮತ್ತು ಮೆಗ್ನೀಸಿಯಂ ಲವಣಗಳ ಒಟ್ಟು ಸಾಂದ್ರತೆ.",
          tooLow: "ಬಹಳ ಮೃದುವಾದ ನೀರು (< 30 mg/L) ಸಾಮಾನ್ಯವಾಗಿ ಕಡಿಮೆ TDS RO ನೀರಿನಲ್ಲಿ ಕಾಣಸಿಗುತ್ತದೆ; ಖನಿಜಾಂಶ ಕಡಿಮೆಯಿರುತ್ತದೆ.",
          ideal: "<= 200 mg/L as CaCO3 — BIS ಸ್ವೀಕಾರಾರ್ಹ ಮಿತಿ; ಕೆಟಲ್/ಪಾತ್ರೆಗಳಲ್ಲಿ ಬಿಳಿ ಕಲೆ ಕಡಿಮೆ.",
          tooHigh: "201–600 mg/L ಬಿಳಿ ಪುಡಿ/ಕಲೆ ಮೂಡಿಸುತ್ತದೆ; > 600 mg/L ಅಸುರಕ್ಷಿತ ಮತ್ತು RO ಮೆಂಬ್ರೇನ್ ಬೇಗ ಕೆಡಿಸುತ್ತದೆ.",
        },
        chlorine: {
          name: "ಉಳಿಕೆ ಕ್ಲೋರಿನ್ (Free Residual Chlorine)",
          def: "ಪುರಸಭೆ/ಕಾವೇರಿ ನೀರಿನ ಶುದ್ಧೀಕರಣದ ನಂತರ ಉಳಿದಿರುವ ಸುರಕ್ಷಿತ ಪ್ರಮಾಣದ ಕ್ಲೋರಿನ್.",
          tooLow: "< 0.2 mg/L — ಓವರ್\u200cಹೆಡ್ ಟ್ಯಾಂಕ್ ಮತ್ತು ಪೈಪ್\u200cಗಳಲ್ಲಿ ಬ್ಯಾಕ್ಟೀರಿಯಾ ಬೆಳೆಯುವ ಅಪಾಯ; UV-C ಬಳಸಿ.",
          ideal: "0.2–1.0 mg/L — ಸುರಕ್ಷಿತ ರಕ್ಷಣಾ ಮಟ್ಟ; ರುಚಿಗೆ ತೊಂದರೆಯಾಗದಂತೆ ಬ್ಯಾಕ್ಟೀರಿಯಾ ತಡೆಯುತ್ತದೆ.",
          tooHigh: "> 1.0 mg/L — ತೀವ್ರ ಕ್ಲೋರಿನ್ ವಾಸನೆ ಮತ್ತು ರುಚಿ; Activated Carbon ಫಿಲ್ಟರ್\u200cನಿಂದ ಸುಲಭವಾಗಿ ತೆಗೆಯಬಹುದು.",
        },
        temp_c: {
          name: "ನೀರಿನ ತಾಪಮಾನ (Temperature)",
          def: "ಪರೀಕ್ಷೆಯ ಸಮಯದಲ್ಲಿ ನೀರಿನ ತಾಪಮಾನ (DS18B20 ಸೆನ್ಸಾರ್).",
          tooLow: "< 15 °C ತಣ್ಣಗಿನ ನೀರು ತಾಜಾ ರುಚಿ ನೀಡುತ್ತದೆ; ತಾಪಮಾನ ಸರಿಪಡಿಸದ TDS ಮೀಟರ್ ಸ್ವಲ್ಪ ಕಡಿಮೆ ತೋರಿಸಬಹುದು.",
          ideal: "15–30 °C — ಬೆಂಗಳೂರಿನ ಸಾಮಾನ್ಯ ಕುಡಿಯುವ ನೀರಿನ ತಾಪಮಾನ (25.0 °C ಆಧಾರಿತ TDS ಕ್ಯಾಲಿಬ್ರೇಶನ್).",
          tooHigh: "> 30 °C ಬೆಚ್ಚಗಿನ ಟ್ಯಾಂಕ್ ನೀರಿನಲ್ಲಿ ಸೂಕ್ಷ್ಮಾಣುಗಳ ಬೆಳವಣಿಗೆ ವೇಗವಾಗುತ್ತದೆ—90 ದಿನಗಳಿಗೊಮ್ಮೆ ಟ್ಯಾಂಕ್ ಸ್ವಚ್ಛಗೊಳಿಸಿ.",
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
      waAlertBtn: "Share Alert via WhatsApp",
      stepTitles: [
        "Prepare the Right Container",
        "Flush & Collect Properly",
        "Label & Transport Within 6 Hours",
        "Lab Intake & BIS IS 10500:2012 Test Panel",
        "Verify & Log Results",
      ],
      stepSummaries: [
        "Use a rinsed 1 L HDPE bottle for chemical tests (TDS, pH, Hardness, Fluoride) and a sterilized 250–500 mL lab bottle for Coliform / E. coli.",
        "Run the tap or dispenser for 2–3 minutes to clear stagnant pipe water, fill gently, leave ~2 cm headspace for microbial bottles, and cap tightly.",
        "Label Date, Time, Dispenser ID, Source Type, and Pre/Post-filter. Keep shaded and deliver within 6 hours for bacterial testing (24 hours chemical).",
        "Submit to RDW&SD District Lab (Banashankari) or an NABL-accredited lab for the BIS IS 10500:2012 chemical + Coliform panel (24–72 hr turnaround).",
        "Compare lab values with BIS IS 10500:2012 limits and log verified readings as MEASURED_FIELD inside HydroGuard.",
      ],
      failureTitles: [
        "High TDS (> 500 mg/L) or High Hardness (> 200 mg/L)",
        "Over-Purified / Mineral-Depleted RO Water (TDS < 50 mg/L)",
        "pH Out of Safe Band (< 6.5 Acidic or > 8.5 Alkaline)",
        "High Turbidity / Visible Particles (> 5 NTU)",
        "Low Residual Chlorine (< 0.2 mg/L) or Excess (> 1.0 mg/L)",
        "Microbial Failure (Coliform / E. coli Detected) or Sewage Smell",
      ],
      failureSummaries: [
        "Switch to alternate drinking water if TDS > 2000 mg/L. Check RO membrane rejection, service Sediment + Carbon pre-filters, and replace fouled RO membrane.",
        "Adjust the RO TDS Controller/Blending Valve toward 80–180 mg/L, install a calcite/alkaline remineralizer, or bypass RO on low-TDS Cauvery water.",
        "Stop drinking extreme-pH water. Use an alkaline remineralizer for acidic RO (< 6.5); inspect tanks and run a full lab check for alkaline spikes (> 8.5).",
        "Do NOT rely on UV-C alone (> 5 NTU shields microbes). Boil + settle only as stopgap; clean sump/overhead tank, flush lines, and replace 5 um sediment filter.",
        "Low chlorine in stored tanks risks bacterial regrowth (verify UV & clean tank every 90 days). Excess chlorine odour -> replace exhausted Activated Carbon filter.",
        "STOP drinking immediately. Boil at a rolling boil >= 1 min (or BIS IS 14543 sealed water), chlorinate/disinfect tanks, and escalate to BWSSB 1916 / GBA 1533 / 104.",
      ],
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
      waAlertBtn: "WhatsApp ಮೂಲಕ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಿ",
      stepTitles: [
        "ಸರಿಯಾದ ಬಾಟಲಿ ಸಿದ್ಧಪಡಿಸಿ",
        "ಪೈಪ್ ಹರಿಸಿ ಮಾದರಿ ಸಂಗ್ರಹಿಸಿ",
        "ಲೇಬಲ್ ಹಚ್ಚಿ 6 ಗಂಟೆಯೊಳಗೆ ತಲುಪಿಸಿ",
        "ಲ್ಯಾಬ್ ಸಲ್ಲಿಕೆ ಮತ್ತು BIS IS 10500:2012 ಪರೀಕ್ಷೆ",
        "ಫಲಿತಾಂಶ ಪರಿಶೀಲಿಸಿ ದಾಖಲಿಸಿ",
      ],
      stepSummaries: [
        "ರಾಸಾಯನಿಕ ಪರೀಕ್ಷೆಗೆ (TDS, pH, ಗಡಸುತನ, ಫ್ಲೋರೈಡ್) 1 ಲೀಟರ್ ಶುದ್ಧ HDPE ಬಾಟಲಿ ಮತ್ತು ಬ್ಯಾಕ್ಟೀರಿಯಾ (Coliform / E. coli) ಪರೀಕ್ಷೆಗೆ ಸ್ಟೆರೈಲ್ 250–500 mL ಬಾಟಲಿ ಬಳಸಿ.",
        "ನಿಂತ ನೀರನ್ನು ತೆರವುಗೊಳಿಸಲು 2–3 ನಿಮಿಷ ನಲ್ಲಿ ಹರಿಸಿ, ನಿಧಾನವಾಗಿ ತುಂಬಿಸಿ; ಮೈಕ್ರೋಬಿಯಲ್ ಬಾಟಲಿಯಲ್ಲಿ ~2 cm ಜಾಗ ಬಿಟ್ಟು ಬಿಗಿಯಾಗಿ ಮುಚ್ಚಿ.",
        "ದಿನಾಂಕ, ಸಮಯ, ಸ್ಥಳ, ನೀರಿನ ಮೂಲ ಮತ್ತು ಫಿಲ್ಟರ್ ಮೊದಲು/ನಂತರ ಎಂದು ಬರೆಯಿರಿ. ತಂಪಾದ ಜಾಗದಲ್ಲಿ ಇಟ್ಟು ಬ್ಯಾಕ್ಟೀರಿಯಾ ಪರೀಕ್ಷೆಗೆ 6 ಗಂಟೆಯೊಳಗೆ (ರಾಸಾಯನಿಕಕ್ಕೆ 24 ಗಂಟೆ) ತಲುಪಿಸಿ.",
        "RDW&SD ಜಿಲ್ಲಾ ಲ್ಯಾಬ್ (ಬನಶಂಕರಿ) ಅಥವಾ NABL ಲ್ಯಾಬ್\u200cನಲ್ಲಿ BIS IS 10500:2012 ರಾಸಾಯನಿಕ + Coliform ಪರೀಕ್ಷೆಗೆ ನೀಡಿ (24–72 ಗಂಟೆಗಳಲ್ಲಿ ವರದಿ).",
        "ಲ್ಯಾಬ್ ವರದಿಯನ್ನು BIS ಮಿತಿಗಳೊಂದಿಗೆ ಹೋಲಿಸಿ, HydroGuard ನಲ್ಲಿ MEASURED_FIELD ಆಗಿ ದಾಖಲಿಸಿ.",
      ],
      failureTitles: [
        "ಹೆಚ್ಚಿನ TDS (> 500 mg/L) ಅಥವಾ ಗಡಸುತನ (> 200 mg/L)",
        "ಅತಿ-ಶುದ್ಧೀಕರಿಸಿದ RO ನೀರು (TDS < 50 mg/L)",
        "ಸುರಕ್ಷಿತ ಮಿತಿ ಮೀರಿದ pH (< 6.5 ಆಮ್ಲೀಯ / > 8.5 ಕ್ಷಾರೀಯ)",
        "ಹೆಚ್ಚಿನ ಮಂಜುತನ / ಕಣಗಳು (> 5 NTU)",
        "ಕಡಿಮೆ (< 0.2 mg/L) ಅಥವಾ ಅಧಿಕ (> 1.0 mg/L) ಕ್ಲೋರಿನ್",
        "ಬ್ಯಾಕ್ಟೀರಿಯಾ (Coliform / E. coli) ಅಥವಾ ಚರಂಡಿ ವಾಸನೆ",
      ],
      failureSummaries: [
        "TDS > 2000 mg/L ಇದ್ದರೆ ತಕ್ಷಣ ಪರ್ಯಾಯ ಸುರಕ್ಷಿತ ನೀರು ಬಳಸಿ. RO ಮೆಂಬ್ರೇನ್ ಪರೀಕ್ಷಿಸಿ; ಸೆಡಿಮೆಂಟ್, ಕಾರ್ಬನ್ ಫಿಲ್ಟರ್ ಮತ್ತು RO ಮೆಂಬ್ರೇನ್ ಬದಲಾಯಿಸಿ.",
        "RO TDS Controller ಅನ್ನು 80–180 mg/L ಗೆ ಹೊಂದಿಸಿ, Remineralizer ಅಳವಡಿಸಿ, ಅಥವಾ ಕಡಿಮೆ TDS ಕಾವೇರಿ ನೀರಿಗೆ RO ತಪ್ಪಿಸಿ.",
        "ಅತಿ ಆಮ್ಲೀಯ/ಕ್ಷಾರೀಯ ನೀರನ್ನು ಸತತವಾಗಿ ಕುಡಿಯಬೇಡಿ. pH < 6.5 ಇದ್ದರೆ ಆಲ್ಕಲೈನ್ Remineralizer ಹಾಕಿ; pH > 8.5 ಇದ್ದರೆ ಟ್ಯಾಂಕ್ ಮತ್ತು ಲ್ಯಾಬ್ ಪರೀಕ್ಷೆ ಮಾಡಿಸಿ.",
        "UV-C ಮೇಲೆ ಮಾತ್ರ ಅವಲಂಬಿತವಾಗಬೇಡಿ (> 5 NTU ಕಣಗಳು UV ತಡೆಯುತ್ತವೆ). ತಾತ್ಕಾಲಿಕವಾಗಿ ಕುದಿಸಿ ಸೋಸಿ ಬಳಸಿ; ಟ್ಯಾಂಕ್ ಸ್ವಚ್ಛಗೊಳಿಸಿ 5 um ಸೆಡಿಮೆಂಟ್ ಫಿಲ್ಟರ್ ಬದಲಾಯಿಸಿ.",
        "ಕಡಿಮೆ ಕ್ಲೋರಿನ್ ಇದ್ದರೆ ಟ್ಯಾಂಕ್\u200cನಲ್ಲಿ ಬ್ಯಾಕ್ಟೀರಿಯಾ ಅಪಾಯ (UV ಪರೀಕ್ಷಿಸಿ, 90 ದಿನಗಳಿಗೊಮ್ಮೆ ಟ್ಯಾಂಕ್ ಸ್ವಚ್ಛಗೊಳಿಸಿ). ಅಧಿಕ ಕ್ಲೋರಿನ್ ವಾಸನೆಗೆ Activated Carbon ಬದಲಾಯಿಸಿ.",
        "ತಕ್ಷಣ ಕುಡಿಯುವುದನ್ನು ನಿಲ್ಲಿಸಿ. ನೀರನ್ನು ಕನಿಷ್ಠ 1 ನಿಮಿಷ ಕುದಿಸಿ (ಅಥವಾ BIS IS 14543 ಬಾಟಲಿ ನೀರು ಬಳಸಿ), ಟ್ಯಾಂಕ್ ಕ್ಲೋರಿನೇಟ್ ಮಾಡಿ BWSSB 1916 / GBA 1533 / ಆರೋಗ್ಯ ಸಹಾಯವಾಣಿ 104 ಗೆ ತಿಳಿಸಿ.",
      ],
      escTitles: [
        "ಸಾಕ್ಷಿ ಸಂಗ್ರಹಿಸಿ",
        "PG ಮಾಲೀಕರಿಗೆ / ನಿರ್ವಹಣೆಗೆ ತಿಳಿಸಿ",
        "ಅಧಿಕೃತ ದೂರು ದಾಖಲಿಸಿ",
        "ಪರಿಹಾರವಾಗದಿದ್ದರೆ / ಅನಾರೋಗ್ಯವಿದ್ದರೆ ಮೇಲ್ಮನವಿ",
      ],
      contactLabels: {
        helpline: "ಸಹಾಯವಾಣಿ",
        email: "ಇಮೇಲ್",
        office: "ಕಚೇರಿ",
        portal: "ಪೋರ್ಟಲ್",
        copy: "ಕಾಪಿ",
        copied: "ಕಾಪಿ ಆಯ್ತು!",
      },
    },
  },
};

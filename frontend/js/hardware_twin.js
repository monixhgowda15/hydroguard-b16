/**
 * HydroGuard B16 — Interactive Arduino Hardware Prototype Digital Twin
 * Renders a precision SVG wiring schematic (Uno R3, probes, 16x2 I2C LCD,
 * LEDs D6-D8, Buzzer D9, 5V Relay + Solenoid Valve D10), probe sliders,
 * live 9600-baud Serial Monitor, and Arduino .ino firmware viewer modal.
 */

import { api } from "./api.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, text = "") {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
  if (text !== "") el.textContent = text;
  return el;
}

function waterFillFromTurbidity(ntu) {
  // Smooth shift from crisp pale cyan (0 NTU) to murky silt amber-brown (12 NTU)
  const t = Math.max(0, Math.min(1, ntu / 10));
  const r = Math.round(196 + t * (168 - 196));
  const g = Math.round(234 + t * (146 - 234));
  const b = Math.round(244 + t * (108 - 244));
  return { color: `rgb(${r},${g},${b})`, opacity: (0.48 + t * 0.44).toFixed(2) };
}

export function initHardwareTwin({ toast, onTelemetryOverride }) {
  const container = document.getElementById("twin-svg-container");
  const serialBody = document.getElementById("serial-body");
  const pauseBtn = document.getElementById("btn-serial-pause");
  const clearBtn = document.getElementById("btn-serial-clear");
  const overrideBadge = document.getElementById("twin-override-badge");
  const sourceBadge = document.getElementById("twin-source-badge");
  const verdictText = document.getElementById("twin-verdict-text");
  const packetMeta = document.getElementById("twin-packet-meta");

  const sliderTds = document.getElementById("slider-tds");
  const sliderPh = document.getElementById("slider-ph");
  const sliderTurb = document.getElementById("slider-turb");
  const sliderTemp = document.getElementById("slider-temp");

  const valTds = document.getElementById("val-slider-tds");
  const valPh = document.getElementById("val-slider-ph");
  const valTurb = document.getElementById("val-slider-turb");
  const valTemp = document.getElementById("val-slider-temp");

  const adcTds = document.getElementById("adc-readout-tds");
  const adcPh = document.getElementById("adc-readout-ph");
  const adcTurb = document.getElementById("adc-readout-turb");
  const voltTds = document.getElementById("volt-readout-tds");
  const voltPh = document.getElementById("volt-readout-ph");
  const voltTurb = document.getElementById("volt-readout-turb");

  const btnValve = document.getElementById("btn-twin-valve");
  const btnBuzzer = document.getElementById("btn-twin-buzzer");
  const btnAlert = document.getElementById("btn-twin-alert");
  const btnAuto = document.getElementById("btn-twin-auto");
  const btnLowTds = document.getElementById("btn-quick-low-tds");
  const btnHighTds = document.getElementById("btn-quick-high-tds");
  const btnUnsafeTds = document.getElementById("btn-quick-unsafe-tds");

  // Firmware modal elements
  const modal = document.getElementById("firmware-modal");
  const btnViewIno = document.getElementById("btn-view-ino");
  const btnCloseIno = document.getElementById("btn-close-ino");
  const btnCopyIno = document.getElementById("btn-copy-ino");
  const codePre = document.getElementById("firmware-code-pre");

  let serialPaused = false;
  let userDragging = false;
  let debounceTimer = null;
  let dragReleaseTimer = null;
  let configSeq = 0;
  let buzzerTestActive = false;
  let firmwareCache = "";
  let lastSourceTag = "";

  // Build persistent SVG schematic once and update live attributes smoothly
  const refs = {};
  function buildSchematic() {
    if (!container) return;
    const svg = svgEl("svg", {
      viewBox: "0 0 820 385",
      class: "twin-svg",
      role: "img",
      "aria-label": "Interactive Arduino Uno R3 Water Quality Hardware Digital Twin",
    });

    // Subtle schematic engineering grid
    const defs = svgEl("defs");
    const pat = svgEl("pattern", {
      id: "twin-grid",
      width: 24,
      height: 24,
      patternUnits: "userSpaceOnUse",
    });
    pat.appendChild(
      svgEl("path", {
        d: "M 24 0 L 0 0 0 24",
        fill: "none",
        stroke: "#E7EEF3",
        "stroke-width": 0.8,
      })
    );
    defs.appendChild(pat);
    svg.appendChild(defs);
    svg.appendChild(svgEl("rect", { width: 820, height: 385, fill: "url(#twin-grid)" }));

    // ---- 1. WIRE HARNESS (drawn behind blocks) ----
    const wireGroup = svgEl("g", { fill: "none", "stroke-width": 2.2, "stroke-linejoin": "round", "stroke-linecap": "round" });
    // Sensor wires into Uno left pins
    wireGroup.appendChild(svgEl("path", { d: "M 178 135 L 222 135 L 222 162 L 266 162", stroke: "#0D7A8A" })); // A0 TDS
    wireGroup.appendChild(svgEl("path", { d: "M 178 175 L 210 175 L 210 184 L 266 184", stroke: "#1D4ED8" })); // A1 pH
    wireGroup.appendChild(svgEl("path", { d: "M 178 215 L 200 215 L 200 206 L 266 206", stroke: "#B45309" })); // A2 Turb
    wireGroup.appendChild(svgEl("path", { d: "M 178 255 L 226 255 L 226 248 L 266 248", stroke: "#475569" })); // D2 Temp

    // Uno right wires to LCD, LEDs, Buzzer, Relay
    wireGroup.appendChild(svgEl("path", { d: "M 492 98 L 534 98 L 534 78 L 560 78", stroke: "#0F766E" })); // I2C SDA/SCL
    wireGroup.appendChild(svgEl("path", { d: "M 492 108 L 542 108 L 542 96 L 560 96", stroke: "#0284C7" }));
    wireGroup.appendChild(svgEl("path", { d: "M 492 178 L 560 178", stroke: "#15803D" })); // D6
    wireGroup.appendChild(svgEl("path", { d: "M 492 198 L 560 198", stroke: "#B45309" })); // D7
    wireGroup.appendChild(svgEl("path", { d: "M 492 218 L 560 218", stroke: "#B91C1C" })); // D8
    wireGroup.appendChild(svgEl("path", { d: "M 492 246 L 528 246 L 528 252 L 560 252", stroke: "#64748B" })); // D9 Buzzer
    wireGroup.appendChild(svgEl("path", { d: "M 492 284 L 524 284 L 524 316 L 560 316", stroke: "#0F2940" })); // D10 Relay
    svg.appendChild(wireGroup);

    // ---- 2. RAW WATER SAMPLING CHAMBER (LEFT) ----
    const tankG = svgEl("g");
    tankG.appendChild(svgEl("text", { x: 24, y: 22, fill: "#0F2940", "font-size": 11, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, "1. SAMPLING CHAMBER"));
    tankG.appendChild(svgEl("rect", { x: 24, y: 46, width: 154, height: 240, rx: 10, fill: "#FFFFFF", stroke: "#8AA3B5", "stroke-width": 2 }));
    refs.waterRect = svgEl("rect", { x: 28, y: 98, width: 146, height: 184, rx: 6, fill: "#CBEBF5", opacity: "0.60" });
    tankG.appendChild(refs.waterRect);
    refs.waterWave = svgEl("path", { d: "M 28 98 Q 64 92 101 98 T 174 98", fill: "none", stroke: "#0D7A8A", "stroke-width": 1.6, opacity: "0.65" });
    tankG.appendChild(refs.waterWave);

    // Submerged probes inside chamber
    const probes = [
      { x: 46, color: "#0D7A8A", label: "TDS", pin: "A0" },
      { x: 80, color: "#1D4ED8", label: "pH", pin: "A1" },
      { x: 114, color: "#B45309", label: "TURB", pin: "A2" },
      { x: 148, color: "#475569", label: "TEMP", pin: "D2" },
    ];
    probes.forEach((p) => {
      tankG.appendChild(svgEl("line", { x1: p.x, y1: 60, x2: p.x, y2: 205, stroke: p.color, "stroke-width": 4, "stroke-linecap": "round" }));
      tankG.appendChild(svgEl("rect", { x: p.x - 10, y: 52, width: 20, height: 18, rx: 3, fill: "#FFFFFF", stroke: p.color, "stroke-width": 1.4 }));
      tankG.appendChild(svgEl("text", { x: p.x, y: 64, "text-anchor": "middle", fill: p.color, "font-size": 7.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, p.pin));
      tankG.appendChild(svgEl("text", { x: p.x, y: 222, "text-anchor": "middle", fill: "#0F2940", "font-size": 8, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, p.label));
    });

    // Live turbidity label inside chamber
    refs.chamberInfo = svgEl("text", { x: 101, y: 270, "text-anchor": "middle", fill: "#0F2940", "font-size": 9.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, "0.80 NTU · 25.0 C");
    tankG.appendChild(refs.chamberInfo);

    // Side junction badges for clean wire exits
    const sideLabels = [
      { y: 135, text: "A0" }, { y: 175, text: "A1" }, { y: 215, text: "A2" }, { y: 255, text: "D2" },
    ];
    sideLabels.forEach((sl) => {
      tankG.appendChild(svgEl("circle", { cx: 178, cy: sl.y, r: 4, fill: "#FFFFFF", stroke: "#0F2940", "stroke-width": 1.5 }));
    });
    tankG.appendChild(svgEl("text", { x: 101, y: 306, "text-anchor": "middle", fill: "#647788", "font-size": 9, "font-family": "JetBrains Mono, monospace" }, "Submerged Probes"));
    svg.appendChild(tankG);

    // ---- 3. ARDUINO UNO R3 BOARD (CENTER) ----
    const unoG = svgEl("g");
    unoG.appendChild(svgEl("text", { x: 266, y: 22, fill: "#0F2940", "font-size": 11, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, "2. ARDUINO UNO R3 (ATMEGA328P)"));
    unoG.appendChild(svgEl("rect", { x: 266, y: 46, width: 226, height: 276, rx: 10, fill: "#0E526A", stroke: "#09394A", "stroke-width": 2 }));
    // USB Type-B port + DC barrel jack
    unoG.appendChild(svgEl("rect", { x: 294, y: 34, width: 48, height: 28, rx: 3, fill: "#CBD5E1", stroke: "#64748B", "stroke-width": 1.4 }));
    unoG.appendChild(svgEl("text", { x: 318, y: 51, "text-anchor": "middle", fill: "#334155", "font-size": 8, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, "USB"));
    unoG.appendChild(svgEl("rect", { x: 422, y: 36, width: 38, height: 26, rx: 3, fill: "#1E293B", stroke: "#0F172A", "stroke-width": 1.4 }));
    unoG.appendChild(svgEl("text", { x: 441, y: 52, "text-anchor": "middle", fill: "#CBD5E1", "font-size": 7.5, "font-family": "JetBrains Mono, monospace" }, "9V DC"));

    // Board silkscreen title
    unoG.appendChild(svgEl("text", { x: 379, y: 112, "text-anchor": "middle", fill: "#FFFFFF", "font-size": 14, "font-weight": 800, "font-family": "Plus Jakarta Sans, sans-serif" }, "UNO R3"));
    unoG.appendChild(svgEl("text", { x: 379, y: 127, "text-anchor": "middle", fill: "#9FD9E3", "font-size": 8.5, "font-family": "JetBrains Mono, monospace" }, "HYDROGUARD NODE B16"));

    // On-board TX / RX / PWR status LEDs
    unoG.appendChild(svgEl("circle", { cx: 344, cy: 147, r: 3.5, fill: "#4ADE80" }));
    unoG.appendChild(svgEl("text", { x: 353, y: 150, fill: "#CFE8F0", "font-size": 7.5, "font-family": "JetBrains Mono, monospace" }, "PWR"));
    refs.txLed = svgEl("circle", { cx: 382, cy: 147, r: 3.5, fill: "#FBBF24", opacity: "0.3" });
    unoG.appendChild(refs.txLed);
    unoG.appendChild(svgEl("text", { x: 391, y: 150, fill: "#CFE8F0", "font-size": 7.5, "font-family": "JetBrains Mono, monospace" }, "TX"));
    refs.rxLed = svgEl("circle", { cx: 416, cy: 147, r: 3.5, fill: "#60A5FA", opacity: "0.3" });
    unoG.appendChild(refs.rxLed);
    unoG.appendChild(svgEl("text", { x: 425, y: 150, fill: "#CFE8F0", "font-size": 7.5, "font-family": "JetBrains Mono, monospace" }, "RX"));

    // ATmega328P DIP IC
    unoG.appendChild(svgEl("rect", { x: 334, y: 170, width: 90, height: 118, rx: 4, fill: "#1A232C", stroke: "#475569", "stroke-width": 1.2 }));
    unoG.appendChild(svgEl("circle", { cx: 348, cy: 184, r: 3.5, fill: "#64748B" }));
    unoG.appendChild(svgEl("text", { x: 379, y: 226, "text-anchor": "middle", fill: "#CBD5E1", "font-size": 8.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace", transform: "rotate(-90 379 226)" }, "ATmega328P-PU"));

    // Left analog + OneWire pin header labels
    const leftPins = [
      { y: 162, label: "A0 TDS", c: "#0D7A8A" },
      { y: 184, label: "A1 pH", c: "#1D4ED8" },
      { y: 206, label: "A2 TURB", c: "#B45309" },
      { y: 248, label: "D2 TEMP", c: "#64748B" },
    ];
    leftPins.forEach((lp) => {
      unoG.appendChild(svgEl("rect", { x: 264, y: lp.y - 6, width: 10, height: 12, rx: 2, fill: "#F8FAFC", stroke: "#0F172A", "stroke-width": 1 }));
      unoG.appendChild(svgEl("text", { x: 280, y: lp.y + 3, fill: "#E2F1FA", "font-size": 7.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, lp.label));
    });

    // Right I2C + Digital Output pin headers
    const rightPins = [
      { y: 98, label: "SDA/A4" },
      { y: 108, label: "SCL/A5" },
      { y: 178, label: "D6 GRN" },
      { y: 198, label: "D7 AMB" },
      { y: 218, label: "D8 RED" },
      { y: 246, label: "D9 BUZ" },
      { y: 284, label: "D10 RLY" },
    ];
    rightPins.forEach((rp) => {
      unoG.appendChild(svgEl("rect", { x: 484, y: rp.y - 5, width: 10, height: 10, rx: 2, fill: "#F8FAFC", stroke: "#0F172A", "stroke-width": 1 }));
      unoG.appendChild(svgEl("text", { x: 478, y: rp.y + 3, "text-anchor": "end", fill: "#E2F1FA", "font-size": 7.4, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, rp.label));
    });
    svg.appendChild(unoG);

    // ---- 4. 16x2 I2C LCD MODULE (TOP RIGHT) ----
    const lcdG = svgEl("g");
    lcdG.appendChild(svgEl("text", { x: 560, y: 22, fill: "#0F2940", "font-size": 11, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, "3. 16x2 I2C LCD (0x27)"));
    lcdG.appendChild(svgEl("rect", { x: 560, y: 46, width: 236, height: 84, rx: 7, fill: "#1A2630", stroke: "#0B1926", "stroke-width": 2 }));
    refs.lcdScreen = svgEl("rect", { x: 572, y: 58, width: 212, height: 58, rx: 4, fill: "#12483E", stroke: "#0B2E28", "stroke-width": 1.2 });
    lcdG.appendChild(refs.lcdScreen);
    refs.lcdLine1 = svgEl("text", {
      x: 582, y: 81, fill: "#DDF7FF",
      "font-size": 16, "font-weight": 700, "letter-spacing": "0.9px",
      "font-family": "JetBrains Mono, monospace",
      "xml:space": "preserve",
    }, "TDS:140  pH: 7.3");
    refs.lcdLine2 = svgEl("text", {
      x: 582, y: 105, fill: "#DDF7FF",
      "font-size": 16, "font-weight": 700, "letter-spacing": "0.9px",
      "font-family": "JetBrains Mono, monospace",
      "xml:space": "preserve",
    }, "STATUS: SAFE    ");
    lcdG.appendChild(refs.lcdLine1);
    lcdG.appendChild(refs.lcdLine2);
    svg.appendChild(lcdG);

    // ---- 5. STATUS LED ARRAY & PIEZO BUZZER (MID RIGHT) ----
    const indG = svgEl("g");
    indG.appendChild(svgEl("text", { x: 560, y: 156, fill: "#0F2940", "font-size": 11, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, "4. INDICATORS & BUZZER (D6-D9)"));
    indG.appendChild(svgEl("rect", { x: 560, y: 164, width: 236, height: 108, rx: 7, fill: "#FFFFFF", stroke: "#B8C7D1", "stroke-width": 1.5 }));

    const ledSpecs = [
      { key: "green", x: 598, label: "SAFE", pin: "D6", onFill: "#16A34A", halo: "#86EFAC" },
      { key: "amber", x: 658, label: "CAUT", pin: "D7", onFill: "#D97706", halo: "#FCD34D" },
      { key: "red", x: 718, label: "ALRT", pin: "D8", onFill: "#DC2626", halo: "#FCA5A5" },
    ];
    refs.leds = {};
    ledSpecs.forEach((l) => {
      const halo = svgEl("circle", { cx: l.x, cy: 202, r: 19, fill: l.halo, opacity: "0" });
      const dome = svgEl("circle", { cx: l.x, cy: 202, r: 11, fill: "#DCE4EA", stroke: "#475569", "stroke-width": 1.5 });
      indG.appendChild(halo);
      indG.appendChild(dome);
      indG.appendChild(svgEl("text", { x: l.x, y: 230, "text-anchor": "middle", fill: "#0F2940", "font-size": 8.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, l.pin));
      indG.appendChild(svgEl("text", { x: l.x, y: 242, "text-anchor": "middle", fill: "#647788", "font-size": 7.5, "font-family": "JetBrains Mono, monospace" }, l.label));
      refs.leds[l.key] = { dome, halo, onFill: l.onFill };
    });

    // Active Piezo Buzzer (D9)
    refs.buzzerRing = svgEl("circle", { cx: 768, cy: 202, r: 14, fill: "none", stroke: "#DC2626", "stroke-width": 2, opacity: "0" });
    refs.buzzerBody = svgEl("circle", { cx: 768, cy: 202, r: 13, fill: "#334155", stroke: "#0F172A", "stroke-width": 1.5 });
    indG.appendChild(refs.buzzerRing);
    indG.appendChild(refs.buzzerBody);
    indG.appendChild(svgEl("circle", { cx: 768, cy: 202, r: 4, fill: "#0F172A" }));
    indG.appendChild(svgEl("text", { x: 768, y: 230, "text-anchor": "middle", fill: "#0F2940", "font-size": 8.5, "font-weight": 700, "font-family": "JetBrains Mono, monospace" }, "D9"));
    indG.appendChild(svgEl("text", { x: 768, y: 242, "text-anchor": "middle", fill: "#647788", "font-size": 7.5, "font-family": "JetBrains Mono, monospace" }, "BUZZ"));
    refs.buzzerLabel = svgEl("text", { x: 678, y: 262, "text-anchor": "middle", fill: "#647788", "font-size": 8, "font-family": "JetBrains Mono, monospace" }, "Buzzer: IDLE");
    indG.appendChild(refs.buzzerLabel);
    svg.appendChild(indG);

    // ---- 6. 5V RELAY & SOLENOID VALVE (BOTTOM RIGHT) ----
    const rlyG = svgEl("g");
    rlyG.appendChild(svgEl("text", { x: 560, y: 294, fill: "#0F2940", "font-size": 11, "font-weight": 700, "font-family": "Plus Jakarta Sans, sans-serif" }, "5. RELAY & SOLENOID VALVE (D10)"));
    rlyG.appendChild(svgEl("rect", { x: 560, y: 302, width: 236, height: 64, rx: 7, fill: "#FFFFFF", stroke: "#B8C7D1", "stroke-width": 1.5 }));
    // Pipe run across valve
    rlyG.appendChild(svgEl("line", { x1: 576, y1: 334, x2: 716, y2: 334, stroke: "#CBD5E1", "stroke-width": 9, "stroke-linecap": "round" }));
    refs.valveFlow = svgEl("line", { x1: 578, y1: 334, x2: 714, y2: 334, stroke: "#0D7A8A", "stroke-width": 3.2, class: "anim-flow" });
    rlyG.appendChild(refs.valveFlow);
    // Solenoid valve bowtie body
    refs.valveBody = svgEl("polygon", { points: "628,320 628,348 648,334", fill: "#15803D", stroke: "#0F2940", "stroke-width": 1.2 });
    refs.valveBody2 = svgEl("polygon", { points: "668,320 668,348 648,334", fill: "#15803D", stroke: "#0F2940", "stroke-width": 1.2 });
    rlyG.appendChild(refs.valveBody);
    rlyG.appendChild(refs.valveBody2);
    rlyG.appendChild(svgEl("line", { x1: 648, y1: 334, x2: 648, y2: 314, stroke: "#0F2940", "stroke-width": 1.8 }));
    rlyG.appendChild(svgEl("rect", { x: 634, y: 308, width: 28, height: 10, rx: 2, fill: "#0F2940" }));
    refs.relayBadgeBg = svgEl("rect", { x: 726, y: 318, width: 60, height: 32, rx: 5, fill: "#ECFDF3", stroke: "#86EFAC", "stroke-width": 1.4 });
    refs.relayBadgeTxt = svgEl("text", { x: 756, y: 338, "text-anchor": "middle", fill: "#15803D", "font-size": 10, "font-weight": 800, "font-family": "JetBrains Mono, monospace" }, "OPEN");
    rlyG.appendChild(refs.relayBadgeBg);
    rlyG.appendChild(refs.relayBadgeTxt);
    svg.appendChild(rlyG);

    // Bottom legend note
    svg.appendChild(svgEl("text", { x: 24, y: 356, fill: "#647788", "font-size": 9, "font-family": "JetBrains Mono, monospace" }, "Packet: TDS:xxx.x,PH:x.xx,TURB:x.xx,TEMP:xx.x,ADC_TDS:xxxx,ADC_PH:xxxx,RELAY:ON|OFF @ 9600 baud"));

    container.innerHTML = "";
    container.appendChild(svg);
  }

  function appendSerialLine(raw, verdict) {
    if (!serialBody || serialPaused) return;
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    const line = document.createElement("div");
    line.className = "serial-line";

    const tsSpan = document.createElement("span");
    tsSpan.className = "serial-ts";
    tsSpan.textContent = `[${ts}]`;

    const rawSpan = document.createElement("span");
    rawSpan.className = "serial-raw";
    if (verdict === "UNSAFE") rawSpan.classList.add("is-alert");
    else if (verdict === "CAUTION_PERMISSIBLE" || verdict === "MINERAL_DEPLETED") rawSpan.classList.add("is-caution");
    else rawSpan.classList.add("is-safe");
    rawSpan.textContent = raw;

    line.appendChild(tsSpan);
    line.appendChild(rawSpan);
    serialBody.appendChild(line);

    while (serialBody.children.length > 80) {
      serialBody.removeChild(serialBody.firstChild);
    }
    const twinView = document.getElementById("view-hardware-twin");
    if (twinView && twinView.classList.contains("active")) {
      serialBody.scrollTop = serialBody.scrollHeight;
    }
  }

  function blinkTxRx() {
    if (!refs.txLed || !refs.rxLed) return;
    refs.txLed.setAttribute("opacity", "1");
    refs.rxLed.setAttribute("opacity", "1");
    window.setTimeout(() => {
      if (refs.txLed) refs.txLed.setAttribute("opacity", "0.28");
      if (refs.rxLed) refs.rxLed.setAttribute("opacity", "0.28");
    }, 180);
  }

  function renderPacket(packet) {
    if (!packet || !refs.lcdLine1) return;
    const r = packet.readings || {};
    const pins = packet.pins || {};
    const adc = packet.adc || {};
    const volts = packet.voltages || {};
    const verdict = packet.verdict || "SAFE_BALANCED";

    // Water chamber color
    const w = waterFillFromTurbidity(r.turbidity ?? 0.8);
    refs.waterRect.setAttribute("fill", w.color);
    refs.waterRect.setAttribute("opacity", w.opacity);
    refs.chamberInfo.textContent = `${Number(r.turbidity ?? 0).toFixed(2)} NTU · ${Number(r.temp_c ?? 25).toFixed(1)} C`;

    // LCD exact 2x16 character lines & backlight color
    const lines = packet.lcd_lines || ["TDS:---  pH: -- ", "STATUS: WAIT    "];
    refs.lcdLine1.textContent = lines[0] || "";
    refs.lcdLine2.textContent = lines[1] || "";
    let lcdBg = "#12483E";
    if (verdict === "UNSAFE") lcdBg = "#5A1920";
    else if (verdict === "CAUTION_PERMISSIBLE" || verdict === "MINERAL_DEPLETED") lcdBg = "#594110";
    refs.lcdScreen.setAttribute("fill", lcdBg);

    // Status LEDs (D6, D7, D8)
    const ledMap = {
      green: Boolean(pins.D6_led_green),
      amber: Boolean(pins.D7_led_amber),
      red: Boolean(pins.D8_led_red),
    };
    Object.entries(ledMap).forEach(([k, isOn]) => {
      const ref = refs.leds[k];
      if (!ref) return;
      ref.dome.setAttribute("fill", isOn ? ref.onFill : "#DCE4EA");
      ref.halo.setAttribute("opacity", isOn ? "0.48" : "0");
      ref.dome.classList.toggle("anim-pulse-fast", isOn && k === "red");
    });

    // Buzzer (D9)
    const buzOn = Boolean(pins.D9_buzzer);
    refs.buzzerBody.setAttribute("fill", buzOn ? "#DC2626" : "#334155");
    refs.buzzerRing.setAttribute("opacity", buzOn ? "0.9" : "0");
    refs.buzzerRing.classList.toggle("anim-buzzer-ring", buzOn);
    refs.buzzerLabel.textContent = buzOn ? "Buzzer: ACTIVE ALERT" : "Buzzer: IDLE";
    refs.buzzerLabel.setAttribute("fill", buzOn ? "#B91C1C" : "#647788");

    // 5V Relay & Solenoid Valve (D10)
    const relayOn = Boolean(pins.D10_relay_valve);
    refs.valveBody.setAttribute("fill", relayOn ? "#15803D" : "#B91C1C");
    refs.valveBody2.setAttribute("fill", relayOn ? "#15803D" : "#B91C1C");
    refs.valveFlow.style.display = relayOn ? "inline" : "none";
    refs.relayBadgeBg.setAttribute("fill", relayOn ? "#ECFDF3" : "#FEF2F2");
    refs.relayBadgeBg.setAttribute("stroke", relayOn ? "#86EFAC" : "#FCA5A5");
    refs.relayBadgeTxt.setAttribute("fill", relayOn ? "#15803D" : "#B91C1C");
    refs.relayBadgeTxt.textContent = relayOn ? "OPEN" : "CLOSED";

    blinkTxRx();

    // Update right-panel ADC & Voltage readouts
    if (adcTds) adcTds.textContent = `ADC: ${adc.adc_tds ?? "--"} / 1023`;
    if (adcPh) adcPh.textContent = `ADC: ${adc.adc_ph ?? "--"} / 1023`;
    if (adcTurb) adcTurb.textContent = `ADC: ${adc.adc_turbidity ?? "--"} / 1023`;
    if (voltTds) voltTds.textContent = `${Number(volts.v_tds ?? 0).toFixed(2)} V`;
    if (voltPh) voltPh.textContent = `${Number(volts.v_ph ?? 0).toFixed(2)} V`;
    if (voltTurb) voltTurb.textContent = `${Number(volts.v_turbidity ?? 0).toFixed(2)} V`;
    if (verdictText) verdictText.textContent = `Verdict: ${verdict}`;

    // Sync sliders when user isn't actively dragging
    if (!userDragging) {
      if (sliderTds && r.tds != null) {
        sliderTds.value = String(Math.round(r.tds));
        valTds.textContent = `${Number(r.tds).toFixed(1)} mg/L`;
      }
      if (sliderPh && r.ph != null) {
        sliderPh.value = String(r.ph);
        valPh.textContent = `${Number(r.ph).toFixed(2)} pH`;
      }
      if (sliderTurb && r.turbidity != null) {
        sliderTurb.value = String(r.turbidity);
        valTurb.textContent = `${Number(r.turbidity).toFixed(2)} NTU`;
      }
      if (sliderTemp && r.temp_c != null) {
        sliderTemp.value = String(r.temp_c);
        valTemp.textContent = `${Number(r.temp_c).toFixed(1)} °C`;
      }
    }

    if (overrideBadge) {
      overrideBadge.textContent = `MODE: ${packet.override_mode || "AUTO"}`;
      overrideBadge.className = "badge " + (packet.override_mode === "AUTO" ? "badge-neutral" : "badge-caution");
    }

    if (sourceBadge && packet.data_source !== lastSourceTag) {
      lastSourceTag = packet.data_source;
      const isMeas = packet.data_source === "MEASURED_FIELD";
      sourceBadge.className = `badge ${isMeas ? "badge-measured" : "badge-sim"}`;
      let dot = sourceBadge.querySelector(".badge-dot");
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "badge-dot";
        sourceBadge.appendChild(dot);
      }
      let txtNode = dot.nextSibling;
      if (!txtNode || txtNode.nodeType !== Node.TEXT_NODE) {
        txtNode = document.createTextNode("");
        sourceBadge.appendChild(txtNode);
      }
      txtNode.nodeValue = isMeas ? "MEASURED FIELD" : "SIMULATED / ESTIMATED";
    }

    if (packetMeta) {
      packetMeta.textContent = `${packet.mode} · ${packet.baudrate || 9600} baud · WQI ${packet.wqi_score}`;
    }

    if (packet.raw_serial) {
      appendSerialLine(packet.raw_serial, verdict);
    }
  }

  function pushManualSliders() {
    const payload = {
      manual_values: {
        tds: Number(sliderTds.value),
        ph: Number(sliderPh.value),
        turbidity: Number(sliderTurb.value),
        temp_c: Number(sliderTemp.value),
      },
    };
    const seq = ++configSeq;
    api.configHardware(payload)
      .then((packet) => {
        if (seq !== configSeq) return;
        renderPacket(packet);
        if (onTelemetryOverride) onTelemetryOverride(packet, { releaseEnteredLock: true });
      })
      .catch((err) => toast(`Hardware config error: ${err.message}`, "error"));
  }

  function scheduleDragRelease(delayMs) {
    window.clearTimeout(dragReleaseTimer);
    dragReleaseTimer = window.setTimeout(() => {
      userDragging = false;
    }, delayMs);
  }

  function bindSlider(el, readout, fmt) {
    if (!el) return;
    el.addEventListener("pointerdown", () => {
      window.clearTimeout(dragReleaseTimer);
      userDragging = true;
    });
    el.addEventListener("input", () => {
      window.clearTimeout(dragReleaseTimer);
      userDragging = true;
      if (readout) readout.textContent = fmt(Number(el.value));
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(pushManualSliders, 100);
    });
    const finish = () => {
      window.clearTimeout(debounceTimer);
      pushManualSliders();
      scheduleDragRelease(350);
    };
    el.addEventListener("change", finish);
    el.addEventListener("pointerup", () => scheduleDragRelease(400));
    el.addEventListener("pointercancel", () => scheduleDragRelease(120));
    el.addEventListener("blur", () => scheduleDragRelease(120));
  }

  bindSlider(sliderTds, valTds, (v) => `${v.toFixed(1)} mg/L`);
  bindSlider(sliderPh, valPh, (v) => `${v.toFixed(2)} pH`);
  bindSlider(sliderTurb, valTurb, (v) => `${v.toFixed(2)} NTU`);
  bindSlider(sliderTemp, valTemp, (v) => `${v.toFixed(1)} °C`);

  // Actuator override buttons
  if (btnValve) {
    btnValve.addEventListener("click", () => {
      api.configHardware({ actuator_command: "V" })
        .then((p) => {
          renderPacket(p);
          if (onTelemetryOverride) onTelemetryOverride(p);
          toast(`Solenoid Valve (D10) toggled to ${p.pins.D10_relay_valve ? "OPEN" : "CLOSED"}.`, "success");
        })
        .catch((err) => toast(err.message, "error"));
    });
  }
  if (btnBuzzer) {
    btnBuzzer.addEventListener("click", () => {
      buzzerTestActive = !buzzerTestActive;
      api.configHardware({ buzzer_test: buzzerTestActive })
        .then((p) => {
          renderPacket(p);
          if (onTelemetryOverride) onTelemetryOverride(p);
          toast(`Buzzer (D9) test ${buzzerTestActive ? "enabled" : "muted"}.`, "success");
        })
        .catch((err) => toast(err.message, "error"));
    });
  }
  if (btnAlert) {
    btnAlert.addEventListener("click", () => {
      api.configHardware({ actuator_command: "R" })
        .then((p) => {
          renderPacket(p);
          if (onTelemetryOverride) onTelemetryOverride(p);
          toast("Forced Red Alert (R) + Solenoid Cutoff.", "success");
        })
        .catch((err) => toast(err.message, "error"));
    });
  }
  if (btnAuto) {
    btnAuto.addEventListener("click", () => {
      buzzerTestActive = false;
      api.configHardware({ actuator_command: "X" })
        .then((p) => {
          renderPacket(p);
          if (onTelemetryOverride) onTelemetryOverride(p);
          toast("Manual overrides cleared; auto BIS threshold logic active.", "success");
        })
        .catch((err) => toast(err.message, "error"));
    });
  }

  // Quick demo buttons on Digital Twin panel
  function applyQuickSample(values, msg) {
    sliderTds.value = String(values.tds);
    sliderPh.value = String(values.ph);
    sliderTurb.value = String(values.turbidity);
    sliderTemp.value = String(values.temp_c);
    valTds.textContent = `${values.tds.toFixed(1)} mg/L`;
    valPh.textContent = `${values.ph.toFixed(2)} pH`;
    valTurb.textContent = `${values.turbidity.toFixed(2)} NTU`;
    valTemp.textContent = `${values.temp_c.toFixed(1)} °C`;
    api.configHardware({ actuator_command: "X", manual_values: values })
      .then((p) => {
        renderPacket(p);
        if (onTelemetryOverride) onTelemetryOverride(p, { releaseEnteredLock: true });
        toast(msg, "success");
      })
      .catch((err) => toast(err.message, "error"));
  }
  if (btnLowTds) btnLowTds.addEventListener("click", () => applyQuickSample({ tds: 25, ph: 7.1, turbidity: 0.3, hardness: 16, chlorine: 0.3, temp_c: 25.0 }, "Loaded 25 mg/L Over-Purified Mineral-Depleted case."));
  if (btnHighTds) btnHighTds.addEventListener("click", () => applyQuickSample({ tds: 1400, ph: 7.7, turbidity: 2.8, hardness: 480, chlorine: 0.25, temp_c: 26.5 }, "Loaded 1400 mg/L High-TDS Permissible case."));
  if (btnUnsafeTds) btnUnsafeTds.addEventListener("click", () => applyQuickSample({ tds: 2200, ph: 8.7, turbidity: 6.2, hardness: 680, chlorine: 0.05, temp_c: 27.2 }, "Loaded 2200 mg/L Unsafe Alert + Valve Cutoff case."));

  // Serial monitor controls
  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      serialPaused = !serialPaused;
      pauseBtn.textContent = serialPaused ? "Resume" : "Pause";
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      if (serialBody) serialBody.innerHTML = "";
    });
  }

  // Arduino .ino firmware viewer modal
  async function openFirmwareModal() {
    if (!modal) return;
    modal.hidden = false;
    if (!firmwareCache) {
      try {
        const res = await api.getFirmware();
        firmwareCache = res.source_code || "";
        if (codePre) codePre.textContent = firmwareCache;
      } catch (err) {
        if (codePre) codePre.textContent = `Failed to load firmware: ${err.message}`;
      }
    }
  }
  if (btnViewIno) btnViewIno.addEventListener("click", openFirmwareModal);
  if (btnCloseIno) btnCloseIno.addEventListener("click", () => { if (modal) modal.hidden = true; });
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.hidden = true;
    });
  }
  if (btnCopyIno) {
    btnCopyIno.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(firmwareCache || codePre.textContent);
        toast("Copied arduino/hydroguard_node.ino to clipboard.", "success");
      } catch {
        toast("Clipboard unavailable; select text manually.", "error");
      }
    });
  }

  buildSchematic();

  return {
    updateFromTelemetry: renderPacket,
  };
}

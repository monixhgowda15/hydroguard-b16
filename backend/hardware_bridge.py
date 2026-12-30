"""Digital Twin Telemetry Generator & Real Arduino (pyserial) Bridge.

Models the HydroGuard B16 prototype:
- Controller: Arduino Uno R3 (ATmega328P)
- Analog Sensors: TDS (A0), pH (A1), Turbidity (A2)
- Digital Sensor: DS18B20 Temperature Probe (D2)
- Display: 16x2 I2C LCD (0x27)
- Indicators / Actuators: Green LED (D6), Amber LED (D7), Red LED (D8),
  Active Buzzer (D9), 5V Relay Module / Inlet Solenoid Valve (D10)
"""

from __future__ import annotations

import os
import random
import threading
from datetime import datetime, timezone
from typing import Any, Optional

from backend.simulator import WATER_PRESETS
from backend.standards import analyze_water

try:
    import serial  # type: ignore[import-untyped]
    import serial.tools.list_ports  # type: ignore[import-untyped]

    PYSERIAL_AVAILABLE = True
except ImportError:  # pragma: no cover - fallback when pyserial is absent
    serial = None
    PYSERIAL_AVAILABLE = False

CONTROLLER_NAME = "Arduino Uno R3 (ATmega328P)"
DEFAULT_BAUDRATE = 9600
ADC_MAX = 1023
V_REF = 5.0


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _tds_to_voltage(tds_ppm: float, temp_c: float) -> float:
    """Invert Gravity Analog TDS polynomial with DS18B20 temperature compensation."""
    if tds_ppm <= 0.0:
        return 0.0
    comp_coeff = 1.0 + 0.02 * (temp_c - 25.0)
    # Solve (133.42*cv^3 - 255.86*cv^2 + 857.39*cv) * 0.5 == tds_ppm via bisection
    lo, hi = 0.0, 4.8
    for _ in range(28):
        mid = 0.5 * (lo + hi)
        est = (133.42 * mid**3 - 255.86 * mid**2 + 857.39 * mid) * 0.5
        if est < tds_ppm:
            lo = mid
        else:
            hi = mid
    raw_voltage = 0.5 * (lo + hi) * comp_coeff
    return round(_clamp(raw_voltage, 0.0, V_REF), 3)


def _ph_to_voltage(ph: float) -> float:
    """Convert pH (0-14) to typical analog pH module output voltage (2.5V @ pH 7.0)."""
    return round(_clamp(2.50 + (7.0 - ph) * 0.18, 0.0, V_REF), 3)


def _turbidity_to_voltage(turb_ntu: float) -> float:
    """Convert turbidity (NTU) to analog turbidity module voltage (~4.2V @ 0 NTU)."""
    # Smooth decreasing curve matching optical turbidity probes
    v = 4.20 - 0.24 * turb_ntu + 0.005 * min(turb_ntu, 20.0) ** 2
    return round(_clamp(v, 0.5, 4.5), 3)


def _voltage_to_adc(voltage: float) -> int:
    return int(round(_clamp(voltage / V_REF, 0.0, 1.0) * ADC_MAX))


def format_serial_packet(
    tds: float,
    ph: float,
    turb: float,
    temp_c: float,
    adc_tds: int,
    adc_ph: int,
    relay_on: bool,
) -> str:
    """Format telemetry into the exact Arduino Uno 9600-baud serial line."""
    relay_str = "ON" if relay_on else "OFF"
    return (
        f"TDS:{tds:.1f},PH:{ph:.2f},TURB:{turb:.2f},TEMP:{temp_c:.1f},"
        f"ADC_TDS:{int(adc_tds)},ADC_PH:{int(adc_ph)},RELAY:{relay_str}"
    )


def parse_serial_packet(line: str) -> dict[str, Any]:
    """Parse ``TDS:168.4,PH:7.32,TURB:0.85,TEMP:26.4,ADC_TDS:342,ADC_PH:518,RELAY:ON``."""
    if not line or not line.strip():
        raise ValueError("Empty serial packet")

    kv: dict[str, str] = {}
    for token in line.strip().split(","):
        if ":" not in token:
            raise ValueError(f"Malformed serial token: {token!r}")
        key, val = token.split(":", 1)
        kv[key.strip().upper()] = val.strip()

    required = ("TDS", "PH", "TURB", "TEMP", "ADC_TDS", "ADC_PH", "RELAY")
    missing = [k for k in required if k not in kv]
    if missing:
        raise ValueError(f"Missing required serial packet keys: {missing}")

    relay_raw = kv["RELAY"].upper()
    if relay_raw not in ("ON", "OFF", "1", "0"):
        raise ValueError(f"Invalid RELAY state: {kv['RELAY']!r}")

    return {
        "tds": float(kv["TDS"]),
        "ph": float(kv["PH"]),
        "turbidity": float(kv["TURB"]),
        "temp_c": float(kv["TEMP"]),
        "adc_tds": int(kv["ADC_TDS"]),
        "adc_ph": int(kv["ADC_PH"]),
        "relay_on": relay_raw in ("ON", "1"),
    }


def format_lcd_lines(tds: float, ph: float, verdict: str) -> list[str]:
    """Render exactly two 16-character strings for the 16x2 I2C LCD (0x27)."""
    tds_int = int(round(tds))
    if tds_int < 1000:
        line1 = f"TDS:{tds_int:<3d}  pH:{ph:3.1f}"
    else:
        line1 = f"TDS:{tds_int:<4d} pH:{ph:3.1f}"
    line1 = line1.ljust(16)[:16]

    status_map = {
        "SAFE_BALANCED": "STATUS: SAFE",
        "MINERAL_DEPLETED": "STATUS: LOW MIN",
        "CAUTION_PERMISSIBLE": "STATUS: CAUTION",
        "UNSAFE": "STATUS: ALERT!",
    }
    line2 = status_map.get(verdict, "STATUS: CHECK").ljust(16)[:16]
    return [line1, line2]


def is_cloud_hosted() -> bool:
    """Return True when running on Render cloud where local USB COM ports do not exist."""
    return os.getenv("RENDER", "").strip().lower() == "true"


def list_serial_ports() -> list[dict[str, str]]:
    """Return available COM / USB serial ports without crashing if none exist."""
    if is_cloud_hosted() or not PYSERIAL_AVAILABLE:
        return []
    try:
        ports = serial.tools.list_ports.comports()
        return [
            {
                "device": str(p.device),
                "description": str(getattr(p, "description", "") or "Serial Port"),
                "hwid": str(getattr(p, "hwid", "") or ""),
            }
            for p in ports
        ]
    except Exception:
        return []


class HardwareBridge:
    """Thread-safe manager for Simulation Digital Twin and live Arduino serial I/O."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._rng = random.Random(10500)
        self._mode: str = "SIMULATION"
        self._requested_mode: str = "SIMULATION"
        self._port: Optional[str] = None
        self._baudrate: int = DEFAULT_BAUDRATE
        self._serial_conn: Any = None
        self._status_message: str = (
            "Digital Twin SIMULATION mode active (no physical Arduino attached)."
        )

        # Simulation stability: locked/steady by default for crisp presentations
        self._auto_fluctuate: bool = False
        self._last_live_packet: Optional[dict[str, Any]] = None

        # Active simulation profile defaults to optimal Cauvery supply
        self._active_preset: Optional[str] = "cauvery_municipal"
        self._base_values: dict[str, float] = {
            "tds": float(WATER_PRESETS["cauvery_municipal"]["tds"]),
            "ph": float(WATER_PRESETS["cauvery_municipal"]["ph"]),
            "turbidity": float(WATER_PRESETS["cauvery_municipal"]["turbidity"]),
            "hardness": float(WATER_PRESETS["cauvery_municipal"]["hardness"]),
            "chlorine": float(WATER_PRESETS["cauvery_municipal"]["chlorine"]),
            "temp_c": float(WATER_PRESETS["cauvery_municipal"]["temp_c"]),
        }

        # Manual actuator overrides ('G', 'A', 'R', 'V', 'X')
        self._led_override: Optional[str] = None  # 'G' | 'A' | 'R' | None
        self._relay_override: Optional[bool] = None  # True | False | None
        self._buzzer_test: bool = False
        self._last_relay_on: bool = True

    def _close_serial_unlocked(self) -> None:
        if self._serial_conn is not None:
            try:
                self._serial_conn.close()
            except Exception:
                pass
            self._serial_conn = None
        self._last_live_packet = None

    def close(self) -> None:
        with self._lock:
            self._close_serial_unlocked()

    def _derive_pin_states(
        self, verdict: str, live_relay_on: Optional[bool] = None
    ) -> dict[str, Any]:
        # Default automatic BIS-driven pin logic
        green = verdict == "SAFE_BALANCED"
        amber = verdict in ("CAUTION_PERMISSIBLE", "MINERAL_DEPLETED")
        red = verdict == "UNSAFE"
        buzzer = verdict == "UNSAFE"
        relay_on = live_relay_on if live_relay_on is not None else (verdict != "UNSAFE")

        # Apply manual overrides if active
        if self._led_override == "G":
            green, amber, red = True, False, False
            buzzer = False
        elif self._led_override == "A":
            green, amber, red = False, True, False
            buzzer = False
        elif self._led_override == "R":
            green, amber, red = False, False, True
            buzzer = True

        if self._relay_override is not None:
            relay_on = self._relay_override

        if self._buzzer_test:
            buzzer = True

        self._last_relay_on = relay_on

        return {
            "A0_tds_sensor": "INPUT_ANALOG",
            "A1_ph_sensor": "INPUT_ANALOG",
            "A2_turbidity_sensor": "INPUT_ANALOG",
            "D2_ds18b20_temp": "INPUT_ONEWIRE",
            "I2C_0x27_lcd": "OUTPUT_I2C_16X2",
            "D6_led_green": green,
            "D7_led_amber": amber,
            "D8_led_red": red,
            "D9_buzzer": buzzer,
            "D10_relay_valve": relay_on,
        }

    def _override_mode_label(self) -> str:
        parts: list[str] = []
        if self._led_override:
            parts.append(f"LED:{self._led_override}")
        if self._relay_override is not None:
            parts.append(f"RELAY:{'ON' if self._relay_override else 'OFF'}")
        if self._buzzer_test:
            parts.append("BUZZER:TEST")
        return "AUTO" if not parts else "MANUAL(" + ",".join(parts) + ")"

    def _send_serial_command_unlocked(self, cmd: str) -> None:
        if self._serial_conn is not None:
            try:
                self._serial_conn.write(cmd.encode("ascii"))
                self._serial_conn.flush()
            except Exception as exc:
                self._status_message = f"Failed to send '{cmd}' to Arduino: {exc}"

    def _randomize_base_values_unlocked(self) -> None:
        """Generate one realistic Bengaluru-style water sample and lock onto it."""
        archetypes = [
            # (tds_range, ph_range, turb_range, hardness_factor, chl_range)
            ((90.0, 280.0), (6.85, 7.65), (0.3, 1.0), (0.48, 0.72), (0.22, 0.55)),   # Safe Cauvery-like
            ((540.0, 1150.0), (7.2, 8.1), (1.3, 3.8), (0.38, 0.55), (0.02, 0.25)),   # Moderate borewell
            ((1200.0, 1920.0), (7.5, 8.35), (2.4, 4.8), (0.34, 0.48), (0.0, 0.15)),  # Heavy borewell
            ((18.0, 46.0), (6.05, 6.75), (0.1, 0.45), (0.45, 0.75), (0.0, 0.12)),    # Over-purified RO
            ((420.0, 2400.0), (5.8, 9.0), (5.2, 9.5), (0.30, 0.52), (0.0, 0.35)),    # Turbid / non-compliant
        ]
        tds_r, ph_r, turb_r, hard_f, chl_r = self._rng.choice(archetypes)
        tds = round(self._rng.uniform(*tds_r), 1)
        # Ensure consecutive randomize clicks visibly move the sample
        if abs(tds - self._base_values["tds"]) < 15.0:
            tds = round(_clamp(tds + 65.0, 15.0, 2450.0), 1)
        ph = round(self._rng.uniform(*ph_r), 2)
        turb = round(self._rng.uniform(*turb_r), 2)
        hardness = round(_clamp(tds * self._rng.uniform(*hard_f), 10.0, 950.0), 1)
        chlorine = round(self._rng.uniform(*chl_r), 2)
        temp_c = round(self._rng.uniform(22.5, 29.5), 1)

        self._active_preset = "custom_random"
        self._base_values = {
            "tds": tds,
            "ph": ph,
            "turbidity": turb,
            "hardness": hardness,
            "chlorine": chlorine,
            "temp_c": temp_c,
        }

    def randomize_sample(self) -> dict[str, Any]:
        """Generate a single random realistic water sample and return telemetry."""
        with self._lock:
            if self._mode == "ARDUINO_LIVE":
                raise ValueError(
                    "Cannot randomize sample while connected to live Arduino USB hardware."
                )
            self._randomize_base_values_unlocked()
            return self._read_simulation_packet_unlocked()

    def configure(
        self,
        mode: Optional[str] = None,
        port: Optional[str] = None,
        baudrate: Optional[int] = None,
        preset: Optional[str] = None,
        manual_values: Optional[dict[str, float]] = None,
        clear_manual_values: bool = False,
        actuator_command: Optional[str] = None,
        buzzer_test: Optional[bool] = None,
        auto_fluctuate: Optional[bool] = None,
        action: Optional[str] = None,
    ) -> dict[str, Any]:
        """Update mode, COM port, simulated water profile, drift lock, or actuator override."""
        with self._lock:
            if baudrate is not None:
                self._baudrate = int(baudrate)

            if port is not None:
                self._port = port or None

            if auto_fluctuate is not None:
                self._auto_fluctuate = bool(auto_fluctuate)

            if preset is not None:
                if preset not in WATER_PRESETS:
                    raise ValueError(
                        f"Unknown water preset {preset!r}. Valid presets: {sorted(WATER_PRESETS)}"
                    )
                p = WATER_PRESETS[preset]
                self._active_preset = preset
                self._base_values = {
                    "tds": float(p["tds"]),
                    "ph": float(p["ph"]),
                    "turbidity": float(p["turbidity"]),
                    "hardness": float(p["hardness"]),
                    "chlorine": float(p["chlorine"]),
                    "temp_c": float(p["temp_c"]),
                }

            if clear_manual_values:
                p_key = self._active_preset if self._active_preset in WATER_PRESETS else "cauvery_municipal"
                p = WATER_PRESETS[p_key]
                self._base_values = {
                    "tds": float(p["tds"]),
                    "ph": float(p["ph"]),
                    "turbidity": float(p["turbidity"]),
                    "hardness": float(p["hardness"]),
                    "chlorine": float(p["chlorine"]),
                    "temp_c": float(p["temp_c"]),
                }

            if manual_values:
                self._active_preset = "custom_manual"
                allowed_bounds = {
                    "tds": (0.0, 10000.0),
                    "ph": (0.0, 14.0),
                    "turbidity": (0.0, 200.0),
                    "hardness": (0.0, 5000.0),
                    "chlorine": (0.0, 20.0),
                    "temp_c": (0.0, 60.0),
                }
                for key, val in manual_values.items():
                    if key in allowed_bounds:
                        lo, hi = allowed_bounds[key]
                        self._base_values[key] = _clamp(float(val), lo, hi)

            if action == "randomize_once":
                target_mode = mode if mode is not None else self._mode
                if target_mode == "ARDUINO_LIVE" and self._serial_conn is not None:
                    raise ValueError(
                        "Cannot randomize sample while connected to live Arduino USB hardware."
                    )
                self._randomize_base_values_unlocked()

            if actuator_command is not None:
                cmd = actuator_command.upper()
                if cmd in ("G", "A", "R"):
                    self._led_override = cmd
                    if cmd == "R":
                        self._relay_override = False
                elif cmd == "V":
                    current = (
                        self._relay_override
                        if self._relay_override is not None
                        else self._last_relay_on
                    )
                    self._relay_override = not current
                elif cmd == "X":
                    self._led_override = None
                    self._relay_override = None
                    self._buzzer_test = False
                self._send_serial_command_unlocked(cmd)

            if buzzer_test is not None:
                self._buzzer_test = bool(buzzer_test)

            if mode is not None:
                self._requested_mode = mode
                if mode == "SIMULATION":
                    self._close_serial_unlocked()
                    self._mode = "SIMULATION"
                    self._status_message = "Digital Twin SIMULATION mode active."
                elif mode == "ARDUINO_LIVE":
                    self._attempt_connect_arduino_unlocked()

        return self.get_telemetry()

    def _attempt_connect_arduino_unlocked(self) -> None:
        self._close_serial_unlocked()

        if is_cloud_hosted():
            self._mode = "SIMULATION"
            self._status_message = (
                "USB Arduino requires running locally; Simulation Twin active on cloud."
            )
            return

        ports = list_serial_ports()

        if not PYSERIAL_AVAILABLE:
            self._mode = "SIMULATION"
            self._status_message = (
                "pyserial is not installed; gracefully falling back to SIMULATION mode."
            )
            return

        target_port = self._port or (ports[0]["device"] if ports else None)
        if not target_port:
            self._mode = "SIMULATION"
            self._status_message = (
                "No Arduino COM/USB port detected; gracefully falling back to SIMULATION mode."
            )
            return

        try:
            self._serial_conn = serial.Serial(
                port=target_port, baudrate=self._baudrate, timeout=1.0
            )
            self._port = target_port
            self._mode = "ARDUINO_LIVE"
            self._status_message = f"Connected to Arduino on {target_port} @ {self._baudrate} baud."
        except Exception as exc:
            self._serial_conn = None
            self._mode = "SIMULATION"
            self._status_message = (
                f"Unable to open Arduino port {target_port} ({exc}); "
                "gracefully falling back to SIMULATION mode."
            )

    def _read_simulation_packet_unlocked(self) -> dict[str, Any]:
        # Locked by default (auto_fluctuate=False): zero noise, zero ADC drift.
        base = self._base_values
        if self._auto_fluctuate:
            tds = _clamp(base["tds"] + self._rng.uniform(-2.2, 2.2), 0.0, 10000.0)
            ph = _clamp(base["ph"] + self._rng.uniform(-0.04, 0.04), 0.0, 14.0)
            turb = _clamp(base["turbidity"] + self._rng.uniform(-0.05, 0.05), 0.0, 200.0)
            temp_c = _clamp(base["temp_c"] + self._rng.uniform(-0.15, 0.15), 0.0, 60.0)
        else:
            tds = _clamp(base["tds"], 0.0, 10000.0)
            ph = _clamp(base["ph"], 0.0, 14.0)
            turb = _clamp(base["turbidity"], 0.0, 200.0)
            temp_c = _clamp(base["temp_c"], 0.0, 60.0)
        hardness = base["hardness"]
        chlorine = base["chlorine"]

        v_tds = _tds_to_voltage(tds, temp_c)
        v_ph = _ph_to_voltage(ph)
        v_turb = _turbidity_to_voltage(turb)
        adc_tds = _voltage_to_adc(v_tds)
        adc_ph = _voltage_to_adc(v_ph)
        adc_turb = _voltage_to_adc(v_turb)

        analysis = analyze_water(
            tds=tds,
            ph=ph,
            turbidity=turb,
            hardness=hardness,
            chlorine=chlorine,
            temp_c=temp_c,
            data_source="SIMULATED_ESTIMATED",
        )
        verdict = analysis["overall_verdict"]
        pins = self._derive_pin_states(verdict)
        relay_on = bool(pins["D10_relay_valve"])
        lcd_lines = format_lcd_lines(tds, ph, verdict)
        raw_serial = format_serial_packet(
            tds=tds,
            ph=ph,
            turb=turb,
            temp_c=temp_c,
            adc_tds=adc_tds,
            adc_ph=adc_ph,
            relay_on=relay_on,
        )

        return {
            "data_source": "SIMULATED_ESTIMATED",
            "mode": "SIMULATION",
            "requested_mode": self._requested_mode,
            "hardware_connected": False,
            "cloud_hosted": is_cloud_hosted(),
            "auto_fluctuate": self._auto_fluctuate,
            "port": self._port,
            "baudrate": self._baudrate,
            "available_ports": list_serial_ports(),
            "status_message": self._status_message,
            "active_preset": self._active_preset,
            "override_mode": self._override_mode_label(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "controller": CONTROLLER_NAME,
            "readings": {
                "tds": round(tds, 1),
                "ph": round(ph, 2),
                "turbidity": round(turb, 2),
                "temp_c": round(temp_c, 1),
                "hardness": round(hardness, 1),
                "chlorine": round(chlorine, 2),
            },
            "adc": {
                "adc_tds": adc_tds,
                "adc_ph": adc_ph,
                "adc_turbidity": adc_turb,
            },
            "voltages": {
                "v_tds": v_tds,
                "v_ph": v_ph,
                "v_turbidity": v_turb,
            },
            "pins": pins,
            "lcd_lines": lcd_lines,
            "raw_serial": raw_serial,
            "verdict": verdict,
            "wqi_score": analysis["wqi_score"],
        }

    def get_telemetry(self) -> dict[str, Any]:
        """Return one telemetry snapshot from live Arduino serial or Digital Twin."""
        with self._lock:
            if self._mode == "ARDUINO_LIVE" and self._serial_conn is not None:
                try:
                    raw_bytes = self._serial_conn.readline()
                    raw_line = raw_bytes.decode("ascii", errors="ignore").strip()
                    if raw_line:
                        parsed = parse_serial_packet(raw_line)
                        tds = parsed["tds"]
                        ph = parsed["ph"]
                        turb = parsed["turbidity"]
                        temp_c = parsed["temp_c"]
                        adc_tds = parsed["adc_tds"]
                        adc_ph = parsed["adc_ph"]
                        relay_on = parsed["relay_on"]

                        v_tds = round((adc_tds / ADC_MAX) * V_REF, 3)
                        v_ph = round((adc_ph / ADC_MAX) * V_REF, 3)
                        v_turb = _turbidity_to_voltage(turb)
                        adc_turb = _voltage_to_adc(v_turb)

                        analysis = analyze_water(
                            tds=tds,
                            ph=ph,
                            turbidity=turb,
                            temp_c=temp_c,
                            data_source="MEASURED_FIELD",
                        )
                        verdict = analysis["overall_verdict"]
                        pins = self._derive_pin_states(verdict, live_relay_on=relay_on)
                        lcd_lines = format_lcd_lines(tds, ph, verdict)

                        live_packet = {
                            "data_source": "MEASURED_FIELD",
                            "mode": "ARDUINO_LIVE",
                            "requested_mode": self._requested_mode,
                            "hardware_connected": True,
                            "cloud_hosted": is_cloud_hosted(),
                            "auto_fluctuate": self._auto_fluctuate,
                            "port": self._port,
                            "baudrate": self._baudrate,
                            "available_ports": list_serial_ports(),
                            "status_message": self._status_message,
                            "active_preset": None,
                            "override_mode": self._override_mode_label(),
                            "timestamp": datetime.now(timezone.utc).isoformat(),
                            "controller": CONTROLLER_NAME,
                            "readings": {
                                "tds": round(tds, 1),
                                "ph": round(ph, 2),
                                "turbidity": round(turb, 2),
                                "temp_c": round(temp_c, 1),
                            },
                            "adc": {
                                "adc_tds": adc_tds,
                                "adc_ph": adc_ph,
                                "adc_turbidity": adc_turb,
                            },
                            "voltages": {
                                "v_tds": v_tds,
                                "v_ph": v_ph,
                                "v_turbidity": v_turb,
                            },
                            "pins": pins,
                            "lcd_lines": lcd_lines,
                            "raw_serial": raw_line,
                            "verdict": verdict,
                            "wqi_score": analysis["wqi_score"],
                        }
                        self._last_live_packet = live_packet
                        return live_packet
                    if self._last_live_packet is not None:
                        return {
                            **self._last_live_packet,
                            "auto_fluctuate": self._auto_fluctuate,
                            "timestamp": datetime.now(timezone.utc).isoformat(),
                            "status_message": f"Connected to Arduino on {self._port}; awaiting next serial frame.",
                        }
                except Exception as exc:
                    self._close_serial_unlocked()
                    self._mode = "SIMULATION"
                    self._status_message = (
                        f"Arduino serial stream interrupted ({exc}); "
                        "gracefully falling back to SIMULATION mode."
                    )

            return self._read_simulation_packet_unlocked()


# Module-level singleton shared by REST endpoints and WebSocket streamer
hardware_bridge = HardwareBridge()

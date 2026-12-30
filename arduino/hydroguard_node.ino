/*
 * HydroGuard B16 — Reference Arduino Uno R3 (ATmega328P) Node Firmware
 * Course: 1BCP308, Batch B16 — BIT Bengaluru (Primary SDG: 6, Supporting: SDG 3)
 *
 * Pin Mapping (matches backend/hardware_bridge.py exactly):
 *   A0  -> Gravity Analog TDS Sensor (0-2.3V typical; temperature-compensated)
 *   A1  -> Analog pH Sensor Module (calibrated around 2.50V @ pH 7.0)
 *   A2  -> Analog Turbidity Sensor Module (optical attenuation voltage)
 *   D2  -> DS18B20 Waterproof Temperature Probe (OneWire + 4.7k pull-up)
 *   I2C -> 16x2 I2C LCD at address 0x27 (SDA: A4, SCL: A5)
 *   D6  -> Green Safe LED (BIS SAFE_BALANCED)
 *   D7  -> Amber Caution LED (CAUTION_PERMISSIBLE / MINERAL_DEPLETED)
 *   D8  -> Red Alert LED (UNSAFE)
 *   D9  -> Active Buzzer (active HIGH on UNSAFE)
 *   D10 -> 5V Relay Module (Inlet Solenoid Valve / Filtration Pump)
 *
 * Serial Protocol (9600 baud, emitted every 1000 ms):
 *   TDS:168.4,PH:7.32,TURB:0.85,TEMP:26.4,ADC_TDS:342,ADC_PH:518,RELAY:ON
 *
 * Incoming Single-Char Actuator Commands (from backend/hardware_bridge.py):
 *   'G' -> Force Green LED ON (demo/test override)
 *   'A' -> Force Amber LED ON (demo/test override)
 *   'R' -> Force Red LED + Buzzer ON, Relay OFF (alert/shutoff test)
 *   'V' -> Toggle 5V Relay Module (inlet solenoid valve)
 *   'X' -> Clear manual override and resume autonomous BIS threshold logic
 *
 * Libraries required in Arduino IDE:
 *   - OneWire
 *   - DallasTemperature
 *   - LiquidCrystal_I2C
 */

#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <LiquidCrystal_I2C.h>

// ----- Pin Definitions -----
const int PIN_TDS       = A0;
const int PIN_PH        = A1;
const int PIN_TURBIDITY = A2;
const int PIN_TEMP_OW   = 2;

const int PIN_LED_GREEN = 6;
const int PIN_LED_AMBER = 7;
const int PIN_LED_RED   = 8;
const int PIN_BUZZER    = 9;
const int PIN_RELAY     = 10;

// ----- Calibration & Timing Constants -----
const float VREF           = 5.0;
const int   ADC_RES        = 1023;
const float PH_OFFSET_VOLT = 0.0;      // Adjust during 2-point pH 4.0 / 7.0 calibration
const float PH_SLOPE       = -5.556;   // Matches -0.18 V/pH module slope (1 / -0.18)
const unsigned long SAMPLE_INTERVAL_MS = 1000;
const int   MEDIAN_SAMPLES = 9;

// ----- Peripherals -----
OneWire oneWire(PIN_TEMP_OW);
DallasTemperature tempSensors(&oneWire);
LiquidCrystal_I2C lcd(0x27, 16, 2);

// ----- Override State -----
// 'N' = Auto BIS logic, 'G' = Force Green, 'A' = Force Amber, 'R' = Force Red
char ledOverride     = 'N';
int  relayOverride   = -1;     // -1 = Auto, 0 = Forced OFF, 1 = Forced ON
bool lastRelayState  = true;
unsigned long lastTickMs = 0;

// Read analog pin multiple times and return median to suppress switching noise
int readAnalogMedian(int pin) {
  int buf[MEDIAN_SAMPLES];
  for (int i = 0; i < MEDIAN_SAMPLES; i++) {
    buf[i] = analogRead(pin);
    delay(2);
  }
  // Simple insertion sort for small buffer
  for (int i = 1; i < MEDIAN_SAMPLES; i++) {
    int key = buf[i];
    int j = i - 1;
    while (j >= 0 && buf[j] > key) {
      buf[j + 1] = buf[j];
      j--;
    }
    buf[j + 1] = key;
  }
  return buf[MEDIAN_SAMPLES / 2];
}

float computeTdsPpm(float voltage, float tempC) {
  float compensationCoeff = 1.0 + 0.02 * (tempC - 25.0);
  if (compensationCoeff <= 0.1) compensationCoeff = 1.0;
  float cv = voltage / compensationCoeff;
  float tds = (133.42 * cv * cv * cv - 255.86 * cv * cv + 857.39 * cv) * 0.5;
  return (tds < 0.0) ? 0.0 : tds;
}

float computePh(float voltage) {
  float ph = 7.0 + ((voltage + PH_OFFSET_VOLT) - 2.50) * PH_SLOPE;
  if (ph < 0.0) ph = 0.0;
  if (ph > 14.0) ph = 14.0;
  return ph;
}

float computeTurbidityNtu(float voltage) {
  // Approximate monotonic inversion matching optical turbidity sensor output (~4.2V @ 0 NTU)
  if (voltage >= 4.20) return 0.0;
  float ntu = (4.20 - voltage) / 0.24;
  if (ntu < 0.0) ntu = 0.0;
  if (ntu > 200.0) ntu = 200.0;
  return ntu;
}

void handleSerialCommands() {
  while (Serial.available() > 0) {
    char cmd = Serial.read();
    switch (cmd) {
      case 'G':
      case 'g':
        ledOverride = 'G';
        break;
      case 'A':
      case 'a':
        ledOverride = 'A';
        break;
      case 'R':
      case 'r':
        ledOverride = 'R';
        relayOverride = 0; // Shut inlet solenoid during alert test
        break;
      case 'V':
      case 'v':
        if (relayOverride == -1) {
          relayOverride = lastRelayState ? 0 : 1;
        } else {
          relayOverride = (relayOverride == 1) ? 0 : 1;
        }
        break;
      case 'X':
      case 'x':
        ledOverride = 'N';
        relayOverride = -1;
        break;
      default:
        break;
    }
  }
}

void updateLcd(float tds, float ph, const char* statusText) {
  char line1[17];
  char line2[17];
  char phBuf[8];
  dtostrf(ph, 3, 1, phBuf);

  int tdsInt = (int)(tds + 0.5);
  if (tdsInt < 1000) {
    snprintf(line1, sizeof(line1), "TDS:%-3d  pH:%s", tdsInt, phBuf);
  } else {
    snprintf(line1, sizeof(line1), "TDS:%-4d pH:%s", tdsInt, phBuf);
  }
  snprintf(line2, sizeof(line2), "STATUS: %-8s", statusText);

  // Pad trailing spaces cleanly to avoid ghost characters
  for (int i = strlen(line1); i < 16; i++) line1[i] = ' ';
  line1[16] = '\0';
  for (int i = strlen(line2); i < 16; i++) line2[i] = ' ';
  line2[16] = '\0';

  lcd.setCursor(0, 0);
  lcd.print(line1);
  lcd.setCursor(0, 1);
  lcd.print(line2);
}

void setup() {
  Serial.begin(9600);

  pinMode(PIN_LED_GREEN, OUTPUT);
  pinMode(PIN_LED_AMBER, OUTPUT);
  pinMode(PIN_LED_RED,   OUTPUT);
  pinMode(PIN_BUZZER,    OUTPUT);
  pinMode(PIN_RELAY,     OUTPUT);

  digitalWrite(PIN_LED_GREEN, LOW);
  digitalWrite(PIN_LED_AMBER, LOW);
  digitalWrite(PIN_LED_RED,   LOW);
  digitalWrite(PIN_BUZZER,    LOW);
  digitalWrite(PIN_RELAY,     HIGH); // Default valve ON

  tempSensors.begin();

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("HydroGuard B16  ");
  lcd.setCursor(0, 1);
  lcd.print("BIT Bengaluru   ");
  delay(1200);
  lcd.clear();
}

void loop() {
  handleSerialCommands();

  unsigned long now = millis();
  if (now - lastTickMs < SAMPLE_INTERVAL_MS) {
    return;
  }
  lastTickMs = now;

  // 1. Acquire DS18B20 Temperature (fallback to 25.0 C if disconnected)
  tempSensors.requestTemperatures();
  float tempC = tempSensors.getTempCByIndex(0);
  if (tempC == DEVICE_DISCONNECTED_C || tempC < 0.0 || tempC > 60.0) {
    tempC = 25.0;
  }

  // 2. Acquire Analog Readings (median filtered)
  int adcTds  = readAnalogMedian(PIN_TDS);
  int adcPh   = readAnalogMedian(PIN_PH);
  int adcTurb = readAnalogMedian(PIN_TURBIDITY);

  float vTds  = (adcTds  / (float)ADC_RES) * VREF;
  float vPh   = (adcPh   / (float)ADC_RES) * VREF;
  float vTurb = (adcTurb / (float)ADC_RES) * VREF;

  float tds  = computeTdsPpm(vTds, tempC);
  float ph   = computePh(vPh);
  float turb = computeTurbidityNtu(vTurb);

  // 3. Evaluate BIS IS 10500:2012 Thresholds
  bool isUnsafe   = (tds > 2000.0 || ph < 6.5 || ph > 8.5 || turb > 5.0);
  bool isCaution  = (!isUnsafe) && (tds > 500.0 || turb > 1.0);
  bool isLowMin   = (!isUnsafe && !isCaution) && (tds < 50.0);

  bool ledGreen = (!isUnsafe && !isCaution && !isLowMin);
  bool ledAmber = (isCaution || isLowMin);
  bool ledRed   = isUnsafe;
  bool buzzer   = isUnsafe;
  bool relayOn  = !isUnsafe; // Auto-shutoff solenoid on UNSAFE

  const char* statusLabel = "SAFE";
  if (isUnsafe) {
    statusLabel = "ALERT!";
  } else if (isCaution) {
    statusLabel = "CAUTION";
  } else if (isLowMin) {
    statusLabel = "LOW MIN";
  }

  // 4. Apply Manual Serial Overrides
  if (ledOverride == 'G') {
    ledGreen = true; ledAmber = false; ledRed = false; buzzer = false;
  } else if (ledOverride == 'A') {
    ledGreen = false; ledAmber = true; ledRed = false; buzzer = false;
  } else if (ledOverride == 'R') {
    ledGreen = false; ledAmber = false; ledRed = true; buzzer = true;
  }
  if (relayOverride != -1) {
    relayOn = (relayOverride == 1);
  }
  lastRelayState = relayOn;

  // 5. Drive Hardware Outputs
  digitalWrite(PIN_LED_GREEN, ledGreen ? HIGH : LOW);
  digitalWrite(PIN_LED_AMBER, ledAmber ? HIGH : LOW);
  digitalWrite(PIN_LED_RED,   ledRed   ? HIGH : LOW);
  digitalWrite(PIN_BUZZER,    buzzer   ? HIGH : LOW);
  digitalWrite(PIN_RELAY,     relayOn  ? HIGH : LOW);

  // 6. Refresh 16x2 I2C LCD
  updateLcd(tds, ph, statusLabel);

  // 7. Emit Exact Serial Telemetry Packet (9600 baud)
  Serial.print("TDS:");
  Serial.print(tds, 1);
  Serial.print(",PH:");
  Serial.print(ph, 2);
  Serial.print(",TURB:");
  Serial.print(turb, 2);
  Serial.print(",TEMP:");
  Serial.print(tempC, 1);
  Serial.print(",ADC_TDS:");
  Serial.print(adcTds);
  Serial.print(",ADC_PH:");
  Serial.print(adcPh);
  Serial.print(",RELAY:");
  Serial.println(relayOn ? "ON" : "OFF");
}

#include <Wire.h>
#include <Adafruit_MCP4725.h>
#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>

// -----------------------------------------------------------------------------
// E-Bull NodeMCU firmware
//
// Automatic mode:
//   GET /severity?left=<0-4>&right=<0-4>
// Manual mode:
//   GET /pump?pressure=<0-100>&commandId=<positive integer>
//   The requested level remains active until another pump command, a mode
//   change, or a controller restart.
// Mode selection:
//   GET /mode?value=automatic|manual
// Status:
//   GET /status
//
// Only the endpoint matching the selected operating mode is accepted. Each
// mode transition drives the DAC to zero first, so no old automatic or manual
// request can silently turn the pump on in the new mode.
// -----------------------------------------------------------------------------

// MCP4725 ---------------------------------------------------------------------
constexpr uint8_t MCP4725_ADDRESS = 0x60;
constexpr uint16_t DAC_MAX = 4095;
constexpr float DAC_REFERENCE_VOLTAGE = 5.0F;

// The existing automatic controller uses 0.0 V through 5.0 V. No relay,
// enable pin, pressure sensor, or flow sensor exists in this project. Manual
// pressure therefore means a requested controller level, linearly calibrated
// over the same verified DAC range; it is not measured pump pressure.
constexpr float MANUAL_DAC_MIN_VOLTAGE = 0.0F;
constexpr float MANUAL_DAC_MAX_VOLTAGE = DAC_REFERENCE_VOLTAGE;

// ESP8266 access point ---------------------------------------------------------
constexpr char WIFI_SSID[] = "E-Bull-Control";
constexpr char WIFI_PASSWORD[] = "12345678";
const IPAddress ACCESS_POINT_IP(192, 168, 4, 1);
const IPAddress ACCESS_POINT_GATEWAY(192, 168, 4, 1);
const IPAddress ACCESS_POINT_SUBNET(255, 255, 255, 0);

enum class OperatingMode : uint8_t {
  AUTOMATIC,
  MANUAL,
};

Adafruit_MCP4725 dac;
ESP8266WebServer server(80);

OperatingMode operatingMode = OperatingMode::AUTOMATIC;
uint8_t currentLeftSeverity = 0;
uint8_t currentRightSeverity = 0;
uint8_t currentAppliedSeverity = 0;
uint8_t currentManualPressure = 0;
uint32_t lastManualCommandId = 0;
uint16_t currentDacValue = 0;

const char *modeName() {
  return operatingMode == OperatingMode::AUTOMATIC ? "automatic" : "manual";
}

bool isPumpCommandedOn() {
  return currentDacValue > 0;
}

// A String::toInt() call treats malformed text as zero. Validate every
// character before conversion so invalid client input can never lower or raise
// the controller level unexpectedly.
bool parseUnsignedLong(const String &value, uint32_t &parsedValue) {
  if (value.length() == 0 || value.length() > 10) return false;

  uint32_t result = 0;
  for (uint16_t index = 0; index < value.length(); ++index) {
    const char character = value.charAt(index);
    if (!isDigit(character)) return false;
    const uint8_t digit = static_cast<uint8_t>(character - '0');
    if (result > (UINT32_MAX - digit) / 10UL) return false;
    result = result * 10UL + digit;
  }
  parsedValue = result;
  return true;
}

bool parseSeverityLevel(const String &value, uint8_t &severityLevel) {
  uint32_t parsedValue = 0;
  if (value.length() != 1 || !parseUnsignedLong(value, parsedValue) || parsedValue > 4) {
    return false;
  }
  severityLevel = static_cast<uint8_t>(parsedValue);
  return true;
}

bool parsePumpPressure(const String &value, uint8_t &pressure) {
  uint32_t parsedValue = 0;
  if (!parseUnsignedLong(value, parsedValue) || parsedValue > 100 || parsedValue % 5 != 0) {
    return false;
  }
  pressure = static_cast<uint8_t>(parsedValue);
  return true;
}

float severityToVoltage(const uint8_t severityLevel) {
  switch (severityLevel) {
    case 0: return 0.0F;
    case 1: return 1.0F;
    case 2: return 2.0F;
    case 3: return 3.5F;
    case 4: return 5.0F;
    default: return 0.0F;
  }
}

float manualPressureToVoltage(const uint8_t pressure) {
  const float requestedFraction = static_cast<float>(pressure) / 100.0F;
  return MANUAL_DAC_MIN_VOLTAGE
      + requestedFraction * (MANUAL_DAC_MAX_VOLTAGE - MANUAL_DAC_MIN_VOLTAGE);
}

uint16_t voltageToDacValue(const float voltage) {
  const float boundedVoltage = constrain(voltage, 0.0F, DAC_REFERENCE_VOLTAGE);
  return static_cast<uint16_t>(
      (boundedVoltage / DAC_REFERENCE_VOLTAGE) * static_cast<float>(DAC_MAX) + 0.5F);
}

void applyVoltage(const float targetVoltage) {
  currentDacValue = voltageToDacValue(targetVoltage);
  dac.setVoltage(currentDacValue, false);  // Do not wear the MCP4725 EEPROM.
}

void stopControllerOutput() {
  currentManualPressure = 0;
  applyVoltage(0.0F);
}

void applySeverity(const uint8_t leftSeverity, const uint8_t rightSeverity) {
  currentLeftSeverity = leftSeverity;
  currentRightSeverity = rightSeverity;
  currentAppliedSeverity = max(leftSeverity, rightSeverity);

  const float targetVoltage = severityToVoltage(currentAppliedSeverity);
  applyVoltage(targetVoltage);

  Serial.println();
  Serial.println(F("========== E-BULL AUTOMATIC UPDATE =========="));
  Serial.print(F("Left severity : "));
  Serial.println(currentLeftSeverity);
  Serial.print(F("Right severity: "));
  Serial.println(currentRightSeverity);
  Serial.print(F("Applied max   : "));
  Serial.println(currentAppliedSeverity);
  Serial.print(F("DAC voltage   : "));
  Serial.print(targetVoltage, 3);
  Serial.println(F(" V"));
  Serial.print(F("DAC value     : "));
  Serial.println(currentDacValue);
  Serial.println(F("================================================"));
}

void applyManualPressure(const uint8_t pressure, const uint32_t commandId) {
  currentManualPressure = pressure;
  lastManualCommandId = commandId;
  const float targetVoltage = manualPressureToVoltage(pressure);
  applyVoltage(targetVoltage);

  Serial.println();
  Serial.println(F("========== E-BULL MANUAL UPDATE =========="));
  Serial.print(F("Requested pressure: "));
  Serial.print(currentManualPressure);
  Serial.println('%');
  Serial.print(F("Command id        : "));
  Serial.println(lastManualCommandId);
  Serial.print(F("DAC voltage       : "));
  Serial.print(targetVoltage, 3);
  Serial.println(F(" V"));
  Serial.print(F("DAC value         : "));
  Serial.println(currentDacValue);
  Serial.println(F("============================================="));
}

void switchMode(const OperatingMode requestedMode) {
  if (operatingMode == requestedMode) {
    Serial.print(F("E-Bull mode confirmed as "));
    Serial.print(modeName());
    Serial.println(F("; existing controller state preserved."));
    return;
  }

  // Every transition begins safe. A fresh endpoint request is required to
  // apply an automatic severity or manual pressure afterwards.
  stopControllerOutput();
  currentLeftSeverity = 0;
  currentRightSeverity = 0;
  currentAppliedSeverity = 0;
  // A newly selected mode starts a fresh command sequence. This lets the
  // Android app safely restart its command counter after reconnecting.
  lastManualCommandId = 0;
  operatingMode = requestedMode;

  Serial.print(F("E-Bull mode switched to "));
  Serial.print(modeName());
  Serial.println(F("; controller output set to 0 V."));
}

String controllerStateFields() {
  String response = F("\"mode\":\"");
  response += modeName();
  response += F("\",\"left\":");
  response += currentLeftSeverity;
  response += F(",\"right\":");
  response += currentRightSeverity;
  response += F(",\"appliedMax\":");
  response += currentAppliedSeverity;
  response += F(",\"requestedPressure\":");
  response += currentManualPressure;
  response += F(",\"lastCommandId\":");
  response += lastManualCommandId;
  response += F(",\"pumpState\":\"");
  response += isPumpCommandedOn() ? F("on") : F("off");
  response += F("\",\"stateKnown\":true,\"physicalStateKnown\":false");
  response += F(",\"dacVoltage\":");
  response += String((static_cast<float>(currentDacValue) / DAC_MAX) * DAC_REFERENCE_VOLTAGE, 3);
  response += F(",\"dacValue\":");
  response += currentDacValue;
  return response;
}

String statusResponse() {
  String response = F("{\"ok\":true,\"success\":true,\"device\":\"E-Bull\",");
  response += controllerStateFields();
  response += F(",\"message\":\"Pump state is the commanded controller output; no physical pressure or flow feedback sensor is installed.\"}");
  return response;
}

String modeResponse() {
  String response = F("{\"ok\":true,\"success\":true,");
  response += controllerStateFields();
  response += F(",\"message\":\"Mode confirmed. Current controller state is reported.\"}");
  return response;
}

String severityResponse(const bool changed) {
  String response = F("{\"ok\":true,\"success\":true,\"received\":{\"left\":");
  response += currentLeftSeverity;
  response += F(",\"right\":");
  response += currentRightSeverity;
  response += F("},");
  response += controllerStateFields();
  response += F(",\"changed\":");
  response += changed ? F("true") : F("false");
  response += '}';
  return response;
}

String pumpResponse(const uint32_t commandId) {
  String response = F("{\"ok\":true,\"success\":true,");
  response += controllerStateFields();
  response += F(",\"commandId\":");
  response += commandId;
  response += F(",\"message\":\"Manual controller level accepted; physical pressure is not sensor-verified.\"}");
  return response;
}

void sendJson(const int statusCode, const String &body) {
  server.sendHeader(F("Cache-Control"), F("no-store"));
  server.send(statusCode, F("application/json"), body);
}

void sendError(const int statusCode, const __FlashStringHelper *message) {
  String response = F("{\"ok\":false,\"success\":false,\"mode\":\"");
  response += modeName();
  response += F("\",\"error\":\"");
  response += message;
  response += F("\"}");
  sendJson(statusCode, response);
}

void handleRoot() {
  String response = F("{\"name\":\"E-Bull\",\"endpoints\":[\"/status\",\"/mode\",\"/severity\",\"/pump\"],");
  response += F("\"automaticRequest\":\"GET /severity?left=0-4&right=0-4\",");
  response += F("\"manualRequest\":\"GET /pump?pressure=0-100&commandId=<positive integer>\"}");
  sendJson(200, response);
}

void handleStatus() {
  sendJson(200, statusResponse());
}

void handleMode() {
  if (!server.hasArg("value")) {
    sendError(400, F("Mode value is required."));
    return;
  }

  const String requestedValue = server.arg("value");
  if (requestedValue == F("automatic")) {
    switchMode(OperatingMode::AUTOMATIC);
  } else if (requestedValue == F("manual")) {
    switchMode(OperatingMode::MANUAL);
  } else {
    sendError(400, F("Mode must be automatic or manual."));
    return;
  }
  sendJson(200, modeResponse());
}

void handleSeverity() {
  if (operatingMode != OperatingMode::AUTOMATIC) {
    sendError(409, F("Severity commands require automatic mode."));
    return;
  }
  if (!server.hasArg("left") || !server.hasArg("right")) {
    sendError(400, F("Both left and right severity values are required."));
    return;
  }

  uint8_t leftSeverity = 0;
  uint8_t rightSeverity = 0;
  if (!parseSeverityLevel(server.arg("left"), leftSeverity)
      || !parseSeverityLevel(server.arg("right"), rightSeverity)) {
    sendError(400, F("left and right must be whole levels from 0 to 4."));
    return;
  }

  const bool changed = leftSeverity != currentLeftSeverity
      || rightSeverity != currentRightSeverity;
  if (changed) applySeverity(leftSeverity, rightSeverity);
  sendJson(200, severityResponse(changed));
}

void handlePump() {
  if (operatingMode != OperatingMode::MANUAL) {
    sendError(409, F("Pump commands require manual mode."));
    return;
  }
  if (!server.hasArg("pressure")) {
    sendError(400, F("Pressure is required."));
    return;
  }

  uint8_t requestedPressure = 0;
  if (!parsePumpPressure(server.arg("pressure"), requestedPressure)) {
    sendError(400, F("pressure must be a whole multiple of 5 from 0 to 100."));
    return;
  }

  uint32_t commandId = lastManualCommandId + 1UL;
  if (server.hasArg("commandId")) {
    if (!parseUnsignedLong(server.arg("commandId"), commandId) || commandId == 0) {
      sendError(400, F("commandId must be a positive whole number."));
      return;
    }
    if (commandId <= lastManualCommandId) {
      sendError(409, F("Stale pump command rejected."));
      return;
    }
  }

  applyManualPressure(requestedPressure, commandId);
  sendJson(200, pumpResponse(commandId));
}

void handleNotFound() {
  sendError(404, F("Endpoint not found."));
}

void setup() {
  Serial.begin(115200);
  delay(200);

  // NodeMCU: D2 = GPIO4 (SDA), D1 = GPIO5 (SCL).
  Wire.begin(D2, D1);
  if (!dac.begin(MCP4725_ADDRESS)) {
    Serial.println(F("ERROR: MCP4725 was not found at 0x60."));
    while (true) delay(1000);
  }

  stopControllerOutput();

  WiFi.persistent(false);
  WiFi.mode(WIFI_AP);
  if (!WiFi.softAPConfig(ACCESS_POINT_IP, ACCESS_POINT_GATEWAY, ACCESS_POINT_SUBNET)) {
    Serial.println(F("WARNING: Could not set the E-Bull access point IP configuration."));
  }
  if (!WiFi.softAP(WIFI_SSID, WIFI_PASSWORD)) {
    Serial.println(F("ERROR: Could not start E-Bull Wi-Fi access point."));
    while (true) delay(1000);
  }

  server.on("/", HTTP_GET, handleRoot);
  server.on("/status", HTTP_GET, handleStatus);
  server.on("/mode", HTTP_GET, handleMode);
  server.on("/severity", HTTP_GET, handleSeverity);
  server.on("/pump", HTTP_GET, handlePump);
  server.onNotFound(handleNotFound);
  server.begin();

  Serial.println();
  Serial.println(F("E-Bull controller ready."));
  Serial.print(F("SSID: "));
  Serial.println(WIFI_SSID);
  Serial.print(F("IP: "));
  Serial.println(WiFi.softAPIP());
  Serial.println(F("Automatic: GET /mode?value=automatic then /severity?left=<0-4>&right=<0-4>"));
  Serial.println(F("Manual: GET /mode?value=manual then /pump?pressure=<0-100>&commandId=<id>"));
}

void loop() {
  server.handleClient();
}

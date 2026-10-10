#include <Wire.h>
#include <Adafruit_MCP4725.h>
#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>

// -----------------------------------------------------------------------------
// E-Bull NodeMCU firmware
//
// Android protocol (GET):
//   http://192.168.4.1/severity?left=<0-4>&right=<0-4>
//
// The phone sends both values on every request. The NodeMCU owns the safety
// decision of selecting the higher value before controlling the MCP4725.
// -----------------------------------------------------------------------------

// MCP4725 ---------------------------------------------------------------------
constexpr uint8_t MCP4725_ADDRESS = 0x60;
constexpr uint16_t DAC_MAX = 4095;
constexpr float DAC_REFERENCE_VOLTAGE = 5.0F;

// ESP8266 access point ---------------------------------------------------------
constexpr char WIFI_SSID[] = "E-Bull-Control";
constexpr char WIFI_PASSWORD[] = "12345678";
const IPAddress ACCESS_POINT_IP(192, 168, 4, 1);
const IPAddress ACCESS_POINT_GATEWAY(192, 168, 4, 1);
const IPAddress ACCESS_POINT_SUBNET(255, 255, 255, 0);

Adafruit_MCP4725 dac;
ESP8266WebServer server(80);

uint8_t currentLeftSeverity = 0;
uint8_t currentRightSeverity = 0;
uint8_t currentAppliedSeverity = 0;
uint16_t currentDacValue = 0;

// A String::toInt() call treats invalid text as zero, which could silently
// lower spraying. Check every character before converting the protocol value.
bool parseSeverityLevel(const String &value, uint8_t &severityLevel) {
  if (value.length() != 1) {
    return false;
  }

  for (uint16_t index = 0; index < value.length(); ++index) {
    if (!isDigit(value.charAt(index))) {
      return false;
    }
  }

  const long parsedValue = value.toInt();
  if (parsedValue < 0 || parsedValue > 4) {
    return false;
  }

  severityLevel = static_cast<uint8_t>(parsedValue);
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

uint16_t voltageToDacValue(const float voltage) {
  const float boundedVoltage = constrain(voltage, 0.0F, DAC_REFERENCE_VOLTAGE);
  return static_cast<uint16_t>(
      (boundedVoltage / DAC_REFERENCE_VOLTAGE) * static_cast<float>(DAC_MAX) + 0.5F);
}

void applySeverity(const uint8_t leftSeverity, const uint8_t rightSeverity) {
  currentLeftSeverity = leftSeverity;
  currentRightSeverity = rightSeverity;
  currentAppliedSeverity = max(leftSeverity, rightSeverity);

  const float targetVoltage = severityToVoltage(currentAppliedSeverity);
  currentDacValue = voltageToDacValue(targetVoltage);
  dac.setVoltage(currentDacValue, false);  // Do not wear the MCP4725 EEPROM.

  Serial.println();
  Serial.println(F("========== E-BULL UPDATE =========="));
  Serial.print(F("Left severity : "));
  Serial.print(currentLeftSeverity);
  Serial.println();
  Serial.print(F("Right severity: "));
  Serial.print(currentRightSeverity);
  Serial.println();
  Serial.print(F("Applied max   : "));
  Serial.print(currentAppliedSeverity);
  Serial.println();
  Serial.print(F("DAC voltage   : "));
  Serial.print(targetVoltage, 3);
  Serial.println(F(" V"));
  Serial.print(F("DAC value     : "));
  Serial.println(currentDacValue);
  Serial.println(F("===================================="));
}

String severityResponse(const bool changed) {
  const float targetVoltage = severityToVoltage(currentAppliedSeverity);
  String response = F("{\"ok\":true,\"received\":{\"left\":");
  response += currentLeftSeverity;
  response += F(",\"right\":");
  response += currentRightSeverity;
  response += F("},\"applied\":{\"max\":");
  response += currentAppliedSeverity;
  response += F(",\"voltage\":");
  response += String(targetVoltage, 3);
  response += F(",\"dac\":");
  response += currentDacValue;
  response += F("},\"changed\":");
  response += changed ? F("true") : F("false");
  response += '}';
  return response;
}

void sendJson(const int statusCode, const String &body) {
  server.sendHeader(F("Cache-Control"), F("no-store"));
  server.send(statusCode, F("application/json"), body);
}

void handleRoot() {
  String response = F("{\"name\":\"E-Bull\",\"endpoint\":\"/severity\",");
  response += F("\"request\":\"GET /severity?left=0-4&right=0-4\",");
  response += F("\"message\":\"The NodeMCU applies the larger side severity.\"}");
  sendJson(200, response);
}

void handleStatus() {
  String response = F("{\"ok\":true,\"device\":\"E-Bull\",\"left\":");
  response += currentLeftSeverity;
  response += F(",\"right\":");
  response += currentRightSeverity;
  response += F(",\"appliedMax\":");
  response += currentAppliedSeverity;
  response += '}';
  sendJson(200, response);
}

void handleSeverity() {
  if (!server.hasArg("left") || !server.hasArg("right")) {
    sendJson(400, F("{\"ok\":false,\"error\":\"Both left and right severity values are required.\"}"));
    return;
  }

  uint8_t leftSeverity = 0;
  uint8_t rightSeverity = 0;
  if (!parseSeverityLevel(server.arg("left"), leftSeverity)
      || !parseSeverityLevel(server.arg("right"), rightSeverity)) {
    sendJson(400, F("{\"ok\":false,\"error\":\"left and right must be whole levels from 0 to 4.\"}"));
    return;
  }

  const bool changed = leftSeverity != currentLeftSeverity
      || rightSeverity != currentRightSeverity;

  if (changed) {
    applySeverity(leftSeverity, rightSeverity);
  }

  // `ok: true` is the positive acknowledgement that the Android app requires
  // before showing its green Connected state.
  sendJson(200, severityResponse(changed));
}

void handleNotFound() {
  sendJson(404, F("{\"ok\":false,\"error\":\"Endpoint not found.\"}"));
}

void setup() {
  Serial.begin(115200);
  delay(200);

  // NodeMCU: D2 = GPIO4 (SDA), D1 = GPIO5 (SCL).
  Wire.begin(D2, D1);
  if (!dac.begin(MCP4725_ADDRESS)) {
    Serial.println(F("ERROR: MCP4725 was not found at 0x60."));
    while (true) {
      delay(1000);
    }
  }

  applySeverity(0, 0);

  WiFi.persistent(false);
  WiFi.mode(WIFI_AP);
  if (!WiFi.softAPConfig(ACCESS_POINT_IP, ACCESS_POINT_GATEWAY, ACCESS_POINT_SUBNET)) {
    Serial.println(F("WARNING: Could not set the E-Bull access point IP configuration."));
  }
  if (!WiFi.softAP(WIFI_SSID, WIFI_PASSWORD)) {
    Serial.println(F("ERROR: Could not start E-Bull Wi-Fi access point."));
    while (true) {
      delay(1000);
    }
  }

  server.on("/", HTTP_GET, handleRoot);
  server.on("/status", HTTP_GET, handleStatus);
  server.on("/severity", HTTP_GET, handleSeverity);
  server.onNotFound(handleNotFound);
  server.begin();

  Serial.println();
  Serial.println(F("E-Bull controller ready."));
  Serial.print(F("SSID: "));
  Serial.println(WIFI_SSID);
  Serial.print(F("IP: "));
  Serial.println(WiFi.softAPIP());
  Serial.println(F("Request: GET /severity?left=<0-4>&right=<0-4>"));
}

void loop() {
  server.handleClient();
}

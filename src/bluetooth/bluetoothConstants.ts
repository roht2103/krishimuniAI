/**
 * BLE protocol configuration for the Krishigati E-Bull.
 *
 * The ESP32 firmware must provide the real UUIDs before service validation or
 * the future dosage/heartbeat protocol is enabled. Empty values are deliberate
 * placeholders; no random UUIDs are used here.
 */
export const E_BULL_NAME_PREFIX = 'E-Bull';

export const E_BULL_SERVICE_UUID =
  '12345678-1234-1234-1234-123456789abc';

export const E_BULL_DOSAGE_CHARACTERISTIC_UUID =
  '12345678-1234-1234-1234-123456789abd';
// Kept for a future protocol that uses one characteristic per nozzle.
export const LEFT_DOSAGE_CHARACTERISTIC_UUID = '';
export const RIGHT_DOSAGE_CHARACTERISTIC_UUID = '';
export const E_BULL_HEARTBEAT_CHARACTERISTIC_UUID = '';

export const BLE_SCAN_DURATION_MS = 10_000;
export const BLE_CONNECTION_TIMEOUT_MS = 10_000;
export const BLE_RECONNECT_ATTEMPTS = 3;
export const BLE_RECONNECT_DELAY_MS = 5_000;
export const BLE_SEVERITY_UPDATE_INTERVAL_MS = 250;

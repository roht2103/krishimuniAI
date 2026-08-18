/**
 * BLE protocol configuration for the Krishigati E-Bull.
 *
 * The ESP32 firmware must provide the real UUIDs before service validation or
 * the future dosage/heartbeat protocol is enabled. Empty values are deliberate
 * placeholders; no random UUIDs are used here.
 */
export const E_BULL_NAME_PREFIX = 'E-Bull';

export const E_BULL_SERVICE_UUID = '';
export const LEFT_DOSAGE_CHARACTERISTIC_UUID = '';
export const RIGHT_DOSAGE_CHARACTERISTIC_UUID = '';
export const E_BULL_HEARTBEAT_CHARACTERISTIC_UUID = '';

export const BLE_SCAN_DURATION_MS = 10_000;
export const BLE_CONNECTION_TIMEOUT_MS = 10_000;
export const BLE_RECONNECT_ATTEMPTS = 3;
export const BLE_RECONNECT_DELAY_MS = 5_000;


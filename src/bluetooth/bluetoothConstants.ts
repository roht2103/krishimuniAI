import type { SeverityLevel } from '../utils/severityEstimation';
import type { SprayDosagePct, SprayLevel } from './bluetoothTypes';

/**
 * BLE protocol configuration for the Krishigati E-Bull.
 *
 * The ESP32 firmware must provide the real UUIDs before service validation or
 * the spray-level/heartbeat protocol is enabled. Empty values are deliberate
 * placeholders; no random UUIDs are used here.
 */
export const E_BULL_NAME_PREFIX = 'E-Bull';

export const E_BULL_SERVICE_UUID =
  '12345678-1234-1234-1234-123456789abc';

/** Receives UTF-8 JSON such as {"l":4,"r":2}; l/r are SprayLevel values. */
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
export const BLE_SPRAY_UPDATE_INTERVAL_MS = 250;

/** Fixed spray levels. These numeric values are the BLE protocol values. */
export const SPRAY_LEVELS = {
  NONE: 0,
  HEALTHY: 1,
  MILD: 2,
  MODERATE: 3,
  SEVERE: 4,
} as const satisfies Record<string, SprayLevel>;

/** Reference dosage for each discrete level; the Pi/ESP32 can convert level to PWM. */
export const SPRAY_DOSAGE_BY_LEVEL: Record<SprayLevel, SprayDosagePct> = {
  0: 0,
  1: 20,
  2: 40,
  3: 70,
  4: 100,
};

export const severityToSprayLevel = (
  severity: SeverityLevel,
  hasDetection: boolean,
): SprayLevel => {
  if (!hasDetection) return SPRAY_LEVELS.NONE;
  switch (severity) {
    case 'Healthy': return SPRAY_LEVELS.HEALTHY;
    case 'Mild': return SPRAY_LEVELS.MILD;
    case 'Moderate': return SPRAY_LEVELS.MODERATE;
    case 'Severe': return SPRAY_LEVELS.SEVERE;
    default: return SPRAY_LEVELS.NONE;
  }
};

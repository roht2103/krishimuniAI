/**
 * The E-Bull hotspot protocol lives here so it can be changed without
 * touching the UI, Wi-Fi bridge, or severity calculation code.
 */
export const NODE_MCU_CONFIG = {
  deviceName: 'E-Bull',
  ssid: 'E-Bull-Control',
  password: '12345678',
  host: '192.168.4.1',
  port: 80,
  severityEndpoint: '/severity',
  statusEndpoint: '/status',
  modeEndpoint: '/mode',
  pumpEndpoint: '/pump',
  connectTimeoutMs: 5_000,
  readTimeoutMs: 5_000,
  updateDebounceMs: 350,
  maxRetryAttempts: 3,
  retryBaseDelayMs: 1_000,
} as const;

export type SeverityPair = Readonly<{
  left: number;
  right: number;
}>;

export type EBullOperatingMode = 'automatic' | 'manual';
export type PumpControlSource = 'potentiometer' | 'app';
export type EBullModeRequest = EBullOperatingMode | PumpControlSource;

export const isValidPumpPressure = (pressure: number): boolean =>
  Number.isInteger(pressure)
  && pressure >= 0
  && pressure <= 100
  && pressure % 5 === 0;

/** Converts a slider position to the only pressure values the firmware accepts. */
export const normalizePumpPressure = (percentage: number): number => {
  const finitePercentage = Number.isFinite(percentage) ? percentage : 0;
  return Math.max(0, Math.min(100, Math.round(finitePercentage / 5) * 5));
};

export const isValidSeverityPair = (pair: SeverityPair): boolean =>
  Number.isInteger(pair.left)
  && Number.isInteger(pair.right)
  && pair.left >= 0
  && pair.left <= 4
  && pair.right >= 0
  && pair.right <= 4;

/**
 * E-Bull uses five discrete actuator levels. Detection still calculates its
 * original 0-100 dosage percentage; this is the protocol-only conversion.
 */
export const severityPercentToLevel = (percentage: number): number => {
  const safePercentage = Math.max(0, Math.min(100, Math.round(percentage)));
  return safePercentage === 0 ? 0 : Math.ceil(safePercentage / 25);
};

export const severityPairKey = ({ left, right }: SeverityPair): string => `${left}:${right}`;

export const buildSeverityUrl = ({ left, right }: SeverityPair): string => {
  if (!isValidSeverityPair({ left, right })) {
    throw new Error('Severity values must be whole levels between 0 and 4.');
  }

  const baseUrl = `http://${NODE_MCU_CONFIG.host}:${NODE_MCU_CONFIG.port}${NODE_MCU_CONFIG.severityEndpoint}`;
  return `${baseUrl}?left=${encodeURIComponent(String(left))}&right=${encodeURIComponent(String(right))}`;
};

const buildNodeMcuUrl = (endpoint: string): string =>
  `http://${NODE_MCU_CONFIG.host}:${NODE_MCU_CONFIG.port}${endpoint}`;

export const buildStatusUrl = (): string => buildNodeMcuUrl(NODE_MCU_CONFIG.statusEndpoint);

export const buildModeUrl = (mode: EBullModeRequest): string =>
  `${buildNodeMcuUrl(NODE_MCU_CONFIG.modeEndpoint)}?value=${encodeURIComponent(mode)}`;

export const buildPumpUrl = (pressure: number, commandId: number): string => {
  if (!isValidPumpPressure(pressure)) {
    throw new Error('Pump pressure must be a whole multiple of 5 between 0 and 100.');
  }
  if (!Number.isSafeInteger(commandId) || commandId <= 0) {
    throw new Error('Pump command id must be a positive whole number.');
  }

  return `${buildNodeMcuUrl(NODE_MCU_CONFIG.pumpEndpoint)}?pressure=${pressure}&commandId=${commandId}`;
};

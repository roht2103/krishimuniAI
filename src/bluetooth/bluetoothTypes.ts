export type BluetoothConnectionStatus = 'CONNECTED' | 'DISCONNECTED' | 'CONNECTING' | 'ERROR';

/** Discrete spray command sent to the Raspberry Pi/ESP32. */
export type SprayLevel = 0 | 1 | 2 | 3 | 4;

export type SprayDosagePct = 0 | 20 | 40 | 70 | 100;

export interface SprayLevelPayload {
  l: SprayLevel;
  r: SprayLevel;
}

export interface DiscoveredEbullDevice {
  id: string;
  name: string;
}

export interface BluetoothSnapshot {
  status: BluetoothConnectionStatus;
  isScanning: boolean;
  bluetoothState: string;
  connectedDeviceId: string | null;
  connectedDeviceName: string | null;
  discoveredDevices: DiscoveredEbullDevice[];
  errorMessage: string | null;
  connectionMessage: string | null;
  serviceVerified: boolean;
}

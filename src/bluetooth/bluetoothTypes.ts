export type BluetoothConnectionStatus = 'CONNECTED' | 'DISCONNECTED' | 'CONNECTING' | 'ERROR';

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


import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

export type NativeHotspotState =
  | 'hotspotAvailable'
  | 'connectionFailed'
  | 'connectionLost';

export interface NativeHotspotEvent {
  state: NativeHotspotState;
  code?: string;
}

export interface NativeSeverityResponse {
  statusCode: number;
  body: string;
}

export interface NodeMcuWifiBridge {
  isWifiEnabled(): Promise<boolean>;
  connect(ssid: string, password: string): Promise<void>;
  disconnect(): Promise<void>;
  sendSeverity(
    url: string,
    connectTimeoutMs: number,
    readTimeoutMs: number,
  ): Promise<NativeSeverityResponse>;
  addStateListener(listener: (event: NativeHotspotEvent) => void): () => void;
}

interface NativeNodeMcuWifiModule {
  isWifiEnabled(): Promise<boolean>;
  connect(ssid: string, password: string): Promise<void>;
  disconnect(): Promise<void>;
  sendSeverity(
    url: string,
    connectTimeoutMs: number,
    readTimeoutMs: number,
  ): Promise<NativeSeverityResponse>;
}

const EVENT_NAME = 'NodeMcuWifiState';

const unsupported = (): never => {
  throw new Error('E-Bull Wi-Fi connection is available on Android phones only.');
};

/** Keeps local-only HTTP traffic on the Android Network selected for E-Bull. */
export const createNodeMcuWifiBridge = (): NodeMcuWifiBridge => {
  const module = NativeModules.NodeMcuWifi as NativeNodeMcuWifiModule | undefined;

  if (Platform.OS !== 'android' || module == null) {
    return {
      isWifiEnabled: async () => unsupported(),
      connect: async () => unsupported(),
      disconnect: async () => undefined,
      sendSeverity: async () => unsupported(),
      addStateListener: () => () => undefined,
    };
  }

  return {
    isWifiEnabled: () => module.isWifiEnabled(),
    connect: (ssid, password) => module.connect(ssid, password),
    disconnect: () => module.disconnect(),
    sendSeverity: (url, connectTimeoutMs, readTimeoutMs) =>
      module.sendSeverity(url, connectTimeoutMs, readTimeoutMs),
    addStateListener: listener => {
      const subscription = DeviceEventEmitter.addListener(EVENT_NAME, listener);
      return () => subscription.remove();
    },
  };
};

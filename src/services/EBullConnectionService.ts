import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { buildStatusUrl, NODE_MCU_CONFIG } from '../config/nodeMcuConfig';
import {
  createNodeMcuWifiBridge,
  NativeHotspotEvent,
  NativeSeverityResponse,
  NodeMcuWifiBridge,
} from './NodeMcuWifiBridge';

export type EBullConnectionPhase =
  | 'disconnected'
  | 'wifiDisabled'
  | 'permissionDenied'
  | 'manualConnection'
  | 'waitingForConfirmation'
  | 'verifying'
  | 'connected'
  | 'serverUnreachable'
  | 'connectionLost'
  | 'reconnecting'
  | 'failed';

export interface EBullConnectionState {
  phase: EBullConnectionPhase;
  verifiedAt?: number;
}

type StateListener = (state: EBullConnectionState) => void;
type PermissionRequester = () => Promise<boolean>;
type OpenWifiSettings = () => Promise<void>;

const initialState: EBullConnectionState = { phase: 'disconnected' };

const requestNearbyWifiPermission: PermissionRequester = async () => {
  if (Platform.OS !== 'android') return false;

  const permission = Number(Platform.Version) >= 33
    ? PermissionsAndroid.PERMISSIONS.NEARBY_WIFI_DEVICES
    : PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  const result = await PermissionsAndroid.request(permission, {
    title: 'Allow E-Bull Wi-Fi connection',
    message: 'E-Bull needs permission to connect to the machine Wi-Fi network.',
    buttonPositive: 'Allow',
    buttonNegative: 'Not now',
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
};

const openWifiSettings: OpenWifiSettings = async () => {
  if (Platform.OS === 'android') await Linking.sendIntent('android.settings.WIFI_SETTINGS');
};

export const isVerifiedEBullStatus = ({ statusCode, body }: NativeSeverityResponse): boolean => {
  if (statusCode < 200 || statusCode >= 300) return false;
  try {
    const status = JSON.parse(body) as { ok?: unknown; device?: unknown };
    return status.ok === true && status.device === NODE_MCU_CONFIG.deviceName;
  } catch {
    return false;
  }
};

const errorCode = (error: unknown): string | undefined =>
  typeof error === 'object' && error != null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : undefined;

/**
 * The single owner of Android's selected E-Bull local Wi-Fi Network. A server
 * status response—not merely a Wi-Fi icon—establishes a verified connection.
 */
export class EBullConnectionService {
  private readonly listeners = new Set<StateListener>();
  private readonly removeNativeListener: () => void;
  private state: EBullConnectionState = initialState;
  private active = false;
  private verifying = false;
  private retryAttempts = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly wifiBridge: NodeMcuWifiBridge = createNodeMcuWifiBridge(),
    private readonly permissionRequester: PermissionRequester = requestNearbyWifiPermission,
    private readonly wifiSettingsOpener: OpenWifiSettings = openWifiSettings,
  ) {
    this.removeNativeListener = wifiBridge.addStateListener(this.onNativeState);
  }

  getState = (): EBullConnectionState => this.state;

  subscribe = (listener: StateListener): (() => void) => {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  };

  connect = async (): Promise<void> => {
    if (this.active && this.state.phase === 'connected') return;

    this.clearRetry();
    this.retryAttempts = 0;

    let wifiEnabled: boolean;
    try {
      wifiEnabled = await this.wifiBridge.isWifiEnabled();
    } catch (error) {
      console.warn('Could not check whether Wi-Fi is enabled.', error);
      this.setState({ phase: 'failed' });
      return;
    }

    if (!wifiEnabled) {
      this.setState({ phase: 'wifiDisabled' });
      await this.wifiSettingsOpener().catch(error => console.warn('Could not open Wi-Fi settings.', error));
      return;
    }

    try {
      const granted = await this.permissionRequester();
      if (!granted) {
        this.setState({ phase: 'permissionDenied' });
        return;
      }

      this.active = true;
      this.setState({ phase: 'waitingForConfirmation' });
      await this.wifiBridge.connect(NODE_MCU_CONFIG.ssid, NODE_MCU_CONFIG.password);
    } catch (error) {
      this.active = false;
      if (errorCode(error) === 'MANUAL_CONNECTION_REQUIRED') {
        this.setState({ phase: 'manualConnection' });
        await this.wifiSettingsOpener().catch(settingsError =>
          console.warn('Could not open Wi-Fi settings.', settingsError),
        );
      } else {
        console.warn('Could not start E-Bull hotspot connection.', error);
        this.setState({ phase: 'failed' });
      }
    }
  };

  disconnect = async (): Promise<void> => {
    this.active = false;
    this.verifying = false;
    this.retryAttempts = 0;
    this.clearRetry();
    try {
      await this.wifiBridge.disconnect();
    } catch (error) {
      console.warn('Could not release E-Bull Wi-Fi connection.', error);
    }
    this.setState({ phase: 'disconnected' });
  };

  /** Sends HTTP only through the verified local E-Bull Network. */
  sendRequest = async (url: string): Promise<NativeSeverityResponse> => {
    if (this.state.phase !== 'connected') {
      throw new Error('E-Bull is not connected and verified.');
    }
    try {
      return await this.wifiBridge.sendSeverity(
        url,
        NODE_MCU_CONFIG.connectTimeoutMs,
        NODE_MCU_CONFIG.readTimeoutMs,
      );
    } catch (error) {
      // Manual commands are intentionally never retried. A later request must
      // be explicitly initiated by the farmer after a fresh verification.
      this.setState({ phase: 'serverUnreachable' });
      throw error;
    }
  };

  dispose = (): void => {
    this.removeNativeListener();
    this.disconnect();
  };

  private onNativeState = (event: NativeHotspotEvent): void => {
    if (!this.active) return;

    switch (event.state) {
      case 'hotspotAvailable':
        this.verifyServer();
        break;
      case 'connectionLost':
        this.verifying = false;
        this.scheduleReconnect();
        break;
      case 'connectionFailed':
        this.active = false;
        this.setState({ phase: 'failed' });
        break;
    }
  };

  private verifyServer = async (): Promise<void> => {
    if (!this.active || this.verifying) return;

    this.verifying = true;
    this.setState({ phase: 'verifying' });
    try {
      const response = await this.wifiBridge.sendSeverity(
        buildStatusUrl(),
        NODE_MCU_CONFIG.connectTimeoutMs,
        NODE_MCU_CONFIG.readTimeoutMs,
      );
      if (!isVerifiedEBullStatus(response)) throw new Error('Invalid E-Bull status response.');

      this.retryAttempts = 0;
      this.setState({ phase: 'connected', verifiedAt: Date.now() });
    } catch (error) {
      console.warn('Could not verify the E-Bull HTTP server.', error);
      this.setState({ phase: 'serverUnreachable' });
    } finally {
      this.verifying = false;
    }
  };

  private scheduleReconnect(): void {
    if (!this.active) return;
    if (this.retryAttempts >= NODE_MCU_CONFIG.maxRetryAttempts) {
      this.active = false;
      this.setState({ phase: 'connectionLost' });
      return;
    }

    this.retryAttempts += 1;
    this.setState({ phase: 'reconnecting' });
    const delay = NODE_MCU_CONFIG.retryBaseDelayMs * 2 ** (this.retryAttempts - 1);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      if (!this.active) return;
      this.wifiBridge.connect(NODE_MCU_CONFIG.ssid, NODE_MCU_CONFIG.password)
        .catch(error => {
          console.warn('E-Bull reconnect request failed.', error);
          this.scheduleReconnect();
        });
    }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer != null) clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  private setState(state: EBullConnectionState): void {
    this.state = state;
    this.listeners.forEach(listener => listener(state));
  }
}

let sharedConnectionService: EBullConnectionService | undefined;

export const getEBullConnectionService = (): EBullConnectionService =>
  (sharedConnectionService ??= new EBullConnectionService());

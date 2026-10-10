import { Linking, PermissionsAndroid, Platform } from 'react-native';
import {
  buildSeverityUrl,
  isValidSeverityPair,
  NODE_MCU_CONFIG,
  SeverityPair,
  severityPairKey,
} from '../config/nodeMcuConfig';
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

export interface SeverityTransferState {
  phase: EBullConnectionPhase;
  lastUpdatedAt?: number;
  lastSent?: SeverityPair;
  updatePending?: boolean;
}

type StateListener = (state: SeverityTransferState) => void;
type PermissionRequester = () => Promise<boolean>;
type OpenWifiSettings = () => Promise<void>;

const initialState: SeverityTransferState = { phase: 'disconnected' };

const requestNearbyWifiPermission: PermissionRequester = async () => {
  if (Platform.OS !== 'android') return false;

  const apiLevel = Number(Platform.Version);
  const permission = apiLevel >= 33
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
  if (Platform.OS === 'android') {
    await Linking.sendIntent('android.settings.WIFI_SETTINGS');
  }
};

export const isAcknowledgedResponse = ({ statusCode, body }: NativeSeverityResponse): boolean => {
  if (statusCode < 200 || statusCode >= 300) return false;

  const content = body.trim();
  if (content.length === 0) return true;

  try {
    const parsed = JSON.parse(content) as { success?: unknown; ok?: unknown; status?: unknown };
    if (parsed.success === false || parsed.ok === false) return false;
    if (typeof parsed.status === 'string' && /fail|error/i.test(parsed.status)) return false;
    return true;
  } catch {
    return !/\b(fail(?:ed)?|error|invalid)\b/i.test(content);
  }
};

const errorCode = (error: unknown): string | undefined =>
  typeof error === 'object' && error != null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : undefined;

/**
 * Serializes requests, debounces changing detector values, and only considers
 * E-Bull connected after its HTTP server accepts a severity pair.
 */
export class SeverityTransferService {
  private readonly listeners = new Set<StateListener>();
  private readonly removeNativeListener: () => void;
  private state: SeverityTransferState = initialState;
  private latestSeverity: SeverityPair = { left: 0, right: 0 };
  private lastSentKey?: string;
  private active = false;
  private sending = false;
  /** Invalidates an HTTP result after a disconnect or network replacement. */
  private connectionVersion = 0;
  private retryAttempts = 0;
  private updateTimer?: ReturnType<typeof setTimeout>;
  private retryTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly wifiBridge: NodeMcuWifiBridge = createNodeMcuWifiBridge(),
    private readonly permissionRequester: PermissionRequester = requestNearbyWifiPermission,
    private readonly wifiSettingsOpener: OpenWifiSettings = openWifiSettings,
  ) {
    this.removeNativeListener = wifiBridge.addStateListener(this.onNativeState);
  }

  getState = (): SeverityTransferState => this.state;

  subscribe = (listener: StateListener): (() => void) => {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  };

  setSeverity = (pair: SeverityPair): void => {
    if (!isValidSeverityPair(pair)) {
      console.warn('Ignoring invalid E-Bull severity pair.', pair);
      return;
    }

    this.latestSeverity = { ...pair };
    if (this.active && this.state.phase === 'connected' && severityPairKey(pair) !== this.lastSentKey) {
      this.setState({ ...this.state, updatePending: true });
      this.scheduleUpdate(NODE_MCU_CONFIG.updateDebounceMs);
    }
  };

  connect = async (): Promise<void> => {
    this.clearScheduledWork();
    this.retryAttempts = 0;
    this.connectionVersion += 1;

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
      await this.wifiSettingsOpener().catch(error =>
        console.warn('Could not open Wi-Fi settings.', error),
      );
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
      const code = errorCode(error);
      console.warn('Could not start E-Bull hotspot connection.', error);
      if (code === 'MANUAL_CONNECTION_REQUIRED') {
        this.setState({ phase: 'manualConnection' });
        await this.wifiSettingsOpener().catch(settingsError =>
          console.warn('Could not open Wi-Fi settings.', settingsError),
        );
      } else {
        this.setState({ phase: 'failed' });
      }
    }
  };

  disconnect = async (): Promise<void> => {
    this.active = false;
    this.sending = false;
    this.connectionVersion += 1;
    this.retryAttempts = 0;
    this.clearScheduledWork();
    this.lastSentKey = undefined;

    try {
      await this.wifiBridge.disconnect();
    } catch (error) {
      console.warn('Could not release E-Bull Wi-Fi connection.', error);
    }
    this.setState({ phase: 'disconnected' });
  };

  dispose = (): void => {
    this.removeNativeListener();
    this.disconnect();
  };

  private onNativeState = (event: NativeHotspotEvent): void => {
    if (!this.active) return;

    switch (event.state) {
      case 'hotspotAvailable':
        this.connectionVersion += 1;
        this.retryAttempts = 0;
        this.setState({ phase: 'verifying' });
        this.scheduleUpdate(0, true);
        break;
      case 'connectionLost':
        this.connectionVersion += 1;
        this.sending = false;
        this.scheduleReconnect();
        break;
      case 'connectionFailed':
        this.connectionVersion += 1;
        this.active = false;
        this.clearScheduledWork();
        this.setState({ phase: 'failed' });
        break;
    }
  };

  private scheduleUpdate(delay: number, force = false): void {
    if (!this.active || this.sending) return;
    if (!force && severityPairKey(this.latestSeverity) === this.lastSentKey) return;

    if (this.updateTimer != null) clearTimeout(this.updateTimer);
    this.updateTimer = setTimeout(() => {
      this.updateTimer = undefined;
      this.sendLatest();
    }, delay);
  }

  private async sendLatest(): Promise<void> {
    if (!this.active || this.sending) return;

    const pair = { ...this.latestSeverity };
    const pairKey = severityPairKey(pair);
    const requestConnectionVersion = this.connectionVersion;
    if (pairKey === this.lastSentKey && this.state.phase === 'connected') return;

    this.sending = true;
    try {
      const response = await this.wifiBridge.sendSeverity(
        buildSeverityUrl(pair),
        NODE_MCU_CONFIG.connectTimeoutMs,
        NODE_MCU_CONFIG.readTimeoutMs,
      );

      if (!isAcknowledgedResponse(response)) {
        throw new Error('E-Bull did not acknowledge the severity update.');
      }

      // A response received after the selected network changed cannot confirm
      // the current E-Bull connection.
      if (!this.active || requestConnectionVersion !== this.connectionVersion) return;

      this.lastSentKey = pairKey;
      this.retryAttempts = 0;
      this.setState({
        phase: 'connected',
        lastUpdatedAt: Date.now(),
        lastSent: pair,
        updatePending: false,
      });
    } catch (error) {
      if (!this.active || requestConnectionVersion !== this.connectionVersion) return;
      console.warn('E-Bull severity update failed.', error);
      this.handleSendFailure();
    } finally {
      this.sending = false;
      if (this.active && severityPairKey(this.latestSeverity) !== pairKey) {
        this.scheduleUpdate(NODE_MCU_CONFIG.updateDebounceMs);
      }
    }
  }

  private handleSendFailure(): void {
    if (!this.active) return;

    if (this.retryAttempts >= NODE_MCU_CONFIG.maxRetryAttempts) {
      this.setState({ phase: 'serverUnreachable', updatePending: true });
      return;
    }

    this.retryAttempts += 1;
    this.setState({ phase: 'serverUnreachable', updatePending: true });
    const delay = NODE_MCU_CONFIG.retryBaseDelayMs * 2 ** (this.retryAttempts - 1);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      if (!this.active) return;
      this.setState({ phase: 'reconnecting', updatePending: true });
      this.scheduleUpdate(0, true);
    }, delay);
  }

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

  private clearScheduledWork(): void {
    if (this.updateTimer != null) clearTimeout(this.updateTimer);
    if (this.retryTimer != null) clearTimeout(this.retryTimer);
    this.updateTimer = undefined;
    this.retryTimer = undefined;
  }

  private setState(state: SeverityTransferState): void {
    this.state = state;
    this.listeners.forEach(listener => listener(state));
  }
}

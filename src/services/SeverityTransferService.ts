import {
  buildModeUrl,
  buildSeverityUrl,
  isValidSeverityPair,
  NODE_MCU_CONFIG,
  SeverityPair,
  severityPairKey,
} from '../config/nodeMcuConfig';
import {
  EBullConnectionPhase,
  EBullConnectionService,
  EBullConnectionState,
  getEBullConnectionService,
} from './EBullConnectionService';
import { NativeSeverityResponse, NodeMcuWifiBridge } from './NodeMcuWifiBridge';
import { PumpControlModeService } from './PumpControlModeService';

export type { EBullConnectionPhase } from './EBullConnectionService';

export interface SeverityTransferState {
  phase: EBullConnectionPhase;
  lastUpdatedAt?: number;
  lastSent?: SeverityPair;
  updatePending?: boolean;
  requiresAppControl?: boolean;
}

type StateListener = (state: SeverityTransferState) => void;
type PermissionRequester = () => Promise<boolean>;
type OpenWifiSettings = () => Promise<void>;

const initialState: SeverityTransferState = { phase: 'disconnected' };

/** A successful HTTP response must also not contain a negative acknowledgement. */
export const isAcknowledgedResponse = ({ statusCode, body }: NativeSeverityResponse): boolean => {
  if (statusCode < 200 || statusCode >= 300) return false;

  const content = body.trim();
  if (content.length === 0) return true;

  try {
    const parsed = JSON.parse(content) as { success?: unknown; ok?: unknown; status?: unknown };
    if (parsed.success === false || parsed.ok === false) return false;
    if (typeof parsed.status === 'string' && /fail|error|invalid/i.test(parsed.status)) return false;
    return true;
  } catch {
    return !/\b(fail(?:ed)?|error|invalid)\b/i.test(content);
  }
};

const responseSetsAutomaticMode = (body: string): boolean => {
  try {
    const parsed = JSON.parse(body) as {
      ok?: unknown;
      success?: unknown;
      mode?: unknown;
      controlSource?: unknown;
    };
    return (parsed.ok === true || parsed.success === true)
      && parsed.mode === 'automatic'
      && parsed.controlSource === 'app';
  } catch {
    return false;
  }
};

/**
 * Sends automatic severity only after the shared connection service verifies
 * E-Bull and the firmware acknowledges automatic mode.
 */
export class SeverityTransferService {
  private readonly listeners = new Set<StateListener>();
  private readonly removeConnectionListener: () => void;
  private readonly connection: EBullConnectionService;
  private readonly controlMode: PumpControlModeService;
  private state: SeverityTransferState = initialState;
  private latestSeverity: SeverityPair = { left: 0, right: 0 };
  private lastSentKey?: string;
  private active = false;
  private sending = false;
  private automaticModeReady = false;
  private modeRequestPending = false;
  private updateTimer?: ReturnType<typeof setTimeout>;

  constructor(
    wifiBridge?: NodeMcuWifiBridge,
    permissionRequester?: PermissionRequester,
    wifiSettingsOpener?: OpenWifiSettings,
  ) {
    this.connection = wifiBridge == null
      ? getEBullConnectionService()
      : new EBullConnectionService(wifiBridge, permissionRequester, wifiSettingsOpener);
    this.controlMode = new PumpControlModeService(this.connection);
    this.removeConnectionListener = this.connection.subscribe(this.onConnectionState);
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
    if (this.active && this.automaticModeReady && this.state.phase === 'connected'
      && severityPairKey(pair) !== this.lastSentKey) {
      this.setState({ ...this.state, updatePending: true });
      this.scheduleUpdate(NODE_MCU_CONFIG.updateDebounceMs);
    }
  };

  connect = async (): Promise<void> => {
    this.active = true;
    this.automaticModeReady = false;
    this.modeRequestPending = false;
    this.clearScheduledWork();
    await this.connection.connect();
    if (this.connection.getState().phase === 'connected') this.activateAutomaticMode();
  };

  resume = (): void => {
    this.active = true;
    this.automaticModeReady = false;
    this.modeRequestPending = false;
    if (this.connection.getState().phase === 'connected') this.activateAutomaticMode();
  };

  pause = (): void => {
    this.active = false;
    this.sending = false;
    this.automaticModeReady = false;
    this.modeRequestPending = false;
    this.clearScheduledWork();
    this.setState({
      phase: this.connection.getState().phase,
      updatePending: false,
    });
  };

  enableAppControl = async (): Promise<void> => {
    if (!this.active || this.connection.getState().phase !== 'connected') return;
    try {
      await this.controlMode.selectSource('app');
      await this.activateAutomaticMode();
    } catch (error) {
      console.warn('Could not select E-Bull app control.', error);
      this.setState({ ...this.state, requiresAppControl: true, updatePending: false });
    }
  };

  disconnect = async (): Promise<void> => {
    this.active = false;
    this.sending = false;
    this.automaticModeReady = false;
    this.modeRequestPending = false;
    this.clearScheduledWork();
    this.lastSentKey = undefined;
    await this.connection.disconnect();
    this.setState({ phase: 'disconnected' });
  };

  dispose = (): void => {
    this.removeConnectionListener();
    this.disconnect();
  };

  private onConnectionState = (connectionState: EBullConnectionState): void => {
    if (!this.active) {
      this.setState({
        phase: connectionState.phase,
        updatePending: connectionState.phase === 'reconnecting',
      });
      return;
    }

    if (connectionState.phase === 'connected') {
      this.activateAutomaticMode();
      return;
    }

    this.automaticModeReady = false;
    this.sending = false;
    this.clearScheduledWork();
    this.setState({
      phase: connectionState.phase,
      updatePending: connectionState.phase === 'reconnecting',
    });
  };

  private activateAutomaticMode = async (): Promise<void> => {
    if (!this.active || this.automaticModeReady || this.modeRequestPending) return;

    this.modeRequestPending = true;
    this.setState({ phase: 'verifying', requiresAppControl: false });
    try {
      const source = await this.controlMode.getSource();
      if (source !== 'app') {
        this.setState({
          phase: 'connected',
          updatePending: false,
          requiresAppControl: true,
        });
        return;
      }

      const response = await this.connection.sendRequest(buildModeUrl('automatic'));
      if (!isAcknowledgedResponse(response) || !responseSetsAutomaticMode(response.body)) {
        throw new Error('E-Bull did not acknowledge automatic mode.');
      }

      if (!this.active || this.connection.getState().phase !== 'connected') return;
      this.automaticModeReady = true;
      this.scheduleUpdate(0, true);
    } catch (error) {
      console.warn('Could not activate E-Bull automatic mode.', error);
      this.setState({ phase: 'serverUnreachable', updatePending: true });
    } finally {
      this.modeRequestPending = false;
    }
  };

  private scheduleUpdate(delay: number, force = false): void {
    if (!this.active || !this.automaticModeReady || this.sending) return;
    if (!force && severityPairKey(this.latestSeverity) === this.lastSentKey) return;

    if (this.updateTimer != null) clearTimeout(this.updateTimer);
    this.updateTimer = setTimeout(() => {
      this.updateTimer = undefined;
      this.sendLatest();
    }, delay);
  }

  private async sendLatest(): Promise<void> {
    if (!this.active || !this.automaticModeReady || this.sending) return;

    const pair = { ...this.latestSeverity };
    const pairKey = severityPairKey(pair);
    if (pairKey === this.lastSentKey && this.state.phase === 'connected') return;

    this.sending = true;
    try {
      const response = await this.connection.sendRequest(buildSeverityUrl(pair));
      if (!isAcknowledgedResponse(response) || !responseSetsAutomaticMode(response.body)) {
        throw new Error('E-Bull did not acknowledge the severity update.');
      }
      if (!this.active || !this.automaticModeReady) return;

      this.lastSentKey = pairKey;
      this.setState({
        phase: 'connected',
        lastUpdatedAt: Date.now(),
        lastSent: pair,
        updatePending: false,
        requiresAppControl: false,
      });
    } catch (error) {
      if (!this.active) return;
      console.warn('E-Bull severity update failed.', error);
      this.setState({ phase: 'serverUnreachable', updatePending: true });
    } finally {
      this.sending = false;
      if (this.active && this.automaticModeReady && severityPairKey(this.latestSeverity) !== pairKey) {
        this.scheduleUpdate(NODE_MCU_CONFIG.updateDebounceMs);
      }
    }
  }

  private clearScheduledWork(): void {
    if (this.updateTimer != null) clearTimeout(this.updateTimer);
    this.updateTimer = undefined;
  }

  private setState(state: SeverityTransferState): void {
    this.state = state;
    this.listeners.forEach(listener => listener(state));
  }
}

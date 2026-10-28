import {
  buildModeUrl,
  buildPumpUrl,
  EBullOperatingMode,
  isValidPumpPressure,
} from '../config/nodeMcuConfig';
import {
  EBullConnectionPhase,
  EBullConnectionService,
  EBullConnectionState,
  getEBullConnectionService,
} from './EBullConnectionService';
import { PumpControlModeService } from './PumpControlModeService';
import { NativeSeverityResponse } from './NodeMcuWifiBridge';
import { isAcknowledgedResponse } from './SeverityTransferService';

export type PumpReportedState = 'off' | 'on' | 'updating' | 'unknown';

export interface ManualPumpState {
  connectionPhase: EBullConnectionPhase;
  manualModeReady: boolean;
  pumpState: PumpReportedState;
  appliedPressure?: number;
  lastUpdatedAt?: number;
  commandPending: boolean;
  /** Undefined for mode setup; 0 specifically means an in-flight Stop. */
  pendingPressure?: number;
  error?: string;
  requiresAppControl?: boolean;
}

type StateListener = (state: ManualPumpState) => void;

const initialState: ManualPumpState = {
  connectionPhase: 'disconnected',
  manualModeReady: false,
  pumpState: 'unknown',
  commandPending: false,
};

interface PumpResponse {
  ok?: unknown;
  success?: unknown;
  mode?: unknown;
  controlSource?: unknown;
  requestedPressure?: unknown;
  pumpState?: unknown;
  stateKnown?: unknown;
  commandId?: unknown;
  lastCommandId?: unknown;
}

const parsePumpResponse = (
  response: NativeSeverityResponse,
  expectedPressure: number,
  expectedCommandId: number,
): { pressure: number; pumpState: 'off' | 'on' } | undefined => {
  if (!isAcknowledgedResponse(response)) return undefined;

  try {
    const body = JSON.parse(response.body) as PumpResponse;
    const accepted = body.ok === true || body.success === true;
    if (!accepted || body.mode !== 'manual' || body.controlSource !== 'app' || body.stateKnown !== true
      || body.requestedPressure !== expectedPressure || body.commandId !== expectedCommandId) {
      return undefined;
    }
    if (body.pumpState === 'off' && expectedPressure === 0) return { pressure: 0, pumpState: 'off' };
    if (body.pumpState === 'on' && expectedPressure > 0) return { pressure: expectedPressure, pumpState: 'on' };
  } catch {
    // A malformed body is never an acknowledgement of a manual pump command.
  }
  return undefined;
};

const parseModeState = (
  response: NativeSeverityResponse,
  mode: EBullOperatingMode,
): { pressure: number; pumpState: 'off' | 'on'; lastCommandId: number } | undefined => {
  if (!isAcknowledgedResponse(response)) return undefined;
  try {
    const body = JSON.parse(response.body) as PumpResponse;
    const pressure = body.requestedPressure;
    const lastCommandId = body.lastCommandId;
    let pumpState: 'off' | 'on';
    if (body.pumpState === 'off' && pressure === 0) {
      pumpState = 'off';
    } else if (body.pumpState === 'on' && typeof pressure === 'number' && pressure > 0) {
      pumpState = 'on';
    } else {
      return undefined;
    }
    if (!(body.ok === true || body.success === true)
      || body.mode !== mode
      || body.controlSource !== 'app'
      || body.stateKnown !== true
      || typeof pressure !== 'number'
      || !isValidPumpPressure(pressure)
      || typeof lastCommandId !== 'number'
      || !Number.isSafeInteger(lastCommandId)
      || lastCommandId < 0) {
      return undefined;
    }
    return {
      pressure,
      pumpState,
      lastCommandId,
    };
  } catch {
    return undefined;
  }
};

/**
 * Manual pump commands are explicit, serialized by command id, never retried,
 * and become invalid if a newer command (especially Stop) is issued.
 */
export class ManualPumpService {
  private readonly listeners = new Set<StateListener>();
  private readonly connection: EBullConnectionService;
  private readonly controlMode: PumpControlModeService;
  private readonly removeConnectionListener: () => void;
  private state: ManualPumpState = initialState;
  private active = false;
  private modeRequestPending = false;
  private commandVersion = 0;

  constructor(connection: EBullConnectionService = getEBullConnectionService()) {
    this.connection = connection;
    this.controlMode = new PumpControlModeService(connection);
    this.removeConnectionListener = connection.subscribe(this.onConnectionState);
  }

  getState = (): ManualPumpState => this.state;

  subscribe = (listener: StateListener): (() => void) => {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  };

  connect = async (): Promise<void> => {
    this.active = true;
    await this.connection.connect();
    if (this.connection.getState().phase === 'connected') this.activateManualMode();
  };

  resume = (): void => {
    this.active = true;
    if (this.connection.getState().phase === 'connected') this.activateManualMode(true);
  };

  enableAppControl = async (): Promise<void> => {
    if (!this.active || this.connection.getState().phase !== 'connected') return;
    try {
      await this.controlMode.selectSource('app');
      await this.activateManualMode(true);
    } catch (error) {
      console.warn('Could not select E-Bull app control.', error);
      this.setState({
        ...this.state,
        manualModeReady: false,
        commandPending: false,
        requiresAppControl: true,
        error: error instanceof Error ? error.message : 'Could not select app control.',
      });
    }
  };

  disconnect = async (): Promise<void> => {
    this.active = false;
    this.commandVersion += 1;
    this.modeRequestPending = false;
    await this.connection.disconnect();
    this.setState(initialState);
  };

  applyPressure = async (pressure: number): Promise<void> => {
    if (!isValidPumpPressure(pressure) || pressure === 0) {
      this.setState({ ...this.state, error: 'Select a nonzero level, or use Stop Pump for OFF.' });
      return;
    }
    await this.sendPressure(pressure);
  };

  stopPump = async (): Promise<void> => {
    await this.sendPressure(0);
  };

  dispose = (): void => {
    this.removeConnectionListener();
  };

  private onConnectionState = (connectionState: EBullConnectionState): void => {
    if (!this.active) return;

    if (connectionState.phase === 'connected') {
      this.activateManualMode();
      return;
    }

    // Wi-Fi setup and server verification happen before any manual command.
    // Only a real loss/unreachable state invalidates an in-flight command id.
    const invalidatesCommands = connectionState.phase === 'serverUnreachable'
      || connectionState.phase === 'connectionLost'
      || connectionState.phase === 'reconnecting'
      || connectionState.phase === 'failed'
      || connectionState.phase === 'disconnected';
    if (invalidatesCommands) this.commandVersion += 1;
    const mayBeRunning = this.state.pumpState === 'on' || this.state.commandPending;
    this.setState({
      ...this.state,
      connectionPhase: connectionState.phase,
      manualModeReady: false,
      commandPending: false,
      pendingPressure: undefined,
      pumpState: mayBeRunning ? 'unknown' : this.state.pumpState,
      requiresAppControl: false,
      error: mayBeRunning ? 'Connection lost. The physical pump state cannot be confirmed.' : undefined,
    });
  };

  private activateManualMode = async (force = false): Promise<void> => {
    if (!this.active || (!force && this.state.manualModeReady) || this.modeRequestPending) return;

    this.modeRequestPending = true;
    this.setState({
      ...this.state,
      connectionPhase: 'verifying',
      manualModeReady: false,
      commandPending: true,
      pendingPressure: undefined,
      pumpState: 'updating',
      error: undefined,
    });
    try {
      const source = await this.controlMode.getSource();
      if (source !== 'app') {
        this.setState({
          ...this.state,
          connectionPhase: 'connected',
          manualModeReady: false,
          commandPending: false,
          pendingPressure: undefined,
          pumpState: 'unknown',
          requiresAppControl: true,
          error: undefined,
        });
        return;
      }

      const response = await this.connection.sendRequest(buildModeUrl('manual'));
      const modeState = parseModeState(response, 'manual');
      if (modeState == null) throw new Error('E-Bull did not report a valid manual controller state.');
      if (!this.active || this.connection.getState().phase !== 'connected') return;

      this.commandVersion = Math.max(this.commandVersion, modeState.lastCommandId);
      this.setState({
        connectionPhase: 'connected',
        manualModeReady: true,
        pumpState: modeState.pumpState,
        appliedPressure: modeState.pressure,
        lastUpdatedAt: Date.now(),
        commandPending: false,
        pendingPressure: undefined,
        requiresAppControl: false,
      });
    } catch (error) {
      console.warn('Could not activate E-Bull manual mode.', error);
      this.setState({
        ...this.state,
        connectionPhase: 'serverUnreachable',
        manualModeReady: false,
        commandPending: false,
        pendingPressure: undefined,
        pumpState: 'unknown',
        requiresAppControl: false,
        error: 'E-Bull did not confirm manual mode. Reconnect before controlling the pump.',
      });
    } finally {
      this.modeRequestPending = false;
    }
  };

  private async sendPressure(pressure: number): Promise<void> {
    if (!this.state.manualModeReady || this.connection.getState().phase !== 'connected') {
      this.setState({ ...this.state, error: 'Connect to and verify E-Bull before controlling the pump.' });
      return;
    }

    // Stop increments the version immediately, so a delayed prior Apply result
    // can never overwrite the OFF status in the app. Firmware also rejects an
    // older commandId if packets arrive out of order.
    const commandId = ++this.commandVersion;
    this.setState({
      ...this.state,
      commandPending: true,
      pendingPressure: pressure,
      pumpState: 'updating',
      error: undefined,
    });
    try {
      const response = await this.connection.sendRequest(buildPumpUrl(pressure, commandId));
      const accepted = parsePumpResponse(response, pressure, commandId);
      if (accepted == null) throw new Error('E-Bull did not confirm the requested pump state.');
      if (commandId !== this.commandVersion || !this.active) return;

      this.setState({
        connectionPhase: 'connected',
        manualModeReady: true,
        pumpState: accepted.pumpState,
        appliedPressure: accepted.pressure,
        lastUpdatedAt: Date.now(),
        commandPending: false,
        pendingPressure: undefined,
      });
    } catch (error) {
      if (commandId !== this.commandVersion || !this.active) return;
      console.warn('E-Bull manual pump command failed.', error);
      this.setState({
        ...this.state,
        commandPending: false,
        pendingPressure: undefined,
        pumpState: 'unknown',
        error: 'Pump state could not be confirmed. Check E-Bull and reconnect before continuing.',
      });
    }
  }

  private setState(state: ManualPumpState): void {
    this.state = state;
    this.listeners.forEach(listener => listener(state));
  }
}

let sharedManualPumpService: ManualPumpService | undefined;

export const getManualPumpService = (): ManualPumpService =>
  (sharedManualPumpService ??= new ManualPumpService());

import {
  buildModeUrl,
  buildPumpUrl,
  buildSeverityUrl,
  buildStatusUrl,
  isValidPumpPressure,
  normalizePumpPressure,
  severityPercentToLevel,
} from '../src/config/nodeMcuConfig';
import { severityDosagePercent } from '../src/utils/severityDosage';
import { EBullConnectionService } from '../src/services/EBullConnectionService';
import { ManualPumpService } from '../src/services/ManualPumpService';
import { PumpControlModeService } from '../src/services/PumpControlModeService';
import { isAcknowledgedResponse, SeverityTransferService } from '../src/services/SeverityTransferService';
import {
  NativeHotspotEvent,
  NativeSeverityResponse,
  NodeMcuWifiBridge,
} from '../src/services/NodeMcuWifiBridge';

class FakeWifiBridge implements NodeMcuWifiBridge {
  public requests: string[] = [];
  public disconnectCalls = 0;
  public responder: (url: string) => Promise<NativeSeverityResponse> = async url => defaultResponse(url);
  private listener?: (event: NativeHotspotEvent) => void;

  isWifiEnabled = async () => true;
  connect = async () => undefined;
  disconnect = async () => { this.disconnectCalls += 1; };
  sendSeverity = async (url: string) => {
    this.requests.push(url);
    return this.responder(url);
  };
  addStateListener = (listener: (event: NativeHotspotEvent) => void) => {
    this.listener = listener;
    return () => { this.listener = undefined; };
  };
  emit = (event: NativeHotspotEvent) => this.listener?.(event);
}

const ok = (body: object): NativeSeverityResponse => ({ statusCode: 200, body: JSON.stringify(body) });

const defaultResponse = (url: string): NativeSeverityResponse => {
  if (url === buildStatusUrl()) return ok({ ok: true, device: 'E-Bull', controlSource: 'app' });
  if (url === buildModeUrl('app')) {
    return ok({ ok: true, mode: 'automatic', controlSource: 'app' });
  }
  if (url === buildModeUrl('potentiometer')) {
    return ok({ ok: true, mode: 'potentiometer', controlSource: 'potentiometer' });
  }
  if (url === buildModeUrl('automatic')) return ok({ ok: true, mode: 'automatic', controlSource: 'app' });
  if (url === buildModeUrl('manual')) {
    return ok({
      ok: true,
      mode: 'manual',
      controlSource: 'app',
      requestedPressure: 0,
      lastCommandId: 0,
      pumpState: 'off',
      stateKnown: true,
    });
  }
  if (url.includes('/severity?')) {
    return ok({ ok: true, mode: 'automatic', controlSource: 'app' });
  }
  if (url.includes('/pump?')) {
    const parsed = new URL(url);
    const pressure = Number(parsed.searchParams.get('pressure'));
    const commandId = Number(parsed.searchParams.get('commandId'));
    return ok({
      ok: true,
      mode: 'manual',
      controlSource: 'app',
      requestedPressure: pressure,
      commandId,
      stateKnown: true,
      pumpState: pressure === 0 ? 'off' : 'on',
    });
  }
  return ok({ ok: true });
};

const flushPromises = async () => {
  for (let index = 0; index < 24; index += 1) {
    await Promise.resolve();
  }
};

describe('shared E-Bull automatic transfer', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('verifies /status, selects automatic mode, then sends both severity sides', async () => {
    const bridge = new FakeWifiBridge();
    const service = new SeverityTransferService(bridge, async () => true, async () => undefined);
    service.setSeverity({ left: 1, right: 2 });

    await service.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();
    jest.advanceTimersByTime(0);
    await flushPromises();

    expect(bridge.requests).toEqual([
      buildStatusUrl(),
      buildStatusUrl(),
      buildModeUrl('automatic'),
      buildSeverityUrl({ left: 1, right: 2 }),
    ]);
    expect(service.getState()).toMatchObject({
      phase: 'connected',
      lastSent: { left: 1, right: 2 },
    });
    service.dispose();
  });

  it('does not report a successful update when E-Bull rejects the severity response', async () => {
    jest.spyOn(console, 'warn').mockImplementation();
    const bridge = new FakeWifiBridge();
    bridge.responder = async url => url.includes('/severity?')
      ? ok({ ok: false })
      : defaultResponse(url);
    const service = new SeverityTransferService(bridge, async () => true, async () => undefined);
    service.setSeverity({ left: 3, right: 4 });

    await service.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();
    jest.advanceTimersByTime(0);
    await flushPromises();

    expect(service.getState()).toMatchObject({ phase: 'serverUnreachable', updatePending: true });
    service.dispose();
  });

  it('pauses live updates without disconnecting from E-Bull when its screen is hidden', async () => {
    const bridge = new FakeWifiBridge();
    const service = new SeverityTransferService(bridge, async () => true, async () => undefined);

    await service.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();
    jest.advanceTimersByTime(0);
    await flushPromises();
    service.pause();

    expect(bridge.disconnectCalls).toBe(0);
    expect(service.getState()).toMatchObject({ phase: 'connected', updatePending: false });
    service.dispose();
  });

  it('does not send automatic severity while potentiometer control is active', async () => {
    const bridge = new FakeWifiBridge();
    bridge.responder = async url => url === buildStatusUrl()
      ? ok({ ok: true, device: 'E-Bull', controlSource: 'potentiometer' })
      : defaultResponse(url);
    const service = new SeverityTransferService(bridge, async () => true, async () => undefined);
    service.setSeverity({ left: 2, right: 3 });

    await service.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();

    expect(service.getState()).toMatchObject({ phase: 'connected', requiresAppControl: true });
    expect(bridge.requests).toEqual([buildStatusUrl(), buildStatusUrl()]);
    service.dispose();
  });
});

describe('manual pump protocol', () => {
  const connectManualPump = async () => {
    const bridge = new FakeWifiBridge();
    const connection = new EBullConnectionService(bridge, async () => true, async () => undefined);
    const pump = new ManualPumpService(connection);
    await pump.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();
    return { bridge, connection, pump };
  };

  it('requires verified manual mode before accepting a 5% increment command', async () => {
    const { bridge, connection, pump } = await connectManualPump();

    expect(pump.getState()).toMatchObject({ manualModeReady: true, pumpState: 'off' });
    await pump.applyPressure(65);

    expect(bridge.requests).toEqual([
      buildStatusUrl(),
      buildStatusUrl(),
      buildModeUrl('manual'),
      buildPumpUrl(65, 1),
    ]);
    expect(pump.getState()).toMatchObject({ pumpState: 'on', appliedPressure: 65, commandPending: false });
    pump.dispose();
    await connection.disconnect();
  });

  it('restores the active pressure from E-Bull after reconnecting and advances its command id', async () => {
    const { bridge, connection, pump } = await connectManualPump();
    await pump.applyPressure(50);
    await pump.disconnect();
    bridge.responder = async url => url === buildModeUrl('manual')
      ? ok({
        ok: true,
        mode: 'manual',
        controlSource: 'app',
        requestedPressure: 50,
        lastCommandId: 1,
        pumpState: 'on',
        stateKnown: true,
      })
      : defaultResponse(url);

    await pump.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();

    expect(pump.getState()).toMatchObject({
      manualModeReady: true,
      pumpState: 'on',
      appliedPressure: 50,
      commandPending: false,
    });
    await pump.applyPressure(55);
    expect(bridge.requests.at(-1)).toBe(buildPumpUrl(55, 3));

    pump.dispose();
    await connection.disconnect();
  });

  it('reselects manual mode when returning after live automatic mode', async () => {
    const { bridge, connection, pump } = await connectManualPump();
    await pump.applyPressure(50);

    await connection.sendRequest(buildModeUrl('automatic'));
    pump.resume();
    await flushPromises();

    expect(bridge.requests.slice(-3)).toEqual([
      buildModeUrl('automatic'),
      buildStatusUrl(),
      buildModeUrl('manual'),
    ]);
    expect(pump.getState()).toMatchObject({
      manualModeReady: true,
      pumpState: 'off',
      appliedPressure: 0,
      commandPending: false,
    });

    await pump.applyPressure(60);
    expect(bridge.requests.at(-1)).toBe(buildPumpUrl(60, 2));

    pump.dispose();
    await connection.disconnect();
  });

  it('blocks manual pump commands while potentiometer control is active', async () => {
    const bridge = new FakeWifiBridge();
    bridge.responder = async url => url === buildStatusUrl()
      ? ok({ ok: true, device: 'E-Bull', controlSource: 'potentiometer' })
      : defaultResponse(url);
    const connection = new EBullConnectionService(bridge, async () => true, async () => undefined);
    const pump = new ManualPumpService(connection);
    await pump.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();

    expect(pump.getState()).toMatchObject({ manualModeReady: false, requiresAppControl: true });
    await pump.applyPressure(50);
    expect(bridge.requests).toEqual([buildStatusUrl(), buildStatusUrl()]);
    expect(pump.getState().pumpState).toBe('unknown');

    pump.dispose();
    await connection.disconnect();
  });

  it('switches to app control before activating manual pump commands', async () => {
    let activeSource: 'potentiometer' | 'app' = 'potentiometer';
    const bridge = new FakeWifiBridge();
    bridge.responder = async url => {
      if (url === buildStatusUrl()) {
        return ok({ ok: true, device: 'E-Bull', controlSource: activeSource });
      }
      if (url === buildModeUrl('app')) {
        activeSource = 'app';
        return defaultResponse(url);
      }
      return defaultResponse(url);
    };
    const connection = new EBullConnectionService(bridge, async () => true, async () => undefined);
    const pump = new ManualPumpService(connection);
    await pump.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();
    expect(pump.getState()).toMatchObject({ requiresAppControl: true, manualModeReady: false });

    await pump.enableAppControl();
    expect(pump.getState()).toMatchObject({ manualModeReady: true, pumpState: 'off' });
    await pump.applyPressure(50);

    expect(bridge.requests).toContain(buildModeUrl('app'));
    expect(bridge.requests).toContain(buildModeUrl('manual'));
    expect(bridge.requests).toContain(buildPumpUrl(50, 1));

    pump.dispose();
    await connection.disconnect();
  });

  it('rejects invalid pressure locally without sending a request', async () => {
    const { bridge, connection, pump } = await connectManualPump();
    const requestCount = bridge.requests.length;

    await pump.applyPressure(63);

    expect(bridge.requests).toHaveLength(requestCount);
    expect(pump.getState().error).toContain('nonzero level');
    pump.dispose();
    await connection.disconnect();
  });

  it('keeps the Stop result when an earlier Apply response arrives late', async () => {
    const { bridge, connection, pump } = await connectManualPump();
    let resolveApply!: (response: NativeSeverityResponse) => void;
    bridge.responder = async url => {
      if (url === buildPumpUrl(50, 1)) {
        return new Promise<NativeSeverityResponse>(resolve => { resolveApply = resolve; });
      }
      return defaultResponse(url);
    };

    const applyPromise = pump.applyPressure(50);
    await flushPromises();
    const stopPromise = pump.stopPump();
    await stopPromise;
    resolveApply(defaultResponse(buildPumpUrl(50, 1)));
    await applyPromise;

    expect(bridge.requests.slice(-2)).toEqual([buildPumpUrl(50, 1), buildPumpUrl(0, 2)]);
    expect(pump.getState()).toMatchObject({ pumpState: 'off', appliedPressure: 0, commandPending: false });
    pump.dispose();
    await connection.disconnect();
  });
});

describe('pump control source selection', () => {
  it('requires a verified connection and confirms the edge-device source before updating it', async () => {
    let activeSource: 'potentiometer' | 'app' = 'potentiometer';
    const bridge = new FakeWifiBridge();
    bridge.responder = async url => {
      if (url === buildStatusUrl()) {
        return ok({ ok: true, device: 'E-Bull', controlSource: activeSource });
      }
      if (url === buildModeUrl('app') || url === buildModeUrl('potentiometer')) {
        activeSource = url === buildModeUrl('app') ? 'app' : 'potentiometer';
        return ok({ ok: true, mode: activeSource === 'app' ? 'automatic' : 'potentiometer', controlSource: activeSource });
      }
      return defaultResponse(url);
    };
    const connection = new EBullConnectionService(bridge, async () => true, async () => undefined);
    const modes = new PumpControlModeService(connection);

    await expect(modes.selectSource('app')).rejects.toThrow('not connected');
    await connection.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    await flushPromises();
    expect(await modes.getSource()).toBe('potentiometer');
    await modes.selectSource('app');
    expect(await modes.getSource()).toBe('app');

    await connection.disconnect();
  });
});

describe('E-Bull protocol helpers', () => {
  it('uses the required detection dosage and discrete level mapping', () => {
    expect(severityDosagePercent('Healthy', false)).toBe(0);
    const displayedDosages = [
      severityDosagePercent('Healthy', true),
      severityDosagePercent('Mild', true),
      severityDosagePercent('Moderate', true),
      severityDosagePercent('Severe', true),
    ];
    expect(displayedDosages).toEqual([25, 50, 75, 100]);
    expect(displayedDosages.map(severityPercentToLevel)).toEqual([1, 2, 3, 4]);
  });

  it('accepts only manual pump values from 0 to 100 in 5% steps', () => {
    expect([0, 5, 65, 100].every(isValidPumpPressure)).toBe(true);
    expect([-5, 1, 63, 105].every(pressure => !isValidPumpPressure(pressure))).toBe(true);
    expect([0, 2, 63, 64, 101].map(normalizePumpPressure)).toEqual([0, 0, 65, 65, 100]);
  });

  it('uses a successful status and a positive acknowledgement only', () => {
    expect(isAcknowledgedResponse({ statusCode: 200, body: '' })).toBe(true);
    expect(isAcknowledgedResponse({ statusCode: 200, body: '{"ok":true}' })).toBe(true);
    expect(isAcknowledgedResponse({ statusCode: 200, body: 'error' })).toBe(false);
    expect(isAcknowledgedResponse({ statusCode: 503, body: 'OK' })).toBe(false);
  });
});

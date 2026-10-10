import { buildSeverityUrl, severityPercentToLevel } from '../src/config/nodeMcuConfig';
import { severityDosagePercent } from '../src/utils/severityDosage';
import {
  isAcknowledgedResponse,
  SeverityTransferService,
} from '../src/services/SeverityTransferService';
import {
  NativeHotspotEvent,
  NativeSeverityResponse,
  NodeMcuWifiBridge,
} from '../src/services/NodeMcuWifiBridge';

class FakeWifiBridge implements NodeMcuWifiBridge {
  public requests: string[] = [];
  public response: NativeSeverityResponse = { statusCode: 200, body: 'OK' };
  private listener?: (event: NativeHotspotEvent) => void;

  isWifiEnabled = async () => true;
  connect = async () => undefined;
  disconnect = async () => undefined;
  sendSeverity = async (url: string) => {
    this.requests.push(url);
    return this.response;
  };
  addStateListener = (listener: (event: NativeHotspotEvent) => void) => {
    this.listener = listener;
    return () => { this.listener = undefined; };
  };
  emit = (event: NativeHotspotEvent) => this.listener?.(event);
}

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('SeverityTransferService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('sends both current side values in the initial verification request', async () => {
    const bridge = new FakeWifiBridge();
    const service = new SeverityTransferService(bridge, async () => true, async () => undefined);
    service.setSeverity({ left: 1, right: 2 });

    await service.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    jest.advanceTimersByTime(0);
    await flushPromises();

    expect(bridge.requests).toEqual([buildSeverityUrl({ left: 1, right: 2 })]);
    expect(service.getState()).toMatchObject({
      phase: 'connected',
      lastSent: { left: 1, right: 2 },
    });
    service.dispose();
  });

  it('debounces a left-side change and preserves the latest right-side value', async () => {
    const bridge = new FakeWifiBridge();
    const service = new SeverityTransferService(bridge, async () => true, async () => undefined);
    service.setSeverity({ left: 1, right: 2 });
    await service.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    jest.advanceTimersByTime(0);
    await flushPromises();

    service.setSeverity({ left: 3, right: 2 });
    service.setSeverity({ left: 3, right: 4 });
    jest.advanceTimersByTime(350);
    await flushPromises();

    expect(bridge.requests).toEqual([
      buildSeverityUrl({ left: 1, right: 2 }),
      buildSeverityUrl({ left: 3, right: 4 }),
    ]);
    service.dispose();
  });

  it('does not report a successful update when E-Bull rejects the response', async () => {
    jest.spyOn(console, 'warn').mockImplementation();
    const bridge = new FakeWifiBridge();
    bridge.response = { statusCode: 200, body: '{"success":false}' };
    const service = new SeverityTransferService(bridge, async () => true, async () => undefined);
    service.setSeverity({ left: 3, right: 4 });
    await service.connect();
    bridge.emit({ state: 'hotspotAvailable' });
    jest.advanceTimersByTime(0);
    await flushPromises();

    expect(service.getState()).toMatchObject({ phase: 'serverUnreachable', updatePending: true });
    service.dispose();
  });
});

describe('E-Bull protocol helpers', () => {
  it('converts the existing dosage percentage to one E-Bull level', () => {
    expect([0, 1, 25, 26, 50, 51, 75, 76, 100].map(severityPercentToLevel))
      .toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('maps the dosage displayed to the operator to the same E-Bull level', () => {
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

  it('uses a successful status and a positive acknowledgement only', () => {
    expect(isAcknowledgedResponse({ statusCode: 200, body: '' })).toBe(true);
    expect(isAcknowledgedResponse({ statusCode: 200, body: '{"ok":true}' })).toBe(true);
    expect(isAcknowledgedResponse({ statusCode: 200, body: 'error' })).toBe(false);
    expect(isAcknowledgedResponse({ statusCode: 503, body: 'OK' })).toBe(false);
  });
});

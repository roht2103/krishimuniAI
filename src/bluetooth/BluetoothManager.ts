import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { BleManager, Device, State, Subscription } from 'react-native-ble-plx';
import { Buffer } from 'buffer';
import {
  BLE_CONNECTION_TIMEOUT_MS,
  BLE_RECONNECT_ATTEMPTS,
  BLE_RECONNECT_DELAY_MS,
  BLE_SCAN_DURATION_MS,
  BLE_SPRAY_UPDATE_INTERVAL_MS,
  E_BULL_DOSAGE_CHARACTERISTIC_UUID,
  E_BULL_HEARTBEAT_CHARACTERISTIC_UUID,
  E_BULL_NAME_PREFIX,
  E_BULL_SERVICE_UUID,
} from './bluetoothConstants';
import { BluetoothSnapshot, DiscoveredEbullDevice, SprayLevel, SprayLevelPayload } from './bluetoothTypes';

const LAST_DEVICE_FILE = `${RNFS.DocumentDirectoryPath}/krishigati-last-ebull.json`;

type BluetoothListener = (snapshot: BluetoothSnapshot) => void;

const initialSnapshot: BluetoothSnapshot = {
  status: 'DISCONNECTED',
  isScanning: false,
  bluetoothState: State.Unknown,
  connectedDeviceId: null,
  connectedDeviceName: null,
  discoveredDevices: [],
  errorMessage: null,
  connectionMessage: null,
  serviceVerified: false,
};

const friendlyDeviceName = (device: Device) => (
  device.name?.trim() || device.localName?.trim() || 'E-Bull'
);

const normalizeSprayLevel = (value: number): SprayLevel => {
  if (Number.isInteger(value) && value >= 0 && value <= 4) return value as SprayLevel;
  return 0;
};

interface PendingSprayPayload {
  payload: string;
}

const isAndroidPermissionGranted = async (permission: string) => (
  await PermissionsAndroid.check(permission as never)
);

type BluetoothSettingsBridge = {
  requestEnable: () => Promise<boolean>;
};

export class BluetoothManager {
  private readonly bleManager = new BleManager();
  private readonly listeners = new Set<BluetoothListener>();
  private stateSubscription: Subscription | null = null;
  private disconnectSubscription: Subscription | null = null;
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private rememberedDeviceId: string | null = null;
  private reconnectAttempt = 0;
  private currentDevice: Device | null = null;
  private snapshot: BluetoothSnapshot = { ...initialSnapshot };
  private disposed = false;
  private readonly rememberedDeviceLoaded: Promise<void>;
  private pendingSprayPayload: PendingSprayPayload | null = null;
  private sprayWriteTimer: ReturnType<typeof setTimeout> | null = null;
  private sprayWriteInFlight = false;
  private lastSprayPayload: string | null = null;
  private lastSpraySentAt = 0;
  private sprayConfigurationWarningShown = false;

  constructor() {
    this.stateSubscription = this.bleManager.onStateChange(state => {
      this.update({ bluetoothState: state });
      if (state === State.PoweredOff) {
        this.currentDevice = null;
        this.clearSprayQueue();
        this.disconnectSubscription?.remove();
        this.disconnectSubscription = null;
        this.update({
          status: 'DISCONNECTED',
          connectedDeviceId: null,
          connectedDeviceName: null,
          serviceVerified: false,
          errorMessage: 'Bluetooth is turned off',
          connectionMessage: null,
        });
      }
    }, true);
    this.rememberedDeviceLoaded = this.loadRememberedDevice();
  }

  getSnapshot = () => this.snapshot;

  subscribe(listener: BluetoothListener) {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  private update(partial: Partial<BluetoothSnapshot>) {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...partial };
    this.listeners.forEach(listener => listener(this.snapshot));
  }

  private async loadRememberedDevice() {
    try {
      const saved = JSON.parse(await RNFS.readFile(LAST_DEVICE_FILE, 'utf8')) as { id?: string };
      if (saved.id) this.rememberedDeviceId = saved.id;
    } catch {
      // First launch: no saved device yet.
    }
  }

  private async rememberDevice(device: Device) {
    this.rememberedDeviceId = device.id;
    await RNFS.writeFile(LAST_DEVICE_FILE, JSON.stringify({ id: device.id, name: friendlyDeviceName(device) }), 'utf8')
      .catch(() => undefined);
  }

  private async clearRememberedDevice() {
    this.rememberedDeviceId = null;
    await RNFS.unlink(LAST_DEVICE_FILE).catch(() => undefined);
  }

  private async hasPermissions() {
    if (Platform.OS !== 'android') return true;
    if (Platform.Version >= 31) {
      return (await isAndroidPermissionGranted(PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN))
        && (await isAndroidPermissionGranted(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT));
    }
    return isAndroidPermissionGranted(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  }

  async requestPermissions() {
    if (Platform.OS !== 'android') return true;
    try {
      const permissions = Platform.Version >= 31
        ? [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        ]
        : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
      const result = await PermissionsAndroid.requestMultiple(permissions);
      return permissions.every(permission => result[permission] === PermissionsAndroid.RESULTS.GRANTED);
    } catch {
      return false;
    }
  }

  async enableBluetooth() {
    try {
      if (Platform.OS === 'android') {
        const permissionsGranted = await this.requestPermissions();
        if (!permissionsGranted) {
          this.update({ errorMessage: 'Bluetooth permission is needed to turn on Bluetooth.' });
          return false;
        }
        const settingsBridge = NativeModules.BluetoothSettings as BluetoothSettingsBridge | undefined;
        if (settingsBridge == null) {
          this.update({ errorMessage: 'Unable to open Bluetooth settings.' });
          return false;
        }
        await settingsBridge.requestEnable();
      }
      this.update({ errorMessage: null });
      return true;
    } catch {
      this.update({ errorMessage: 'Bluetooth is turned off' });
      return false;
    }
  }

  async startScan() {
    if (this.snapshot.isScanning || this.disposed) return;
    this.clearReconnectTimer();
    const permissionsGranted = await this.requestPermissions();
    if (!permissionsGranted) {
      this.update({
        status: 'ERROR',
        errorMessage: 'Bluetooth permission is needed to find the E-Bull.',
        connectionMessage: null,
      });
      return;
    }

    let state: State;
    try {
      state = await this.bleManager.state();
    } catch {
      this.update({ status: 'ERROR', errorMessage: 'Bluetooth is not available right now.' });
      return;
    }
    this.update({ bluetoothState: state });
    if (state === State.PoweredOff) {
      this.update({ status: 'DISCONNECTED', errorMessage: 'Bluetooth is turned off' });
      return;
    }
    if (state !== State.PoweredOn) {
      this.update({ status: 'ERROR', errorMessage: 'Bluetooth is not available right now.' });
      return;
    }

    await this.stopScan();
    this.update({ isScanning: true, status: 'DISCONNECTED', discoveredDevices: [], errorMessage: null, connectionMessage: null });

    try {
      await this.bleManager.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
        if (error) {
          this.stopScan().catch(() => undefined);
          this.update({ status: 'ERROR', errorMessage: 'Unable to search for the E-Bull.' });
          return;
        }
        if (device == null) return;
        const advertisedName = device.name?.trim() || device.localName?.trim();
        if (!advertisedName || !advertisedName.toLowerCase().startsWith(E_BULL_NAME_PREFIX.toLowerCase())) return;
        const name = friendlyDeviceName(device);
        const discovered: DiscoveredEbullDevice = { id: device.id, name };
        const devices = this.snapshot.discoveredDevices.some(item => item.id === device.id)
          ? this.snapshot.discoveredDevices.map(item => item.id === device.id ? discovered : item)
          : [...this.snapshot.discoveredDevices, discovered];
        this.update({ discoveredDevices: devices });
      });
    } catch {
      this.update({ isScanning: false, status: 'ERROR', errorMessage: 'Unable to search for the E-Bull.' });
      return;
    }

    this.scanTimer = setTimeout(() => {
      this.stopScan().then(() => {
        if (this.snapshot.discoveredDevices.length === 0 && this.snapshot.status === 'DISCONNECTED') {
          this.update({ errorMessage: 'E-Bull not found. Make sure it is powered on and nearby.' });
        }
      });
    }, BLE_SCAN_DURATION_MS);
  }

  async stopScan() {
    if (this.scanTimer != null) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    if (this.snapshot.isScanning) {
      await this.bleManager.stopDeviceScan().catch(() => undefined);
      this.update({ isScanning: false });
    }
  }

  private async verifyService(device: Device) {
    if (!E_BULL_SERVICE_UUID) return true;
    const services = await device.services();
    return services.some(service => service.uuid.toLowerCase() === E_BULL_SERVICE_UUID.toLowerCase());
  }

  private attachDisconnectListener(device: Device) {
    this.disconnectSubscription?.remove();
    this.disconnectSubscription = this.bleManager.onDeviceDisconnected(device.id, () => {
      if (this.currentDevice?.id !== device.id || this.snapshot.status === 'DISCONNECTED') return;
      this.currentDevice = null;
      this.clearSprayQueue();
      this.disconnectSubscription?.remove();
      this.disconnectSubscription = null;
      this.update({
        status: 'DISCONNECTED',
        connectedDeviceId: null,
        connectedDeviceName: null,
        serviceVerified: false,
        errorMessage: 'E-Bull connection lost',
        connectionMessage: null,
      });
      this.scheduleReconnect();
    });
  }

  async connect(deviceId: string, isReconnect = false) {
    if (this.snapshot.status === 'CONNECTING' || this.disposed) return false;
    const permissionsGranted = await this.requestPermissions();
    if (!permissionsGranted) {
      this.update({ status: 'ERROR', errorMessage: 'Bluetooth permission is needed to connect to the E-Bull.' });
      return false;
    }
    try {
      const state = await this.bleManager.state();
      this.update({ bluetoothState: state });
      if (state === State.PoweredOff) {
        this.update({ status: 'DISCONNECTED', errorMessage: 'Bluetooth is turned off' });
        return false;
      }
      if (state !== State.PoweredOn) {
        this.update({ status: 'ERROR', errorMessage: 'Bluetooth is not available right now.' });
        return false;
      }
    } catch {
      this.update({ status: 'ERROR', errorMessage: 'Bluetooth is not available right now.' });
      return false;
    }
    await this.stopScan();
    this.clearReconnectTimer();
    this.update({ status: 'CONNECTING', errorMessage: null, connectionMessage: null });

    try {
      const device = await this.bleManager.connectToDevice(deviceId, {
        timeout: BLE_CONNECTION_TIMEOUT_MS,
        autoConnect: false,
      });
      const discoveredDevice = await device.discoverAllServicesAndCharacteristics();
      const serviceVerified = await this.verifyService(discoveredDevice);
      if (!serviceVerified) {
        await this.bleManager.cancelDeviceConnection(device.id).catch(() => undefined);
        throw new Error('E-Bull service was not found');
      }
      this.currentDevice = discoveredDevice;
      this.reconnectAttempt = 0;
      this.lastSprayPayload = null;
      this.lastSpraySentAt = 0;
      this.attachDisconnectListener(discoveredDevice);
      await this.rememberDevice(discoveredDevice);
      this.update({
        status: 'CONNECTED',
        connectedDeviceId: discoveredDevice.id,
        connectedDeviceName: friendlyDeviceName(discoveredDevice),
        serviceVerified,
        errorMessage: null,
        connectionMessage: isReconnect ? 'E-Bull reconnected' : 'E-Bull connected successfully',
      });
      console.log(`[KrishimuniAI] Connected to E-Bull: ${friendlyDeviceName(discoveredDevice)}`);
      return true;
    } catch {
      this.currentDevice = null;
      this.update({
        status: isReconnect ? 'DISCONNECTED' : 'ERROR',
        connectedDeviceId: null,
        connectedDeviceName: null,
        serviceVerified: false,
        errorMessage: isReconnect
          ? 'E-Bull connection lost'
          : 'Unable to connect to E-Bull. Please make sure the E-Bull is powered on and nearby.',
      });
      if (isReconnect) this.scheduleReconnect();
      return false;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer != null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.rememberedDeviceId == null || this.reconnectAttempt >= BLE_RECONNECT_ATTEMPTS || this.disposed) return;
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectAttempt += 1;
      if (this.rememberedDeviceId != null) this.connect(this.rememberedDeviceId, true).catch(() => undefined);
    }, BLE_RECONNECT_DELAY_MS);
  }

  private clearSprayQueue() {
    if (this.sprayWriteTimer != null) {
      clearTimeout(this.sprayWriteTimer);
      this.sprayWriteTimer = null;
    }
    this.pendingSprayPayload = null;
    this.lastSprayPayload = null;
    this.lastSpraySentAt = 0;
  }

  private scheduleSprayFlush() {
    if (this.sprayWriteInFlight || this.sprayWriteTimer != null || this.pendingSprayPayload == null || this.disposed) return;
    const elapsed = Date.now() - this.lastSpraySentAt;
    const delay = Math.max(0, BLE_SPRAY_UPDATE_INTERVAL_MS - elapsed);
    if (delay === 0) {
      this.flushSprayPayload().catch(() => undefined);
      return;
    }
    this.sprayWriteTimer = setTimeout(() => {
      this.sprayWriteTimer = null;
      this.flushSprayPayload().catch(() => undefined);
    }, delay);
  }

  private hasPendingDifferentSprayPayload() {
    return this.pendingSprayPayload != null && this.pendingSprayPayload.payload !== this.lastSprayPayload;
  }

  private async flushSprayPayload() {
    if (this.sprayWriteInFlight || this.pendingSprayPayload == null || this.disposed) return;
    const pending = this.pendingSprayPayload;
    this.pendingSprayPayload = null;
    const device = this.currentDevice;
    if (device == null || this.snapshot.status !== 'CONNECTED') return;

    this.sprayWriteInFlight = true;
    try {
      await device.writeCharacteristicWithResponseForService(
        E_BULL_SERVICE_UUID,
        E_BULL_DOSAGE_CHARACTERISTIC_UUID,
        Buffer.from(pending.payload, 'utf8').toString('base64'),
      );
      this.lastSprayPayload = pending.payload;
      this.lastSpraySentAt = Date.now();
      console.log(`[KrishimuniAI] Spray levels sent to E-Bull: ${pending.payload}`);
    } catch (error) {
      console.warn('[KrishimuniAI] Could not send spray levels to E-Bull.', error);
    } finally {
      this.sprayWriteInFlight = false;
      if (this.hasPendingDifferentSprayPayload()) {
        this.scheduleSprayFlush();
      }
    }
  }

  /**
   * Queue the latest left/right discrete spray levels for the E-Bull. Writes are
   * throttled and coalesced so camera inference cannot overwhelm the BLE link.
   * The returned promise resolves when the payload has been queued, not when
   * the throttled BLE write has completed.
   */
  async sendSprayLevels(left: SprayLevel, right: SprayLevel) {
    if (this.disposed || this.currentDevice == null || this.snapshot.status !== 'CONNECTED') return false;
    if (!E_BULL_SERVICE_UUID || !E_BULL_DOSAGE_CHARACTERISTIC_UUID) {
      if (!this.sprayConfigurationWarningShown) {
        console.warn('[KrishimuniAI] Spray BLE UUIDs are not configured. Set E_BULL_SERVICE_UUID and E_BULL_DOSAGE_CHARACTERISTIC_UUID in src/bluetooth/bluetoothConstants.ts.');
        this.sprayConfigurationWarningShown = true;
      }
      return false;
    }

    const normalizedLeft = normalizeSprayLevel(left);
    const normalizedRight = normalizeSprayLevel(right);
    const payloadData: SprayLevelPayload = { l: normalizedLeft, r: normalizedRight };
    const payload = JSON.stringify(payloadData);
    if (payload === this.lastSprayPayload && this.pendingSprayPayload == null && !this.sprayWriteInFlight) return true;

    this.pendingSprayPayload = { payload };
    this.scheduleSprayFlush();
    return true;
  }

  async tryReconnect() {
    await this.rememberedDeviceLoaded;
    if (this.rememberedDeviceId == null || this.snapshot.status === 'CONNECTED' || !(await this.hasPermissions())) return false;
    const state = await this.bleManager.state();
    if (state !== State.PoweredOn) return false;
    return this.connect(this.rememberedDeviceId, true);
  }

  async disconnect(clearRemembered = false) {
    this.clearReconnectTimer();
    this.reconnectAttempt = BLE_RECONNECT_ATTEMPTS;
    await this.stopScan();
    const deviceId = this.currentDevice?.id ?? this.snapshot.connectedDeviceId;
    this.disconnectSubscription?.remove();
    this.disconnectSubscription = null;
    this.currentDevice = null;
    this.clearSprayQueue();
    if (deviceId) await this.bleManager.cancelDeviceConnection(deviceId).catch(() => undefined);
    if (clearRemembered) await this.clearRememberedDevice();
    this.update({
      status: 'DISCONNECTED',
      connectedDeviceId: null,
      connectedDeviceName: null,
      serviceVerified: false,
      errorMessage: null,
      connectionMessage: null,
    });
  }

  async testConnection() {
    if (this.currentDevice == null || this.snapshot.status !== 'CONNECTED') {
      return { ok: false, message: 'E-Bull is not connected' };
    }
    if (!E_BULL_SERVICE_UUID || !E_BULL_HEARTBEAT_CHARACTERISTIC_UUID) {
      return { ok: true, message: 'Connection: Good' };
    }
    try {
      // The actual heartbeat UUID remains a firmware-provided placeholder.
      await this.currentDevice.writeCharacteristicWithResponseForService(
        E_BULL_SERVICE_UUID,
        E_BULL_HEARTBEAT_CHARACTERISTIC_UUID,
        Buffer.from('PING', 'utf8').toString('base64'),
      );
      return { ok: true, message: 'Connection: Good' };
    } catch {
      return { ok: false, message: 'Connection test failed' };
    }
  }

  async dispose() {
    this.disposed = true;
    this.clearSprayQueue();
    this.clearReconnectTimer();
    await this.stopScan();
    this.disconnectSubscription?.remove();
    this.stateSubscription?.remove();
    await this.bleManager.destroy().catch(() => undefined);
    this.listeners.clear();
  }
}

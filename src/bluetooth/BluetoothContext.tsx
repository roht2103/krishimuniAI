import React, { PropsWithChildren, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BluetoothManager } from './BluetoothManager';
import { BluetoothSnapshot, SprayLevel } from './bluetoothTypes';

interface BluetoothContextValue extends BluetoothSnapshot {
  scanForEbull: () => Promise<void>;
  stopScan: () => Promise<void>;
  connectToEbull: (deviceId: string) => Promise<boolean>;
  disconnectEbull: (clearRemembered?: boolean) => Promise<void>;
  enableBluetooth: () => Promise<boolean>;
  testConnection: () => Promise<{ ok: boolean; message: string }>;
  sendSprayLevels: (left: SprayLevel, right: SprayLevel) => Promise<boolean>;
}

const BluetoothContext = createContext<BluetoothContextValue | null>(null);

export const BluetoothProvider: React.FC<PropsWithChildren> = ({ children }) => {
  const manager = useMemo(() => new BluetoothManager(), []);
  const [snapshot, setSnapshot] = useState<BluetoothSnapshot>(manager.getSnapshot());

  useEffect(() => {
    const unsubscribe = manager.subscribe(setSnapshot);
    manager.tryReconnect().catch(() => undefined);
    return () => {
      unsubscribe();
      manager.dispose().catch(() => undefined);
    };
  }, [manager]);

  const scanForEbull = useCallback(() => manager.startScan(), [manager]);
  const stopScan = useCallback(() => manager.stopScan(), [manager]);
  const connectToEbull = useCallback((deviceId: string) => manager.connect(deviceId), [manager]);
  const disconnectEbull = useCallback((clearRemembered?: boolean) => manager.disconnect(clearRemembered), [manager]);
  const enableBluetooth = useCallback(() => manager.enableBluetooth(), [manager]);
  const testConnection = useCallback(() => manager.testConnection(), [manager]);
  const sendSprayLevels = useCallback((left: SprayLevel, right: SprayLevel) => manager.sendSprayLevels(left, right), [manager]);

  const value = useMemo<BluetoothContextValue>(() => ({
    ...snapshot,
    scanForEbull,
    stopScan,
    connectToEbull,
    disconnectEbull,
    enableBluetooth,
    testConnection,
    sendSprayLevels,
  }), [snapshot, scanForEbull, stopScan, connectToEbull, disconnectEbull, enableBluetooth, testConnection, sendSprayLevels]);

  return <BluetoothContext.Provider value={value}>{children}</BluetoothContext.Provider>;
};

export const useBluetooth = () => {
  const context = useContext(BluetoothContext);
  if (context == null) throw new Error('useBluetooth must be used inside BluetoothProvider');
  return context;
};

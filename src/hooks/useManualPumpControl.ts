import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getManualPumpService, ManualPumpState } from '../services/ManualPumpService';

/** Shares one verified E-Bull connection and never sends slider changes. */
export const useManualPumpControl = () => {
  const service = getManualPumpService();
  const [state, setState] = useState<ManualPumpState>(service.getState());

  useEffect(() => service.subscribe(setState), [service]);
  useFocusEffect(useCallback(() => {
    service.resume();
  }, [service]));

  return {
    state,
    connect: useCallback(() => service.connect(), [service]),
    disconnect: useCallback(() => service.disconnect(), [service]),
    enableAppControl: useCallback(() => service.enableAppControl(), [service]),
    applyPressure: useCallback((pressure: number) => service.applyPressure(pressure), [service]),
    stopPump: useCallback(() => service.stopPump(), [service]),
  };
};

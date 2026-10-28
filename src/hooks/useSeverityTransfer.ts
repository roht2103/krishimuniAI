import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { SeverityPair } from '../config/nodeMcuConfig';
import {
  SeverityTransferService,
  SeverityTransferState,
} from '../services/SeverityTransferService';

let transferService: SeverityTransferService | undefined;

const getTransferService = (): SeverityTransferService => {
  transferService ??= new SeverityTransferService();
  return transferService;
};

/** Pauses automatic updates when hidden without releasing the E-Bull connection. */
export const useSeverityTransfer = ({ left, right }: SeverityPair) => {
  const service = getTransferService();
  const [state, setState] = useState<SeverityTransferState>(service.getState());

  useEffect(() => service.subscribe(setState), [service]);

  useEffect(() => {
    service.setSeverity({ left, right });
  }, [left, right, service]);

  useFocusEffect(useCallback(() => {
    service.resume();
    return () => service.pause();
  }, [service]));

  return {
    state,
    connect: useCallback(() => service.connect(), [service]),
    disconnect: useCallback(() => service.disconnect(), [service]),
    enableAppControl: useCallback(() => service.enableAppControl(), [service]),
  };
};

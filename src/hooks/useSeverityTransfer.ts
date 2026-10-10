import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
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

/** Stops the local Wi-Fi request when live detection is no longer visible. */
export const useSeverityTransfer = ({ left, right }: SeverityPair) => {
  const service = getTransferService();
  const [state, setState] = useState<SeverityTransferState>(service.getState());

  useEffect(() => service.subscribe(setState), [service]);

  useEffect(() => {
    service.setSeverity({ left, right });
  }, [left, right, service]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', appState => {
      if (appState !== 'active') {
        service.disconnect();
      }
    });
    return () => subscription.remove();
  }, [service]);

  useEffect(() => () => {
    service.disconnect();
  }, [service]);

  return {
    state,
    connect: useCallback(() => service.connect(), [service]),
    disconnect: useCallback(() => service.disconnect(), [service]),
  };
};

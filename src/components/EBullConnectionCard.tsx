import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NODE_MCU_CONFIG, SeverityPair } from '../config/nodeMcuConfig';
import { useLanguage, TranslationKey } from '../i18n/LanguageContext';
import { EBullConnectionPhase, SeverityTransferState } from '../services/SeverityTransferService';

interface EBullConnectionCardProps {
  severity: SeverityPair;
  state: SeverityTransferState;
  onConnect: () => void;
  onDisconnect: () => void;
  onEnableAppControl: () => void;
}

const buildDetails = (t: (key: TranslationKey) => string): Record<EBullConnectionPhase, { label: string; message: string; icon: string; color: string }> => ({
  disconnected: {
    label: t('notConnected'),
    message: t('connectToEbullWifi'),
    icon: 'wifi-off',
    color: '#CFD8DC',
  },
  wifiDisabled: {
    label: t('wifiIsOff'),
    message: t('turnOnWifiThenConnect'),
    icon: 'wifi-off',
    color: '#FFCC80',
  },
  permissionDenied: {
    label: t('wifiPermissionNeeded'),
    message: t('allowNearbyWifiAccess'),
    icon: 'wifi-alert',
    color: '#FFCC80',
  },
  manualConnection: {
    label: t('connectPhoneToEbullWifi'),
    message: t('chooseEbullControlInWifi'),
    icon: 'wifi-cog',
    color: '#FFCC80',
  },
  waitingForConfirmation: {
    label: t('waitingForWifiConfirmation'),
    message: t('networkHasNoInternet'),
    icon: 'wifi-sync',
    color: '#FFEB3B',
  },
  verifying: {
    label: t('checkingEbull'),
    message: t('connectingToMachine'),
    icon: 'wifi-sync',
    color: '#FFEB3B',
  },
  connected: {
    label: t('connectedToEbull'),
    message: t('severityValuesBeingSent'),
    icon: 'wifi-check',
    color: '#69F0AE',
  },
  serverUnreachable: {
    label: t('unableToCommunicateWithEbull'),
    message: t('checkMachinePoweredOn'),
    icon: 'wifi-alert',
    color: '#FF8A80',
  },
  connectionLost: {
    label: t('connectionLost'),
    message: t('reconnectToEbullBeforeSpraying'),
    icon: 'wifi-off',
    color: '#FF8A80',
  },
  reconnecting: {
    label: t('reconnecting'),
    message: t('tryingToReachEbull'),
    icon: 'wifi-sync',
    color: '#FFEB3B',
  },
  failed: {
    label: t('notConnected'),
    message: t('connectToEbullWifi'),
    icon: 'wifi-alert',
    color: '#FF8A80',
  },
});

const pendingPhases: EBullConnectionPhase[] = [
  'waitingForConfirmation',
  'verifying',
  'reconnecting',
];

export const EBullConnectionCard: React.FC<EBullConnectionCardProps> = ({
  severity,
  state,
  onConnect,
  onDisconnect,
  onEnableAppControl,
}) => {
  const { t } = useLanguage();
  const detail = buildDetails(t)[state.phase];
  const connected = state.phase === 'connected';
  const pending = pendingPhases.includes(state.phase);
  const lastUpdate = state.updatePending || state.lastUpdatedAt == null
    ? t('pending')
    : `${t('sentAt')} ${new Date(state.lastUpdatedAt).toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })}`;

  return (
    <View style={styles.card} accessibilityLabel={`E-Bull: ${detail.label}`}>
      <View style={styles.header}>
        <View>
          <Text style={styles.deviceLabel}>{t('device')}</Text>
          <Text style={styles.deviceName}>{NODE_MCU_CONFIG.deviceName}</Text>
        </View>
        <Icon name={detail.icon} size={28} color={detail.color} />
      </View>

      <Text style={[styles.status, { color: detail.color }]}>{detail.label}</Text>
      <Text style={styles.message}>
        {state.requiresAppControl ? t('appControlNotActive') : detail.message}
      </Text>

      <View style={styles.severityRow}>
        <SeverityValue label={t('leftSideSeverity')} value={severity.left} />
        <SeverityValue label={t('rightSideSeverity')} value={severity.right} />
      </View>
      <Text style={styles.lastUpdate}>{t('lastUpdate')} {lastUpdate}</Text>

      {connected ? (
        <>
        {state.requiresAppControl && (
          <TouchableOpacity
            style={styles.button}
            onPress={onEnableAppControl}
            accessibilityRole="button"
            accessibilityLabel={t('switchToAppControl')}
          >
            <Text style={styles.connectButtonText}>{t('switchToAppControl')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.button, styles.disconnectButton]}
          onPress={onDisconnect}
          accessibilityRole="button"
          accessibilityLabel={t('disconnect')}
        >
          <Text style={styles.disconnectButtonText}>{t('disconnect')}</Text>
        </TouchableOpacity>
        </>
      ) : (
        <TouchableOpacity
          style={[styles.button, pending && styles.disabledButton]}
          disabled={pending}
          onPress={onConnect}
          accessibilityRole="button"
          accessibilityLabel={t('connectToEbull')}
        >
          <Text style={styles.connectButtonText}>
            {state.phase === 'wifiDisabled' ? t('openWifiSettings') : t('connectToEbull')}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const SeverityValue = ({ label, value }: { label: string; value: number }) => {
  const { t } = useLanguage();

  return (
    <View style={styles.severityValue}>
      <Text style={styles.severityLabel}>{label}</Text>
      <Text style={styles.severityNumber}>{`${t('level')} ${value}`}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 16,
    bottom: 18,
    width: 286,
    backgroundColor: 'rgba(9, 26, 20, 0.94)',
    borderColor: 'rgba(129, 199, 132, 0.65)',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    zIndex: 30,
    elevation: 30,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deviceLabel: {
    color: '#B0BEC5',
    fontSize: 10,
    textTransform: 'uppercase',
  },
  deviceName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  status: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '700',
  },
  message: {
    color: '#E0E0E0',
    marginTop: 3,
    fontSize: 11,
    lineHeight: 15,
  },
  severityRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  severityValue: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  severityLabel: {
    color: '#B0BEC5',
    fontSize: 10,
  },
  severityNumber: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  lastUpdate: {
    color: '#CFD8DC',
    fontSize: 10,
    marginTop: 8,
  },
  button: {
    minHeight: 38,
    marginTop: 9,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#43A047',
  },
  disabledButton: {
    backgroundColor: '#546E7A',
  },
  connectButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  disconnectButton: {
    backgroundColor: 'transparent',
    borderColor: '#EF9A9A',
    borderWidth: 1,
  },
  disconnectButtonText: {
    color: '#FFCDD2',
    fontSize: 13,
    fontWeight: '700',
  },
});

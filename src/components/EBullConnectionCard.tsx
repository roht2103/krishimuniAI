import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NODE_MCU_CONFIG, SeverityPair } from '../config/nodeMcuConfig';
import { EBullConnectionPhase, SeverityTransferState } from '../services/SeverityTransferService';

interface EBullConnectionCardProps {
  severity: SeverityPair;
  state: SeverityTransferState;
  onConnect: () => void;
  onDisconnect: () => void;
}

const DETAILS: Record<EBullConnectionPhase, { label: string; message: string; icon: string; color: string }> = {
  disconnected: {
    label: 'Not connected',
    message: 'Connect to the E-Bull Wi-Fi network to control spraying.',
    icon: 'wifi-off',
    color: '#CFD8DC',
  },
  wifiDisabled: {
    label: 'Wi-Fi is off',
    message: 'Turn on Wi-Fi, then connect to E-Bull.',
    icon: 'wifi-off',
    color: '#FFCC80',
  },
  permissionDenied: {
    label: 'Wi-Fi permission needed',
    message: 'Allow nearby Wi-Fi access to connect to E-Bull.',
    icon: 'wifi-alert',
    color: '#FFCC80',
  },
  manualConnection: {
    label: 'Connect phone to E-Bull Wi-Fi',
    message: 'Choose E-Bull-Control in Wi-Fi settings, then tap Connect to E-Bull.',
    icon: 'wifi-cog',
    color: '#FFCC80',
  },
  waitingForConfirmation: {
    label: 'Waiting for Wi-Fi confirmation',
    message: 'This network has no internet. Choose Stay connected if your phone asks.',
    icon: 'wifi-sync',
    color: '#FFEB3B',
  },
  verifying: {
    label: 'Checking E-Bull...',
    message: 'Connecting to the machine. Please wait.',
    icon: 'wifi-sync',
    color: '#FFEB3B',
  },
  connected: {
    label: 'Connected to E-Bull',
    message: 'Latest left and right severity values are being sent.',
    icon: 'wifi-check',
    color: '#69F0AE',
  },
  serverUnreachable: {
    label: 'Unable to communicate with E-Bull',
    message: 'Check that the machine is powered on and try again.',
    icon: 'wifi-alert',
    color: '#FF8A80',
  },
  connectionLost: {
    label: 'Connection lost',
    message: 'Reconnect to E-Bull before spraying.',
    icon: 'wifi-off',
    color: '#FF8A80',
  },
  reconnecting: {
    label: 'Reconnecting...',
    message: 'Trying to reach E-Bull with the latest severity values.',
    icon: 'wifi-sync',
    color: '#FFEB3B',
  },
  failed: {
    label: 'Not connected',
    message: 'Check the E-Bull Wi-Fi network and try again.',
    icon: 'wifi-alert',
    color: '#FF8A80',
  },
};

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
}) => {
  const detail = DETAILS[state.phase];
  const connected = state.phase === 'connected';
  const pending = pendingPhases.includes(state.phase);
  const lastUpdate = state.updatePending || state.lastUpdatedAt == null
    ? 'Pending'
    : `Sent at ${new Date(state.lastUpdatedAt).toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })}`;

  return (
    <View style={styles.card} accessibilityLabel={`E-Bull: ${detail.label}`}>
      <View style={styles.header}>
        <View>
          <Text style={styles.deviceLabel}>Device</Text>
          <Text style={styles.deviceName}>{NODE_MCU_CONFIG.deviceName}</Text>
        </View>
        <Icon name={detail.icon} size={28} color={detail.color} />
      </View>

      <Text style={[styles.status, { color: detail.color }]}>{detail.label}</Text>
      <Text style={styles.message}>{detail.message}</Text>

      <View style={styles.severityRow}>
        <SeverityValue label="Left-side severity" value={severity.left} />
        <SeverityValue label="Right-side severity" value={severity.right} />
      </View>
      <Text style={styles.lastUpdate}>Last update: {lastUpdate}</Text>

      {connected ? (
        <TouchableOpacity
          style={[styles.button, styles.disconnectButton]}
          onPress={onDisconnect}
          accessibilityRole="button"
          accessibilityLabel="Disconnect from E-Bull"
        >
          <Text style={styles.disconnectButtonText}>Disconnect</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={[styles.button, pending && styles.disabledButton]}
          disabled={pending}
          onPress={onConnect}
          accessibilityRole="button"
          accessibilityLabel="Connect to E-Bull"
        >
          <Text style={styles.connectButtonText}>
            {state.phase === 'wifiDisabled' ? 'Open Wi-Fi settings' : 'Connect to E-Bull'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const SeverityValue = ({ label, value }: { label: string; value: number }) => (
  <View style={styles.severityValue}>
    <Text style={styles.severityLabel}>{label}</Text>
    <Text style={styles.severityNumber}>Level {value}</Text>
  </View>
);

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

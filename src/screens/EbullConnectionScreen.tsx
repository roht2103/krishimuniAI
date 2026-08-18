import React, { useEffect, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useBluetooth } from '../bluetooth/BluetoothContext';
import { useLanguage } from '../i18n/LanguageContext';
import { colors } from '../theme/colors';

export const EbullConnectionScreen: React.FC = () => {
  const { t } = useLanguage();
  const {
    status,
    isScanning,
    bluetoothState,
    connectedDeviceName,
    discoveredDevices,
    errorMessage,
    connectionMessage,
    scanForEbull,
    stopScan,
    connectToEbull,
    disconnectEbull,
    enableBluetooth,
    testConnection,
  } = useBluetooth();
  const [testingConnection, setTestingConnection] = useState(false);

  useEffect(() => () => {
    stopScan().catch(() => undefined);
  }, [stopScan]);

  const isBluetoothOff = bluetoothState === 'PoweredOff';
  const isConnected = status === 'CONNECTED';
  const isConnecting = status === 'CONNECTING';

  const localizedError = (message: string | null) => {
    if (message == null) return null;
    if (message === 'Bluetooth is turned off') return t('bluetoothTurnedOff');
    if (message.startsWith('Bluetooth permission')) return t('bluetoothPermissionRequired');
    if (message === 'Bluetooth is not available right now.') return t('bluetoothUnavailable');
    if (message === 'Unable to open Bluetooth settings.') return t('unableToOpenBluetoothSettings');
    if (message === 'Unable to search for the E-Bull.') return t('unableToSearch');
    if (message.startsWith('E-Bull not found')) return t('eBullNotFound');
    if (message === 'E-Bull connection lost') return t('connectionLost');
    return message;
  };

  const localizedConnectionMessage = connectionMessage === 'E-Bull connected successfully'
    ? t('eBullConnectedSuccessfully')
    : connectionMessage === 'E-Bull reconnected'
      ? t('eBullReconnected')
      : connectionMessage;

  const handleScan = async () => {
    await scanForEbull();
  };

  const handleConnect = async (deviceId: string) => {
    const connected = await connectToEbull(deviceId);
    if (connected) {
      Alert.alert(t('eBullConnected'), t('eBullConnectedSuccessfully'));
      return;
    }
    Alert.alert(t('connectionFailed'), t('unableToConnect'));
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    const result = await testConnection();
    setTestingConnection(false);
    Alert.alert(t('connectionTest'), result.ok ? t('connectionGood') : t('connectionTestFailed'));
  };

  const handleEnableBluetooth = async () => {
    await enableBluetooth();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.statusCard}>
          <View style={styles.statusHeader}>
            <View style={[styles.statusIcon, isConnected ? styles.statusIconConnected : styles.statusIconDisconnected]}>
              <Icon name="bluetooth" size={28} color={isConnected ? '#2E7D32' : '#A36B00'} />
            </View>
            <View style={styles.statusTitleGroup}>
              <Text style={styles.cardTitle}>{t('eBullStatus')}</Text>
              <Text style={[styles.statusValue, isConnected ? styles.statusConnected : isConnecting ? styles.statusConnecting : styles.statusDisconnected]}>
                {isConnected ? t('connected') : isConnecting ? t('connecting') : t('disconnected')}
              </Text>
            </View>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{t('deviceName')}</Text>
            <Text style={styles.detailValue}>{connectedDeviceName ?? t('notConnected')}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{t('connectionStatus')}</Text>
            <Text style={styles.detailValue}>{isConnected ? t('connectionGood') : t('notConnected')}</Text>
          </View>
        </View>

        {isBluetoothOff && (
          <View style={styles.noticeCard}>
            <Icon name="bluetooth-off" size={22} color="#B3261E" />
            <View style={styles.noticeTextGroup}>
              <Text style={styles.noticeTitle}>{t('bluetoothTurnedOff')}</Text>
              <Text style={styles.noticeText}>{t('turnOnBluetoothMessage')}</Text>
            </View>
            <TouchableOpacity style={styles.smallButton} onPress={handleEnableBluetooth}>
              <Text style={styles.smallButtonText}>{t('turnOnBluetooth')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {errorMessage != null && !isBluetoothOff && (
          <View style={styles.errorCard}>
            <Icon name="information-outline" size={21} color="#B3261E" />
            <Text style={styles.errorText}>{localizedError(errorMessage)}</Text>
          </View>
        )}

        {connectionMessage != null && isConnected && (
          <View style={styles.successCard}>
            <Icon name="check-circle" size={21} color="#2E7D32" />
            <Text style={styles.successText}>{localizedConnectionMessage}</Text>
          </View>
        )}

        <TouchableOpacity
          style={[styles.mainButton, isConnected && styles.disconnectButton]}
          disabled={isConnecting || isScanning}
          onPress={isConnected ? () => { disconnectEbull().catch(() => undefined); } : handleScan}
          activeOpacity={0.8}
        >
          {/* <Icon name={isConnected ? 'bluetooth-off' : 'bluetooth-searching'} size={22} color="#FFFFFF" /> */}
          <Text style={styles.mainButtonText}>
            {isConnected ? t('disconnectEbull') : isScanning ? t('scanning') : t('scanForEbull')}
          </Text>
        </TouchableOpacity>

        {isConnected && (
          <>
            <TouchableOpacity style={styles.secondaryButton} onPress={handleTestConnection} disabled={testingConnection}>
              <Icon name="pulse" size={19} color={colors.primary} />
              <Text style={styles.secondaryButtonText}>{testingConnection ? t('testing') : t('testConnection')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.changeButton} onPress={() => { disconnectEbull(true).catch(() => undefined); }}>
              <Text style={styles.changeButtonText}>{t('changeEbull')}</Text>
            </TouchableOpacity>
          </>
        )}

        {!isConnected && discoveredDevices.length > 0 && (
          <View style={styles.devicesSection}>
            <Text style={styles.sectionTitle}>{t('availableEbullDevices')}</Text>
            {discoveredDevices.map(device => (
              <View style={styles.deviceRow} key={device.id}>
                <View style={styles.deviceIdentity}>
                  <Icon name="circle" size={12} color="#2E7D32" />
                  <View>
                    <Text style={styles.deviceName}>{device.name}</Text>
                    <Text style={styles.nearbyText}>{t('nearby')}</Text>
                  </View>
                </View>
                <TouchableOpacity style={styles.connectButton} onPress={() => { handleConnect(device.id).catch(() => undefined); }} disabled={isConnecting}>
                  <Text style={styles.connectButtonText}>{t('connect')}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F7FAF7' },
  content: { padding: 20, paddingBottom: 36 },
  statusCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20, elevation: 2, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  statusHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  statusIcon: { width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center' },
  statusIconConnected: { backgroundColor: '#E8F5E9' },
  statusIconDisconnected: { backgroundColor: '#FFF8E1' },
  statusTitleGroup: { marginLeft: 14 },
  cardTitle: { color: '#263238', fontSize: 19, fontWeight: '800' },
  statusValue: { marginTop: 3, fontSize: 15, fontWeight: '700' },
  statusConnected: { color: '#2E7D32' },
  statusConnecting: { color: '#A36B00' },
  statusDisconnected: { color: '#B3261E' },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E0E6E1', paddingTop: 12, marginTop: 12 },
  detailLabel: { color: '#607D68', fontSize: 14 },
  detailValue: { color: '#263238', fontSize: 14, fontWeight: '700', maxWidth: '55%', textAlign: 'right' },
  noticeCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF1F0', borderRadius: 14, padding: 14, marginTop: 16 },
  noticeTextGroup: { flex: 1, marginHorizontal: 10 },
  noticeTitle: { color: '#B3261E', fontSize: 14, fontWeight: '800' },
  noticeText: { color: '#6D302D', fontSize: 12, marginTop: 3 },
  smallButton: { backgroundColor: '#B3261E', borderRadius: 18, paddingHorizontal: 11, paddingVertical: 9 },
  smallButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  errorCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF1F0', borderRadius: 12, padding: 12, marginTop: 16 },
  errorText: { flex: 1, color: '#8A2520', fontSize: 13, marginLeft: 8 },
  successCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#E8F5E9', borderRadius: 12, padding: 12, marginTop: 16 },
  successText: { flex: 1, color: '#2E7D32', fontSize: 13, marginLeft: 8, fontWeight: '700' },
  mainButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, backgroundColor: colors.primary, borderRadius: 28, minHeight: 54, marginTop: 22 },
  disconnectButton: { backgroundColor: '#C62828' },
  mainButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  secondaryButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.primary, borderRadius: 24, minHeight: 46, marginTop: 12 },
  secondaryButtonText: { color: colors.primary, fontSize: 14, fontWeight: '800' },
  changeButton: { alignItems: 'center', padding: 14 },
  changeButtonText: { color: '#607D68', fontSize: 13, fontWeight: '700' },
  devicesSection: { marginTop: 28 },
  sectionTitle: { color: '#263238', fontSize: 18, fontWeight: '800', marginBottom: 10 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginTop: 9, elevation: 1 },
  deviceIdentity: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  deviceName: { color: '#263238', fontSize: 15, fontWeight: '800' },
  nearbyText: { color: '#607D68', fontSize: 12, marginTop: 2 },
  connectButton: { backgroundColor: colors.primary, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 9 },
  connectButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
});

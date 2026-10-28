import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NODE_MCU_CONFIG, normalizePumpPressure } from '../config/nodeMcuConfig';
import { TranslationKey, useLanguage } from '../i18n/LanguageContext';
import { useManualPumpControl } from '../hooks/useManualPumpControl';
import { EBullConnectionPhase } from '../services/EBullConnectionService';
import { PumpReportedState } from '../services/ManualPumpService';
import { colors } from '../theme/colors';

const connectionMessage = (phase: EBullConnectionPhase, manualModeReady: boolean, t: (key: TranslationKey) => string): string => {
  if (manualModeReady) return t('connectedToEbullReady');
  switch (phase) {
    case 'wifiDisabled': return t('turnOnWifiThenConnect');
    case 'permissionDenied': return t('allowNearbyWifiAccess');
    case 'manualConnection': return t('chooseEbullControlInWifi');
    case 'waitingForConfirmation': return t('networkHasNoInternet');
    case 'verifying': return t('checkingEbull');
    case 'serverUnreachable': return t('connectToEbullWifi');
    case 'connectionLost': return t('connectionLost');
    case 'reconnecting': return t('reconnecting');
    case 'failed': return t('connectToEbullWifi');
    default: return t('connectToEbull');
  }
};

export const ManualPumpControlScreen = () => {
  const { t } = useLanguage();
  const [selectedPressure, setSelectedPressure] = useState(0);
  const { state, connect, disconnect, enableAppControl, applyPressure, stopPump } = useManualPumpControl();
  const requestAppControl = useCallback(() => {
    Alert.alert(t('appControlRequiredTitle'), t('appControlRequiredMessage'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('switchToAppControl'), onPress: () => { void enableAppControl(); } },
    ]);
  }, [enableAppControl, t]);
  useEffect(() => {
    if (!state.requiresAppControl) return;
    requestAppControl();
  }, [requestAppControl, state.requiresAppControl]);
  useEffect(() => {
    if (state.manualModeReady) {
      setSelectedPressure(state.appliedPressure ?? 0);
    }
  }, [state.manualModeReady, state.appliedPressure]);
  const controlsEnabled = state.manualModeReady && !state.commandPending;
  const controlsEnabledRef = useRef(false);
  const sliderRef = useRef<View | null>(null);
  const trackWidthRef = useRef(0);
  const trackLeftRef = useRef(0);
  controlsEnabledRef.current = controlsEnabled;
  const pumpPresentation: Record<PumpReportedState, { label: string; color: string; icon: string }> = {
    off: { label: t('pumpOff'), color: '#2E7D32', icon: 'pump-off' },
    on: { label: t('pumpOnCommanded'), color: '#D84315', icon: 'pump' },
    updating: { label: t('updatingPumpState'), color: '#EF6C00', icon: 'sync' },
    unknown: { label: t('pumpStateUnknown'), color: '#616161', icon: 'help-circle-outline' },
  };
  const status = pumpPresentation[state.pumpState];

  const setPressureFromTouch = (pageX: number) => {
    if (!controlsEnabledRef.current || trackWidthRef.current <= 0) return;
    const positionX = pageX - trackLeftRef.current;
    setSelectedPressure(normalizePumpPressure((positionX / trackWidthRef.current) * 100));
  };

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => controlsEnabledRef.current,
    onMoveShouldSetPanResponder: () => controlsEnabledRef.current,
    onPanResponderGrant: (_event, gestureState) => setPressureFromTouch(gestureState.x0),
    onPanResponderMove: (_event, gestureState) => setPressureFromTouch(gestureState.moveX),
  })).current;

  const onTrackLayout = (_event: LayoutChangeEvent) => {
    sliderRef.current?.measureInWindow((x, _y, width) => {
      trackLeftRef.current = x;
      trackWidthRef.current = width;
    });
  };
  // Stop remains available while a nonzero Apply is awaiting acknowledgement.
  // Once Stop itself is pending, it is disabled to prevent duplicate commands.
  const stopEnabled = state.manualModeReady
    && state.pendingPressure !== 0
    && (selectedPressure > 0 || (state.appliedPressure ?? 0) > 0 || state.commandPending);
  const statusTime = state.lastUpdatedAt == null
    ? t('noConfirmedPumpCommand')
    : `${t('confirmedAt')} ${new Date(state.lastUpdatedAt).toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })}`;
  const statusDetail = state.error
    ?? (state.pumpState === 'on'
      ? `${statusTime} ${t('controllerOutputOn')}`
      : statusTime);

  const connectionAction = state.manualModeReady
    ? disconnect
    : state.requiresAppControl
      ? requestAppControl
      : connect;
  const connectionActionText = state.manualModeReady
    ? t('disconnect')
    : state.requiresAppControl
      ? t('switchToAppControl')
      : t('connectToEbull');

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.connectionCard}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.eyebrow}>{t('deviceLabel')}</Text>
              <Text style={styles.deviceName}>{NODE_MCU_CONFIG.deviceName}</Text>
            </View>
            <Icon
              name={state.manualModeReady ? 'wifi-check' : 'wifi-alert'}
              size={34}
              color={state.manualModeReady ? '#2E7D32' : '#EF6C00'}
            />
          </View>
          <Text style={[styles.connectionStatus, state.manualModeReady && styles.connectedText]}>
            {state.manualModeReady ? t('connectedToEbull') : t('ebullNotVerified')}
          </Text>
          <Text style={styles.connectionMessage}>{connectionMessage(state.connectionPhase, state.manualModeReady, t)}</Text>
          <TouchableOpacity
            onPress={connectionAction}
            disabled={state.commandPending || state.connectionPhase === 'verifying'}
            style={[styles.connectionButton, state.manualModeReady && styles.disconnectButton,
              (state.commandPending || state.connectionPhase === 'verifying') && styles.disabledButton]}
          >
            <Text style={[styles.connectionButtonText, state.manualModeReady && styles.disconnectButtonText]}>
              {connectionActionText}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.statusCard, { borderColor: status.color }]}> 
          <Icon name={status.icon} size={30} color={status.color} />
          <View style={styles.statusTextWrap}>
            <Text style={[styles.pumpStatus, { color: status.color }]}>{status.label}</Text>
            <Text style={styles.statusDetail}>{statusDetail}</Text>
          </View>
          {state.commandPending && <ActivityIndicator color={status.color} />}
        </View>

        <View style={[styles.controlCard, !controlsEnabled && styles.controlCardDisabled]}>
          <Text style={styles.sectionTitle}>{t('manualPumpLevel')}</Text>
          <Text style={styles.percentage}>{selectedPressure}%</Text>
          <Text style={styles.helper}>{t('moveSliderToChooseLevel')}</Text>

          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t('manualPumpLevel')}
            accessibilityValue={{ min: 0, max: 100, now: selectedPressure, text: `${selectedPressure}%` }}
            ref={sliderRef}
            style={[styles.sliderTouchArea, !controlsEnabled && styles.sliderDisabled]}
            onLayout={onTrackLayout}
            {...panResponder.panHandlers}
          >
            <View pointerEvents="none" style={styles.sliderTrack} />
            <View pointerEvents="none" style={[styles.sliderFill, { width: `${selectedPressure}%` }]} />
            <View pointerEvents="none" style={[styles.sliderThumb, { left: `${selectedPressure}%` }]} />
          </View>
          <View style={styles.sliderLabels}>
            <Text style={styles.sliderLabel}>0% — {t('off')}</Text>
            <Text style={styles.sliderLabel}>50%</Text>
            <Text style={styles.sliderLabel}>100% — {t('max')}</Text>
          </View>

          {!controlsEnabled && <Text style={styles.disabledHint}>{t('verifyConnectionBeforeSelecting')}</Text>}

          <TouchableOpacity
            disabled={!controlsEnabled || selectedPressure === 0}
            onPress={() => applyPressure(selectedPressure)}
            style={[styles.applyButton, (!controlsEnabled || selectedPressure === 0) && styles.disabledButton]}
          >
            {state.commandPending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.actionText}>{t('applyPressure')}</Text>}
          </TouchableOpacity>
          <TouchableOpacity
            disabled={!stopEnabled}
            onPress={() => {
              setSelectedPressure(0);
              stopPump();
            }}
            style={[styles.stopButton, !stopEnabled && styles.disabledStopButton]}
          >
            <Icon name="stop-circle-outline" size={22} color={stopEnabled ? '#C62828' : '#9E9E9E'} />
            <Text style={[styles.stopText, !stopEnabled && styles.disabledStopText]}>{t('stopPump')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.cardBackground },
  container: { flex: 1, padding: 16, gap: 14 },
  connectionCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, elevation: 3, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 5 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { color: colors.subText, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  deviceName: { color: colors.text, fontSize: 23, fontWeight: '800', marginTop: 2 },
  connectionStatus: { color: '#C62828', fontSize: 16, fontWeight: '800', marginTop: 12 },
  connectedText: { color: '#2E7D32' },
  connectionMessage: { color: colors.subText, fontSize: 13, lineHeight: 19, marginTop: 4 },
  connectionButton: { marginTop: 14, minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  disconnectButton: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#C62828' },
  connectionButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  disconnectButtonText: { color: '#C62828' },
  statusCard: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1.5, padding: 14, flexDirection: 'row', gap: 11, alignItems: 'center' },
  statusTextWrap: { flex: 1 },
  pumpStatus: { fontSize: 17, fontWeight: '800' },
  statusDetail: { color: colors.subText, fontSize: 12, lineHeight: 17, marginTop: 2 },
  controlCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, elevation: 3, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 5 },
  controlCardDisabled: { opacity: 0.72 },
  sectionTitle: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  percentage: { color: colors.primary, fontSize: 54, fontWeight: '900', textAlign: 'center', marginTop: 14 },
  helper: { color: colors.subText, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  sliderTouchArea: { height: 62, marginTop: 28, justifyContent: 'center' },
  sliderDisabled: { opacity: 0.5 },
  sliderTrack: { height: 10, borderRadius: 5, backgroundColor: '#D7E6D8' },
  sliderFill: { position: 'absolute', left: 0, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  sliderThumb: { position: 'absolute', width: 28, height: 28, marginLeft: -14, borderRadius: 14, backgroundColor: colors.primary, borderWidth: 3, borderColor: '#FFFFFF', elevation: 4 },
  sliderLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -7 },
  sliderLabel: { color: colors.subText, fontSize: 11, fontWeight: '700' },
  disabledHint: { color: '#C62828', fontSize: 12, lineHeight: 17, marginTop: 22, textAlign: 'center' },
  applyButton: { marginTop: 28, minHeight: 52, borderRadius: 12, backgroundColor: colors.primary, justifyContent: 'center', alignItems: 'center' },
  actionText: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  stopButton: { marginTop: 12, minHeight: 50, borderWidth: 1.5, borderColor: '#C62828', borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  stopText: { color: '#C62828', fontSize: 17, fontWeight: '900' },
  disabledButton: { backgroundColor: '#9E9E9E', borderColor: '#9E9E9E' },
  disabledStopButton: { borderColor: '#BDBDBD' },
  disabledStopText: { color: '#9E9E9E' },
});

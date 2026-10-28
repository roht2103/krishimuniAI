import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, SafeAreaView, Alert, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { FeatureCard } from '../components/FeatureCard';
import { LanguageToggle } from '../components/LanguageToggle';
import { colors } from '../theme/colors';
import { useLanguage } from '../i18n/LanguageContext';
import { CropId } from '../constants/crops';
import { preloadTfliteModel } from '../hooks/useTFLiteDetector';
import { EBullConnectionPhase, EBullConnectionService, EBullConnectionState, getEBullConnectionService } from '../services/EBullConnectionService';
import { getPumpControlModeService } from '../services/PumpControlModeService';
import { PumpControlSource } from '../config/nodeMcuConfig';

export const HomeScreen = ({ navigation }: any) => {
  const { t } = useLanguage();
  const [connection, setConnection] = useState<EBullConnectionState>(() => getEBullConnectionService().getState());
  const [controlSource, setControlSource] = useState<PumpControlSource>('potentiometer');
  const [modeChangePending, setModeChangePending] = useState(false);
  const ebullConnection: EBullConnectionService = getEBullConnectionService();
  const controlModeService = getPumpControlModeService();

  const refreshControlSource = useCallback(async () => {
    if (ebullConnection.getState().phase !== 'connected') return;
    try {
      setControlSource(await controlModeService.getSource());
    } catch (error) {
      Alert.alert(t('error'), error instanceof Error ? error.message : t('modeChangeFailed'));
    }
  }, [controlModeService, ebullConnection, t]);

  useEffect(() => ebullConnection.subscribe(setConnection), [ebullConnection]);
  useEffect(() => {
    if (connection.phase === 'connected') void refreshControlSource();
  }, [connection.phase, connection.verifiedAt, refreshControlSource]);
  useFocusEffect(useCallback(() => {
    void refreshControlSource();
  }, [refreshControlSource]));

  const handleConnectionPress = () => {
    if (connection.phase === 'connected') {
      void ebullConnection.disconnect();
    } else {
      void ebullConnection.connect();
    }
  };

  const handleControlSourceSelect = async (source: PumpControlSource) => {
    if (connection.phase !== 'connected' || modeChangePending || source === controlSource) return;
    setModeChangePending(true);
    try {
      await controlModeService.selectSource(source);
      setControlSource(source);
    } catch (error) {
      Alert.alert(t('error'), error instanceof Error ? error.message : t('modeChangeFailed'));
    } finally {
      setModeChangePending(false);
    }
  };

  const connectionBusy = ['waitingForConfirmation', 'verifying', 'reconnecting'].includes(connection.phase);
  const connectionLabel = getConnectionLabel(connection.phase, t);

  const selectCropAndNavigate = (screenName: string) => {
    const navigateWithCrop = (crop: CropId) => {
      navigation.navigate(screenName, { crop });
    };

    Alert.alert(
      t('selectCropTitle'),
      t('selectCropMessage'),
      [
        { text: t('tomato'), onPress: () => navigateWithCrop('tomato') },
        { text: t('banana'), onPress: () => navigateWithCrop('banana') },
        { text: t('cancel'), style: 'cancel' },
      ],
    );
  };

  const openTomatoLiveDetection = () => {
    const crop: CropId = 'tomato';
    preloadTfliteModel(crop).catch(() => undefined);
    navigation.navigate('LiveDetection', { crop });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.languageRow}>
          <LanguageToggle />
        </View>
        {/* Header Section */}
        <View style={styles.header}>
          <Text style={styles.title}>KrishimuniAI</Text>
          <Text style={styles.subtitle}>{t('appSubtitle')}</Text>
          <View style={styles.modeSelector}>
            <Text style={styles.modeHeading}>{t('controlMode')}</Text>
            <View style={styles.connectionStatusRow}>
              <Icon
                name={connection.phase === 'connected' ? 'check-circle' : 'wifi-alert'}
                size={20}
                color={connection.phase === 'connected' ? '#2E7D32' : colors.subText}
              />
              <Text style={styles.connectionStatusText}>{connectionLabel}</Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={handleConnectionPress}
              disabled={connectionBusy}
              style={[styles.edgeButton, connection.phase === 'connected' && styles.edgeButtonConnected, connectionBusy && styles.disabledButton]}
            >
              {connectionBusy
                ? <ActivityIndicator color="#FFFFFF" />
                : <Text style={styles.edgeButtonText}>
                    {connection.phase === 'connected' ? t('disconnectEdgeDevice') : t('connectEdgeDevice')}
                  </Text>}
            </TouchableOpacity>
            <View style={styles.modeOptions}>
              <TouchableOpacity
                accessibilityRole="radio"
                accessibilityState={{ checked: controlSource === 'potentiometer', disabled: connection.phase !== 'connected' || modeChangePending }}
                disabled={connection.phase !== 'connected' || modeChangePending}
                onPress={() => void handleControlSourceSelect('potentiometer')}
                style={[styles.modeOption, controlSource === 'potentiometer' && styles.modeOptionSelected,
                  (connection.phase !== 'connected' || modeChangePending) && styles.modeOptionDisabled]}
              >
                <Text style={[styles.modeOptionText, controlSource === 'potentiometer' && styles.modeOptionTextSelected]}>
                  {t('potentiometerControl')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="radio"
                accessibilityState={{ checked: controlSource === 'app', disabled: connection.phase !== 'connected' || modeChangePending }}
                disabled={connection.phase !== 'connected' || modeChangePending}
                onPress={() => void handleControlSourceSelect('app')}
                style={[styles.modeOption, controlSource === 'app' && styles.modeOptionSelected,
                  (connection.phase !== 'connected' || modeChangePending) && styles.modeOptionDisabled]}
              >
                <Text style={[styles.modeOptionText, controlSource === 'app' && styles.modeOptionTextSelected]}>
                  {t('appControl')}
                </Text>
              </TouchableOpacity>
            </View>
            {connection.phase !== 'connected' && (
              <Text style={styles.modeHint}>{t('connectionRequiredForMode')}</Text>
            )}
            {modeChangePending && <ActivityIndicator style={styles.modeSpinner} color={colors.primary} />}
          </View>
        </View>

        {/* Feature Cards */}
        <FeatureCard
          title={t('diseaseDetection')}
          description={t('diseaseDescription')}
          iconName="camera"
          buttonText={t('startDetection')}
          onPress={() => selectCropAndNavigate('ImageDetection')}
        />

        <FeatureCard
          title={t('liveEBullDetection')}
          description={t('liveDescription')}
          iconName="tractor"
          buttonText={t('startLiveDetection')}
          onPress={openTomatoLiveDetection}
        />

        <FeatureCard
          title={t('manualPumpControl')}
          description={t('manualPumpControlDescription')}
          iconName="pump"
          buttonText={t('openManualControl')}
          onPress={() => navigation.navigate('ManualPumpControl')}
        />

        {/* Footer Section */}
        <View style={styles.footer}>
          <Text style={styles.versionText}>{t('version')}</Text>
          <Text style={styles.poweredByText}>{t('poweredBy')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const getConnectionLabel = (phase: EBullConnectionPhase, t: (key: import('../i18n/LanguageContext').TranslationKey) => string) => {
  switch (phase) {
    case 'connected': return t('edgeDeviceConnected');
    case 'disconnected': return t('edgeDeviceNotConnected');
    case 'wifiDisabled': return t('wifiIsOff');
    case 'permissionDenied': return t('wifiPermissionNeeded');
    case 'manualConnection': return t('connectPhoneToEbullWifi');
    case 'waitingForConfirmation': return t('waitingForWifiConfirmation');
    case 'verifying': return t('checkingEbull');
    case 'serverUnreachable': return t('unableToCommunicateWithEbull');
    case 'connectionLost': return t('connectionLost');
    case 'reconnecting': return t('reconnecting');
    case 'failed': return t('notConnected');
  }
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.cardBackground,
  },
  container: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  languageRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 40,
  },
  header: {
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 20,
    paddingHorizontal: 16,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: colors.primary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: colors.subText,
    textAlign: 'center',
    marginBottom: 24,
  },
  modeSelector: {
    width: '100%',
    borderRadius: 16,
    padding: 16,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  modeHeading: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 10,
  },
  connectionStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  connectionStatusText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  edgeButton: {
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
  },
  edgeButtonConnected: {
    backgroundColor: '#B3261E',
  },
  edgeButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.65,
  },
  modeOptions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  modeOption: {
    flex: 1,
    minHeight: 52,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.subText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeOptionSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.accent + '33',
  },
  modeOptionDisabled: {
    opacity: 0.45,
  },
  modeOptionText: {
    color: colors.subText,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  modeOptionTextSelected: {
    color: colors.primary,
    fontWeight: '800',
  },
  modeHint: {
    marginTop: 9,
    color: colors.subText,
    textAlign: 'center',
    fontSize: 12,
  },
  modeSpinner: {
    marginTop: 8,
  },
  footer: {
    marginTop: 'auto',
    paddingTop: 30,
    alignItems: 'center',
  },
  versionText: {
    fontSize: 14,
    color: colors.subText,
    marginBottom: 4,
  },
  poweredByText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
});

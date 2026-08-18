import React from 'react';
import { View, Text, StyleSheet, ScrollView, SafeAreaView, Alert } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { FeatureCard } from '../components/FeatureCard';
import { LanguageToggle } from '../components/LanguageToggle';
import { colors } from '../theme/colors';
import { useLanguage } from '../i18n/LanguageContext';
import { CropId } from '../constants/crops';
import { preloadTfliteModel } from '../hooks/useTFLiteDetector';
import { BluetoothStatusButton } from '../components/BluetoothStatusButton';

export const HomeScreen = ({ navigation }: any) => {
  const { t } = useLanguage();

  const selectCropAndNavigate = (screenName: string) => {
    const navigateWithCrop = (crop: CropId) => {
      // Begin loading as soon as the farmer picks a crop. The live screen
      // shares this promise, so navigation and model loading happen in
      // parallel instead of making the farmer wait after the camera opens.
      if (screenName === 'LiveDetection') {
        preloadTfliteModel(crop).catch(() => undefined);
      }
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

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.languageRow}>
          <BluetoothStatusButton onPress={() => navigation.navigate('EbullConnection')} />
          <LanguageToggle />
        </View>
        {/* Header Section */}
        <View style={styles.header}>
          <Text style={styles.title}>KrishimuniAI</Text>
          <Text style={styles.subtitle}>{t('appSubtitle')}</Text>
          <View style={styles.illustrationContainer}>
            <Icon name="sprout" size={80} color={colors.primary} />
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
          onPress={() => selectCropAndNavigate('LiveDetection')}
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
  illustrationContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.accent + '33', // 20% opacity accent color
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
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

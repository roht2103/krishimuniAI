import React from 'react';
import { View, Text, StyleSheet, ScrollView, SafeAreaView } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { FeatureCard } from '../components/FeatureCard';
import { LanguageToggle } from '../components/LanguageToggle';
import { colors } from '../theme/colors';
import { useLanguage } from '../i18n/LanguageContext';

export const HomeScreen = ({ navigation }: any) => {
  const { t } = useLanguage();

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
          onPress={() => navigation.navigate('ImageDetection')}
        />

        <FeatureCard
          title={t('liveEBullDetection')}
          description={t('liveDescription')}
          iconName="tractor"
          buttonText={t('startLiveDetection')}
          onPress={() => navigation.navigate('LiveDetection')}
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
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 40,
  },
  header: {
    alignItems: 'center',
    paddingTop: 40,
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

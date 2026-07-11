import React from 'react';
import { View, Text, StyleSheet, ScrollView, SafeAreaView } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { FeatureCard } from '../components/FeatureCard';
import { colors } from '../theme/colors';

export const HomeScreen = ({ navigation }: any) => {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header Section */}
        <View style={styles.header}>
          <Text style={styles.title}>KrishigatiAI</Text>
          <Text style={styles.subtitle}>AI Powered Tomato Disease Detection</Text>
          
          <View style={styles.illustrationContainer}>
            <Icon name="sprout" size={80} color={colors.primary} />
          </View>
        </View>

        {/* Feature Cards */}
        <FeatureCard
          title="Disease Detection"
          description="Capture or upload a tomato leaf image to detect diseases."
          iconName="camera"
          buttonText="Start Detection"
          onPress={() => navigation.navigate('ImageDetection')}
        />

        <FeatureCard
          title="Live E-Bull Detection"
          description="Real-time disease and severity detection while mounted on the E-Bull."
          iconName="tractor"
          buttonText="Start Live Detection"
          onPress={() => navigation.navigate('LiveDetection')}
        />

        {/* Footer Section */}
        <View style={styles.footer}>
          <Text style={styles.versionText}>Version 1.0</Text>
          <Text style={styles.poweredByText}>Powered by KrishigatiAI</Text>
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

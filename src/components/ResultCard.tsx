import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import { Detection } from '../models/Detection';
import { useLanguage } from '../i18n/LanguageContext';
import { FrameSeverity } from '../utils/severityEstimation';

interface ResultCardProps {
  detections: Detection[];
  inferenceTime: number;
  hasAttempted: boolean;
  severity?: FrameSeverity | null;
}

export const ResultCard: React.FC<ResultCardProps> = ({ detections, inferenceTime, hasAttempted, severity }) => {
  const { t, diseaseName } = useLanguage();

  if (!hasAttempted) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('detectionResult')}</Text>
        <Text style={styles.noDetectionText}>{t('noDetectionPerformed')}</Text>
      </View>
    );
  }

  // Group detections by class to calculate average confidence or just list them
  // For simplicity and matching requirements, we list top unique detected diseases.
  const uniqueClasses = Array.from(new Set(detections.map(d => d.className)));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('detectionResult')}</Text>
      
      <View style={styles.resultsContainer}>
        {/* Dynamic Detected Diseases List */}
        <Text style={styles.sectionHeader}>{t('detectedDiseases')}</Text>
        {uniqueClasses.length > 0 ? (
          uniqueClasses.map((className, idx) => {
            // Find highest confidence for this class
            const bestConf = Math.max(...detections.filter(d => d.className === className).map(d => d.confidence));
            return <ResultRow key={idx} label={diseaseName(className)} value={`${(bestConf * 100).toFixed(1)}%`} />;
          })
        ) : (
          <ResultRow label={t('healthyNoDisease')} value={t('na')} />
        )}
        
        <View style={styles.divider} />

        {severity != null && (
          <>
            <ResultRow label={t('severity')} value={severity.severity} />
            <ResultRow label={t('dosage')} value={`${severity.dosagePct}%`} />
            <ResultRow label={t('healthy')} value={`${severity.healthyLeaves}`} />
            <ResultRow label={t('infected')} value={`${severity.infectedLeaves}`} />
            <View style={styles.divider} />
          </>
        )}
        
        {/* Static Metrics */}
        <ResultRow label={t('inferenceTime')} value={`${inferenceTime} ms`} />
        <ResultRow label={t('totalDetections')} value={`${detections.length}`} />
      </View>
    </View>
  );
};

const ResultRow = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.row}>
    <Text style={styles.label}>{label}</Text>
    <Text style={styles.value}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderRadius: 16,
    padding: 20,
    marginTop: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.primary,
    marginBottom: 8,
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.subText,
    marginTop: 8,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  noDetectionText: {
    fontSize: 16,
    color: colors.subText,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 10,
  },
  resultsContainer: {
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  label: {
    fontSize: 16,
    color: colors.subText,
  },
  value: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  divider: {
    height: 1,
    backgroundColor: '#E0E0E0',
    marginVertical: 12,
  },
});

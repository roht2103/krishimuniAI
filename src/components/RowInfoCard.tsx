import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useLanguage } from '../i18n/LanguageContext';

interface RowInfoCardProps {
  title: string;
  disease: string;
  confidence: string;
  severity: string;
  dosage: string;
  healthyLeaves: number;
  infectedLeaves: number;
  position: 'left' | 'right';
}

export const RowInfoCard: React.FC<RowInfoCardProps> = ({
  title,
  disease,
  confidence,
  severity,
  dosage,
  healthyLeaves,
  infectedLeaves,
  position
}) => {
  const { t } = useLanguage();

  return (
    <View style={[styles.container, position === 'left' ? styles.leftPosition : styles.rightPosition]}>
      <Text style={styles.title}>{title}</Text>
      
      <View style={styles.row}>
        <Text style={styles.label}>{t('disease')}</Text>
        <Text style={[styles.value, styles.diseaseText]}>{disease}</Text>
      </View>
      
      <View style={styles.row}>
        <Text style={styles.label}>{t('confidence')}</Text>
        <Text style={styles.value}>{confidence}</Text>
      </View>
      
      <View style={styles.row}>
        <Text style={styles.label}>{t('severity')}</Text>
        <Text style={[styles.value, getSeverityColor(severity)]}>{severity}</Text>
      </View>
      
      <View style={styles.row}>
        <Text style={styles.label}>{t('dosage')}</Text>
        <Text style={styles.value}>{dosage}</Text>
      </View>
      
      <View style={styles.divider} />
      
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{healthyLeaves}</Text>
          <Text style={styles.statLabel}>{t('healthy')}</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{infectedLeaves}</Text>
          <Text style={styles.statLabel}>{t('infected')}</Text>
        </View>
      </View>
    </View>
  );
};

const getSeverityColor = (severity: string) => {
  switch (severity.toLowerCase()) {
    case 'severe': return { color: '#F44336' };
    case 'moderate': return { color: '#FF9800' };
    case 'mild': return { color: '#4CAF50' };
    default: return { color: '#FFFFFF' };
  }
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: '20%',
    width: 200,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(76, 175, 80, 0.3)',
    zIndex: 10,
  },
  leftPosition: {
    left: 20,
  },
  rightPosition: {
    right: 20,
  },
  title: {
    color: '#4CAF50',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    color: '#B0BEC5',
    fontSize: 12,
  },
  value: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 'bold',
  },
  diseaseText: {
    color: '#FFEB3B', // Yellow for visibility
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginVertical: 12,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statBox: {
    alignItems: 'center',
    flex: 1,
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  statLabel: {
    color: '#B0BEC5',
    fontSize: 10,
    marginTop: 2,
  },
});

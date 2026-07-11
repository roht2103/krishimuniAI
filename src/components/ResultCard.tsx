import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';

interface ResultCardProps {
  hasDetection: boolean;
}

export const ResultCard: React.FC<ResultCardProps> = ({ hasDetection }) => {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Detection Result</Text>
      
      {!hasDetection ? (
        <Text style={styles.noDetectionText}>No detection performed</Text>
      ) : (
        <View style={styles.resultsContainer}>
          <ResultRow label="Disease" value="--" />
          <ResultRow label="Confidence" value="--" />
          <ResultRow label="Inference Time" value="--" />
          <ResultRow label="Severity" value="--" />
          <ResultRow label="Dosage" value="--" />
        </View>
      )}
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
    marginBottom: 16,
  },
  noDetectionText: {
    fontSize: 16,
    color: colors.subText,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 10,
  },
  resultsContainer: {
    marginTop: 8,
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
});

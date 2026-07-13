import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export const BottomInfoPanel: React.FC = () => {
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <InfoBlock title="Disease" value="--" />
        <InfoBlock title="Confidence" value="--" />
        <InfoBlock title="Severity" value="--" />
      </View>
      
      <View style={styles.divider} />
      
      <View style={styles.row}>
        <InfoBlock title="Dosage" value="--" />
        <InfoBlock title="Healthy Leaves" value="--" />
        <InfoBlock title="Infected Leaves" value="--" />
      </View>
    </View>
  );
};

const InfoBlock = ({ title, value }: { title: string; value: string }) => (
  <View style={styles.blockContainer}>
    <Text style={styles.title}>{title}</Text>
    <Text style={styles.value}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    paddingBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  blockContainer: {
    flex: 1,
    alignItems: 'center',
  },
  title: {
    fontSize: 12,
    color: '#757575',
    marginBottom: 4,
    textAlign: 'center',
  },
  value: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#212121',
    textAlign: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: '#E0E0E0',
    marginVertical: 8,
  },
});

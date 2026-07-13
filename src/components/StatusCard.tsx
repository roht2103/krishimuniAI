import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

interface StatusCardProps {
  cameraReady: boolean;
  isDetecting: boolean;
}

export const StatusCard: React.FC<StatusCardProps> = ({ cameraReady, isDetecting }) => {
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <StatusItem 
          icon="camera" 
          label="Camera" 
          value={cameraReady ? "Ready" : "Not Ready"} 
          color={cameraReady ? "#4CAF50" : "#F44336"} 
        />
        <StatusItem 
          icon="brain" 
          label="AI Model" 
          value={isDetecting ? "Running" : "Not Running"} 
          color={isDetecting ? "#4CAF50" : "#9E9E9E"} 
        />
        <StatusItem 
          icon="speedometer" 
          label="FPS" 
          value="--" 
          color="#FFF" 
        />
      </View>
      <View style={styles.row}>
        <StatusItem 
          icon="timer-outline" 
          label="Inference" 
          value="--" 
          color="#FFF" 
        />
        <StatusItem 
          icon="wifi" 
          label="Connection" 
          value="Offline" 
          color="#FF9800" 
        />
      </View>
    </View>
  );
};

const StatusItem = ({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) => (
  <View style={styles.itemContainer}>
    <Icon name={icon} size={20} color={color} />
    <View style={styles.textContainer}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, { color }]}>{value}</Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 50,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 16,
    padding: 12,
    zIndex: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  textContainer: {
    marginLeft: 8,
  },
  label: {
    color: '#B0BEC5',
    fontSize: 10,
    textTransform: 'uppercase',
  },
  value: {
    fontSize: 12,
    fontWeight: 'bold',
  },
});

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

interface StatusCardProps {
  cameraReady: boolean;
  modelReady: boolean;
  isDetecting: boolean;
}

export const StatusCard: React.FC<StatusCardProps> = ({ cameraReady, modelReady, isDetecting }) => {
  return (
    <View style={styles.container}>
      <StatusItem 
        icon="camera" 
        label="Camera" 
        value={cameraReady ? "Ready" : "Not Ready"} 
        color={cameraReady ? "#4CAF50" : "#F44336"} 
      />
      <StatusItem 
        icon="brain" 
        label="AI Model" 
        value={isDetecting ? "Running" : modelReady ? "Ready" : "Loading"}
        color={isDetecting || modelReady ? "#4CAF50" : "#9E9E9E"}
      />
      <StatusItem 
        icon="speedometer" 
        label="FPS" 
        value="--" 
        color="#FFF" 
      />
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
    top: 16,
    alignSelf: 'center',
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 10,
    zIndex: 10,
    gap: 20,
  },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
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

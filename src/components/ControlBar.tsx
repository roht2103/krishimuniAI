import React from 'react';
import { View, StyleSheet, TouchableOpacity, Text } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { colors } from '../theme/colors';

interface ControlBarProps {
  isDetecting: boolean;
  flashEnabled: boolean;
  onToggleDetection: () => void;
  onCaptureScreenshot: () => void;
  onToggleFlash: () => void;
}

export const ControlBar: React.FC<ControlBarProps> = ({
  isDetecting,
  flashEnabled,
  onToggleDetection,
  onCaptureScreenshot,
  onToggleFlash,
}) => {
  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.iconButton} onPress={onToggleFlash}>
        <Icon 
          name={flashEnabled ? "flash" : "flash-off"} 
          size={28} 
          color={flashEnabled ? "#FFC107" : "#757575"} 
        />
        <Text style={styles.iconText}>Flash</Text>
      </TouchableOpacity>

      <TouchableOpacity 
        style={[styles.mainButton, isDetecting && styles.mainButtonStop]} 
        onPress={onToggleDetection}
      >
        <Text style={styles.mainButtonText}>
          {isDetecting ? "Stop Detection" : "Start Detection"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.iconButton} onPress={onCaptureScreenshot}>
        <Icon name="camera-iris" size={28} color="#757575" />
        <Text style={styles.iconText}>Capture</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
  },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 64,
  },
  iconText: {
    fontSize: 12,
    color: '#757575',
    marginTop: 4,
  },
  mainButton: {
    backgroundColor: '#2E7D32', // Primary Green
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 30,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  mainButtonStop: {
    backgroundColor: '#D32F2F', // Red for stop
  },
  mainButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

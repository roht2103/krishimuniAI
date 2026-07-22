import React from 'react';
import { View, StyleSheet, Text } from 'react-native';

import { Detection } from '../utils/tflitePostprocess';

interface DetectionOverlayProps {
  isDetecting: boolean;
  detections?: Detection[];
}

export const DetectionOverlay: React.FC<DetectionOverlayProps> = ({ isDetecting, detections }) => {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Middle Line dividing screen into two halves */}
      <View style={styles.middleLine} />

      {/* Center Crosshair */}
      <View style={styles.crosshairVertical} />
      <View style={styles.crosshairHorizontal} />

      <Text style={[styles.roiLabel, { left: '25%', transform: [{ translateX: -40 }] }]}>LEFT ROW</Text>
      <Text style={[styles.roiLabel, { left: '75%', transform: [{ translateX: -45 }] }]}>RIGHT ROW</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  roiLabel: {
    position: 'absolute',
    top: '10%',
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
    letterSpacing: 1,
  },
  middleLine: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 0,
    borderLeftWidth: 2,
    borderColor: '#FFFFFF',
    borderStyle: 'dashed',
    marginLeft: -1,
  },
  crosshairVertical: {
    position: 'absolute',
    left: '50%',
    top: '48%',
    height: '4%',
    width: 2,
    backgroundColor: '#FFFFFF',
    marginLeft: -1,
  },
  crosshairHorizontal: {
    position: 'absolute',
    top: '50%',
    left: '48%',
    width: '4%',
    height: 2,
    backgroundColor: '#FFFFFF',
    marginTop: -1,
  },
});

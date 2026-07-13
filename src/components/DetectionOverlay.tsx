import React from 'react';
import { View, StyleSheet, Text } from 'react-native';
import Svg, { Rect, Line } from 'react-native-svg';

interface DetectionOverlayProps {
  isDetecting: boolean;
}

export const DetectionOverlay: React.FC<DetectionOverlayProps> = ({ isDetecting }) => {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg height="100%" width="100%" style={StyleSheet.absoluteFill}>
        {/* Target Frame Placeholder */}
        <Rect
          x="10%"
          y="20%"
          width="80%"
          height="60%"
          stroke={isDetecting ? "#4CAF50" : "#FFFFFF"}
          strokeWidth="3"
          fill="transparent"
          strokeDasharray="10, 10"
        />
        
        {/* Crosshair Center */}
        <Line x1="50%" y1="48%" x2="50%" y2="52%" stroke="#FFFFFF" strokeWidth="2" />
        <Line x1="48%" y1="50%" x2="52%" y2="50%" stroke="#FFFFFF" strokeWidth="2" />
      </Svg>

      <View style={styles.statusContainer}>
        <Text style={styles.statusText}>
          {isDetecting ? "Analyzing..." : "Waiting for AI Detection..."}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  statusContainer: {
    position: 'absolute',
    top: '15%',
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  statusText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
});

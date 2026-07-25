import React from 'react';
import { View, StyleSheet, Text } from 'react-native';

import { Detection } from '../utils/tflitePostprocess';
import { useLanguage } from '../i18n/LanguageContext';

interface DetectionOverlayProps {
  isDetecting: boolean;
  detections?: Detection[];
}

export const DetectionOverlay: React.FC<DetectionOverlayProps> = ({ isDetecting, detections }) => {
  const { t, diseaseName } = useLanguage();

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {isDetecting && detections?.map((detection, index) => {
        const left = clamp((detection.x - detection.w / 2) * 100, 0, 100);
        const top = clamp((detection.y - detection.h / 2) * 100, 0, 100);
        const width = clamp(detection.w * 100, 0, 100 - left);
        const height = clamp(detection.h * 100, 0, 100 - top);

        return (
          <View
            key={`${detection.classId}-${detection.x.toFixed(3)}-${detection.y.toFixed(3)}-${index}`}
            style={[styles.boundingBox, { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }]}
          >
            <View style={styles.boxLabel}>
              <Text style={styles.boxLabelText} numberOfLines={1}>
                {`${diseaseName(detection.className)} ${Math.round(detection.confidence * 100)}%`}
              </Text>
            </View>
          </View>
        );
      })}

      {/* Middle Line dividing screen into two halves */}
      <View style={styles.middleLine} />

      {/* Center Crosshair */}
      <View style={styles.crosshairVertical} />
      <View style={styles.crosshairHorizontal} />

      <Text style={[styles.roiLabel, styles.leftRowLabel]}>{t('leftRow')}</Text>
      <Text style={[styles.roiLabel, styles.rightRowLabel]}>{t('rightRow')}</Text>
    </View>
  );
};

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.max(minimum, Math.min(maximum, value));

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
  leftRowLabel: {
    left: '25%',
    transform: [{ translateX: -40 }],
  },
  rightRowLabel: {
    left: '75%',
    transform: [{ translateX: -45 }],
  },
  boundingBox: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#00E676',
    backgroundColor: 'rgba(0, 230, 118, 0.08)',
    zIndex: 5,
  },
  boxLabel: {
    position: 'absolute',
    left: -2,
    top: -24,
    maxWidth: 220,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 3,
  },
  boxLabelText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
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

import React, { useState, useEffect } from 'react';
import { View, StyleSheet, SafeAreaView, Alert, TouchableOpacity, Text } from 'react-native';
import { usePhotoOutput } from 'react-native-vision-camera';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { CameraService } from '../services/CameraService';
import { CameraPreview } from '../components/CameraPreview';
import { DetectionOverlay } from '../components/DetectionOverlay';
import { StatusCard } from '../components/StatusCard';
import { RowInfoCard } from '../components/RowInfoCard';
import { ControlBar } from '../components/ControlBar';
import { PermissionView } from '../components/PermissionView';
import { LanguageToggle } from '../components/LanguageToggle';
import { useTFLiteDetector } from '../hooks/useTFLiteDetector';
import { useLanguage } from '../i18n/LanguageContext';
import { CropId } from '../constants/crops';
import { calculateFrameSeverity } from '../utils/severityEstimation';
import { BluetoothStatusButton } from '../components/BluetoothStatusButton';
import { useBluetooth } from '../bluetooth/BluetoothContext';
import { SPRAY_DOSAGE_BY_LEVEL, SPRAY_LEVELS, severityToSprayLevel } from '../bluetooth/bluetoothConstants';

export const LiveDetectionScreen = ({ route }: any) => {
  const { t, diseaseName } = useLanguage();
  const { status: bluetoothStatus, sendSprayLevels } = useBluetooth();
  const cropId: CropId = route?.params?.crop ?? 'tomato';
  const navigation = useNavigation();
  const [hasPermission, setHasPermission] = useState<boolean>(false);
  const [isCameraReady, setIsCameraReady] = useState<boolean>(false);
  const [flashEnabled, setFlashEnabled] = useState<boolean>(false);

  const photoOutput = usePhotoOutput();
  const {
    isReady: isTFLiteReady,
    isDetecting,
    detections,
    metrics,
    quality,
    frameOutput,
    setDetecting,
  } = useTFLiteDetector(cropId);
  const leftDetections = detections.filter(detection => detection.x < 0.5);
  const rightDetections = detections.filter(detection => detection.x >= 0.5);
  const leftSeverity = calculateFrameSeverity(leftDetections);
  const rightSeverity = calculateFrameSeverity(rightDetections);
  const leftDisplayedSeverity = leftDetections.length > 0 ? leftSeverity.severity : t('na');
  const rightDisplayedSeverity = rightDetections.length > 0 ? rightSeverity.severity : t('na');
  const leftDetection = leftDetections[0];
  const rightDetection = rightDetections[0];
  const leftHealthyLeaves = leftDetections.filter(detection => detection.className.toLowerCase() === 'healthy').length;
  const rightHealthyLeaves = rightDetections.filter(detection => detection.className.toLowerCase() === 'healthy').length;

  // Convert the existing severity result to one of the five discrete spray
  // levels. A stopped detector or empty half sends level 0 for safe shutdown.
  const leftBleLevel = isDetecting && leftDetections.length > 0
    ? severityToSprayLevel(leftSeverity.severity, true)
    : SPRAY_LEVELS.NONE;
  const rightBleLevel = isDetecting && rightDetections.length > 0
    ? severityToSprayLevel(rightSeverity.severity, true)
    : SPRAY_LEVELS.NONE;
  const leftDisplayedDosage = isDetecting
    ? `${SPRAY_DOSAGE_BY_LEVEL[leftBleLevel]}%`
    : t('na');
  const rightDisplayedDosage = isDetecting
    ? `${SPRAY_DOSAGE_BY_LEVEL[rightBleLevel]}%`
    : t('na');

  useEffect(() => {
    if (bluetoothStatus !== 'CONNECTED') return;
    sendSprayLevels(leftBleLevel, rightBleLevel).catch(() => undefined);
  }, [bluetoothStatus, isDetecting, leftDetections.length, rightDetections.length, leftBleLevel, rightBleLevel, sendSprayLevels]);

  useEffect(() => {
    checkPermission();
  }, []);

  const checkPermission = async () => {
    const status = CameraService.getPermissionStatus();
    if (status === 'authorized') {
      setHasPermission(true);
      setIsCameraReady(true);
    }
  };

  const requestPermission = async () => {
    const newStatus = await CameraService.requestPermission();
    if (newStatus === 'authorized') {
      setHasPermission(true);
      setIsCameraReady(true);
    } else {
      Alert.alert(t('permissionDenied'), t('cameraPermissionRequired'));
    }
  };

  const handleToggleDetection = () => {
    setDetecting(!isDetecting);
  };

  const handleCaptureScreenshot = async () => {
    if (photoOutput) {
      const photoPath = await CameraService.capturePhoto(photoOutput, flashEnabled);
      if (photoPath) {
        Alert.alert(t('screenshotCaptured'), `${t('screenshotSaved')} ${photoPath}`);
      } else {
        Alert.alert(t('error'), t('failedScreenshot'));
      }
    }
  };

  const handleToggleFlash = () => {
    setFlashEnabled(prev => CameraService.toggleFlash(prev));
  };

  if (!hasPermission) {
    return <PermissionView onRequestPermission={requestPermission} />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.cameraContainer}>
        <CameraPreview
          isActive={isCameraReady}
          photoOutput={photoOutput}
          flashEnabled={flashEnabled}
          frameOutput={frameOutput}
        />

        {/* Always show the partition line overlay */}
        <DetectionOverlay isDetecting={isDetecting} detections={detections} />

        {/* Top UI Elements */}
        <TouchableOpacity
          style={styles.backButton}
          hitSlop={12}
          activeOpacity={0.7}
          onPress={() => navigation.goBack()}
        >
          <Icon name="arrow-left" size={28} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.topRightControls} pointerEvents="box-none">
          <BluetoothStatusButton onPress={() => navigation.navigate('EbullConnection' as never)} />
          <LanguageToggle />
        </View>

        <View style={styles.cropBadge}>
          <Text style={styles.cropBadgeText}>{`${t('selectedCrop')}: ${t(cropId)}`}</Text>
        </View>

        <StatusCard
          cameraReady={isCameraReady}
          modelReady={isTFLiteReady}
          isDetecting={isDetecting}
          fps={metrics.fps}
        />

        {isDetecting && quality.status !== 'good' && (
          <View style={styles.qualityBadge} pointerEvents="none">
            <Icon name={quality.status === 'no-leaf' ? 'leaf-off' : 'camera-alert'} size={16} color="#FFEB3B" />
            <Text style={styles.qualityText}>
              {quality.status === 'no-leaf'
                ? t('moveCloser')
                : quality.status === 'low-light'
                  ? t('moreLight')
                  : t('reduceGlare')}
            </Text>
          </View>
        )}

        {/* Left Row Info */}
        <RowInfoCard
          title={t('leftRow')}
          position="left"
          disease={leftDetection ? diseaseName(leftDetection.className) : t('scanning')}
          confidence={leftDetection ? `${Math.round(leftDetection.confidence * 100)}%` : '--'}
          severity={leftDisplayedSeverity}
          dosage={leftDisplayedDosage}
          healthyLeaves={leftHealthyLeaves}
          infectedLeaves={leftDetections.length - leftHealthyLeaves}
        />

        {/* Right Row Info */}
        <RowInfoCard
          title={t('rightRow')}
          position="right"
          disease={rightDetection ? diseaseName(rightDetection.className) : t('scanning')}
          confidence={rightDetection ? `${Math.round(rightDetection.confidence * 100)}%` : '--'}
          severity={rightDisplayedSeverity}
          dosage={rightDisplayedDosage}
          healthyLeaves={rightHealthyLeaves}
          infectedLeaves={rightDetections.length - rightHealthyLeaves}
        />

        <ControlBar
          isDetecting={isDetecting}
          modelReady={isTFLiteReady}
          flashEnabled={flashEnabled}
          onToggleDetection={handleToggleDetection}
          onCaptureScreenshot={handleCaptureScreenshot}
          onToggleFlash={handleToggleFlash}
        />
        {/* Live tensor diagnostics are useful when switching crop models. */}
        {/* <View style={styles.debugOverlay}>
          <Text style={styles.debugText}>{debugInfo}</Text>
        </View> */}

      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  backButton: {
    position: 'absolute',
    top: 30,
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 40,
    elevation: 100,
  },
  topRightControls: {
    position: 'absolute',
    top: 35,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 40,
    elevation: 100,
  },
  cropBadge: {
    position: 'absolute',
    top: 58,
    left: 370,
    backgroundColor: 'rgba(255, 255, 255, 0.38)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    zIndex: 40,
  },
  cropBadgeText: {
    color: '#00b418',
    fontWeight: '700',
  },
  qualityBadge: {
    position: 'absolute',
    top: 118,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    zIndex: 35,
  },
  qualityText: {
    color: '#FFEB3B',
    fontSize: 12,
    fontWeight: '700',
  },
  debugOverlay: {
    position: 'absolute',
    bottom: 90,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    padding: 8,
    borderRadius: 8,
    zIndex: 50,
  },
  debugText: {
    color: '#0f0',
    fontSize: 10,
    fontFamily: 'monospace',
  },
});

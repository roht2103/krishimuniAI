import React, { useState, useEffect } from 'react';
import { View, StyleSheet, SafeAreaView, Alert } from 'react-native';
import { usePhotoOutput } from 'react-native-vision-camera';
import { CameraService } from '../services/CameraService';
import { CameraPreview } from '../components/CameraPreview';
import { DetectionOverlay } from '../components/DetectionOverlay';
import { StatusCard } from '../components/StatusCard';
import { BottomInfoPanel } from '../components/BottomInfoPanel';
import { ControlBar } from '../components/ControlBar';
import { PermissionView } from '../components/PermissionView';

export const LiveDetectionScreen = () => {
  const [hasPermission, setHasPermission] = useState<boolean>(false);
  const [isCameraReady, setIsCameraReady] = useState<boolean>(false);
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [flashEnabled, setFlashEnabled] = useState<boolean>(false);
  
  const photoOutput = usePhotoOutput();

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
      Alert.alert('Permission Denied', 'Camera permission is required to use this feature.');
    }
  };

  const handleToggleDetection = () => {
    setIsDetecting(!isDetecting);
  };

  const handleCaptureScreenshot = async () => {
    if (photoOutput) {
      const photoPath = await CameraService.capturePhoto(photoOutput, flashEnabled);
      if (photoPath) {
        Alert.alert('Screenshot Captured', `Saved at: ${photoPath}`);
      } else {
        Alert.alert('Error', 'Failed to capture screenshot');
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
        <CameraPreview isActive={true} photoOutput={photoOutput} />
        <DetectionOverlay isDetecting={isDetecting} />
        <StatusCard cameraReady={isCameraReady} isDetecting={isDetecting} />
      </View>
      
      <View style={styles.bottomSection}>
        <BottomInfoPanel />
        <ControlBar 
          isDetecting={isDetecting}
          flashEnabled={flashEnabled}
          onToggleDetection={handleToggleDetection}
          onCaptureScreenshot={handleCaptureScreenshot}
          onToggleFlash={handleToggleFlash}
        />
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
  bottomSection: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
});

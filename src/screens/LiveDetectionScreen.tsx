import React, { useState, useEffect } from 'react';
import { View, StyleSheet, SafeAreaView, Alert, TouchableOpacity } from 'react-native';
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

export const LiveDetectionScreen = () => {
  const navigation = useNavigation();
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
        <CameraPreview isActive={true} photoOutput={photoOutput} flashEnabled={flashEnabled} />
        
        <DetectionOverlay isDetecting={isDetecting} />
        
        {/* Top UI Elements */}
        <TouchableOpacity 
          style={styles.backButton} 
          onPress={() => navigation.goBack()}
        >
          <Icon name="arrow-left" size={28} color="#FFFFFF" />
        </TouchableOpacity>

        <StatusCard cameraReady={isCameraReady} isDetecting={isDetecting} />

        {/* Dummy Data for Left Row */}
        <RowInfoCard 
          title="LEFT ROW"
          position="left"
          disease="Early Blight"
          confidence="95%"
          severity="Severe"
          dosage="80%"
          healthyLeaves={4}
          infectedLeaves={9}
        />

        {/* Dummy Data for Right Row */}
        <RowInfoCard 
          title="RIGHT ROW"
          position="right"
          disease="Septoria"
          confidence="91%"
          severity="Mild"
          dosage="20%"
          healthyLeaves={10}
          infectedLeaves={2}
        />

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
  backButton: {
    position: 'absolute',
    top: 16,
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 20,
  },
});

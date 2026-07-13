import React, { useState } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Camera, useCameraDevice } from 'react-native-vision-camera';

interface CameraPreviewProps {
  isActive: boolean;
  photoOutput: any;
  flashEnabled: boolean;
}

export const CameraPreview: React.FC<CameraPreviewProps> = ({ isActive, photoOutput, flashEnabled }) => {
  const device = useCameraDevice('back');
  const [isPreviewActive, setIsPreviewActive] = useState(false);

  if (!device) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>No Camera Device Found</Text>
      </View>
    );
  }

  const outputs = photoOutput ? [photoOutput] : [];

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={isActive}
      outputs={outputs}
      onPreviewStarted={() => setIsPreviewActive(true)}
      onPreviewStopped={() => setIsPreviewActive(false)}
      torchMode={isPreviewActive ? (flashEnabled ? 'on' : 'off') : undefined}
    />
  );
};

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  errorText: {
    color: '#fff',
    fontSize: 16,
  },
});

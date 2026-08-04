import React, { useMemo, useState } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Camera, useCameraDevice } from 'react-native-vision-camera';
import { useLanguage } from '../i18n/LanguageContext';

interface CameraPreviewProps {
  isActive: boolean;
  photoOutput: any;
  flashEnabled: boolean;
  frameOutput?: any;
}

const CameraPreviewComponent: React.FC<CameraPreviewProps> = ({ isActive, photoOutput, flashEnabled, frameOutput }) => {
  const device = useCameraDevice('back');
  const [isPreviewActive, setIsPreviewActive] = useState(false);
  const { t } = useLanguage();

  // Keep the output list stable while the screen updates its overlays. A new
  // array on every render can make VisionCamera tear down/reconfigure the
  // capture session repeatedly during live inference.
  const outputs = useMemo(() => {
    const nextOutputs: any[] = [];
    if (photoOutput) nextOutputs.push(photoOutput);
    if (frameOutput) nextOutputs.push(frameOutput);
    return nextOutputs;
  }, [photoOutput, frameOutput]);

  if (!device) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>{t('noCameraDevice')}</Text>
      </View>
    );
  }

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      // The preview is visual-only. Let the screen controls receive touches
      // instead of allowing the native camera view to consume them.
      pointerEvents="none"
      device={device}
      isActive={isActive}
      outputs={outputs}
      onPreviewStarted={() => setIsPreviewActive(true)}
      onPreviewStopped={() => setIsPreviewActive(false)}
      torchMode={isPreviewActive ? (flashEnabled ? 'on' : 'off') : undefined}
    />
  );
};

export const CameraPreview = React.memo(CameraPreviewComponent);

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

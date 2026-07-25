import React, { useCallback, useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { colors } from '../theme/colors';
import { ImagePreviewCard } from '../components/ImagePreviewCard';
import { ActionButton } from '../components/ActionButton';
import { ResultCard } from '../components/ResultCard';
import { LoadingDialog } from '../components/LoadingDialog';
import { ImagePickerService } from '../services/ImagePickerService';
import { OnnxInferenceService } from '../services/OnnxInferenceService';
import { Detection } from '../models/Detection';
import { useLanguage } from '../i18n/LanguageContext';

export const ImageDetectionScreen = () => {
  const { t } = useLanguage();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [detections, setDetections] = useState<Detection[]>([]);
  const [inferenceTime, setInferenceTime] = useState<number>(0);
  const [hasAttempted, setHasAttempted] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);

  const [snackbarVisible, setSnackbarVisible] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState('');

  const showError = useCallback((msg: string) => {
    setSnackbarMessage(msg);
    setSnackbarVisible(true);
  }, []);

  // Initialize model on mount to avoid delay later
  useEffect(() => {
    OnnxInferenceService.initialize().catch(() => {
      showError(t('failedInitializeModel'));
    });
  }, [showError, t]);

  const resetResults = () => {
    setDetections([]);
    setInferenceTime(0);
    setHasAttempted(false);
  };

  const handleCapture = async () => {
    const uri = await ImagePickerService.captureFromCamera();
    if (uri) {
      setImageUri(uri);
      resetResults();
    }
  };

  const handleUpload = async () => {
    const uri = await ImagePickerService.pickFromGallery();
    if (uri) {
      setImageUri(uri);
      resetResults();
    }
  };

  const handleDetectDisease = async () => {
    if (!imageUri) return;

    setIsDetecting(true);
    setHasAttempted(true);

    try {
      const result = await OnnxInferenceService.detect(imageUri);
      setDetections(result.detections);
      console.log(result.detections)
      setInferenceTime(result.inferenceTime);
    } catch (err) {
      console.error(err);
      showError(t('inferenceFailed'));
    } finally {
      setIsDetecting(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>

        {/* Image Preview with Bounding Boxes */}
        <ImagePreviewCard imageUri={imageUri} detections={detections} />

        {/* Action Buttons (Capture/Upload) */}
        <View style={styles.actionRow}>
          <ActionButton
            label={t('captureImage')}
            iconName="camera"
            onPress={handleCapture}
            variant="secondary"
            style={styles.halfButton}
            disabled={isDetecting}
          />
          <ActionButton
            label={t('uploadImage')}
            iconName="image-multiple"
            onPress={handleUpload}
            variant="secondary"
            style={styles.halfButton}
            disabled={isDetecting}
          />
        </View>

        {/* Result Card displaying detections */}
        <ResultCard
          detections={detections}
          inferenceTime={inferenceTime}
          hasAttempted={hasAttempted}
        />

      </ScrollView>

      {/* Fixed Bottom Button */}
      <View style={styles.bottomContainer}>
        <ActionButton
          label={t('detectDisease')}
          onPress={handleDetectDisease}
          disabled={!imageUri || isDetecting}
          variant="primary"
        />
      </View>

      {/* Dialog & Snackbar Overlays */}
      <LoadingDialog visible={isDetecting} />

      <Snackbar
        visible={snackbarVisible}
        onDismiss={() => setSnackbarVisible(false)}
        duration={3000}
        style={styles.snackbar}
      >
        {snackbarMessage}
      </Snackbar>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cardBackground,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  halfButton: {
    width: '48%',
  },
  bottomContainer: {
    padding: 16,
    backgroundColor: colors.cardBackground,
    borderTopWidth: 1,
    borderTopColor: '#E5E5EA',
  },
  snackbar: {
    backgroundColor: '#333',
  },
});

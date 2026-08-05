import React, { useCallback, useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Text } from 'react-native';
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
import { CropId, getCropConfig } from '../constants/crops';
import { FrameSeverity } from '../utils/severityEstimation';

export const ImageDetectionScreen = ({ route }: any) => {
  const { t } = useLanguage();
  const cropId: CropId = route?.params?.crop ?? 'tomato';
  const crop = getCropConfig(cropId);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [detections, setDetections] = useState<Detection[]>([]);
  const [inferenceTime, setInferenceTime] = useState<number>(0);
  const [hasAttempted, setHasAttempted] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isModelReady, setIsModelReady] = useState(false);
  const [severity, setSeverity] = useState<FrameSeverity | null>(null);

  const [snackbarVisible, setSnackbarVisible] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState('');

  const showError = useCallback((msg: string) => {
    setSnackbarMessage(msg);
    setSnackbarVisible(true);
  }, []);

  // Initialize model on mount to avoid delay later
  useEffect(() => {
    setIsModelReady(false);

    const initialize = OnnxInferenceService.initialize(cropId);

    initialize.then(() => {
      setIsModelReady(true);
    }).catch(() => {
      showError(t('failedInitializeModel'));
    });
  }, [cropId, showError, t]);

  const resetResults = () => {
    setDetections([]);
    setInferenceTime(0);
    setHasAttempted(false);
    setSeverity(null);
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
      const result = await OnnxInferenceService.detect(imageUri, cropId);
      setDetections(result.detections);
      setSeverity(result.severity);
      console.log(result.detections);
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
        <View style={styles.cropBanner}>
          <Text style={styles.cropBannerText}>{`${t('selectedCrop')}: ${crop.label}`}</Text>
        </View>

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
          severity={severity}
        />

      </ScrollView>

      {/* Fixed Bottom Button */}
      <View style={styles.bottomContainer}>
        <ActionButton
          label={t('detectDisease')}
          onPress={handleDetectDisease}
          disabled={!imageUri || isDetecting || !isModelReady}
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
  cropBanner: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#EEF6E9',
    marginBottom: 16,
  },
  cropBannerText: {
    color: colors.primary,
    fontWeight: '700',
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

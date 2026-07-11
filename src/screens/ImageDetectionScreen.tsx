import React, { useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { colors } from '../theme/colors';
import { ImagePreviewCard } from '../components/ImagePreviewCard';
import { ActionButton } from '../components/ActionButton';
import { ResultCard } from '../components/ResultCard';
import { LoadingDialog } from '../components/LoadingDialog';
import { ImagePickerService } from '../services/ImagePickerService';

export const ImageDetectionScreen = () => {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [snackbarVisible, setSnackbarVisible] = useState(false);

  const handleCapture = async () => {
    const uri = await ImagePickerService.captureFromCamera();
    if (uri) {
      setImageUri(uri);
    }
  };

  const handleUpload = async () => {
    const uri = await ImagePickerService.pickFromGallery();
    if (uri) {
      setImageUri(uri);
    }
  };

  const handleDetectDisease = () => {
    setIsDetecting(true);

    // Simulate 2-second AI inference loading
    setTimeout(() => {
      setIsDetecting(false);
      setSnackbarVisible(true);
    }, 2000);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        
        {/* Image Preview */}
        <ImagePreviewCard imageUri={imageUri} />

        {/* Action Buttons (Capture/Upload) */}
        <View style={styles.actionRow}>
          <ActionButton 
            label="Capture Image" 
            iconName="camera" 
            onPress={handleCapture} 
            variant="secondary"
            style={styles.halfButton} 
          />
          <ActionButton 
            label="Upload Image" 
            iconName="image-multiple" 
            onPress={handleUpload} 
            variant="secondary"
            style={styles.halfButton} 
          />
        </View>

        {/* Result Card Placeholder */}
        <ResultCard hasDetection={false} />

      </ScrollView>

      {/* Fixed Bottom Button */}
      <View style={styles.bottomContainer}>
        <ActionButton 
          label="Detect Disease" 
          onPress={handleDetectDisease} 
          disabled={!imageUri}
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
        ONNX inference will be implemented in the next step.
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
    paddingBottom: 40, // Space for bottom button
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


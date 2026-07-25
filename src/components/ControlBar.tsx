import React from 'react';
import { View, StyleSheet, TouchableOpacity, Text } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useLanguage } from '../i18n/LanguageContext';

interface ControlBarProps {
  isDetecting: boolean;
  modelReady: boolean;
  flashEnabled: boolean;
  onToggleDetection: () => void;
  onCaptureScreenshot: () => void;
  onToggleFlash: () => void;
}

export const ControlBar: React.FC<ControlBarProps> = ({
  isDetecting,
  modelReady,
  flashEnabled,
  onToggleDetection,
  onCaptureScreenshot,
  onToggleFlash,
}) => {
  const { t } = useLanguage();

  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.iconButton} onPress={onToggleFlash}>
        <Icon 
          name={flashEnabled ? "flash" : "flash-off"} 
          size={32} 
          color={flashEnabled ? "#FFC107" : "#FFFFFF"} 
        />
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.mainButton,
          isDetecting && styles.mainButtonStop,
          !modelReady && !isDetecting && styles.mainButtonDisabled,
        ]}
        onPress={onToggleDetection}
        disabled={!modelReady && !isDetecting}
      >
        <Text style={styles.mainButtonText}>
          {isDetecting ? t('stopDetection') : modelReady ? t('startDetection') : t('loadingModel')}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.iconButton} onPress={onCaptureScreenshot}>
        <Icon name="camera-iris" size={32} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 40,
    paddingHorizontal: 24,
    paddingVertical: 12,
    gap: 32,
    zIndex: 10,
  },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  mainButton: {
    backgroundColor: '#2E7D32', // Primary Green
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 30,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  mainButtonStop: {
    backgroundColor: '#D32F2F', // Red for stop
  },
  mainButtonDisabled: {
    backgroundColor: '#616161',
  },
  mainButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
});

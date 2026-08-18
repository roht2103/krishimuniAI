import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useLanguage } from '../i18n/LanguageContext';

interface StatusCardProps {
  cameraReady: boolean;
  modelReady: boolean;
  isDetecting: boolean;
  fps?: number;
}

export const StatusCard: React.FC<StatusCardProps> = ({ cameraReady, modelReady, isDetecting, fps = 0 }) => {
  const { t } = useLanguage();

  return (
    <View style={styles.container}>
      <StatusItem 
        icon="camera" 
        label={t('camera')}
        value={cameraReady ? t('ready') : t('notReady')}
        color={cameraReady ? "#4CAF50" : "#F44336"} 
      />
      <StatusItem 
        icon="brain" 
        label={t('aiModel')}
        value={isDetecting ? t('running') : modelReady ? t('ready') : t('loading')}
        color={isDetecting || modelReady ? "#4CAF50" : "#9E9E9E"}
      />
      <StatusItem 
        icon="speedometer" 
        label={t('fps')}
        value={fps > 0 ? `${fps}` : '--'}
        color="#FFF" 
      />
    </View>
  );
};

const StatusItem = ({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) => (
  <View style={styles.itemContainer}>
    <Icon name={icon} size={20} color={color} />
    <View style={styles.textContainer}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, { color }]}>{value}</Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 1,
    alignSelf: 'center',
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 10,
    zIndex: 10,
    gap: 20,
  },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  textContainer: {
    marginLeft: 8,
  },
  label: {
    color: '#B0BEC5',
    fontSize: 10,
    textTransform: 'uppercase',
  },
  value: {
    fontSize: 12,
    fontWeight: 'bold',
  },
});

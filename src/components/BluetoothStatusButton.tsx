import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useBluetooth } from '../bluetooth/BluetoothContext';
import { useLanguage } from '../i18n/LanguageContext';

interface BluetoothStatusButtonProps {
  onPress: () => void;
}

export const BluetoothStatusButton: React.FC<BluetoothStatusButtonProps> = ({ onPress }) => {
  const { status, isScanning } = useBluetooth();
  const { t } = useLanguage();
  const isConnected = status === 'CONNECTED';
  const isConnecting = status === 'CONNECTING' || isScanning;
  const color = isConnected ? '#4CAF50' : isConnecting ? '#FFC107' : '#FFFFFF';
  const label = isConnected
    ? t('eBullConnected')
    : isConnecting
      ? t('connecting')
      : t('eBullDisconnected');

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.button}
      activeOpacity={0.75}
      onPress={onPress}
    >
      <Icon name="bluetooth" size={17} color={color} />
      <Text style={[styles.text, { color }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: 32,
    maxWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 17,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
  },
});


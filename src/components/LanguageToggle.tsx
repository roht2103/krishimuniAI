import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useLanguage } from '../i18n/LanguageContext';

export const LanguageToggle: React.FC = () => {
  const { language, toggleLanguage } = useLanguage();

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Toggle language"
      style={styles.button}
      onPress={toggleLanguage}
    >
      <Text style={[styles.option, language === 'en' && styles.activeOption]}>EN</Text>
      <Text style={styles.separator}>|</Text>
      <Text style={[styles.option, language === 'mr' && styles.activeOption]}>मराठी</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 112,
    minHeight: 30,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(184, 201, 185, 0.12)',
  },
  option: {
    color: '#f9fafa',
    fontSize: 12,
    fontWeight: '700',
  },
  activeOption: {
    color: '#2E7D32',
  },
  separator: {
    color: '#9CA3AF',
    marginHorizontal: 6,
  },
});

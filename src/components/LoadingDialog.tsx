import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Portal, Dialog, ActivityIndicator, Text } from 'react-native-paper';
import { colors } from '../theme/colors';
import { useLanguage } from '../i18n/LanguageContext';

interface LoadingDialogProps {
  visible: boolean;
}

export const LoadingDialog: React.FC<LoadingDialogProps> = ({ visible }) => {
  const { t } = useLanguage();

  return (
    <Portal>
      <Dialog visible={visible} dismissable={false} style={styles.dialog}>
        <Dialog.Content>
          <View style={styles.content}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.text}>{t('runningAiModel')}</Text>
          </View>
        </Dialog.Content>
      </Dialog>
    </Portal>
  );
};

const styles = StyleSheet.create({
  dialog: {
    backgroundColor: colors.background,
    borderRadius: 12,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  text: {
    marginLeft: 20,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
});

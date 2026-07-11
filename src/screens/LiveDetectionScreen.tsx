import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';

export const LiveDetectionScreen = () => {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Live E-Bull Detection Placeholder Screen</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.cardBackground,
  },
  text: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
  },
});

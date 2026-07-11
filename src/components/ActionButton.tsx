import React, { useRef } from 'react';
import { View, Text, StyleSheet, Animated, Pressable } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { TouchableRipple } from 'react-native-paper';
import { colors } from '../theme/colors';

interface ActionButtonProps {
  label: string;
  iconName?: string;
  onPress: () => void;
  disabled?: boolean;
  style?: any;
  variant?: 'primary' | 'secondary';
}

export const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  iconName,
  onPress,
  disabled = false,
  style,
  variant = 'primary',
}) => {
  const scaleValue = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    if (disabled) return;
    Animated.spring(scaleValue, {
      toValue: 0.95,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    if (disabled) return;
    Animated.spring(scaleValue, {
      toValue: 1,
      useNativeDriver: true,
    }).start();
  };

  const isPrimary = variant === 'primary';
  const bgColor = disabled ? '#E0E0E0' : (isPrimary ? colors.primary : colors.background);
  const textColor = disabled ? '#9E9E9E' : (isPrimary ? '#FFF' : colors.primary);

  return (
    <Animated.View style={[styles.container, style, { transform: [{ scale: scaleValue }] }]}>
      <Pressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
      >
        <TouchableRipple
          onPress={onPress}
          disabled={disabled}
          rippleColor="rgba(255, 255, 255, 0.32)"
          style={[styles.button, { backgroundColor: bgColor }]}
        >
          <View style={styles.content}>
            {iconName && <Icon name={iconName} size={24} color={textColor} style={styles.icon} />}
            <Text style={[styles.label, { color: textColor }]}>{label}</Text>
          </View>
        </TouchableRipple>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  button: {
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: 'bold',
  },
});

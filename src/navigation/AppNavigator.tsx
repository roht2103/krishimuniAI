import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { HomeScreen } from '../screens/HomeScreen';
import { ImageDetectionScreen } from '../screens/ImageDetectionScreen';
import { LiveDetectionScreen } from '../screens/LiveDetectionScreen';
import { ManualPumpControlScreen } from '../screens/ManualPumpControlScreen';
import { colors } from '../theme/colors';
import { useLanguage } from '../i18n/LanguageContext';
import { LanguageToggle } from '../components/LanguageToggle';

const Stack = createNativeStackNavigator();
const renderLanguageToggle = () => <LanguageToggle />;

export const AppNavigator = () => {
  const { t } = useLanguage();

  return (
    <Stack.Navigator
      initialRouteName="Home"
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.primary,
        },
        headerTintColor: '#fff',
        headerTitleStyle: {
          fontWeight: 'bold',
        },
      }}
    >
      <Stack.Screen 
        name="Home" 
        component={HomeScreen} 
        options={{ headerShown: false }} 
      />
      <Stack.Screen 
        name="ImageDetection" 
        component={ImageDetectionScreen} 
        options={{ title: t('diseaseDetection'), headerRight: renderLanguageToggle }}
      />
      <Stack.Screen 
        name="LiveDetection" 
        component={LiveDetectionScreen} 
        options={{ headerShown: false, orientation: 'landscape' }} 
      />
      <Stack.Screen
        name="ManualPumpControl"
        component={ManualPumpControlScreen}
        options={{ title: t('manualPumpControl'), headerRight: renderLanguageToggle }}
      />
    </Stack.Navigator>
  );
};

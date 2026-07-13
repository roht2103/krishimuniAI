import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { HomeScreen } from '../screens/HomeScreen';
import { ImageDetectionScreen } from '../screens/ImageDetectionScreen';
import { LiveDetectionScreen } from '../screens/LiveDetectionScreen';
import { colors } from '../theme/colors';

const Stack = createNativeStackNavigator();

export const AppNavigator = () => {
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
        options={{ title: 'Disease Detection' }} 
      />
      <Stack.Screen 
        name="LiveDetection" 
        component={LiveDetectionScreen} 
        options={{ headerShown: false, orientation: 'landscape' }} 
      />
    </Stack.Navigator>
  );
};

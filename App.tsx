import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { Provider as PaperProvider } from 'react-native-paper';
import { AppNavigator } from './src/navigation/AppNavigator';
import { preloadTfliteModel } from './src/hooks/useTFLiteDetector';

function App() {
  useEffect(() => {
    // Begin loading while the home screen is displayed so navigation does not
    // make the user wait for model initialization.
    preloadTfliteModel().catch(() => {
      // The live screen reports the detailed loading error and can retry.
    });
  }, []);

  return (
    <PaperProvider>
      <NavigationContainer>
        <AppNavigator />
      </NavigationContainer>
    </PaperProvider>
  );
}

export default App;

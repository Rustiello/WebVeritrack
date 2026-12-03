import React from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Platform, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import AppErrorBoundary from './src/components/AppErrorBoundary';
import WebAlertHost from './src/components/WebAlertHost';
import { AuthProvider } from './src/context/AuthContext';
import { ThemeProvider, useAppTheme } from './src/context/ThemeContext';
import AppNavigator from './src/navigation/AppNavigator';
import { installGlobalErrorHandling } from './src/utils/errorHandling';
import { installWebAlertPolyfill } from './src/utils/webAlert';

installWebAlertPolyfill();

const AppContent = () => {
  const { mode } = useAppTheme();

  React.useEffect(() => {
    const removeGlobalErrorHandling = installGlobalErrorHandling();

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const styleId = 'veritrack-web-input-reset';
      if (!document.getElementById(styleId)) {
        const styleEl = document.createElement('style');
        styleEl.id = styleId;
        styleEl.textContent = `
          *, *::before, *::after { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
          input::-ms-reveal, input::-ms-clear { display: none; }
          input:focus, textarea:focus { outline: none; }
          [role="button"] { touch-action: manipulation; }
        `;
        document.head.appendChild(styleEl);
      }
    }

    return () => {
      removeGlobalErrorHandling();
    };
  }, []);

  return (
    <AuthProvider>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <AppNavigator />
      <WebAlertHost />
    </AuthProvider>
  );
};

export default function App() {
  // Web can render icon components before their font finishes downloading.
  const [iconsLoaded, iconLoadError] = useFonts(MaterialCommunityIcons.font);

  React.useEffect(() => {
    if (iconLoadError) {
      console.error('Material Community icon font could not be loaded.', iconLoadError);
    }
  }, [iconLoadError]);

  if (!iconsLoaded && !iconLoadError) {
    return null;
  }

  return (
    <View style={{ flex: 1 }}>
      <AppErrorBoundary>
        <ThemeProvider>
          <AppContent />
        </ThemeProvider>
      </AppErrorBoundary>
    </View>
  );
}

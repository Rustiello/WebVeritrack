import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { AppColors, AppTypography, buildTypography, darkColors, lightColors, radius, shadows, spacing } from '../theme/tokens';

type ThemeMode = 'light' | 'dark';

type ThemeContextValue = {
  mode: ThemeMode;
  colors: AppColors;
  typography: AppTypography;
  spacing: typeof spacing;
  radius: typeof radius;
  shadows: typeof shadows;
  setMode: (mode: ThemeMode) => Promise<void>;
  toggleMode: () => Promise<void>;
};

const STORAGE_KEY = 'veritrack.theme.mode';

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(systemScheme === 'dark' ? 'dark' : 'light');

  useEffect(() => {
    const loadStoredMode = async () => {
      const storedMode = await AsyncStorage.getItem(STORAGE_KEY);
      if (storedMode === 'light' || storedMode === 'dark') {
        setModeState(storedMode);
        return;
      }

      setModeState(systemScheme === 'dark' ? 'dark' : 'light');
    };

    void loadStoredMode();
  }, [systemScheme]);

  const setMode = async (nextMode: ThemeMode) => {
    setModeState(nextMode);
    await AsyncStorage.setItem(STORAGE_KEY, nextMode);
  };

  const toggleMode = async () => {
    const nextMode = mode === 'light' ? 'dark' : 'light';
    await setMode(nextMode);
  };

  const value = useMemo(() => {
    const colors = mode === 'dark' ? darkColors : lightColors;

    return {
      mode,
      colors,
      typography: buildTypography(colors),
      spacing,
      radius,
      shadows,
      setMode,
      toggleMode,
    };
  }, [mode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useAppTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useAppTheme must be used within ThemeProvider');
  }
  return context;
};

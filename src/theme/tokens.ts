import { Platform, TextStyle, ViewStyle } from 'react-native';

const fontFamily = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
});

export const lightColors = {
  primary: '#1E3A8A',
  primarySoft: '#E0E7FF',
  primaryMuted: '#DCE7FF',
  secondary: '#0F766E',
  accent: '#F59E0B',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  border: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#64748B',
  textSoft: '#94A3B8',
  success: '#10B981',
  error: '#EF4444',
  warning: '#F59E0B',
  overlay: 'rgba(15, 23, 42, 0.56)',
};

export const darkColors = {
  primary: '#60A5FA',
  primarySoft: '#172554',
  primaryMuted: '#1E3A8A',
  secondary: '#2DD4BF',
  accent: '#FBBF24',
  background: '#020617',
  surface: '#0F172A',
  surfaceMuted: '#1E293B',
  border: '#334155',
  text: '#E2E8F0',
  textMuted: '#94A3B8',
  textSoft: '#64748B',
  success: '#34D399',
  error: '#F87171',
  warning: '#FBBF24',
  overlay: 'rgba(2, 6, 23, 0.72)',
};

export type AppColors = typeof lightColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
};

export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
};

export const shadows = {
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
  } satisfies ViewStyle,
};

export const buildTypography = (colors: AppColors): Record<string, TextStyle> => ({
  hero: {
    fontFamily,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '800',
    color: colors.text,
  },
  title: {
    fontFamily,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    color: colors.text,
  },
  sectionTitle: {
    fontFamily,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.text,
  },
  body: {
    fontFamily,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  bodyStrong: {
    fontFamily,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
  },
  label: {
    fontFamily,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.text,
  },
  caption: {
    fontFamily,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  },
});

export type AppTypography = ReturnType<typeof buildTypography>;

// Compatibility exports for screens not yet migrated to the live theme hook.
export const colors = lightColors;
export const typography = buildTypography(lightColors);

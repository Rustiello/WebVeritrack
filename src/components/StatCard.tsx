import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useAppTheme } from '../context/ThemeContext';

interface Props {
  label: string;
  value: string | number;
  accentColor?: string;
  style?: ViewStyle;
}

const StatCard: React.FC<Props> = ({ label, value, accentColor, style }) => {
  const { colors, radius, shadows, spacing, typography } = useAppTheme();
  const resolvedAccent = accentColor ?? colors.primary;

  const styles = StyleSheet.create({
    card: {
      flex: 1,
      minHeight: 118,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      justifyContent: 'flex-start',
      gap: spacing.sm,
      ...shadows.card,
    },
    accent: {
      width: 42,
      height: 4,
      borderRadius: radius.pill,
      marginBottom: spacing.xs,
    },
    value: {
      ...typography.title,
      color: colors.text,
      fontSize: 28,
      lineHeight: 32,
    },
    label: {
      ...typography.caption,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
  });

  return (
    <View style={[styles.card, style]}>
      <View style={[styles.accent, { backgroundColor: resolvedAccent }]} />
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
};

export default StatCard;

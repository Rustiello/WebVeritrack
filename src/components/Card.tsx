import React, { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { useAppTheme } from '../context/ThemeContext';

interface Props {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

const Card: React.FC<Props> = ({ children, style }) => {
  const { colors, radius, shadows, spacing } = useAppTheme();

  const styles = StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.card,
    },
  });

  return <View style={[styles.card, style]}>{children}</View>;
};

export default Card;

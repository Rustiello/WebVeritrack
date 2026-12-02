import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';

interface Props {
  title: string;
  actionLabel?: string;
  onPressAction?: () => void;
}

const SectionHeader: React.FC<Props> = ({ title, actionLabel, onPressAction }) => {
  const { colors, spacing, typography } = useAppTheme();
  const styles = StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    title: {
      ...typography.sectionTitle,
    },
    action: {
      ...typography.label,
      color: colors.primary,
    },
  });

  return (
    <View style={styles.row}>
      <Text style={styles.title}>{title}</Text>
      {actionLabel && onPressAction ? (
        <TouchableOpacity onPress={onPressAction} hitSlop={8}>
          <Text style={styles.action}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

export default SectionHeader;

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useAppTheme } from '../context/ThemeContext';
import { getNormalizedLikertOptions } from '../services/eventEvaluationService';

type Props = {
  options?: string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

const parseOptionParts = (option: string, fallbackIndex: number) => {
  const match = option.trim().match(/^(\d+)\s*[-–:.]\s*(.+)$/);
  if (match) {
    return {
      score: match[1],
      label: match[2].trim(),
    };
  }

  return {
    score: String(fallbackIndex + 1),
    label: option.trim(),
  };
};

const LikertScaleSelector: React.FC<Props> = ({
  options,
  value,
  onChange,
  disabled = false,
}) => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const normalizedOptions = getNormalizedLikertOptions(options);
  const selectedTrimmed = value.trim();

  const styles = StyleSheet.create({
    container: {
      gap: spacing.xs,
    },
    hint: {
      ...typography.caption,
      color: colors.textMuted,
    },
    optionGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    optionButton: {
      flexGrow: 1,
      minWidth: 96,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
      alignItems: 'center',
      gap: 4,
    },
    optionButtonActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    optionButtonDisabled: {
      opacity: 0.65,
    },
    scoreBadge: {
      width: 26,
      height: 26,
      borderRadius: radius.pill,
      backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.08)' : colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scoreBadgeActive: {
      backgroundColor: colors.primary,
    },
    scoreText: {
      ...typography.label,
      color: colors.text,
    },
    scoreTextActive: {
      color: '#fff',
    },
    optionLabel: {
      ...typography.caption,
      color: colors.textMuted,
      textAlign: 'center',
      fontWeight: '600',
    },
    optionLabelActive: {
      color: colors.primary,
      fontWeight: '700',
    },
  });

  return (
    <View style={styles.container}>
      <Text style={styles.hint}>Select one rating on the Likert scale:</Text>
      <View style={styles.optionGrid}>
        {normalizedOptions.map((option, index) => {
          const isSelected = selectedTrimmed === option;
          const { score, label } = parseOptionParts(option, index);

          return (
            <TouchableOpacity
              key={`${option}-${index}`}
              style={[
                styles.optionButton,
                isSelected && styles.optionButtonActive,
                disabled && styles.optionButtonDisabled,
              ]}
              onPress={() => onChange(option)}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected, disabled }}
              accessibilityLabel={option}
            >
              <View style={[styles.scoreBadge, isSelected && styles.scoreBadgeActive]}>
                <Text style={[styles.scoreText, isSelected && styles.scoreTextActive]}>{score}</Text>
              </View>
              <Text style={[styles.optionLabel, isSelected && styles.optionLabelActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

export default LikertScaleSelector;

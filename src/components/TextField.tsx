import React, { ReactNode, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';

import { useAppTheme } from '../context/ThemeContext';

interface Props extends TextInputProps {
  label: string;
  hint?: string;
  rightAccessory?: ReactNode;
}

const TextField: React.FC<Props> = ({
  label,
  hint,
  style,
  rightAccessory,
  onFocus,
  onBlur,
  ...props
}) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const [isFocused, setIsFocused] = useState(false);
  const isMultiline = Boolean(props.multiline);

  const styles = StyleSheet.create({
    wrapper: {
      marginBottom: spacing.lg,
      width: '100%',
    },
    label: {
      ...typography.label,
      marginBottom: spacing.sm,
    },
    inputContainer: {
      minHeight: 54,
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: isFocused ? colors.primary : colors.border,
      overflow: 'hidden',
      paddingRight: rightAccessory ? spacing.xs : 0,
    },
    inputContainerMultiline: {
      minHeight: 120,
      alignItems: 'flex-start',
      paddingTop: spacing.xs,
      paddingBottom: spacing.xs,
    },
    input: {
      flex: 1,
      minWidth: 0,
      alignSelf: 'stretch',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      color: colors.text,
      fontSize: 16,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
    },
    inputMultiline: {
      minHeight: 96,
      textAlignVertical: 'top',
    },
    accessory: {
      flexShrink: 0,
      alignSelf: 'stretch',
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: spacing.xs,
      paddingRight: spacing.xs,
    },
    hint: {
      ...typography.caption,
      marginTop: spacing.sm,
    },
  });

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputContainer, isMultiline && styles.inputContainerMultiline]}>
        <TextInput
          style={[styles.input, isMultiline && styles.inputMultiline, style]}
          placeholderTextColor={colors.textSoft}
          onFocus={(event) => {
            setIsFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            onBlur?.(event);
          }}
          {...props}
        />
        {rightAccessory ? <View style={styles.accessory}>{rightAccessory}</View> : null}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
};

export default TextField;

import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { useAppTheme } from '../context/ThemeContext';
import { useResponsiveLayout } from '../utils/responsive';

type Props = {
  label: string;
  value?: string;
  placeholder: string;
  options: string[];
  visible: boolean;
  title: string;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (value: string) => void;
  disabled?: boolean;
  hint?: string;
};

const SelectField: React.FC<Props> = ({
  label,
  value,
  placeholder,
  options,
  visible,
  title,
  onOpen,
  onClose,
  onSelect,
  disabled = false,
  hint,
}) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isWide } = useResponsiveLayout();

  const styles = StyleSheet.create({
    wrapper: {
      marginBottom: spacing.lg,
      width: '100%',
    },
    label: {
      ...typography.label,
      marginBottom: spacing.sm,
    },
    trigger: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    triggerDisabled: {
      opacity: 0.55,
    },
    triggerValue: {
      ...typography.body,
      flex: 1,
      minWidth: 0,
      color: value ? colors.text : colors.textSoft,
      paddingRight: spacing.md,
    },
    hint: {
      ...typography.caption,
      marginTop: spacing.sm,
      color: colors.textMuted,
    },
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
      justifyContent: isWide ? 'center' : 'flex-end',
      paddingHorizontal: isWide ? spacing.lg : 0,
    },
    bottomSheet: {
      width: '100%',
      maxWidth: isWide ? 560 : undefined,
      alignSelf: 'center',
      maxHeight: '75%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderBottomLeftRadius: isWide ? radius.xl : 0,
      borderBottomRightRadius: isWide ? radius.xl : 0,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xl,
    },
    handle: {
      alignSelf: 'center',
      width: 52,
      height: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.border,
      marginBottom: spacing.md,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    modalTitle: {
      ...typography.sectionTitle,
      flex: 1,
      paddingRight: spacing.md,
    },
    closeButton: {
      padding: spacing.xs,
    },
    optionsList: {
      gap: spacing.sm,
    },
    optionButton: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    optionActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    optionText: {
      ...typography.body,
      color: colors.text,
    },
    optionTextActive: {
      color: colors.primary,
      fontWeight: '700',
    },
  });

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={[styles.trigger, disabled && styles.triggerDisabled]}
        onPress={onOpen}
        activeOpacity={0.85}
        disabled={disabled}
      >
        <Text style={styles.triggerValue}>{value || placeholder}</Text>
        <MaterialCommunityIcons name="chevron-down" size={22} color={colors.primary} />
      </TouchableOpacity>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}

      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <Pressable style={styles.overlay} onPress={onClose}>
          <Pressable style={styles.bottomSheet} onPress={() => {}}>
            <View style={styles.handle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{title}</Text>
              <TouchableOpacity style={styles.closeButton} onPress={onClose}>
                <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.optionsList}>
              {options.map((option) => {
                const isActive = option === value;
                return (
                  <TouchableOpacity
                    key={option}
                    style={[styles.optionButton, isActive && styles.optionActive]}
                    onPress={() => {
                      onSelect(option);
                      onClose();
                    }}
                    activeOpacity={0.9}
                  >
                    <Text style={[styles.optionText, isActive && styles.optionTextActive]}>{option}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

export default SelectField;

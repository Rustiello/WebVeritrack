import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import CustomButton from '../../components/CustomButton';
import { useAppTheme } from '../../context/ThemeContext';
import { AuthStackParamList } from '../../models/types';
import { clearStoredCreatorRequestCode, setStoredAccountMode } from '../../services/preAuthOnboardingService';
import { useResponsiveLayout } from '../../utils/responsive';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'UseMode'>;
};

const UseModeScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isWide } = useResponsiveLayout();
  const [loadingMode, setLoadingMode] = useState<'attendee' | 'creator' | null>(null);

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      flexGrow: 1,
      padding: isWide ? spacing.xl : spacing.lg,
      justifyContent: 'center',
    },
    shell: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
    hero: {
      backgroundColor: colors.primary,
      borderRadius: radius.xl,
      padding: spacing['2xl'],
      marginBottom: spacing.xl,
    },
    badge: {
      width: 58,
      height: 58,
      borderRadius: radius.lg,
      backgroundColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.8)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    title: {
      ...typography.hero,
      color: '#fff',
      marginBottom: spacing.sm,
    },
    subtitle: {
      ...typography.body,
      color: 'rgba(255,255,255,0.84)',
    },
    optionCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.xl,
      gap: spacing.sm,
      marginBottom: spacing.lg,
    },
    optionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    optionIcon: {
      width: 50,
      height: 50,
      borderRadius: radius.lg,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionTitle: {
      ...typography.bodyStrong,
      flex: 1,
    },
    optionCopy: {
      ...typography.body,
      color: colors.textMuted,
    },
    footer: {
      ...typography.caption,
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: spacing.md,
    },
  });

  const handleContinue = async (mode: 'attendee' | 'creator') => {
    try {
      setLoadingMode(mode);
      await setStoredAccountMode(mode);

      if (mode === 'attendee') {
        await clearStoredCreatorRequestCode();
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });
        return;
      }

      navigation.reset({
        index: 0,
        routes: [{ name: 'CreatorRequest' }],
      });
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={styles.shell}>
      <View style={styles.hero}>
        <View style={styles.badge}>
          <MaterialCommunityIcons name="account-switch-outline" size={28} color="#fff" />
        </View>
        <Text style={styles.eyebrow}>Welcome</Text>
        <Text style={styles.title}>Are you a professor?</Text>
        <Text style={styles.subtitle}>Tell us how you will use VeriTrack. Professors can request admin access for review.</Text>
      </View>

      <TouchableOpacity activeOpacity={0.9} style={styles.optionCard} onPress={() => void handleContinue('attendee')}>
        <View style={styles.optionHeader}>
          <View style={styles.optionIcon}>
            {loadingMode === 'attendee' ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <MaterialCommunityIcons name="calendar-check-outline" size={24} color={colors.primary} />
            )}
          </View>
          <Text style={styles.optionTitle}>No, I am not a professor</Text>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </View>
        <Text style={styles.optionCopy}>Continue to sign in or create your attendee account to view events, scan attendance, and collect certificates.</Text>
      </TouchableOpacity>

      <TouchableOpacity activeOpacity={0.9} style={styles.optionCard} onPress={() => void handleContinue('creator')}>
        <View style={styles.optionHeader}>
          <View style={styles.optionIcon}>
            {loadingMode === 'creator' ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <MaterialCommunityIcons name="clipboard-account-outline" size={24} color={colors.primary} />
            )}
          </View>
          <Text style={styles.optionTitle}>Yes, I am a professor</Text>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </View>
        <Text style={styles.optionCopy}>Request admin access. Your request status will stay on this device while it is reviewed.</Text>
      </TouchableOpacity>

      <CustomButton title="Continue to sign in" onPress={() => void handleContinue('attendee')} />
      <Text style={styles.footer}>Professor admin-access requests are reviewed manually before activation.</Text>
      </View>
    </ScrollView>
  );
};

export default UseModeScreen;

import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import CustomButton from '../../components/CustomButton';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { completeAdminOnboarding } from '../../services/authService';
import { useResponsiveLayout } from '../../utils/responsive';

const AdminOnboardingScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isWide } = useResponsiveLayout();
  const { userProfile } = useAuth();
  const [fullName, setFullName] = useState(userProfile?.displayName ?? '');
  const [department, setDepartment] = useState(userProfile?.department ?? '');
  const [telegramContact, setTelegramContact] = useState(userProfile?.adminTelegramContact ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, justifyContent: 'center', padding: isWide ? spacing.xl : spacing.lg, gap: spacing.xl },
    shell: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: spacing.xl },
    hero: { backgroundColor: colors.secondary, borderRadius: radius.xl, padding: spacing['2xl'], gap: spacing.sm },
    badge: { width: 58, height: 58, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
    eyebrow: { ...typography.caption, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: 0.8 },
    title: { ...typography.hero, color: '#fff' },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    form: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: spacing.xl },
    formTitle: { ...typography.title, marginBottom: spacing.xs },
    formCopy: { ...typography.body, color: colors.textMuted, marginBottom: spacing.lg },
    note: { ...typography.caption, color: colors.textMuted, marginTop: spacing.lg, textAlign: 'center' },
    error: { ...typography.caption, color: colors.error, marginBottom: spacing.md },
  });

  const handleComplete = async () => {
    try {
      setSaving(true);
      setError('');
      await completeAdminOnboarding({ displayName: fullName, department, telegramContact });
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'We could not save your admin setup.';
      setError(message);
      Alert.alert('Setup not saved', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.shell}>
        <View style={styles.hero}>
          <View style={styles.badge}><MaterialCommunityIcons name="shield-account-outline" size={30} color="#fff" /></View>
          <Text style={styles.eyebrow}>Admin Welcome</Text>
          <Text style={styles.title}>Complete your admin profile</Text>
          <Text style={styles.subtitle}>Before opening the admin tools, confirm the details the VeriTrack team can use to identify and contact you.</Text>
        </View>
        <View style={styles.form}>
          <Text style={styles.formTitle}>Your admin details</Text>
          <Text style={styles.formCopy}>These details are saved to your account and can be updated later from your profile.</Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <TextField label="Full Name" value={fullName} onChangeText={setFullName} autoCapitalize="words" placeholder="Juan dela Cruz" />
          <TextField label="Department" value={department} onChangeText={setDepartment} autoCapitalize="words" placeholder="College or department" />
          <TextField label="Telegram Contact Number" value={telegramContact} onChangeText={setTelegramContact} keyboardType="phone-pad" placeholder="+63 912 345 6789" />
          <CustomButton title="Save and open admin tools" onPress={() => void handleComplete()} loading={saving} />
          <Text style={styles.note}>This is a one-time setup. If you log out, sign in again with the same approved account.</Text>
        </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default AdminOnboardingScreen;

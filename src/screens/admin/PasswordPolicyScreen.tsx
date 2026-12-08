import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';

import Card from '../../components/Card';
import TextField from '../../components/TextField';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import {
  COMPANY_SIGNUP_POLICY_PRESET,
  DEFAULT_SIGNUP_POLICY,
  getSignupPolicyPreset,
  saveSignupPolicy,
  SignupMode,
  SignupPolicyConfig,
  subscribeToSignupPolicy,
} from '../../services/signupPolicyService';
import {
  DEFAULT_PASSWORD_REQUIREMENTS,
  savePasswordRequirements,
  subscribeToPasswordRequirements,
} from '../../services/passwordPolicyService';
import { PasswordRequirementsConfig } from '../../utils/passwordValidation';

const PasswordPolicyScreen: React.FC = () => {
  const { colors, mode, radius, spacing, typography } = useAppTheme();
  const hasAccess = useOrganizerAccess('admin');
  const navigation = useNavigation();
  const [signupPolicy, setSignupPolicy] = useState<SignupPolicyConfig>(DEFAULT_SIGNUP_POLICY);
  const [passwordRequirements, setPasswordRequirements] = useState<PasswordRequirementsConfig>(DEFAULT_PASSWORD_REQUIREMENTS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newProgramInputs, setNewProgramInputs] = useState<Record<number, string>>({});

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] + spacing.lg },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    hero: {
      backgroundColor: colors.secondary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
      marginBottom: spacing.lg,
    },
    body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    heading: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subheading: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.md,
    },
    backButtonText: { ...typography.label, color: '#fff' },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    sectionHeaderCopy: {
      flex: 1,
      gap: spacing.xs,
      paddingRight: spacing.sm,
    },
    sectionTitle: { ...typography.sectionTitle },
    sectionCopy: { ...typography.body, color: colors.textMuted },
    policyCard: { gap: spacing.xl },
    errorCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.error,
      padding: spacing.xl,
      gap: spacing.sm,
    },
    errorTitle: { ...typography.bodyStrong, color: colors.error },
    errorCopy: { ...typography.body },
    presetRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      flexWrap: 'wrap',
      marginTop: spacing.xs,
    },
    presetButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      backgroundColor: colors.surfaceMuted,
    },
    presetButtonActive: {
      borderColor: colors.primary,
      backgroundColor: mode === 'dark' ? 'rgba(59,130,246,0.16)' : '#DBEAFE',
    },
    presetButtonText: { ...typography.label, color: colors.textMuted },
    presetButtonTextActive: { color: colors.primary },
    settingBlock: {
      gap: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      marginTop: spacing.xs,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: spacing.xs,
    },
    switchCopyWrap: {
      flex: 1,
      gap: spacing.xs,
    },
    switchTitle: { ...typography.bodyStrong, color: colors.text },
    switchCopy: { ...typography.caption, color: colors.textMuted },
    helperText: { ...typography.caption, color: colors.textMuted },
    optionsCard: {
      gap: spacing.lg,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.lg,
    },
    optionsInput: {
      minHeight: 110,
      textAlignVertical: 'top',
    },
    mappingCard: {
      gap: spacing.lg,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      padding: spacing.lg,
    },
    programList: {
      gap: spacing.sm,
    },
    programChipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    programChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingLeft: spacing.md,
      paddingRight: spacing.sm,
      paddingVertical: spacing.sm,
      alignSelf: 'flex-start',
    },
    programChipText: {
      ...typography.caption,
      color: colors.text,
      fontWeight: '700',
    },
    programChipRemove: {
      width: 24,
      height: 24,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.16)' : '#FEE2E2',
    },
    programRemoveButton: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.16)' : '#FEE2E2',
    },
    programAddRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.sm,
    },
    programAddField: {
      flex: 1,
    },
    programHint: {
      ...typography.caption,
      color: colors.textMuted,
      lineHeight: 18,
    },
    mappingHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    mappingTitle: { ...typography.bodyStrong, color: colors.text, flex: 1 },
    mappingRemoveButton: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.16)' : '#FEE2E2',
    },
    mappingAddButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignSelf: 'flex-start',
    },
    mappingAddButtonText: { ...typography.label, color: colors.text },
    requirementCard: {
      gap: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.lg,
    },
    previewCard: { gap: spacing.lg },
    previewRow: {
      gap: spacing.xs,
      paddingBottom: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    previewLabel: { ...typography.caption, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
    previewValue: { ...typography.bodyStrong, color: colors.text },
    previewProgramList: {
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    previewProgramItem: {
      gap: spacing.xs,
      paddingVertical: spacing.xs,
    },
    previewProgramChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    previewProgramChip: {
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
    },
    previewProgramMeta: {
      ...typography.caption,
      color: colors.textMuted,
      marginTop: 2,
    },
    sectionSaveButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignSelf: 'flex-start',
    },
    sectionSaveButtonDisabled: { opacity: 0.55 },
    sectionSaveButtonText: { ...typography.label, color: colors.text },
    overallSaveWrap: {
      marginTop: spacing.sm,
      paddingTop: spacing.sm,
    },
    overallSaveButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    overallSaveButtonDisabled: {
      opacity: 0.55,
    },
    overallSaveButtonText: {
      ...typography.bodyStrong,
      color: '#fff',
    },
  });

  useEffect(() => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }

    setRefreshing(true);
    setLoadError(null);

    const unsubscribeSignupPolicy = subscribeToSignupPolicy(
      (config) => {
        setSignupPolicy(config);
        setLoading(false);
        setRefreshing(false);
      },
      (error) => {
        console.error(error);
        const message = error instanceof Error ? error.message : 'Please try again in a moment.';
        setSignupPolicy(DEFAULT_SIGNUP_POLICY);
        setLoadError(message);
        setLoading(false);
        setRefreshing(false);
      }
    );

    const unsubscribePasswordPolicy = subscribeToPasswordRequirements(
      (config) => {
        setPasswordRequirements(config);
        setLoading(false);
        setRefreshing(false);
      },
      (error) => {
        console.error(error);
        const message = error instanceof Error ? error.message : 'Please try again in a moment.';
        setPasswordRequirements(DEFAULT_PASSWORD_REQUIREMENTS);
        setLoadError(message);
        setLoading(false);
        setRefreshing(false);
      }
    );

    return () => {
      unsubscribeSignupPolicy();
      unsubscribePasswordPolicy();
    };
  }, [hasAccess]);

  const handleRefresh = () => {
    setRefreshing(true);
    setLoadError(null);
  };

  const applyPreset = (presetMode: SignupMode) => {
    setSignupPolicy(getSignupPolicyPreset(presetMode));
  };

  const updateField = <K extends keyof SignupPolicyConfig>(key: K, value: SignupPolicyConfig[K]) => {
    setSignupPolicy((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const updatePasswordRequirement = <K extends keyof PasswordRequirementsConfig>(
    key: K,
    value: PasswordRequirementsConfig[K]
  ) => {
    setPasswordRequirements((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const parsedLevelOptions = useMemo(
    () => signupPolicy.levelOptions.filter(Boolean).join(', '),
    [signupPolicy.levelOptions]
  );

  const updateOptions = (key: 'levelOptions', rawValue: string) => {
    const normalized = rawValue
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    setSignupPolicy((current) => ({
      ...current,
      [key]: normalized,
    }));
  };

  const updateDepartmentProgramOption = (
    index: number,
    key: 'department' | 'programs',
    rawValue: string
  ) => {
    setSignupPolicy((current) => ({
      ...current,
      departmentProgramOptions: current.departmentProgramOptions.map((item, itemIndex) => {
        if (itemIndex !== index) {
          return item;
        }

        if (key === 'department') {
          return {
            ...item,
            department: rawValue,
          };
        }

        return {
          ...item,
          programs: rawValue
            .split('\n')
            .map((program) => program.trim())
            .filter(Boolean),
        };
      }),
    }));
  };

  const updateDepartmentProgramDraft = (index: number, value: string) => {
    setNewProgramInputs((current) => ({
      ...current,
      [index]: value,
    }));
  };

  const addDepartmentProgramValue = (index: number) => {
    const draft = (newProgramInputs[index] ?? '').trim();
    if (!draft) {
      return;
    }

    setSignupPolicy((current) => ({
      ...current,
      departmentProgramOptions: current.departmentProgramOptions.map((item, itemIndex) => {
        if (itemIndex !== index) {
          return item;
        }

        return {
          ...item,
          programs: Array.from(new Set([...item.programs, draft])),
        };
      }),
    }));

    updateDepartmentProgramDraft(index, '');
  };

  const removeDepartmentProgramValue = (index: number, programIndex: number) => {
    setSignupPolicy((current) => ({
      ...current,
      departmentProgramOptions: current.departmentProgramOptions.map((item, itemIndex) => {
        if (itemIndex !== index) {
          return item;
        }

        return {
          ...item,
          programs: item.programs.filter((_, currentIndex) => currentIndex !== programIndex),
        };
      }),
    }));
  };

  const addDepartmentProgramOption = () => {
    setSignupPolicy((current) => ({
      ...current,
      departmentProgramOptions: [
        ...current.departmentProgramOptions,
        {
          department: '',
          programs: [],
        },
      ],
    }));
  };

  const removeDepartmentProgramOption = (index: number) => {
    setSignupPolicy((current) => ({
      ...current,
      departmentProgramOptions: current.departmentProgramOptions.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const handleMinimumLengthChange = (value: string) => {
    const digitsOnly = value.replace(/[^\d]/g, '');
    const parsedValue = Number.parseInt(digitsOnly, 10);

    updatePasswordRequirement(
      'minimumLength',
      Number.isNaN(parsedValue) ? DEFAULT_PASSWORD_REQUIREMENTS.minimumLength : Math.min(32, Math.max(1, parsedValue))
    );
  };

  const handleAttendeeDeviceLockHoursChange = (value: string) => {
    const digitsOnly = value.replace(/[^\d]/g, '');
    const parsedValue = Number.parseInt(digitsOnly, 10);

    updateField(
      'attendeeDeviceLockHours',
      Number.isNaN(parsedValue) ? DEFAULT_SIGNUP_POLICY.attendeeDeviceLockHours : Math.min(720, Math.max(1, parsedValue))
    );
  };

  const saveSignupPolicySection = async (sectionKey: string, patch: Partial<SignupPolicyConfig>, successMessage: string) => {
    try {
      setSavingSection(sectionKey);
      await saveSignupPolicy({
        ...signupPolicy,
        ...patch,
      });
      Alert.alert('Policy saved', successMessage);
    } catch (error) {
      console.error(error);
      Alert.alert('Save failed', 'We could not save this policy section right now.');
    } finally {
      setSavingSection(null);
    }
  };

  const savePasswordSection = async () => {
    try {
      setSavingSection('passwordRequirements');
      await savePasswordRequirements(passwordRequirements);
      Alert.alert('Policy saved', 'Password requirements have been updated.');
    } catch (error) {
      console.error(error);
      Alert.alert('Save failed', 'We could not save this policy section right now.');
    } finally {
      setSavingSection(null);
    }
  };

  const saveAllPolicies = async () => {
    try {
      setSavingSection('all');
      await Promise.all([
        saveSignupPolicy(signupPolicy),
        savePasswordRequirements(passwordRequirements),
      ]);
      Alert.alert(
        'Policies saved',
        'All organization, sign-in lock, signup field, field option, and password settings have been updated.'
      );
    } catch (error) {
      console.error(error);
      Alert.alert('Save failed', 'We could not save all policy sections right now.');
    } finally {
      setSavingSection(null);
    }
  };

  if (!hasAccess) {
    return null;
  }

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={colors.primary} />}
    >
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Admin Controls</Text>
        <Text style={styles.heading}>Signup, session, and password policy</Text>
        <Text style={styles.subheading}>
          Control signup mode, attendee and organizer device lock timing, profile field labels, and the password requirements new users must satisfy.
        </Text>
      </View>

      <View style={styles.body}>
        {loadError ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorTitle}>Unable to load signup policy</Text>
            <Text style={styles.errorCopy}>{loadError}</Text>
          </Card>
        ) : null}

        <Card style={styles.policyCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>Organization settings</Text>
              <Text style={styles.sectionCopy}>
                Pick a preset, then adjust the organization name and email restrictions for signup.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.sectionSaveButton, savingSection === 'organization' && styles.sectionSaveButtonDisabled]}
              onPress={() => void saveSignupPolicySection(
                'organization',
                {
                  mode: signupPolicy.mode,
                  organizationName: signupPolicy.organizationName,
                  emailRestrictionMode: signupPolicy.emailRestrictionMode,
                  allowedEmailDomain: signupPolicy.allowedEmailDomain,
                  requireEmailVerification: signupPolicy.requireEmailVerification,
                },
                'Organization settings have been updated.'
              )}
              disabled={Boolean(savingSection)}
            >
              <MaterialCommunityIcons name="content-save-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionSaveButtonText}>{savingSection === 'organization' ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.presetRow}>
            {([
              { key: 'school' as const, label: 'School / NEU', icon: 'school-outline' },
              { key: 'company' as const, label: 'Company', icon: 'office-building-outline' },
            ]).map((preset) => {
              const active = signupPolicy.mode === preset.key;
              return (
                <TouchableOpacity
                  key={preset.key}
                  style={[styles.presetButton, active && styles.presetButtonActive]}
                  onPress={() => applyPreset(preset.key)}
                >
                  <MaterialCommunityIcons name={preset.icon as any} size={18} color={active ? colors.primary : colors.textMuted} />
                  <Text style={[styles.presetButtonText, active && styles.presetButtonTextActive]}>{preset.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TextField
            label="Organization name"
            placeholder={signupPolicy.mode === 'company' ? COMPANY_SIGNUP_POLICY_PRESET.organizationName : DEFAULT_SIGNUP_POLICY.organizationName}
            value={signupPolicy.organizationName}
            onChangeText={(value) => updateField('organizationName', value)}
            autoCapitalize="words"
          />

          <View style={styles.settingBlock}>
            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Restrict signup email</Text>
                <Text style={styles.switchCopy}>
                  Turn this on to require email addresses such as @neu.edu.ph. Turn it off to allow any valid email.
                </Text>
              </View>
              <Switch
                value={signupPolicy.emailRestrictionMode === 'domain'}
                onValueChange={(value) => updateField('emailRestrictionMode', value ? 'domain' : 'open')}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>

            {signupPolicy.emailRestrictionMode === 'domain' ? (
              <TextField
                label="Allowed email ending"
                placeholder="@neu.edu.ph"
                value={signupPolicy.allowedEmailDomain}
                onChangeText={(value) => updateField('allowedEmailDomain', value)}
                autoCapitalize="none"
                autoCorrect={false}
              />
            ) : (
              <Text style={styles.helperText}>Open email mode is active. Any valid email address can be used to sign up.</Text>
            )}
          </View>

          <View style={styles.settingBlock}>
            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Require email verification on signup</Text>
                <Text style={styles.switchCopy}>
                  Turn this on to send a verification link and hold new accounts until verified. Turn this off to bypass email verification completely after signup.
                </Text>
              </View>
              <Switch
                value={signupPolicy.requireEmailVerification}
                onValueChange={(value) => updateField('requireEmailVerification', value)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>
            {!signupPolicy.requireEmailVerification ? (
              <Text style={styles.helperText}>Email verification is bypassed. Newly created accounts enter the app immediately.</Text>
            ) : null}
          </View>
        </Card>

        <Card style={styles.policyCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>Attendee and organizer sign-in lock</Text>
              <Text style={styles.sectionCopy}>
                Keep attendee and organizer accounts tied to the device they signed in on so they cannot quickly swap accounts. Active attendee and organizer sessions are logout-locked during the lock window. Admin accounts are not affected.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.sectionSaveButton, savingSection === 'sessionLock' && styles.sectionSaveButtonDisabled]}
              onPress={() => void saveSignupPolicySection(
                'sessionLock',
                {
                  attendeeDeviceLockEnabled: signupPolicy.attendeeDeviceLockEnabled,
                  attendeeDeviceLockHours: signupPolicy.attendeeDeviceLockHours,
                },
                'The attendee and organizer sign-in lock has been updated.'
              )}
              disabled={Boolean(savingSection)}
            >
              <MaterialCommunityIcons name="content-save-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionSaveButtonText}>{savingSection === 'sessionLock' ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.requirementCard}>
            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Lock attendee and organizer sessions</Text>
                <Text style={styles.switchCopy}>
                  When enabled, attendee and organizer accounts cannot log out early and the same account cannot move to another device until the lock window ends.
                </Text>
              </View>
              <Switch
                value={signupPolicy.attendeeDeviceLockEnabled}
                onValueChange={(value) => updateField('attendeeDeviceLockEnabled', value)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>

            <TextField
              label="Lock duration in hours"
              placeholder="24"
              value={String(signupPolicy.attendeeDeviceLockHours)}
              onChangeText={handleAttendeeDeviceLockHoursChange}
              keyboardType="number-pad"
              editable={signupPolicy.attendeeDeviceLockEnabled}
              hint={
                signupPolicy.attendeeDeviceLockEnabled
                  ? 'Allowed range: 1 to 720 hours.'
                  : 'Enable the device lock first to change its duration.'
              }
            />
          </View>
        </Card>

        <Card style={styles.policyCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>Signup field labels</Text>
              <Text style={styles.sectionCopy}>
                Customize how the attendee profile form reads. For example, school can use Year Level and Section, while company can use Employment Level and Team.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.sectionSaveButton, savingSection === 'fieldLabels' && styles.sectionSaveButtonDisabled]}
              onPress={() => void saveSignupPolicySection(
                'fieldLabels',
                {
                  departmentLabel: signupPolicy.departmentLabel,
                  departmentPlaceholder: signupPolicy.departmentPlaceholder,
                  roleOrProgramLabel: signupPolicy.roleOrProgramLabel,
                  roleOrProgramPlaceholder: signupPolicy.roleOrProgramPlaceholder,
                  levelLabel: signupPolicy.levelLabel,
                  levelPlaceholder: signupPolicy.levelPlaceholder,
                  groupLabel: signupPolicy.groupLabel,
                  groupPlaceholder: signupPolicy.groupPlaceholder,
                },
                'Signup field labels have been updated.'
              )}
              disabled={Boolean(savingSection)}
            >
              <MaterialCommunityIcons name="content-save-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionSaveButtonText}>{savingSection === 'fieldLabels' ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
          </View>

          <TextField
            label="Department field label"
            placeholder="Department"
            value={signupPolicy.departmentLabel}
            onChangeText={(value) => updateField('departmentLabel', value)}
          />

          <TextField
            label="Department field placeholder"
            placeholder="Select your department"
            value={signupPolicy.departmentPlaceholder}
            onChangeText={(value) => updateField('departmentPlaceholder', value)}
          />

          <TextField
            label="Program / role field label"
            placeholder="Program"
            value={signupPolicy.roleOrProgramLabel}
            onChangeText={(value) => updateField('roleOrProgramLabel', value)}
          />

          <TextField
            label="Program / role field placeholder"
            placeholder="Select your program"
            value={signupPolicy.roleOrProgramPlaceholder}
            onChangeText={(value) => updateField('roleOrProgramPlaceholder', value)}
          />

          <TextField
            label="Level field label"
            placeholder="Year Level"
            value={signupPolicy.levelLabel}
            onChangeText={(value) => updateField('levelLabel', value)}
          />

          <TextField
            label="Level field placeholder"
            placeholder="Select your level"
            value={signupPolicy.levelPlaceholder}
            onChangeText={(value) => updateField('levelPlaceholder', value)}
          />

          <TextField
            label="Group field label"
            placeholder="Section"
            value={signupPolicy.groupLabel}
            onChangeText={(value) => updateField('groupLabel', value)}
          />

          <TextField
            label="Group field placeholder"
            placeholder="Enter your section"
            value={signupPolicy.groupPlaceholder}
            onChangeText={(value) => updateField('groupPlaceholder', value)}
          />
        </Card>

        <Card style={styles.policyCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>Field options</Text>
              <Text style={styles.sectionCopy}>
                Define each {signupPolicy.departmentLabel.toLowerCase()} and the exact {signupPolicy.roleOrProgramLabel.toLowerCase()} choices that belong to it.
                Signup and event creation audience filters both follow this saved department list.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.sectionSaveButton, savingSection === 'fieldOptions' && styles.sectionSaveButtonDisabled]}
              onPress={() => void saveSignupPolicySection(
                'fieldOptions',
                {
                  departmentProgramOptions: signupPolicy.departmentProgramOptions,
                  levelOptions: signupPolicy.levelOptions,
                },
                'Field options have been updated.'
              )}
              disabled={Boolean(savingSection)}
            >
              <MaterialCommunityIcons name="content-save-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionSaveButtonText}>{savingSection === 'fieldOptions' ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.optionsCard}>
            {signupPolicy.departmentProgramOptions.map((item, index) => (
              <View key={`department-program-${index}`} style={styles.mappingCard}>
                <View style={styles.mappingHeader}>
                  <Text style={styles.mappingTitle}>
                    {item.department.trim() || `${signupPolicy.departmentLabel} ${index + 1}`}
                  </Text>
                  <TouchableOpacity
                    style={styles.mappingRemoveButton}
                    onPress={() => removeDepartmentProgramOption(index)}
                  >
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                  </TouchableOpacity>
                </View>

                <TextField
                  label={signupPolicy.departmentLabel}
                  placeholder={signupPolicy.departmentPlaceholder}
                  value={item.department}
                  onChangeText={(value) => updateDepartmentProgramOption(index, 'department', value)}
                />

                <View style={styles.programList}>
                  <View style={styles.programChipRow}>
                    {item.programs.map((program, programIndex) => (
                      <View key={`${item.department || index}-program-${programIndex}`} style={styles.programChip}>
                        <Text style={styles.programChipText}>{program}</Text>
                        <TouchableOpacity
                          style={styles.programChipRemove}
                          onPress={() => removeDepartmentProgramValue(index, programIndex)}
                        >
                          <MaterialCommunityIcons name="close" size={14} color={colors.error} />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                  <View style={styles.programAddRow}>
                    <View style={styles.programAddField}>
                      <TextField
                        label={item.programs.length ? 'Add another option' : `${signupPolicy.roleOrProgramLabel} option`}
                        placeholder={`Enter ${signupPolicy.roleOrProgramLabel.toLowerCase()} name`}
                        value={newProgramInputs[index] ?? ''}
                        onChangeText={(value) => updateDepartmentProgramDraft(index, value)}
                        onSubmitEditing={() => addDepartmentProgramValue(index)}
                        returnKeyType="done"
                      />
                    </View>
                    <TouchableOpacity style={styles.mappingAddButton} onPress={() => addDepartmentProgramValue(index)}>
                      <MaterialCommunityIcons name="plus" size={18} color={colors.primary} />
                      <Text style={styles.mappingAddButtonText}>Add</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.programHint}>
                    Add each {signupPolicy.roleOrProgramLabel.toLowerCase()} one at a time. This avoids problems with commas inside names.
                  </Text>
                </View>
              </View>
            ))}

            <TouchableOpacity style={styles.mappingAddButton} onPress={addDepartmentProgramOption}>
              <MaterialCommunityIcons name="plus" size={18} color={colors.primary} />
              <Text style={styles.mappingAddButtonText}>Add {signupPolicy.departmentLabel}</Text>
            </TouchableOpacity>

            <TextField
              label={`${signupPolicy.levelLabel} options`}
              placeholder="1st Year, 2nd Year, 3rd Year"
              value={parsedLevelOptions}
              onChangeText={(value) => updateOptions('levelOptions', value)}
              multiline
              style={styles.optionsInput}
            />

            <Text style={styles.helperText}>
              The {signupPolicy.groupLabel.toLowerCase()} field stays as free text so users can type the exact section, team, or unit they belong to.
            </Text>
          </View>
        </Card>

        <Card style={styles.policyCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>Password requirements</Text>
              <Text style={styles.sectionCopy}>
                Choose which password checks are enforced during signup. The signup screen already follows these saved rules.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.sectionSaveButton, savingSection === 'passwordRequirements' && styles.sectionSaveButtonDisabled]}
              onPress={() => void savePasswordSection()}
              disabled={Boolean(savingSection)}
            >
              <MaterialCommunityIcons name="content-save-outline" size={18} color={colors.primary} />
              <Text style={styles.sectionSaveButtonText}>{savingSection === 'passwordRequirements' ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.requirementCard}>
            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Require uppercase letter</Text>
                <Text style={styles.switchCopy}>Examples: A-Z</Text>
              </View>
              <Switch
                value={passwordRequirements.requireUppercase}
                onValueChange={(value) => updatePasswordRequirement('requireUppercase', value)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Require lowercase letter</Text>
                <Text style={styles.switchCopy}>Examples: a-z</Text>
              </View>
              <Switch
                value={passwordRequirements.requireLowercase}
                onValueChange={(value) => updatePasswordRequirement('requireLowercase', value)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Require number</Text>
                <Text style={styles.switchCopy}>Examples: 0-9</Text>
              </View>
              <Switch
                value={passwordRequirements.requireNumericCharacter}
                onValueChange={(value) => updatePasswordRequirement('requireNumericCharacter', value)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Require special character</Text>
                <Text style={styles.switchCopy}>Examples: ! @ # $ %</Text>
              </View>
              <Switch
                value={passwordRequirements.requireSpecialCharacter}
                onValueChange={(value) => updatePasswordRequirement('requireSpecialCharacter', value)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchCopyWrap}>
                <Text style={styles.switchTitle}>Require minimum length</Text>
                <Text style={styles.switchCopy}>Set the number of characters users must enter.</Text>
              </View>
              <Switch
                value={passwordRequirements.requireMinimumLength}
                onValueChange={(value) => updatePasswordRequirement('requireMinimumLength', value)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>

            <TextField
              label="Minimum password length"
              placeholder="8"
              value={String(passwordRequirements.minimumLength)}
              onChangeText={handleMinimumLengthChange}
              keyboardType="number-pad"
              editable={passwordRequirements.requireMinimumLength}
              hint={
                passwordRequirements.requireMinimumLength
                  ? 'Allowed range: 1 to 32 characters.'
                  : 'Minimum length is currently disabled.'
              }
            />
          </View>
        </Card>

        <Card style={styles.previewCard}>
          <Text style={styles.sectionTitle}>Signup preview</Text>

          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Mode</Text>
            <Text style={styles.previewValue}>{signupPolicy.mode === 'school' ? 'School / NEU' : 'Company'}</Text>
          </View>

          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Email rule</Text>
            <Text style={styles.previewValue}>
              {signupPolicy.emailRestrictionMode === 'domain'
                ? `Email must end in ${signupPolicy.allowedEmailDomain || '@your-domain.com'}`
                : 'Open email signup'}
            </Text>
          </View>

          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Fields shown</Text>
            <Text style={styles.previewValue}>
              {signupPolicy.departmentLabel}, {signupPolicy.roleOrProgramLabel}, {signupPolicy.levelLabel}, {signupPolicy.groupLabel}
            </Text>
          </View>

          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Audience source</Text>
            <View style={styles.previewProgramList}>
              <Text style={styles.previewValue}>
                {signupPolicy.departmentProgramOptions.length}{' '}
                {signupPolicy.departmentProgramOptions.length === 1 ? 'department' : 'departments'} with department-specific{' '}
                {signupPolicy.roleOrProgramLabel.toLowerCase()} options
              </Text>
              {signupPolicy.departmentProgramOptions.slice(0, 3).map((item) => (
                <View key={`${item.department}-preview`} style={styles.previewProgramItem}>
                  <Text style={styles.previewProgramItem}>
                    {item.department.trim() || 'Untitled department'}
                  </Text>
                  <View style={styles.previewProgramChips}>
                    {item.programs.length ? (
                      item.programs.map((program) => (
                        <View key={`${item.department}-preview-${program}`} style={styles.previewProgramChip}>
                          <Text style={styles.previewValue}>{program}</Text>
                        </View>
                      ))
                    ) : (
                      <Text style={styles.previewProgramMeta}>
                        No {signupPolicy.roleOrProgramLabel.toLowerCase()} options yet
                      </Text>
                    )}
                  </View>
                </View>
              ))}
              {signupPolicy.departmentProgramOptions.length > 3 ? (
                <Text style={styles.previewProgramMeta}>
                  +{signupPolicy.departmentProgramOptions.length - 3} more department{signupPolicy.departmentProgramOptions.length - 3 === 1 ? '' : 's'}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Password rules</Text>
            <Text style={styles.previewValue}>
              {[
                passwordRequirements.requireUppercase ? 'uppercase' : null,
                passwordRequirements.requireLowercase ? 'lowercase' : null,
                passwordRequirements.requireNumericCharacter ? 'number' : null,
                passwordRequirements.requireSpecialCharacter ? 'special character' : null,
                passwordRequirements.requireMinimumLength ? `min ${passwordRequirements.minimumLength} chars` : null,
              ].filter(Boolean).join(', ') || 'No password restrictions'}
            </Text>
          </View>

          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>Email verification</Text>
            <Text style={styles.previewValue}>
              {signupPolicy.requireEmailVerification
                ? 'Required before workspace access'
                : 'Bypassed (users enter immediately after signup)'}
            </Text>
          </View>

          <View style={styles.previewRow}>
            <Text style={styles.previewLabel}>User device lock</Text>
            <Text style={styles.previewValue}>
              {signupPolicy.attendeeDeviceLockEnabled
                ? `Enabled for ${signupPolicy.attendeeDeviceLockHours} hour${signupPolicy.attendeeDeviceLockHours === 1 ? '' : 's'} after each attendee or organizer sign-in`
                : 'Disabled'}
            </Text>
          </View>
        </Card>

        <View style={styles.overallSaveWrap}>
          <TouchableOpacity
            style={[styles.overallSaveButton, savingSection === 'all' && styles.overallSaveButtonDisabled]}
            onPress={() => void saveAllPolicies()}
            disabled={Boolean(savingSection)}
          >
            <MaterialCommunityIcons name="content-save-all-outline" size={20} color="#fff" />
            <Text style={styles.overallSaveButtonText}>{savingSection === 'all' ? 'Saving Everything...' : 'Save All Policies'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
};

export default PasswordPolicyScreen;

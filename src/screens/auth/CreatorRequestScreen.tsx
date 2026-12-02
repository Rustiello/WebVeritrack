import React, { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import CustomButton from '../../components/CustomButton';
import TextField from '../../components/TextField';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { AuthStackParamList } from '../../models/types';
import { submitCreatorRequest } from '../../services/creatorRequestService';
import {
  clearPreAuthOnboardingState,
  clearStoredAccountMode,
  setStoredAccountMode,
  setStoredCreatorRequestCode,
} from '../../services/preAuthOnboardingService';
import { logOut, signIn, signUp } from '../../services/authService';
import { DEFAULT_PASSWORD_REQUIREMENTS } from '../../services/passwordPolicyService';
import { validatePassword } from '../../utils/passwordValidation';
import { useResponsiveLayout } from '../../utils/responsive';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'CreatorRequest'>;
};

const getCreatorRequestSubmissionError = (error: unknown): string => {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? (error as { code?: unknown }).code
    : undefined;

  if (code === 'auth/admin-restricted-operation') {
    return 'Account creation is currently restricted by Firebase. An administrator must allow end-user account creation in Firebase Authentication before professor requests can be submitted.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/password sign-up is disabled in Firebase Authentication. Enable it in Firebase Console > Authentication > Sign-in method.';
  }
  if (code === 'auth/network-request-failed') {
    return 'We could not reach Firebase Authentication. Check this device’s internet connection, disable any VPN or captive Wi-Fi portal, then try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This email already has an account. Sign in instead, or use a different NEU email address.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'This email already has an account, but the password is incorrect. Enter the password for that existing account, or reset its password before submitting the request.';
  }
  if (code === 'auth/invalid-email') {
    return 'Enter a valid NEU email address before submitting your request.';
  }
  if (code === 'firestore/permission-denied') {
    return 'Firebase denied the creator-request write. Please update the app and try again.';
  }

  return error instanceof Error ? error.message : 'We could not submit your request right now.';
};

const CreatorRequestScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isWide, isCompact } = useResponsiveLayout();
  const { user, userProfile } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [requestReason, setRequestReason] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const passwordValidation = useMemo(
    () => validatePassword(password, DEFAULT_PASSWORD_REQUIREMENTS),
    [password]
  );
  const passwordsMatch = !confirmPassword || password === confirmPassword;
  const passwordRequirements = [
    { label: 'At least 8 characters', met: passwordValidation.requireMinimumLength },
    { label: 'One uppercase letter', met: passwordValidation.requireUppercase },
    { label: 'One lowercase letter', met: passwordValidation.requireLowercase },
    { label: 'One number', met: passwordValidation.requireNumericCharacter },
    { label: 'One special character', met: passwordValidation.requireSpecialCharacter },
  ];

  const isResubmission = Boolean(user && userProfile?.adminAccessRequestStatus === 'rejected');
  const usesExistingCreatorAccount = Boolean(user && userProfile?.accountMode === 'creator');

  useEffect(() => {
    if (!isResubmission) {
      return;
    }

    setFullName(userProfile?.displayName ?? user?.displayName ?? '');
    setEmail(userProfile?.email ?? user?.email ?? '');
    setContactNumber('');
    setRequestReason('');
  }, [isResubmission, user?.displayName, user?.email, userProfile?.displayName, userProfile?.email]);

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: isWide ? spacing.xl : 0,
      paddingVertical: isWide ? spacing['2xl'] : 0,
      paddingBottom: isWide ? spacing['2xl'] : spacing.xl,
    },
    shell: {
      width: '100%',
      maxWidth: isWide ? 620 : undefined,
      alignSelf: 'center',
    },
    header: {
      backgroundColor: colors.secondary,
      borderTopLeftRadius: isWide ? radius.xl : 0,
      borderTopRightRadius: isWide ? radius.xl : 0,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      padding: isCompact ? spacing.xl : spacing['2xl'],
      marginBottom: spacing.xl,
    },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginBottom: spacing.lg,
    },
    backText: {
      ...typography.label,
      color: '#fff',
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
    form: {
      marginHorizontal: isWide ? 0 : spacing.lg,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: isCompact ? spacing.xl : spacing.xl,
    },
    passwordToggleButton: {
      width: 40,
      height: 40,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionTitle: {
      ...typography.title,
      marginBottom: spacing.xs,
    },
    sectionCopy: {
      ...typography.body,
      color: colors.textMuted,
      marginBottom: spacing.lg,
    },
    textarea: {
      minHeight: 120,
      textAlignVertical: 'top',
    },
    errorCard: {
      backgroundColor: '#FEE2E2',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.error,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.lg,
    },
    errorText: {
      ...typography.caption,
      color: colors.error,
      fontWeight: '700',
    },
    passwordChecklist: {
      marginTop: -spacing.md,
      marginBottom: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: passwordValidation.isValid ? colors.success : colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.sm,
    },
    checklistHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    checklistTitle: { ...typography.bodyStrong, flex: 1 },
    checklistStatus: { ...typography.caption, color: passwordValidation.isValid ? colors.success : colors.textMuted },
    checklistRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    checklistText: { ...typography.caption, color: colors.textMuted },
    passwordMatch: { ...typography.caption, color: colors.success, marginTop: -spacing.md, marginBottom: spacing.md },
    passwordMismatch: { ...typography.caption, color: colors.error, marginTop: -spacing.md, marginBottom: spacing.md },
  });

  const handleSubmit = async () => {
    try {
      setLoading(true);
      setFormError('');
      if (!usesExistingCreatorAccount && !passwordValidation.isValid) {
        throw new Error('Your password does not meet the required security requirements.');
      }
      if (!usesExistingCreatorAccount && password !== confirmPassword) {
        throw new Error('Passwords do not match.');
      }

      let professorAccount;
      if (usesExistingCreatorAccount && user) {
        professorAccount = user;
      } else {
        try {
          professorAccount = await signUp(
            email,
            password,
            fullName,
            'Professor',
            'Faculty',
            'FACULTY-1',
            'Professor',
            undefined,
            { sendVerificationEmail: false, accountMode: 'creator' }
          );
        } catch (error) {
          const code = typeof error === 'object' && error !== null && 'code' in error
            ? (error as { code?: unknown }).code
            : undefined;

          // A previous attempt can create the Auth account before a transient
          // request write fails. Reuse that same account so the professor can
          // safely submit the pending request on the next attempt.
          if (code !== 'auth/email-already-in-use') {
            throw error;
          }
          professorAccount = await signIn(email.trim(), password);
        }
      }
      const requestCode = await submitCreatorRequest({
        applicantUid: professorAccount.uid,
        fullName,
        email,
        contactNumber,
        requestReason,
      });
      await setStoredAccountMode('creator');
      await setStoredCreatorRequestCode(requestCode);
      // Auth state now owns navigation: the professor enters the request
      // waiting area, then enters the admin navigator as soon as an admin
      // approves the linked account.
    } catch (error) {
      const message = getCreatorRequestSubmissionError(error);
      setFormError(message);
      Alert.alert('Request not submitted', message);
    } finally {
      setLoading(false);
    }
  };

  const handleReturnToLogin = async () => {
    try {
      await clearPreAuthOnboardingState();

      if (user) {
        await logOut();
        return;
      }

      const routeNames = navigation.getState()?.routeNames ?? [];
      if (routeNames.includes('Login')) {
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      }
    } catch (error) {
      console.error('Failed to return to sign in:', error);
    }
  };

  const handleBackToAccountCreation = async () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    const routeNames = navigation.getState()?.routeNames ?? [];
    if (routeNames.includes('SignUp')) {
      try {
        // Do not reopen the creator request when the app is relaunched after
        // the user has deliberately returned to the normal account form.
        await clearStoredAccountMode();
      } finally {
        navigation.reset({ index: 0, routes: [{ name: 'SignUp' }] });
      }
      return;
    }

    await handleReturnToLogin();
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.shell}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => void handleBackToAccountCreation()}>
            <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <View style={styles.badge}>
            <MaterialCommunityIcons name="clipboard-account-outline" size={28} color="#fff" />
          </View>
          <Text style={styles.eyebrow}>Admin Access</Text>
          <Text style={styles.title}>Request admin access</Text>
          <Text style={styles.subtitle}>{isResubmission ? 'Update your request details and submit a new request for administrator review.' : 'Create your professor account and submit it for admin review. Once approved, this account opens the admin workspace automatically.'}</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.sectionTitle}>Professor details</Text>
          <Text style={styles.sectionCopy}>{isResubmission ? 'Your earlier request was not approved. Update the details below before sending a new request.' : 'Please provide accurate details and a secure password. Your request will be placed in the waiting area for an administrator to review.'}</Text>

          {formError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{formError}</Text>
            </View>
          ) : null}

          <TextField label="Full Name" placeholder="Juan dela Cruz" value={fullName} onChangeText={setFullName} autoCapitalize="words" />
          <TextField label="NEU Email Address" placeholder="you@neu.edu.ph" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <TextField label="Telegram Contact Number" placeholder="+63 912 345 6789" value={contactNumber} onChangeText={setContactNumber} keyboardType="phone-pad" />
          <TextField
            label="Why are you requesting admin access?"
            placeholder="Explain why you need admin access."
            value={requestReason}
            onChangeText={setRequestReason}
            multiline
            style={styles.textarea}
          />

          {!usesExistingCreatorAccount ? <><TextField
            label="Password"
            placeholder="Create a secure password"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              if (formError) setFormError('');
            }}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            hint="Use at least 8 characters with uppercase, lowercase, number, and special character."
            rightAccessory={(
              <TouchableOpacity
                style={styles.passwordToggleButton}
                onPress={() => setShowPassword((visible) => !visible)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <MaterialCommunityIcons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            )}
          />
          <View style={styles.passwordChecklist}>
            <View style={styles.checklistHeader}>
              <MaterialCommunityIcons
                name={passwordValidation.isValid ? 'shield-check-outline' : 'shield-alert-outline'}
                size={20}
                color={passwordValidation.isValid ? colors.success : colors.primary}
              />
              <Text style={styles.checklistTitle}>Password strength</Text>
              <Text style={styles.checklistStatus}>{passwordValidation.isValid ? 'Ready' : 'Keep going'}</Text>
            </View>
            {passwordRequirements.map((requirement) => (
              <View key={requirement.label} style={styles.checklistRow}>
                <MaterialCommunityIcons
                  name={requirement.met ? 'check-circle' : 'circle-outline'}
                  size={18}
                  color={requirement.met ? colors.success : colors.textMuted}
                />
                <Text style={[styles.checklistText, requirement.met && { color: colors.text }]}>{requirement.label}</Text>
              </View>
            ))}
          </View>
          <TextField
            label="Confirm Password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              if (formError) setFormError('');
            }}
            secureTextEntry={!showConfirmPassword}
            autoCapitalize="none"
            autoCorrect={false}
            rightAccessory={(
              <TouchableOpacity
                style={styles.passwordToggleButton}
                onPress={() => setShowConfirmPassword((visible) => !visible)}
                accessibilityRole="button"
                accessibilityLabel={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
              >
                <MaterialCommunityIcons
                  name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            )}
          />
          {confirmPassword ? (
            <Text style={passwordsMatch ? styles.passwordMatch : styles.passwordMismatch}>
              {passwordsMatch ? 'Passwords match.' : 'Passwords do not match yet.'}
            </Text>
          ) : null}

          </> : null}

          <CustomButton
            title={isResubmission ? 'Submit new admin request' : 'Create account and submit request'}
            onPress={() => void handleSubmit()}
            loading={loading}
            disabled={!usesExistingCreatorAccount && (!passwordValidation.isValid || !passwordsMatch)}
          />
          <CustomButton
            title="Back to Sign In"
            variant="secondary"
            onPress={() => void handleReturnToLogin()}
            style={{ marginTop: spacing.md }}
          />
        </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default CreatorRequestScreen;

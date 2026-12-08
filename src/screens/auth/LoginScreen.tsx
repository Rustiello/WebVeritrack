import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';

import TextField from '../../components/TextField';
import CustomButton from '../../components/CustomButton';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { AuthStackParamList } from '../../models/types';
import { finalizeSignedInUserSession, logOut, sendPasswordReset, signIn } from '../../services/authService';
import { useResponsiveLayout } from '../../utils/responsive';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'Login'>;
};

const MAX_FAILED_LOGIN_ATTEMPTS = 3;
const REDIRECT_COUNTDOWN_SECONDS = 10;

const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const { mode, colors, radius, spacing, typography } = useAppTheme();
  const { isWide, isCompact } = useResponsiveLayout();
  const { refreshProfile } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetModalVisible, setResetModalVisible] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [formError, setFormError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [loginLockoutUntil, setLoginLockoutUntil] = useState<number | null>(null);
  const [redirectCountdown, setRedirectCountdown] = useState(0);
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      flexGrow: 1,
      minHeight: '100%',
      justifyContent: isWide ? 'center' : 'flex-start',
      backgroundColor: colors.background,
      paddingHorizontal: isWide ? spacing.xl : 0,
      paddingVertical: isWide ? spacing['2xl'] : 0,
      paddingBottom: isWide ? spacing['2xl'] : spacing.lg,
    },
    shell: {
      width: '100%',
      maxWidth: isWide ? 500 : undefined,
      alignSelf: 'center',
    },
    header: {
      backgroundColor: colors.primary,
      borderTopLeftRadius: isWide ? radius.xl : 0,
      borderTopRightRadius: isWide ? radius.xl : 0,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      padding: isCompact ? spacing.xl : spacing['2xl'],
      marginBottom: spacing.xl,
    },
    logoBadge: {
      width: 56,
      height: 56,
      borderRadius: radius.lg,
      backgroundColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    logo: {
      ...typography.hero,
      color: '#fff',
    },
    tagline: {
      ...typography.body,
      color: 'rgba(255,255,255,0.82)',
      marginTop: spacing.sm,
    },
    form: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      padding: isCompact ? spacing.xl : spacing['2xl'],
      borderWidth: 1,
      borderColor: colors.border,
      marginHorizontal: isWide ? 0 : spacing.lg,
    },
    title: {
      ...typography.title,
      marginBottom: spacing.xs,
    },
    subtitle: {
      ...typography.body,
      marginBottom: spacing.xl,
    },
    errorCard: {
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.16)' : '#FEE2E2',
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
    loginButton: {
      marginTop: spacing.sm,
    },
    forgotPasswordLink: {
      alignSelf: 'center',
      marginTop: spacing.md,
    },
    forgotPasswordText: {
      ...typography.label,
      color: colors.primary,
      fontWeight: '700',
    },
    helperText: {
      ...typography.caption,
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(15,23,42,0.5)',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    modalCard: {
      width: '100%',
      maxWidth: 460,
      alignSelf: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      padding: spacing.xl,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modalTitle: {
      ...typography.sectionTitle,
      marginBottom: spacing.xs,
    },
    modalSubtitle: {
      ...typography.body,
      color: colors.textMuted,
      marginBottom: spacing.lg,
    },
    modalActions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    modalAction: {
      flex: 1,
    },
    signUpLink: {
      alignItems: 'center',
      marginTop: spacing.xl,
    },
    signUpText: {
      ...typography.body,
    },
    signUpHighlight: {
      color: colors.primary,
      fontWeight: '700',
    },
    passwordToggle: {
      minWidth: 56,
      height: 38,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
    passwordToggleText: {
      ...typography.label,
      color: colors.primary,
      fontWeight: '700',
      lineHeight: 18,
      textAlign: 'center',
    },
  });

  const resetLoginLockoutState = useCallback(() => {
    setFormError('');
    setFailedAttempts(0);
    setLoginLockoutUntil(null);
    setRedirectCountdown(0);
    setLoading(false);
    setSendingReset(false);
    setResetModalVisible(false);
    setShowPassword(false);
    setPassword('');
  }, []);

  useEffect(() => {
    if (!loginLockoutUntil) {
      if (redirectCountdown !== 0) {
        setRedirectCountdown(0);
      }
      return;
    }

    const updateRemainingSeconds = () => {
      const remainingMs = loginLockoutUntil - Date.now();

      if (remainingMs <= 0) {
        setLoginLockoutUntil(null);
        setFailedAttempts(0);
        setRedirectCountdown(0);
        setFormError('');
        return;
      }

      setRedirectCountdown(Math.ceil(remainingMs / 1000));
    };

    updateRemainingSeconds();
    const timer = setInterval(updateRemainingSeconds, 1000);

    return () => clearInterval(timer);
  }, [loginLockoutUntil]);

  useEffect(() => {
    if (failedAttempts < MAX_FAILED_LOGIN_ATTEMPTS && loginLockoutUntil === null && redirectCountdown !== 0) {
      setRedirectCountdown(0);
    }
  }, [failedAttempts, loginLockoutUntil, redirectCountdown]);

  useFocusEffect(
    useCallback(() => {
      if (loginLockoutUntil && loginLockoutUntil <= Date.now()) {
        resetLoginLockoutState();
      } else {
        setFormError('');
        setResetModalVisible(false);
        setShowPassword(false);
        setPassword('');
      }

      return () => {};
    }, [loginLockoutUntil, resetLoginLockoutState])
  );

  const handleLogin = async () => {
    setFormError('');

    const remainingLockoutSeconds = loginLockoutUntil
      ? Math.max(0, Math.ceil((loginLockoutUntil - Date.now()) / 1000))
      : 0;

    if (remainingLockoutSeconds > 0) {
      setFormError(
        `Too many failed login attempts. Please wait ${remainingLockoutSeconds} second${remainingLockoutSeconds === 1 ? '' : 's'} and try again.`
      );
      return;
    }

    if (loginLockoutUntil) {
      resetLoginLockoutState();
    }

    if (!email.trim() || !password.trim()) {
      setFormError('Please enter your email and password.');
      return;
    }

    try {
      setLoading(true);
      const signedInUser = await signIn(email.trim().toLowerCase(), password);
      const profile = await finalizeSignedInUserSession(signedInUser);

      if (!profile) {
        await logOut();
        setFormError('Account not found');
        return;
      }

      await refreshProfile();
      setFailedAttempts(0);
      setRedirectCountdown(0);
    } catch (error: any) {
      let message = 'Login failed. Please try again.';
      if (error.code === 'auth/user-not-found') message = 'Incorrect email or password';
      if (error.code === 'auth/wrong-password') message = 'Incorrect email or password';
      if (error.code === 'auth/invalid-email') message = 'Please enter a valid email address.';
      if (error.code === 'auth/invalid-credential') message = 'Incorrect email or password';
      if (error.code === 'auth/device-session-locked') message = error.message;
      if (error.code === 'auth/network-request-failed') message = 'Network error. Please check your internet connection and try again.';
      if (error.code === 'auth/too-many-requests') message = 'Too many login attempts. Please wait a moment and try again.';

      if (error.code === 'auth/device-session-locked') {
        setFormError(message);
        return;
      }

      const nextCount = failedAttempts + 1;
      setFailedAttempts(nextCount);

      if (nextCount >= MAX_FAILED_LOGIN_ATTEMPTS) {
        const lockoutUntil = Date.now() + (REDIRECT_COUNTDOWN_SECONDS * 1000);
        setLoginLockoutUntil(lockoutUntil);
        setRedirectCountdown(REDIRECT_COUNTDOWN_SECONDS);
        setFormError(
          `Too many failed login attempts. Please wait ${REDIRECT_COUNTDOWN_SECONDS} seconds and try again.`
        );
      } else {
        setFormError(
          `${message} ${MAX_FAILED_LOGIN_ATTEMPTS - nextCount} attempt${MAX_FAILED_LOGIN_ATTEMPTS - nextCount === 1 ? '' : 's'} remaining.`
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setResetEmail(email.trim().toLowerCase());
    setResetModalVisible(true);
  };

  const handleSendPasswordReset = async () => {
    const normalizedEmail = resetEmail.trim().toLowerCase();

    if (!normalizedEmail) {
      Alert.alert('Email required', 'Enter the email address you want to reset.');
      return;
    }

    try {
      setSendingReset(true);
      await sendPasswordReset(normalizedEmail);
      setResetModalVisible(false);
      setEmail(normalizedEmail);
      Alert.alert(
        'Reset email sent',
        `We sent a password reset link to ${normalizedEmail}. Check your inbox and spam folder. If the link expires, you can request another one here.`
      );
    } catch (error: any) {
      let message = 'We could not send a password reset email right now.';
      if (error.code === 'auth/invalid-email') message = 'Please enter a valid email address.';
      if (error.code === 'auth/user-not-found') message = 'No account found with this email.';
      if (error.code === 'auth/missing-android-pkg-name') message = 'Firebase reset email is missing the Android package configuration.';
      if (error.code === 'auth/missing-continue-uri') message = 'Firebase reset email is missing a continue URL configuration.';
      if (error.code === 'auth/unauthorized-continue-uri') message = 'The Firebase continue URL for reset emails is not authorized.';
      if (error.code === 'auth/network-request-failed') message = 'Network error. Please check your internet connection and try again.';
      if (error.code === 'auth/too-many-requests') message = 'Too many reset attempts. Please wait a moment before trying again.';
      setFormError(message);
      Alert.alert('Unable to send reset email', message);
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.shell}>
        <View style={styles.header}>
          <View style={styles.logoBadge}>
            <MaterialCommunityIcons name="shield-check-outline" size={28} color="#fff" />
          </View>
          <Text style={styles.eyebrow}>Trusted Event Access</Text>
          <Text style={styles.logo}>VeriTrack</Text>
          <Text style={styles.tagline}>Smart attendance validation for modern campus and professional events.</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to view your events, attendance history, and certificates.</Text>

          {formError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{formError}</Text>
            </View>
          ) : null}

          <TextField
            label="Email Address"
            placeholder="you@neu.edu.ph"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              if (formError) setFormError('');
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={redirectCountdown === 0}
          />

          <TextField
            label="Password"
            placeholder="Enter your password"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              if (formError) setFormError('');
            }}
            secureTextEntry={!showPassword}
            editable={redirectCountdown === 0}
            rightAccessory={(
              <TouchableOpacity
                style={styles.passwordToggle}
                onPress={() => setShowPassword((value) => !value)}
                disabled={redirectCountdown > 0}
              >
                <Text style={styles.passwordToggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
              </TouchableOpacity>
            )}
          />

          <CustomButton
            title={redirectCountdown > 0 ? `Try again in ${redirectCountdown}s` : 'Sign In'}
            onPress={handleLogin}
            loading={loading}
            disabled={redirectCountdown > 0}
            style={styles.loginButton}
          />

          <TouchableOpacity
            style={styles.forgotPasswordLink}
            onPress={() => void handleForgotPassword()}
            disabled={redirectCountdown > 0}
          >
            <Text style={styles.forgotPasswordText}>
              {failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS ? 'Forgot Password? Reset it here' : 'Forgot Password?'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.signUpLink} onPress={() => navigation.navigate('UseMode')}>
            <Text style={styles.signUpText}>
              Don&apos;t have an account? <Text style={styles.signUpHighlight}>Create one</Text>
            </Text>
          </TouchableOpacity>
        </View>
        </View>
      </ScrollView>

      <Modal
        visible={resetModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!sendingReset) {
            setResetModalVisible(false);
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reset your password</Text>
            <Text style={styles.modalSubtitle}>
              Enter the email address that should receive the password reset link.
            </Text>

            <TextField
              label="Reset Email Address"
              placeholder="you@neu.edu.ph"
              value={resetEmail}
              onChangeText={setResetEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!sendingReset}
            />

            <View style={styles.modalActions}>
              <CustomButton
                title="Cancel"
                onPress={() => setResetModalVisible(false)}
                disabled={sendingReset}
                variant="secondary"
                style={styles.modalAction}
              />
              <CustomButton
                title="Send Reset Link"
                onPress={() => void handleSendPasswordReset()}
                loading={sendingReset}
                disabled={sendingReset}
                style={styles.modalAction}
              />
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

export default LoginScreen;

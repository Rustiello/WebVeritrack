import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import CustomButton from '../../components/CustomButton';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useResponsiveLayout } from '../../utils/responsive';
import {
  applyEmailVerificationLink,
  activateVerifiedAttendee,
  logOut,
  reloadCurrentUser,
  sendVerificationEmailToCurrentUser,
  syncUserVerificationStatus,
} from '../../services/authService';

const VerifyEmailScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isWide } = useResponsiveLayout();
  const { user, refreshAuthUser, refreshProfile, isEmailVerified } = useAuth();
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [autoChecking, setAutoChecking] = useState(false);
  const hasShownSuccessRef = useRef(false);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: {
      flexGrow: 1,
      justifyContent: isWide ? 'center' : 'flex-start',
      paddingHorizontal: isWide ? spacing.xl : 0,
      paddingVertical: isWide ? spacing['2xl'] : 0,
      paddingBottom: isWide ? spacing['2xl'] : spacing.lg,
    },
    shell: { width: '100%', maxWidth: isWide ? 560 : undefined, alignSelf: 'center' },
    header: {
      backgroundColor: colors.secondary,
      borderTopLeftRadius: isWide ? radius.xl : 0,
      borderTopRightRadius: isWide ? radius.xl : 0,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      padding: spacing['2xl'],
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
    title: { ...typography.hero, color: '#fff' },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)', marginTop: spacing.sm },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      padding: spacing['2xl'],
      borderWidth: 1,
      borderColor: colors.border,
      marginHorizontal: isWide ? 0 : spacing.lg,
      gap: spacing.lg,
    },
    body: { ...typography.body },
    emailText: { ...typography.bodyStrong, color: colors.primary },
    helperText: { ...typography.caption, color: colors.textMuted },
    secondaryLink: { alignItems: 'center' },
    secondaryLinkText: { ...typography.label, color: colors.primary, fontWeight: '700' },
  });

  const accountEmail = user?.email?.trim().toLowerCase();

  const handleVerificationSuccess = useCallback(async () => {
    if (!user?.uid) {
      return;
    }

    await activateVerifiedAttendee(user.uid);
    await refreshProfile();

    if (!hasShownSuccessRef.current) {
      hasShownSuccessRef.current = true;
      Alert.alert('Email verified', 'Your email is verified. Your admin-access request is now waiting for an administrator to review and approve it.');
    }
  }, [refreshProfile, user?.uid]);

  const checkVerificationStatus = useCallback(async (options?: { silent?: boolean }) => {
    if (!user?.uid) {
      return false;
    }

    const silent = Boolean(options?.silent);

    try {
      if (silent) {
        setAutoChecking(true);
      } else {
        setChecking(true);
      }

      const refreshedUser = await reloadCurrentUser();
      await refreshAuthUser();

      if (!refreshedUser?.emailVerified) {
        await syncUserVerificationStatus(user.uid, false);

        if (!silent) {
          Alert.alert('Not verified yet', 'Open the verification link from your email first. This screen also checks automatically when you return to the app.');
        }

        return false;
      }

      await handleVerificationSuccess();
      return true;
    } catch (error) {
      console.error(error);

      if (!silent) {
        Alert.alert('Verification check failed', 'Please try again in a moment.');
      }

      return false;
    } finally {
      if (silent) {
        setAutoChecking(false);
      } else {
        setChecking(false);
      }
    }
  }, [handleVerificationSuccess, refreshAuthUser, user?.uid]);

  const handleIncomingVerificationLink = useCallback(async (incomingUrl: string, options?: { silent?: boolean }) => {
    try {
      const verifiedUser = await applyEmailVerificationLink(incomingUrl);

      if (verifiedUser?.emailVerified) {
        await refreshAuthUser();
        await handleVerificationSuccess();
        return true;
      }
    } catch (error: any) {
      console.error('Failed to process verification link:', error);

      const recoveredByRefresh = await checkVerificationStatus({ silent: true });

      if (recoveredByRefresh) {
        return true;
      }

      if (!options?.silent) {
        Alert.alert(
          'Verification link issue',
          error?.code === 'auth/invalid-action-code' || error?.code === 'auth/expired-action-code'
            ? 'This verification link is no longer valid. Request a new email and use the newest link.'
            : 'We could not finish email verification from that link. Please try again or request a new verification email.'
        );
      }
    }

    return false;
  }, [checkVerificationStatus, handleVerificationSuccess, refreshAuthUser]);

  const handleResend = async () => {
    try {
      setSending(true);
      await sendVerificationEmailToCurrentUser();
      Alert.alert(
        'Verification email sent',
        `We sent another verification link to ${accountEmail ?? 'your email address'}. For security, verification links expire after some time, so use the newest email if an older link stops working.`
      );
    } catch (error: any) {
      console.error(error);
      let message = 'Please try again in a moment.';

      if (error?.code === 'auth/too-many-requests') {
        message = 'Too many requests. Please wait a moment before sending another email.';
      } else if (error?.code === 'auth/network-request-failed') {
        message = 'Network error. Please check your internet connection and try again.';
      }

      Alert.alert('Unable to send verification email', message);
    } finally {
      setSending(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!user?.uid) {
      Alert.alert('Session expired', 'Please sign in again.');
      return;
    }
    await checkVerificationStatus();
  };

  useEffect(() => {
    if (!user?.uid || isEmailVerified) {
      return;
    }

    void checkVerificationStatus({ silent: true });

    const pollTimer = setInterval(() => {
      void checkVerificationStatus({ silent: true });
    }, 5000);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void checkVerificationStatus({ silent: true });
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    if (typeof window !== 'undefined' && window.location?.href) {
      const currentHref = window.location.href;
      if (currentHref.includes('oobCode=') && currentHref.includes('mode=verifyEmail')) {
        void handleIncomingVerificationLink(currentHref, { silent: true });
      }
    }

    return () => {
      clearInterval(pollTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [checkVerificationStatus, handleIncomingVerificationLink, isEmailVerified, user?.uid]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.shell}>
      <View style={styles.header}>
        <View style={styles.logoBadge}>
          <MaterialCommunityIcons name="email-check-outline" size={28} color="#fff" />
        </View>
        <Text style={styles.eyebrow}>One More Step</Text>
        <Text style={styles.title}>Verify your email</Text>
        <Text style={styles.subtitle}>Your account stays pending until you confirm your email address.</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.body}>We sent a verification link to:</Text>
        <Text style={styles.emailText}>{accountEmail ?? 'No email found'}</Text>
        <Text style={styles.helperText}>
          Open the link in your inbox and the app will keep checking for the update automatically. If the link opens the
          app directly, verification will finish here. If the link expires, request a new verification email from this screen.
        </Text>

        <CustomButton
          title={autoChecking ? 'Waiting for verification...' : 'Check Verification Now'}
          onPress={handleCheckVerification}
          loading={checking}
        />
        <CustomButton title="Resend Verification Email" onPress={handleResend} loading={sending} variant="secondary" />

        <TouchableOpacity style={styles.secondaryLink} onPress={logOut}>
          <Text style={styles.secondaryLinkText}>Sign out</Text>
        </TouchableOpacity>
      </View>
      </View>
    </ScrollView>
  );
};

export default VerifyEmailScreen;

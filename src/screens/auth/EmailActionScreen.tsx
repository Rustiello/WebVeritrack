import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { applyActionCode } from 'firebase/auth';

import CustomButton from '../../components/CustomButton';
import { auth } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { reloadCurrentUser, syncUserVerificationStatus } from '../../services/authService';
import { useResponsiveLayout } from '../../utils/responsive';

type Props = {
  oobCode: string;
  onDone: () => void;
};

const EmailActionScreen: React.FC<Props> = ({ oobCode, onDone }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { refreshAuthUser, refreshProfile } = useAuth();
  const { isWide } = useResponsiveLayout();
  const [verifying, setVerifying] = useState(false);
  const [status, setStatus] = useState<'ready' | 'verified' | 'error'>('ready');
  const [errorMessage, setErrorMessage] = useState('');

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: {
      flexGrow: 1,
      justifyContent: 'center',
      padding: isWide ? spacing.xl : spacing.lg,
    },
    card: {
      width: '100%',
      maxWidth: 460,
      alignSelf: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing['2xl'],
      alignItems: 'center',
      gap: spacing.md,
    },
    badge: {
      width: 56,
      height: 56,
      borderRadius: radius.lg,
      backgroundColor: status === 'error' ? '#FEE2E2' : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.xs,
    },
    title: {
      ...typography.title,
      textAlign: 'center',
    },
    message: {
      ...typography.body,
      color: status === 'error' ? colors.error : colors.textMuted,
      textAlign: 'center',
      lineHeight: 22,
    },
    button: {
      width: '100%',
      marginTop: spacing.sm,
    },
  });

  const handleVerify = async () => {
    try {
      setVerifying(true);
      await applyActionCode(auth, oobCode);

      if (auth.currentUser) {
        const updatedUser = await reloadCurrentUser();
        if (updatedUser) {
          await syncUserVerificationStatus(updatedUser.uid, Boolean(updatedUser.emailVerified));
        }
        await refreshAuthUser();
        await refreshProfile();
      }

      setStatus('verified');
    } catch {
      setStatus('error');
      setErrorMessage(
        'This verification link may have expired or already been used. Return to VeriTrack and request a new verification email if needed.'
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.card}>
        <View style={styles.badge}>
          <MaterialCommunityIcons
            name={status === 'error' ? 'alert-circle-outline' : status === 'verified' ? 'check-circle-outline' : 'email-check-outline'}
            size={28}
            color={status === 'error' ? colors.error : colors.primary}
          />
        </View>
        <Text style={styles.title}>
          {status === 'verified'
            ? 'Your email is verified'
            : status === 'error'
              ? 'This link cannot be used'
              : 'Verify your email'}
        </Text>
        <Text style={styles.message}>
          {status === 'verified'
            ? 'Return to VeriTrack and sign in. Creator requests will open the admin-review waiting lobby until an administrator approves access.'
            : status === 'error'
              ? errorMessage
              : 'Confirm your email address to finish setting up your VeriTrack account.'}
        </Text>
        {status === 'ready' ? (
          <CustomButton title="Verify email" onPress={() => void handleVerify()} loading={verifying} style={styles.button} />
        ) : (
          <CustomButton title="Return to VeriTrack" onPress={onDone} style={styles.button} />
        )}
      </View>
    </ScrollView>
  );
};

export default EmailActionScreen;

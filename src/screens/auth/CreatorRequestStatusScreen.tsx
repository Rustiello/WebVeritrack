import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { AuthStackParamList, CreatorRequest } from '../../models/types';
import {
  activateApprovedAdminAccess,
  getCreatorRequest,
  subscribeToCreatorRequest,
} from '../../services/creatorRequestService';
import { clearPreAuthOnboardingState, getStoredCreatorRequestCode } from '../../services/preAuthOnboardingService';
import { logOut } from '../../services/authService';
import { useResponsiveLayout } from '../../utils/responsive';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'CreatorRequestStatus'>;
};

const CreatorRequestStatusScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isWide } = useResponsiveLayout();
  const { user, userProfile, refreshProfile } = useAuth();
  const [requestCode, setRequestCode] = useState<string | null>(null);
  const [request, setRequest] = useState<CreatorRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const syncApprovedAccess = async (code: string) => {
    try {
      await activateApprovedAdminAccess(code);
      await refreshProfile();
    } catch (syncError) {
      setError(
        syncError instanceof Error
          ? syncError.message
          : 'We could not sync your approved admin access.'
      );
    }
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingBottom: spacing['3xl'],
      paddingTop: isWide ? spacing.xl : spacing.sm,
      paddingHorizontal: isWide ? spacing.xl : 0,
    },
    shell: {
      width: '100%',
      maxWidth: isWide ? 720 : undefined,
      alignSelf: 'center',
    },
    hero: {
      backgroundColor: colors.secondary,
      borderTopLeftRadius: isWide ? radius.xl : 0,
      borderTopRightRadius: isWide ? radius.xl : 0,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['2xl'],
      paddingBottom: spacing.xl,
      marginBottom: spacing.lg,
    },
    headerTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
    headerCopy: { flex: 1 },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.8)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    title: {
      ...typography.hero,
      color: '#fff',
    },
    subtitle: {
      ...typography.body,
      color: 'rgba(255,255,255,0.84)',
    },
    signOutButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.16)' },
    signOutButtonText: { ...typography.label, color: '#fff' },
    body: { paddingHorizontal: isWide ? 0 : spacing.lg, gap: spacing.lg },
    loadingState: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
      gap: spacing.md,
    },
    emptyContainer: {
      width: '100%',
      maxWidth: 440,
      alignSelf: 'center',
      alignItems: 'center',
      gap: spacing.md,
    },
    emptyActions: {
      width: '100%',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    statusTitle: {
      ...typography.title,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    emptyTitle: {
      textAlign: 'center',
    },
    emptyCopy: {
      textAlign: 'center',
    },
    statusCopy: {
      ...typography.body,
      color: colors.textMuted,
    },
    detailRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    detailLabel: {
      ...typography.caption,
      color: colors.textMuted,
      marginBottom: spacing.xs,
    },
    detailValue: {
      ...typography.bodyStrong,
      color: colors.text,
    },
    pill: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    pillText: {
      ...typography.label,
      color: colors.primary,
    },
    errorText: {
      ...typography.caption,
      color: colors.error,
    },
  });

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      const storedCode = await getStoredCreatorRequestCode();
      const activeRequestCode = userProfile?.adminAccessRequestCode ?? storedCode;
      setRequestCode(activeRequestCode);

      if (!activeRequestCode) {
        setLoading(false);
        return;
      }

      unsubscribe = subscribeToCreatorRequest(
        activeRequestCode,
        (nextRequest) => {
          setRequest(nextRequest);
          setError(nextRequest ? '' : 'This request could not be found anymore.');
          setLoading(false);

          // Most approvals update the role in the same batch. This also repairs
          // previously approved requests whose profile update did not complete.
          if (nextRequest?.requestStatus === 'approved') {
            void syncApprovedAccess(activeRequestCode);
          }
        },
        (loadError) => {
          setError(loadError.message);
          setLoading(false);
        }
      );
    })();

    return () => unsubscribe?.();
  }, [userProfile?.adminAccessRequestCode]);

  const handleRefresh = async () => {
    if (!requestCode) {
      return;
    }

    try {
      setRefreshing(true);
      const latestRequest = await getCreatorRequest(requestCode);
      setRequest(latestRequest);
      setError(latestRequest ? '' : 'This request could not be found anymore.');

      if (latestRequest?.requestStatus === 'approved') {
        await syncApprovedAccess(requestCode);
      }
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : 'We could not refresh your request status.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleBackToLogin = async () => {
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

  const handleSignOut = () => {
    Alert.alert('Sign out', 'Do you want to sign out of this account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          void handleBackToLogin();
        },
      },
    ]);
  };

  const handleSubmitAnotherRequest = () => {
    navigation.navigate('CreatorRequest');
  };

  const statusCopy = request?.requestStatus === 'approved'
    ? 'Your request has been approved. Opening your admin workspace…'
    : request?.requestStatus === 'rejected'
      ? 'Your request was reviewed but not approved at this time. You can submit a new request from this device if your details change.'
      : 'This is your waiting area while the admin reviews your request. Use Refresh Status at any time to check for an updated decision.';

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.statusCopy}>Loading your admin access request status…</Text>
      </View>
    );
  }

  if (!requestCode) {
    return (
      <View style={styles.loadingState}>
        <View style={styles.emptyContainer}>
          <Text style={[styles.statusTitle, styles.emptyTitle]}>No request on this device</Text>
          <Text style={[styles.statusCopy, styles.emptyCopy]}>
            Submit an admin access request first and we will keep its status here without requiring a login.
          </Text>
          <View style={styles.emptyActions}>
            <CustomButton
              title="Start request"
              onPress={() => navigation.navigate('CreatorRequest')}
            />
            <CustomButton
              title="Back to Sign In"
              variant="secondary"
              onPress={() => void handleBackToLogin()}
            />
          </View>
        </View>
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
      <View style={styles.shell}>
      <View style={styles.hero}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Admin Access Request</Text>
            <Text style={styles.title}>
              {request?.requestStatus === 'approved'
                ? 'Your request has been approved'
                : request?.requestStatus === 'rejected'
                  ? 'Your request was not approved'
                  : 'Your admin request has been submitted'}
            </Text>
            <Text style={styles.subtitle}>{statusCopy}</Text>
          </View>
          <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut} accessibilityRole="button" accessibilityLabel="Sign out">
            <MaterialCommunityIcons name="logout" size={18} color="#fff" />
            <Text style={styles.signOutButtonText}>Sign out</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.body}>
      <Card>
        <View style={styles.pill}>
          <Text style={styles.pillText}>
            {request?.requestStatus === 'pending' ? 'Awaiting admin approval' : `Admin access status: ${request?.requestStatus}`}
          </Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Request Code</Text>
          <Text style={styles.detailValue}>{requestCode}</Text>
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <CustomButton
          title={refreshing ? 'Checking status...' : 'Refresh Status'}
          variant="secondary"
          onPress={() => void handleRefresh()}
          loading={refreshing}
          style={{ marginTop: spacing.md }}
        />
      </Card>

      {request ? (
        <Card>
          <Text style={styles.statusTitle}>Submitted details</Text>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Full Name</Text>
            <Text style={styles.detailValue}>{request.fullName}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Email Address</Text>
            <Text style={styles.detailValue}>{request.email}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Professor Status</Text>
            <Text style={styles.detailValue}>{request.isProfessor ? 'Professor' : 'Not specified'}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Telegram Contact Number</Text>
            <Text style={styles.detailValue}>{request.contactNumber}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Reason for Admin Access</Text>
            <Text style={styles.detailValue}>{request.useCase}</Text>
          </View>
          {request.adminNotes ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Admin Notes</Text>
              <Text style={styles.detailValue}>{request.adminNotes}</Text>
            </View>
          ) : null}
          {request.requestStatus === 'rejected' ? (
            <CustomButton title="Submit a new request" onPress={handleSubmitAnotherRequest} />
          ) : null}
        </Card>
      ) : null}
      </View>
      </View>

    </ScrollView>
  );
};

export default CreatorRequestStatusScreen;

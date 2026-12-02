import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation, useRoute } from '@react-navigation/native';
import Constants from 'expo-constants';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { logOut, sendPasswordReset, syncCurrentUserDeviceLockSession } from '../../services/authService';
import { DEFAULT_SIGNUP_POLICY, SignupPolicyConfig, subscribeToSignupPolicy } from '../../services/signupPolicyService';
import { isAdminRole } from '../../models/types';
import { useResponsiveLayout } from '../../utils/responsive';

const ProfileSettingsScreen: React.FC = () => {
  const { user, userProfile } = useAuth();
  const { mode, colors, radius, spacing, typography, setMode } = useAppTheme();
  const { isCompact, isTablet } = useResponsiveLayout();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [sendingReset, setSendingReset] = useState(false);
  const [signupPolicy, setSignupPolicy] = useState<SignupPolicyConfig>(DEFAULT_SIGNUP_POLICY);
  const darkModeEnabled = mode === 'dark';
  const appName = Constants.expoConfig?.name ?? 'VeriTrack';
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const userEmail = userProfile?.email ?? user?.email ?? 'No email available';

  const navigateToRoleHome = () => {
    if (isAdminRole(userProfile?.role)) {
      navigation.navigate('AdminDashboard');
      return;
    }

    if (userProfile?.role === 'organizer') {
      navigation.navigate('OrganizerTabs');
      return;
    }

    navigation.navigate('AttendeeTabs');
  };

  const handleBackPress = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigateToRoleHome();
  };

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      backgroundColor: colors.primary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
    },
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
    heroPanel: {
      borderRadius: radius.xl,
      backgroundColor: 'rgba(255,255,255,0.12)',
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    avatar: {
      width: 72,
      height: 72,
      borderRadius: radius.xl,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroCopy: { flex: 1, gap: spacing.xs },
    roleBadge: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.18)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    roleBadgeText: { ...typography.label, color: '#fff' },
    heading: { ...typography.title, color: '#fff' },
    subheading: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    bodyContent: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing['3xl'] },
    profileCard: {
      marginTop: -spacing.lg,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    profileName: { ...typography.sectionTitle, marginBottom: spacing.xs },
    profileMeta: { ...typography.body, color: colors.textMuted },
    detailGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginHorizontal: -spacing.xs,
      marginTop: spacing.md,
    },
    detailChip: {
      width: isTablet ? '25%' : isCompact ? '100%' : '50%',
      paddingHorizontal: spacing.xs,
      paddingBottom: spacing.sm,
    },
    detailChipInner: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      minHeight: 68,
    },
    detailChipLabel: {
      ...typography.caption,
      marginBottom: spacing.xs,
    },
    detailChipValue: {
      ...typography.bodyStrong,
    },
    summaryCard: {
      marginTop: spacing.md,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    summaryLabel: {
      ...typography.caption,
      marginBottom: spacing.xs,
    },
    summaryValue: {
      ...typography.bodyStrong,
    },
    sectionTitle: { ...typography.sectionTitle, marginBottom: spacing.md },
    helperText: { ...typography.caption, color: colors.textMuted },
    infoRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    infoLabel: { ...typography.caption, marginBottom: spacing.xs },
    infoValue: { ...typography.bodyStrong },
    sectionIcon: {
      width: 38,
      height: 38,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.sm,
    },
    cardHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    menuRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: spacing.sm,
    },
    menuRowLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    menuIcon: {
      width: 42,
      height: 42,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    menuCopy: { flex: 1, gap: spacing.xs },
    menuTitle: { ...typography.bodyStrong },
    secondaryInfoGrid: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    secondaryInfoCard: {
      flex: 1,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    secondaryInfoTitle: {
      ...typography.label,
      marginBottom: spacing.xs,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    toggleCopy: { flex: 1, gap: spacing.xs },
    actionButton: { marginTop: spacing.lg },
    logoutButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: colors.error,
      borderRadius: radius.md,
      paddingVertical: spacing.lg,
    },
    logoutText: { ...typography.bodyStrong, color: '#fff' },
  });

  const handlePasswordReset = async () => {
    const email = user?.email?.trim().toLowerCase() || userProfile?.email?.trim().toLowerCase();

    if (!email) {
      Alert.alert('Email unavailable', 'We could not find an email address for this account.');
      return;
    }

    try {
      setSendingReset(true);
      await sendPasswordReset(email);
      Alert.alert(
        'Reset email sent',
        `A password reset link was sent to ${email}. Check your inbox and spam folder. For security, reset links expire after some time, so request another one if needed.`
      );
    } catch (error: any) {
      console.error(error);

      let message = 'Please try again in a moment.';

      if (error?.code === 'auth/invalid-email') {
        message = 'This account email address is invalid.';
      } else if (error?.code === 'auth/missing-android-pkg-name') {
        message = 'Firebase reset email is missing the Android package configuration.';
      } else if (error?.code === 'auth/missing-continue-uri') {
        message = 'Firebase reset email is missing a continue URL configuration.';
      } else if (error?.code === 'auth/unauthorized-continue-uri') {
        message = 'The Firebase continue URL for reset emails is not authorized.';
      } else if (error?.code === 'auth/network-request-failed') {
        message = 'Network error. Please check your internet connection and try again.';
      } else if (error?.code === 'auth/too-many-requests') {
        message = 'Too many attempts. Please wait a moment before requesting another reset email.';
      }

      Alert.alert('Unable to send reset email', message);
    } finally {
      setSendingReset(false);
    }
  };

  const roleLabel = useMemo(() => {
    if (isAdminRole(userProfile?.role)) {
      return 'Admin';
    }
    if (userProfile?.role === 'organizer') {
      return 'Organizer';
    }
    if (userProfile?.role === 'attendee') {
      return 'Attendee';
    }
    if (userProfile?.emailVerified === false) {
      return 'Pending Verification';
    }
    return 'Unassigned';
  }, [userProfile?.emailVerified, userProfile?.role]);

  const academicSummary = [userProfile?.course, userProfile?.year, userProfile?.section].filter(Boolean).join(' / ');
  const getShortLabel = (value?: string) => {
    if (!value) {
      return 'Not set';
    }

    const match = value.match(/\(([^)]+)\)/);
    return match?.[1]?.trim() || value;
  };

  const departmentLabel = getShortLabel(userProfile?.department);
  const programLabel = getShortLabel(userProfile?.course);
  const yearLabel = userProfile?.year || 'Not set';
  const sectionLabel = userProfile?.section || 'Not set';
  const sessionLockAppliesToCurrentRole = userProfile?.role === 'attendee' || userProfile?.role === 'organizer';
  const sessionLockedRoleLabel = userProfile?.role === 'organizer' ? 'Organizer' : 'Attendee';
  const sessionLockEndsAt = useMemo(() => {
    if (
      !sessionLockAppliesToCurrentRole
      || !signupPolicy.attendeeDeviceLockEnabled
      || !userProfile.sessionBoundAt
    ) {
      return null;
    }

    return new Date(userProfile.sessionBoundAt.getTime() + (signupPolicy.attendeeDeviceLockHours * 60 * 60 * 1000));
  }, [
    sessionLockAppliesToCurrentRole,
    signupPolicy.attendeeDeviceLockEnabled,
    signupPolicy.attendeeDeviceLockHours,
    userProfile?.sessionBoundAt,
  ]);
  const logoutLocked = Boolean(
    sessionLockEndsAt
    && sessionLockEndsAt.getTime() > Date.now()
  );

  useEffect(() => {
    const unsubscribe = subscribeToSignupPolicy(
      (policy) => {
        setSignupPolicy(policy);
      },
      (error) => {
        console.error('Failed to subscribe to signup policy for profile settings:', error);
        setSignupPolicy(DEFAULT_SIGNUP_POLICY);
      }
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (
      !userProfile
      || (userProfile.role !== 'attendee' && userProfile.role !== 'organizer')
      || !signupPolicy.attendeeDeviceLockEnabled
    ) {
      return;
    }

    void syncCurrentUserDeviceLockSession().catch((error) => {
      console.error('Failed to sync current user device lock session:', error);
    });
  }, [
    signupPolicy.attendeeDeviceLockEnabled,
    signupPolicy.attendeeDeviceLockHours,
    userProfile,
  ]);

  useEffect(() => {
    if (route.name !== 'ProfileSettings') {
      return;
    }

    if (userProfile?.role === 'attendee') {
      navigation.reset({
        index: 0,
        routes: [{
          name: 'AttendeeTabs',
          state: {
            index: 5,
            routes: [
              { name: 'Dashboard' },
              { name: 'Events' },
              { name: 'Scan' },
              { name: 'RemoteSubmissions' },
              { name: 'Certificates' },
              { name: 'Profile' },
            ],
          },
        }],
      });
      return;
    }

    if (userProfile?.role === 'organizer') {
      navigation.reset({
        index: 0,
        routes: [{
          name: 'OrganizerTabs',
          state: {
            index: 4,
            routes: [
              { name: 'Events' },
              { name: 'CreateEventTab' },
              { name: 'AnalyticsTab' },
              { name: 'PendingReviews' },
              { name: 'Profile' },
            ],
          },
        }],
      });
    }
  }, [navigation, route.name, userProfile?.role]);

  const handleLogOut = async () => {
    try {
      await logOut();
    } catch (error: any) {
      const message = typeof error?.message === 'string' && error.message.trim()
        ? error.message
        : 'We could not log out this account right now.';

      Alert.alert(
        error?.code === 'auth/logout-locked' ? 'Logout locked' : 'Unable to log out',
        message
      );
    }
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        {isAdminRole(userProfile?.role) ? (
          <TouchableOpacity style={styles.backButton} onPress={handleBackPress}>
            <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.heroPanel}>
          <View style={styles.heroTopRow}>
            <View style={styles.avatar}>
              <MaterialCommunityIcons name="account-circle-outline" size={46} color="#fff" />
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.heading}>Profile</Text>
              <Text style={styles.subheading}>View your account summary, manage settings, and open your complete profile details.</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.bodyContent}>
        <Card style={styles.profileCard}>
          <View style={styles.cardHeaderRow}>
            <View>
              <Text style={styles.profileName}>{userProfile?.displayName || 'Unnamed User'}</Text>
              <Text style={styles.profileMeta}>{roleLabel}</Text>
            </View>
          </View>
          <View style={styles.detailGrid}>
            <View style={styles.detailChip}>
              <View style={styles.detailChipInner}>
                <Text style={styles.detailChipLabel}>Year</Text>
                <Text style={styles.detailChipValue}>{yearLabel}</Text>
              </View>
            </View>
            <View style={styles.detailChip}>
              <View style={styles.detailChipInner}>
                <Text style={styles.detailChipLabel}>Section</Text>
                <Text style={styles.detailChipValue}>{sectionLabel}</Text>
              </View>
            </View>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Academic Summary</Text>
            <Text style={styles.summaryValue}>{departmentLabel} • {programLabel}</Text>
          </View>
        </Card>

        <Card>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={styles.sectionIcon}>
                <MaterialCommunityIcons name="card-account-details-outline" size={20} color={colors.primary} />
              </View>
              <Text style={styles.sectionTitle}>Account Details</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('ProfileAccountDetails')}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.menuIcon}>
                <MaterialCommunityIcons name="account-edit-outline" size={20} color={colors.primary} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>Open full profile information</Text>
                <Text style={styles.helperText}>See every profile field and edit the details that are allowed.</Text>
              </View>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
          </TouchableOpacity>
        </Card>

        <Card>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={styles.sectionIcon}>
                <MaterialCommunityIcons name="shield-lock-outline" size={20} color={colors.primary} />
              </View>
              <Text style={styles.sectionTitle}>Security</Text>
            </View>
          </View>
          <Text style={styles.helperText}>Send a password reset link to your account email. If it does not arrive, check your spam folder and Firebase Auth email settings.</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Account Email</Text>
            <Text style={styles.infoValue}>{userEmail}</Text>
          </View>
          <CustomButton
            title="Send Password Reset Email"
            onPress={handlePasswordReset}
            loading={sendingReset}
            variant="secondary"
            style={styles.actionButton}
          />
          {sessionLockAppliesToCurrentRole && signupPolicy.attendeeDeviceLockEnabled ? (
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Device sign-in lock</Text>
              <Text style={styles.summaryValue}>
                {logoutLocked && sessionLockEndsAt
                  ? `This ${sessionLockedRoleLabel.toLowerCase()} account cannot log out until ${sessionLockEndsAt.toLocaleString()}.`
                  : `${sessionLockedRoleLabel} sign-ins stay on one device for ${signupPolicy.attendeeDeviceLockHours} hour${signupPolicy.attendeeDeviceLockHours === 1 ? '' : 's'}.`}
              </Text>
            </View>
          ) : null}
        </Card>

        <Card>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={styles.sectionIcon}>
                <MaterialCommunityIcons name="theme-light-dark" size={20} color={colors.primary} />
              </View>
              <Text style={styles.sectionTitle}>Appearance</Text>
            </View>
          </View>
          <View style={styles.toggleRow}>
            <View style={styles.toggleCopy}>
              <Text style={styles.infoValue}>Dark mode</Text>
              <Text style={styles.helperText}>Your preference is saved on this device and applied across the redesigned app screens.</Text>
            </View>
            <Switch
              value={darkModeEnabled}
              onValueChange={(value) => void setMode(value ? 'dark' : 'light')}
              trackColor={{ false: '#CBD5E1', true: colors.primary }}
              thumbColor="#fff"
            />
          </View>
        </Card>

        <Card>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={styles.sectionIcon}>
                <MaterialCommunityIcons name="information-outline" size={20} color={colors.primary} />
              </View>
              <Text style={styles.sectionTitle}>About VeriTrack</Text>
            </View>
          </View>
          <Text style={styles.helperText}>
            Learn more about VeriTrack, its version, and the main features available in the app.
          </Text>
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.85}
            onPress={() => navigation.getParent?.()?.navigate('ProfileAbout') ?? navigation.navigate('ProfileAbout')}
          >
            <View style={styles.menuRowLeft}>
              <View style={styles.menuIcon}>
                <MaterialCommunityIcons name="information-outline" size={20} color={colors.primary} />
              </View>
              <View style={styles.menuCopy}>
                <Text style={styles.menuTitle}>About VeriTrack</Text>
                <Text style={styles.helperText}>View app information, version details, and a quick overview of key features.</Text>
              </View>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
          </TouchableOpacity>
        </Card>

        {!isAdminRole(userProfile?.role) && (
          <Card>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderLeft}>
                <View style={styles.sectionIcon}>
                  <MaterialCommunityIcons name="message-alert-outline" size={20} color={colors.primary} />
                </View>
                <Text style={styles.sectionTitle}>Contact Us</Text>
              </View>
            </View>
            <Text style={styles.helperText}>
              Send app feedback, report an error, or attach a screenshot so the admin team can review what happened.
            </Text>
            <TouchableOpacity
              style={styles.menuRow}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('ContactSupport')}
            >
              <View style={styles.menuRowLeft}>
                <View style={styles.menuIcon}>
                  <MaterialCommunityIcons name="face-agent" size={20} color={colors.primary} />
                </View>
                <View style={styles.menuCopy}>
                  <Text style={styles.menuTitle}>Open support form</Text>
                  <Text style={styles.helperText}>Write a message and include a picture if that helps explain the issue.</Text>
                </View>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </Card>
        )}

        <TouchableOpacity style={[styles.logoutButton, logoutLocked && { opacity: 0.72 }]} onPress={() => void handleLogOut()}>
          <MaterialCommunityIcons name="logout" size={18} color="#fff" />
          <Text style={styles.logoutText}>{logoutLocked ? 'Logout Locked' : 'Log Out'}</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

export default ProfileSettingsScreen;

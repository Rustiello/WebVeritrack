import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import SectionHeader from '../../components/SectionHeader';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { AdminStackParamList, Event, isAdminRole, VeriTrackUser } from '../../models/types';
import { subscribeToUsers } from '../../services/authService';
import { subscribeToEvents } from '../../services/eventService';
import {
  DEFAULT_FREE_ELECTIVE_MASTER_LIST,
  subscribeToFreeElectiveMasterList,
} from '../../services/freeElectiveMasterListService';

type NavProp = NativeStackNavigationProp<AdminStackParamList>;

const AdminDashboardScreen: React.FC = () => {
  const { colors, radius, spacing, typography, shadows } = useAppTheme();
  const { userProfile } = useAuth();
  const hasAccess = useOrganizerAccess('admin');
  const navigation = useNavigation<NavProp>();
  const { width } = useWindowDimensions();
  const [events, setEvents] = useState<Event[]>([]);
  const [users, setUsers] = useState<VeriTrackUser[]>([]);
  const [freeElectiveListCount, setFreeElectiveListCount] = useState(
    DEFAULT_FREE_ELECTIVE_MASTER_LIST.entries.length
  );
  const [loading, setLoading] = useState(true);
  const [userError, setUserError] = useState<string | null>(null);
  const [overviewExpanded, setOverviewExpanded] = useState(false);
  const overviewReveal = useRef(new Animated.Value(0)).current;
  const isExpectedAccessChangeMessage = (message: string) =>
    message === 'Your admin access changed, so the user list was closed.';
  const hasAccessRef = useRef(hasAccess);
  const roleRef = useRef(userProfile?.role ?? null);
  const compactScreen = width < 390;
  const actionColumns = width >= 760 ? 2 : 1;
  const statGap = spacing.md;
  const sectionPadding = compactScreen ? spacing.md : spacing.lg;
  const heroPaddingTop = compactScreen ? spacing.xl : spacing['3xl'];
  const heroPaddingBottom = compactScreen ? spacing.lg : spacing.xl;
  const bodyGap = compactScreen ? spacing.lg : spacing.xl;
  const actionCardPadding = compactScreen ? spacing.md : spacing.lg;
  const actionCardWidth = actionColumns === 2 ? '48%' : '100%';
  const statCardStyle: ViewStyle = {
    // Use the grid's available width, rather than the window width, so the
    // first two cards always fit beside each other in the Overview panel.
    width: '49%',
    flexGrow: 0,
    flexShrink: 0,
    minHeight: compactScreen ? 52 : 58,
    padding: compactScreen ? spacing.sm : spacing.md,
  };
  const actionCardStyle: ViewStyle = {
    width: actionCardWidth,
    alignSelf: 'stretch' as const,
    padding: actionCardPadding,
  };

  if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }

  useEffect(() => {
    hasAccessRef.current = hasAccess;
    roleRef.current = userProfile?.role ?? null;
  }, [hasAccess, userProfile?.role]);

  useEffect(() => {
    if (!overviewExpanded) {
      overviewReveal.setValue(0);
      return;
    }

    Animated.timing(overviewReveal, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [overviewExpanded, overviewReveal]);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'], paddingTop: spacing.sm },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    hero: {
      backgroundColor: colors.secondary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: heroPaddingTop,
      paddingBottom: heroPaddingBottom,
      marginBottom: spacing.lg,
      overflow: 'hidden',
    },
    body: { paddingHorizontal: spacing.lg, gap: bodyGap },
    headerTopRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
    headerCopy: { flex: 1 },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    heading: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subheading: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    profileButton: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      backgroundColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: sectionPadding,
      gap: spacing.lg,
      ...shadows.card,
    },
    overviewSection: {
      gap: spacing.sm,
      paddingTop: spacing.xs,
    },
    overviewGroupHeader: {
      minHeight: 43,
      justifyContent: 'center',
    },
    overviewHeaderButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    overviewHeaderCopy: {
      flex: 1,
      gap: spacing.xs,
    },
    overviewHeaderTitle: { ...typography.bodyStrong, fontSize: 18 },
    overviewHeaderCopyText: { ...typography.caption, color: colors.textMuted, lineHeight: compactScreen ? 18 : undefined },
    overviewHeaderToggle: {
      ...typography.label,
      color: colors.primary,
    },
    overviewBody: {
      gap: spacing.sm,
      paddingLeft: spacing.xs,
      paddingRight: spacing.xs,
      paddingBottom: spacing.xs,
    },
    sectionCopy: {
      ...typography.caption,
      color: colors.textMuted,
      marginTop: -spacing.xs,
      lineHeight: compactScreen ? 18 : undefined,
    },
    statsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: statGap,
    },
    overviewCard: {
      ...statCardStyle,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      gap: spacing.sm,
      justifyContent: 'space-between',
      overflow: 'hidden',
    },
    overviewCardAccent: {
      width: 4,
      height: 28,
      borderRadius: radius.pill,
    },
    overviewCardValue: {
      ...typography.bodyStrong,
      color: colors.text,
      fontSize: compactScreen ? 18 : 20,
      lineHeight: compactScreen ? 22 : 24,
    },
    overviewCardLabel: {
      ...typography.caption,
      color: colors.textMuted,
      flex: 1,
    },
    actionGrid: {
      flexDirection: actionColumns === 2 ? 'row' : 'column',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    errorText: { ...typography.caption, color: 'rgba(255,255,255,0.9)', marginTop: spacing.sm },
    actionCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      gap: spacing.sm,
      ...actionCardStyle,
    },
    actionTitle: { ...typography.bodyStrong },
    actionCopy: { ...typography.caption, color: colors.textMuted },
  });

  useEffect(() => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }

    let eventsReady = false;
    let usersReady = false;

    const finishLoadingIfReady = () => {
      if (eventsReady && usersReady) {
        setLoading(false);
      }
    };

    const unsubscribeEvents = subscribeToEvents((allEvents) => {
      setEvents(allEvents);
      eventsReady = true;
      finishLoadingIfReady();
    });

    const unsubscribeMasterList = subscribeToFreeElectiveMasterList(
      (config) => {
        setFreeElectiveListCount(config.entries.length);
      },
      () => {
        setFreeElectiveListCount(DEFAULT_FREE_ELECTIVE_MASTER_LIST.entries.length);
      }
    );

    const unsubscribeUsers = subscribeToUsers(
      (allUsers) => {
        if (!hasAccessRef.current) {
          return;
        }
        setUsers(allUsers);
        setUserError(null);
        usersReady = true;
        finishLoadingIfReady();
      },
      (error) => {
        const lostAdminAccess = roleRef.current !== 'admin' || !hasAccessRef.current;

        if (lostAdminAccess || isExpectedAccessChangeMessage(error.message)) {
          usersReady = true;
          finishLoadingIfReady();
          return;
        }

        console.error(error);
        setUsers([]);
        setUserError(error.message);
        usersReady = true;
        finishLoadingIfReady();
      }
    );

    return () => {
      unsubscribeEvents();
      unsubscribeMasterList();
      unsubscribeUsers();
    };
  }, [hasAccess]);

  const counts = useMemo(
    () => ({
      admins: users.filter((user) => isAdminRole(user.role)).length,
      organizers: users.filter((user) => user.role === 'organizer').length,
      attendees: users.filter((user) => user.role === 'attendee' || !user.role).length,
      freeElectivePending: users.filter((user) => user.freeElectiveVerificationStatus === 'pending').length,
      freeElectiveApproved: users.filter((user) => user.freeElectiveVerificationStatus === 'approved').length,
      live: events.filter((event) => event.status === 'live').length,
      upcoming: events.filter((event) => event.status === 'upcoming').length,
      completed: events.filter((event) => event.status === 'completed').length,
    }),
    [events, users]
  );

  const overviewGroups = useMemo(
    () => [
      {
        title: 'User access',
        copy: 'Admins, organizers, and attendees.',
        items: [
          { label: 'Admins', value: counts.admins, accentColor: colors.primary },
          { label: 'Organizers', value: counts.organizers, accentColor: colors.secondary },
          { label: 'Attendees', value: counts.attendees, accentColor: colors.accent },
        ],
      },
      {
        title: 'Free Elective CSV',
        copy: 'Master list and matched accounts.',
        items: [
          { label: 'CSV entries', value: freeElectiveListCount, accentColor: colors.primary },
          { label: 'Matched', value: counts.freeElectiveApproved, accentColor: colors.success },
        ],
      },
      {
        title: 'Event status',
        copy: 'Live, upcoming, and completed.',
        items: [
          { label: 'Live', value: counts.live, accentColor: colors.success },
          { label: 'Upcoming', value: counts.upcoming, accentColor: colors.primary },
          { label: 'Completed', value: counts.completed, accentColor: colors.textMuted },
        ],
      },
    ],
    [
      counts.admins,
      counts.organizers,
      counts.attendees,
      counts.freeElectivePending,
      counts.freeElectiveApproved,
      counts.live,
      counts.upcoming,
      counts.completed,
      colors.primary,
      colors.secondary,
      colors.accent,
      colors.warning,
      colors.success,
      colors.textMuted,
    ],
  );

  const toggleOverview = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOverviewExpanded((current) => !current);
  };
  const overviewRevealStyle = {
    opacity: overviewReveal,
    transform: [
      {
        translateY: overviewReveal.interpolate({
          inputRange: [0, 1],
          outputRange: [-8, 0],
        }),
      },
    ],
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Admin Workspace</Text>
            <Text style={styles.heading}>{userProfile?.displayName || 'Admin Dashboard'}</Text>
            <Text style={styles.subheading}>Separate oversight for users, event operations, analytics, and active sessions.</Text>
            {userError ? <Text style={styles.errorText}>{userError}</Text> : null}
          </View>
          <TouchableOpacity style={styles.profileButton} onPress={() => navigation.navigate('ProfileSettings')}>
            <MaterialCommunityIcons name="cog-outline" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.sectionCard}>
          <TouchableOpacity activeOpacity={0.85} style={styles.overviewHeaderButton} onPress={toggleOverview}>
            <View style={styles.overviewHeaderCopy}>
              <Text style={styles.overviewHeaderTitle}>Overview</Text>
              <Text style={styles.overviewHeaderCopyText}>
                A quick snapshot of users, reviews, and event status across the platform.
              </Text>
            </View>
            <Text style={styles.overviewHeaderToggle}>{overviewExpanded ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
          {overviewExpanded ? (
            <Animated.View style={[styles.overviewBody, overviewRevealStyle]}>
              {overviewGroups.map((group) => (
                <View key={group.title} style={styles.overviewSection}>
                  <View style={[styles.overviewHeaderCopy, styles.overviewGroupHeader]}>
                    <Text style={styles.overviewHeaderTitle}>{group.title}</Text>
                    <Text style={styles.overviewHeaderCopyText}>{group.copy}</Text>
                  </View>
                  <View style={styles.statsGrid}>
                    {group.items.map((item) => (
                      <View key={item.label} style={styles.overviewCard}>
                        <View style={[styles.overviewCardAccent, { backgroundColor: item.accentColor }]} />
                        <Text style={styles.overviewCardLabel}>{item.label}</Text>
                        <Text style={styles.overviewCardValue}>{item.value}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </Animated.View>
          ) : null}
        </View>

        <SectionHeader title="Admin Actions" />
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('AdminUsers')}>
            <MaterialCommunityIcons name="account-cog-outline" size={24} color={colors.primary} />
            <Text style={styles.actionTitle}>Manage User Roles</Text>
            <Text style={styles.actionCopy}>Promote to admin, organizer, or attendee, and remove user profiles.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('AdminCreatorRequests')}>
            <MaterialCommunityIcons name="clipboard-account-outline" size={24} color={colors.primary} />
            <Text style={styles.actionTitle}>Review Admin Access Requests</Text>
            <Text style={styles.actionCopy}>Approve or reject professor admin-access requests that were submitted without a login.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('FreeElectiveStudents')}>
            <MaterialCommunityIcons name="file-delimited-outline" size={24} color={colors.success} />
            <Text style={styles.actionTitle}>Free Elective Students</Text>
            <Text style={styles.actionCopy}>Upload the Free Elective CSV master list and review verified student sections.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('AdminPasswordPolicy')}>
            <MaterialCommunityIcons name="form-textbox-password" size={24} color={colors.primary} />
            <Text style={styles.actionTitle}>Signup Policy</Text>
            <Text style={styles.actionCopy}>Control which password rules are required during account creation.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('CreateEvent')}>
            <MaterialCommunityIcons name="calendar-plus" size={24} color={colors.secondary} />
            <Text style={styles.actionTitle}>Create New Event</Text>
            <Text style={styles.actionCopy}>Admins can create events directly from their own workspace.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('AdminEventCenter')}>
            <MaterialCommunityIcons name="clipboard-list-outline" size={24} color={colors.accent} />
            <Text style={styles.actionTitle}>Event Control Center</Text>
            <Text style={styles.actionCopy}>See event owners, export CSV, generate certificates, and change templates.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('CertificateEditor')}>
            <MaterialCommunityIcons name="file-certificate-outline" size={24} color={colors.primary} />
            <Text style={styles.actionTitle}>Certificate Editor</Text>
            <Text style={styles.actionCopy}>Open and customize the certificate template for any in-app event.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('SupportInbox')}>
            <MaterialCommunityIcons name="message-alert-outline" size={24} color={colors.secondary} />
            <Text style={styles.actionTitle}>Support Inbox</Text>
            <Text style={styles.actionCopy}>Review app issue reports and screenshots sent from attendee and organizer profiles.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('Analytics')}>
            <MaterialCommunityIcons name="chart-box-outline" size={24} color={colors.success} />
            <Text style={styles.actionTitle}>Analytics</Text>
            <Text style={styles.actionCopy}>Review platform-wide attendance and anomaly trends.</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
};

export default AdminDashboardScreen;


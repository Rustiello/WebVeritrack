import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import SectionHeader from '../../components/SectionHeader';
import StatCard from '../../components/StatCard';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Event, isAdminRole } from '../../models/types';
import { getEventAttendance, isAttendanceCounted } from '../../services/attendanceService';
import { getEventCertificates } from '../../services/certificateService';
import { canOrganizerAccessEvent } from '../../services/eventAudienceService';
import { deleteEvent, subscribeToEvents } from '../../services/eventService';
import { useResponsiveLayout } from '../../utils/responsive';

const OrganizerDashboardScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { statColumnWidth, twoColumnWidth } = useResponsiveLayout();
  const { userProfile } = useAuth();
  const navigation = useNavigation<any>();
  const [allEvents, setAllEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [totals, setTotals] = useState({ attendees: 0, onSiteRate: 0, certificates: 0, pendingRemoteReviews: 0 });
  const [pendingRemoteReviewCounts, setPendingRemoteReviewCounts] = useState<Record<string, number>>({});
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const isAdmin = isAdminRole(userProfile?.role);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    headerCard: {
      backgroundColor: colors.background,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['2xl'],
      paddingBottom: spacing.sm,
    },
    body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
    headerTopRow: { gap: spacing.md },
    headerCopy: { flex: 1 },
    eyebrow: {
      ...typography.caption,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    title: { ...typography.title, color: colors.text, marginBottom: spacing.sm },
    subtitle: { ...typography.body, color: colors.textMuted },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    statCard: { minWidth: statColumnWidth, flexBasis: statColumnWidth, flexGrow: 1, padding: spacing.md, minHeight: 96 },
    actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    actionCard: {
      width: twoColumnWidth,
      flexGrow: 1,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      gap: spacing.xs,
    },
    actionTitle: { ...typography.bodyStrong },
    actionCopy: { ...typography.caption, color: colors.textMuted },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body },
    eventCard: { gap: spacing.sm, padding: spacing.md },
    eventHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
    statusPill: {
      alignSelf: 'flex-start',
      backgroundColor: colors.primarySoft,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    statusText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
    eventActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.md, alignItems: 'center', flexShrink: 1 },
    manageLink: { ...typography.label, color: colors.primary },
    qrLink: { ...typography.label, color: colors.secondary },
    editLink: { ...typography.label, color: colors.accent },
    eventTitle: { ...typography.bodyStrong, fontSize: 18 },
    eventMeta: { ...typography.body, color: colors.textMuted },
    reviewBadge: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(245,158,11,0.16)',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    reviewBadgeText: { ...typography.caption, color: colors.warning, fontWeight: '700' },
    swipeDeleteAction: {
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      marginBottom: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.error,
    },
    swipeDeleteText: { ...typography.label, color: '#fff' },
    quickActionIcon: {
      width: 34,
      height: 34,
      borderRadius: radius.lg,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
    },
  });

  const loadTotals = async (eventsToMeasure: Event[]) => {
    const ownedEvents = userProfile?.uid
      ? eventsToMeasure.filter((event) => event.organizerId === userProfile.uid)
      : [];

    const attendanceGroups = await Promise.all(ownedEvents.map((event) => getEventAttendance(event.id)));
    const certificateGroups = await Promise.all(ownedEvents.map((event) => getEventCertificates(event.id)));

    const allAttendance = attendanceGroups.flat();
    const allCertificates = certificateGroups.flat();
    const countedAttendance = allAttendance.filter(isAttendanceCounted);
    const onSiteCount = countedAttendance.filter((item) => item.type === 'on-site').length;
    const nextPendingRemoteReviewCounts = Object.fromEntries(
      ownedEvents.map((event, index) => [
        event.id,
        attendanceGroups[index].filter(
          (item) => item.type === 'remote' && (item.reviewStatus ?? 'pending') === 'pending'
        ).length,
      ])
    );
    const pendingRemoteReviews = Object.values(nextPendingRemoteReviewCounts).reduce((sum, value) => sum + value, 0);

    setPendingRemoteReviewCounts(nextPendingRemoteReviewCounts);

    setTotals({
      attendees: countedAttendance.length,
      onSiteRate: countedAttendance.length ? Math.round((onSiteCount / countedAttendance.length) * 100) : 0,
      certificates: allCertificates.length,
      pendingRemoteReviews,
    });
  };

  useEffect(() => {
    if (!userProfile?.uid) {
      setAllEvents([]);
      setTotals({ attendees: 0, onSiteRate: 0, certificates: 0, pendingRemoteReviews: 0 });
      setPendingRemoteReviewCounts({});
      setLoading(false);
      return;
    }

    setLoading(true);

    const unsubscribe = subscribeToEvents((allEvents) => {
      setAllEvents(allEvents);

      void (async () => {
        try {
          await loadTotals(allEvents);
        } finally {
          setLoading(false);
        }
      })();
    });

    return unsubscribe;
  }, [userProfile]);

  const events = isAdmin
    ? allEvents
    : allEvents.filter((event) => canOrganizerAccessEvent(event, userProfile));
  const liveEvents = events.filter((event) => event.status === 'live');
  const upcomingEvents = events.filter((event) => event.status === 'upcoming');
  const completedEvents = events.filter((event) => event.status === 'completed');

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadTotals(allEvents);
    } catch (error) {
      console.error(error);
      Alert.alert('Refresh failed', 'We could not refresh organizer data right now.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteEvent = (event: Event) => {
    const canDelete = isAdmin || event.organizerId === userProfile?.uid;
    if (!canDelete) {
      Alert.alert('Access denied', 'You can only delete events that you created.');
      return;
    }

    const removeEvent = async () => {
      try {
        setDeletingEventId(event.id);
        await deleteEvent(event.id);
      } catch (error) {
        console.error(error);
        Alert.alert('Delete failed', 'We could not delete this event right now.');
      } finally {
        setDeletingEventId(null);
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm(`Delete event\n\nDelete "${event.title}"? This cannot be undone.`)) {
        void removeEvent();
      }
      return;
    }

    Alert.alert('Delete event', `Delete "${event.title}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void removeEvent(),
      },
    ]);
  };

  const renderEventCard = (event: Event, hint?: string) => (
      <Card key={event.id} style={styles.eventCard}>
        <View style={styles.eventHeader}>
          <View style={styles.statusPill}>
            <Text style={styles.statusText}>{event.status.toUpperCase()}</Text>
          </View>
          <View style={styles.eventActions}>
            <>
              <TouchableOpacity onPress={() => navigation.navigate('OrganizerEventDetails', { eventId: event.id })}>
                <Text style={styles.manageLink}>Manage</Text>
              </TouchableOpacity>
              {(isAdmin || event.organizerId === userProfile?.uid) ? (
                <TouchableOpacity onPress={() => handleDeleteEvent(event)} disabled={deletingEventId === event.id}>
                  <Text style={[styles.manageLink, { color: colors.error }]}>
                    {deletingEventId === event.id ? 'Deleting…' : 'Delete'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {(event.status === 'live' || event.status === 'upcoming') ? (
                <TouchableOpacity onPress={() => navigation.navigate('EventQr', { eventId: event.id })}>
                  <Text style={styles.qrLink}>Show QR</Text>
                </TouchableOpacity>
              ) : null}
            </>
          </View>
        </View>
        <Text style={styles.eventTitle}>{event.title}</Text>
        <Text style={styles.eventMeta}>{format(event.startDate, 'MMM d, yyyy - p')}</Text>
        <Text style={styles.eventMeta}>{event.venueName}</Text>
        {(pendingRemoteReviewCounts[event.id] ?? 0) > 0 ? (
          <View style={styles.reviewBadge}>
            <Text style={styles.reviewBadgeText}>
              Pending Remote Reviews: {pendingRemoteReviewCounts[event.id]}
            </Text>
          </View>
        ) : null}
        {!isAdmin && event.organizerId !== userProfile?.uid ? <Text style={styles.emptyCopy}>This event is visible to your course.</Text> : null}
        {hint ? <Text style={styles.emptyCopy}>{hint}</Text> : null}
      </Card>
  );

  const openOrganizerAnalytics = () => {
    navigation.getParent?.()?.navigate('AnalyticsTab');
  };

  const eventsNeedingReview = events.filter((event) => (pendingRemoteReviewCounts[event.id] ?? 0) > 0);

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={colors.primary} />}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerCard}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Organizer Workspace</Text>
            <Text style={styles.title}>{userProfile?.displayName || 'Organizer Dashboard'}</Text>
            <Text style={styles.subtitle}>{isAdmin ? 'Manage organizer access, monitor events, and oversee the platform from one place.' : 'Track attendance, review your department events, and issue certificates with confidence.'}</Text>
          </View>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.statsGrid}>
          <StatCard label="Total Events" value={events.length} style={styles.statCard} />
          <StatCard label="Total Attendees" value={totals.attendees} accentColor={colors.secondary} style={styles.statCard} />
          <StatCard label="On-Site Rate" value={`${totals.onSiteRate}%`} accentColor={colors.accent} style={styles.statCard} />
          <StatCard label="Certificates Issued" value={totals.certificates} accentColor={colors.success} style={styles.statCard} />
          <StatCard label="Pending Remote Reviews" value={totals.pendingRemoteReviews} accentColor={colors.warning} style={styles.statCard} />
        </View>

        {eventsNeedingReview.length > 0 ? (
          <>
            <SectionHeader title="Needs Review" />
            <View style={styles.actionGrid}>
              {eventsNeedingReview.map((event) => (
                <TouchableOpacity
                  key={`review-${event.id}`}
                  style={styles.actionCard}
                  onPress={() => navigation.navigate('OrganizerEventDetails', { eventId: event.id })}
                >
                  <MaterialCommunityIcons name="clipboard-alert-outline" size={24} color={colors.warning} />
                  <Text style={styles.actionTitle}>{event.title}</Text>
                  <Text style={styles.actionCopy}>
                    {pendingRemoteReviewCounts[event.id]} attendee{pendingRemoteReviewCounts[event.id] === 1 ? '' : 's'} need manual evaluation in the Manage screen.
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}

        <SectionHeader title="Quick Actions" />
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('OrganizerEvents')}>
            <View style={styles.quickActionIcon}>
              <MaterialCommunityIcons name="calendar-month-outline" size={22} color={colors.text} />
            </View>
            <Text style={styles.actionTitle}>Open Events Screen</Text>
            <Text style={styles.actionCopy}>Browse all live, upcoming, and completed department events in one focused list.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('CreateEvent')}>
            <View style={styles.quickActionIcon}>
              <MaterialCommunityIcons name="calendar-plus" size={22} color={colors.text} />
            </View>
            <Text style={styles.actionTitle}>Create New Event</Text>
            <Text style={styles.actionCopy}>Set schedule, location radius, and QR validation details.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={openOrganizerAnalytics}>
            <View style={styles.quickActionIcon}>
              <MaterialCommunityIcons name="chart-bar" size={22} color={colors.text} />
            </View>
            <Text style={styles.actionTitle}>View Analytics</Text>
            <Text style={styles.actionCopy}>Review department attendance trends and suspicious activity flags.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('FreeElectiveStudents')}>
            <View style={styles.quickActionIcon}>
              <MaterialCommunityIcons name="file-document-check-outline" size={22} color={colors.text} />
            </View>
            <Text style={styles.actionTitle}>Free Elective Students</Text>
            <Text style={styles.actionCopy}>Open the registered student list and review COM PDFs for Free Elective enrollment.</Text>
          </TouchableOpacity>

          {isAdmin ? (
            <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('Admin')}>
              <View style={styles.quickActionIcon}>
                <MaterialCommunityIcons name="shield-account-outline" size={22} color={colors.text} />
              </View>
              <Text style={styles.actionTitle}>Manage User Roles</Text>
              <Text style={styles.actionCopy}>Promote attendees to organizers or revoke organizer access when needed.</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
};

export default OrganizerDashboardScreen;

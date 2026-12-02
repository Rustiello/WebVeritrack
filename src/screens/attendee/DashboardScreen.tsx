import React, { useEffect, useMemo, useState } from 'react';
import { LayoutAnimation, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, UIManager, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import AttendeeEventCard from '../../components/AttendeeEventCard';
import Card from '../../components/Card';
import SectionHeader from '../../components/SectionHeader';
import StatCard from '../../components/StatCard';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Attendance, Certificate, Event, EventResponse } from '../../models/types';
import { getUserAttendance, isAttendanceCounted, subscribeToUserAttendance } from '../../services/attendanceService';
import { getUserCertificates, subscribeToUserCertificates } from '../../services/certificateService';
import { canUserViewEvent } from '../../services/eventAudienceService';
import { subscribeToUserEventResponses } from '../../services/eventResponseService';
import { subscribeToEvents } from '../../services/eventService';
import { isAudienceProfileIncomplete } from '../../utils/profileCompletion';
import { useResponsiveLayout } from '../../utils/responsive';

const getCurrentEventStatus = (event: Event, now: Date): Event['status'] => {
  if (now < event.startDate) {
    return 'upcoming';
  }

  if (now > event.endDate) {
    return 'completed';
  }

  return 'live';
};

const DashboardScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { statColumnWidth, isWide } = useResponsiveLayout();
  const { userProfile } = useAuth();
  const navigation = useNavigation<any>();
  const [events, setEvents] = useState<Event[]>([]);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const [attended, setAttended] = useState<Attendance[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [eventResponses, setEventResponses] = useState<Record<string, EventResponse>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [showAttendedInfo, setShowAttendedInfo] = useState(false);
  const [showCertificatesInfo, setShowCertificatesInfo] = useState(false);
  const [showUpcomingInfo, setShowUpcomingInfo] = useState(false);
  const [showCompletionInfo, setShowCompletionInfo] = useState(false);
  const [showLiveEvents, setShowLiveEvents] = useState(false);
  const [showUpcomingEvents, setShowUpcomingEvents] = useState(false);
  const [showCompletedEvents, setShowCompletedEvents] = useState(false);
  const profileNeedsUpdate = isAudienceProfileIncomplete(userProfile);

  if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      backgroundColor: colors.primary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing['2xl'],
    },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    greeting: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subgreeting: {
      ...typography.body,
      color: 'rgba(255,255,255,0.84)',
      maxWidth: isWide ? 600 : 320,
    },
    bodyContent: {
      padding: spacing.lg,
      paddingTop: spacing.lg,
      gap: spacing.xl,
      paddingBottom: spacing['3xl'],
    },
    summaryCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      gap: spacing.sm,
      ...(mode === 'dark'
        ? {}
        : { shadowColor: '#0F172A', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 2 }),
    },
    summaryLabel: {
      ...typography.caption,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    statsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    statCard: {
      minWidth: statColumnWidth,
      flexBasis: statColumnWidth,
      flexGrow: 1,
    },
    statCardTrigger: {
      gap: spacing.sm,
    },
    compactStatCard: {
      minHeight: 96,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      gap: spacing.xs,
    },
    statCardPanel: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: spacing.md,
      gap: spacing.sm,
    },
    statCardText: {
      ...typography.body,
      color: colors.textMuted,
    },
    statCardMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    statCardMetaLabel: {
      ...typography.caption,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    statCardMetaValue: {
      ...typography.bodyStrong,
      color: colors.text,
    },
    actionGrid: { gap: spacing.md },
    actionCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    noticeCard: {
      backgroundColor: colors.primarySoft,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    noticeTitle: { ...typography.bodyStrong },
    noticeCopy: { ...typography.body, color: colors.textMuted },
    noticeButton: {
      alignSelf: 'flex-start',
      backgroundColor: colors.primary,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    noticeButtonText: { ...typography.label, color: '#fff' },
    actionTitle: { ...typography.bodyStrong },
    actionCopy: { ...typography.caption },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body },
    eventSectionCard: { gap: spacing.lg },
    eventSectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    eventSectionToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    eventSectionTitle: { ...typography.bodyStrong, fontSize: 18 },
    eventSectionCount: { ...typography.caption, color: colors.textMuted },
  });

  useEffect(() => {
    const unsubscribe = subscribeToEvents((allEvents) => {
      setEvents(allEvents);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!userProfile?.uid) {
      setAttended([]);
      return undefined;
    }

    return subscribeToUserAttendance(userProfile.uid, setAttended);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setCertificates([]);
      return undefined;
    }

    return subscribeToUserCertificates(userProfile.uid, setCertificates);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setEventResponses({});
      return undefined;
    }

    return subscribeToUserEventResponses(userProfile.uid, (responses) => {
      setEventResponses(
        responses.reduce<Record<string, EventResponse>>((acc, response) => {
          acc[response.eventId] = response;
          return acc;
        }, {})
      );
    });
  }, [userProfile?.uid]);

  const loadUserData = async () => {
    if (!userProfile?.uid) return;
    const [attendanceData, certificateData] = await Promise.all([
      getUserAttendance(userProfile.uid),
      getUserCertificates(userProfile.uid),
    ]);
    setAttended(attendanceData);
    setCertificates(certificateData);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadUserData();
    setRefreshing(false);
  };

  const toggleInfo = (setter: React.Dispatch<React.SetStateAction<boolean>>) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setter((current) => !current);
  };

  const visibleEvents = useMemo(
    () =>
      events
        .map((event) => ({ ...event, status: getCurrentEventStatus(event, new Date(currentTime)) }))
        .filter((event) => canUserViewEvent(event, userProfile)),
    [currentTime, events, userProfile]
  );

  const eligibleEvents = visibleEvents;
  const countedAttendance = attended.filter(isAttendanceCounted);
  const declinedEventIds = new Set(
    Object.values(eventResponses)
      .filter((response) => response.status === 'declined')
      .map((response) => response.eventId)
  );
  const completionEligibleEvents = eligibleEvents.filter((event) => !declinedEventIds.has(event.id));
  const eligibleEventIds = new Set(completionEligibleEvents.map((event) => event.id));
  const attendedEventIds = new Set([
    ...countedAttendance.map((item) => item.eventId),
    ...certificates.map((item) => item.eventId),
  ]);
  const attendedEventCount = Array.from(attendedEventIds).filter((eventId) => eligibleEventIds.has(eventId)).length;
  const completionRate =
    completionEligibleEvents.length > 0 ? Math.round((attendedEventCount / completionEligibleEvents.length) * 100) : 0;
  const liveEvents = eligibleEvents.filter((event) => event.status === 'live').slice(0, 3);
  const upcomingEventCount = eligibleEvents.filter((event) => event.status === 'upcoming').length;
  const upcomingEvents = eligibleEvents.filter((event) => event.status === 'upcoming').slice(0, 3);
  const completedEvents = eligibleEvents.filter((event) => event.status === 'completed').slice(0, 3);
  const progressCopy = completionEligibleEvents.length > 0
    ? `${attendedEventCount} of ${completionEligibleEvents.length} eligible events attended`
    : 'No eligible events yet.';

  const renderExpandableStatCard = ({
    label,
    value,
    accentColor,
    expanded,
    onPress,
    style,
    children,
    cardStyle,
  }: {
    label: string;
    value: string | number;
    accentColor?: string;
    expanded: boolean;
    onPress: () => void;
    style?: object;
    children: React.ReactNode;
    cardStyle?: object;
  }) => (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={style}>
      <View style={styles.statCardTrigger}>
        <StatCard label={label} value={value} accentColor={accentColor} style={cardStyle} />
        {expanded ? <View style={styles.statCardPanel}>{children}</View> : null}
      </View>
    </TouchableOpacity>
  );

  const renderEventCard = (event: Event) => (
    <AttendeeEventCard
      key={event.id}
      event={event}
      onPress={() => navigation.navigate('EventDetails', { eventId: event.id })}
    />
  );

  const renderEventSection = (
    title: string,
    sectionEvents: Event[],
    emptyTitle: string,
    emptyCopy: string
  ) => (
    <Card style={styles.eventSectionCard}>
      <View style={styles.eventSectionHeader}>
        <View style={styles.eventSectionToggle}>
          <Text style={styles.eventSectionTitle}>{title}</Text>
          <Text style={styles.eventSectionCount}>{sectionEvents.length} shown</Text>
        </View>
      </View>
      {
        sectionEvents.length === 0 ? (
          <View>
            <Text style={styles.emptyTitle}>{emptyTitle}</Text>
            <Text style={styles.emptyCopy}>{emptyCopy}</Text>
          </View>
        ) : (
          sectionEvents.map(renderEventCard)
        )
      }
    </Card>
  );

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={styles.eyebrow}>Attendee Dashboard</Text>
        <Text style={styles.greeting}>Welcome, {userProfile?.displayName ?? 'User'}</Text>
        <Text style={styles.subgreeting}>Stay on top of live events, valid check-ins, and issued certificates.</Text>
      </View>

      <View style={styles.bodyContent}>
        {profileNeedsUpdate ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>Update your profile to unlock department events</Text>
            <Text style={styles.noticeCopy}>
              Your account is signed in, but your department details are still incomplete. Add your department,
              program, year, and section so the correct events appear in your account.
            </Text>
            <TouchableOpacity style={styles.noticeButton} onPress={() => navigation.navigate('ProfileAccountDetails')}>
              <Text style={styles.noticeButtonText}>Update Profile</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Your Progress</Text>

          <View style={styles.statsGrid}>
            {renderExpandableStatCard({
              label: 'Attended',
              value: attendedEventCount,
              expanded: showAttendedInfo,
              onPress: () => toggleInfo(setShowAttendedInfo),
              style: styles.statCard,
              cardStyle: styles.compactStatCard,
              children: (
                <>
                  <Text style={styles.statCardText}>Events you checked in to.</Text>
                  <View style={styles.statCardMeta}>
                    <Text style={styles.statCardMetaLabel}>Total</Text>
                    <Text style={styles.statCardMetaValue}>{attendedEventCount}</Text>
                  </View>
                </>
              ),
            })}
            {renderExpandableStatCard({
              label: 'Certificates',
              value: certificates.length,
              accentColor: colors.secondary,
              expanded: showCertificatesInfo,
              onPress: () => toggleInfo(setShowCertificatesInfo),
              style: styles.statCard,
              cardStyle: styles.compactStatCard,
              children: (
                <>
                  <Text style={styles.statCardText}>Certificates issued to you.</Text>
                  <View style={styles.statCardMeta}>
                    <Text style={styles.statCardMetaLabel}>Issued</Text>
                    <Text style={styles.statCardMetaValue}>{certificates.length}</Text>
                  </View>
                </>
              ),
            })}
            {renderExpandableStatCard({
              label: 'Upcoming',
              value: upcomingEventCount,
              accentColor: colors.success,
              expanded: showUpcomingInfo,
              onPress: () => toggleInfo(setShowUpcomingInfo),
              style: styles.statCard,
              cardStyle: styles.compactStatCard,
              children: (
                <>
                  <Text style={styles.statCardText}>Scheduled events you can join.</Text>
                  <View style={styles.statCardMeta}>
                    <Text style={styles.statCardMetaLabel}>Scheduled</Text>
                    <Text style={styles.statCardMetaValue}>{upcomingEventCount}</Text>
                  </View>
                </>
              ),
            })}
            {renderExpandableStatCard({
              label: 'Completion Rate',
              value: `${completionRate}%`,
              accentColor: colors.accent,
              expanded: showCompletionInfo,
              onPress: () => toggleInfo(setShowCompletionInfo),
              style: styles.statCard,
              cardStyle: styles.compactStatCard,
              children: (
                <>
                  <Text style={styles.statCardText}>
                    Based on eligible events. Declined events are excluded.
                  </Text>
                  <View style={styles.statCardMeta}>
                    <Text style={styles.statCardMetaLabel}>Eligible</Text>
                    <Text style={styles.statCardMetaValue}>{completionEligibleEvents.length}</Text>
                  </View>
                  <Text style={styles.statCardText}>
                    Declined: {Math.max(eligibleEvents.length - completionEligibleEvents.length, 0)}
                  </Text>
                  <Text style={styles.statCardText}>{progressCopy}</Text>
                </>
              ),
            })}
          </View>
        </View>

        <SectionHeader title="Quick Actions" />
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('Scan')}>
            <MaterialCommunityIcons name="qrcode-scan" size={24} color={colors.primary} />
            <Text style={styles.actionTitle}>Scan QR Code</Text>
            <Text style={styles.actionCopy}>Open a live event and validate your attendance at the venue.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('Certificates')}>
            <MaterialCommunityIcons name="file-certificate-outline" size={24} color={colors.secondary} />
            <Text style={styles.actionTitle}>View Certificates</Text>
            <Text style={styles.actionCopy}>See your issued certificates and open the PDF copy anytime.</Text>
          </TouchableOpacity>
        </View>

        <SectionHeader title="Event Overview" actionLabel="View all" onPressAction={() => navigation.navigate('Events')} />
        {eligibleEvents.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>No events available</Text>
            <Text style={styles.emptyCopy}>Events you can access from your dashboard timeline will appear here as soon as they are published for your audience.</Text>
          </Card>
        ) : (
          <>
            {renderEventSection('Live', liveEvents, 'Nothing live right now', 'Live events will appear here when attendance is open.')}
            {renderEventSection('Upcoming', upcomingEvents, 'No upcoming events yet', 'Your next available events will appear here once they are scheduled.')}
            {renderEventSection('Completed', completedEvents, 'No completed events yet', 'Finished events will remain here so you can review them later.')}
          </>
        )}
      </View>
    </ScrollView>
  );
};

export default DashboardScreen;

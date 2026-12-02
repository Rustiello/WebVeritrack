import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Circle, G } from 'react-native-svg';

import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { Attendance, Event, EventResponse, isAdminRole, VeriTrackUser } from '../../models/types';
import { getAllUsers, getUsersData } from '../../services/authService';
import { getEventAttendance } from '../../services/attendanceService';
import { canOrganizerAccessEvent } from '../../services/eventAudienceService';
import { getEventResponses } from '../../services/eventResponseService';
import { getAllEvents } from '../../services/eventService';
import { checkDailyLimit, isQuotaExceededError } from '../../services/firebaseQuotaService';

type ReviewState = 'pending' | 'reviewed' | 'ignored';
type AnalyticsSectionKey = 'overview' | 'responses' | 'profiles' | 'anomalies';

type SuspiciousItem = {
  id: string;
  title: string;
  description: string;
  category: 'flagged' | 'cluster' | 'overlap';
  severity: 'low' | 'medium' | 'high';
  state: ReviewState;
  eventTitle?: string;
};

type PieDatum = {
  label: string;
  count: number;
  color: string;
};

const PIE_COLORS = ['#2563EB', '#14B8A6', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#84CC16', '#F97316'];
const ADMIN_EVENT_CHART_LIMIT = 8;
const ADMIN_ANOMALY_CARD_LIMIT = 6;
const ANALYTICS_MANUAL_REFRESH_COOLDOWN_MS = 45 * 60 * 1000;
const ANALYTICS_DAILY_REFRESH_LIMIT = 6;

type AnalyticsSnapshot = {
  events: Event[];
  attendance: Attendance[];
  eventResponses: EventResponse[];
  attendeeProfiles: Record<string, VeriTrackUser>;
  allRegisteredUsers: VeriTrackUser[];
  loadedAt: number;
};

// Kept outside the screen so navigating away and back does not re-read the
// complete analytics dataset. This is deliberately memory-only: analytics can
// be stale for a few minutes, but no personal data is persisted on-device.
const analyticsCache = new Map<string, AnalyticsSnapshot>();

const toPieData = (counts: Map<string, number>): PieDatum[] =>
  Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, count], index) => ({
      label,
      count,
      color: PIE_COLORS[index % PIE_COLORS.length],
    }));

const PieChartCard: React.FC<{
  title: string;
  data: PieDatum[];
  emptyCopy: string;
  showLegendWhenZero?: boolean;
  renderLegendItem?: (item: PieDatum, total: number) => React.ReactNode;
}> = ({ title, data, emptyCopy, showLegendWhenZero = false, renderLegendItem }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const size = 180;
  const strokeWidth = 28;
  const radiusValue = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radiusValue;
  const total = data.reduce((sum, item) => sum + item.count, 0);

  const styles = StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.lg,
    },
    title: { ...typography.bodyStrong, fontSize: 18 },
    chartWrap: { alignItems: 'center', justifyContent: 'center' },
    centerLabel: {
      position: 'absolute',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    centerValue: { ...typography.title, color: colors.text },
    centerText: { ...typography.caption, color: colors.textMuted },
    legend: { gap: spacing.sm },
    legendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    legendDot: { width: 12, height: 12, borderRadius: radius.pill },
    legendLabel: { ...typography.body, flex: 1 },
    legendValue: { ...typography.label, color: colors.textMuted },
    emptyCopyText: { ...typography.body, color: colors.textMuted },
  });

  let offset = 0;
  const segments = data.map((item) => {
    const fraction = total > 0 ? item.count / total : 0;
    const segmentLength = circumference * fraction;
    const segment = {
      ...item,
      strokeDasharray: `${segmentLength} ${circumference}`,
      strokeDashoffset: -offset,
    };
    offset += segmentLength;
    return segment;
  });

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      {total === 0 && !showLegendWhenZero ? (
        <Text style={styles.emptyCopyText}>{emptyCopy}</Text>
      ) : (
        <>
          {total > 0 ? (
            <View style={styles.chartWrap}>
              <Svg width={size} height={size}>
                <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
                  <Circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radiusValue}
                    stroke={colors.surfaceMuted}
                    strokeWidth={strokeWidth}
                    fill="transparent"
                  />
                  {segments.map((item) => (
                    <Circle
                      key={`${title}-${item.label}`}
                      cx={size / 2}
                      cy={size / 2}
                      r={radiusValue}
                      stroke={item.color}
                      strokeWidth={strokeWidth}
                      fill="transparent"
                      strokeDasharray={item.strokeDasharray}
                      strokeDashoffset={item.strokeDashoffset}
                    />
                  ))}
                </G>
              </Svg>
              <View style={styles.centerLabel}>
                <Text style={styles.centerValue}>{total}</Text>
                <Text style={styles.centerText}>Total</Text>
              </View>
            </View>
          ) : (
            <Text style={styles.emptyCopyText}>{emptyCopy}</Text>
          )}

          <View style={styles.legend}>
            {data.map((item) =>
              renderLegendItem ? (
                <React.Fragment key={`${title}-legend-${item.label}`}>
                  {renderLegendItem(item, total)}
                </React.Fragment>
              ) : (
                <View key={`${title}-legend-${item.label}`} style={styles.legendRow}>
                  <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                  <Text style={styles.legendLabel}>{item.label}</Text>
                  <Text style={styles.legendValue}>
                    {item.count} ({total > 0 ? Math.round((item.count / total) * 100) : 0}%)
                  </Text>
                </View>
              )
            )}
          </View>
        </>
      )}
    </View>
  );
};

const AnalyticsScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const hasAccess = useOrganizerAccess();
  const navigation = useNavigation();
  const [events, setEvents] = useState<Event[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [eventResponses, setEventResponses] = useState<EventResponse[]>([]);
  const [attendeeProfiles, setAttendeeProfiles] = useState<Record<string, VeriTrackUser>>({});
  const [allRegisteredUsers, setAllRegisteredUsers] = useState<VeriTrackUser[]>([]);
  const [reviewMap, setReviewMap] = useState<Record<string, ReviewState>>({});
  const [departmentExpandedMap, setDepartmentExpandedMap] = useState<Record<string, boolean>>({});
  const [departmentBreakdownExpandedMap, setDepartmentBreakdownExpandedMap] = useState<Record<string, boolean>>({});
  const [activeSection, setActiveSection] = useState<AnalyticsSectionKey>('overview');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const initialAnalyticsKeyRef = useRef<string | null>(null);
  const isMountedRef = useRef(false);
  const isLoadingRef = useRef(false);
  const refreshRequestPendingRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [manualRefreshLocked, setManualRefreshLocked] = useState(false);
  const manualRefreshTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAdmin = isAdminRole(userProfile?.role);
  const scopeLabel = isAdmin ? 'platform' : 'department';
  const canManuallyRefresh = !manualRefreshLocked;

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    hero: {
      backgroundColor: colors.primary,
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
    refreshHint: { ...typography.caption, color: 'rgba(255,255,255,0.74)', marginTop: spacing.md },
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
    section: { gap: spacing.md },
    sectionTitle: { ...typography.sectionTitle },
    sectionCaption: { ...typography.caption, color: colors.textMuted },
    chartCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.xl,
      gap: spacing.md,
    },
    chartStack: { gap: spacing.md },
    sectionSwitcherCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      gap: spacing.md,
    },
    sectionSwitcherTitle: { ...typography.bodyStrong },
    sectionSwitcherRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    sectionChip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    sectionChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    sectionChipText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    sectionChipTextActive: { color: colors.primary },
    summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    summaryCard: {
      flex: 1,
      minWidth: '47%',
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.xs,
    },
    summaryValue: { ...typography.title, color: colors.text },
    summaryLabel: { ...typography.caption, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
    summaryCopy: { ...typography.body, color: colors.textMuted },
    compactOverviewCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    compactOverviewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
    compactOverviewTitle: { ...typography.bodyStrong, flex: 1 },
    compactOverviewMeta: { ...typography.caption, color: colors.textMuted },
    responseSummaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    responseSummaryCard: {
      flex: 1,
      minWidth: '47%',
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.xs,
    },
    responseSummaryValue: { ...typography.title, color: colors.text },
    responseSummaryLabel: { ...typography.caption, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
    responseSummaryCopy: { ...typography.body, color: colors.textMuted },
    responseEventCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.md,
    },
    responseEventTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
    responseEventTitle: { ...typography.bodyStrong, flex: 1 },
    responseEventDate: { ...typography.caption, color: colors.textMuted },
    responseEventMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    responsePill: {
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      backgroundColor: colors.surfaceMuted,
    },
    responsePillText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    departmentLegendItem: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      gap: spacing.sm,
    },
    departmentTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    departmentLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
    legendDot: { width: 12, height: 12, borderRadius: radius.pill },
    departmentTitle: { ...typography.bodyStrong, flex: 1 },
    departmentMeta: { ...typography.caption, color: colors.textMuted },
    departmentSummary: { ...typography.body, color: colors.textMuted },
    revealCard: {
      backgroundColor: colors.background,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    revealHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    revealTitleWrap: { flex: 1, gap: spacing.xs },
    revealTitle: { ...typography.bodyStrong },
    revealCopy: { ...typography.caption, color: colors.textMuted },
    alertCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.xl,
      gap: spacing.sm,
    },
    alertTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
    alertTitle: { ...typography.bodyStrong, flex: 1 },
    alertMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
    issueChip: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    issueChipText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    alertEventText: { ...typography.caption, color: colors.textMuted },
    severityChip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
    highChip: { backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.18)' : '#FEE2E2' },
    mediumChip: { backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.18)' : '#FEF3C7' },
    lowChip: { backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7' },
    severityText: { ...typography.caption, color: colors.text, fontWeight: '700' },
    alertDescription: { ...typography.body },
    reviewRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
    reviewButton: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    reviewButtonActive: { backgroundColor: colors.primary },
    reviewButtonText: { ...typography.label, color: colors.primary },
    reviewButtonTextActive: { color: '#fff' },
    emptyCopy: { ...typography.body },
    centeredState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    errorTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    errorCopy: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
    anomalySummaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    anomalySummaryCard: {
      flex: 1,
      minWidth: '47%',
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.xs,
    },
    anomalySummaryValue: { ...typography.title, color: colors.text },
    anomalySummaryLabel: { ...typography.caption, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
    anomalySummaryCopy: { ...typography.body, color: colors.textMuted },
  });

  const loadAnalytics = React.useCallback(async ({ showLoader = false, force = false } = {}) => {
    if (!hasAccess || !userProfile?.uid) {
      if (isMountedRef.current) {
        setEvents([]);
        setAttendance([]);
        setEventResponses([]);
        setAttendeeProfiles({});
        setAllRegisteredUsers([]);
        setErrorMessage(null);
        setLoading(false);
      }
      return false;
    }

    if (isLoadingRef.current) {
      return false;
    }

    const cacheKey = `${userProfile.uid}:${userProfile.role ?? 'attendee'}`;
    const cached = analyticsCache.get(cacheKey);
    if (!force && cached) {
      if (isMountedRef.current) {
        setEvents(cached.events);
        setAttendance(cached.attendance);
        setEventResponses(cached.eventResponses);
        setAttendeeProfiles(cached.attendeeProfiles);
        setAllRegisteredUsers(cached.allRegisteredUsers);
        setErrorMessage(null);
        setLoading(false);
      }
      return true;
    }

    try {
      isLoadingRef.current = true;
      if (showLoader && isMountedRef.current) {
        setLoading(true);
      }
      if (isMountedRef.current) {
        setErrorMessage(null);
      }

      const visibleEvents = isAdminRole(userProfile.role)
        ? await getAllEvents()
        : (await getAllEvents()).filter((event) => canOrganizerAccessEvent(event, userProfile));

      if (!isMountedRef.current) {
        return false;
      }

      setEvents(visibleEvents);

      const attendanceGroups = await Promise.all(visibleEvents.map((event) => getEventAttendance(event.id)));
      const responseGroups = await Promise.all(visibleEvents.map((event) => getEventResponses(event.id)));
      if (!isMountedRef.current) {
        return false;
      }

      const allAttendance = attendanceGroups.flat();
      const allEventResponses = responseGroups.flat();
      const nextProfiles = await getUsersData([
        ...allAttendance.map((item) => item.userId),
        ...allEventResponses.map((item) => item.userId),
      ]);
      if (!isMountedRef.current) {
        return false;
      }

      setAttendance(allAttendance);
      setEventResponses(allEventResponses);
      setAttendeeProfiles(nextProfiles);

      let registeredUsers: VeriTrackUser[] = [];
      if (isAdminRole(userProfile.role)) {
        registeredUsers = await getAllUsers();
        if (!isMountedRef.current) {
          return false;
        }
      }

      analyticsCache.set(cacheKey, {
        events: visibleEvents,
        attendance: allAttendance,
        eventResponses: allEventResponses,
        attendeeProfiles: nextProfiles,
        allRegisteredUsers: registeredUsers,
        loadedAt: Date.now(),
      });
      setAllRegisteredUsers(registeredUsers);
      return true;
    } catch (error) {
      console.error('Failed to load analytics data:', error);
      if (isMountedRef.current) {
        setEvents([]);
        setAttendance([]);
        setEventResponses([]);
        setAttendeeProfiles({});
        setAllRegisteredUsers([]);
        setErrorMessage(
          isQuotaExceededError(error)
            ? 'Firebase usage is temporarily unavailable. Please try again after the Firebase daily quota resets.'
            : (error instanceof Error ? error.message : 'Analytics data could not be loaded.')
        );
      }
      return false;
    } finally {
      isLoadingRef.current = false;
      if (showLoader && isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [hasAccess, userProfile?.role, userProfile?.uid]);

  useFocusEffect(
    React.useCallback(() => {
      isMountedRef.current = true;

      if (hasAccess) {
        const cacheKey = `${userProfile?.uid}:${userProfile?.role ?? 'attendee'}`;
        // A previously loaded snapshot is intentionally reused on every
        // subsequent visit. Analytics is expensive and refreshes only when
        // the user explicitly pulls the page down.
        if (initialAnalyticsKeyRef.current !== cacheKey) {
          initialAnalyticsKeyRef.current = cacheKey;
          void loadAnalytics({ showLoader: !analyticsCache.has(cacheKey) });
        }
      }

      return () => {
        isMountedRef.current = false;
      };
  }, [hasAccess, loadAnalytics, userProfile?.role, userProfile?.uid])
  );

  React.useEffect(() => () => {
    if (manualRefreshTimeoutRef.current) clearTimeout(manualRefreshTimeoutRef.current);
  }, []);

  const handleManualRefresh = React.useCallback(() => {
    if (manualRefreshLocked || isLoadingRef.current || refreshRequestPendingRef.current || !userProfile?.uid) return;

    refreshRequestPendingRef.current = true;
    void (async () => {
      try {
        const quota = await checkDailyLimit('analytics_refresh', ANALYTICS_DAILY_REFRESH_LIMIT);
        if (!quota.allowed) {
          Alert.alert(
            'Analytics refresh unavailable',
            'Daily analytics limit reached. Please try again after the Firebase daily quota resets.'
          );
          return;
        }

        setManualRefreshLocked(true);
        setRefreshing(true);
        manualRefreshTimeoutRef.current = setTimeout(() => {
          manualRefreshTimeoutRef.current = null;
          setManualRefreshLocked(false);
        }, ANALYTICS_MANUAL_REFRESH_COOLDOWN_MS);

        await loadAnalytics({ force: true });
      } catch (error) {
        Alert.alert(
          'Analytics refresh unavailable',
          isQuotaExceededError(error)
            ? 'Firebase usage is temporarily unavailable. Please try again after the Firebase daily quota resets.'
            : (error instanceof Error ? error.message : 'Analytics could not be refreshed right now.')
        );
      } finally {
        refreshRequestPendingRef.current = false;
        if (isMountedRef.current) setRefreshing(false);
      }
    })();
  }, [manualRefreshLocked, loadAnalytics, userProfile?.uid]);

  const chartData = useMemo(() => {
    const attendanceCountByEvent = attendance.reduce<Map<string, number>>((acc, item) => {
      acc.set(item.eventId, (acc.get(item.eventId) ?? 0) + 1);
      return acc;
    }, new Map());

    const liveEventData = events
      .filter((event) => event.status === 'live')
      .map((event, index) => ({
        label: event.title,
        count: attendanceCountByEvent.get(event.id) ?? 0,
        color: PIE_COLORS[index % PIE_COLORS.length],
      }));

    if (!isAdmin || liveEventData.length <= ADMIN_EVENT_CHART_LIMIT) {
      return liveEventData;
    }

    const sortedLiveEventData = [...liveEventData].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    const visibleItems = sortedLiveEventData.slice(0, ADMIN_EVENT_CHART_LIMIT);
    const overflowItems = sortedLiveEventData.slice(ADMIN_EVENT_CHART_LIMIT);
    const overflowCount = overflowItems.reduce((sum, item) => sum + item.count, 0);

    return [
      ...visibleItems,
      {
        label: `Other live events (${overflowItems.length})`,
        count: overflowCount,
        color: PIE_COLORS[ADMIN_EVENT_CHART_LIMIT % PIE_COLORS.length],
      },
    ];
  }, [attendance, events, isAdmin]);

  const scopeSummary = useMemo(
    () => ({
      totalEvents: events.length,
      liveEvents: events.filter((event) => event.status === 'live').length,
      completedEvents: events.filter((event) => event.status === 'completed').length,
      totalAttendance: attendance.length,
    }),
    [attendance.length, events]
  );

  const upcomingResponseSummary = useMemo(() => {
    const upcomingEvents = events.filter((event) => event.status === 'upcoming');
    const upcomingEventIds = new Set(upcomingEvents.map((event) => event.id));
    const upcomingResponses = eventResponses.filter((response) => upcomingEventIds.has(response.eventId));
    const goingCount = upcomingResponses.filter((response) => response.status === 'going').length;
    const declinedCount = upcomingResponses.filter((response) => response.status === 'declined').length;
    const excuseSubmittedCount = upcomingResponses.filter(
      (response) => response.status === 'declined' && Boolean(response.excuseNote?.trim())
    ).length;

    const perEvent = upcomingEvents
      .map((event) => {
        const responses = upcomingResponses.filter((response) => response.eventId === event.id);
        const going = responses.filter((response) => response.status === 'going').length;
        const declined = responses.filter((response) => response.status === 'declined').length;
        const excuses = responses.filter(
          (response) => response.status === 'declined' && Boolean(response.excuseNote?.trim())
        ).length;

        return {
          event,
          total: responses.length,
          going,
          declined,
          excuses,
        };
      })
      .sort(
        (a, b) =>
          a.event.startDate.getTime() - b.event.startDate.getTime()
          || a.event.title.localeCompare(b.event.title)
      );

    return {
      upcomingEvents: upcomingEvents.length,
      totalResponses: upcomingResponses.length,
      goingCount,
      declinedCount,
      excuseSubmittedCount,
      chartData: [
        { label: 'Going', count: goingCount, color: PIE_COLORS[0] },
        { label: "Can't attend", count: declinedCount, color: PIE_COLORS[3] },
      ].filter((item) => item.count > 0),
      perEvent,
    };
  }, [eventResponses, events]);

  const suspiciousItems = useMemo(() => {
    const eventMap = new Map(events.map((event) => [event.id, event]));
    const results: SuspiciousItem[] = [];

    attendance.forEach((item) => {
      if (item.isAnomaly) {
        results.push({
          id: `flag-${item.id}`,
          title: item.userName,
          description: item.anomalyReason ?? `Flagged attendance in ${eventMap.get(item.eventId)?.title ?? 'an event'}.`,
          category: 'flagged',
          severity: 'high',
          state: reviewMap[`flag-${item.id}`] ?? 'pending',
          eventTitle: eventMap.get(item.eventId)?.title,
        });
      }
    });

    const locationGroups = new Map<string, Attendance[]>();
    attendance.filter((item) => item.userLocation).forEach((item) => {
      const key = `${item.eventId}:${item.userLocation?.latitude.toFixed(3)}:${item.userLocation?.longitude.toFixed(3)}`;
      const existing = locationGroups.get(key) ?? [];
      existing.push(item);
      locationGroups.set(key, existing);
    });

    locationGroups.forEach((group, key) => {
      if (group.length >= 3) {
        const id = `cluster-${key}`;
        results.push({
          id,
          title: `${group.length} attendees share a clustered location`,
          description: `${eventMap.get(group[0].eventId)?.title ?? 'An event'} has multiple check-ins from nearly the same coordinates.`,
          category: 'cluster',
          severity: 'medium',
          state: reviewMap[id] ?? 'pending',
          eventTitle: eventMap.get(group[0].eventId)?.title,
        });
      }
    });

    const userEvents = new Map<string, { event: Event; attendance: Attendance }[]>();
    attendance.forEach((item) => {
      const event = eventMap.get(item.eventId);
      if (!event) return;
      const existing = userEvents.get(item.userId) ?? [];
      existing.push({ event, attendance: item });
      userEvents.set(item.userId, existing);
    });

    userEvents.forEach((entries, userId) => {
      const sorted = entries.sort((a, b) => a.event.startDate.getTime() - b.event.startDate.getTime());
      for (let index = 1; index < sorted.length; index += 1) {
        const previous = sorted[index - 1].event;
        const current = sorted[index].event;
        if (previous.endDate > current.startDate) {
          const id = `overlap-${userId}-${previous.id}-${current.id}`;
          results.push({
            id,
            title: sorted[index].attendance.userName,
            description: `Attended overlapping events: ${previous.title} and ${current.title}.`,
            category: 'overlap',
            severity: 'high',
            state: reviewMap[id] ?? 'pending',
            eventTitle: current.title,
          });
        }
      }
    });

    const severityRank = { high: 0, medium: 1, low: 2 };

    return results.sort(
      (a, b) =>
        severityRank[a.severity] - severityRank[b.severity]
        || a.title.localeCompare(b.title)
    );
  }, [attendance, events, reviewMap]);

  const setReviewState = (id: string, state: ReviewState) => setReviewMap((prev) => ({ ...prev, [id]: state }));

  const breakdowns = useMemo(() => {
    const departmentCounts = new Map<string, number>();
    const yearCountsByDepartment = new Map<string, Map<string, number>>();
    const sectionCountsByDepartment = new Map<string, Map<string, number>>();
    const courseCountsByDepartment = new Map<string, Map<string, number>>();

    const incrementNestedCount = (
      target: Map<string, Map<string, number>>,
      department: string,
      value: string
    ) => {
      const counts = target.get(department) ?? new Map<string, number>();
      counts.set(value, (counts.get(value) ?? 0) + 1);
      target.set(department, counts);
    };

    const sourceProfiles = (isAdminRole(userProfile?.role)
      ? allRegisteredUsers
      : Object.values(attendeeProfiles)
    ).filter((profile) =>
      isAdminRole(userProfile?.role)
        ? true
        : (profile?.department?.trim() || 'Not provided') === (userProfile?.department?.trim() || 'Not provided')
    );

    sourceProfiles.forEach((profile) => {
      const department = profile?.department?.trim() || 'Not provided';
      const year = profile?.year?.trim() || 'Not provided';
      const section = profile?.section?.trim() || 'Not provided';
      const course = profile?.course?.trim() || 'Not provided';

      departmentCounts.set(department, (departmentCounts.get(department) ?? 0) + 1);
      incrementNestedCount(yearCountsByDepartment, department, year);
      incrementNestedCount(sectionCountsByDepartment, department, section);
      incrementNestedCount(courseCountsByDepartment, department, course);
    });

    return {
      departments: toPieData(departmentCounts),
      yearsByDepartment: Object.fromEntries(
        Array.from(yearCountsByDepartment.entries()).map(([department, counts]) => [department, toPieData(counts)])
      ) as Record<string, PieDatum[]>,
      sectionsByDepartment: Object.fromEntries(
        Array.from(sectionCountsByDepartment.entries()).map(([department, counts]) => [department, toPieData(counts)])
      ) as Record<string, PieDatum[]>,
      coursesByDepartment: Object.fromEntries(
        Array.from(courseCountsByDepartment.entries()).map(([department, counts]) => [department, toPieData(counts)])
      ) as Record<string, PieDatum[]>,
    };
  }, [allRegisteredUsers, attendeeProfiles, userProfile?.department, userProfile?.role]);

  const departmentBreakdown = breakdowns.departments;
  const remoteAttendanceCount = useMemo(() => attendance.filter((item) => item.type === 'remote').length, [attendance]);
  const remoteAttendeeCount = useMemo(
    () => new Set(attendance.filter((item) => item.type === 'remote').map((item) => item.userId)).size,
    [attendance]
  );
  const flaggedAnomalyCount = useMemo(
    () => suspiciousItems.filter((item) => item.category === 'flagged').length,
    [suspiciousItems]
  );
  const locationClusterCount = useMemo(
    () => suspiciousItems.filter((item) => item.category === 'cluster').length,
    [suspiciousItems]
  );
  const overlapCount = useMemo(
    () => suspiciousItems.filter((item) => item.category === 'overlap').length,
    [suspiciousItems]
  );
  const visibleSuspiciousItems = useMemo(
    () => (isAdmin ? suspiciousItems.slice(0, ADMIN_ANOMALY_CARD_LIMIT) : suspiciousItems),
    [isAdmin, suspiciousItems]
  );
  const hiddenSuspiciousItemCount = suspiciousItems.length - visibleSuspiciousItems.length;

  const sectionOptions: Array<{ key: AnalyticsSectionKey; label: string; icon: keyof typeof MaterialCommunityIcons.glyphMap }> = [
    { key: 'overview', label: 'Overview', icon: 'view-dashboard-outline' },
    { key: 'responses', label: 'Responses', icon: 'account-check-outline' },
    { key: 'profiles', label: 'Profiles', icon: 'account-multiple-outline' },
    { key: 'anomalies', label: 'Anomalies', icon: 'alert-decagram-outline' },
  ];

  const toggleDepartment = (department: string) => {
    setDepartmentExpandedMap((current) => ({ ...current, [department]: !current[department] }));
  };

  const toggleDepartmentBreakdown = (department: string, breakdown: 'year' | 'section' | 'course') => {
    const key = `${department}:${breakdown}`;
    setDepartmentBreakdownExpandedMap((current) => ({ ...current, [key]: !current[key] }));
  };

  const renderRevealBreakdown = (
    title: string,
    copy: string,
    data: PieDatum[],
    expanded: boolean,
    onPress: () => void
  ) => (
    <View style={styles.revealCard}>
      <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={styles.revealHeader}>
        <View style={styles.revealTitleWrap}>
          <Text style={styles.revealTitle}>{title}</Text>
          <Text style={styles.revealCopy}>{copy}</Text>
        </View>
        <Text style={styles.reviewButtonText}>{expanded ? 'Hide' : 'Reveal'}</Text>
      </TouchableOpacity>
      {expanded ? (
        <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
          <PieChartCard title={title} data={data} emptyCopy={`No ${title.toLowerCase()} data yet.`} />
        </View>
      ) : null}
    </View>
  );

  const renderDepartmentLegendItem = (department: PieDatum, total: number) => {
    const isExpanded = departmentExpandedMap[department.label] ?? false;
    const yearBreakdown = breakdowns.yearsByDepartment[department.label] ?? [];
    const sectionBreakdown = breakdowns.sectionsByDepartment[department.label] ?? [];
    const courseBreakdown = breakdowns.coursesByDepartment[department.label] ?? [];

    return (
      <View key={`department-${department.label}`} style={styles.departmentLegendItem}>
        <TouchableOpacity activeOpacity={0.85} onPress={() => toggleDepartment(department.label)} style={styles.departmentTopRow}>
          <View style={styles.departmentLabelRow}>
            <View style={[styles.legendDot, { backgroundColor: department.color }]} />
            <Text style={styles.departmentTitle}>{department.label}</Text>
          </View>
          <Text style={styles.reviewButtonText}>{isExpanded ? 'Hide' : 'Reveal'}</Text>
        </TouchableOpacity>
        <Text style={styles.departmentMeta}>
          {department.count} ({Math.round((department.count / total) * 100)}%)
        </Text>
        {isExpanded ? (
          <>
            <Text style={styles.departmentSummary}>
              Tap to reveal the year, section, and course breakdown for this department.
            </Text>
            <View style={styles.chartStack}>
              {renderRevealBreakdown(
                'By year',
                `Tap to reveal the year levels in ${department.label}.`,
                yearBreakdown,
                departmentBreakdownExpandedMap[`${department.label}:year`] ?? false,
                () => toggleDepartmentBreakdown(department.label, 'year')
              )}
              {renderRevealBreakdown(
                'By section',
                `Tap to reveal the sections in ${department.label}.`,
                sectionBreakdown,
                departmentBreakdownExpandedMap[`${department.label}:section`] ?? false,
                () => toggleDepartmentBreakdown(department.label, 'section')
              )}
              {renderRevealBreakdown(
                'By course',
                `Tap to reveal the courses in ${department.label}.`,
                courseBreakdown,
                departmentBreakdownExpandedMap[`${department.label}:course`] ?? false,
                () => toggleDepartmentBreakdown(department.label, 'course')
              )}
            </View>
          </>
        ) : null}
      </View>
    );
  };

  if (!hasAccess) {
    return null;
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.centeredState}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (errorMessage) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.centeredState}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleManualRefresh}
            enabled={canManuallyRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.centeredState}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <MaterialCommunityIcons name="arrow-left" size={18} color={colors.primary} />
            <Text style={[styles.backButtonText, { color: colors.primary }]}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.errorTitle}>Analytics unavailable</Text>
          <Text style={styles.errorCopy}>{errorMessage}</Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleManualRefresh}
          enabled={canManuallyRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Attendance Analytics</Text>
        <Text style={styles.heading}>Attendance insights</Text>
        <Text style={styles.subheading}>
          Review event activity, attendee distribution, and suspicious attendance patterns across your visible data.
        </Text>
        <Text style={styles.refreshHint}>
          {canManuallyRefresh
            ? 'Pull down to refresh analytics.'
            : 'Analytics can be refreshed again in 45 minutes.'}
        </Text>
      </View>

      <View style={styles.body}>
        <View style={styles.sectionSwitcherCard}>
          <Text style={styles.sectionSwitcherTitle}>Analytics sections</Text>
          <View style={styles.sectionSwitcherRow}>
            {sectionOptions.map((option) => {
              const isActive = activeSection === option.key;
              return (
                <TouchableOpacity
                  key={option.key}
                  style={[styles.sectionChip, isActive && styles.sectionChipActive]}
                  onPress={() => setActiveSection(option.key)}
                >
                  <MaterialCommunityIcons
                    name={option.icon}
                    size={18}
                    color={isActive ? colors.primary : colors.textMuted}
                  />
                  <Text style={[styles.sectionChipText, isActive && styles.sectionChipTextActive]}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {activeSection === 'overview' ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Overview</Text>
            <Text style={styles.sectionCaption}>High-level numbers first, followed by the most useful charts for quick review.</Text>

            <View style={styles.summaryGrid}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryValue}>{scopeSummary.totalEvents}</Text>
                <Text style={styles.summaryLabel}>Total events</Text>
                <Text style={styles.summaryCopy}>All events visible in this analytics scope.</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryValue}>{scopeSummary.liveEvents}</Text>
                <Text style={styles.summaryLabel}>Live now</Text>
                <Text style={styles.summaryCopy}>Events that are actively collecting attendance.</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryValue}>{scopeSummary.completedEvents}</Text>
                <Text style={styles.summaryLabel}>Completed</Text>
                <Text style={styles.summaryCopy}>Finished events ready for review or reports.</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryValue}>{scopeSummary.totalAttendance}</Text>
                <Text style={styles.summaryLabel}>Attendance records</Text>
                <Text style={styles.summaryCopy}>All loaded attendance entries across the current scope.</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryValue}>{upcomingResponseSummary.upcomingEvents}</Text>
                <Text style={styles.summaryLabel}>Upcoming events</Text>
                <Text style={styles.summaryCopy}>Upcoming schedules that already have response tracking.</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryValue}>{remoteAttendanceCount}</Text>
                <Text style={styles.summaryLabel}>Remote check-ins</Text>
                <Text style={styles.summaryCopy}>Records marked as remote across the visible {scopeLabel} data.</Text>
              </View>
            </View>

            <PieChartCard
              title="Attendance share by live event"
              data={chartData}
              emptyCopy="Live events with no check-ins yet still appear below."
              showLegendWhenZero
            />

            <PieChartCard
              title="Response share for upcoming events"
              data={upcomingResponseSummary.chartData}
              emptyCopy="No attendee responses have been submitted for upcoming events yet."
            />

            <View style={styles.compactOverviewCard}>
              <View style={styles.compactOverviewRow}>
                <Text style={styles.compactOverviewTitle}>Profile breakdown</Text>
                <Text style={styles.compactOverviewMeta}>{departmentBreakdown.length} department groups</Text>
              </View>
              <Text style={styles.summaryCopy}>
                Open the Profiles section to inspect department, year, section, and course distribution in more detail.
              </Text>
            </View>

            <View style={styles.compactOverviewCard}>
              <View style={styles.compactOverviewRow}>
                <Text style={styles.compactOverviewTitle}>Anomaly monitoring</Text>
                <Text style={styles.compactOverviewMeta}>{suspiciousItems.length} flagged items</Text>
              </View>
              <Text style={styles.summaryCopy}>
                Open the Anomalies section to review flagged records, clustered locations, and overlapping attendance.
              </Text>
            </View>
          </View>
        ) : null}

        {activeSection === 'responses' ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Upcoming event responses</Text>
            <Text style={styles.sectionCaption}>This section focuses only on RSVP behavior for upcoming events.</Text>

            <View style={styles.responseSummaryRow}>
              <View style={styles.responseSummaryCard}>
                <Text style={styles.responseSummaryValue}>{upcomingResponseSummary.upcomingEvents}</Text>
                <Text style={styles.responseSummaryLabel}>Upcoming events</Text>
                <Text style={styles.responseSummaryCopy}>Upcoming events in your current analytics scope.</Text>
              </View>
              <View style={styles.responseSummaryCard}>
                <Text style={styles.responseSummaryValue}>{upcomingResponseSummary.totalResponses}</Text>
                <Text style={styles.responseSummaryLabel}>Total replies</Text>
                <Text style={styles.responseSummaryCopy}>All RSVP submissions received for upcoming events.</Text>
              </View>
              <View style={styles.responseSummaryCard}>
                <Text style={styles.responseSummaryValue}>{upcomingResponseSummary.goingCount}</Text>
                <Text style={styles.responseSummaryLabel}>Going</Text>
                <Text style={styles.responseSummaryCopy}>Attendees who confirmed they plan to join.</Text>
              </View>
              <View style={styles.responseSummaryCard}>
                <Text style={styles.responseSummaryValue}>{upcomingResponseSummary.declinedCount}</Text>
                <Text style={styles.responseSummaryLabel}>Can't attend</Text>
                <Text style={styles.responseSummaryCopy}>Responses marked as unavailable for the event.</Text>
              </View>
              <View style={styles.responseSummaryCard}>
                <Text style={styles.responseSummaryValue}>{upcomingResponseSummary.excuseSubmittedCount}</Text>
                <Text style={styles.responseSummaryLabel}>Excuse forms</Text>
                <Text style={styles.responseSummaryCopy}>Declined replies that include an excuse note.</Text>
              </View>
            </View>

            <PieChartCard
              title="Response share for upcoming events"
              data={upcomingResponseSummary.chartData}
              emptyCopy="No attendee responses have been submitted for upcoming events yet."
            />

            {upcomingResponseSummary.perEvent.length === 0 ? (
              <View style={styles.chartCard}>
                <Text style={styles.emptyCopy}>No upcoming events are available in this analytics view yet.</Text>
              </View>
            ) : (
              upcomingResponseSummary.perEvent.map(({ event, total, going, declined, excuses }) => (
                <View key={`response-${event.id}`} style={styles.responseEventCard}>
                  <View style={styles.responseEventTopRow}>
                    <Text style={styles.responseEventTitle}>{event.title}</Text>
                    <Text style={styles.responseEventDate}>{event.startDate.toLocaleDateString()}</Text>
                  </View>
                  <View style={styles.responseEventMetaRow}>
                    <View style={styles.responsePill}>
                      <Text style={styles.responsePillText}>{total} total replies</Text>
                    </View>
                    <View style={styles.responsePill}>
                      <Text style={styles.responsePillText}>{going} going</Text>
                    </View>
                    <View style={styles.responsePill}>
                      <Text style={styles.responsePillText}>{declined} can't attend</Text>
                    </View>
                    <View style={styles.responsePill}>
                      <Text style={styles.responsePillText}>{excuses} excuse forms</Text>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeSection === 'profiles' ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Attendee profile breakdown</Text>
            <Text style={styles.sectionCaption}>Department groups are shown first. Expand each one to reveal year, section, and course details.</Text>

            {(isAdmin ? allRegisteredUsers.length === 0 : Object.keys(attendeeProfiles).length === 0) ? (
              <View style={styles.chartCard}>
                <Text style={styles.emptyCopy}>No attendee profile data yet.</Text>
              </View>
            ) : (
              <View style={styles.chartStack}>
                <PieChartCard
                  title="Registered departments"
                  data={departmentBreakdown}
                  emptyCopy="No department data yet."
                  renderLegendItem={renderDepartmentLegendItem}
                />
              </View>
            )}
          </View>
        ) : null}

        {activeSection === 'anomalies' ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Anomaly detection</Text>
            <Text style={styles.sectionCaption}>Use this section to review records that need manual checking or can be ignored.</Text>

            <View style={styles.anomalySummaryRow}>
              <View style={styles.anomalySummaryCard}>
                <Text style={styles.anomalySummaryValue}>{flaggedAnomalyCount}</Text>
                <Text style={styles.anomalySummaryLabel}>Flagged records</Text>
                <Text style={styles.anomalySummaryCopy}>
                  Attendance entries already marked as anomalous by the system.
                </Text>
              </View>
              <View style={styles.anomalySummaryCard}>
                <Text style={styles.anomalySummaryValue}>{locationClusterCount}</Text>
                <Text style={styles.anomalySummaryLabel}>Location clusters</Text>
                <Text style={styles.anomalySummaryCopy}>
                  Events where several attendees checked in from nearly the same coordinates.
                </Text>
              </View>
              <View style={styles.anomalySummaryCard}>
                <Text style={styles.anomalySummaryValue}>{overlapCount}</Text>
                <Text style={styles.anomalySummaryLabel}>Overlapping events</Text>
                <Text style={styles.anomalySummaryCopy}>
                  Users whose attendance overlaps across multiple events.
                </Text>
              </View>
              <View style={styles.anomalySummaryCard}>
                <Text style={styles.anomalySummaryValue}>{remoteAttendeeCount}</Text>
                <Text style={styles.anomalySummaryLabel}>Remote attendees</Text>
                <Text style={styles.anomalySummaryCopy}>
                  Unique attendees outside the event radius and processed as remote.
                </Text>
              </View>
              <View style={styles.anomalySummaryCard}>
                <Text style={styles.anomalySummaryValue}>{remoteAttendanceCount}</Text>
                <Text style={styles.anomalySummaryLabel}>Remote check-ins</Text>
                <Text style={styles.anomalySummaryCopy}>
                  Total attendance records marked as remote across the {scopeLabel} events visible in this analytics view.
                </Text>
              </View>
            </View>

            {suspiciousItems.length === 0 ? (
              <View style={styles.chartCard}>
                <Text style={styles.emptyCopy}>No suspicious attendance patterns detected yet.</Text>
              </View>
            ) : (
              <>
                {isAdmin && hiddenSuspiciousItemCount > 0 ? (
                  <Text style={styles.sectionCaption}>
                    Showing the first {visibleSuspiciousItems.length} anomaly cards out of {suspiciousItems.length} total records.
                  </Text>
                ) : null}
                {visibleSuspiciousItems.map((item) => (
                  <View key={item.id} style={styles.alertCard}>
                    <View style={styles.alertTop}>
                      <Text style={styles.alertTitle}>{item.title}</Text>
                      <View
                        style={[
                          styles.severityChip,
                          item.severity === 'high'
                            ? styles.highChip
                            : item.severity === 'medium'
                              ? styles.mediumChip
                              : styles.lowChip,
                        ]}
                      >
                        <Text style={styles.severityText}>{item.severity.toUpperCase()}</Text>
                      </View>
                    </View>
                    <View style={styles.alertMetaRow}>
                      <View style={styles.issueChip}>
                        <Text style={styles.issueChipText}>
                          {item.category === 'flagged'
                            ? 'Flagged record'
                            : item.category === 'cluster'
                              ? 'Location cluster'
                              : 'Overlap'}
                        </Text>
                      </View>
                      {item.eventTitle ? <Text style={styles.alertEventText}>{item.eventTitle}</Text> : null}
                    </View>
                    <Text style={styles.alertDescription}>{item.description}</Text>
                    <View style={styles.reviewRow}>
                      <TouchableOpacity
                        style={[styles.reviewButton, item.state === 'reviewed' && styles.reviewButtonActive]}
                        onPress={() => setReviewState(item.id, 'reviewed')}
                      >
                        <Text style={[styles.reviewButtonText, item.state === 'reviewed' && styles.reviewButtonTextActive]}>
                          Reviewed
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.reviewButton, item.state === 'ignored' && styles.reviewButtonActive]}
                        onPress={() => setReviewState(item.id, 'ignored')}
                      >
                        <Text style={[styles.reviewButtonText, item.state === 'ignored' && styles.reviewButtonTextActive]}>
                          Ignore
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </>
            )}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
};

export default AnalyticsScreen;

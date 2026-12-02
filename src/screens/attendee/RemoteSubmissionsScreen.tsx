import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Attendance, AttendanceReviewStatus, Event } from '../../models/types';
import { getUserAttendance, subscribeToUserAttendance } from '../../services/attendanceService';
import { getAllEvents, subscribeToEvents } from '../../services/eventService';

const getStatusMeta = (
  status: AttendanceReviewStatus | undefined,
  colors: ReturnType<typeof useAppTheme>['colors'],
  mode: ReturnType<typeof useAppTheme>['mode']
) => {
  switch (status ?? 'pending') {
    case 'approved':
      return {
        label: 'Approved',
        icon: 'check-circle-outline' as const,
        tint: colors.success,
        background: mode === 'dark' ? 'rgba(52, 211, 153, 0.16)' : 'rgba(16, 185, 129, 0.12)',
      };
    case 'rejected':
      return {
        label: 'Rejected',
        icon: 'close-circle-outline' as const,
        tint: colors.error,
        background: mode === 'dark' ? 'rgba(248, 113, 113, 0.16)' : 'rgba(239, 68, 68, 0.12)',
      };
    default:
      return {
        label: 'Pending Review',
        icon: 'clock-outline' as const,
        tint: colors.warning,
        background: mode === 'dark' ? 'rgba(251, 191, 36, 0.16)' : 'rgba(245, 158, 11, 0.12)',
      };
  }
};

const RemoteSubmissionsScreen: React.FC = () => {
  const theme = useAppTheme();
  const { colors, radius, spacing, typography, mode } = theme;
  const { userProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [attendanceRecords, setAttendanceRecords] = useState<Attendance[]>([]);
  const [events, setEvents] = useState<Record<string, Event>>({});

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      backgroundColor: colors.primary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
      gap: spacing.sm,
    },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    title: { ...typography.title, color: '#fff' },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    content: {
      padding: spacing.lg,
      paddingBottom: spacing['3xl'],
      gap: spacing.md,
    },
    noticeCard: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.border,
      gap: spacing.sm,
    },
    noticeTitle: { ...typography.bodyStrong },
    noticeCopy: { ...typography.body, color: colors.textMuted },
    card: { gap: spacing.md },
    eventRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    eventTitle: { ...typography.bodyStrong, flex: 1 },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.sm,
      paddingVertical: 6,
    },
    statusText: { ...typography.caption, fontWeight: '700' },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    metaText: { ...typography.caption, color: colors.textMuted, flexShrink: 1 },
    questionTitle: { ...typography.label, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
    answerList: { gap: spacing.sm },
    answerRow: { gap: spacing.xs },
    answerQuestion: { ...typography.label, color: colors.text },
    answerValue: { ...typography.body, color: colors.textMuted },
    emptyState: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing['3xl'],
      gap: spacing.sm,
    },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    flatListContent: { paddingBottom: spacing['3xl'] },
    divider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: spacing.xs,
    },
    subtlePanel: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.sm,
      ...(mode === 'dark' ? {} : { shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 1 }),
    },
  });

  useEffect(() => {
    if (!userProfile?.uid) {
      setAttendanceRecords([]);
      setLoading(false);
      return undefined;
    }

    void getUserAttendance(userProfile.uid)
      .then((records) => {
        setAttendanceRecords(records);
      })
      .finally(() => {
        setLoading(false);
      });

    return subscribeToUserAttendance(userProfile.uid, setAttendanceRecords);
  }, [userProfile?.uid]);

  useEffect(() => {
    void getAllEvents()
      .then((allEvents) => {
        setEvents(
          allEvents.reduce<Record<string, Event>>((acc, event) => {
            acc[event.id] = event;
            return acc;
          }, {})
        );
      })
      .catch(console.error);

    return subscribeToEvents((allEvents) => {
      setEvents(
        allEvents.reduce<Record<string, Event>>((acc, event) => {
          acc[event.id] = event;
          return acc;
        }, {})
      );
    });
  }, []);

  const remoteRecords = useMemo(
    () => attendanceRecords.filter((record) => record.type === 'remote'),
    [attendanceRecords]
  );

  const onRefresh = async () => {
    if (!userProfile?.uid) {
      return;
    }

    setRefreshing(true);
    try {
      const [records, allEvents] = await Promise.all([
        getUserAttendance(userProfile.uid),
        getAllEvents(),
      ]);
      setAttendanceRecords(records);
      setEvents(
        allEvents.reduce<Record<string, Event>>((acc, event) => {
          acc[event.id] = event;
          return acc;
        }, {})
      );
    } finally {
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>Attendee Remote Attendance</Text>
        <Text style={styles.title}>Your remote submissions</Text>
        <Text style={styles.subtitle}>
          Check whether your remote attendance has been approved, is still pending review, or was rejected.
        </Text>
      </View>

      <FlatList
        data={remoteRecords}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, remoteRecords.length === 0 ? { flexGrow: 1 } : styles.flatListContent]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} />}
        ListHeaderComponent={(
          <Card style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>Need help with your submission?</Text>
            <Text style={styles.noticeCopy}>
              Please contact any organizer from the event if you have concerns about your remote attendance review.
            </Text>
          </Card>
        )}
        ListEmptyComponent={(
          <View style={styles.emptyState}>
            <MaterialCommunityIcons name="clipboard-text-outline" size={34} color={colors.primary} />
            <Text style={styles.emptyTitle}>No remote attendance submissions yet</Text>
            <Text style={styles.emptyCopy}>
              Once you submit remote attendance for an event, it will appear here together with the organizer review status.
            </Text>
          </View>
        )}
        renderItem={({ item }) => {
          const event = events[item.eventId];
          const statusMeta = getStatusMeta(item.reviewStatus, colors, mode);
          const hasResponses = (item.evaluationResponses?.length ?? 0) > 0;

          return (
            <Card style={styles.card}>
              <View style={styles.eventRow}>
                <Text style={styles.eventTitle}>{event?.title ?? 'Event submission'}</Text>
                <View style={[styles.statusBadge, { backgroundColor: statusMeta.background }]}>
                  <MaterialCommunityIcons name={statusMeta.icon} size={14} color={statusMeta.tint} />
                  <Text style={[styles.statusText, { color: statusMeta.tint }]}>{statusMeta.label}</Text>
                </View>
              </View>

              <View style={styles.metaRow}>
                <MaterialCommunityIcons name="calendar-clock-outline" size={14} color={colors.textMuted} />
                <Text style={styles.metaText}>{format(item.scannedAt, 'MMM d, yyyy h:mm a')}</Text>
              </View>

              {item.checkpointName ? (
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons name="map-marker-path" size={14} color={colors.textMuted} />
                  <Text style={styles.metaText}>{item.checkpointName}</Text>
                </View>
              ) : null}

              {event?.organizerName ? (
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons name="account-tie-outline" size={14} color={colors.textMuted} />
                  <Text style={styles.metaText}>Organizer: {event.organizerName}</Text>
                </View>
              ) : null}

              {(item.reviewStatus ?? 'pending') !== 'pending' ? (
                <View style={styles.subtlePanel}>
                  <Text style={styles.questionTitle}>Review Update</Text>
                  <Text style={styles.answerValue}>
                    {item.reviewStatus === 'approved'
                      ? 'Your remote attendance was approved by the organizer.'
                      : 'Your remote attendance was rejected by the organizer.'}
                  </Text>
                  {item.reviewedByName ? (
                    <View style={styles.metaRow}>
                      <MaterialCommunityIcons name="shield-check-outline" size={14} color={colors.textMuted} />
                      <Text style={styles.metaText}>Reviewed by {item.reviewedByName}</Text>
                    </View>
                  ) : null}
                  {item.reviewedAt ? (
                    <View style={styles.metaRow}>
                      <MaterialCommunityIcons name="clock-check-outline" size={14} color={colors.textMuted} />
                      <Text style={styles.metaText}>{format(item.reviewedAt, 'MMM d, yyyy h:mm a')}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {hasResponses ? (
                <View style={styles.subtlePanel}>
                  <Text style={styles.questionTitle}>Submitted Answers</Text>
                  <View style={styles.answerList}>
                    {item.evaluationResponses?.map((response, index) => (
                      <View key={`${item.id}-response-${index}`} style={styles.answerRow}>
                        <Text style={styles.answerQuestion}>{response.question}</Text>
                        <Text style={styles.answerValue}>{response.answer || 'No answer provided'}</Text>
                        {index < (item.evaluationResponses?.length ?? 0) - 1 ? <View style={styles.divider} /> : null}
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </Card>
          );
        }}
      />
    </View>
  );
};

export default RemoteSubmissionsScreen;

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Platform, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import AttendeeEventCard from '../../components/AttendeeEventCard';
import EventResponseModal from '../../components/EventResponseModal';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Attendance, Certificate, Event, EventResponse, EventResponseStatus } from '../../models/types';
import { getUserCertificates } from '../../services/certificateService';
import { canUserViewEvent } from '../../services/eventAudienceService';
import { uploadEventResponseProofImage } from '../../services/eventResponseProofService';
import { setEventResponse, subscribeToUserEventResponses } from '../../services/eventResponseService';
import { subscribeToEvents } from '../../services/eventService';
import { getUserAttendance, subscribeToUserAttendance } from '../../services/attendanceService';
import { runSafely, runWithErrorAlert } from '../../utils/errorHandling';
import { isAudienceProfileIncomplete } from '../../utils/profileCompletion';

type Tab = 'live' | 'upcoming' | 'completed';

const tabs: { key: Tab; label: string }[] = [
  { key: 'live', label: 'Live' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
];

const EventListScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const navigation = useNavigation<any>();
  const { userProfile } = useAuth();
  const [events, setEvents] = useState<Event[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>('live');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [responseMap, setResponseMap] = useState<Record<string, EventResponse>>({});
  const [attendanceRecords, setAttendanceRecords] = useState<Attendance[]>([]);
  const [savingEventId, setSavingEventId] = useState<string | null>(null);
  const [declineModalEvent, setDeclineModalEvent] = useState<Event | null>(null);
  const profileNeedsUpdate = isAudienceProfileIncomplete(userProfile);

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
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
      marginBottom: spacing.lg,
    },
    headerCopy: { flex: 1 },
    refreshButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    refreshButtonText: { ...typography.label, color: '#fff' },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    title: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      fontSize: 16,
      color: colors.text,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
    },
    tabRow: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.sm },
    tabButton: {
      flex: 1,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: spacing.sm,
      alignItems: 'center',
    },
    tabButtonActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    tabLabel: { ...typography.label, color: colors.textMuted },
    tabLabelActive: { color: '#fff' },
    listContent: { padding: spacing.lg, paddingBottom: spacing['3xl'] },
    buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
    responseRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
    responseButton: {
      flex: 1,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    responseButtonActive: { borderColor: colors.primary, backgroundColor: colors.primary },
    responseButtonDisabled: { opacity: 0.6 },
    responseButtonText: { ...typography.label, color: colors.primary, textAlign: 'center' },
    responseButtonTextActive: { color: '#fff' },
    primaryButton: {
      flex: 1,
      backgroundColor: colors.primary,
      borderRadius: radius.md,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    primaryButtonText: { ...typography.label, color: '#fff' },
    secondaryButton: {
      flex: 1,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    secondaryButtonText: { ...typography.label, color: colors.primary },
    emptyState: { alignItems: 'center', paddingVertical: spacing['3xl'] },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body },
    noticeCard: {
      marginHorizontal: spacing.lg,
      marginTop: spacing.lg,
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
  });

  useEffect(() => {
    const unsubscribe = subscribeToEvents((allEvents) => {
      setEvents(allEvents.filter((event) => canUserViewEvent(event, userProfile)));
    });
    return () => unsubscribe();
  }, [userProfile]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setResponseMap({});
      return undefined;
    }

    return subscribeToUserEventResponses(userProfile.uid, (responses) => {
      setResponseMap(
        responses.reduce<Record<string, EventResponse>>((acc, response) => {
          acc[response.eventId] = response;
          return acc;
        }, {})
      );
    });
  }, [userProfile?.uid]);

  useEffect(() => {
    const loadCertificates = async () => {
      if (!userProfile?.uid) return;
      const data = await runSafely(
        () => getUserCertificates(userProfile.uid),
        'attendee-certificates-load'
      );
      if (data) {
        setCertificates(data);
      }
    };

    void loadCertificates();
  }, [userProfile]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setAttendanceRecords([]);
      return undefined;
    }

    void runSafely(
      () => getUserAttendance(userProfile.uid),
      'attendee-attendance-load'
    ).then((records) => {
      if (records) {
        setAttendanceRecords(records);
      }
    });
    return subscribeToUserAttendance(userProfile.uid, setAttendanceRecords);
  }, [userProfile?.uid]);

  const filtered = useMemo(
    () =>
      events
        .filter((event) => event.status === activeTab)
        .filter((event) => event.title.toLowerCase().includes(search.toLowerCase())),
    [activeTab, events, search]
  );

  const onRefresh = async () => {
    setRefreshing(true);
    if (userProfile?.uid) {
      const data = await runWithErrorAlert(
        () => getUserCertificates(userProfile.uid),
        {
          context: 'attendee-certificates-refresh',
          title: 'Refresh failed',
          fallbackMessage: 'We could not refresh your certificates right now.',
        }
      );
      if (data) {
        setCertificates(data);
      }
    }
    setRefreshing(false);
  };

  const hasCertificate = (eventId: string) => certificates.some((item) => item.eventId === eventId);
  const hasAttendance = (eventId: string) => attendanceRecords.some((item) => item.eventId === eventId);

  const saveResponse = async (
    eventId: string,
    status: EventResponseStatus,
    excuseNote?: string,
    excusePhotoUri?: string
  ) => {
    if (!userProfile?.uid) {
      return;
    }

    const success = await runWithErrorAlert(
      async () => {
        setSavingEventId(eventId);
        const excusePhotoUrl = excusePhotoUri
          ? await uploadEventResponseProofImage(eventId, userProfile.uid, excusePhotoUri)
          : undefined;

        await setEventResponse(eventId, userProfile.uid, status, { excuseNote, excusePhotoUrl });
        return true;
      },
      {
        context: 'attendee-event-list-response-save',
        title: 'Unable to save response',
      }
    );
    setSavingEventId((current) => (current === eventId ? null : current));
    if (!success) return;
  };

  const handleResponsePress = (event: Event, status: EventResponseStatus) => {
    if (status === 'going') {
      void saveResponse(event.id, status);
      return;
    }

    Alert.alert(
      "Can't attend",
      'We would like to know why. Can you answer a short form so it can count as your excuse letter?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Skip Form', onPress: () => void saveResponse(event.id, 'declined') },
        { text: 'Answer Form', onPress: () => setDeclineModalEvent(event) },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Attendee Events</Text>
            <Text style={styles.title}>Your event timeline</Text>
            <Text style={styles.subtitle}>Track live sessions, upcoming schedules, and completed events in one place.</Text>
          </View>
          <TouchableOpacity
            style={styles.refreshButton}
            onPress={() => void onRefresh()}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh events"
          >
            {refreshing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <MaterialCommunityIcons name="refresh" size={18} color="#fff" />
            )}
            <Text style={styles.refreshButtonText}>{refreshing ? 'Refreshing' : 'Refresh'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchWrap}>
          <MaterialCommunityIcons name="magnify" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search events"
            placeholderTextColor={colors.textSoft}
            value={search}
            onChangeText={setSearch}
          />
          {search.trim() ? (
            <TouchableOpacity onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear event search">
              <MaterialCommunityIcons name="close-circle-outline" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.tabRow}>
        {tabs.map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tabButton, activeTab === tab.key && styles.tabButtonActive]}
            onPress={() => setActiveTab(tab.key)}
          >
            <Text style={[styles.tabLabel, activeTab === tab.key && styles.tabLabelActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {profileNeedsUpdate ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Complete your profile first</Text>
          <Text style={styles.noticeCopy}>
            Department-based events will only appear after you update your department, program, year, and section.
          </Text>
          <TouchableOpacity style={styles.noticeButton} onPress={() => navigation.navigate('ProfileAccountDetails')}>
            <Text style={styles.noticeButtonText}>Update Profile</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        renderItem={({ item }) => {
          const alreadyAttended = hasAttendance(item.id);

          return (
          <AttendeeEventCard
            event={item}
            showCoverImage
            topContent={
              item.status === 'upcoming' && !responseMap[item.id] ? (
                <View style={styles.responseRow}>
                  {(
                    [
                      ['going', "I'm Going"],
                      ['declined', "I Can't Attend"],
                    ] as const
                  ).map(([status, label]) => {
                    const isSaving = savingEventId === item.id;

                    return (
                      <TouchableOpacity
                        key={`${item.id}-${status}`}
                        style={[styles.responseButton, isSaving && styles.responseButtonDisabled]}
                        onPress={() => handleResponsePress(item, status)}
                        disabled={isSaving}
                      >
                        <Text style={styles.responseButtonText}>{label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null
            }
            footer={
              <>
                <View style={styles.buttonRow}>
                  <TouchableOpacity style={styles.secondaryButton} onPress={() => navigation.navigate('EventDetails', { eventId: item.id })}>
                    <Text style={styles.secondaryButtonText}>View Details</Text>
                  </TouchableOpacity>

                  {item.status === 'live' && !alreadyAttended ? (
                    <TouchableOpacity style={styles.primaryButton} onPress={() => navigation.navigate('QRScanner', { eventId: item.id })}>
                      <Text style={styles.primaryButtonText}>Scan QR</Text>
                    </TouchableOpacity>
                  ) : item.status === 'live' && alreadyAttended ? (
                    <TouchableOpacity style={styles.primaryButton} disabled>
                      <Text style={styles.primaryButtonText}>Already Checked In</Text>
                    </TouchableOpacity>
                  ) : item.status === 'completed' && hasCertificate(item.id) ? (
                    <TouchableOpacity style={styles.primaryButton} onPress={() => navigation.navigate('Certificates')}>
                      <Text style={styles.primaryButtonText}>View Certificate</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </>
            }
          />
        )}}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No {activeTab} events found</Text>
            <Text style={styles.emptyCopy}>
              {profileNeedsUpdate
                ? 'Update your profile first so your department events can appear here.'
                : 'Pull to refresh or try a different search term.'}
            </Text>
          </View>
        }
      />

      <EventResponseModal
        visible={declineModalEvent !== null}
        loading={savingEventId === declineModalEvent?.id}
        initialValue={declineModalEvent ? responseMap[declineModalEvent.id]?.excuseNote : undefined}
        initialPhotoUri={declineModalEvent ? responseMap[declineModalEvent.id]?.excusePhotoUrl : undefined}
        onClose={() => setDeclineModalEvent(null)}
        onSkip={() => {
          if (!declineModalEvent) {
            return;
          }

          void saveResponse(declineModalEvent.id, 'declined').finally(() => setDeclineModalEvent(null));
        }}
        onSubmit={(excuseNote, photoUri) => {
          if (!declineModalEvent) {
            return;
          }

          void saveResponse(declineModalEvent.id, 'declined', excuseNote, photoUri).finally(() => setDeclineModalEvent(null));
        }}
      />
    </View>
  );
};

export default EventListScreen;

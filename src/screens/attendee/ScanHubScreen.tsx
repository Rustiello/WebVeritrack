import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Attendance, Event } from '../../models/types';
import { canUserViewEvent } from '../../services/eventAudienceService';
import { subscribeToEvents } from '../../services/eventService';
import { getUserAttendance, subscribeToUserAttendance } from '../../services/attendanceService';

const ScanHubScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const navigation = useNavigation<any>();
  const [events, setEvents] = useState<Event[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<Attendance[]>([]);
  const [refreshing, setRefreshing] = useState(false);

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
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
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
    bodyContent: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing['3xl'] },
    section: { gap: spacing.md },
    sectionTitle: { ...typography.sectionTitle },
    eventCard: { gap: spacing.sm },
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.18)' : '#FEE2E2',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    badgeText: { ...typography.caption, color: colors.error, fontWeight: '700' },
    eventTitle: { ...typography.bodyStrong, fontSize: 18 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    metaText: { ...typography.body },
    primaryButton: {
      marginTop: spacing.sm,
      backgroundColor: colors.primary,
      borderRadius: radius.md,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    primaryButtonText: { ...typography.label, color: '#fff' },
    emptyCard: { gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body },
  });

  useEffect(() => {
    const unsubscribe = subscribeToEvents((allEvents) => {
      setEvents(allEvents.filter((event) => canUserViewEvent(event, userProfile)));
    });
    return () => unsubscribe();
  }, [userProfile]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setAttendanceRecords([]);
      return undefined;
    }

    void getUserAttendance(userProfile.uid).then(setAttendanceRecords).catch(console.error);
    return subscribeToUserAttendance(userProfile.uid, setAttendanceRecords);
  }, [userProfile?.uid]);

  const liveEvents = useMemo(() => events.filter((event) => event.status === 'live'), [events]);

  const onRefresh = async () => {
    setRefreshing(true);
    if (userProfile?.uid) {
      const records = await getUserAttendance(userProfile.uid).catch(() => []);
      setAttendanceRecords(records);
    }
    setRefreshing(false);
  };

  const hasAttendance = (eventId: string) => attendanceRecords.some((record) => record.eventId === eventId);

  const openScanner = (eventId: string) => {
    navigation.navigate('QRScanner', { eventId });
  };

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Quick Check-In</Text>
            <Text style={styles.title}>Scan event QR code</Text>
            <Text style={styles.subtitle}>Choose a live event below or launch the scanner for the current session.</Text>
            <Text style={styles.subtitle}>Camera and location access will be requested before scanning starts.</Text>
          </View>
          <TouchableOpacity
            style={styles.refreshButton}
            onPress={() => void onRefresh()}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh live events"
          >
            {refreshing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <MaterialCommunityIcons name="refresh" size={18} color="#fff" />
            )}
            <Text style={styles.refreshButtonText}>{refreshing ? 'Refreshing' : 'Refresh'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.bodyContent}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Live Events Ready for Scan</Text>
          {liveEvents.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Nothing live right now</Text>
              <Text style={styles.emptyCopy}>When an organizer marks an event as live, it will appear here for direct scanning.</Text>
            </Card>
          ) : (
            liveEvents.map((event) => {
              const alreadyCheckedIn = hasAttendance(event.id);

              return (
              <Card key={event.id} style={styles.eventCard}>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>LIVE</Text>
                </View>
                <Text style={styles.eventTitle}>{event.title}</Text>
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons name="calendar-blank-outline" size={16} color={colors.textMuted} />
                  <Text style={styles.metaText}>{format(event.startDate, 'MMM d, yyyy - p')}</Text>
                </View>
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons name="map-marker-outline" size={16} color={colors.textMuted} />
                  <Text style={styles.metaText}>{event.venueName}</Text>
                </View>
                {alreadyCheckedIn ? (
                  <TouchableOpacity style={styles.primaryButton} disabled>
                    <Text style={styles.primaryButtonText}>Already Checked In</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={styles.primaryButton} onPress={() => openScanner(event.id)}>
                    <Text style={styles.primaryButtonText}>Scan QR</Text>
                  </TouchableOpacity>
                )}
              </Card>
            )})
          )}
        </View>
      </View>
    </ScrollView>
  );
};

export default ScanHubScreen;

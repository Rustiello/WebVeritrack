import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Event, isAdminRole, OrganizerStackParamList } from '../../models/types';
import { getEventAttendance } from '../../services/attendanceService';
import { canOrganizerAccessEvent } from '../../services/eventAudienceService';
import { subscribeToEvents } from '../../services/eventService';

type NavProp = NativeStackNavigationProp<OrganizerStackParamList>;

const PendingRemoteReviewsScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { userProfile } = useAuth();
  const navigation = useNavigation<NavProp>();
  const [events, setEvents] = useState<Event[]>([]);
  const [reviewCounts, setReviewCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const isAdmin = isAdminRole(userProfile?.role);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    header: {
      backgroundColor: colors.warning,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
      marginBottom: spacing.lg,
    },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    title: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.88)' },
    body: { paddingHorizontal: spacing.lg, gap: spacing.md },
    card: { gap: spacing.sm },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
    eventTitle: { ...typography.bodyStrong, flex: 1, fontSize: 18 },
    countBadge: {
      backgroundColor: 'rgba(245,158,11,0.16)',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    countBadgeText: { ...typography.caption, color: colors.warning, fontWeight: '700' },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    metaText: { ...typography.body, color: colors.textMuted },
    helperText: { ...typography.body },
    actionButton: {
      marginTop: spacing.sm,
      backgroundColor: colors.primary,
      borderRadius: radius.md,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    actionButtonText: { ...typography.label, color: '#fff' },
    emptyCard: { gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body },
  });

  const loadReviewCounts = async (allEvents: Event[]) => {
      const visibleEvents = isAdmin
        ? allEvents
        : allEvents.filter((event) => canOrganizerAccessEvent(event, userProfile));

    const counts = await Promise.all(
      visibleEvents.map(async (event) => {
        const attendance = await getEventAttendance(event.id);
        const pending = attendance.filter(
          (item) => item.type === 'remote' && (item.reviewStatus ?? 'pending') === 'pending'
        ).length;
        return [event.id, pending] as const;
      })
    );

    setEvents(visibleEvents);
    setReviewCounts(Object.fromEntries(counts));
  };

  useEffect(() => {
    if (!userProfile?.uid) {
      setEvents([]);
      setReviewCounts({});
      setLoading(false);
      return;
    }

    setLoading(true);

    const unsubscribe = subscribeToEvents((allEvents) => {
      void (async () => {
        try {
          await loadReviewCounts(allEvents);
        } catch (error) {
          console.error(error);
          Alert.alert('Unable to load reviews', 'We could not load pending remote reviews right now.');
        } finally {
          setLoading(false);
        }
      })();
    });

    return unsubscribe;
  }, [isAdmin, userProfile]);

  const pendingEvents = events
    .filter((event) => (reviewCounts[event.id] ?? 0) > 0)
    .sort((a, b) => (reviewCounts[b.id] ?? 0) - (reviewCounts[a.id] ?? 0));

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadReviewCounts(events);
    } catch (error) {
      console.error(error);
      Alert.alert('Refresh failed', 'We could not refresh pending remote reviews right now.');
    } finally {
      setRefreshing(false);
    }
  };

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
      <View style={styles.header}>
        <Text style={styles.eyebrow}>Organizer Reviews</Text>
        <Text style={styles.title}>Pending remote reviews</Text>
        <Text style={styles.subtitle}>Review remote attendance submissions that still need manual approval or rejection.</Text>
      </View>

      <View style={styles.body}>
        {pendingEvents.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>All caught up</Text>
            <Text style={styles.emptyCopy}>There are no pending remote reviews right now.</Text>
          </Card>
        ) : (
          pendingEvents.map((event) => (
            <Card key={event.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.eventTitle}>{event.title}</Text>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{reviewCounts[event.id]} pending</Text>
                </View>
              </View>
              <View style={styles.metaRow}>
                <MaterialCommunityIcons name="calendar-blank-outline" size={16} color={colors.textMuted} />
                <Text style={styles.metaText}>{format(event.startDate, 'MMM d, yyyy - p')}</Text>
              </View>
              <View style={styles.metaRow}>
                <MaterialCommunityIcons name="map-marker-outline" size={16} color={colors.textMuted} />
                <Text style={styles.metaText}>{event.venueName}</Text>
              </View>
              <Text style={styles.helperText}>Open the event manager to review and decide on each remote submission.</Text>
              <TouchableOpacity style={styles.actionButton} onPress={() => navigation.navigate('OrganizerEventDetails', { eventId: event.id })}>
                <Text style={styles.actionButtonText}>Open Review Queue</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </View>
    </ScrollView>
  );
};

export default PendingRemoteReviewsScreen;

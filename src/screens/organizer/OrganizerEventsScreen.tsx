import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Event, isAdminRole, OrganizerStackParamList } from '../../models/types';
import { canOrganizerAccessEvent } from '../../services/eventAudienceService';
import { subscribeToEvents } from '../../services/eventService';

type OrganizerEventsTab = 'live' | 'upcoming' | 'completed';

const tabs: { key: OrganizerEventsTab; label: string }[] = [
  { key: 'live', label: 'Live' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
];

type NavProp = NativeStackNavigationProp<OrganizerStackParamList>;

const OrganizerEventsScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const navigation = useNavigation<NavProp>();
  const [events, setEvents] = useState<Event[]>([]);
  const [activeTab, setActiveTab] = useState<OrganizerEventsTab>('live');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const isAdmin = isAdminRole(userProfile?.role);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      backgroundColor: colors.secondary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
    },
    headerTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    backButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignSelf: 'flex-start',
    },
    backText: { ...typography.label, color: '#fff' },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    title: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)', marginBottom: spacing.lg },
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
    eventCard: { gap: spacing.sm },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
    statusBadge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    liveBadge: { backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.18)' : '#FEE2E2' },
    statusBadgeText: { ...typography.caption, fontWeight: '700', color: colors.textMuted },
    liveBadgeText: { color: colors.error },
    eventTitle: { ...typography.bodyStrong, fontSize: 18 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    metaText: { ...typography.body, color: colors.textMuted, flex: 1 },
    audienceHint: { ...typography.caption, color: colors.textMuted },
    buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
    primaryButton: {
      backgroundColor: colors.primary,
      borderRadius: radius.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      alignItems: 'center',
    },
    primaryButtonText: { ...typography.label, color: '#fff' },
    secondaryButton: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      alignItems: 'center',
    },
    secondaryButtonText: { ...typography.label, color: colors.primary },
    tertiaryButton: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      alignItems: 'center',
      backgroundColor: colors.surface,
    },
    tertiaryButtonText: { ...typography.label, color: colors.text },
    emptyState: { alignItems: 'center', paddingVertical: spacing['3xl'] },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
  });

  useEffect(() => {
    const unsubscribe = subscribeToEvents((allEvents) => {
      setEvents(
        isAdmin
          ? allEvents
          : allEvents.filter((event) => canOrganizerAccessEvent(event, userProfile))
      );
    });

    return () => unsubscribe();
  }, [isAdmin, userProfile]);

  const filteredEvents = useMemo(
    () =>
      events
        .filter((event) => event.status === activeTab)
        .filter((event) => {
          const query = search.trim().toLowerCase();
          if (!query) {
            return true;
          }

          return [
            event.title,
            event.venueName,
            event.organizerName,
            event.organizerCourse,
          ].some((value) => value?.toLowerCase().includes(query));
        }),
    [activeTab, events, search]
  );

  const onRefresh = async () => {
    setRefreshing(true);
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.eyebrow}>Organizer Events</Text>
        <Text style={styles.title}>Manage your event list</Text>
        <Text style={styles.subtitle}>
          Review live, upcoming, and completed department events in one screen and jump straight into management actions.
        </Text>

        <View style={styles.searchWrap}>
          <MaterialCommunityIcons name="magnify" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by title, venue, or organizer"
            placeholderTextColor={colors.textSoft}
            value={search}
            onChangeText={setSearch}
          />
          {search.trim() ? (
            <TouchableOpacity onPress={() => setSearch('')} accessibilityLabel="Clear search" hitSlop={8}>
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

      <FlatList
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        renderItem={({ item }) => (
          <Card style={styles.eventCard}>
            <View style={styles.cardTop}>
              <View style={[styles.statusBadge, item.status === 'live' && styles.liveBadge]}>
                <Text style={[styles.statusBadgeText, item.status === 'live' && styles.liveBadgeText]}>
                  {item.status === 'live' ? 'LIVE' : item.status.toUpperCase()}
                </Text>
              </View>
            </View>

            <Text style={styles.eventTitle}>{item.title}</Text>

            <View style={styles.metaRow}>
              <MaterialCommunityIcons name="calendar-blank-outline" size={16} color={colors.textMuted} />
              <Text style={styles.metaText}>{format(item.startDate, 'MMM d, yyyy - p')}</Text>
            </View>

            <View style={styles.metaRow}>
              <MaterialCommunityIcons name="map-marker-outline" size={16} color={colors.textMuted} />
              <Text style={styles.metaText}>{item.venueName}</Text>
            </View>

            {!isAdmin && item.organizerId !== userProfile?.uid ? (
              <Text style={styles.audienceHint}>This event is visible to your department.</Text>
            ) : null}

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => navigation.navigate('OrganizerEventDetails', { eventId: item.id })}
              >
                <Text style={styles.secondaryButtonText}>Manage</Text>
              </TouchableOpacity>

              {(item.status === 'live' || item.status === 'upcoming') ? (
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={() => navigation.navigate('EventQr', { eventId: item.id })}
                >
                  <Text style={styles.primaryButtonText}>Show QR</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No {activeTab} events found</Text>
            <Text style={styles.emptyCopy}>Try a different search term or switch to another event status.</Text>
          </View>
        }
      />
    </View>
  );
};

export default OrganizerEventsScreen;

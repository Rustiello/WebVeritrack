import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { AdminStackParamList, Event } from '../../models/types';
import { subscribeToEvents } from '../../services/eventService';

type NavProp = NativeStackNavigationProp<AdminStackParamList>;
type EventStatusFilter = Event['status'];

const statusFilters: Array<{ key: EventStatusFilter; label: string }> = [
  { key: 'live', label: 'Live' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
];

const CertificateEditorTabScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const hasAccess = useOrganizerAccess('admin');
  const navigation = useNavigation<NavProp>();
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<EventStatusFilter>('live');

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: spacing.lg, paddingTop: spacing['2xl'], paddingBottom: spacing.lg, gap: spacing.sm },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    backText: { ...typography.label, color: colors.primary },
    eyebrow: { ...typography.caption, color: colors.primary, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
    title: { ...typography.title, color: colors.text },
    subtitle: { ...typography.body, color: colors.textMuted },
    searchWrap: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, marginTop: spacing.sm },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      fontSize: 16,
      color: colors.text,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
    },
    filterRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
    filterButton: {
      flex: 1,
      alignItems: 'center',
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingVertical: spacing.sm,
    },
    filterButtonActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    filterLabel: { ...typography.label, color: colors.textMuted },
    filterLabelActive: { color: '#fff' },
    list: { padding: spacing.lg, paddingTop: 0, gap: spacing.md, paddingBottom: spacing['3xl'] },
    card: { gap: spacing.sm },
    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
    eventTitle: { ...typography.bodyStrong, fontSize: 17, flex: 1 },
    status: { ...typography.caption, color: colors.primary, backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 5, fontWeight: '700', textTransform: 'capitalize' },
    meta: { ...typography.caption, color: colors.textMuted },
    editButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primary, paddingVertical: spacing.md, marginTop: spacing.xs },
    editText: { ...typography.label, color: '#fff' },
    empty: { alignItems: 'center', paddingTop: spacing['3xl'], gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong, color: colors.text },
    emptyCopy: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
    loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  });

  useEffect(() => {
    const unsubscribe = subscribeToEvents((allEvents) => {
      setEvents(
        allEvents.filter((event) => event.certificateMode !== 'external')
      );
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return events
      .filter((event) => event.status === statusFilter)
      .filter((event) => !query || [event.title, event.venueName, event.organizerName]
        .some((value) => value?.toLowerCase().includes(query)));
  }, [events, search, statusFilter]);

  if (!hasAccess) {
    return null;
  }

  if (loading) {
    return <View style={styles.loading}><ActivityIndicator color={colors.primary} /></View>;
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('AdminDashboard')}
        >
          <MaterialCommunityIcons name="arrow-left" size={18} color={colors.primary} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Admin certificate tools</Text>
        <Text style={styles.title}>Certificate Editor</Text>
        <Text style={styles.subtitle}>Choose any in-app certificate event to customize its template.</Text>
        <View style={styles.searchWrap}>
          <MaterialCommunityIcons name="magnify" size={20} color={colors.textMuted} />
          <TextInput style={styles.searchInput} value={search} onChangeText={setSearch} placeholder="Search events" placeholderTextColor={colors.textSoft} />
          {search.trim() ? (
            <TouchableOpacity onPress={() => setSearch('')} accessibilityLabel="Clear search" hitSlop={8}>
              <MaterialCommunityIcons name="close-circle-outline" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.filterRow}>
          {statusFilters.map((filter) => {
            const active = filter.key === statusFilter;
            return (
              <TouchableOpacity
                key={filter.key}
                style={[styles.filterButton, active && styles.filterButtonActive]}
                onPress={() => setStatusFilter(filter.key)}
              >
                <Text style={[styles.filterLabel, active && styles.filterLabelActive]}>{filter.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      <FlatList
        data={filteredEvents}
        keyExtractor={(event) => event.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card style={styles.card}>
            <View style={styles.topRow}>
              <Text style={styles.eventTitle}>{item.title}</Text>
              <Text style={styles.status}>{item.status}</Text>
            </View>
            <Text style={styles.meta}>{format(item.startDate, 'MMM d, yyyy')} · {item.venueName}</Text>
            <TouchableOpacity style={styles.editButton} onPress={() => navigation.navigate('CertificateTemplateEditor', { eventId: item.id })}>
              <MaterialCommunityIcons name="file-certificate-outline" size={19} color="#fff" />
              <Text style={styles.editText}>Edit Certificate</Text>
            </TouchableOpacity>
          </Card>
        )}
        ListEmptyComponent={<View style={styles.empty}><MaterialCommunityIcons name="file-certificate-outline" size={42} color={colors.textSoft} /><Text style={styles.emptyTitle}>No matching events</Text><Text style={styles.emptyCopy}>Create an event first, or try another search.</Text></View>}
      />
    </View>
  );
};

export default CertificateEditorTabScreen;

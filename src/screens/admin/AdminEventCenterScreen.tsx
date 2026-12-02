import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Easing, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import TextField from '../../components/TextField';
import SectionHeader from '../../components/SectionHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { AdminStackParamList, Event } from '../../models/types';
import {
  FREE_ELECTIVE_AUDIENCE_LABEL,
  FREE_ELECTIVE_AUDIENCE_TAG,
  getNormalizedDepartments,
} from '../../services/eventAudienceService';
import {
  deleteEvent,
  subscribeToEvents,
} from '../../services/eventService';
import {
  DEFAULT_SIGNUP_POLICY,
  getSignupPolicyDepartmentOptions,
  subscribeToSignupPolicy,
  SignupDepartmentProgramOption,
  SignupPolicyConfig,
} from '../../services/signupPolicyService';

type NavProp = NativeStackNavigationProp<AdminStackParamList>;

const statusOptions: Array<'all' | Event['status']> = ['all', 'live', 'upcoming', 'completed'];
const FREE_ELECTIVE_FILTER_VALUE = '__free-elective__';

const normalizeAudienceValue = (value?: string | null) => value?.trim().toLowerCase() ?? '';

const getDepartmentForCourse = (
  course?: string | null,
  departmentProgramOptions: SignupDepartmentProgramOption[] = DEFAULT_SIGNUP_POLICY.departmentProgramOptions
) => {
  const normalizedCourse = normalizeAudienceValue(course);
  if (!normalizedCourse) {
    return null;
  }

  const match = departmentProgramOptions.find((option) =>
    option.programs.some((program) => normalizeAudienceValue(program) === normalizedCourse)
  );

  return match?.department ?? null;
};

const getEventDepartments = (
  event: Pick<Event, 'visibleToDepartments' | 'visibleToCourses'>,
  departmentProgramOptions: SignupDepartmentProgramOption[] = DEFAULT_SIGNUP_POLICY.departmentProgramOptions
) =>
  getNormalizedDepartments([
    ...(event.visibleToDepartments ?? []),
    ...((event.visibleToCourses ?? []).map((course) => getDepartmentForCourse(course, departmentProgramOptions) ?? course)),
  ]);

const getEventAudienceTags = (event: Pick<Event, 'visibleToAudienceTags'>) =>
  getNormalizedDepartments(event.visibleToAudienceTags ?? []);

const getShortLabel = (value?: string | null) => {
  if (!value) {
    return 'Not set';
  }

  const match = value.match(/\(([^)]+)\)/);
  return match?.[1]?.trim() || value;
};

const AdminEventCenterScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const hasAccess = useOrganizerAccess('admin');
  const navigation = useNavigation<NavProp>();
  const scrollViewRef = useRef<ScrollView | null>(null);
  const scrollOffsetRef = useRef(0);
  const deleteTutorialTranslation = useRef(new Animated.Value(0)).current;
  const [events, setEvents] = useState<Event[]>([]);
  const [signupPolicy, setSignupPolicy] = useState<SignupPolicyConfig>(DEFAULT_SIGNUP_POLICY);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<'all' | Event['status']>('all');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    hero: {
      backgroundColor: colors.accent,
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
    filterCard: { gap: spacing.md },
    filterGroup: { gap: spacing.sm },
    filterLabel: { ...typography.label, color: colors.text },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    searchRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' },
    searchFieldWrap: { flex: 1 },
    searchActions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginBottom: spacing.lg,
    },
    searchButton: {
      minHeight: 54,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.primary,
    },
    searchButtonSecondary: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchButtonText: { ...typography.label, color: '#fff' },
    searchButtonTextSecondary: { color: colors.text },
    swipeHint: { ...typography.caption, color: colors.textMuted },
    deleteTutorial: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.sm,
      overflow: 'hidden',
    },
    deleteTutorialHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    deleteTutorialIcon: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    deleteTutorialTitle: { ...typography.label, color: colors.text, flex: 1 },
    deleteTutorialCopy: { ...typography.caption, color: colors.textMuted },
    deleteTutorialPreview: {
      height: 54,
      borderRadius: radius.md,
      overflow: 'hidden',
      backgroundColor: colors.error,
      justifyContent: 'center',
    },
    deleteTutorialAction: {
      position: 'absolute',
      right: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    deleteTutorialActionText: { ...typography.label, color: '#fff' },
    deleteTutorialEvent: {
      height: 54,
      borderRadius: radius.md,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    deleteTutorialEventText: { ...typography.bodyStrong, color: colors.text },
    filterChip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    filterChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    filterChipText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    filterChipTextActive: { color: colors.primary },
    eventCard: { gap: spacing.lg },
    eventHeader: { gap: spacing.sm },
    eventTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
    eventTitle: { ...typography.bodyStrong, fontSize: 18, flex: 1 },
    summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs, marginTop: spacing.xs },
    summaryItem: { width: '50%', paddingHorizontal: spacing.xs, paddingBottom: spacing.sm },
    summaryItemInner: {
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      minHeight: 72,
    },
    summaryLabel: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.xs },
    summaryValue: { ...typography.bodyStrong, color: colors.text },
    expandedSection: { gap: spacing.sm },
    expandedSectionTitle: { ...typography.label, color: colors.text },
    expandedInfoCard: {
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      gap: spacing.xs,
    },
    expandedInfoText: { ...typography.body, color: colors.textMuted },
    detailsGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs },
    detailItem: { width: '50%', padding: spacing.xs },
    detailItemInner: {
      minHeight: 92,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.sm,
      gap: spacing.xs,
    },
    detailItemHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    detailLabel: { ...typography.caption, color: colors.textMuted, flex: 1 },
    detailValue: { ...typography.bodyStrong, color: colors.text },
    detailDescription: {
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.xs,
    },
    statusPill: {
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7',
    },
    statusText: { ...typography.caption, color: colors.success, fontWeight: '700' },
    metaText: { ...typography.body, color: colors.textMuted },
    actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    actionText: { ...typography.label, color: colors.text },
    templateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    templateChip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    templateChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    templateText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    templateTextActive: { color: colors.primary },
    audienceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    audienceChip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    audienceChipActive: {
      borderColor: colors.secondary,
      backgroundColor: colors.primarySoft,
    },
    audienceText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    audienceTextActive: { color: colors.secondary },
    organizerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    organizerChip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    organizerChipActive: {
      borderColor: colors.accent,
      backgroundColor: colors.primarySoft,
    },
    organizerText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    organizerTextActive: { color: colors.accent },
    organizerHint: { ...typography.caption, color: colors.textSoft },
    swipeDeleteAction: {
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      marginBottom: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.error,
    },
    swipeDeleteText: { ...typography.label, color: '#fff' },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body },
  });

  useEffect(() => {
    if (!hasAccess) {
      return;
    }

    const unsubscribe = subscribeToEvents(setEvents);
    const unsubscribeSignupPolicy = subscribeToSignupPolicy(
      (policy) => {
        setSignupPolicy(policy);
      },
      (error) => {
        console.error('Failed to subscribe to signup policy for admin event center:', error);
        setSignupPolicy(DEFAULT_SIGNUP_POLICY);
      }
    );
    return () => {
      unsubscribe();
      unsubscribeSignupPolicy();
    };
  }, [hasAccess]);

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => b.startDate.getTime() - a.startDate.getTime()),
    [events]
  );

  const departmentOptions = useMemo(() => {
    const departmentsFromPolicy = getSignupPolicyDepartmentOptions(signupPolicy);
    const departmentsFromEvents = events.flatMap((event) => getEventDepartments(event, signupPolicy.departmentProgramOptions));

    return getNormalizedDepartments([...departmentsFromPolicy, ...departmentsFromEvents]);
  }, [events, signupPolicy]);

  const filteredEvents = useMemo(
    () =>
      sortedEvents.filter((event) => {
        const matchesStatus = selectedStatus === 'all' || event.status === selectedStatus;
        const eventDepartments = getEventDepartments(event, signupPolicy.departmentProgramOptions);
        const eventAudienceTags = getEventAudienceTags(event);
        const matchesDepartment =
          selectedDepartment === 'all'
          || (
            selectedDepartment === FREE_ELECTIVE_FILTER_VALUE
              ? eventAudienceTags.includes(FREE_ELECTIVE_AUDIENCE_TAG)
              : eventDepartments.includes(selectedDepartment)
          );
        const matchesTitle = !appliedSearch.trim()
          || event.title.toLowerCase().includes(appliedSearch.trim().toLowerCase());

        return matchesStatus && matchesDepartment && matchesTitle;
      }),
    [appliedSearch, selectedDepartment, selectedStatus, sortedEvents, signupPolicy.departmentProgramOptions]
  );

  useEffect(() => {
    if (filteredEvents.length === 0) {
      deleteTutorialTranslation.stopAnimation();
      deleteTutorialTranslation.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay(700),
        Animated.timing(deleteTutorialTranslation, {
          toValue: -92,
          duration: 750,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(1500),
        Animated.timing(deleteTutorialTranslation, {
          toValue: 0,
          duration: 550,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(1000),
      ])
    );

    animation.start();
    return () => animation.stop();
  }, [deleteTutorialTranslation, filteredEvents.length]);

  const audienceLabel = (event: Event) => {
    const departments = getEventDepartments(event, signupPolicy.departmentProgramOptions);
    const audienceTags = getEventAudienceTags(event);
    const labels = [
      ...departments.map(getShortLabel),
      ...(audienceTags.includes(FREE_ELECTIVE_AUDIENCE_TAG) ? [FREE_ELECTIVE_AUDIENCE_LABEL] : []),
    ];

    return labels.length ? `Audience: ${labels.join(', ')}` : 'All departments';
  };

  const handleToggleExpandedEvent = (eventId: string) => {
    setExpandedEventId((current) => {
      const nextExpandedId = current === eventId ? null : eventId;

      if (nextExpandedId) {
        requestAnimationFrame(() => {
          scrollViewRef.current?.scrollTo({
            y: Math.max(scrollOffsetRef.current + spacing.xl, 0),
            animated: true,
          });
        });
      }

      return nextExpandedId;
    });
  };

  const handleDeleteEvent = (event: Event) => {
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

  const renderDeleteAction = (event: Event) => (
    <View style={styles.swipeDeleteAction}>
      <Text style={styles.swipeDeleteText}>
        {deletingEventId === event.id ? 'Deleting...' : 'Delete'}
      </Text>
    </View>
  );

  if (!hasAccess) {
    return null;
  }

  return (
    <ScrollView
      ref={scrollViewRef}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      onScroll={(scrollEvent) => {
        scrollOffsetRef.current = scrollEvent.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}
    >
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Admin Event Center</Text>
        <Text style={styles.heading}>Event operations</Text>
        <Text style={styles.subheading}>Review each event, reassign ownership, update department visibility, and open the shared management workspace.</Text>
      </View>

      <View style={styles.body}>
        <Card style={styles.filterCard}>
          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Filter by status</Text>
            <View style={styles.filterRow}>
              {statusOptions.map((status) => {
                const isActive = selectedStatus === status;
                return (
                  <TouchableOpacity
                    key={status}
                    style={[styles.filterChip, isActive && styles.filterChipActive]}
                    onPress={() => setSelectedStatus(status)}
                  >
                    <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                      {status === 'all' ? 'All statuses' : status.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Filter by department</Text>
            <View style={styles.filterRow}>
              <TouchableOpacity
                style={[styles.filterChip, selectedDepartment === 'all' && styles.filterChipActive]}
                onPress={() => setSelectedDepartment('all')}
              >
                <Text style={[styles.filterChipText, selectedDepartment === 'all' && styles.filterChipTextActive]}>
                  All departments
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, selectedDepartment === FREE_ELECTIVE_FILTER_VALUE && styles.filterChipActive]}
                onPress={() => setSelectedDepartment(FREE_ELECTIVE_FILTER_VALUE)}
              >
                <Text style={[styles.filterChipText, selectedDepartment === FREE_ELECTIVE_FILTER_VALUE && styles.filterChipTextActive]}>
                  {FREE_ELECTIVE_AUDIENCE_LABEL}
                </Text>
              </TouchableOpacity>
              {departmentOptions.map((department) => {
                const isActive = selectedDepartment === department;
                return (
                  <TouchableOpacity
                    key={department}
                    style={[styles.filterChip, isActive && styles.filterChipActive]}
                    onPress={() => setSelectedDepartment(department)}
                  >
                    <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                      {getShortLabel(department)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              
            </View>
            <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Search by event title</Text>
            <View style={styles.searchRow}>
              <View style={styles.searchFieldWrap}>
                <TextField
                  label="Title"
                  value={searchInput}
                  onChangeText={setSearchInput}
                  placeholder="Event title"
                />
              </View>
              <View style={styles.searchActions}>
                <TouchableOpacity
                  style={styles.searchButton}
                  onPress={() => setAppliedSearch(searchInput.trim())}
                >
                  <Text style={styles.searchButtonText}>Search</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.searchButton, styles.searchButtonSecondary]}
                  onPress={() => {
                    setSearchInput('');
                    setAppliedSearch('');
                  }}
                >
                  <Text style={[styles.searchButtonText, styles.searchButtonTextSecondary]}>Clear</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
          </View>
        </Card>

        <SectionHeader title="All Events" />
        {filteredEvents.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>No events found</Text>
            <Text style={styles.emptyCopy}>
              {events.length === 0
                ? 'Create a new event to begin administering the platform schedule.'
                : 'Try a different title search, status, or department filter.'}
            </Text>
          </Card>
        ) : (
          <>
            <View
              style={styles.deleteTutorial}
              accessible
              accessibilityLabel="Tutorial: swipe an event to the left to reveal the delete action"
            >
              <View style={styles.deleteTutorialHeader}>
                <View style={styles.deleteTutorialIcon}>
                  <MaterialCommunityIcons name="gesture-swipe-left" size={20} color={colors.primary} />
                </View>
                <Text style={styles.deleteTutorialTitle}>Need to remove an event?</Text>
              </View>
              <Text style={styles.deleteTutorialCopy}>Swipe an event left to reveal Delete, then confirm the deletion.</Text>
              <View style={styles.deleteTutorialPreview} pointerEvents="none">
                <View style={styles.deleteTutorialAction}>
                  <MaterialCommunityIcons name="trash-can-outline" size={18} color="#fff" />
                  <Text style={styles.deleteTutorialActionText}>Delete</Text>
                </View>
                <Animated.View style={[styles.deleteTutorialEvent, { transform: [{ translateX: deleteTutorialTranslation }] }]}>
                  <Text style={styles.deleteTutorialEventText}>Example event</Text>
                </Animated.View>
              </View>
            </View>

            {filteredEvents.map((event) => (
              <View key={event.id}>
                <Card style={styles.eventCard}>
                <TouchableOpacity
                  style={styles.eventHeader}
                  activeOpacity={0.85}
                  onPress={() => handleToggleExpandedEvent(event.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${event.title}. ${expandedEventId === event.id ? 'Hide' : 'Show'} event information`}
                >
                <View style={styles.eventTop}>
                  <Text style={styles.eventTitle}>{event.title}</Text>
                  <View style={styles.statusPill}>
                    <Text style={styles.statusText}>{event.status.toUpperCase()}</Text>
                  </View>
                </View>

                <Text style={styles.metaText}>{format(event.startDate, 'MMM d, yyyy - p')}</Text>
                <Text style={styles.metaText}>{event.venueName}</Text>
                <View style={styles.summaryGrid}>
                  <View style={styles.summaryItem}>
                    <View style={styles.summaryItemInner}>
                      <Text style={styles.summaryLabel}>Organizer</Text>
                      <Text style={styles.summaryValue}>{event.organizerName || 'Not assigned'}</Text>
                    </View>
                  </View>
                  <View style={styles.summaryItem}>
                    <View style={styles.summaryItemInner}>
                      <Text style={styles.summaryLabel}>Audience</Text>
                      <Text style={styles.summaryValue}>{audienceLabel(event)}</Text>
                    </View>
                  </View>
                </View>
                <Text style={styles.swipeHint}>
                  {expandedEventId === event.id ? 'Tap to hide event information' : 'Tap to view event information'}
                </Text>
              </TouchableOpacity>

                {expandedEventId === event.id ? (
                  <>
                    <View style={styles.expandedSection}>
                      <Text style={styles.expandedSectionTitle}>Event information</Text>
                      <View style={styles.detailsGrid}>
                        <View style={styles.detailItem}>
                          <View style={styles.detailItemInner}>
                            <View style={styles.detailItemHeader}>
                              <MaterialCommunityIcons name="calendar-clock-outline" size={16} color={colors.primary} />
                              <Text style={styles.detailLabel}>Schedule</Text>
                            </View>
                            <Text style={styles.detailValue}>{format(event.startDate, 'MMM d, yyyy')}</Text>
                            <Text style={styles.metaText}>{format(event.startDate, 'p')} – {format(event.endDate, 'p')}</Text>
                          </View>
                        </View>
                        <View style={styles.detailItem}>
                          <View style={styles.detailItemInner}>
                            <View style={styles.detailItemHeader}>
                              <MaterialCommunityIcons name="map-marker-outline" size={16} color={colors.primary} />
                              <Text style={styles.detailLabel}>Venue</Text>
                            </View>
                            <Text style={styles.detailValue} numberOfLines={2}>{event.venueName}</Text>
                            {event.venueAddress ? <Text style={styles.metaText} numberOfLines={1}>{event.venueAddress}</Text> : null}
                          </View>
                        </View>
                        <View style={styles.detailItem}>
                          <View style={styles.detailItemInner}>
                            <View style={styles.detailItemHeader}>
                              <MaterialCommunityIcons name="account-outline" size={16} color={colors.primary} />
                              <Text style={styles.detailLabel}>Organizer</Text>
                            </View>
                            <Text style={styles.detailValue} numberOfLines={2}>{event.organizerName || 'Not assigned'}</Text>
                            <Text style={styles.metaText} numberOfLines={1}>{getShortLabel(getDepartmentForCourse(event.organizerCourse) ?? event.organizerCourse)}</Text>
                          </View>
                        </View>
                        <View style={styles.detailItem}>
                          <View style={styles.detailItemInner}>
                            <View style={styles.detailItemHeader}>
                              <MaterialCommunityIcons name="account-group-outline" size={16} color={colors.primary} />
                              <Text style={styles.detailLabel}>Attendance</Text>
                            </View>
                            <Text style={styles.detailValue}>{event.attendeeCount ?? 0}{event.maxAttendees ? ` / ${event.maxAttendees}` : ''}</Text>
                            <Text style={styles.metaText}>{event.maxAttendees ? 'registered / capacity' : 'registered attendees'}</Text>
                          </View>
                        </View>
                        <View style={styles.detailItem}>
                          <View style={styles.detailItemInner}>
                            <View style={styles.detailItemHeader}>
                              <MaterialCommunityIcons name="account-eye-outline" size={16} color={colors.primary} />
                              <Text style={styles.detailLabel}>Audience</Text>
                            </View>
                            <Text style={styles.detailValue} numberOfLines={2}>{audienceLabel(event)}</Text>
                          </View>
                        </View>
                        <View style={styles.detailItem}>
                          <View style={styles.detailItemInner}>
                            <View style={styles.detailItemHeader}>
                              <MaterialCommunityIcons name="certificate-outline" size={16} color={colors.primary} />
                              <Text style={styles.detailLabel}>Certificates</Text>
                            </View>
                            <Text style={styles.detailValue}>{event.certificateMode === 'external' ? 'External handling' : 'In VeriTrack'}</Text>
                            <Text style={styles.metaText}>{event.certificateMode === 'external' ? 'Managed outside the app' : `${(event.certificateTemplate ?? 'classic').toUpperCase()} template`}</Text>
                          </View>
                        </View>
                      </View>
                      {event.description?.trim() ? (
                        <View style={styles.detailDescription}>
                          <Text style={styles.detailLabel}>Description</Text>
                          <Text style={styles.expandedInfoText}>{event.description}</Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.expandedSection}>
                      <View style={styles.actionRow}>
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => navigation.navigate('OrganizerEventDetails', { eventId: event.id, returnToEventCenter: true })}
                        >
                          <MaterialCommunityIcons name="cog-outline" size={18} color={colors.primary} />
                          <Text style={styles.actionText}>Manage event</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => handleDeleteEvent(event)}
                          disabled={deletingEventId === event.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${event.title}`}
                        >
                          <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                          <Text style={[styles.actionText, { color: colors.error }]}>
                            {deletingEventId === event.id ? 'Deleting…' : 'Delete event'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </>
                ) : null}
                </Card>
              </View>
            ))}
          </>
        )}
      </View>
    </ScrollView>
  );
};

export default AdminEventCenterScreen;

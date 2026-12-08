import React, { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Attendance, Event, EventResponse, isAdminRole, OrganizerStackParamList, VeriTrackUser } from '../../models/types';
import { getAllUsers, getUsersData } from '../../services/authService';
import { getEventAttendance, updateAttendanceReviewStatus } from '../../services/attendanceService';
import {
  AttendanceListFilterKey,
  AttendanceListRow,
  buildAttendanceCsvFromRows,
  buildCombinedAttendanceRows,
  getAttendanceRowSections,
  getAttendanceRowUserId,
  isEventFreeElectiveTargeted,
  UNASSIGNED_SECTION_KEY,
} from '../../services/attendanceCsvService';
import { PROFESSOR_EMAIL_REGEX, sendCsvCopyToProfessor } from '../../services/csvEmailService';
import { getNormalizedSections } from '../../services/eventAudienceService';
import { getEventResponses } from '../../services/eventResponseService';
import { getEvent } from '../../services/eventService';
import { downloadTextFile } from '../../utils/webDownload';

type Props = NativeStackScreenProps<OrganizerStackParamList, 'AttendanceList'>;
type FilterKey = AttendanceListFilterKey;

const AttendanceListScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const { eventId } = route.params;
  const [event, setEvent] = useState<Event | null>(null);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [eventResponses, setEventResponses] = useState<EventResponse[]>([]);
  const [attendeeProfiles, setAttendeeProfiles] = useState<Record<string, VeriTrackUser>>({});
  const [allAttendees, setAllAttendees] = useState<VeriTrackUser[]>([]);
  const [professorOptions, setProfessorOptions] = useState<VeriTrackUser[]>([]);
  const [recipientProfessorEmail, setRecipientProfessorEmail] = useState('');
  const [recipientProfessorName, setRecipientProfessorName] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedSection, setSelectedSection] = useState<string>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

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
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.22)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.lg,
    },
    backButtonText: {
      ...typography.label,
      color: '#fff',
    },
    title: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    controls: { padding: spacing.lg, gap: spacing.md },
    filterRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
    sectionFilterGroup: { gap: spacing.xs },
    sectionFilterLabel: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    sectionChip: {
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.md,
      alignItems: 'center',
    },
    sectionChipActive: { backgroundColor: colors.secondary, borderColor: colors.secondary },
    sectionChipText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    sectionChipTextActive: { color: '#fff' },
    filterChip: {
      flexGrow: 1,
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      alignItems: 'center',
    },
    filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    filterChipText: { ...typography.label, color: colors.textMuted },
    filterChipTextActive: { color: '#fff' },
    exportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    exportButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      alignSelf: 'flex-start',
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    exportButtonPrimary: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    exportButtonText: { ...typography.label, color: colors.primary },
    exportButtonPrimaryText: { ...typography.label, color: '#fff' },
    recipientCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      gap: spacing.xs,
    },
    recipientInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      color: colors.text,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      ...typography.body,
    },
    listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing['3xl'] },
    personCard: { gap: spacing.sm },
    personHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
    personName: { ...typography.bodyStrong },
    personMeta: { ...typography.caption },
    typeChip: {
      backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    typeChipText: { ...typography.caption, color: colors.success, fontWeight: '700' },
    remoteChip: { backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.18)' : '#FEF3C7' },
    remoteChipText: { color: colors.warning },
    groupChip: { backgroundColor: mode === 'dark' ? 'rgba(59,130,246,0.18)' : '#DBEAFE' },
    groupChipText: { color: colors.primary },
    excuseChip: { backgroundColor: mode === 'dark' ? 'rgba(168,85,247,0.2)' : '#F3E8FF' },
    excuseChipText: { color: '#7C3AED' },
    absentChip: { backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.18)' : '#FEE2E2' },
    absentChipText: { color: colors.error },
    swipeActionApprove: {
      justifyContent: 'center',
      alignItems: 'flex-start',
      backgroundColor: colors.success,
      borderRadius: radius.lg,
      marginBottom: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    swipeActionReject: {
      justifyContent: 'center',
      alignItems: 'flex-end',
      backgroundColor: colors.error,
      borderRadius: radius.lg,
      marginBottom: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    swipeActionText: { ...typography.label, color: '#fff' },
    thumbnail: { width: 80, height: 80, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
    thumbnailButton: { alignSelf: 'flex-start' },
    emptyState: { alignItems: 'center', paddingVertical: spacing['3xl'] },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body, textAlign: 'center' },
  });

  useEffect(() => {
    void (async () => {
      const [eventData, attendanceData, responseData, directoryUsers] = await Promise.all([
        getEvent(eventId),
        getEventAttendance(eventId),
        getEventResponses(eventId),
        getAllUsers().catch(() => [] as VeriTrackUser[]),
      ]);
      setEvent(eventData);
      setAttendance(attendanceData);
      const excuseResponses = responseData.filter((item) => item.status === 'declined' && Boolean(item.excuseNote?.trim()));
      setEventResponses(excuseResponses);
      setAllAttendees(directoryUsers.filter((user) => user.role === 'attendee'));
      const eligibleProfessors = directoryUsers
        .filter((user) => isAdminRole(user.role) || user.role === 'organizer')
        .sort((a, b) => (a.displayName || a.email).localeCompare(b.displayName || b.email));
      setProfessorOptions(eligibleProfessors);

      const profileMap = directoryUsers.reduce<Record<string, VeriTrackUser>>((acc, user) => {
        acc[user.uid] = user;
        return acc;
      }, {});
      const organizerProfile = eventData?.organizerId ? profileMap[eventData.organizerId] : undefined;
      setRecipientProfessorEmail(eventData?.professorEmail || organizerProfile?.email || '');
      setRecipientProfessorName(eventData?.professorName || organizerProfile?.displayName || eventData?.organizerName || '');
      const missingUserIds = Array.from(
        new Set([
          ...attendanceData.map((item) => item.userId),
          ...excuseResponses.map((item) => item.userId),
        ])
      ).filter((uid) => uid && !profileMap[uid]);
      const extraProfiles = missingUserIds.length > 0 ? await getUsersData(missingUserIds) : {};
      setAttendeeProfiles({ ...profileMap, ...extraProfiles });
    })();
  }, [eventId]);

  const rows = useMemo<AttendanceListRow[]>(
    () =>
      buildCombinedAttendanceRows({
        event,
        attendance,
        excuseResponses: eventResponses,
        attendeeProfiles,
        allAttendees,
      }),
    [allAttendees, attendance, attendeeProfiles, event, eventResponses]
  );

  const getRowUserId = getAttendanceRowUserId;
  const isFreeElectiveEvent = isEventFreeElectiveTargeted(event);

  const getRowSections = (item: AttendanceListRow) =>
    getAttendanceRowSections(item, attendeeProfiles, isFreeElectiveEvent);

  const sectionOptions = useMemo(
    () =>
      getNormalizedSections([
        ...(event?.visibleToSections ?? []),
        ...rows.flatMap((item) => getAttendanceRowSections(item, attendeeProfiles, isFreeElectiveEvent)),
      ]),
    [attendeeProfiles, event?.visibleToSections, isFreeElectiveEvent, rows]
  );

  const hasUnassignedSectionRows = useMemo(
    () => rows.some((item) => getAttendanceRowSections(item, attendeeProfiles, isFreeElectiveEvent).length === 0),
    [attendeeProfiles, isFreeElectiveEvent, rows]
  );

  const filteredRows = useMemo(() => {
    return rows.filter((item) => {
      const matchesType =
        filter === 'all'
        || (filter === 'excuse'
          ? item.kind === 'excuse'
          : filter === 'absent'
            ? item.kind === 'absent'
            : item.kind === 'attendance' && item.attendance.type === filter);

      if (!matchesType) {
        return false;
      }

      if (selectedSection === 'all') {
        return true;
      }

      const rowSections = getRowSections(item);
      if (selectedSection === UNASSIGNED_SECTION_KEY) {
        return rowSections.length === 0;
      }

      return rowSections.includes(selectedSection);
    });
  }, [attendeeProfiles, filter, isFreeElectiveEvent, rows, selectedSection]);

  const handleReviewUpdate = async (record: Attendance, status: 'approved' | 'rejected') => {
    if (!userProfile?.uid) {
      Alert.alert('Unavailable', 'Please sign in again to review remote attendance.');
      return;
    }

    try {
      setUpdatingId(record.id);
      await updateAttendanceReviewStatus(record.id, status, userProfile.uid, userProfile.displayName);
      setAttendance(await getEventAttendance(eventId));
    } catch (error) {
      console.error(error);
      Alert.alert('Update failed', 'We could not update the review status right now.');
    } finally {
      setUpdatingId(null);
    }
  };

  const buildAttendanceCsvPayload = () =>
    buildAttendanceCsvFromRows({
      eventId,
      rows: filteredRows,
      attendeeProfiles,
      selectedSection,
    });

  const exportCsv = async () => {
    if (!filteredRows.length) {
      Alert.alert(
        'Nothing to export',
        selectedSection === 'all'
          ? 'There are no attendance or excuse records for this event yet.'
          : `There are no matching attendance or excuse records for section ${selectedSection === '__unassigned__' ? 'Unassigned' : selectedSection}.`
      );
      return;
    }

    const { fileName, csv } = buildAttendanceCsvPayload();
    downloadTextFile(fileName, csv, 'text/csv;charset=utf-8');
  };

  const sendCsvToProfessor = async () => {
    if (!filteredRows.length) {
      Alert.alert(
        'Nothing to export',
        selectedSection === 'all'
          ? 'There are no attendance, excuse, or absent records for this event yet.'
          : `There are no matching records for section ${selectedSection === '__unassigned__' ? 'Unassigned' : selectedSection}.`
      );
      return;
    }

    const targetEmail = recipientProfessorEmail.trim().toLowerCase();
    if (!targetEmail || !PROFESSOR_EMAIL_REGEX.test(targetEmail)) {
      Alert.alert('Professor email required', 'Enter or select a valid professor email before sending the CSV copy.');
      return;
    }

    try {
      setSendingEmail(true);
      const { fileName, csv, summaryLines } = buildAttendanceCsvPayload();
      const result = await sendCsvCopyToProfessor({
        fileName,
        csvContent: csv,
        professorEmail: targetEmail,
        professorName: recipientProfessorName,
        eventTitle: event?.title ?? 'VeriTrack Event',
        reportTitle: selectedSection === 'all'
          ? 'Attendance Results'
          : `Attendance Results (${selectedSection === '__unassigned__' ? 'No Section' : selectedSection})`,
        summaryLines,
      });

      Alert.alert(
        result.deliveryMethod === 'cloud-function' ? 'CSV emailed to professor' : 'CSV downloaded for email',
        result.deliveryMethod === 'cloud-function'
          ? `Exported ${fileName} and sent a copy to ${result.recipientEmail}.`
          : `Downloaded ${fileName} and opened your email app addressed to ${result.recipientEmail}. Attach the downloaded CSV file and press Send.`
      );
    } catch (error) {
      console.error(error);
      Alert.alert(
        'Unable to send CSV',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Could not prepare the professor email right now.'
      );
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Attendance List</Text>
        <Text style={styles.title}>{event?.title ?? 'Event attendance'}</Text>
        <Text style={styles.subtitle}>Present scans, remote requests, excuse forms, and absent target-audience students all appear here.</Text>
      </View>

      <View style={styles.controls}>
        <View style={styles.filterRow}>
          {(['all', 'on-site', 'remote', 'excuse', 'absent'] as FilterKey[]).map((key) => (
            <TouchableOpacity key={key} style={[styles.filterChip, filter === key && styles.filterChipActive]} onPress={() => setFilter(key)}>
              <Text style={[styles.filterChipText, filter === key && styles.filterChipTextActive]}>
                {key === 'all'
                  ? 'All'
                  : key === 'on-site'
                    ? 'On-Site'
                    : key === 'remote'
                      ? 'Remote'
                      : key === 'excuse'
                        ? 'Excuse'
                        : 'Absent'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {(sectionOptions.length > 0 || hasUnassignedSectionRows) ? (
          <View style={styles.sectionFilterGroup}>
            <Text style={styles.sectionFilterLabel}>Filter by Section (also applies to CSV export)</Text>
            <View style={styles.filterRow}>
              <TouchableOpacity
                style={[styles.sectionChip, selectedSection === 'all' && styles.sectionChipActive]}
                onPress={() => setSelectedSection('all')}
              >
                <Text style={[styles.sectionChipText, selectedSection === 'all' && styles.sectionChipTextActive]}>
                  All Sections
                </Text>
              </TouchableOpacity>
              {sectionOptions.map((section) => {
                const isActive = selectedSection === section;
                return (
                  <TouchableOpacity
                    key={section}
                    style={[styles.sectionChip, isActive && styles.sectionChipActive]}
                    onPress={() => setSelectedSection(section)}
                  >
                    <Text style={[styles.sectionChipText, isActive && styles.sectionChipTextActive]}>
                      {section}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {hasUnassignedSectionRows ? (
                <TouchableOpacity
                  style={[styles.sectionChip, selectedSection === '__unassigned__' && styles.sectionChipActive]}
                  onPress={() => setSelectedSection('__unassigned__')}
                >
                  <Text style={[styles.sectionChipText, selectedSection === '__unassigned__' && styles.sectionChipTextActive]}>
                    No Section
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={styles.recipientCard}>
          <Text style={styles.sectionFilterLabel}>Professor CSV Recipient</Text>
          {professorOptions.length > 0 ? (
            <View style={styles.filterRow}>
              {professorOptions.map((professor) => {
                const isSelected =
                  recipientProfessorEmail.trim().toLowerCase() === professor.email.trim().toLowerCase();
                return (
                  <TouchableOpacity
                    key={professor.uid}
                    style={[styles.sectionChip, isSelected && styles.sectionChipActive]}
                    onPress={() => {
                      setRecipientProfessorEmail(professor.email);
                      setRecipientProfessorName(professor.displayName || professor.email);
                    }}
                  >
                    <Text style={[styles.sectionChipText, isSelected && styles.sectionChipTextActive]}>
                      {professor.displayName || professor.email}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
          <TextInput
            style={styles.recipientInput}
            placeholder="professor@neu.edu.ph"
            placeholderTextColor={colors.textMuted}
            value={recipientProfessorEmail}
            onChangeText={setRecipientProfessorEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />
        </View>

        <View style={styles.exportRow}>
          <TouchableOpacity style={styles.exportButton} onPress={exportCsv}>
            <MaterialCommunityIcons name="download-outline" size={18} color={colors.primary} />
            <Text style={styles.exportButtonText}>
              {selectedSection === 'all'
                ? 'Export CSV (All Sections)'
                : selectedSection === '__unassigned__'
                  ? 'Export CSV (No Section)'
                  : `Export CSV (${selectedSection})`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.exportButton, styles.exportButtonPrimary]}
            onPress={() => void sendCsvToProfessor()}
            disabled={sendingEmail}
          >
            <MaterialCommunityIcons name="email-fast-outline" size={18} color="#fff" />
            <Text style={styles.exportButtonPrimaryText}>
              {sendingEmail ? 'Preparing...' : 'Send CSV to Professor'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={filteredRows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
            <Card style={styles.personCard}>
              <View style={styles.personHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.personName}>
                    {item.kind === 'attendance'
                      ? item.attendance.userName
                      : item.kind === 'excuse'
                        ? item.attendeeName
                        : item.attendee.displayName || 'Unknown attendee'}
                  </Text>
                  <Text style={styles.personMeta}>
                    {item.kind === 'attendance'
                      ? (item.attendance.userEmail || 'No email on record')
                      : item.kind === 'excuse'
                        ? item.attendeeEmail
                        : (item.attendee.email || 'No email on record')}
                  </Text>
                  {(() => {
                    const profile = item.kind === 'absent' ? item.attendee : attendeeProfiles[getRowUserId(item)];
                    const metaParts = [
                      profile?.freeElectiveYear || profile?.year,
                      profile?.freeElectiveSection
                        ? `Free Elective: ${profile.freeElectiveSection}`
                        : profile?.section
                          ? `Section: ${profile.section}`
                          : undefined,
                    ].filter(Boolean);

                    return metaParts.length > 0 ? (
                      <Text style={styles.personMeta}>{metaParts.join(' • ')}</Text>
                    ) : null;
                  })()}
                </View>
                <View
                  style={[
                    styles.typeChip,
                    item.kind === 'attendance' && item.attendance.type === 'remote' && styles.remoteChip,
                    item.kind === 'excuse' && styles.excuseChip,
                    item.kind === 'absent' && styles.absentChip,
                  ]}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      item.kind === 'attendance' && item.attendance.type === 'remote' && styles.remoteChipText,
                      item.kind === 'excuse' && styles.excuseChipText,
                      item.kind === 'absent' && styles.absentChipText,
                    ]}
                  >
                    {item.kind === 'attendance'
                      ? item.attendance.type.toUpperCase()
                      : item.kind === 'excuse'
                        ? 'EXCUSE'
                        : 'ABSENT'}
                  </Text>
                </View>
              </View>
              {item.kind === 'attendance' ? (
                <>
                  <Text style={styles.personMeta}>
                    {item.attendance.checkpointName ? `Checkpoint: ${item.attendance.checkpointName}` : 'General event attendance'}
                  </Text>
                  <Text style={styles.personMeta}>
                    {updatingId === item.attendance.id ? 'Saving review...' : `Recorded ${format(item.attendance.scannedAt, 'PPP p')}`}
                  </Text>
                  {item.attendance.recordedByName ? (
                    <Text style={styles.personMeta}>Recorded by: {item.attendance.recordedByName}</Text>
                  ) : null}
                  {item.attendance.photoProofUrl ? (
                    <TouchableOpacity style={styles.thumbnailButton} onPress={() => Linking.openURL(item.attendance.photoProofUrl!)}>
                      <Image source={{ uri: item.attendance.photoProofUrl }} style={styles.thumbnail} />
                    </TouchableOpacity>
                  ) : null}
                  {item.attendance.evaluationResponses?.map((response) => (
                    <Text key={`${item.attendance.id}-${response.question}`} style={styles.personMeta}>
                      {response.question}: {response.answer || 'No response'}
                    </Text>
                  ))}
                  {item.attendance.type === 'remote' && item.attendance.reviewStatus === 'pending' ? (
                    <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                      <TouchableOpacity
                        style={[styles.typeChip, { backgroundColor: '#DCFCE7' }]}
                        disabled={updatingId === item.attendance.id}
                        onPress={() => void handleReviewUpdate(item.attendance, 'approved')}
                      >
                        <Text style={[styles.typeChipText, { color: '#166534' }]}>Approve</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.typeChip, { backgroundColor: '#FEE2E2' }]}
                        disabled={updatingId === item.attendance.id}
                        onPress={() => void handleReviewUpdate(item.attendance, 'rejected')}
                      >
                        <Text style={[styles.typeChipText, { color: '#991B1B' }]}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </>
              ) : item.kind === 'excuse' ? (
                <>
                  <Text style={styles.personMeta}>
                    Submitted excuse form {format(item.response.excuseSubmittedAt ?? item.response.updatedAt, 'PPP p')}
                  </Text>
                  <Text style={styles.personMeta}>{item.response.excuseNote}</Text>
                  {item.response.excusePhotoUrl ? (
                    <TouchableOpacity style={styles.thumbnailButton} onPress={() => Linking.openURL(item.response.excusePhotoUrl!)}>
                      <Image source={{ uri: item.response.excusePhotoUrl }} style={styles.thumbnail} />
                    </TouchableOpacity>
                  ) : null}
                </>
              ) : (
                <Text style={styles.personMeta}>
                  Eligible attendee with no attendance scan or excuse submission for this event.
                </Text>
              )}
            </Card>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No matching records</Text>
            <Text style={styles.emptyCopy}>Attendance records and excuse forms will appear here once participants respond.</Text>
          </View>
        }
      />
    </View>
  );
};

export default AttendanceListScreen;

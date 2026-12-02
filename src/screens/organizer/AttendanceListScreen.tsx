import React, { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Attendance, Event, EventResponse, OrganizerStackParamList, VeriTrackUser } from '../../models/types';
import { getUsersData } from '../../services/authService';
import { getEventAttendance, updateAttendanceReviewStatus } from '../../services/attendanceService';
import { getEventResponses } from '../../services/eventResponseService';
import { getEvent } from '../../services/eventService';
import { checkDailyLimit } from '../../services/firebaseQuotaService';
import { downloadTextFile } from '../../utils/webDownload';

type Props = NativeStackScreenProps<OrganizerStackParamList, 'AttendanceList'>;
type FilterKey = 'all' | 'on-site' | 'remote' | 'excuse';
type AttendanceListRow =
  | { id: string; kind: 'attendance'; attendance: Attendance }
  | {
      id: string;
      kind: 'excuse';
      response: EventResponse;
      attendeeName: string;
      attendeeEmail: string;
    };

const AttendanceListScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const { eventId } = route.params;
  const [event, setEvent] = useState<Event | null>(null);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [eventResponses, setEventResponses] = useState<EventResponse[]>([]);
  const [attendeeProfiles, setAttendeeProfiles] = useState<Record<string, VeriTrackUser>>({});
  const [filter, setFilter] = useState<FilterKey>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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
    exportButtonText: { ...typography.label, color: colors.primary },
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
      const [eventData, attendanceData, responseData] = await Promise.all([
        getEvent(eventId),
        getEventAttendance(eventId),
        getEventResponses(eventId),
      ]);
      setEvent(eventData);
      setAttendance(attendanceData);
      const excuseResponses = responseData.filter((item) => item.status === 'declined' && Boolean(item.excuseNote?.trim()));
      setEventResponses(excuseResponses);
      setAttendeeProfiles(
        await getUsersData([
          ...attendanceData.map((item) => item.userId),
          ...excuseResponses.map((item) => item.userId),
        ])
      );
    })();
  }, [eventId]);

  const rows = useMemo<AttendanceListRow[]>(() => {
    const attendanceRows: AttendanceListRow[] = attendance.map((item) => ({
      id: item.id,
      kind: 'attendance',
      attendance: item,
    }));
    const excuseRows: AttendanceListRow[] = eventResponses.map((item) => ({
      id: `excuse-${item.id}`,
      kind: 'excuse',
      response: item,
      attendeeName: attendeeProfiles[item.userId]?.displayName ?? 'Unknown attendee',
      attendeeEmail: attendeeProfiles[item.userId]?.email ?? 'No email on record',
    }));

    return [...attendanceRows, ...excuseRows].sort((a, b) => {
      const aTime = a.kind === 'attendance'
        ? a.attendance.scannedAt.getTime()
        : (a.response.excuseSubmittedAt ?? a.response.updatedAt).getTime();
      const bTime = b.kind === 'attendance'
        ? b.attendance.scannedAt.getTime()
        : (b.response.excuseSubmittedAt ?? b.response.updatedAt).getTime();
      return bTime - aTime;
    });
  }, [attendance, attendeeProfiles, eventResponses]);

  const filteredRows = useMemo(() => {
    if (filter === 'all') return rows;
    if (filter === 'excuse') {
      return rows.filter((item) => item.kind === 'excuse');
    }

    return rows.filter((item) => item.kind === 'attendance' && item.attendance.type === filter);
  }, [filter, rows]);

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

  const exportCsv = async () => {
    if (!rows.length) {
      Alert.alert('Nothing to export', 'There are no attendance or excuse records for this event yet.');
      return;
    }

    const quota = await checkDailyLimit('report_export', 3);
    if (!quota.allowed) {
      Alert.alert('Export unavailable', 'Daily report/export limit reached. Please try again after the Firebase daily quota resets.');
      return;
    }

    const header = 'Name,Email,Record Type,Attendance Type,Checkpoint,Recorded At,Sync Status,Photo URL,Excuse Reason';
    const csvRows = rows.map((item) => {
      const values = item.kind === 'attendance'
        ? [
            item.attendance.userName,
            item.attendance.userEmail,
            'attendance',
            item.attendance.type,
            item.attendance.checkpointName ?? 'General',
            format(item.attendance.scannedAt, 'yyyy-MM-dd HH:mm:ss'),
            item.attendance.syncStatus ?? 'synced',
            item.attendance.photoProofUrl ?? '',
            '',
          ]
        : [
            item.attendeeName,
            item.attendeeEmail,
            'excuse-form',
            'declined',
            'N/A',
            format(item.response.excuseSubmittedAt ?? item.response.updatedAt, 'yyyy-MM-dd HH:mm:ss'),
            'n/a',
            item.response.excusePhotoUrl ?? '',
            item.response.excuseNote ?? '',
          ];

      return values.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',');
    });

    const csv = ['\ufeff' + header, ...csvRows].join('\n');
    downloadTextFile(`veritrack-attendance-${eventId}.csv`, csv, 'text/csv;charset=utf-8');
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
        <Text style={styles.subtitle}>On-site scans, remote requests, and proof photos all appear here.</Text>
      </View>

      <View style={styles.controls}>
        <View style={styles.filterRow}>
          {(['all', 'on-site', 'remote', 'excuse'] as FilterKey[]).map((key) => (
            <TouchableOpacity key={key} style={[styles.filterChip, filter === key && styles.filterChipActive]} onPress={() => setFilter(key)}>
              <Text style={[styles.filterChipText, filter === key && styles.filterChipTextActive]}>
                {key === 'all'
                  ? 'All'
                  : key === 'on-site'
                    ? 'On-Site'
                    : key === 'remote'
                      ? 'Remote'
                      : 'Excuse'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={styles.exportButton} onPress={exportCsv}>
          <MaterialCommunityIcons name="download-outline" size={18} color={colors.primary} />
          <Text style={styles.exportButtonText}>Export CSV</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={filteredRows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
            <Card style={styles.personCard}>
              <View style={styles.personHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.personName}>{item.kind === 'attendance' ? item.attendance.userName : item.attendeeName}</Text>
                  <Text style={styles.personMeta}>
                    {item.kind === 'attendance' ? (item.attendance.userEmail || 'No email on record') : item.attendeeEmail}
                  </Text>
                </View>
                <View
                  style={[
                    styles.typeChip,
                    item.kind === 'attendance' && item.attendance.type === 'remote' && styles.remoteChip,
                    item.kind === 'excuse' && styles.excuseChip,
                  ]}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      item.kind === 'attendance' && item.attendance.type === 'remote' && styles.remoteChipText,
                      item.kind === 'excuse' && styles.excuseChipText,
                    ]}
                  >
                    {item.kind === 'attendance' ? item.attendance.type.toUpperCase() : 'EXCUSE'}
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
              ) : (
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

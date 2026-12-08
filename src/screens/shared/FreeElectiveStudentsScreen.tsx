import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import {
  FreeElectiveMasterListConfig,
  FreeElectiveMasterListEntry,
  isAdminRole,
  VeriTrackUser,
} from '../../models/types';
import { subscribeToFreeElectiveStudents } from '../../services/authService';
import {
  DEFAULT_FREE_ELECTIVE_MASTER_LIST,
  FREE_ELECTIVE_CSV_SAMPLE,
  parseFreeElectiveMasterListCsv,
  saveFreeElectiveMasterList,
  subscribeToFreeElectiveMasterList,
  syncAttendeeAccountsWithMasterList,
} from '../../services/freeElectiveMasterListService';
import { downloadTextFile } from '../../utils/webDownload';

type MatchFilterKey = 'all' | 'active' | 'pending';
type MaterialCommunityIconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const FreeElectiveStudentsScreen: React.FC = () => {
  const { mode, colors, radius, spacing, typography } = useAppTheme();
  const { userProfile } = useAuth();
  const navigation = useNavigation();
  const hasAccess = useOrganizerAccess('organizer');
  const isAdmin = isAdminRole(userProfile?.role);

  const [masterList, setMasterList] = useState<FreeElectiveMasterListConfig>(DEFAULT_FREE_ELECTIVE_MASTER_LIST);
  const [matchedUsers, setMatchedUsers] = useState<VeriTrackUser[]>([]);
  const [masterListLoaded, setMasterListLoaded] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [syncingAccounts, setSyncingAccounts] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchFilter, setMatchFilter] = useState<MatchFilterKey>('all');
  const [selectedSection, setSelectedSection] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [toast, setToast] = useState<{
    title: string;
    message: string;
    variant: 'success' | 'error';
  } | null>(null);

  const toastOpacity = React.useRef(new Animated.Value(0)).current;
  const toastTranslateY = React.useRef(new Animated.Value(-18)).current;
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (title: string, message: string, variant: 'success' | 'error') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    setToast({ title, message, variant });
    toastOpacity.setValue(0);
    toastTranslateY.setValue(-18);

    Animated.parallel([
      Animated.timing(toastOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(toastTranslateY, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    toastTimerRef.current = setTimeout(() => {
      Animated.parallel([
        Animated.timing(toastOpacity, {
          toValue: 0,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(toastTranslateY, {
          toValue: -18,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setToast(null);
      });
    }, 3000);
  };

  useEffect(() => () => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!hasAccess) {
      return undefined;
    }

    const unsubscribeMasterList = subscribeToFreeElectiveMasterList(
      (config) => {
        setMasterList(config);
        setMasterListLoaded(true);
        setLoadError(null);
      },
      (error) => {
        console.error(error);
        setLoadError(error.message);
        setMasterListLoaded(true);
      }
    );

    const unsubscribeUsers = subscribeToFreeElectiveStudents(
      (users) => {
        setMatchedUsers(users);
        setUsersLoaded(true);
      },
      (error) => {
        console.error(error);
        setUsersLoaded(true);
      }
    );

    return () => {
      unsubscribeMasterList();
      unsubscribeUsers();
    };
  }, [hasAccess]);

  const matchedUserByEmail = useMemo(() => {
    const map = new Map<string, VeriTrackUser>();
    matchedUsers.forEach((student) => {
      const normalized = student.email?.trim().toLowerCase();
      if (normalized) {
        map.set(normalized, student);
      }
    });
    return map;
  }, [matchedUsers]);

  const enrichedEntries = useMemo(
    () =>
      masterList.entries.map((entry) => ({
        entry,
        matchedUser: matchedUserByEmail.get(entry.email.toLowerCase()) ?? null,
      })),
    [masterList.entries, matchedUserByEmail]
  );

  const counts = useMemo(() => {
    const active = enrichedEntries.filter((item) => Boolean(item.matchedUser)).length;
    return {
      all: enrichedEntries.length,
      active,
      pending: enrichedEntries.length - active,
    };
  }, [enrichedEntries]);

  const filteredEntries = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return enrichedEntries.filter(({ entry, matchedUser }) => {
      const isAccountActive = Boolean(matchedUser);
      const matchesStatus =
        matchFilter === 'all'
        || (matchFilter === 'active' && isAccountActive)
        || (matchFilter === 'pending' && !isAccountActive);
      const matchesSection = selectedSection === 'all' || entry.section === selectedSection;
      const matchesYear = selectedYear === 'all' || entry.year === selectedYear;
      const matchesQuery =
        !normalizedQuery
        || [
          entry.name,
          entry.email,
          entry.section,
          entry.year,
          matchedUser?.displayName,
          matchedUser?.course,
          matchedUser?.department,
        ].some((value) => value?.toLowerCase().includes(normalizedQuery));

      return matchesStatus && matchesSection && matchesYear && matchesQuery;
    });
  }, [enrichedEntries, matchFilter, searchQuery, selectedSection, selectedYear]);

  const readPickedCsvText = async (asset: DocumentPicker.DocumentPickerAsset): Promise<string> => {
    const webFile = (asset as DocumentPicker.DocumentPickerAsset & { file?: File }).file;
    if (webFile && typeof webFile.text === 'function') {
      return await webFile.text();
    }

    const response = await fetch(asset.uri);
    return await response.text();
  };

  const handleUploadCsv = async () => {
    if (!isAdmin || !userProfile?.uid) {
      Alert.alert('Admin only', 'Only administrators can upload or update the Free Elective CSV master list.');
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/csv', 'application/vnd.ms-excel', '.csv'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const asset = result.assets[0];
      const fileName = asset.name || 'free-elective-master-list.csv';
      if (!fileName.toLowerCase().endsWith('.csv') && !asset.mimeType?.toLowerCase().includes('csv')) {
        Alert.alert('Invalid file', 'Please select a .csv file containing the Free Elective master list.');
        return;
      }

      setUploadingCsv(true);
      const csvText = await readPickedCsvText(asset);
      const parsed = parseFreeElectiveMasterListCsv(csvText);

      const { syncSummary } = await saveFreeElectiveMasterList({
        entries: parsed.entries,
        fileName,
        uploadedBy: userProfile.uid,
        uploadedByName: userProfile.displayName || userProfile.email || 'Admin',
      });

      const detailsParts = [
        `Loaded ${parsed.entries.length} student${parsed.entries.length === 1 ? '' : 's'} across ${parsed.sections.length} section${parsed.sections.length === 1 ? '' : 's'}.`,
      ];
      if (syncSummary.matchedUsersUpdated > 0) {
        detailsParts.push(`${syncSummary.matchedUsersUpdated} existing account${syncSummary.matchedUsersUpdated === 1 ? '' : 's'} verified automatically.`);
      }
      if (syncSummary.unmatchedUsersCleared > 0) {
        detailsParts.push(`${syncSummary.unmatchedUsersCleared} unlisted account${syncSummary.unmatchedUsersCleared === 1 ? '' : 's'} reset.`);
      }
      if (parsed.skippedRows > 0) {
        detailsParts.push(`${parsed.skippedRows} incomplete row${parsed.skippedRows === 1 ? '' : 's'} skipped.`);
      }

      setSelectedSection('all');
      setSelectedYear('all');
      showToast('Master list updated', detailsParts.join(' '), 'success');
    } catch (error) {
      console.error('CSV master list upload failed:', error);
      Alert.alert(
        'Upload failed',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'We could not read or save that CSV master list.'
      );
    } finally {
      setUploadingCsv(false);
    }
  };

  const handleDownloadSampleCsv = () => {
    downloadTextFile('free-elective-master-list-sample.csv', FREE_ELECTIVE_CSV_SAMPLE, 'text/csv;charset=utf-8');
    showToast('Sample CSV downloaded', 'Columns: email, name, year, section.', 'success');
  };

  const handleResyncAccounts = async () => {
    if (!isAdmin) {
      return;
    }

    try {
      setSyncingAccounts(true);
      const summary = await syncAttendeeAccountsWithMasterList(masterList.entries);
      showToast(
        'Accounts synced',
        `Updated ${summary.matchedUsersUpdated} matched account${summary.matchedUsersUpdated === 1 ? '' : 's'}; reset ${summary.unmatchedUsersCleared} unlisted account${summary.unmatchedUsersCleared === 1 ? '' : 's'}.`,
        'success'
      );
    } catch (error) {
      console.error(error);
      showToast(
        'Sync failed',
        error instanceof Error && error.message.trim() ? error.message : 'Unable to sync accounts right now.',
        'error'
      );
    } finally {
      setSyncingAccounts(false);
    }
  };

  const handleRemoveEntry = (entry: FreeElectiveMasterListEntry) => {
    if (!isAdmin || !userProfile?.uid) {
      return;
    }

    Alert.alert(
      'Remove student from master list',
      `Remove ${entry.name} (${entry.email}) from ${entry.section}? Their Free Elective access will be revoked until added back in a CSV upload.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                setRemovingEmail(entry.email);
                const nextEntries = masterList.entries.filter((item) => item.email !== entry.email);
                await saveFreeElectiveMasterList({
                  entries: nextEntries,
                  fileName: masterList.fileName,
                  uploadedBy: userProfile.uid,
                  uploadedByName: userProfile.displayName || userProfile.email || 'Admin',
                });
                showToast('Student removed', `${entry.email} was removed from the Free Elective master list.`, 'success');
              } catch (error) {
                console.error(error);
                showToast(
                  'Remove failed',
                  error instanceof Error && error.message.trim() ? error.message : 'Could not update the master list.',
                  'error'
                );
              } finally {
                setRemovingEmail(null);
              }
            })();
          },
        },
      ]
    );
  };

  const handleClearMasterList = () => {
    if (!isAdmin || !userProfile?.uid || masterList.entries.length === 0) {
      return;
    }

    Alert.alert(
      'Clear Free Elective master list',
      `Remove all ${masterList.entries.length} students from the master list and reset all attendee Free Elective access?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                setUploadingCsv(true);
                await saveFreeElectiveMasterList({
                  entries: [],
                  fileName: '',
                  uploadedBy: userProfile.uid,
                  uploadedByName: userProfile.displayName || userProfile.email || 'Admin',
                });
                setSelectedSection('all');
                setSelectedYear('all');
                showToast('Master list cleared', 'All master list entries were cleared.', 'success');
              } catch (error) {
                console.error(error);
                showToast(
                  'Clear failed',
                  error instanceof Error && error.message.trim() ? error.message : 'Could not clear the master list.',
                  'error'
                );
              } finally {
                setUploadingCsv(false);
              }
            })();
          },
        },
      ]
    );
  };

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    hero: {
      backgroundColor: colors.secondary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
      marginBottom: spacing.lg,
    },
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
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    heading: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subheading: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    statTile: {
      flexGrow: 1,
      flexBasis: '46%',
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      padding: spacing.md,
      gap: spacing.xs,
    },
    statLabel: { ...typography.caption, color: colors.textMuted },
    statValue: { ...typography.sectionTitle, color: colors.text },
    csvCard: { gap: spacing.md },
    csvHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    csvIcon: {
      width: 40,
      height: 40,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    csvTitle: { ...typography.bodyStrong, flex: 1 },
    csvCopy: { ...typography.body, color: colors.textMuted },
    csvMetaBox: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.xs,
    },
    csvMetaText: { ...typography.caption, color: colors.text },
    csvActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    csvActionButton: { flexGrow: 1 },
    searchCard: { gap: spacing.md },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    searchInput: {
      ...typography.body,
      flex: 1,
      minWidth: 0,
      fontSize: 16,
      color: colors.text,
      paddingVertical: 0,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
    },
    filterGroupLabel: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    filterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    filterChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    filterChipText: { ...typography.label, color: colors.textMuted },
    filterChipTextActive: { color: colors.primary },
    list: { gap: spacing.md },
    studentCard: { gap: spacing.md },
    studentHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
    studentNameWrap: { flex: 1, gap: spacing.xs },
    studentName: { ...typography.bodyStrong },
    studentMeta: { ...typography.caption, color: colors.textMuted },
    statusBadge: {
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      alignSelf: 'flex-start',
    },
    statusBadgeApproved: {
      backgroundColor: 'rgba(34,197,94,0.14)',
      borderColor: colors.success,
    },
    statusText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    statusTextApproved: { color: colors.success },
    detailBlock: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.xs,
    },
    detailText: { ...typography.caption, color: colors.text },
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
    actionButtonDisabled: { opacity: 0.55 },
    actionButtonText: { ...typography.label, color: colors.text },
    emptyCard: { gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body, color: colors.textMuted },
    errorCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.error,
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.14)' : '#FEF2F2',
      padding: spacing.md,
      gap: spacing.xs,
    },
    errorTitle: { ...typography.label, color: colors.error },
    errorCopy: { ...typography.caption, color: colors.text },
    toastWrap: { position: 'absolute', top: spacing.xl, left: spacing.lg, right: spacing.lg, zIndex: 20 },
    toastCard: { borderRadius: radius.lg, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
    toastCardSuccess: {
      backgroundColor: mode === 'dark' ? 'rgba(20, 83, 45, 0.96)' : '#ECFDF3',
      borderColor: colors.success,
    },
    toastCardError: {
      backgroundColor: mode === 'dark' ? 'rgba(127, 29, 29, 0.96)' : '#FEF2F2',
      borderColor: colors.error,
    },
    toastRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    toastTitle: { ...typography.label },
    toastTitleSuccess: { color: colors.success },
    toastTitleError: { color: colors.error },
    toastMessage: { ...typography.caption, color: colors.text, marginTop: 2 },
  });

  const filterItems: Array<{ key: MatchFilterKey; label: string; icon: MaterialCommunityIconName; count: number }> = [
    { key: 'all', label: 'All', icon: 'account-group-outline', count: counts.all },
    { key: 'active', label: 'Matched Accounts', icon: 'check-decagram-outline', count: counts.active },
    { key: 'pending', label: 'Pending Sign-Up', icon: 'clock-outline', count: counts.pending },
  ];

  if (!hasAccess || !masterListLoaded || !usersLoaded) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {toast ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          <Animated.View
            style={[
              styles.toastCard,
              toast.variant === 'success' ? styles.toastCardSuccess : styles.toastCardError,
              {
                opacity: toastOpacity,
                transform: [{ translateY: toastTranslateY }],
              },
            ]}
          >
            <View style={styles.toastRow}>
              <MaterialCommunityIcons
                name={toast.variant === 'success' ? 'check-circle-outline' : 'alert-circle-outline'}
                size={22}
                color={toast.variant === 'success' ? colors.success : colors.error}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.toastTitle,
                    toast.variant === 'success' ? styles.toastTitleSuccess : styles.toastTitleError,
                  ]}
                >
                  {toast.title}
                </Text>
                <Text style={styles.toastMessage}>{toast.message}</Text>
              </View>
            </View>
          </Animated.View>
        </View>
      ) : null}

      <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.eyebrow}>Free Elective Master List</Text>
          <Text style={styles.heading}>Free Elective sections &amp; students</Text>
          <Text style={styles.subheading}>
            {isAdmin
              ? 'Upload the CSV master list of Free Elective students. Newly registered and existing attendee accounts are matched automatically.'
              : 'View the Admin-uploaded Free Elective master list sections and years available for seminar audience targeting.'}
          </Text>
        </View>

        <View style={styles.body}>
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statLabel}>CSV Master List</Text>
              <Text style={styles.statValue}>{counts.all}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statLabel}>Matched Accounts</Text>
              <Text style={styles.statValue}>{counts.active}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statLabel}>Free Elective Sections</Text>
              <Text style={styles.statValue}>{masterList.sections.length}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statLabel}>Year Levels</Text>
              <Text style={styles.statValue}>{masterList.years.length}</Text>
            </View>
          </View>

          <Card style={styles.csvCard}>
            <View style={styles.csvHeaderRow}>
              <View style={styles.csvIcon}>
                <MaterialCommunityIcons name="file-delimited-outline" size={22} color={colors.primary} />
              </View>
              <Text style={styles.csvTitle}>
                {isAdmin ? 'Upload Free Elective Master List (CSV)' : 'Master List Summary'}
              </Text>
            </View>
            <Text style={styles.csvCopy}>
              Required CSV columns: <Text style={{ fontWeight: '700' }}>email, name, year, section</Text>. Any student whose email is in this list is verified automatically on signup or sync, and their Free Elective sections can be selected when creating or managing events.
            </Text>

            <View style={styles.csvMetaBox}>
              <Text style={styles.csvMetaText}>
                Current file: {masterList.fileName || 'No CSV uploaded yet'}
              </Text>
              <Text style={styles.csvMetaText}>
                Sections: {masterList.sections.length > 0 ? masterList.sections.join(', ') : 'None yet'}
              </Text>
              <Text style={styles.csvMetaText}>
                Years: {masterList.years.length > 0 ? masterList.years.join(', ') : 'None yet'}
              </Text>
              {masterList.uploadedAt ? (
                <Text style={styles.csvMetaText}>
                  Last updated: {masterList.uploadedAt.toLocaleString()}
                  {masterList.uploadedByName ? ` by ${masterList.uploadedByName}` : ''}
                </Text>
              ) : null}
            </View>

            {isAdmin ? (
              <View style={styles.csvActionsRow}>
                <CustomButton
                  title={masterList.entries.length > 0 ? 'Replace CSV Master List' : 'Upload CSV Master List'}
                  onPress={() => void handleUploadCsv()}
                  loading={uploadingCsv}
                  style={styles.csvActionButton}
                />
                <CustomButton
                  title="Download Sample CSV"
                  onPress={handleDownloadSampleCsv}
                  variant="secondary"
                  style={styles.csvActionButton}
                />
                {masterList.entries.length > 0 ? (
                  <>
                    <CustomButton
                      title="Re-sync Accounts"
                      onPress={() => void handleResyncAccounts()}
                      loading={syncingAccounts}
                      variant="secondary"
                      style={styles.csvActionButton}
                    />
                    <CustomButton
                      title="Clear Master List"
                      onPress={handleClearMasterList}
                      variant="danger"
                      disabled={uploadingCsv}
                      style={styles.csvActionButton}
                    />
                  </>
                ) : null}
              </View>
            ) : null}
          </Card>

          <Card style={styles.searchCard}>
            <View style={styles.searchWrap}>
              <MaterialCommunityIcons name="magnify" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search name, email, section, or year"
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {searchQuery.trim() ? (
                <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityLabel="Clear search" hitSlop={8}>
                  <MaterialCommunityIcons name="close-circle-outline" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.filterRow}>
              {filterItems.map((item) => {
                const active = matchFilter === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => setMatchFilter(item.key)}
                  >
                    <MaterialCommunityIcons name={item.icon} size={16} color={active ? colors.primary : colors.textMuted} />
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {item.label} ({item.count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {masterList.sections.length > 0 ? (
              <>
                <Text style={styles.filterGroupLabel}>Filter by Free Elective Section</Text>
                <View style={styles.filterRow}>
                  <TouchableOpacity
                    style={[styles.filterChip, selectedSection === 'all' && styles.filterChipActive]}
                    onPress={() => setSelectedSection('all')}
                  >
                    <Text style={[styles.filterChipText, selectedSection === 'all' && styles.filterChipTextActive]}>
                      All Sections
                    </Text>
                  </TouchableOpacity>
                  {masterList.sections.map((section) => {
                    const active = selectedSection === section;
                    return (
                      <TouchableOpacity
                        key={section}
                        style={[styles.filterChip, active && styles.filterChipActive]}
                        onPress={() => setSelectedSection(section)}
                      >
                        <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{section}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}

            {masterList.years.length > 0 ? (
              <>
                <Text style={styles.filterGroupLabel}>Filter by Year Level</Text>
                <View style={styles.filterRow}>
                  <TouchableOpacity
                    style={[styles.filterChip, selectedYear === 'all' && styles.filterChipActive]}
                    onPress={() => setSelectedYear('all')}
                  >
                    <Text style={[styles.filterChipText, selectedYear === 'all' && styles.filterChipTextActive]}>
                      All Years
                    </Text>
                  </TouchableOpacity>
                  {masterList.years.map((year) => {
                    const active = selectedYear === year;
                    return (
                      <TouchableOpacity
                        key={year}
                        style={[styles.filterChip, active && styles.filterChipActive]}
                        onPress={() => setSelectedYear(year)}
                      >
                        <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{year}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}
          </Card>

          {loadError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>Unable to load Free Elective master list</Text>
              <Text style={styles.errorCopy}>{loadError}</Text>
            </View>
          ) : null}

          <View style={styles.list}>
            {filteredEntries.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>
                  {masterList.entries.length === 0 ? 'No CSV master list uploaded yet' : 'No matching students'}
                </Text>
                <Text style={styles.emptyCopy}>
                  {masterList.entries.length === 0
                    ? isAdmin
                      ? 'Download the sample CSV or upload a CSV with columns (email, name, year, section) to populate your Free Elective sections.'
                      : 'Ask an administrator to upload the Free Elective CSV master list.'
                    : 'Adjust your search query or section/year filter to see more students.'}
                </Text>
              </Card>
            ) : (
              filteredEntries.map(({ entry, matchedUser }) => {
                const isAccountActive = Boolean(matchedUser);
                const isRemoving = removingEmail === entry.email;

                return (
                  <Card key={entry.email} style={styles.studentCard}>
                    <View style={styles.studentHeader}>
                      <View style={styles.studentNameWrap}>
                        <Text style={styles.studentName}>{matchedUser?.displayName || entry.name || 'Student'}</Text>
                        <Text style={styles.studentMeta}>{entry.email}</Text>
                      </View>
                      <View style={[styles.statusBadge, isAccountActive && styles.statusBadgeApproved]}>
                        <Text style={[styles.statusText, isAccountActive && styles.statusTextApproved]}>
                          {isAccountActive ? 'Account Active' : 'Pending Sign-Up'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.detailBlock}>
                      <Text style={styles.detailText}>Free Elective Section: {entry.section || 'Not set'}</Text>
                      <Text style={styles.detailText}>Year Level (CSV): {entry.year || 'Any year'}</Text>
                      {matchedUser ? (
                        <>
                          <Text style={styles.detailText}>Department: {matchedUser.department || 'Not set'}</Text>
                          <Text style={styles.detailText}>Program: {matchedUser.course || 'Not set'}</Text>
                          <Text style={styles.detailText}>
                            Profile Year &amp; Section: {[matchedUser.year, matchedUser.section].filter(Boolean).join(' - ') || 'Not set'}
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.detailText}>
                          Will automatically unlock Free Elective seminars for {entry.section} when this email signs up.
                        </Text>
                      )}
                    </View>

                    {isAdmin ? (
                      <View style={styles.actionRow}>
                        <TouchableOpacity
                          style={[styles.actionButton, isRemoving && styles.actionButtonDisabled]}
                          onPress={() => handleRemoveEntry(entry)}
                          disabled={isRemoving}
                        >
                          <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                          <Text style={[styles.actionButtonText, { color: colors.error }]}>
                            {isRemoving ? 'Removing...' : 'Remove from Master List'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </Card>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

export default FreeElectiveStudentsScreen;

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';

import Card from '../../components/Card';
import ComPdfViewerModal from '../../components/ComPdfViewerModal';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { FreeElectiveVerificationStatus, VeriTrackUser } from '../../models/types';
import { deleteFreeElectiveComSubmission, reviewFreeElectiveVerification, subscribeToFreeElectiveStudents } from '../../services/authService';

type FilterKey = 'all' | 'pending' | 'approved' | 'rejected';
type MaterialCommunityIconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const STATUS_LABELS: Record<FreeElectiveVerificationStatus, string> = {
  not_submitted: 'Not submitted',
  pending: 'Pending review',
  approved: 'Verified Free Elective',
  rejected: 'Rejected',
};

const FreeElectiveStudentsScreen: React.FC = () => {
  const { mode, colors, radius, spacing, typography } = useAppTheme();
  const navigation = useNavigation();
  const hasAccess = useOrganizerAccess('organizer');
  const [students, setStudents] = useState<VeriTrackUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('pending');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [viewerStudent, setViewerStudent] = useState<VeriTrackUser | null>(null);
  const [toast, setToast] = useState<{
    title: string;
    message: string;
    variant: 'success' | 'error';
  } | null>(null);
  const toastOpacity = React.useRef(new Animated.Value(0)).current;
  const toastTranslateY = React.useRef(new Animated.Value(-18)).current;
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeTutorialTranslation = React.useRef(new Animated.Value(0)).current;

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
        duration: 180,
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
    }, 2600);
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
      flexBasis: '47%',
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      padding: spacing.md,
      gap: spacing.xs,
    },
    statLabel: { ...typography.caption, color: colors.textMuted },
    statValue: { ...typography.sectionTitle, color: colors.text },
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
      color: colors.text,
      paddingVertical: 0,
    },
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
      backgroundColor: colors.primarySoft,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      alignSelf: 'flex-start',
      maxWidth: 150,
    },
    statusBadgeApproved: { backgroundColor: 'rgba(34,197,94,0.14)' },
    statusBadgeRejected: { backgroundColor: 'rgba(239,68,68,0.14)' },
    statusText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
    statusTextApproved: { color: colors.success },
    statusTextRejected: { color: colors.error },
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
    swipeApproveAction: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', backgroundColor: colors.success, paddingLeft: spacing.lg, borderRadius: radius.lg },
    swipeDeleteAction: { flex: 1, justifyContent: 'center', alignItems: 'flex-end', backgroundColor: colors.error, paddingRight: spacing.lg, borderRadius: radius.lg },
    swipeActionText: { ...typography.label, color: '#fff' },
    swipeTutorial: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: spacing.md, gap: spacing.sm },
    swipeTutorialHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    swipeTutorialIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
    swipeTutorialTitle: { ...typography.label, color: colors.text, flex: 1 },
    swipeTutorialCopy: { ...typography.caption, color: colors.textMuted },
    swipeTutorialPreview: { height: 48, overflow: 'hidden', borderRadius: radius.md, backgroundColor: colors.surfaceMuted, justifyContent: 'center' },
    swipeTutorialApprove: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '50%', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingLeft: spacing.md, backgroundColor: colors.success },
    swipeTutorialDelete: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '50%', flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.xs, paddingRight: spacing.md, backgroundColor: colors.error },
    swipeTutorialCard: { position: 'absolute', left: 0, right: 0, paddingHorizontal: spacing.md, justifyContent: 'center', top: 0, bottom: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
    swipeTutorialCardText: { ...typography.bodyStrong, color: colors.text },
    emptyCard: { gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body, color: colors.textMuted },
    errorCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.error,
      backgroundColor: colors.surface,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    errorTitle: { ...typography.bodyStrong, color: colors.error },
    errorCopy: { ...typography.body, color: colors.text },
    toastWrap: {
      position: 'absolute',
      top: spacing.md,
      left: spacing.md,
      right: spacing.md,
      zIndex: 50,
      elevation: 50,
    },
    toastCard: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
    },
    toastCardSuccess: {
      borderColor: 'rgba(34,197,94,0.28)',
      backgroundColor: mode === 'dark' ? 'rgba(20,83,45,0.96)' : '#F0FDF4',
    },
    toastCardError: {
      borderColor: 'rgba(239,68,68,0.28)',
      backgroundColor: mode === 'dark' ? 'rgba(127,29,29,0.96)' : '#FEF2F2',
    },
    toastRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    toastTitle: { ...typography.bodyStrong, color: colors.text },
    toastTitleSuccess: { color: colors.success },
    toastTitleError: { color: colors.error },
    toastMessage: { ...typography.caption, color: colors.text, marginTop: 2, flex: 1 },
  });

  useEffect(() => {
    if (!hasAccess) {
      setLoading(false);
      return undefined;
    }

    const unsubscribe = subscribeToFreeElectiveStudents(
      (nextStudents) => {
        setStudents(nextStudents);
        setLoadError(null);
        setLoading(false);
      },
      (error) => {
        console.error(error);
        setLoadError(error.message);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [hasAccess]);

  useEffect(() => () => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
  }, []);

  const counts = useMemo(
    () => ({
      all: students.length,
      pending: students.filter((student) => student.freeElectiveVerificationStatus === 'pending').length,
      approved: students.filter((student) => student.freeElectiveVerificationStatus === 'approved').length,
      rejected: students.filter((student) => student.freeElectiveVerificationStatus === 'rejected').length,
    }),
    [students]
  );

  const filteredStudents = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return students.filter((student) => {
      const status = student.freeElectiveVerificationStatus ?? 'not_submitted';
      const matchesFilter = filter === 'all' || status === filter;
      const matchesQuery = !normalizedQuery || [
        student.displayName,
        student.email,
        student.course,
        student.department,
        student.year,
        student.section,
      ].some((value) => value?.toLowerCase().includes(normalizedQuery));

      return matchesFilter && matchesQuery;
    });
  }, [filter, searchQuery, students]);

  useEffect(() => {
    if (filteredStudents.length === 0) {
      swipeTutorialTranslation.stopAnimation();
      swipeTutorialTranslation.setValue(0);
      return undefined;
    }

    const animation = Animated.loop(Animated.sequence([
      Animated.delay(700),
      Animated.timing(swipeTutorialTranslation, { toValue: 84, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(1200),
      Animated.timing(swipeTutorialTranslation, { toValue: -84, duration: 700, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      Animated.delay(1200),
      Animated.timing(swipeTutorialTranslation, { toValue: 0, duration: 550, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.delay(700),
    ]));
    animation.start();
    return () => animation.stop();
  }, [filteredStudents.length, swipeTutorialTranslation]);

  const handleReview = async (student: VeriTrackUser, status: 'approved' | 'rejected') => {
    try {
      setUpdatingUid(student.uid);
      await reviewFreeElectiveVerification(student.uid, status);
      showToast(
        status === 'approved' ? 'Student verified' : 'Submission rejected',
        status === 'approved'
          ? `${student.displayName} is now listed as enrolled in Free Elective.`
          : `${student.displayName}'s COM submission was marked rejected.`,
        status === 'approved' ? 'success' : 'error'
      );
    } catch (error) {
      console.error(error);
      showToast(
        'Review failed',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'We could not update this COM review right now.',
        'error'
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleOpenCom = (student: VeriTrackUser) => setViewerStudent(student);

  const handleDeleteSubmission = (student: VeriTrackUser) => {
    Alert.alert('Delete COM submission', `Remove ${student.displayName || 'this student'}'s COM from the review queue? They can upload a new copy later.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void (async () => {
        try {
          setUpdatingUid(student.uid);
          await deleteFreeElectiveComSubmission(student);
          showToast('COM deleted', 'The submission was removed. The student can upload a replacement.', 'success');
        } catch (error) {
          console.error(error);
          showToast('Delete failed', error instanceof Error && error.message.trim() ? error.message : 'We could not delete this COM right now.', 'error');
        } finally { setUpdatingUid(null); }
      })() },
    ]);
  };

  const filterItems: Array<{ key: FilterKey; label: string; icon: MaterialCommunityIconName; count: number }> = [
    { key: 'all', label: 'All', icon: 'account-group-outline', count: counts.all },
    { key: 'pending', label: 'Pending', icon: 'clipboard-clock-outline', count: counts.pending },
    { key: 'approved', label: 'Verified', icon: 'check-decagram-outline', count: counts.approved },
    { key: 'rejected', label: 'Rejected', icon: 'close-octagon-outline', count: counts.rejected },
  ];

  if (!hasAccess || loading) {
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
          <Text style={styles.eyebrow}>Free Elective</Text>
          <Text style={styles.heading}>Registered student review</Text>
          <Text style={styles.subheading}>Check attendee profiles and COM PDFs before approving them for Free Elective events.</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statLabel}>Pending Reviews</Text>
              <Text style={styles.statValue}>{counts.pending}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statLabel}>Verified Students</Text>
              <Text style={styles.statValue}>{counts.approved}</Text>
            </View>
          </View>

          <Card style={styles.searchCard}>
            <View style={styles.searchWrap}>
              <MaterialCommunityIcons name="magnify" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search name, email, program, year, or section"
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {searchQuery.trim() ? (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <MaterialCommunityIcons name="close-circle-outline" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.filterRow}>
              {filterItems.map((item) => {
                const active = filter === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => setFilter(item.key)}
                  >
                    <MaterialCommunityIcons name={item.icon} size={16} color={active ? colors.primary : colors.textMuted} />
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {item.label} ({item.count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>

          {loadError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>Unable to load Free Elective students</Text>
              <Text style={styles.errorCopy}>{loadError}</Text>
            </View>
          ) : null}

          <View style={styles.list}>
            {filteredStudents.length > 0 ? (
              <View style={styles.swipeTutorial} accessible accessibilityLabel="Tutorial: swipe a student right to approve or left to delete their COM submission">
                <View style={styles.swipeTutorialHeader}>
                  <View style={styles.swipeTutorialIcon}><MaterialCommunityIcons name="gesture-swipe-horizontal" size={20} color={colors.primary} /></View>
                  <Text style={styles.swipeTutorialTitle}>Review faster with a swipe</Text>
                </View>
                <Text style={styles.swipeTutorialCopy}>Swipe right to approve. Swipe left to delete a COM submission and let the student upload a new copy.</Text>
                <View style={styles.swipeTutorialPreview} pointerEvents="none">
                  <View style={styles.swipeTutorialApprove}><MaterialCommunityIcons name="check" size={18} color="#fff" /><Text style={styles.swipeActionText}>Approve</Text></View>
                  <View style={styles.swipeTutorialDelete}><Text style={styles.swipeActionText}>Delete</Text><MaterialCommunityIcons name="trash-can-outline" size={18} color="#fff" /></View>
                  <Animated.View style={[styles.swipeTutorialCard, { transform: [{ translateX: swipeTutorialTranslation }] }]}><Text style={styles.swipeTutorialCardText}>Example COM submission</Text></Animated.View>
                </View>
              </View>
            ) : null}
            {filteredStudents.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No students found</Text>
                <Text style={styles.emptyCopy}>Students appear here after they create an attendee account and upload a COM PDF.</Text>
              </Card>
            ) : (
              filteredStudents.map((student) => {
                const status = student.freeElectiveVerificationStatus ?? 'not_submitted';
                const isUpdating = updatingUid === student.uid;

                return (
                  <Card key={student.uid} style={styles.studentCard}>
                    <View style={styles.studentHeader}>
                      <View style={styles.studentNameWrap}>
                        <Text style={styles.studentName}>{student.displayName || 'Unnamed student'}</Text>
                        <Text style={styles.studentMeta}>{student.email}</Text>
                      </View>
                      <View
                        style={[
                          styles.statusBadge,
                          status === 'approved' && styles.statusBadgeApproved,
                          status === 'rejected' && styles.statusBadgeRejected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            status === 'approved' && styles.statusTextApproved,
                            status === 'rejected' && styles.statusTextRejected,
                          ]}
                        >
                          {STATUS_LABELS[status]}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.detailBlock}>
                      <Text style={styles.detailText}>Department: {student.department?.trim() || 'Not set'}</Text>
                      <Text style={styles.detailText}>Program: {student.course?.trim() || 'Not set'}</Text>
                      <Text style={styles.detailText}>Year and section: {[student.year, student.section].filter(Boolean).join(' - ') || 'Not set'}</Text>
                      <Text style={styles.detailText}>COM file: {student.comPdfFileName || 'No file name recorded'}</Text>
                      <Text style={styles.detailText}>Submitted: {student.comSubmittedAt ? student.comSubmittedAt.toLocaleString() : 'No submission date'}</Text>
                      {student.comReviewedAt ? (
                        <Text style={styles.detailText}>
                          Reviewed: {student.comReviewedAt.toLocaleString()} by {student.comReviewedByName || 'Reviewer'}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={[styles.actionButton, !student.comPdfUrl && styles.actionButtonDisabled]}
                        onPress={() => handleOpenCom(student)}
                        disabled={!student.comPdfUrl}
                      >
                        <MaterialCommunityIcons name="file-pdf-box" size={18} color={student.comPdfUrl ? colors.error : colors.textMuted} />
                        <Text style={styles.actionButtonText}>Open COM</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.actionButton, (isUpdating || status === 'approved') && styles.actionButtonDisabled]}
                        onPress={() => void handleReview(student, 'approved')}
                        disabled={isUpdating || status === 'approved'}
                      >
                        <MaterialCommunityIcons name="check-circle-outline" size={18} color={colors.success} />
                        <Text style={styles.actionButtonText}>{isUpdating ? 'Updating...' : 'Approve'}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.actionButton, (isUpdating || status === 'rejected') && styles.actionButtonDisabled]}
                        onPress={() => void handleReview(student, 'rejected')}
                        disabled={isUpdating || status === 'rejected'}
                      >
                        <MaterialCommunityIcons name="close-circle-outline" size={18} color={colors.error} />
                        <Text style={styles.actionButtonText}>Reject</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.actionButton, isUpdating && styles.actionButtonDisabled]}
                        onPress={() => handleDeleteSubmission(student)}
                        disabled={isUpdating}
                      >
                        <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                        <Text style={[styles.actionButtonText, { color: colors.error }]}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </Card>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>
      <ComPdfViewerModal
        visible={Boolean(viewerStudent)}
        uri={viewerStudent?.comPdfUrl ?? null}
        title={`${viewerStudent?.displayName || 'Student'}'s COM`}
        onClose={() => setViewerStudent(null)}
      />
    </View>
  );
};

export default FreeElectiveStudentsScreen;

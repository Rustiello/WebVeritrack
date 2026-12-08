import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FirebaseError } from 'firebase/app';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import ComPdfViewerModal from '../../components/ComPdfViewerModal';
import CustomButton from '../../components/CustomButton';
import EventAudienceModal from '../../components/EventAudienceModal';
import SectionHeader from '../../components/SectionHeader';
import { downloadBlob, downloadTextFile } from '../../utils/webDownload';
import { sendCsvCopyToProfessor } from '../../services/csvEmailService';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { Attendance, Certificate, Event, EventEvaluationSubmission, EventResponse, isAdminRole, OrganizerStackParamList, VeriTrackUser } from '../../models/types';
import { getAllUsers, getUsersData } from '../../services/authService';
import {
  buildAttendanceCsvFromRows,
  buildCombinedAttendanceRows,
} from '../../services/attendanceCsvService';
import {
  deleteAttendanceRecord,
  getEventAttendance,
  isAttendanceCounted,
  subscribeToEventAttendance,
  updateAttendanceReviewStatus,
} from '../../services/attendanceService';
import {
  CertificateGenerationFailure,
  deleteCertificateRecord,
  generateCertificatesForEvent,
  generateCertificatesPdfForEvent,
  getMissingEvaluationRequirements,
  getPendingRemoteAttendanceForCertificate,
  getEventCertificates,
  isAttendanceEligibleForCertificate,
} from '../../services/certificateService';
import { formatEventAudienceLabel } from '../../services/eventAudienceService';
import {
  buildEvaluationStatisticsCsv,
  buildEvaluationStatisticsReport,
  getEventEvaluationSubmissions,
} from '../../services/eventEvaluationService';
import { getEventResponses, subscribeToEventResponses } from '../../services/eventResponseService';
import { getEvent } from '../../services/eventService';

type Props = NativeStackScreenProps<OrganizerStackParamList, 'OrganizerEventDetails'>;
type TabKey = 'attendance' | 'evaluations' | 'certificates';

const OrganizerEventDetailsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const hasAccess = useOrganizerAccess();
  const { eventId } = route.params;
  const dashboardRoute = isAdminRole(userProfile?.role) ? 'AdminDashboard' : 'OrganizerTabs';
  const returnToEventCenter = route.params?.returnToEventCenter === true;
  const [event, setEvent] = useState<Event | null>(null);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [eventResponses, setEventResponses] = useState<EventResponse[]>([]);
  const [evaluationSubmissions, setEvaluationSubmissions] = useState<EventEvaluationSubmission[]>([]);
  const [expandedEvaluationAnswerKey, setExpandedEvaluationAnswerKey] = useState<string | null>(null);
  const [attendeeProfiles, setAttendeeProfiles] = useState<Record<string, VeriTrackUser>>({});
  const [sendingAttendanceCsv, setSendingAttendanceCsv] = useState(false);
  const [sendingEvaluationStatsCsv, setSendingEvaluationStatsCsv] = useState(false);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('attendance');
  const [generating, setGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState({
    completed: 0,
    total: 0,
    created: 0,
    failed: 0,
    alreadyIssued: 0,
    currentAttendeeName: '',
  });
  const [lastFailures, setLastFailures] = useState<CertificateGenerationFailure[]>([]);
  const [autoGenerationNoticeShown, setAutoGenerationNoticeShown] = useState(false);
  const [autoGenerationEvaluationNoticeShown, setAutoGenerationEvaluationNoticeShown] = useState(false);
  const [showPendingEvaluationAttendees, setShowPendingEvaluationAttendees] = useState(false);
  const [updatingReviewId, setUpdatingReviewId] = useState<string | null>(null);
  const [deletingAttendanceId, setDeletingAttendanceId] = useState<string | null>(null);
  const [deletingCertificateId, setDeletingCertificateId] = useState<string | null>(null);
  const [viewerCertificate, setViewerCertificate] = useState<Certificate | null>(null);
  const [audienceModalVisible, setAudienceModalVisible] = useState(false);
  const isExternalCertificates = event?.certificateMode === 'external';
  const certificateTemplateModeLabel = event?.certificateTemplateConfig?.backgroundImageUrl ? 'Upload Template' : 'In-App Template';
  const isAdminUser = isAdminRole(userProfile?.role);
  const canOperateEvent = isAdminUser || userProfile?.role === 'organizer';
  const canFullyManageEvent = isAdminUser || event?.organizerId === userProfile?.uid;
  const canEditCertificateTemplate = isAdminUser || event?.organizerId === userProfile?.uid;
  const autoGenerationAttemptedRef = useRef(false);
  const backRedirectHandledRef = useRef(false);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    hero: {
      backgroundColor: colors.primary,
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
    body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
    title: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)', marginBottom: spacing.lg },
    heroMeta: { gap: spacing.sm },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    metaText: { ...typography.body, color: 'rgba(255,255,255,0.82)', flex: 1 },
    statsRow: { flexDirection: 'row', gap: spacing.md },
    statCard: { flex: 1, alignItems: 'center' },
    statValue: { ...typography.title, fontSize: 24 },
    statLabel: { ...typography.caption },
    tabRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.sm,
    },
    tabButton: {
      flex: 1,
      minHeight: 80,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: 'transparent',
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.md,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    tabButtonActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    tabIconWrap: {
      width: 36,
      height: 36,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    tabIconWrapActive: {
      backgroundColor: colors.primary,
    },
    tabLabel: { ...typography.label, color: colors.textMuted, textAlign: 'center' },
    tabLabelActive: { color: colors.primary },
    tabCaption: { ...typography.caption, color: colors.textSoft, textAlign: 'center' },
    tabCaptionActive: { color: colors.primary },
    section: { gap: spacing.md },
    evaluationSummaryCard: { gap: spacing.sm },
    evaluationSubmissionCard: { gap: spacing.md },
    evaluationSubmissionHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
    evaluationSubmissionMetaWrap: { flex: 1, minWidth: 0, gap: spacing.xs },
    evaluationQuestionList: { gap: spacing.sm },
    evaluationAnswerCard: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.sm,
    },
    evaluationAnswerCardActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    evaluationQuestionRow: { gap: 4 },
    evaluationAnswerRow: {
      gap: 4,
      paddingTop: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    evaluationFieldLabel: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
      ...typography.caption,
      color: colors.primary,
      fontWeight: '700',
      overflow: 'hidden',
    },
    evaluationQuestion: { ...typography.bodyStrong, color: colors.text },
    evaluationAnswer: { ...typography.body, color: colors.text },
    evaluationMeta: { ...typography.caption, color: colors.textMuted },
    evaluationTapHint: { ...typography.caption, color: colors.primary, fontWeight: '700' },
    evaluationExpandedPanel: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      padding: spacing.md,
      gap: spacing.xs,
    },
    personCard: { gap: spacing.sm },
    personHeader: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    personInfo: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 190,
      minWidth: 0,
      gap: 2,
    },
    personActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: spacing.xs,
      flexShrink: 0,
    },
    personName: { ...typography.bodyStrong },
    personMeta: { ...typography.caption },
    reviewCard: {
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.14)' : '#FFFBEB',
    },
    reviewTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    reviewQueue: { gap: spacing.sm },
    instructionCard: {
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    instructionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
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
    typeChip: {
      alignSelf: 'flex-start',
      flexShrink: 0,
      backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    typeChipText: { ...typography.caption, color: colors.success, fontWeight: '700', textAlign: 'center' },
    certificateCard: { gap: spacing.sm },
    infoCard: { gap: spacing.sm },
    warningCard: {
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.14)' : '#FFFBEB',
    },
    automationWarningHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    warningText: { ...typography.body, color: colors.text },
    warningRevealButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      alignSelf: 'flex-start',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.1)' : '#FEF3C7',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    warningRevealText: { ...typography.label, color: colors.text, flex: 1 },
    warningAttendeeList: {
      maxHeight: 220,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
    },
    warningAttendeeName: {
      ...typography.body,
      color: colors.text,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    progressText: { ...typography.caption, color: colors.textMuted },
    generationProgressCard: {
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    progressTrack: {
      height: 9,
      overflow: 'hidden',
      borderRadius: radius.pill,
      backgroundColor: mode === 'dark' ? 'rgba(255,255,255,0.14)' : '#DCE7F8',
    },
    progressFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
    progressStats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    progressStat: {
      minWidth: 92,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      backgroundColor: colors.background,
    },
    progressStatValue: { ...typography.bodyStrong, color: colors.text },
    progressStatLabel: { ...typography.caption, color: colors.textMuted },
    generationOverlay: {
      flex: 1,
      padding: spacing.lg,
      justifyContent: 'center',
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
    },
    generationOverlayCard: {
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      gap: spacing.md,
    },
    generationOverlayTitle: { ...typography.sectionTitle, color: colors.text },
    generateButton: { marginTop: spacing.sm },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body },
    failureCard: { gap: spacing.sm },
    failureText: { ...typography.caption, color: colors.error },
    certificateActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
    certificateActionButton: {
      minHeight: 40,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    linkChip: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignSelf: 'flex-start',
    },
    linkChipText: { ...typography.label, color: colors.primary },
    deleteLinkChip: {
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.18)' : '#FEE2E2',
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignSelf: 'flex-start',
    },
    deleteLinkChipText: { ...typography.label, color: colors.error },
    excuseCard: { gap: spacing.sm },
    excuseHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
    excuseMetaWrap: { flex: 1, minWidth: 0, gap: spacing.xs },
    excuseBadge: {
      alignSelf: 'flex-start',
      flexShrink: 0,
      backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.18)' : '#FEF3C7',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    excuseBadgeText: { ...typography.caption, color: colors.warning, fontWeight: '700' },
    excuseReason: { ...typography.body, color: colors.text },
    excuseActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    editCard: { gap: spacing.sm },
    editHeader: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    editButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    editButtonText: { ...typography.label, color: colors.primary },
  });

  const logUnexpectedError = useCallback((error: unknown) => {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      return;
    }

    console.error(error);
  }, []);

  const syncAttendeeProfiles = useCallback(
    async (responses: EventResponse[], attendanceRecords: Attendance[]) => {
      const userIds = [
        ...new Set([
          ...responses.map((item) => item.userId),
          ...attendanceRecords.map((item) => item.userId),
        ]),
      ];

      if (!userIds.length) {
        setAttendeeProfiles({});
        return;
      }

      const profiles = await getUsersData(userIds);
      setAttendeeProfiles(profiles);
    },
    []
  );

  const loadEventDetails = useCallback(async () => {
    try {
      const eventData = await getEvent(eventId);

      if (!eventData) {
        setEvent(null);
        setAttendance([]);
        setEventResponses([]);
        setEvaluationSubmissions([]);
        setAttendeeProfiles({});
        setCertificates([]);
        return;
      }

      setEvent(eventData);

      const [attendanceResult, responseResult, certificateResult, evaluationResult] = await Promise.allSettled([
        getEventAttendance(eventId),
        getEventResponses(eventId),
        getEventCertificates(eventId),
        getEventEvaluationSubmissions(eventId),
      ]);

      const nextAttendance =
        attendanceResult.status === 'fulfilled'
          ? attendanceResult.value
          : [];

      if (attendanceResult.status === 'fulfilled') {
        setAttendance(attendanceResult.value);
      } else {
        logUnexpectedError(attendanceResult.reason);
        setAttendance([]);
        if (attendanceResult.reason instanceof FirebaseError && attendanceResult.reason.code === 'permission-denied') {
          Alert.alert('Limited event access', 'The event loaded, but your account does not currently have permission to open attendance records for this event.');
        }
      }

      if (responseResult.status === 'fulfilled') {
        setEventResponses(responseResult.value);
        await syncAttendeeProfiles(responseResult.value, nextAttendance);
      } else {
        logUnexpectedError(responseResult.reason);
        setEventResponses([]);
        await syncAttendeeProfiles([], nextAttendance);
      }

      if (certificateResult.status === 'fulfilled') {
        setCertificates(certificateResult.value);
      } else {
        logUnexpectedError(certificateResult.reason);
        setCertificates([]);
        if (certificateResult.reason instanceof FirebaseError && certificateResult.reason.code === 'permission-denied') {
          Alert.alert('Limited certificate access', 'The event loaded, but your account does not currently have permission to open certificate records for this event.');
        }
      }

      if (evaluationResult.status === 'fulfilled') {
        setEvaluationSubmissions(evaluationResult.value);
      } else {
        logUnexpectedError(evaluationResult.reason);
        setEvaluationSubmissions([]);
      }
    } catch (error) {
      logUnexpectedError(error);
      setEvaluationSubmissions([]);
      if (error instanceof FirebaseError && error.code === 'permission-denied') {
        Alert.alert('Access blocked by Firestore rules', 'Firebase denied access to this event. Check that your account role is organizer/admin in Firestore and that the latest firestore.rules have been published.');
      } else {
        Alert.alert('Unable to load event', 'Please try again in a moment.');
      }
    } finally {
      setLoading(false);
    }
  }, [eventId, logUnexpectedError, syncAttendeeProfiles]);

  useEffect(() => {
    void loadEventDetails();
  }, [loadEventDetails]);

  useEffect(() => {
    const unsubscribe = subscribeToEventAttendance(
      eventId,
      (records) => {
        setAttendance(records);
        void syncAttendeeProfiles(eventResponses, records);
      },
      (error) => {
        logUnexpectedError(error);
        setAttendance([]);
      }
    );

    return unsubscribe;
  }, [eventId, eventResponses, logUnexpectedError, syncAttendeeProfiles]);

  useEffect(() => {
    const unsubscribe = subscribeToEventResponses(
      eventId,
      (responses) => {
        setEventResponses(responses);
        void syncAttendeeProfiles(responses, attendance);
      },
      (error) => {
        logUnexpectedError(error);
        setEventResponses([]);
        void syncAttendeeProfiles([], attendance);
      }
    );

    return unsubscribe;
  }, [attendance, eventId, logUnexpectedError, syncAttendeeProfiles]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      void loadEventDetails();
    });

    return unsubscribe;
  }, [loadEventDetails, navigation]);

  useEffect(() => {
    if (!route.params?.redirectToDashboardOnBack) {
      return undefined;
    }

    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (backRedirectHandledRef.current) {
        return;
      }

      event.preventDefault();
      backRedirectHandledRef.current = true;
      const dashboardRoute = isAdminRole(userProfile?.role) ? 'AdminDashboard' : 'OrganizerTabs';

      (navigation as any).reset({
        index: 0,
        routes: [{ name: dashboardRoute }],
      });
    });

    return unsubscribe;
  }, [navigation, route.params?.redirectToDashboardOnBack, userProfile?.role]);

  const countedAttendance = useMemo(
    () => attendance.filter(isAttendanceCounted),
    [attendance]
  );
  const onSiteAttendance = useMemo(
    () => attendance.filter((item) => item.type === 'on-site'),
    [attendance]
  );
  const eligibleAttendance = useMemo(
    () => attendance.filter(isAttendanceEligibleForCertificate),
    [attendance]
  );
  const pendingRemoteAttendance = useMemo(
    () => getPendingRemoteAttendanceForCertificate(attendance),
    [attendance]
  );
  const pendingEvaluationAttendance = useMemo(
    () =>
      event
        ? eligibleAttendance.filter((item) => getMissingEvaluationRequirements(event, item.userId, evaluationSubmissions).length > 0)
        : [],
    [eligibleAttendance, event, evaluationSubmissions]
  );
  const pendingEvaluationAttendeeNames = useMemo(
    () => Array.from(new Set(
      pendingEvaluationAttendance
        .map((item) => item.userName?.trim() || item.userEmail?.trim() || 'Unknown attendee')
        .filter(Boolean)
    )),
    [pendingEvaluationAttendance]
  );
  const isEventCompleted = event?.status === 'completed';
  const shouldAutoGenerateCertificates = Boolean(
    event
    && event.certificateMode === 'app'
    && event.autoGenerateCertificates
    && isEventCompleted
  );
  const missingEligibleCertificates = useMemo(
    () => eligibleAttendance.filter((item) => !certificates.some((certificate) => certificate.userId === item.userId)),
    [certificates, eligibleAttendance]
  );
  const recentCountedAttendance = useMemo(
    () => countedAttendance.slice(0, 5),
    [countedAttendance]
  );
  const evaluationExportRows = useMemo(
    () =>
      evaluationSubmissions.flatMap((submission) => {
        const baseRow = {
          attendeeName: submission.userName || 'Unknown attendee',
          attendeeEmail: submission.userEmail || '',
          targetType: submission.targetType,
          targetName: submission.targetName,
          submittedAt: format(submission.submittedAt, 'yyyy-MM-dd HH:mm:ss'),
          submissionId: submission.id,
        };

        if (submission.responses.length === 0) {
          return [
            {
              ...baseRow,
              question: 'No questions',
              answer: 'No response provided',
            },
          ];
        }

        return submission.responses.map((response) => ({
          ...baseRow,
          question: response.question,
          answer: response.answer,
        }));
      }),
    [evaluationSubmissions]
  );
  const uniqueCountedAttendeeCount = useMemo(
    () => new Set(countedAttendance.map((item) => item.userId).filter(Boolean)).size,
    [countedAttendance]
  );
  const evaluationStatsReport = useMemo(
    () =>
      buildEvaluationStatisticsReport({
        event,
        evaluationSubmissions,
        uniqueAttendeeCount: uniqueCountedAttendeeCount,
      }),
    [evaluationSubmissions, event, uniqueCountedAttendeeCount]
  );
  const excuseForms = useMemo(
    () =>
      eventResponses
        .filter((item) => item.status === 'declined' && Boolean(item.excuseNote?.trim()))
        .sort(
          (a, b) =>
            (b.excuseSubmittedAt?.getTime() ?? b.updatedAt.getTime()) - (a.excuseSubmittedAt?.getTime() ?? a.updatedAt.getTime())
        ),
    [eventResponses]
  );

  const handleReviewUpdate = async (record: Attendance, status: 'approved' | 'rejected') => {
    if (!userProfile?.uid) {
      Alert.alert('Unavailable', 'Please sign in again to review remote attendance.');
      return;
    }

    try {
      setUpdatingReviewId(record.id);
      await updateAttendanceReviewStatus(record.id, status, userProfile.uid, userProfile.displayName);
      const refreshedAttendance = await getEventAttendance(eventId);
      setAttendance(refreshedAttendance);
    } catch (error) {
      console.error(error);
      Alert.alert('Update failed', 'We could not update this attendee review right now.');
    } finally {
      setUpdatingReviewId(null);
    }
  };

  const handleSwipeReview = async (record: Attendance, status: 'approved' | 'rejected') => {
    if (updatingReviewId) {
      return;
    }

    await handleReviewUpdate(record, status);
  };

  const handleDeleteAttendance = (record: Attendance) => {
    Alert.alert('Delete attendance', `Remove the attendance record for ${record.userName}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              setDeletingAttendanceId(record.id);
              await deleteAttendanceRecord(record);
              setAttendance((current) => current.filter((item) => item.id !== record.id));
            } catch (error) {
              console.error(error);
              Alert.alert('Delete failed', 'We could not remove this attendance record right now.');
            } finally {
              setDeletingAttendanceId(null);
            }
          })();
        },
      },
    ]);
  };

  const handleDeleteCertificate = (certificate: Certificate) => {
    Alert.alert(
      'Delete certificate',
      `Remove the generated certificate for ${certificate.userName}? This will also remove it from the attendee certificate vault.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                setDeletingCertificateId(certificate.id);
                await deleteCertificateRecord(certificate);
                setCertificates((current) => current.filter((item) => item.id !== certificate.id));
                Alert.alert('Certificate deleted', 'The generated certificate was removed from this event and the attendee certificate vault.');
              } catch (error) {
                console.error(error);
                Alert.alert('Delete failed', 'We could not remove this certificate right now.');
              } finally {
                setDeletingCertificateId(null);
              }
            })();
          },
        },
      ]
    );
  };

  const renderApproveAction = () => (
    <View style={styles.swipeActionApprove}>
      <Text style={styles.swipeActionText}>Approve</Text>
    </View>
  );

  const renderRejectAction = () => (
    <View style={styles.swipeActionReject}>
      <Text style={styles.swipeActionText}>Reject</Text>
    </View>
  );

  const renderDeleteAttendanceAction = () => (
    <View style={styles.swipeActionReject}>
      <Text style={styles.swipeActionText}>
        {deletingAttendanceId ? 'Deleting...' : 'Delete'}
      </Text>
    </View>
  );
  const getFailureDisplayName = (failure: CertificateGenerationFailure) =>
    failure.attendee.userName?.trim()
    || failure.attendee.userEmail?.trim()
    || failure.attendee.userId
    || 'Unknown attendee';

  const escapeCsvValue = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

  const buildEvaluationCsvPayload = () => {
    const header = [
      'Attendee Name',
      'Attendee Email',
      'Target Type',
      'Evaluation Name',
      'Submitted At',
      'Submission ID',
      'Question',
      'Answer',
    ]
      .map(escapeCsvValue)
      .join(',');

    const csvRows = evaluationExportRows.map((row) =>
      [
        row.attendeeName,
        row.attendeeEmail,
        row.targetType,
        row.targetName,
        row.submittedAt,
        row.submissionId,
        row.question,
        row.answer,
      ]
        .map(escapeCsvValue)
        .join(',')
    );

    return {
      fileName: `veritrack-evaluations-${event?.id ?? eventId}.csv`,
      csv: ['\ufeff' + header, ...csvRows].join('\n'),
    };
  };

  const handleExportEvaluationResponses = async () => {
    if (!event) {
      Alert.alert('Event unavailable', 'The event details could not be loaded.');
      return;
    }

    if (!evaluationExportRows.length) {
      Alert.alert('Nothing to export', 'There are no evaluation answers for this event yet.');
      return;
    }

    try {
      const { fileName, csv } = buildEvaluationCsvPayload();
      downloadTextFile(fileName, csv, 'text/csv;charset=utf-8');
    } catch (error) {
      console.error(error);
      Alert.alert('Export failed', 'We could not export the evaluation answers right now.');
    }
  };

  const handleSendAttendanceCsvToProfessor = async () => {
    if (!event) {
      Alert.alert('Event unavailable', 'The event details could not be loaded.');
      return;
    }

    try {
      setSendingAttendanceCsv(true);
      const directoryUsers = await getAllUsers().catch(() => Object.values(attendeeProfiles));
      const allAttendees = directoryUsers.filter((user) => user.role === 'attendee');
      const directoryMap = directoryUsers.reduce<Record<string, VeriTrackUser>>((acc, user) => {
        acc[user.uid] = user;
        return acc;
      }, {});
      const mergedProfiles = { ...directoryMap, ...attendeeProfiles };
      const excuseResponses = eventResponses.filter((item) => item.status === 'declined' && Boolean(item.excuseNote?.trim()));
      const combinedRows = buildCombinedAttendanceRows({
        event,
        attendance,
        excuseResponses,
        attendeeProfiles: mergedProfiles,
        allAttendees,
      });

      if (!combinedRows.length) {
        Alert.alert('Nothing to export', 'There are no attendance, excuse, or absent records for this event yet.');
        return;
      }

      const { fileName, csv, summaryLines } = buildAttendanceCsvFromRows({
        eventId: event.id,
        rows: combinedRows,
        attendeeProfiles: mergedProfiles,
      });
      const targetEmail = event.professorEmail || mergedProfiles[event.organizerId]?.email || '';
      const targetName = event.professorName || mergedProfiles[event.organizerId]?.displayName || event.organizerName;
      const result = await sendCsvCopyToProfessor({
        fileName,
        csvContent: csv,
        professorEmail: targetEmail,
        professorName: targetName,
        eventTitle: event.title,
        reportTitle: 'Attendance Results',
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
          : 'Could not send the attendance CSV report right now.'
      );
    } finally {
      setSendingAttendanceCsv(false);
    }
  };

  const handleSendEvaluationCsvToProfessor = async () => {
    if (!event) {
      Alert.alert('Event unavailable', 'The event details could not be loaded.');
      return;
    }

    if (!evaluationExportRows.length) {
      Alert.alert('Nothing to export', 'There are no evaluation answers for this event yet.');
      return;
    }

    const targetEmail = event.professorEmail || attendeeProfiles[event.organizerId]?.email || '';
    const targetName = event.professorName || attendeeProfiles[event.organizerId]?.displayName || event.organizerName;

    try {
      const { fileName, csv } = buildEvaluationCsvPayload();
      const result = await sendCsvCopyToProfessor({
        fileName,
        csvContent: csv,
        professorEmail: targetEmail,
        professorName: targetName,
        eventTitle: event.title,
        reportTitle: 'Evaluation Results',
        summaryLines: [
          `Total Submissions: ${evaluationSubmissions.length}`,
          `Total Response Rows: ${evaluationExportRows.length}`,
        ],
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
          : 'Could not send the evaluation CSV copy right now.'
      );
    }
  };

  const handleExportEvaluationStatistics = () => {
    if (!event) {
      Alert.alert('Event unavailable', 'The event details could not be loaded.');
      return;
    }

    if (!evaluationSubmissions.length) {
      Alert.alert('Nothing to export', 'There are no evaluation submissions to summarize yet.');
      return;
    }

    try {
      const { fileName, csv } = buildEvaluationStatisticsCsv({
        event,
        evaluationSubmissions,
        uniqueAttendeeCount: uniqueCountedAttendeeCount,
      });
      downloadTextFile(fileName, csv, 'text/csv;charset=utf-8');
    } catch (error) {
      console.error(error);
      Alert.alert('Export failed', 'We could not export the evaluation statistics report right now.');
    }
  };

  const handleSendEvaluationStatisticsToProfessor = async () => {
    if (!event) {
      Alert.alert('Event unavailable', 'The event details could not be loaded.');
      return;
    }

    if (!evaluationSubmissions.length) {
      Alert.alert('Nothing to export', 'There are no evaluation submissions to summarize yet.');
      return;
    }

    const targetEmail = event.professorEmail || attendeeProfiles[event.organizerId]?.email || '';
    const targetName = event.professorName || attendeeProfiles[event.organizerId]?.displayName || event.organizerName;

    try {
      setSendingEvaluationStatsCsv(true);
      const { fileName, csv, summaryLines } = buildEvaluationStatisticsCsv({
        event,
        evaluationSubmissions,
        uniqueAttendeeCount: uniqueCountedAttendeeCount,
      });
      const result = await sendCsvCopyToProfessor({
        fileName,
        csvContent: csv,
        professorEmail: targetEmail,
        professorName: targetName,
        eventTitle: event.title,
        reportTitle: 'Evaluation Statistical Report',
        summaryLines,
      });

      Alert.alert(
        result.deliveryMethod === 'cloud-function' ? 'Statistics report emailed' : 'Statistics CSV downloaded for email',
        result.deliveryMethod === 'cloud-function'
          ? `Exported ${fileName} and emailed the evaluation statistical report to ${result.recipientEmail}.`
          : `Downloaded ${fileName} and opened your email app addressed to ${result.recipientEmail}. Attach the downloaded CSV file and press Send.`
      );
    } catch (error) {
      console.error(error);
      Alert.alert(
        'Unable to send statistics report',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Could not send the evaluation statistics report right now.'
      );
    } finally {
      setSendingEvaluationStatsCsv(false);
    }
  };

  const handleOpenAllCertificatesPdf = async () => {
    if (!event) {
      Alert.alert('Event unavailable', 'The event details could not be loaded.');
      return;
    }

    if (!certificates.length) {
      Alert.alert('No certificates yet', 'Generate certificates first before opening the combined printable file.');
      return;
    }

    try {
      const pdfBlob = await generateCertificatesPdfForEvent({
        event,
        certificates,
      });

      downloadBlob(pdfBlob, `veritrack-certificates-${event.id}.pdf`);
    } catch (error) {
      console.error(error);
      Alert.alert('Unable to prepare printable file', 'There was a problem gathering all generated certificates into one PDF.');
    }
  };

  const handleGenerateCertificates = async () => {
    if (!event) {
      Alert.alert('Event unavailable', 'The event details could not be loaded.');
      return;
    }

    if (!canOperateEvent) {
      Alert.alert('Access denied', 'Only organizers and admins can generate certificates.');
      return;
    }

    if (event.certificateMode === 'external') {
      Alert.alert('External certificate mode', 'This event was marked as handled outside VeriTrack, so in-app certificate generation is unavailable.');
      return;
    }

    if (!attendance.length) {
      Alert.alert('No attendees yet', 'Certificates can only be generated after attendance has been recorded.');
      return;
    }

    try {
      setGenerating(true);
      setLastFailures([]);
      const eligibleRecipientIds = new Set(eligibleAttendance.map((item) => item.userId));
      const alreadyIssued = new Set(
        certificates
          .map((certificate) => certificate.userId)
          .filter((userId) => eligibleRecipientIds.has(userId))
      ).size;
      const queued = Math.max(0, eligibleRecipientIds.size - alreadyIssued);
      setGenerationProgress({
        completed: 0,
        total: queued,
        created: 0,
        failed: 0,
        alreadyIssued,
        currentAttendeeName: '',
      });
      const result = await generateCertificatesForEvent({
        event,
        attendees: attendance,
        existingCertificates: certificates,
        onProgress: (progress) =>
          setGenerationProgress({
            ...progress,
            currentAttendeeName:
              progress.attendee?.userName?.trim()
              || progress.attendee?.userEmail?.trim()
              || 'Next attendee',
          }),
      });
      setLastFailures(result.failed);

      const refreshedCertificates = await getEventCertificates(event.id);
      setCertificates(refreshedCertificates);

      if (!result.created.length && !result.failed.length) {
        Alert.alert('Up to date', 'All attendees already have certificates for this event.');
        return;
      }
      const summaryMessage = `Created ${result.created.length} certificate${result.created.length === 1 ? '' : 's'}${result.skipped.length ? `, skipped ${result.skipped.length}` : ''}${result.failed.length ? `, failed ${result.failed.length}` : ''}.`;
      const failurePreview = result.failed
        .slice(0, 3)
        .map((failure) => `${getFailureDisplayName(failure)}: ${failure.reason}`)
        .join('\n');

      Alert.alert(
        result.failed.length ? 'Generation completed with issues' : 'Certificates generated',
        result.failed.length
          ? `${summaryMessage}\n\nIssue details:\n${failurePreview}${result.failed.length > 3 ? `\n+${result.failed.length - 3} more attendee issue${result.failed.length - 3 === 1 ? '' : 's'} listed below.` : ''}`
          : summaryMessage
      );
    } catch (error) {
      console.error(error);
      Alert.alert('Generation failed', 'There was a problem generating certificates. Please try again.');
    } finally {
      setGenerating(false);
      setGenerationProgress({
        completed: 0,
        total: 0,
        created: 0,
        failed: 0,
        alreadyIssued: 0,
        currentAttendeeName: '',
      });
    }
  };

  useEffect(() => {
    if (
      !event
      || !canOperateEvent
      || generating
      || !shouldAutoGenerateCertificates
      || autoGenerationAttemptedRef.current
    ) {
      return;
    }

    if (missingEligibleCertificates.length === 0) {
      autoGenerationAttemptedRef.current = true;
      return;
    }

    autoGenerationAttemptedRef.current = true;
    void handleGenerateCertificates();
  }, [
    autoGenerationNoticeShown,
    autoGenerationEvaluationNoticeShown,
    canOperateEvent,
    event,
    generating,
    missingEligibleCertificates.length,
    pendingEvaluationAttendance.length,
    pendingRemoteAttendance.length,
    shouldAutoGenerateCertificates,
  ]);

  if (!hasAccess) {
    return null;
  }

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!event) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.emptyCopy}>Event not found.</Text>
      </View>
    );
  }

  return (
    <>
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            if (returnToEventCenter) {
              navigation.goBack();
              return;
            }

            (navigation as any).reset({
              index: 0,
              routes: [{ name: dashboardRoute }],
            });
          }}
        >
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>{returnToEventCenter ? 'Back to Event Control Center' : 'Back to Dashboard'}</Text>
        </TouchableOpacity>

        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.subtitle}>{event.description}</Text>

        <View style={styles.heroMeta}>
          <View style={styles.metaRow}>
            <MaterialCommunityIcons name="calendar-blank-outline" size={16} color="rgba(255,255,255,0.82)" />
            <Text style={styles.metaText}>{format(event.startDate, 'PPP p')} to {format(event.endDate, 'p')}</Text>
          </View>
          <View style={styles.metaRow}>
            <MaterialCommunityIcons name="map-marker-outline" size={16} color="rgba(255,255,255,0.82)" />
            <Text style={styles.metaText}>{event.venueName}{event.venueAddress ? ` - ${event.venueAddress}` : ''}</Text>
          </View>
            <View style={styles.metaRow}>
              <MaterialCommunityIcons name="file-certificate-outline" size={16} color="rgba(255,255,255,0.82)" />
              <Text style={styles.metaText}>
                Certificates: {isExternalCertificates ? 'Handled outside the app' : 'Generated inside VeriTrack'}
              </Text>
            </View>
            {!isExternalCertificates ? (
              <View style={styles.metaRow}>
                <MaterialCommunityIcons name="refresh-auto" size={16} color="rgba(255,255,255,0.82)" />
                <Text style={styles.metaText}>
                  Auto-generation: {event.autoGenerateCertificates ? 'Enabled' : 'Manual only'}
                </Text>
              </View>
            ) : null}
          </View>
      </View>

      <View style={styles.body}>
        <View style={styles.statsRow}>
          <Card style={styles.statCard}>
            <Text style={styles.statValue}>{countedAttendance.length}</Text>
            <Text style={styles.statLabel}>Attendees</Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={styles.statValue}>{onSiteAttendance.length}</Text>
            <Text style={styles.statLabel}>On-Site</Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={styles.statValue}>{certificates.length}</Text>
            <Text style={styles.statLabel}>Certificates</Text>
          </Card>
        </View>

        <Card style={styles.editCard}>
          <View style={styles.editHeader}>
            <View style={{ flex: 1, minWidth: 240, gap: spacing.xs }}>
              <Text style={styles.emptyTitle}>Event details</Text>
              <Text style={styles.emptyCopy}>
                {canFullyManageEvent
                  ? 'Use the full event form to edit schedule, certificate handling, venue, and attendance settings.'
                  : 'Only the event creator or an admin can edit this event. Other organizers can still view attendees, open the QR, and generate certificates.'}
              </Text>
              {isAdminUser ? (
                <Text style={styles.emptyCopy}>
                  Admin exception: you can also open the certificate template editor and event QR from this screen even when the event belongs to another organizer.
                </Text>
              ) : null}
              <Text style={styles.progressText}>
                Audience: {formatEventAudienceLabel(event).replace(/^Audience:\s*/i, '')}
              </Text>
              <Text style={styles.progressText}>
                Professor CSV Recipient: {event.professorName || event.organizerName}{' '}
                ({event.professorEmail || attendeeProfiles[event.organizerId]?.email || 'Not set — edit event'})
              </Text>
            </View>
            <View style={{ gap: spacing.sm }}>
              {canFullyManageEvent ? (
                <>
                  <TouchableOpacity style={styles.editButton} onPress={() => setAudienceModalVisible(true)}>
                    <MaterialCommunityIcons name="account-group-outline" size={18} color={colors.primary} />
                    <Text style={styles.editButtonText}>Edit Audience (Year & Section)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.editButton} onPress={() => navigation.navigate('CreateEvent', { eventId: event.id })}>
                    <MaterialCommunityIcons name="pencil-outline" size={18} color={colors.primary} />
                    <Text style={styles.editButtonText}>Edit Full Event</Text>
                  </TouchableOpacity>
                </>
              ) : null}
              {isAdminUser ? (
                <TouchableOpacity style={styles.editButton} onPress={() => navigation.navigate('EventQr', { eventId: event.id })}>
                  <MaterialCommunityIcons name="qrcode" size={18} color={colors.primary} />
                  <Text style={styles.editButtonText}>Show Event QR</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </Card>

        <View style={styles.tabRow}>
          <TouchableOpacity style={[styles.tabButton, activeTab === 'attendance' && styles.tabButtonActive]} onPress={() => setActiveTab('attendance')}>
            <View style={[styles.tabIconWrap, activeTab === 'attendance' && styles.tabIconWrapActive]}>
              <MaterialCommunityIcons name="account-group-outline" size={20} color={activeTab === 'attendance' ? '#fff' : colors.primary} />
            </View>
            <Text style={[styles.tabLabel, activeTab === 'attendance' && styles.tabLabelActive]}>Attendance</Text>
            <Text style={[styles.tabCaption, activeTab === 'attendance' && styles.tabCaptionActive]}>View recorded check-ins</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.tabButton, activeTab === 'evaluations' && styles.tabButtonActive]} onPress={() => setActiveTab('evaluations')}>
            <View style={[styles.tabIconWrap, activeTab === 'evaluations' && styles.tabIconWrapActive]}>
              <MaterialCommunityIcons name="clipboard-text-outline" size={20} color={activeTab === 'evaluations' ? '#fff' : colors.primary} />
            </View>
            <Text style={[styles.tabLabel, activeTab === 'evaluations' && styles.tabLabelActive]}>Evaluations</Text>
            <Text style={[styles.tabCaption, activeTab === 'evaluations' && styles.tabCaptionActive]}>View attendee answers</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.tabButton, activeTab === 'certificates' && styles.tabButtonActive]} onPress={() => setActiveTab('certificates')}>
            <View style={[styles.tabIconWrap, activeTab === 'certificates' && styles.tabIconWrapActive]}>
              <MaterialCommunityIcons name="file-certificate-outline" size={20} color={activeTab === 'certificates' ? '#fff' : colors.primary} />
            </View>
            <Text style={[styles.tabLabel, activeTab === 'certificates' && styles.tabLabelActive]}>Certificates</Text>
            <Text style={[styles.tabCaption, activeTab === 'certificates' && styles.tabCaptionActive]}>
              {isExternalCertificates ? 'Managed outside VeriTrack' : 'Generate and open issued files'}
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'attendance' ? (
          <View style={styles.section}>
            <SectionHeader title="Attendance Overview" actionLabel="Export CSV" onPressAction={() => navigation.navigate('AttendanceList', { eventId: event.id })} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => void handleSendAttendanceCsvToProfessor()}
                disabled={sendingAttendanceCsv}
              >
                <MaterialCommunityIcons name="email-fast-outline" size={18} color={colors.primary} />
                <Text style={styles.editButtonText}>
                  {sendingAttendanceCsv
                    ? 'Preparing CSV...'
                    : `Send Attendance CSV to Professor (${event.professorEmail || attendeeProfiles[event.organizerId]?.email || 'Select in Edit Event'})`}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.editButton}
                onPress={() => navigation.navigate('AttendanceList', { eventId: event.id })}
              >
                <MaterialCommunityIcons name="filter-variant" size={18} color={colors.primary} />
                <Text style={styles.editButtonText}>Filter by Section / View Absent</Text>
              </TouchableOpacity>
            </View>
            {pendingRemoteAttendance.length > 0 ? (
              <Card style={styles.reviewCard}>
                <View style={styles.reviewTitleRow}>
                  <MaterialCommunityIcons name="clipboard-alert-outline" size={20} color={colors.warning} />
                  <Text style={styles.emptyTitle}>Pending Remote Evaluations</Text>
                </View>
                <Text style={styles.warningText}>
                  {pendingRemoteAttendance.length} attendee{pendingRemoteAttendance.length === 1 ? '' : 's'} submitted attendance outside the event radius and need organizer review.
                </Text>
                {!canFullyManageEvent ? (
                  <Card style={styles.instructionCard}>
                    <View style={styles.instructionRow}>
                      <MaterialCommunityIcons name="eye-outline" size={20} color={colors.primary} />
                      <Text style={styles.emptyTitle}>Review access is limited</Text>
                    </View>
                    <Text style={styles.emptyCopy}>Only the event creator or an admin can approve or reject remote attendance for this event.</Text>
                  </Card>
                ) : null}
                <View style={styles.reviewQueue}>
                  {pendingRemoteAttendance.map((item) => (
                      <Card key={item.id} style={styles.personCard}>
                        <View style={styles.personHeader}>
                          <View style={styles.personInfo}>
                            <Text style={styles.personName}>{item.userName}</Text>
                            <Text style={styles.personMeta}>{item.userEmail}</Text>
                          </View>
                          <View style={styles.typeChip}>
                            <Text style={styles.typeChipText} numberOfLines={1}>REMOTE</Text>
                          </View>
                        </View>
                        <Text style={styles.personMeta}>
                          {updatingReviewId === item.id ? 'Saving review...' : `Submitted ${format(item.scannedAt, 'PPP p')}`}
                        </Text>
                        {item.evaluationResponses?.map((response) => (
                          <Text key={`${item.id}-${response.question}`} style={styles.personMeta}>
                            {response.question}: {response.answer || 'No response'}
                          </Text>
                        ))}
                        {item.photoProofUrl ? (
                          <TouchableOpacity style={styles.linkChip} onPress={() => Linking.openURL(item.photoProofUrl!)}>
                            <Text style={styles.linkChipText}>Open Photo Proof</Text>
                          </TouchableOpacity>
                        ) : null}
                        {canFullyManageEvent ? (
                          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
                            <TouchableOpacity
                              style={[styles.linkChip, { backgroundColor: '#DCFCE7' }]}
                              disabled={updatingReviewId === item.id}
                              onPress={() => void handleSwipeReview(item, 'approved')}
                            >
                              <Text style={[styles.linkChipText, { color: '#166534' }]}>Approve</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.linkChip, { backgroundColor: '#FEE2E2' }]}
                              disabled={updatingReviewId === item.id}
                              onPress={() => void handleSwipeReview(item, 'rejected')}
                            >
                              <Text style={[styles.linkChipText, { color: '#991B1B' }]}>Reject</Text>
                            </TouchableOpacity>
                          </View>
                        ) : null}
                      </Card>
                  ))}
                </View>
              </Card>
            ) : null}
            <SectionHeader title="Excuse Form Review" />
            {excuseForms.length === 0 ? (
              <Card>
                <Text style={styles.emptyTitle}>No excuse forms yet</Text>
                <Text style={styles.emptyCopy}>Declined RSVP excuse letters for this event will appear here.</Text>
              </Card>
            ) : (
              excuseForms.map((item) => {
                const attendee = attendeeProfiles[item.userId];

                return (
                  <Card key={`excuse-${item.id}`} style={styles.excuseCard}>
                    <View style={styles.excuseHeader}>
                      <View style={styles.excuseMetaWrap}>
                        <Text style={styles.personName}>{attendee?.displayName ?? 'Unknown attendee'}</Text>
                        <Text style={styles.personMeta}>{attendee?.email ?? 'No email available'}</Text>
                        <Text style={styles.personMeta}>
                          Submitted {format(item.excuseSubmittedAt ?? item.updatedAt, 'PPP p')}
                        </Text>
                      </View>
                      <View style={styles.excuseBadge}>
                        <Text style={styles.excuseBadgeText}>EXCUSE FORM</Text>
                      </View>
                    </View>
                    <Text style={styles.excuseReason}>{item.excuseNote}</Text>
                    <View style={styles.excuseActionRow}>
                      {item.excusePhotoUrl ? (
                        <TouchableOpacity style={styles.linkChip} onPress={() => Linking.openURL(item.excusePhotoUrl!)}>
                          <Text style={styles.linkChipText}>View Attached Photo</Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.linkChip}>
                          <Text style={styles.linkChipText}>No photo attached</Text>
                        </View>
                      )}
                    </View>
                  </Card>
                );
              })
            )}
            <SectionHeader title="Attendance Records" />
            {recentCountedAttendance.length === 0 ? (
              <Card>
                <Text style={styles.emptyTitle}>No attendance records yet</Text>
                <Text style={styles.emptyCopy}>
                  {pendingRemoteAttendance.length > 0
                    ? 'Pending remote submissions are ready for review above. Approved attendance records will appear here too.'
                    : 'QR-based on-site attendance records will appear here.'}
                </Text>
              </Card>
            ) : (
              recentCountedAttendance.map((item) => (
                  <Card key={item.id} style={styles.personCard}>
                    <View style={styles.personHeader}>
                      <View style={styles.personInfo}>
                        <Text style={styles.personName}>{item.userName}</Text>
                        <Text style={styles.personMeta}>{item.userEmail}</Text>
                      </View>
                      <View style={styles.personActions}>
                        <View style={styles.typeChip}>
                          <Text style={styles.typeChipText} numberOfLines={1}>
                            {item.type === 'remote' ? 'APPROVED' : 'ON-SITE'}
                          </Text>
                        </View>
                        {isAdminUser ? (
                          <TouchableOpacity
                            style={styles.deleteLinkChip}
                            disabled={deletingAttendanceId === item.id}
                            onPress={() => handleDeleteAttendance(item)}
                          >
                            <Text style={styles.deleteLinkChipText}>
                              {deletingAttendanceId === item.id ? 'Deleting...' : 'Delete'}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    </View>
                  </Card>
              ))
            )}
          </View>
        ) : activeTab === 'evaluations' ? (
          <View style={styles.section}>
            <SectionHeader title="Evaluation Answers" actionLabel="Export CSV" onPressAction={() => void handleExportEvaluationResponses()} />
            {evaluationSubmissions.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={handleExportEvaluationStatistics}
                >
                  <MaterialCommunityIcons name="file-chart-outline" size={18} color={colors.primary} />
                  <Text style={styles.editButtonText}>Export Statistics CSV</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={() => void handleSendEvaluationStatisticsToProfessor()}
                  disabled={sendingEvaluationStatsCsv}
                >
                  <MaterialCommunityIcons name="chart-box-outline" size={18} color={colors.primary} />
                  <Text style={styles.editButtonText}>
                    {sendingEvaluationStatsCsv
                      ? 'Sending Statistics...'
                      : `Send Statistics Report to Professor (${event.professorEmail || attendeeProfiles[event.organizerId]?.email || 'Select in Edit Event'})`}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={() => void handleSendEvaluationCsvToProfessor()}
                >
                  <MaterialCommunityIcons name="email-fast-outline" size={18} color={colors.primary} />
                  <Text style={styles.editButtonText}>
                    Send Raw Answers CSV to Professor ({event.professorEmail || attendeeProfiles[event.organizerId]?.email || 'Select in Edit Event'})
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {evaluationSubmissions.length === 0 ? (
              <Card style={styles.evaluationSummaryCard}>
                <Text style={styles.emptyTitle}>No evaluation answers yet</Text>
                <Text style={styles.emptyCopy}>
                  Once attendees submit their evaluation forms, the answers will appear here and can be exported to CSV for Excel.
                </Text>
              </Card>
            ) : (
              <>
                <Card style={styles.evaluationSummaryCard}>
                  <Text style={styles.emptyTitle}>Evaluation Statistical Report</Text>
                  <Text style={styles.emptyCopy}>
                    Descriptive statistics for speaker and event evaluations. Export or email this report directly to the professor.
                  </Text>
                  <View style={styles.progressStats}>
                    <View style={styles.progressStat}>
                      <Text style={styles.progressStatValue}>{evaluationStatsReport.totalSubmissions}</Text>
                      <Text style={styles.progressStatLabel}>Submissions</Text>
                    </View>
                    <View style={styles.progressStat}>
                      <Text style={styles.progressStatValue}>{evaluationStatsReport.uniqueRespondents}</Text>
                      <Text style={styles.progressStatLabel}>Respondents</Text>
                    </View>
                    <View style={styles.progressStat}>
                      <Text style={styles.progressStatValue}>
                        {evaluationStatsReport.responseRatePercent !== null
                          ? `${evaluationStatsReport.responseRatePercent}%`
                          : 'N/A'}
                      </Text>
                      <Text style={styles.progressStatLabel}>Response rate</Text>
                    </View>
                    <View style={styles.progressStat}>
                      <Text style={styles.progressStatValue}>
                        {evaluationStatsReport.overallLikertMean !== null
                          ? `${evaluationStatsReport.overallLikertMeanFormatted} / 5`
                          : 'N/A'}
                      </Text>
                      <Text style={styles.progressStatLabel}>Overall mean</Text>
                    </View>
                  </View>
                  {evaluationStatsReport.overallLikertMean !== null ? (
                    <Text style={styles.progressText}>
                      Verbal interpretation: {evaluationStatsReport.overallInterpretation} ({evaluationStatsReport.totalLikertRatings} Likert ratings)
                    </Text>
                  ) : null}
                  {evaluationStatsReport.formSummaries.length > 0 ? (
                    evaluationStatsReport.formSummaries.map((formStat) => (
                      <View key={`form-stat-${formStat.targetId}-${formStat.targetName}`} style={styles.evaluationAnswerCard}>
                        <Text style={styles.evaluationFieldLabel}>{formStat.targetName}</Text>
                        <Text style={styles.evaluationAnswer}>
                          {formStat.meanFormatted !== 'N/A'
                            ? `${formStat.meanFormatted} / 5.00 avg • ${formStat.interpretation}`
                            : formStat.interpretation}{' '}
                          ({formStat.submissionCount} submission{formStat.submissionCount === 1 ? '' : 's'})
                        </Text>
                      </View>
                    ))
                  ) : null}
                  {evaluationStatsReport.questionStats.map((stat) => (
                    <View key={`q-stat-${stat.targetId}-${stat.question}`} style={styles.evaluationAnswerCard}>
                      <Text style={styles.evaluationFieldLabel}>{stat.targetName}</Text>
                      <Text style={styles.evaluationQuestion}>{stat.question}</Text>
                      {stat.questionType === 'likert' ? (
                        <>
                          <Text style={styles.evaluationAnswer}>
                            Mean: {stat.meanFormatted} / 5.00 • SD: {stat.stdDevFormatted} • Range: {stat.min}–{stat.max} • {stat.responseCount} response{stat.responseCount === 1 ? '' : 's'}
                          </Text>
                          <Text style={styles.progressText}>
                            Interpretation: {stat.interpretation}
                          </Text>
                          <Text style={styles.progressText}>
                            Distribution: {stat.topAnswerSummary}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={styles.evaluationAnswer}>
                            {stat.responseCount} response{stat.responseCount === 1 ? '' : 's'} (Text / Choice)
                          </Text>
                          <Text style={styles.progressText}>{stat.topAnswerSummary}</Text>
                        </>
                      )}
                    </View>
                  ))}
                  <Text style={styles.emptyCopy}>Tap an individual answer below to inspect attendee details.</Text>
                </Card>
                {evaluationSubmissions.map((submission) => (
                  <Card key={submission.id} style={styles.evaluationSubmissionCard}>
                    <View style={styles.evaluationSubmissionHeader}>
                      <View style={styles.evaluationSubmissionMetaWrap}>
                        <Text style={styles.personName}>{submission.targetName}</Text>
                        <Text style={styles.evaluationMeta}>
                          Submitted {format(submission.submittedAt, 'PPP p')} • {submission.responses.length} answer{submission.responses.length === 1 ? '' : 's'}
                        </Text>
                      </View>
                      <View style={styles.typeChip}>
                        <Text style={styles.typeChipText}>{submission.targetType.toUpperCase()}</Text>
                      </View>
                    </View>
                    <View style={styles.evaluationQuestionList}>
                      {submission.responses.map((response) => {
                        const answerKey = `${submission.id}-${response.question}`;
                        const isExpanded = expandedEvaluationAnswerKey === answerKey;

                        return (
                          <TouchableOpacity
                            key={answerKey}
                            activeOpacity={0.9}
                            onPress={() => setExpandedEvaluationAnswerKey((current) => (current === answerKey ? null : answerKey))}
                          >
                            <View style={[styles.evaluationAnswerCard, isExpanded && styles.evaluationAnswerCardActive]}>
                              <View style={styles.evaluationQuestionRow}>
                                <Text style={styles.evaluationFieldLabel}>Question</Text>
                                <Text style={styles.evaluationQuestion}>{response.question}</Text>
                              </View>
                              <View style={styles.evaluationAnswerRow}>
                                <Text style={styles.evaluationFieldLabel}>Answer</Text>
                                <Text style={styles.evaluationAnswer}>{response.answer || 'No response'}</Text>
                              </View>
                              <Text style={styles.evaluationTapHint}>
                                {isExpanded ? 'Tap to hide attendee details' : 'Tap to view attendee details'}
                              </Text>
                              {isExpanded ? (
                                <View style={styles.evaluationExpandedPanel}>
                                  <Text style={styles.personName}>Attendee details</Text>
                                  <Text style={styles.evaluationMeta}>{submission.userName}</Text>
                                  <Text style={styles.evaluationMeta}>{submission.userEmail}</Text>
                                  <Text style={styles.evaluationMeta}>Submission ID: {submission.id}</Text>
                                </View>
                              ) : null}
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </Card>
                ))}
              </>
            )}
          </View>
        ) : (
          <View style={styles.section}>
            <SectionHeader title="Certificate Actions" />
            {event.certificateMode === 'external' ? (
              <Card style={styles.infoCard}>
                <Text style={styles.emptyTitle}>Certificates are handled outside VeriTrack</Text>
                <Text style={styles.emptyCopy}>This event was marked as externally managed, so in-app certificate generation and template-based PDFs are disabled.</Text>
              </Card>
            ) : (
              <>
                {shouldAutoGenerateCertificates ? (
                  <Card style={pendingRemoteAttendance.length > 0 || pendingEvaluationAttendance.length > 0 ? styles.warningCard : styles.infoCard}>
                    {pendingRemoteAttendance.length > 0 || pendingEvaluationAttendance.length > 0 ? (
                      <View style={styles.automationWarningHeader}>
                        <MaterialCommunityIcons name="alert-outline" size={21} color={colors.warning} />
                        <Text style={styles.emptyTitle}>Certificate automation needs attention</Text>
                      </View>
                    ) : (
                      <Text style={styles.emptyTitle}>Certificate automation</Text>
                    )}
                    <Text style={pendingRemoteAttendance.length > 0 || pendingEvaluationAttendance.length > 0 ? styles.warningText : styles.emptyCopy}>
                      {pendingRemoteAttendance.length > 0
                        ? `${pendingRemoteAttendance.length} remote attendee${pendingRemoteAttendance.length === 1 ? '' : 's'} still need evaluation before automatic certificate generation can continue.`
                        : pendingEvaluationAttendance.length > 0
                          ? `${pendingEvaluationAttendance.length} attendee${pendingEvaluationAttendance.length === 1 ? ' still needs to complete the required evaluation' : 's still need to complete their required evaluations'} before automatic certificate generation can continue.`
                          : missingEligibleCertificates.length > 0
                            ? `Automatic generation is enabled. ${missingEligibleCertificates.length} eligible certificate${missingEligibleCertificates.length === 1 ? '' : 's'} will be created when this event is processed.`
                          : 'Automatic generation is enabled and all eligible certificates are already up to date.'}
                    </Text>
                    {pendingEvaluationAttendance.length > 0 ? (
                      <>
                        <TouchableOpacity
                          style={styles.warningRevealButton}
                          onPress={() => setShowPendingEvaluationAttendees((current) => !current)}
                          accessibilityRole="button"
                          accessibilityState={{ expanded: showPendingEvaluationAttendees }}
                          accessibilityLabel={`${showPendingEvaluationAttendees ? 'Hide' : 'Show'} attendees who still need required evaluations`}
                        >
                          <MaterialCommunityIcons name="account-alert-outline" size={18} color={colors.warning} />
                          <Text style={styles.warningRevealText}>
                            {showPendingEvaluationAttendees
                              ? 'Hide attendee list'
                              : `View ${pendingEvaluationAttendeeNames.length} attendee${pendingEvaluationAttendeeNames.length === 1 ? '' : 's'} who need evaluation`}
                          </Text>
                          <MaterialCommunityIcons
                            name={showPendingEvaluationAttendees ? 'chevron-up' : 'chevron-down'}
                            size={20}
                            color={colors.text}
                          />
                        </TouchableOpacity>
                        {showPendingEvaluationAttendees ? (
                          <ScrollView style={styles.warningAttendeeList} nestedScrollEnabled>
                            {pendingEvaluationAttendeeNames.map((name) => (
                              <Text key={name} style={styles.warningAttendeeName}>{name}</Text>
                            ))}
                          </ScrollView>
                        ) : null}
                      </>
                    ) : null}
                  </Card>
                ) : null}

                <Card style={styles.certificateCard}>
                  <Text style={styles.emptyTitle}>Generate certificates for all attendees</Text>
                  <Text style={styles.emptyCopy}>Use this action after attendance has been finalized for the event. Approved remote attendees are included, and required evaluations must be submitted first.</Text>
                  <Text style={styles.emptyCopy}>Current template: {certificateTemplateModeLabel}</Text>
                  {generating ? (
                    <Card style={styles.generationProgressCard}>
                      <Text style={styles.emptyTitle}>Certificate generation in progress</Text>
                      <Text style={styles.progressText}>
                        {generationProgress.total > 0
                          ? `Processing ${generationProgress.completed} of ${generationProgress.total}${generationProgress.currentAttendeeName ? ` · ${generationProgress.currentAttendeeName}` : ''}`
                          : 'Preparing the recipient list…'}
                      </Text>
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${generationProgress.total ? Math.round((generationProgress.completed / generationProgress.total) * 100) : 0}%`,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.progressStats}>
                        <View style={styles.progressStat}>
                          <Text style={styles.progressStatValue}>{generationProgress.alreadyIssued}</Text>
                          <Text style={styles.progressStatLabel}>Already issued</Text>
                        </View>
                        <View style={styles.progressStat}>
                          <Text style={styles.progressStatValue}>{generationProgress.created}</Text>
                          <Text style={styles.progressStatLabel}>Created now</Text>
                        </View>
                        <View style={styles.progressStat}>
                          <Text style={styles.progressStatValue}>{generationProgress.failed}</Text>
                          <Text style={styles.progressStatLabel}>Needs review</Text>
                        </View>
                      </View>
                    </Card>
                  ) : null}
                  <CustomButton title={generating ? 'Preparing...' : 'Generate Certificates'} onPress={handleGenerateCertificates} loading={generating} style={styles.generateButton} />
                  {certificates.length > 0 ? (
                    <CustomButton
                      title={isAdminUser ? 'Open Combined PDF for Printing' : 'Open Combined PDF'}
                      variant="secondary"
                      onPress={handleOpenAllCertificatesPdf}
                    />
                  ) : null}
                  {canEditCertificateTemplate ? (
                    <CustomButton
                      title="Edit Certificate Template"
                      variant="secondary"
                      onPress={() => navigation.navigate('CertificateTemplateEditor', { eventId: event.id })}
                    />
                  ) : null}
                </Card>

                {lastFailures.length ? (
                  <Card style={styles.failureCard}>
                    <Text style={styles.emptyTitle}>Failed attendees</Text>
                    <Text style={styles.emptyCopy}>These participants were skipped. Check each attendee reason below, then retry generation after resolving the listed issue.</Text>
                    {lastFailures.map((failure) => (
                      <Text key={failure.attendee.userId} style={styles.failureText}>
                        {getFailureDisplayName(failure)}: {failure.reason}
                      </Text>
                    ))}
                  </Card>
                ) : null}
              </>
            )}

            <SectionHeader title="Generated Certificates" />
            {certificates.length === 0 ? (
              <Card>
                <Text style={styles.emptyTitle}>No certificates generated yet</Text>
                <Text style={styles.emptyCopy}>Generated certificate files will be listed here with download access.</Text>
              </Card>
            ) : (
              certificates.map((certificate) => (
                <Card key={certificate.id} style={styles.personCard}>
                  <Text style={styles.personName}>{certificate.userName}</Text>
                  <Text style={styles.personMeta}>Issued {format(certificate.issuedAt, 'PPP')}</Text>
                  <View style={styles.certificateActions}>
                    <TouchableOpacity style={styles.linkChip} onPress={() => setViewerCertificate(certificate)}>
                      <Text style={styles.linkChipText}>Open PDF</Text>
                    </TouchableOpacity>
                    {isAdminUser ? (
                      <CustomButton
                        title={deletingCertificateId === certificate.id ? 'Deleting...' : 'Delete Certificate'}
                        variant="danger"
                        style={styles.certificateActionButton}
                        onPress={() => handleDeleteCertificate(certificate)}
                        disabled={deletingCertificateId === certificate.id}
                      />
                    ) : null}
                  </View>
                </Card>
              ))
            )}
          </View>
        )}
      </View>
    </ScrollView>
    <ComPdfViewerModal
      visible={Boolean(viewerCertificate)}
      uri={viewerCertificate?.pdfUrl ?? null}
      title={`${viewerCertificate?.userName ?? 'Attendee'}â€™s certificate`}
      onClose={() => setViewerCertificate(null)}
    />
    <EventAudienceModal
      visible={audienceModalVisible}
      event={event}
      onClose={() => setAudienceModalVisible(false)}
      onSaved={(updates) => {
        setEvent((current) => (current ? { ...current, ...updates } : current));
      }}
    />
    <Modal visible={generating} transparent animationType="fade">
      <View style={styles.generationOverlay}>
        <Card style={styles.generationOverlayCard}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.generationOverlayTitle}>Generating certificates</Text>
          <Text style={styles.emptyCopy}>
            {generationProgress.total > 0
              ? `${generationProgress.completed} of ${generationProgress.total} recipients processed`
              : 'Preparing eligible attendees…'}
          </Text>
          {generationProgress.currentAttendeeName ? (
            <Text style={styles.progressText}>Current attendee: {generationProgress.currentAttendeeName}</Text>
          ) : null}
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${generationProgress.total ? Math.round((generationProgress.completed / generationProgress.total) * 100) : 0}%`,
                },
              ]}
            />
          </View>
          <View style={styles.progressStats}>
            <View style={styles.progressStat}>
              <Text style={styles.progressStatValue}>{generationProgress.alreadyIssued}</Text>
              <Text style={styles.progressStatLabel}>Already issued</Text>
            </View>
            <View style={styles.progressStat}>
              <Text style={styles.progressStatValue}>{generationProgress.created}</Text>
              <Text style={styles.progressStatLabel}>Created now</Text>
            </View>
            <View style={styles.progressStat}>
              <Text style={styles.progressStatValue}>{generationProgress.failed}</Text>
              <Text style={styles.progressStatLabel}>Needs review</Text>
            </View>
          </View>
          <Text style={styles.progressText}>Please keep this screen open while certificate files are being saved.</Text>
        </Card>
      </View>
    </Modal>
    </>
  );
};

export default OrganizerEventDetailsScreen;

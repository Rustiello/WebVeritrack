import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import EventResponseModal from '../../components/EventResponseModal';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import {
  AttendeeStackParamList,
  Attendance,
  Certificate,
  Event,
  EventEvaluationSubmission,
  EventResponse,
  EventResponseStatus,
} from '../../models/types';
import {
  getUserEventAttendanceRecords,
  subscribeToUserEventAttendanceRecords,
} from '../../services/attendanceService';
import { canUserViewEvent } from '../../services/eventAudienceService';
import {
  getUserEventEvaluationSubmissions,
  subscribeToUserEventEvaluationSubmissions,
} from '../../services/eventEvaluationService';
import { hasEvaluationAccess } from '../../services/evaluationAccessService';
import { uploadEventResponseProofImage } from '../../services/eventResponseProofService';
import { setEventResponse, subscribeToUserEventResponse } from '../../services/eventResponseService';
import { getEvent, subscribeToEvent } from '../../services/eventService';
import { subscribeToUserCertificates } from '../../services/certificateService';
import { runWithErrorAlert } from '../../utils/errorHandling';

type Props = NativeStackScreenProps<AttendeeStackParamList, 'EventDetails'>;
type CertificateEvaluationTarget = {
  targetType: 'checkpoint' | 'ending' | 'evaluation';
  targetId: string;
  title: string;
  targetName: string;
  requiredBeforeCertificate: boolean;
  qrActiveAt?: Date | string;
};

const EventDetailsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const { eventId } = route.params;
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [attendanceRecords, setAttendanceRecords] = useState<Attendance[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [evaluationSubmissions, setEvaluationSubmissions] = useState<EventEvaluationSubmission[]>([]);
  const [unlockedEvaluationTargetIds, setUnlockedEvaluationTargetIds] = useState<Set<string>>(new Set());
  const [eventResponse, setEventResponseState] = useState<EventResponse | null>(null);
  const [savingResponse, setSavingResponse] = useState<EventResponseStatus | null>(null);
  const [showExcuseModal, setShowExcuseModal] = useState(false);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    hero: {
      backgroundColor: colors.primary,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['2xl'],
      paddingBottom: spacing['2xl'],
      gap: spacing.sm,
    },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: 'rgba(255,255,255,0.15)',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    backText: { ...typography.label, color: '#fff' },
    badge: {
      alignSelf: 'flex-start',
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    badgeText: { ...typography.caption, color: '#fff', fontWeight: '700' },
    title: { ...typography.title, color: '#fff' },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.86)', lineHeight: 22 },
    body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.lg },
    sectionTitle: { ...typography.bodyStrong },
    sectionCopy: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
    timelineCard: { gap: spacing.md },
    checkpointCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.sm,
    },
    checkpointHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.md,
    },
    checkpointName: { ...typography.bodyStrong },
    statusChip: {
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 5,
      backgroundColor: mode === 'dark' ? 'rgba(148,163,184,0.2)' : '#E2E8F0',
    },
    statusChipText: { ...typography.caption, fontWeight: '700', color: colors.textMuted },
    completedChip: {
      backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7',
    },
    completedChipText: { color: colors.success },
    availableChip: {
      backgroundColor: mode === 'dark' ? 'rgba(59,130,246,0.2)' : '#DBEAFE',
    },
    availableChipText: { color: colors.primary },
    actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    responseCard: { gap: spacing.md },
    requirementCard: { gap: spacing.md },
    requirementList: { gap: spacing.sm },
    requirementRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      alignItems: 'flex-start',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
    },
    requirementIcon: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    requirementIconComplete: { backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.2)' : '#DCFCE7' },
    requirementIconPending: { backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.2)' : '#FEF3C7' },
    requirementLabelWrap: { flex: 1, gap: 2 },
    requirementLabel: { ...typography.bodyStrong },
    requirementDetail: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
    requirementNote: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: mode === 'dark' ? 'rgba(245,158,11,0.3)' : '#FCD34D',
      backgroundColor: mode === 'dark' ? 'rgba(245,158,11,0.12)' : '#FFF7ED',
      padding: spacing.md,
      gap: spacing.xs,
    },
    requirementNoteTitle: { ...typography.bodyStrong, color: colors.text },
    requirementNoteCopy: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
    responseRow: { flexDirection: 'row', gap: spacing.sm },
    responseButton: {
      flex: 1,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    responseButtonActive: { borderColor: colors.primary, backgroundColor: colors.primary },
    responseButtonDisabled: { opacity: 0.6 },
    responseButtonText: { ...typography.label, color: colors.primary, textAlign: 'center' },
    responseButtonTextActive: { color: '#fff' },
    linkButton: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    linkText: { ...typography.label, color: colors.primary },
    noticeCard: { gap: spacing.md },
    noticeInput: {
      minHeight: 96,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      color: colors.text,
      textAlignVertical: 'top',
    },
    statusBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: mode === 'dark' ? 'rgba(59,130,246,0.2)' : '#DBEAFE',
    },
    statusBadgeText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
  });

  useEffect(() => {
    const load = async () => {
      const result = await runWithErrorAlert(
        async () => {
          const fetchedEvent = await getEvent(eventId);
          if (fetchedEvent && !canUserViewEvent(fetchedEvent, userProfile)) {
            setEvent(null);
            Alert.alert('Access restricted', 'This event is not available for your audience group right now.');
            return null;
          }

          setEvent(fetchedEvent);
          if (fetchedEvent && userProfile?.uid) {
            setAttendanceRecords(await getUserEventAttendanceRecords(userProfile.uid, eventId));
            setEvaluationSubmissions(await getUserEventEvaluationSubmissions(userProfile.uid, eventId));
          }
          return fetchedEvent;
        },
        {
          context: 'attendee-event-details-load',
          title: 'Error',
          fallbackMessage: 'Unable to load event details.',
        }
      );
      if (result === undefined) {
        setEvent(null);
      }
      setLoading(false);
    };

    void load();
  }, [eventId, userProfile]);

  useEffect(() => {
    if (!userProfile?.uid) {
      return undefined;
    }

    return subscribeToUserEventAttendanceRecords(userProfile.uid, eventId, setAttendanceRecords);
  }, [eventId, userProfile?.uid]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setEvaluationSubmissions([]);
      return undefined;
    }

    return subscribeToUserEventEvaluationSubmissions(
      userProfile.uid,
      eventId,
      setEvaluationSubmissions
    );
  }, [eventId, userProfile?.uid]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setCertificates([]);
      return undefined;
    }

    return subscribeToUserCertificates(userProfile.uid, setCertificates);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setEventResponseState(null);
      return undefined;
    }

    return subscribeToUserEventResponse(userProfile.uid, eventId, setEventResponseState);
  }, [eventId, userProfile?.uid]);

  useEffect(() => subscribeToEvent(
    eventId,
    (nextEvent) => {
      if (nextEvent && !canUserViewEvent(nextEvent, userProfile)) {
        setEvent(null);
        return;
      }

      setEvent(nextEvent);
    },
    (error) => console.error(error)
  ), [eventId, userProfile]);

  const certificateEvaluationTargets = useMemo<CertificateEvaluationTarget[]>(() => {
    if (!event?.evaluationConfig) {
      return [];
    }

    const explicitForms = event.evaluationConfig.evaluationForms ?? [];
    const targets: CertificateEvaluationTarget[] = explicitForms.map((form) => ({
      targetType: 'evaluation' as const,
      targetId: form.id,
      title: form.title,
      targetName: form.title,
      requiredBeforeCertificate: form.requiredBeforeCertificate,
      qrActiveAt: form.qrActiveAt,
    }));

    if (event.evaluationConfig.requireSpeakerEvaluations && (event.evaluationConfig.speakerQuestions ?? []).length > 0) {
      targets.push({
        targetType: 'checkpoint',
        targetId: 'event-general',
        title: `${event.title} evaluation`,
        targetName: `${event.title} evaluation`,
        requiredBeforeCertificate: true,
      });
    }

    if (event.evaluationConfig.endingEvaluationEnabled && event.evaluationConfig.endingEvaluationRequired) {
      targets.push({
        targetType: 'ending',
        targetId: 'event-ending',
        title: `${event.title} ending evaluation`,
        targetName: `${event.title} ending evaluation`,
        requiredBeforeCertificate: true,
      });
    }

    return targets;
  }, [event]);

  const completedEvaluationTargetIds = useMemo(
    () =>
      new Set(
        evaluationSubmissions
          .map((submission) => `${submission.targetType}:${submission.targetId}`)
      ),
    [evaluationSubmissions]
  );

  useFocusEffect(
    React.useCallback(() => {
      let isActive = true;

      if (!userProfile?.uid) {
        setUnlockedEvaluationTargetIds(new Set());
        return () => {
          isActive = false;
        };
      }

      void Promise.all(
        certificateEvaluationTargets
          .filter((target) => target.targetType === 'evaluation')
          .map(async (target) => ({
            targetId: target.targetId,
            hasAccess: await hasEvaluationAccess({
              eventId,
              userId: userProfile.uid,
              targetType: target.targetType,
              targetId: target.targetId,
            }),
          }))
      ).then((results) => {
        if (!isActive) {
          return;
        }

        setUnlockedEvaluationTargetIds(
          new Set(results.filter((result) => result.hasAccess).map((result) => result.targetId))
        );
      });

      return () => {
        isActive = false;
      };
    }, [certificateEvaluationTargets, eventId, userProfile?.uid])
  );
  const requiredCertificateTargets = useMemo(
    () => certificateEvaluationTargets.filter((target) => target.requiredBeforeCertificate),
    [certificateEvaluationTargets]
  );
  const certificateChecklistItems = useMemo(() => {
    if (!event) {
      return [];
    }

    const items: Array<{ key: string; label: string; detail: string; complete: boolean }> = [];

    items.push({
      key: 'attendance',
      label: 'Record your attendance',
      detail: 'Your attendance must be captured before your certificate can be released.',
      complete: attendanceRecords.length > 0,
    });

    if (requiredCertificateTargets.length > 0) {
      const completedRequiredCertificateTargetCount = requiredCertificateTargets.filter((target) =>
        completedEvaluationTargetIds.has(`${target.targetType}:${target.targetId}`)
      ).length;

      items.push({
        key: 'evaluations',
        label: 'Submit required evaluations',
        detail: `${completedRequiredCertificateTargetCount}/${requiredCertificateTargets.length} required evaluation${requiredCertificateTargets.length === 1 ? '' : 's'} completed.`,
        complete: completedRequiredCertificateTargetCount === requiredCertificateTargets.length,
      });
    }

    return items;
  }, [attendanceRecords, completedEvaluationTargetIds, event, requiredCertificateTargets]);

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
        <Text style={styles.sectionCopy}>Event not found.</Text>
      </View>
    );
  }

  const evaluationTiming = event.evaluationConfig?.certificateEvaluationTiming ?? 'afterEvent';
  const usesSpeakerQrTiming = evaluationTiming === 'perSpeaker' || evaluationTiming === 'both';
  const certificateChecklistComplete = certificateChecklistItems.length > 0 && certificateChecklistItems.every((item) => item.complete);
  const hasGeneratedCertificate = certificates.some((certificate) => certificate.eventId === event.id);
  const evaluationSectionTitle =
    evaluationTiming === 'perSpeaker'
      ? 'Speaker evaluations'
      : evaluationTiming === 'both'
        ? 'Combined evaluations'
        : 'Certificate evaluations';
  const evaluationSectionCopy =
    evaluationTiming === 'perSpeaker'
      ? 'Scan the active QR during each speaker session, then answer the evaluation before your certificate can be generated.'
      : evaluationTiming === 'both'
        ? 'Some evaluations use speaker QR windows and others appear after the event. Complete all required forms before your certificate can be generated.'
        : 'Complete these evaluations before VeriTrack can generate your certificate.';
  const hasCheckedIn = attendanceRecords.length > 0;
  const showAttendanceResponseCard = (event.status === 'upcoming' || event.status === 'live') && !hasCheckedIn && !eventResponse;

  const saveResponse = async (
    status: EventResponseStatus,
    excuseNote?: string,
    excusePhotoUri?: string
  ) => {
    if (!userProfile?.uid) {
      return;
    }

    const success = await runWithErrorAlert(
      async () => {
        setSavingResponse(status);
        const excusePhotoUrl = excusePhotoUri
          ? await uploadEventResponseProofImage(event.id, userProfile.uid, excusePhotoUri)
          : undefined;

        await setEventResponse(event.id, userProfile.uid, status, {
          userName: userProfile.displayName,
          userEmail: userProfile.email,
          excuseNote,
          excusePhotoUrl,
        });
        return true;
      },
      {
        context: 'attendee-event-response-save',
        title: 'Unable to save response',
      }
    );
    setSavingResponse(null);
    if (!success) return;
  };

  const handleResponsePress = (status: EventResponseStatus) => {
    if (hasCheckedIn) {
      return;
    }

    if (status === 'going') {
      void saveResponse(status);
      return;
    }

    Alert.alert(
      "Can't attend",
      'We would like to know why. Can you answer a short form so it can count as your excuse letter?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Skip Form', onPress: () => void saveResponse('declined') },
        { text: 'Answer Form', onPress: () => setShowExcuseModal(true) },
      ]
    );
  };

  const handleOpenEvaluation = (target: CertificateEvaluationTarget) => {
    void (async () => {
      const isQrGatedEvaluation =
        target.targetType === 'evaluation'
        && usesSpeakerQrTiming
        && Boolean(target.qrActiveAt);

      const alreadySubmitted = completedEvaluationTargetIds.has(`${target.targetType}:${target.targetId}`);
      const hasCachedAccess = userProfile?.uid
        ? await hasEvaluationAccess({
            eventId: event.id,
            userId: userProfile.uid,
            targetType: target.targetType,
            targetId: target.targetId,
          })
        : false;

      if (isQrGatedEvaluation && !alreadySubmitted && !hasCachedAccess) {
        navigation.navigate('QRScanner', {
          eventId: event.id,
          scanPurpose: 'speakerEvaluation',
          evaluationTargetId: target.targetId,
        });
        return;
      }

      navigation.navigate('EventEvaluation', {
        eventId: event.id,
        targetType: target.targetType,
        targetId: target.targetId,
        targetName: target.targetName,
        scanVerified: isQrGatedEvaluation || alreadySubmitted || hasCachedAccess ? true : undefined,
      });
    })();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>SEMINAR - {event.status.toUpperCase()}</Text>
        </View>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.subtitle}>{event.description}</Text>
      </View>

      <View style={styles.body}>
        {certificateChecklistItems.length > 0 ? (
          <Card style={styles.requirementCard}>
            <Text style={styles.sectionTitle}>Certificate checklist</Text>
            <Text style={styles.sectionCopy}>Complete every required item before your certificate can be issued.</Text>
            <View style={styles.requirementList}>
              {certificateChecklistItems.map((item) => (
                <View key={item.key} style={styles.requirementRow}>
                  <View style={[styles.requirementIcon, item.complete ? styles.requirementIconComplete : styles.requirementIconPending]}>
                    <MaterialCommunityIcons
                      name={item.complete ? 'check' : 'clock-outline'}
                      size={14}
                      color={item.complete ? colors.success : colors.warning}
                    />
                  </View>
                  <View style={styles.requirementLabelWrap}>
                    <Text style={styles.requirementLabel}>{item.label}</Text>
                    <Text style={styles.requirementDetail}>{item.detail}</Text>
                  </View>
                </View>
              ))}
            </View>
            {hasGeneratedCertificate ? (
              <View style={styles.requirementNote}>
                <Text style={styles.requirementNoteTitle}>Your certificate is ready</Text>
                <Text style={styles.requirementNoteCopy}>
                  Your certificate has been generated. Check your Certificate Vault to view or download it.
                </Text>
                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={() => navigation.navigate('AttendeeTabs', { screen: 'Certificates' })}
                  accessibilityRole="button"
                  accessibilityLabel="Open Certificate Vault"
                >
                  <Text style={styles.linkText}>Open Certificate Vault</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {event.status === 'completed' && !certificateChecklistComplete ? (
              <View style={styles.requirementNote}>
                <Text style={styles.requirementNoteTitle}>Action needed before your certificate is released</Text>
                <Text style={styles.requirementNoteCopy}>
                  Please comply with the remaining requirements first. If the event has already ended, please go to your professor for advice.
                </Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        {showAttendanceResponseCard ? (
          <Card style={styles.responseCard}>
            <Text style={styles.sectionTitle}>Attendance response</Text>
            <Text style={styles.sectionCopy}>
              Let the organizer know whether you are going to this event. Once you answer, this card will hide from your view.
            </Text>
            <View style={styles.responseRow}>
              {([
                ['going', "I'm Going"],
                ['declined', "I Can't Attend"],
              ] as const).map(([status, label]) => {
                const isDisabled = savingResponse !== null || hasCheckedIn;

                return (
                  <TouchableOpacity
                    key={status}
                    style={[styles.responseButton, isDisabled && styles.responseButtonDisabled]}
                    onPress={() => handleResponsePress(status)}
                    disabled={isDisabled}
                  >
                    <Text style={styles.responseButtonText}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        ) : null}

        {certificateEvaluationTargets.length > 0 ? (
          <Card style={styles.responseCard}>
            <Text style={styles.sectionTitle}>{evaluationSectionTitle}</Text>
            <Text style={styles.sectionCopy}>{evaluationSectionCopy}</Text>
            {certificateEvaluationTargets.map((target) => {
                  const isCompleted = completedEvaluationTargetIds.has(`${target.targetType}:${target.targetId}`);
                  const isPerSpeakerEvaluation = usesSpeakerQrTiming
                    && target.targetType === 'evaluation'
                    && Boolean(target.qrActiveAt);
                  const hasScannedEvaluationQr = unlockedEvaluationTargetIds.has(target.targetId);
                  const isEvaluationActive = !target.qrActiveAt || new Date(target.qrActiveAt) <= new Date();
                  const canOpenNow = !isPerSpeakerEvaluation || isEvaluationActive;
                  const isUpdateLocked = event.status === 'completed' && isCompleted;
                  const buttonTitle = isCompleted || (isPerSpeakerEvaluation && hasScannedEvaluationQr)
                    ? isUpdateLocked
                      ? 'Evaluation locked'
                      : 'Update your answer'
                    : isPerSpeakerEvaluation
                      ? isEvaluationActive
                        ? `Scan ${target.title} QR`
                        : 'Wait for QR'
                      : 'Open Evaluation';
                  return (
                    <View key={`${target.targetType}-${target.targetId}`} style={styles.checkpointCard}>
                      <View style={styles.checkpointHeader}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.checkpointName}>{target.title}</Text>
                      <Text style={styles.sectionCopy}>
                        {usesSpeakerQrTiming && target.qrActiveAt
                          ? `QR active at ${format(new Date(target.qrActiveAt), 'PPP p')}. Scan it during that window to answer this evaluation and unlock your certificate flow.`
                          : target.requiredBeforeCertificate
                            ? 'Answer this first before your certificate can be generated.'
                            : 'This evaluation is optional, but you can still submit it now.'}
                      </Text>
                    </View>
                    <View style={[styles.statusChip, isCompleted && styles.completedChip]}>
                      <Text style={[styles.statusChipText, isCompleted && styles.completedChipText]}>
                        {isCompleted ? 'SUBMITTED' : 'PENDING'}
                      </Text>
                    </View>
                  </View>
                  <CustomButton
                    title={buttonTitle}
                    variant="secondary"
                    disabled={!canOpenNow || isUpdateLocked}
                    onPress={() =>
                      handleOpenEvaluation({
                        targetType: target.targetType,
                        targetId: target.targetId,
                        title: target.title,
                        targetName: target.title,
                        requiredBeforeCertificate: target.requiredBeforeCertificate,
                        qrActiveAt: target.qrActiveAt,
                      })
                    }
                  />
                </View>
              );
            })}
          </Card>
        ) : null}

        <CustomButton
          title={
            hasCheckedIn
              ? 'Already Checked In'
              : event.status === 'live'
                ? 'Scan QR to Check In'
                : 'Scan unavailable'
          }
          onPress={() => navigation.navigate('QRScanner', { eventId: event.id })}
          disabled={event.status !== 'live' || hasCheckedIn}
        />

        <Card style={styles.timelineCard}>
          <Text style={styles.sectionTitle}>Attendance status</Text>
          <Text style={styles.sectionCopy}>
            {attendanceRecords.length > 0
              ? 'Your attendance has already been recorded.'
              : 'You have not checked in yet.'}
          </Text>

          <Text style={styles.sectionCopy}>
            {attendanceRecords[0]
              ? `Attendance recorded ${format(attendanceRecords[0].scannedAt, 'PPP p')}.`
              : 'Scan the live event QR while you are within the allowed radius.'}
          </Text>
        </Card>
      </View>

      <EventResponseModal
        visible={showExcuseModal}
        loading={savingResponse === 'declined'}
        initialValue={eventResponse?.excuseNote}
        initialPhotoUri={eventResponse?.excusePhotoUrl}
        onClose={() => setShowExcuseModal(false)}
        onSkip={() => {
          void saveResponse('declined').finally(() => setShowExcuseModal(false));
        }}
        onSubmit={(excuseNote, photoUri) => {
          void saveResponse('declined', excuseNote, photoUri).finally(() => setShowExcuseModal(false));
        }}
      />
    </ScrollView>
  );
};

export default EventDetailsScreen;

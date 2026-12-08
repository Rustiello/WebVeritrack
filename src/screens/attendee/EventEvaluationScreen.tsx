import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import Checkbox from 'expo-checkbox';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import LikertScaleSelector from '../../components/LikertScaleSelector';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import {
  AttendeeStackParamList,
  Event,
  EventCertificateEvaluation,
  EventEvaluationSubmission,
  RemoteFormQuestion,
} from '../../models/types';
import { getUserEventEvaluationSubmissions, saveEventEvaluationSubmission } from '../../services/eventEvaluationService';
import { clearEvaluationAccess, hasEvaluationAccess } from '../../services/evaluationAccessService';
import { getEvent } from '../../services/eventService';
import { runWithErrorAlert } from '../../utils/errorHandling';

type Props = NativeStackScreenProps<AttendeeStackParamList, 'EventEvaluation'>;

const EventEvaluationScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const { eventId, targetType, targetId, targetName } = route.params;
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [event, setEvent] = useState<Event | null>(null);
  const [evaluationForm, setEvaluationForm] = useState<EventCertificateEvaluation | null>(null);
  const [existingSubmission, setExistingSubmission] = useState<EventEvaluationSubmission | null>(null);
  const [cachedScanVerified, setCachedScanVerified] = useState(false);
  const [verificationLoaded, setVerificationLoaded] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkboxAnswers, setCheckboxAnswers] = useState<Record<string, string[]>>({});

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing['3xl'] },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    hero: {
      backgroundColor: colors.primary,
      borderRadius: radius.xl,
      padding: spacing.xl,
      gap: spacing.sm,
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
      marginBottom: spacing.xs,
    },
    backButtonText: { ...typography.label, color: '#fff' },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    title: { ...typography.title, color: '#fff' },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)', lineHeight: 22 },
    sectionTitle: { ...typography.bodyStrong },
    sectionCopy: { ...typography.body, color: colors.textMuted, lineHeight: 20 },
    infoCard: {
      gap: spacing.sm,
      backgroundColor: mode === 'dark' ? 'rgba(148,163,184,0.12)' : colors.surfaceMuted,
      borderColor: colors.border,
    },
    questionCard: { gap: spacing.sm },
    prompt: { ...typography.bodyStrong },
    textInput: {
      minHeight: 54,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      color: colors.text,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      textAlignVertical: 'top',
    },
    checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    checkboxLabel: { ...typography.body, flex: 1, color: colors.text },
    answerSummary: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.sm,
    },
    answerRow: { gap: spacing.xs },
    answerQuestion: { ...typography.label, color: colors.text },
    answerValue: { ...typography.body, color: colors.textMuted },
    statusChip: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7',
    },
    statusChipText: { ...typography.caption, color: colors.success, fontWeight: '700' },
    emptyState: { alignItems: 'center', paddingVertical: spacing['3xl'], gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body, color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
  });

  useEffect(() => {
    let active = true;

    void (async () => {
      await runWithErrorAlert(
        async () => {
          const [fetchedEvent, submissions] = await Promise.all([
            getEvent(eventId),
            userProfile?.uid ? getUserEventEvaluationSubmissions(userProfile.uid, eventId) : Promise.resolve([]),
          ]);

          if (!active) {
            return null;
          }

          setEvent(fetchedEvent);

          const submission = submissions.find(
            (item) => item.targetType === targetType && item.targetId === targetId
          ) ?? null;
          setExistingSubmission(submission);
          const cachedVerified = userProfile?.uid
            ? await hasEvaluationAccess({
                eventId,
                userId: userProfile.uid,
                targetType,
                targetId,
              })
            : false;
          setCachedScanVerified(cachedVerified);

          const questionSet =
            targetType === 'evaluation'
              ? fetchedEvent?.evaluationConfig?.evaluationForms?.find((form) => form.id === targetId) ?? null
              : null;
          setEvaluationForm(questionSet);

          const fallbackQuestions = fetchedEvent?.evaluationConfig
            ? (targetType === 'ending'
              ? fetchedEvent.evaluationConfig.endingQuestions
              : fetchedEvent.evaluationConfig.speakerQuestions)
            : [];
          const questionsToLoad = targetType === 'evaluation' ? questionSet?.questions ?? [] : fallbackQuestions;

          const initialAnswers: Record<string, string> = {};
          const initialCheckboxAnswers: Record<string, string[]> = {};

          questionsToLoad.forEach((question, index) => {
            const savedAnswer = submission?.responses[index]?.answer ?? '';
            if (question.type === 'checkbox') {
              initialCheckboxAnswers[question.id] = savedAnswer
                .split(',')
                .map((value) => value.trim())
                .filter(Boolean);
            } else {
              initialAnswers[question.id] = savedAnswer;
            }
          });

          setAnswers(initialAnswers);
          setCheckboxAnswers(initialCheckboxAnswers);

          setVerificationLoaded(true);
          return fetchedEvent;
        },
        {
          context: 'event-evaluation-load',
          title: 'Unable to load evaluation',
          fallbackMessage: 'Please try again in a moment.',
        }
      );

      if (active) {
        setLoading(false);
        setVerificationLoaded(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [eventId, targetId, targetType, userProfile?.uid]);

  const questions = useMemo<RemoteFormQuestion[]>(
    () => {
      if (targetType === 'evaluation') {
        return evaluationForm?.questions ?? [];
      }

      if (!event?.evaluationConfig) {
        return [];
      }

      return targetType === 'ending'
        ? event.evaluationConfig.endingQuestions
        : event.evaluationConfig.speakerQuestions;
    },
    [event?.evaluationConfig, evaluationForm?.questions, targetType]
  );
  const qrActiveAt = evaluationForm?.qrActiveAt ? new Date(evaluationForm.qrActiveAt) : null;
  const evaluationTiming = event?.evaluationConfig?.certificateEvaluationTiming ?? 'afterEvent';
  const scanVerified = route.params.scanVerified === true;
  const hasVerifiedAccess = scanVerified || cachedScanVerified || Boolean(existingSubmission);
  const isPerSpeakerEvaluation =
    targetType === 'evaluation'
    && (evaluationTiming === 'perSpeaker' || evaluationTiming === 'both')
    && Boolean(qrActiveAt);
  const isEvaluationActive = !qrActiveAt || qrActiveAt.getTime() <= Date.now();
  const requiresQrScan = isPerSpeakerEvaluation;
  const canOpenEvaluation = !requiresQrScan || hasVerifiedAccess;
  const isUpdateLocked = event?.status === 'completed' && Boolean(existingSubmission);

  const targetStatusLabel = existingSubmission ? 'Submitted' : 'Pending';
  const isCheckpointEvaluation = targetType === 'checkpoint';

  const toggleCheckboxAnswer = (question: RemoteFormQuestion, option: string) => {
    setCheckboxAnswers((current) => {
      const selected = current[question.id] ?? [];
      return {
        ...current,
        [question.id]: selected.includes(option)
          ? selected.filter((item) => item !== option)
          : [...selected, option],
      };
    });
  };

  const unansweredRequiredQuestion = useMemo(
    () =>
      questions.find((question) => {
        if (!question.required) {
          return false;
        }

        if (question.type === 'checkbox') {
          return (checkboxAnswers[question.id] ?? []).length === 0;
        }

        return !(answers[question.id] ?? '').trim();
      }),
    [answers, checkboxAnswers, questions]
  );

  const handleSubmit = async () => {
    if (!event || !userProfile?.uid) {
      Alert.alert('Unavailable', 'Please sign in and try again.');
      return;
    }

    if (isUpdateLocked) {
      Alert.alert('Evaluation locked', 'This event has finished, so submitted evaluations can no longer be changed.');
      return;
    }

    if (!questions.length) {
      Alert.alert('Evaluation unavailable', 'This event does not have any evaluation questions configured yet.');
      return;
    }

    if (unansweredRequiredQuestion) {
      Alert.alert('Complete the form', 'Please answer all required evaluation questions before submitting.');
      return;
    }

    const responsePayload = questions.map((question) => ({
      question: question.prompt,
      answer: question.type === 'checkbox'
        ? (checkboxAnswers[question.id] ?? []).join(', ')
        : (answers[question.id] ?? '').trim(),
    }));

    const success = await runWithErrorAlert(
      async () => {
        setSubmitting(true);
        await saveEventEvaluationSubmission({
          eventId: event.id,
          userId: userProfile.uid,
          userName: userProfile.displayName,
          userEmail: userProfile.email,
          targetType,
          targetId,
          targetName,
          responses: responsePayload,
        });

        Alert.alert(
          'Evaluation submitted',
          existingSubmission ? 'Your evaluation has been updated.' : 'Your evaluation has been saved.'
        );
        await clearEvaluationAccess({
          eventId: event.id,
          userId: userProfile.uid,
          targetType,
          targetId,
        });
        navigation.goBack();
        return true;
      },
      {
        context: 'event-evaluation-submit',
        title: 'Unable to submit evaluation',
        fallbackMessage: 'We could not submit your evaluation right now.',
      }
    );

    setSubmitting(false);
    if (!success) {
      return;
    }
  };

  const handleBackPress = () => {
    navigation.navigate('EventDetails', { eventId });
  };

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!event) {
    return (
      <View style={styles.loadingState}>
        <Text style={styles.sectionCopy}>Evaluation form not found.</Text>
      </View>
    );
  }

  if (!loading && !verificationLoaded) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (requiresQrScan && !canOpenEvaluation) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <TouchableOpacity style={styles.backButton} onPress={handleBackPress} activeOpacity={0.85}>
            <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.eyebrow}>Certificate Evaluation</Text>
          <Text style={styles.title}>{evaluationForm?.title ?? targetName}</Text>
          <Text style={styles.subtitle}>
            Scan the active evaluation QR first. The questions will open after a successful scan during the allowed window.
          </Text>
        </View>

        <Card style={styles.infoCard}>
          <Text style={styles.sectionTitle}>QR required</Text>
          <Text style={styles.sectionCopy}>
            This evaluation cannot be answered directly. Open the QR scanner and scan the organizer’s evaluation QR code first.
          </Text>
          <CustomButton
            title="Open QR Scanner"
            onPress={() =>
              navigation.navigate('QRScanner', {
                eventId,
                scanPurpose: 'speakerEvaluation',
                evaluationTargetId: targetType === 'evaluation' ? targetId : undefined,
              })
            }
          />
        </Card>
      </ScrollView>
    );
  }

  if (isPerSpeakerEvaluation && !isEvaluationActive) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <TouchableOpacity style={styles.backButton} onPress={handleBackPress} activeOpacity={0.85}>
            <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.eyebrow}>Certificate Evaluation</Text>
          <Text style={styles.title}>{evaluationForm?.title ?? targetName}</Text>
          <Text style={styles.subtitle}>
            This QR is not active yet. Please scan again at the scheduled time to answer the evaluation and unlock your certificate.
          </Text>
        </View>

        <Card style={styles.infoCard}>
          <Text style={styles.sectionTitle}>QR activation time</Text>
          <Text style={styles.sectionCopy}>
            {qrActiveAt
              ? `This evaluation becomes active on ${format(qrActiveAt, 'PPP p')}.`
              : 'This evaluation will become active when the organizer opens the QR.'}
          </Text>
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={handleBackPress} activeOpacity={0.85}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Certificate Evaluation</Text>
        <Text style={styles.title}>{evaluationForm?.title ?? targetName}</Text>
        <Text style={styles.subtitle}>
          {evaluationTiming === 'afterEvent'
              ? 'Please answer this first before your certificate can be generated.'
              : evaluationTiming === 'both'
                ? 'This evaluation is part of a combined flow. Answer it now if it has a speaker QR window, or after the event if it does not.'
            : evaluationForm?.requiredBeforeCertificate === false
              ? 'This evaluation is optional, but your feedback still helps the event team.'
              : 'Submit this evaluation so the event can complete its certificate requirements.'}
        </Text>
      </View>

      <Card style={styles.infoCard}>
        <Text style={styles.sectionTitle}>Evaluation status</Text>
        <View style={styles.statusChip}>
          <Text style={styles.statusChipText}>{targetStatusLabel.toUpperCase()}</Text>
        </View>
        <Text style={styles.sectionCopy}>
          {existingSubmission
            ? isUpdateLocked
              ? `Submitted on ${format(existingSubmission.submittedAt, 'PPP p')}. This evaluation is locked because the event has finished.`
              : `Submitted on ${format(existingSubmission.submittedAt, 'PPP p')}. You can update your answers until the event finishes.`
            : 'Your evaluation has not been submitted yet.'}
        </Text>
      </Card>

      {questions.length > 0 ? (
        questions.map((question) => (
          <Card key={question.id} style={styles.questionCard}>
            <Text style={styles.prompt}>
              {question.prompt}
              {question.required ? ' *' : ''}
            </Text>
            {question.type === 'checkbox' ? (
              (question.options ?? []).length > 0 ? (
                (question.options ?? []).map((option) => (
                  <View key={`${question.id}-${option}`} style={styles.checkboxRow}>
                    <Checkbox
                      value={(checkboxAnswers[question.id] ?? []).includes(option)}
                      onValueChange={() => toggleCheckboxAnswer(question, option)}
                      color={colors.primary}
                      disabled={isUpdateLocked}
                    />
                    <Text style={styles.checkboxLabel}>{option}</Text>
                  </View>
                ))
              ) : (
                <Text style={styles.sectionCopy}>This checkbox question does not have any options yet.</Text>
              )
            ) : question.type === 'likert' ? (
              <LikertScaleSelector
                options={question.options}
                value={answers[question.id] ?? ''}
                onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
                disabled={isUpdateLocked}
              />
            ) : (
              <TextInput
                style={[styles.textInput, { minHeight: 96 }]}
                multiline
                placeholder="Type your answer"
                placeholderTextColor={colors.textSoft}
                value={answers[question.id] ?? ''}
                onChangeText={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
                editable={!isUpdateLocked}
              />
            )}
          </Card>
        ))
      ) : (
        <Card style={styles.emptyState}>
          <MaterialCommunityIcons name="clipboard-text-outline" size={32} color={colors.primary} />
          <Text style={styles.emptyTitle}>No evaluation questions yet</Text>
          <Text style={styles.emptyCopy}>
            The organizer turned on this evaluation, but did not add any questions yet.
          </Text>
        </Card>
      )}

      {questions.length > 0 ? (
        <CustomButton
          title={submitting ? 'Submitting...' : isUpdateLocked ? 'Evaluation locked' : existingSubmission ? 'Update Evaluation' : 'Submit Evaluation'}
          onPress={() => void handleSubmit()}
          loading={submitting}
          disabled={submitting || !canOpenEvaluation || isUpdateLocked}
        />
      ) : null}
    </ScrollView>
  );
};

export default EventEvaluationScreen;

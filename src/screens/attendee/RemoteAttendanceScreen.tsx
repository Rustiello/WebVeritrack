import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Checkbox from 'expo-checkbox';
import * as ImagePicker from 'expo-image-picker';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import LikertScaleSelector from '../../components/LikertScaleSelector';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { AttendeeStackParamList, Event, RemoteFormQuestion } from '../../models/types';
import { addAttendance, hasAttended } from '../../services/attendanceService';
import { uploadAttendanceProofImage } from '../../services/attendanceProofService';
import { getEvent } from '../../services/eventService';
import { runWithErrorAlert } from '../../utils/errorHandling';
import { getCurrentPositionWithFallback } from '../../utils/location';

type Props = NativeStackScreenProps<AttendeeStackParamList, 'RemoteAttendance'>;

const RemoteAttendanceScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { userProfile } = useAuth();
  const { eventId, checkpointId } = route.params;
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkboxAnswers, setCheckboxAnswers] = useState<Record<string, string[]>>({});
  const [photoUri, setPhotoUri] = useState<string | null>(null);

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
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    sectionTitle: { ...typography.bodyStrong },
    sectionCopy: { ...typography.body, color: colors.textMuted },
    questionCard: { gap: spacing.sm },
    prompt: { ...typography.bodyStrong },
    textInput: {
      minHeight: 52,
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
    checkboxLabel: { ...typography.body, flex: 1 },
    proofCard: { gap: spacing.sm },
    proofImage: { width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
    proofPlaceholder: {
      height: 180,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderStyle: 'dashed',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      gap: spacing.sm,
      backgroundColor: colors.surfaceMuted,
    },
    proofPlaceholderTitle: { ...typography.bodyStrong, textAlign: 'center' },
    proofPlaceholderCopy: { ...typography.caption, color: colors.textMuted, textAlign: 'center' },
    actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    actionButton: {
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
    actionButtonText: { ...typography.label, color: colors.primary },
  });

  useEffect(() => {
    const load = async () => {
      const eventData = await runWithErrorAlert(
        () => getEvent(eventId),
        {
          context: 'remote-attendance-load',
          title: 'Unable to load form',
          fallbackMessage: 'Please try scanning again.',
        }
      );
      if (eventData !== undefined) {
        setEvent(eventData);
      }
      setLoading(false);
    };

    void load();
  }, [eventId]);

  const questions = event?.remoteAttendanceForm?.questions ?? [];
  const requirePhotoProof = event?.remoteAttendanceForm?.requirePhotoProof ?? false;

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

  const pickProofImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Photo library access is needed to upload proof.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const unansweredRequiredQuestion = useMemo(
    () =>
      questions.find((question) => {
        if (!question.required) return false;
        if (question.type === 'checkbox') {
          return (checkboxAnswers[question.id] ?? []).length === 0;
        }
        return !(answers[question.id] ?? '').trim();
      }),
    [answers, checkboxAnswers, questions]
  );

  const handleSubmit = async () => {
    if (!event || !userProfile?.uid) {
      Alert.alert('Unable to submit', 'Please return and try scanning again.');
      return;
    }

    if (!event.remoteAttendanceForm?.enabled) {
      Alert.alert('Remote attendance disabled', 'This event does not accept remote attendance requests.');
      return;
    }

    if (event.status !== 'live') {
      Alert.alert('Event not live', 'Remote attendance can only be submitted while the event is live.');
      return;
    }

    if (unansweredRequiredQuestion) {
      Alert.alert('Complete the form', 'Please answer all required remote attendance questions.');
      return;
    }

    if (requirePhotoProof && !photoUri) {
      Alert.alert('Photo proof required', 'Please upload the required proof photo before submitting.');
      return;
    }

    const success = await runWithErrorAlert(
      async () => {
        setSubmitting(true);

        const alreadyAttended = await hasAttended(userProfile.uid, eventId, checkpointId);
        if (alreadyAttended) {
          Alert.alert('Already submitted', 'You already have an attendance record for this event.');
          return true;
        }

        let photoProofUrl: string | undefined;
        if (photoUri) {
          photoProofUrl = await uploadAttendanceProofImage(eventId, userProfile.uid, photoUri, checkpointId);
        }

        const lastLocation = await getCurrentPositionWithFallback(undefined, 4_000).catch(() => null);

        await addAttendance({
          eventId,
          userId: userProfile.uid,
          userName: userProfile.displayName,
          userEmail: userProfile.email,
          type: 'remote',
          scannedAt: new Date(),
          userLocation: lastLocation
            ? { latitude: lastLocation.coords.latitude, longitude: lastLocation.coords.longitude }
            : undefined,
          evaluationResponses: questions.map((question) => ({
            question: question.prompt,
            answer: question.type === 'checkbox'
              ? (checkboxAnswers[question.id] ?? []).join(', ')
              : (answers[question.id] ?? '').trim(),
          })),
          photoProofUrl,
          reviewStatus: 'pending',
          isAnomaly: false,
          checkpointId,
          recordedByUid: userProfile.uid,
          recordedByName: userProfile.displayName,
          attendanceSource: 'self-scan',
          syncStatus: 'synced',
          deviceTimestamp: new Date(),
        } as any);

        Alert.alert(
          'Remote attendance submitted',
          'Your request was submitted for organizer review. You will need approval before this attendance is counted.',
          [{ text: 'Done', onPress: () => navigation.goBack() }]
        );
        return true;
      },
      {
        context: 'remote-attendance-submit',
        title: 'Submission failed',
        fallbackMessage: 'We could not submit your remote attendance right now.',
      }
    );
    setSubmitting(false);
    if (!success) return;
  };

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!event || !event.remoteAttendanceForm?.enabled) {
    return (
      <View style={styles.loadingState}>
        <Text style={styles.sectionCopy}>Remote attendance is not available for this event.</Text>
      </View>
    );
  }

  const handleBackPress = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigation.navigate('AttendeeTabs');
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={handleBackPress} activeOpacity={0.85}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Remote Attendance</Text>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.subtitle}>
          {event.remoteAttendanceForm.instructions?.trim()
            || 'You are outside the venue radius. Complete this organizer-defined form so your attendance can be reviewed manually.'}
        </Text>
      </View>

      {questions.length > 0 ? (
        questions.map((question) => (
          <Card key={question.id} style={styles.questionCard}>
            <Text style={styles.prompt}>
              {question.prompt}
              {question.required ? ' *' : ''}
            </Text>
            {question.type === 'checkbox' ? (
              (question.options ?? []).map((option) => (
                <View key={`${question.id}-${option}`} style={styles.checkboxRow}>
                  <Checkbox
                    value={(checkboxAnswers[question.id] ?? []).includes(option)}
                    onValueChange={() => toggleCheckboxAnswer(question, option)}
                    color={colors.primary}
                  />
                  <Text style={styles.checkboxLabel}>{option}</Text>
                </View>
              ))
            ) : question.type === 'likert' ? (
              <LikertScaleSelector
                options={question.options}
                value={answers[question.id] ?? ''}
                onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
              />
            ) : (
              <TextInput
                style={[styles.textInput, { minHeight: 96 }]}
                multiline
                placeholder="Type your answer"
                placeholderTextColor={colors.textSoft}
                value={answers[question.id] ?? ''}
                onChangeText={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
              />
            )}
          </Card>
        ))
      ) : (
        <Card>
          <Text style={styles.sectionTitle}>No extra questions configured</Text>
          <Text style={styles.sectionCopy}>This organizer only requires the basic remote submission details below.</Text>
        </Card>
      )}

      <Card style={styles.proofCard}>
        <Text style={styles.sectionTitle}>
          Photo Proof
          {requirePhotoProof ? ' *' : ''}
        </Text>
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={styles.proofImage} resizeMode="cover" />
        ) : (
          <View style={styles.proofPlaceholder}>
            <MaterialCommunityIcons name="image-outline" size={28} color={colors.primary} />
            <Text style={styles.proofPlaceholderTitle}>Add supporting photo proof</Text>
            <Text style={styles.proofPlaceholderCopy}>
              {requirePhotoProof
                ? 'This event requires a photo upload before remote attendance can be submitted.'
                : 'Optional but recommended if you want to provide extra proof for organizer review.'}
            </Text>
          </View>
        )}
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.actionButton} onPress={() => void pickProofImage()}>
            <MaterialCommunityIcons name="image-plus-outline" size={18} color={colors.primary} />
            <Text style={styles.actionButtonText}>{photoUri ? 'Change Photo' : 'Upload Photo'}</Text>
          </TouchableOpacity>
          {photoUri ? (
            <TouchableOpacity style={styles.actionButton} onPress={() => setPhotoUri(null)}>
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.primary} />
              <Text style={styles.actionButtonText}>Remove</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </Card>

      <CustomButton
        title={submitting ? 'Submitting...' : 'Submit Remote Attendance'}
        onPress={handleSubmit}
        loading={submitting}
      />
    </ScrollView>
  );
};

export default RemoteAttendanceScreen;

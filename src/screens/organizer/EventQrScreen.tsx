import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';
import QRCode from 'react-native-qrcode-svg';

import Card from '../../components/Card';
import { useAppTheme } from '../../context/ThemeContext';
import { Event, EventCertificateEvaluation, OrganizerStackParamList } from '../../models/types';
import {
  generateDynamicQrValue,
  getQrRefreshIntervalMs,
  getSecondsUntilNextQrRotation,
} from '../../services/dynamicQrService';
import { getEvent } from '../../services/eventService';

type Props = NativeStackScreenProps<OrganizerStackParamList, 'EventQr'>;

const getEvaluationModeLabel = (evaluation: EventCertificateEvaluation) =>
  evaluation.mode === 'speaker1'
    ? 'Speaker 1'
    : evaluation.mode === 'speaker2'
      ? 'Speaker 2'
      : evaluation.mode === 'speaker3'
        ? 'Speaker 3'
        : evaluation.mode === 'speaker4'
          ? 'Speaker 4'
          : 'Evaluation';

const EventQrScreen: React.FC<Props> = ({ route, navigation }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { eventId } = route.params;
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrTimestamp, setQrTimestamp] = useState(Date.now());
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | undefined>(undefined);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { gap: spacing.lg, paddingBottom: spacing['3xl'] },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    hero: {
      backgroundColor: colors.primary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['2xl'],
      paddingBottom: spacing.xl,
      gap: spacing.md,
    },
    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    closeButton: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    title: { ...typography.title, color: '#fff' },
    body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
    qrCard: { alignItems: 'center', gap: spacing.md, padding: spacing.xl },
    qrCodeWrap: {
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: '#fff',
    },
    qrCountdown: { ...typography.caption, color: colors.textMuted },
    qrHint: { ...typography.body, textAlign: 'center', lineHeight: 22 },
    emptyText: { ...typography.body, textAlign: 'center', lineHeight: 22 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    chip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    chipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    chipText: { ...typography.caption, color: colors.textMuted },
    chipTextActive: { color: colors.primary },
    toggleCard: { gap: spacing.sm },
    toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
    toggleTitle: { ...typography.bodyStrong },
    toggleCopy: { ...typography.caption, color: colors.textMuted, flex: 1, lineHeight: 18 },
  });

  useEffect(() => {
    void (async () => {
      try {
        const nextEvent = await getEvent(eventId);
        setEvent(nextEvent);
      } finally {
        setLoading(false);
      }
    })();
  }, [eventId]);

  useEffect(() => {
    const interval = setInterval(() => setQrTimestamp(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const certificateEvaluationForms = useMemo(
    () => event?.evaluationConfig?.evaluationForms ?? [],
    [event?.evaluationConfig?.evaluationForms]
  );
  const speakerEvaluationForms = useMemo(
    () => certificateEvaluationForms.filter((item) => Boolean(item.qrActiveAt)),
    [certificateEvaluationForms]
  );
  const selectedEvaluation: EventCertificateEvaluation | undefined = useMemo(
    () => speakerEvaluationForms.find((item) => item.id === selectedEvaluationId),
    [selectedEvaluationId, speakerEvaluationForms]
  );
  const qrPurpose = selectedEvaluation
    ? `Speaker evaluation · ${selectedEvaluation.title}`
    : 'Attendance';
  const now = qrTimestamp;
  const selectedEvaluationIsActive = Boolean(
    selectedEvaluation
    && event?.status === 'live'
    && (!selectedEvaluation.qrActiveAt || new Date(selectedEvaluation.qrActiveAt) <= new Date(now))
  );
  const selectedEvaluationDetails = selectedEvaluation
    ? `${getEvaluationModeLabel(selectedEvaluation)} · ${selectedEvaluation.title}`
    : null;

  const dynamicQrValue = useMemo(
    () =>
      event
        ? generateDynamicQrValue({
            eventId: event.id,
            checkpointId: selectedEvaluation ? `evaluation:${selectedEvaluation.id}` : undefined,
            makeUp: false,
            seed: event.qrCodeData,
            timestamp: qrTimestamp,
          })
        : '',
    [event, qrTimestamp, selectedEvaluation]
  );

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
        <Text style={styles.emptyText}>Event not found.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <View style={styles.topRow}>
          <Text style={styles.eyebrow}>{qrPurpose} QR</Text>
          <TouchableOpacity style={styles.closeButton} onPress={() => navigation.goBack()}>
            <MaterialCommunityIcons name="close" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
        <Text style={styles.title}>{event.title}</Text>
      </View>

      <View style={styles.body}>
        {event.evaluationConfig?.certificateEvaluationTiming !== 'afterEvent' && speakerEvaluationForms.length > 0 ? (
          <Card>
            <Text style={styles.qrHint}>Choose whether to display the attendance QR or a speaker evaluation QR.</Text>
            <View style={styles.chipRow}>
              <TouchableOpacity
                style={[styles.chip, !selectedEvaluationId && styles.chipActive]}
                onPress={() => setSelectedEvaluationId(undefined)}
              >
                <Text style={[styles.chipText, !selectedEvaluationId && styles.chipTextActive]}>
                  Attendance QR
                </Text>
              </TouchableOpacity>
              {speakerEvaluationForms.map((evaluation) => {
                const isActive = selectedEvaluationId === evaluation.id;
                return (
                  <TouchableOpacity
                    key={evaluation.id}
                    style={[styles.chip, isActive && styles.chipActive]}
                    onPress={() => setSelectedEvaluationId(evaluation.id)}
                  >
                    <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                      {getEvaluationModeLabel(evaluation)} · {evaluation.title}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        ) : null}

        {selectedEvaluation && event.evaluationConfig?.certificateEvaluationTiming !== 'afterEvent' ? (
          <Card style={styles.toggleCard}>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleTitle}>{selectedEvaluationDetails} QR</Text>
                <Text style={styles.toggleCopy}>
                  {selectedEvaluation.qrActiveAt
                    ? `Available: ${format(new Date(selectedEvaluation.qrActiveAt), 'PPP p')}\nExpiration: ${format(event.endDate, 'PPP p')}`
                    : `Available while the event is live.\nExpiration: ${format(event.endDate, 'PPP p')}`}
                </Text>
              </View>
            </View>
          </Card>
        ) : null}

        <Card style={styles.qrCard}>
          {selectedEvaluation ? (
            selectedEvaluationIsActive ? (
              <>
                <Text style={styles.qrHint}>{qrPurpose}</Text>
                <View style={styles.qrCodeWrap}>
                  <QRCode value={dynamicQrValue} size={240} />
                </View>
                <Text style={styles.qrCountdown}>Refreshes in {getSecondsUntilNextQrRotation(qrTimestamp)}s</Text>
                <Text style={styles.qrHint}>
                  {selectedEvaluationDetails} QR. Attendees can scan this to answer {selectedEvaluation.title}
                  {selectedEvaluation.requiredBeforeCertificate ? ' before their certificate can be generated.' : '.'}
                </Text>
              </>
            ) : event.status === 'live' ? (
              <Text style={styles.emptyText}>
                This evaluation QR is not active yet. Select another evaluation or wait until the active time.
              </Text>
            ) : (
              <Text style={styles.emptyText}>This event has ended. Evaluation QR access is closed.</Text>
            )
          ) : event.status === 'live' ? (
            <>
              <Text style={styles.qrHint}>{qrPurpose}</Text>
              <View style={styles.qrCodeWrap}>
                <QRCode value={dynamicQrValue} size={240} />
              </View>
              <Text style={styles.qrCountdown}>Refreshes in {getSecondsUntilNextQrRotation(qrTimestamp)}s</Text>
              <Text style={styles.qrHint}>
                General event QR. This code rotates every {Math.floor(getQrRefreshIntervalMs() / 1000)} seconds while the event is live.
              </Text>
            </>
          ) : event.status === 'completed' ? (
            <Text style={styles.emptyText}>This event has ended. QR check-in is closed.</Text>
          ) : (
            <Text style={styles.emptyText}>This event has not started yet. The QR will appear once the event is live.</Text>
          )}
        </Card>
      </View>
    </ScrollView>
  );
};

export default EventQrScreen;

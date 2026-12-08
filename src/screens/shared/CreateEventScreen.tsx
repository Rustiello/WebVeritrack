import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { MapViewComponent, MarkerComponent } from '../../components/EventLocationMap';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import DateTimeInput from '../../components/DateTimeInput';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import {
  CertificateEvaluationTiming,
  CertificateTemplate,
  EventCertificateEvaluation,
  EventCertificateEvaluationMode,
  RemoteFormQuestion,
  RemoteFormQuestionType,
  VeriTrackUser,
  isAdminRole,
} from '../../models/types';
import { getAllUsers } from '../../services/authService';
import { PROFESSOR_EMAIL_REGEX } from '../../services/csvEmailService';
import {
  DEFAULT_LIKERT_OPTIONS,
  LIKERT_AGREEMENT_OPTIONS,
  LIKERT_QUALITY_OPTIONS,
  SPEAKER_LIKERT_TEMPLATE_PROMPTS,
} from '../../services/eventEvaluationService';
import {
  FREE_ELECTIVE_AUDIENCE_LABEL,
  FREE_ELECTIVE_AUDIENCE_TAG,
  getNormalizedDepartments,
  getNormalizedSections,
  getNormalizedYears,
} from '../../services/eventAudienceService';
import {
  DEFAULT_FREE_ELECTIVE_MASTER_LIST,
  subscribeToFreeElectiveMasterList,
} from '../../services/freeElectiveMasterListService';
import {
  clearCreateEventDraft,
  CreateEventDraftForm,
  getCreateEventDraft,
  saveCreateEventDraft,
} from '../../services/eventDraftService';
import { uploadEventCoverImage } from '../../services/eventImageService';
import {
  createEvent,
  getDeviceTimeZone,
  getEvent,
  getEventStatusFromDates,
  updateEvent,
} from '../../services/eventService';
import { DEFAULT_SIGNUP_POLICY, getSignupPolicyDepartmentOptions, subscribeToSignupPolicy } from '../../services/signupPolicyService';
import {
  getCurrentPositionWithFallback,
  LOCATION_SERVICES_DISABLED_ERROR,
} from '../../utils/location';
import { useResponsiveLayout } from '../../utils/responsive';

type QuestionType = RemoteFormQuestionType;
type Region = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};
type MapPressEvent = {
  nativeEvent: {
    coordinate: {
      latitude: number;
      longitude: number;
    };
  };
};

type EventFormState = CreateEventDraftForm;

const createRemoteQuestion = (
  type: QuestionType = 'text',
  prompt = ''
): RemoteFormQuestion => ({
  id: `question-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  prompt,
  type,
  required: true,
  options:
    type === 'checkbox'
      ? ['']
      : type === 'likert'
        ? [...DEFAULT_LIKERT_OPTIONS]
        : undefined,
});

const getEvaluationModeLabel = (mode: EventCertificateEvaluationMode) =>
  mode === 'speaker1'
    ? 'Speaker 1'
    : mode === 'speaker2'
      ? 'Speaker 2'
      : mode === 'speaker3'
        ? 'Speaker 3'
        : mode === 'speaker4'
          ? 'Speaker 4'
          : 'After event';

const getEvaluationModeTitle = (mode: EventCertificateEvaluationMode) =>
  mode === 'speaker1'
    ? 'Speaker 1 Evaluation'
    : mode === 'speaker2'
      ? 'Speaker 2 Evaluation'
      : mode === 'speaker3'
        ? 'Speaker 3 Evaluation'
        : mode === 'speaker4'
          ? 'Speaker 4 Evaluation'
      : 'After Event Evaluation';

const isSpeakerEvaluationMode = (mode?: EventCertificateEvaluationMode) =>
  mode === 'speaker1' || mode === 'speaker2' || mode === 'speaker3' || mode === 'speaker4';

const getEvaluationTimingFromForms = (forms: EventCertificateEvaluation[]): CertificateEvaluationTiming => {
  const hasSpeakerForm = forms.some(
    (form) => isSpeakerEvaluationMode(form.mode) || Boolean(form.qrActiveAt)
  );
  const hasAfterEventForm = forms.some((form) => form.mode === 'afterEvent' || (!form.mode && !form.qrActiveAt));

  if (hasSpeakerForm && hasAfterEventForm) {
    return 'both';
  }

  if (hasSpeakerForm) {
    return 'perSpeaker';
  }

  return 'afterEvent';
};

const getDefaultEvaluationMode = (forms: EventCertificateEvaluation[]): EventCertificateEvaluationMode => {
  const hasSpeaker1 = forms.some((form) => form.mode === 'speaker1');
  const hasSpeaker2 = forms.some((form) => form.mode === 'speaker2');
  const hasSpeaker3 = forms.some((form) => form.mode === 'speaker3');
  const hasSpeaker4 = forms.some((form) => form.mode === 'speaker4');

  if (!hasSpeaker1) {
    return 'speaker1';
  }

  if (!hasSpeaker2) {
    return 'speaker2';
  }

  if (!hasSpeaker3) {
    return 'speaker3';
  }

  if (!hasSpeaker4) {
    return 'speaker4';
  }

  return 'afterEvent';
};

const getFallbackSpeakerMode = (index: number): EventCertificateEvaluationMode =>
  index === 0 ? 'speaker1'
    : index === 1 ? 'speaker2'
      : index === 2 ? 'speaker3'
        : 'speaker4';

const createEvaluationFormDraft = (index: number, mode: EventCertificateEvaluationMode): EventCertificateEvaluation => ({
  id: `evaluation-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
  title: getEvaluationModeTitle(mode),
  requiredBeforeCertificate: true,
  questions: [createRemoteQuestion('text')],
  qrActiveAt: mode === 'afterEvent' ? undefined : formatDateTimeLocal(new Date()),
  mode,
});

const formatDateTimeLocal = (value: Date) => {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    return '';
  }

  const offset = value.getTimezoneOffset();
  return new Date(value.getTime() - offset * 60_000).toISOString().slice(0, 16);
};

const parseDateTimeLocal = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);

  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute] = match;
  const parsed = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    0,
    0
  );

  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDateTimeDisplay = (value: string) => {
  const parsed = parseDateTimeLocal(value);
  if (!parsed) {
    return 'Select date and time';
  }

  return parsed.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const formatStoredDateTime = (value?: Date | string) => {
  if (!value) {
    return '';
  }

  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : formatDateTimeLocal(parsed);
};

const DEFAULT_REGION: Region = {
  latitude: 14.5995,
  longitude: 120.9842,
  latitudeDelta: 0.01,
  longitudeDelta: 0.01,
};

const mergeDateAndTime = (datePart: Date, timePart: Date) => {
  const merged = new Date(datePart);
  merged.setHours(timePart.getHours(), timePart.getMinutes(), 0, 0);
  return merged;
};

const buildDefaultForm = (): EventFormState => ({
  title: '',
  description: '',
  venueName: '',
  venueAddress: '',
  startDate: formatDateTimeLocal(new Date()),
  endDate: formatDateTimeLocal(new Date(Date.now() + 2 * 60 * 60 * 1000)),
  latitude: '',
  longitude: '',
  radius: '100',
  eventType: 'seminar',
  remoteAttendanceEnabled: false,
  remoteAttendanceInstructions: '',
  remotePhotoProofRequired: true,
  certificateMode: 'app',
  certificateEvaluationTiming: 'afterEvent',
  requireSpeakerEvaluations: false,
  endingEvaluationEnabled: false,
  endingEvaluationRequired: false,
  professorId: '',
  professorName: '',
  professorEmail: '',
});

const shouldPersistDraft = ({
  defaultForm,
  form,
  certificateEvaluationTiming,
  selectedDepartments,
  selectedAudienceTags,
  selectedYears,
  selectedSections,
  remoteQuestions,
  certificateEvaluationForms,
  coverImageUri,
}: {
  defaultForm: EventFormState;
  form: EventFormState;
  certificateEvaluationTiming: CertificateEvaluationTiming;
  selectedDepartments: string[];
  selectedAudienceTags: string[];
  selectedYears: string[];
  selectedSections: string[];
  remoteQuestions: RemoteFormQuestion[];
  certificateEvaluationForms: EventCertificateEvaluation[];
  coverImageUri: string | null;
}) =>
  Boolean(
    form.title.trim()
    || form.description.trim()
    || form.venueName.trim()
    || form.venueAddress.trim()
    || form.latitude.trim()
    || form.longitude.trim()
    || form.startDate !== defaultForm.startDate
    || form.endDate !== defaultForm.endDate
    || form.radius !== '100'
    || form.remoteAttendanceEnabled
    || form.remoteAttendanceInstructions.trim()
    || !form.remotePhotoProofRequired
    || form.certificateMode !== 'app'
    || certificateEvaluationTiming !== 'afterEvent'
    || selectedDepartments.length > 0
    || selectedAudienceTags.length > 0
    || selectedYears.length > 0
    || selectedSections.length > 0
    || remoteQuestions.length > 0
    || certificateEvaluationForms.length > 0
    || Boolean(coverImageUri)
  );

const deriveEvaluationForms = (config?: {
  evaluationForms?: EventCertificateEvaluation[];
  requireSpeakerEvaluations?: boolean;
  speakerQuestions?: RemoteFormQuestion[];
  endingEvaluationEnabled?: boolean;
  endingEvaluationRequired?: boolean;
  endingQuestions?: RemoteFormQuestion[];
}): EventCertificateEvaluation[] => {
  const explicitForms = (config?.evaluationForms ?? [])
    .map((form, index) => ({
      id: form.id?.trim() || `evaluation-${index + 1}`,
      title: form.title?.trim() || `Evaluation ${index + 1}`,
      requiredBeforeCertificate: Boolean(form.requiredBeforeCertificate ?? true),
      questions: form.questions ?? [],
      qrActiveAt: form.qrActiveAt,
    }))
    .filter((form) => form.questions.length > 0);

  if (explicitForms.length > 0) {
    return explicitForms;
  }

  const fallbackForms: EventCertificateEvaluation[] = [];

  if (config?.requireSpeakerEvaluations && (config.speakerQuestions?.length ?? 0) > 0) {
    fallbackForms.push({
      id: 'speaker-evaluation',
      title: 'Speaker Evaluation',
      requiredBeforeCertificate: true,
      questions: config.speakerQuestions ?? [],
    });
  }

  if (config?.endingEvaluationEnabled && (config.endingQuestions?.length ?? 0) > 0) {
    fallbackForms.push({
      id: 'ending-evaluation',
      title: 'Ending Evaluation',
      requiredBeforeCertificate: Boolean(config.endingEvaluationRequired),
      questions: config.endingQuestions ?? [],
    });
  }

  return fallbackForms;
};

const CreateEventScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isWide } = useResponsiveLayout();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { userProfile } = useAuth();
  const hasAccess = useOrganizerAccess();
  const dashboardRoute = isAdminRole(userProfile?.role) ? 'AdminDashboard' : 'OrganizerTabs';
  const editingEventId = route.params?.eventId as string | undefined;
  const defaultForm = useMemo(() => buildDefaultForm(), []);
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(Boolean(editingEventId));
  const [error, setError] = useState('');
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [draftRestoredAt, setDraftRestoredAt] = useState<Date | null>(null);
  const [evaluationModePickerVisible, setEvaluationModePickerVisible] = useState(false);
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedAudienceTags, setSelectedAudienceTags] = useState<string[]>([]);
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [certificateTemplate, setCertificateTemplate] = useState<CertificateTemplate>('classic');
  const [remoteQuestions, setRemoteQuestions] = useState<RemoteFormQuestion[]>([]);
  const [certificateEvaluationForms, setCertificateEvaluationForms] = useState<EventCertificateEvaluation[]>([]);
  const [coverImageUri, setCoverImageUri] = useState<string | null>(null);
  const [mapDraftRegion, setMapDraftRegion] = useState<Region>(DEFAULT_REGION);
  const [mapViewType, setMapViewType] = useState<'standard' | 'satellite'>('standard');
  const [deviceTime, setDeviceTime] = useState(() => Date.now());
  const [signupAudienceDepartments, setSignupAudienceDepartments] = useState<string[]>(
    getSignupPolicyDepartmentOptions(DEFAULT_SIGNUP_POLICY)
  );
  const [signupPolicyYears, setSignupPolicyYears] = useState<string[]>(DEFAULT_SIGNUP_POLICY.levelOptions);
  const [masterListYears, setMasterListYears] = useState<string[]>(DEFAULT_FREE_ELECTIVE_MASTER_LIST.years);
  const [masterListSections, setMasterListSections] = useState<string[]>(DEFAULT_FREE_ELECTIVE_MASTER_LIST.sections);
  const [professorOptions, setProfessorOptions] = useState<VeriTrackUser[]>([]);
  const useFullscreenAndroidMapModal = false;
  const [form, setForm] = useState<EventFormState>(defaultForm);
  // The Android Maps key is consumed when the native app is built; Expo does
  // not expose it in Constants at runtime. Checking it here therefore
  // incorrectly disables the picker in release/dev-client Android builds even
  // when the key is present in AndroidManifest.xml.
  const canUseMapPicker = Boolean(MapViewComponent && MarkerComponent);
  const certificateEvaluationTiming = useMemo(
    () => getEvaluationTimingFromForms(certificateEvaluationForms),
    [certificateEvaluationForms]
  );
  const schedulePreview = useMemo(() => {
    const startDate = parseDateTimeLocal(form.startDate);
    const endDate = parseDateTimeLocal(form.endDate);

    return startDate && endDate && endDate > startDate
      ? getEventStatusFromDates(startDate, endDate, new Date(deviceTime))
      : null;
  }, [deviceTime, form.endDate, form.startDate]);

  const departmentOptions = useMemo(
    () => getNormalizedDepartments([...signupAudienceDepartments, ...selectedDepartments]),
    [selectedDepartments, signupAudienceDepartments]
  );

  const yearOptions = useMemo(
    () => getNormalizedYears([...signupPolicyYears, ...masterListYears, ...selectedYears]),
    [masterListYears, selectedYears, signupPolicyYears]
  );

  const sectionOptions = useMemo(
    () => getNormalizedSections([...masterListSections, ...selectedSections]),
    [masterListSections, selectedSections]
  );

  useEffect(() => {
    const interval = setInterval(() => setDeviceTime(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToSignupPolicy(
      (policy) => {
        setSignupAudienceDepartments(getSignupPolicyDepartmentOptions(policy));
        setSignupPolicyYears(policy.levelOptions);
      },
      () => {
        setSignupAudienceDepartments(getSignupPolicyDepartmentOptions(DEFAULT_SIGNUP_POLICY));
        setSignupPolicyYears(DEFAULT_SIGNUP_POLICY.levelOptions);
      }
    );

    const unsubscribeMasterList = subscribeToFreeElectiveMasterList(
      (config) => {
        setMasterListYears(config.years);
        setMasterListSections(config.sections);
      },
      () => {
        setMasterListYears(DEFAULT_FREE_ELECTIVE_MASTER_LIST.years);
        setMasterListSections(DEFAULT_FREE_ELECTIVE_MASTER_LIST.sections);
      }
    );

    return () => {
      unsubscribe();
      unsubscribeMasterList();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getAllUsers()
      .then((users) => {
        if (!active) {
          return;
        }
        const eligible = users
          .filter((item) => isAdminRole(item.role) || item.role === 'organizer')
          .sort((a, b) => (a.displayName || a.email).localeCompare(b.displayName || b.email));
        setProfessorOptions(eligible);
      })
      .catch(() => {
        if (active) {
          setProfessorOptions([]);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const load = async () => {
      if (!userProfile?.uid) {
        setInitializing(false);
        return;
      }

      try {
        if (!editingEventId) {
          const draft = await getCreateEventDraft(userProfile.uid);
          if (draft) {
            const restoredForms = draft.certificateEvaluationForms.map((evaluationForm, index) => ({
              ...evaluationForm,
              mode:
                evaluationForm.mode
                ?? (evaluationForm.qrActiveAt ? getFallbackSpeakerMode(index) : 'afterEvent'),
            }));
            setForm({
              ...draft.form,
              eventType: 'seminar',
              certificateEvaluationTiming: draft.form.certificateEvaluationTiming ?? draft.certificateEvaluationTiming ?? 'afterEvent',
              professorId: draft.form.professorId || userProfile.uid,
              professorName: draft.form.professorName || userProfile.displayName,
              professorEmail: draft.form.professorEmail || userProfile.email,
            });
            setCertificateTemplate(draft.certificateTemplate);
            setSelectedDepartments(draft.selectedDepartments);
            setSelectedAudienceTags(draft.selectedAudienceTags);
            setSelectedYears(draft.selectedYears ?? []);
            setSelectedSections(draft.selectedSections ?? []);
            setRemoteQuestions(draft.remoteQuestions);
            setCertificateEvaluationForms(restoredForms);
            setCoverImageUri(draft.coverImageUri);
            setDraftRestoredAt(draft.updatedAt);
            setDraftStatus('saved');
          } else {
            setForm({
              ...defaultForm,
              professorId: userProfile.uid,
              professorName: userProfile.displayName,
              professorEmail: userProfile.email,
            });
            setCertificateTemplate('classic');
            setSelectedDepartments([]);
            setSelectedAudienceTags([]);
            setSelectedYears([]);
            setSelectedSections([]);
            setRemoteQuestions([]);
            setCertificateEvaluationForms([]);
            setCoverImageUri(null);
            setDraftRestoredAt(null);
            setDraftStatus('idle');
          }
          return;
        }

        const event = await getEvent(editingEventId);
        if (!event) {
          setError('The event could not be found.');
          return;
        }

        setForm({
          title: event.title,
          description: event.description,
          venueName: event.venueName,
          venueAddress: event.venueAddress ?? '',
          startDate: formatDateTimeLocal(event.startDate),
          endDate: formatDateTimeLocal(event.endDate),
          latitude: String(event.location.latitude),
          longitude: String(event.location.longitude),
          radius: String(event.allowedRadius),
          eventType: 'seminar',
          remoteAttendanceEnabled: event.remoteAttendanceForm?.enabled ?? false,
          remoteAttendanceInstructions: event.remoteAttendanceForm?.instructions ?? '',
          remotePhotoProofRequired: event.remoteAttendanceForm?.requirePhotoProof ?? true,
          certificateMode: event.certificateMode ?? 'app',
          certificateEvaluationTiming:
            event.evaluationConfig?.certificateEvaluationTiming
            ?? (deriveEvaluationForms(event.evaluationConfig).some((form) => Boolean(form.qrActiveAt))
              ? 'perSpeaker'
              : 'afterEvent'),
          requireSpeakerEvaluations: false,
          endingEvaluationEnabled: false,
          endingEvaluationRequired: false,
          professorId: event.professorId ?? '',
          professorName: event.professorName ?? '',
          professorEmail: event.professorEmail ?? '',
        });
        setCertificateTemplate(event.certificateTemplate ?? 'classic');
        setSelectedDepartments(event.visibleToDepartments ?? []);
        setSelectedAudienceTags(event.visibleToAudienceTags ?? []);
        setSelectedYears(event.visibleToYears ?? []);
        setSelectedSections(event.visibleToSections ?? []);
        setRemoteQuestions(event.remoteAttendanceForm?.questions ?? []);
        setCertificateEvaluationForms(
          deriveEvaluationForms(event.evaluationConfig).map((form, index) => ({
            ...form,
            mode: form.mode ?? (form.qrActiveAt ? getFallbackSpeakerMode(index) : 'afterEvent'),
            qrActiveAt: formatStoredDateTime(form.qrActiveAt),
          }))
        );
        setCoverImageUri(event.coverImageUrl ?? null);
        setDraftRestoredAt(null);
        setDraftStatus('idle');
      } catch (loadError) {
        console.error(loadError);
        setError('Unable to load this event right now.');
      } finally {
        setInitializing(false);
      }
    };

    void load();
  }, [defaultForm, editingEventId, userProfile?.uid]);

  useEffect(() => {
    if (editingEventId || initializing || !userProfile?.uid) {
      return;
    }

    const persist = async () => {
      try {
        const shouldSave = shouldPersistDraft({
          defaultForm,
          form,
          certificateEvaluationTiming,
          selectedDepartments,
          selectedAudienceTags,
          selectedYears,
          selectedSections,
          remoteQuestions,
          certificateEvaluationForms,
          coverImageUri,
        });

        if (!shouldSave) {
          await clearCreateEventDraft(userProfile.uid);
          setDraftStatus('idle');
          setDraftRestoredAt(null);
          return;
        }

        setDraftStatus('saving');
        await saveCreateEventDraft(userProfile.uid, {
          form,
          selectedDepartments,
          selectedAudienceTags,
          selectedYears,
          selectedSections,
          certificateTemplate,
          certificateEvaluationTiming,
          remoteQuestions,
          speakerEvaluationQuestions: [],
          endingEvaluationQuestions: [],
          certificateEvaluationForms,
          coverImageUri: coverImageUri?.startsWith('http') ? coverImageUri : null,
        });
        setDraftStatus('saved');
        setDraftRestoredAt(new Date());
      } catch (draftError) {
        console.error('Failed to persist create-event draft:', draftError);
        setDraftStatus('error');
      }
    };

    const timeoutId = setTimeout(() => {
      void persist();
    }, 800);

    return () => clearTimeout(timeoutId);
  }, [
    certificateTemplate,
    certificateEvaluationTiming,
    coverImageUri,
    defaultForm,
    editingEventId,
    form,
    initializing,
    certificateEvaluationForms,
    remoteQuestions,
    selectedAudienceTags,
    selectedDepartments,
    selectedSections,
    selectedYears,
    userProfile?.uid,
  ]);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing['3xl'] },
    hero: {
      backgroundColor: colors.primary,
      borderRadius: radius.xl,
      padding: spacing.xl,
      gap: spacing.sm,
    },
    heroEyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.8)',
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
    heroTitle: { ...typography.title, color: '#fff' },
    heroCopy: { ...typography.body, color: 'rgba(255,255,255,0.86)' },
    heroStatus: { ...typography.caption, color: 'rgba(255,255,255,0.76)' },
    row: { flexDirection: 'row', gap: spacing.md },
    scheduleFields: { gap: spacing.md },
    flex: { flex: 1 },
    sectionTitle: { ...typography.bodyStrong, marginBottom: spacing.sm },
    sectionCopy: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.md, lineHeight: 18 },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      paddingVertical: spacing.sm,
    },
    settingBlock: {
      gap: spacing.xs,
      paddingVertical: spacing.sm,
    },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    switchCopy: { flex: 1, minWidth: 0, paddingRight: spacing.sm },
    switchTitle: { ...typography.bodyStrong },
    switchText: { ...typography.caption, color: colors.textMuted, lineHeight: 18, flexShrink: 1 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    chip: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      backgroundColor: colors.surfaceMuted,
    },
    chipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    chipText: { ...typography.caption, color: colors.textMuted },
    chipTextActive: { color: colors.primary },
    checkpointCard: { gap: spacing.sm },
    evaluationTimingBadge: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
      borderWidth: 1,
    },
    evaluationTimingBadgeText: {
      ...typography.caption,
      fontWeight: '700',
    },
    speakerTimingBadge: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    speakerTimingBadgeText: {
      color: colors.primary,
    },
    afterEventTimingBadge: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
    },
    afterEventTimingBadgeText: {
      color: colors.textMuted,
    },
    checkpointHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.md,
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
    },
    pickerField: {
      minHeight: 54,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    pickerFieldLabel: {
      ...typography.label,
      marginBottom: spacing.sm,
    },
    pickerFieldValue: {
      ...typography.body,
      color: colors.text,
      lineHeight: 22,
    },
    pickerFieldHint: {
      ...typography.caption,
      color: colors.textMuted,
      marginTop: spacing.sm,
    },
    compactPickerField: {
      minHeight: 54,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      justifyContent: 'center',
    },
    compactPickerValue: {
      ...typography.body,
      color: colors.text,
    },
    coverTouchable: {
      borderRadius: radius.lg,
      overflow: 'hidden',
      marginBottom: spacing.md,
    },
    coverPreview: {
      width: '100%',
      height: 220,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceMuted,
    },
    coverPlaceholder: {
      height: 180,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    coverPlaceholderTitle: { ...typography.bodyStrong, textAlign: 'center' },
    coverPlaceholderCopy: { ...typography.caption, color: colors.textMuted, textAlign: 'center' },
    locationActions: { gap: spacing.sm, marginBottom: spacing.lg },
    coordinateSummary: {
      ...typography.caption,
      color: colors.textMuted,
      marginTop: -spacing.sm,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
      justifyContent: isWide ? 'center' : 'flex-end',
      paddingHorizontal: isWide ? spacing.lg : 0,
    },
    modalBackdropAndroid: {
      backgroundColor: colors.background,
      justifyContent: 'flex-start',
    },
    modalCard: {
      width: '100%',
      maxWidth: isWide ? 600 : undefined,
      alignSelf: 'center',
      backgroundColor: colors.background,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderBottomLeftRadius: isWide ? radius.xl : 0,
      borderBottomRightRadius: isWide ? radius.xl : 0,
      padding: spacing.lg,
      gap: spacing.md,
      maxHeight: '90%',
    },
    modalCardAndroid: {
      flex: 1,
      borderTopLeftRadius: 0,
      borderTopRightRadius: 0,
      maxHeight: '100%',
      paddingTop: spacing.xl,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    modalTitle: { ...typography.bodyStrong },
    modeOption: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.xs,
    },
    modeOptionTitle: { ...typography.bodyStrong },
    modeOptionCopy: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
    mapTypeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    modalMap: {
      width: '100%',
      height: 320,
      minHeight: 280,
      flexShrink: 0,
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    modalMapAndroid: {
      flex: 1,
      height: undefined,
      minHeight: 320,
    },
    modalActions: { gap: spacing.sm },
    errorCard: {
      backgroundColor: 'rgba(239,68,68,0.1)',
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.error,
      padding: spacing.md,
    },
    errorText: { ...typography.body, color: colors.error },
    actionRow: { gap: spacing.md },
    evaluationActionRow: { marginBottom: spacing.md },
  });

  const updateForm = (key: keyof typeof form, value: string | boolean) => {
    setError('');
    setForm((current) => ({ ...current, [key]: value }));
  };

  const toggleDepartment = (department: string) => {
    setSelectedDepartments((current) =>
      current.includes(department)
        ? current.filter((item) => item !== department)
        : [...current, department]
    );
  };

  const toggleAudienceTag = (audienceTag: string) => {
    setSelectedAudienceTags((current) =>
      current.includes(audienceTag)
        ? current.filter((item) => item !== audienceTag)
        : [...current, audienceTag]
    );
  };

  const toggleYear = (year: string) => {
    setSelectedYears((current) =>
      current.includes(year)
        ? current.filter((item) => item !== year)
        : [...current, year]
    );
  };

  const toggleSection = (section: string) => {
    setSelectedSections((current) =>
      current.includes(section)
        ? current.filter((item) => item !== section)
        : [...current, section]
    );
  };

  const addRemoteQuestion = (type: QuestionType) =>
    setRemoteQuestions((current) => [...current, createRemoteQuestion(type)]);

  const updateRemoteQuestion = (questionId: string, updates: Partial<RemoteFormQuestion>) =>
    setRemoteQuestions((current) =>
      current.map((question) => (question.id === questionId ? { ...question, ...updates } : question))
    );

  const removeRemoteQuestion = (questionId: string) =>
    setRemoteQuestions((current) => current.filter((question) => question.id !== questionId));

  const addCertificateEvaluationForm = (mode?: EventCertificateEvaluationMode) => {
    const nextMode = mode ?? getDefaultEvaluationMode(certificateEvaluationForms);
    setCertificateEvaluationForms((current) => [
      ...current,
      createEvaluationFormDraft(current.length, nextMode),
    ]);
  };

  const openCertificateEvaluationModePicker = () => {
    setError('');
    setEvaluationModePickerVisible(true);
  };

  const createEvaluationWithMode = (mode: EventCertificateEvaluationMode) => {
    addCertificateEvaluationForm(mode);
    setEvaluationModePickerVisible(false);
  };

  const updateCertificateEvaluationForm = (formId: string, updates: Partial<EventCertificateEvaluation>) =>
    setCertificateEvaluationForms((current) =>
      current.map((form) => (form.id === formId ? { ...form, ...updates } : form))
    );

  const updateCertificateEvaluationFormMode = (formId: string, mode: EventCertificateEvaluationMode) =>
    setCertificateEvaluationForms((current) =>
      current.map((form) =>
        form.id === formId
          ? {
              ...form,
              mode,
              qrActiveAt: mode === 'afterEvent' ? undefined : form.qrActiveAt ?? formatDateTimeLocal(new Date()),
            }
          : form
      )
    );

  const removeCertificateEvaluationForm = (formId: string) =>
    setCertificateEvaluationForms((current) => current.filter((form) => form.id !== formId));

  const addCertificateEvaluationQuestion = (formId: string, type: QuestionType) =>
    setCertificateEvaluationForms((current) =>
      current.map((form) =>
        form.id === formId ? { ...form, questions: [...form.questions, createRemoteQuestion(type)] } : form
      )
    );

  const addSpeakerLikertRubric = (formId: string) =>
    setCertificateEvaluationForms((current) =>
      current.map((form) => {
        if (form.id !== formId) {
          return form;
        }

        const existingNonEmptyQuestions = form.questions.filter((question) => question.prompt.trim().length > 0);
        const existingPrompts = new Set(
          existingNonEmptyQuestions.map((question) => question.prompt.trim().toLowerCase())
        );
        const rubricQuestions = SPEAKER_LIKERT_TEMPLATE_PROMPTS
          .filter((prompt) => !existingPrompts.has(prompt.toLowerCase()))
          .map((prompt) => createRemoteQuestion('likert', prompt));

        if (rubricQuestions.length === 0) {
          return form;
        }

        return {
          ...form,
          questions: [...existingNonEmptyQuestions, ...rubricQuestions],
        };
      })
    );

  const updateCertificateEvaluationQuestion = (
    formId: string,
    questionId: string,
    updates: Partial<RemoteFormQuestion>
  ) =>
    setCertificateEvaluationForms((current) =>
      current.map((form) =>
        form.id === formId
          ? {
              ...form,
              questions: form.questions.map((question) =>
                question.id === questionId ? { ...question, ...updates } : question
              ),
            }
          : form
      )
    );

  const removeCertificateEvaluationQuestion = (formId: string, questionId: string) =>
    setCertificateEvaluationForms((current) =>
      current.map((form) =>
        form.id === formId
          ? { ...form, questions: form.questions.filter((question) => question.id !== questionId) }
          : form
      )
    );

  const useCurrentLocation = async () => {
    try {
      const currentPosition = await getCurrentPositionWithFallback();
      updateForm('latitude', currentPosition.coords.latitude.toFixed(6));
      updateForm('longitude', currentPosition.coords.longitude.toFixed(6));
    } catch (locationError) {
      console.error(locationError);
      Alert.alert(
        'Location unavailable',
        locationError instanceof Error && locationError.message === LOCATION_SERVICES_DISABLED_ERROR
          ? 'Location access is disabled or blocked in your browser. Allow location access and try again.'
          : 'We could not read your current location.'
      );
    }
  };

  const useCurrentLocationInMapPicker = async () => {
    try {
      const currentPosition = await getCurrentPositionWithFallback();
      setMapDraftRegion({
        latitude: currentPosition.coords.latitude,
        longitude: currentPosition.coords.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
    } catch (locationError) {
      console.error(locationError);
      Alert.alert(
        'Location unavailable',
        locationError instanceof Error && locationError.message === LOCATION_SERVICES_DISABLED_ERROR
          ? 'Location access is disabled or blocked in your browser. Allow location access and try again.'
          : 'We could not read your current location.'
      );
    }
  };

  const openMapPicker = () => {
    if (!canUseMapPicker) {
      Alert.alert(
        'Map picker unavailable',
        'Map support is unavailable in this build.'
      );
      return;
    }

    const parsedLatitude = form.latitude.trim() ? Number(form.latitude.trim()) : NaN;
    const parsedLongitude = form.longitude.trim() ? Number(form.longitude.trim()) : NaN;

    setMapDraftRegion({
      latitude: Number.isFinite(parsedLatitude) ? parsedLatitude : DEFAULT_REGION.latitude,
      longitude: Number.isFinite(parsedLongitude) ? parsedLongitude : DEFAULT_REGION.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });
    setMapPickerVisible(true);
  };

  const handleMapPress = (event: MapPressEvent) => {
    const { latitude, longitude } = event.nativeEvent.coordinate;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return;
    }

    setMapDraftRegion((current) => ({
      ...current,
      latitude,
      longitude,
    }));
  };

  const confirmMapSelection = () => {
    if (!Number.isFinite(mapDraftRegion.latitude) || !Number.isFinite(mapDraftRegion.longitude)) {
      return;
    }

    updateForm('latitude', mapDraftRegion.latitude.toFixed(6));
    updateForm('longitude', mapDraftRegion.longitude.toFixed(6));
    setMapPickerVisible(false);
  };

  const pickCoverImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Photo library access is needed to choose an event banner.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    });

    if (!result.canceled && result.assets.length > 0) {
      setCoverImageUri(result.assets[0].uri);
    }
  };

  const validate = () => {
    const startDate = parseDateTimeLocal(form.startDate);
    const endDate = parseDateTimeLocal(form.endDate);
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    const radiusValue = Number(form.radius);

    if (!userProfile?.uid) {
      return 'Please sign in again before saving this event.';
    }

    if (
      !form.title.trim()
      || !form.description.trim()
      || !form.venueName.trim()
      || !startDate
      || !endDate
    ) {
      return 'Please complete the event title, description, venue, and schedule.';
    }

    if (form.title.trim().length < 3) {
      return 'Event title must be at least 3 characters.';
    }

    if (form.description.trim().length < 10) {
      return 'Event description must be at least 10 characters.';
    }

    if (form.venueName.trim().length < 2) {
      return 'Venue name must be at least 2 characters.';
    }

    if (endDate <= startDate) {
      return 'The end date and time must be later than the start date and time.';
    }

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return 'Please enter valid latitude and longitude coordinates.';
    }

    if (Number.isNaN(radiusValue) || radiusValue <= 0) {
      return 'Validation radius must be a positive number.';
    }

    const hasIncompleteQuestion = (questions: RemoteFormQuestion[]) =>
      questions.some(
        (question) =>
          !question.prompt.trim()
          || ((question.type === 'checkbox' || question.type === 'likert')
            && (question.options ?? []).map((option) => option.trim()).filter(Boolean).length < (question.type === 'likert' ? 2 : 1))
      );

    if (form.remoteAttendanceEnabled) {
      if (hasIncompleteQuestion(remoteQuestions)) {
        return 'Complete every remote attendance question before saving.';
      }
    }

    if (certificateEvaluationForms.length === 0) {
      return 'Add at least one certificate evaluation before saving.';
    }

    const evaluationIds = new Set<string>();

    for (const evaluationForm of certificateEvaluationForms) {
      if (!evaluationForm.title.trim()) {
        return 'Every certificate evaluation needs a title.';
      }

      if (!evaluationForm.id.trim()) {
        return `Evaluation "${evaluationForm.title || 'Untitled'}" needs a unique ID.`;
      }

      if (evaluationIds.has(evaluationForm.id)) {
        return `Evaluation "${evaluationForm.title || 'Untitled'}" has a duplicate ID. Remove and add it again before saving.`;
      }

      evaluationIds.add(evaluationForm.id);

      const qrActiveAt = parseDateTimeLocal(formatStoredDateTime(evaluationForm.qrActiveAt) || '');

      if (
        evaluationForm.mode !== 'afterEvent'
        && !qrActiveAt
      ) {
        return `Evaluation "${evaluationForm.title || 'Untitled'}" needs a QR active time.`;
      }

      if (qrActiveAt && (qrActiveAt < startDate || qrActiveAt > endDate)) {
        return `Evaluation "${evaluationForm.title || 'Untitled'}" QR active time must be within the event start and end date.`;
      }

      if (evaluationForm.questions.length === 0) {
        return `Evaluation "${evaluationForm.title || 'Untitled'}" needs at least one question.`;
      }

      if (hasIncompleteQuestion(evaluationForm.questions)) {
        return `Complete every question in "${evaluationForm.title || 'Untitled'}" before saving.`;
      }
    }

    const trimmedProfessorEmail = (form.professorEmail ?? '').trim();
    if (!trimmedProfessorEmail || !PROFESSOR_EMAIL_REGEX.test(trimmedProfessorEmail)) {
      return 'Select a professor or enter a valid professor email where CSV results should be sent.';
    }

    return '';
  };

  const handleSave = async () => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    const startDate = parseDateTimeLocal(form.startDate)!;
    const endDate = parseDateTimeLocal(form.endDate)!;
    const eventStatus = getEventStatusFromDates(startDate, endDate);
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    const radiusValue = Number(form.radius);

    try {
      setLoading(true);

      const basePayload = {
        title: form.title.trim(),
        description: form.description.trim(),
        organizerId: userProfile!.uid,
        organizerName: userProfile!.displayName,
        creatorId: userProfile!.uid,
        creatorName: userProfile!.displayName,
        professorId: form.professorId?.trim() || undefined,
        professorName: form.professorName?.trim() || undefined,
        professorEmail: form.professorEmail?.trim().toLowerCase() || undefined,
        organizerCourse: userProfile!.course?.trim() || undefined,
        visibleToCourses: [],
        visibleToDepartments: getNormalizedDepartments(selectedDepartments),
        visibleToAudienceTags: selectedAudienceTags,
        visibleToYears: getNormalizedYears(selectedYears),
        visibleToSections: getNormalizedSections(selectedSections),
        certificateMode: form.certificateMode,
        certificateTemplate: form.certificateMode === 'app' ? certificateTemplate : undefined,
        autoGenerateCertificates: form.certificateMode === 'app',
        evaluationConfig: {
          certificateEvaluationTiming,
          requireSpeakerEvaluations: false,
          speakerQuestions: [],
          endingEvaluationEnabled: false,
          endingEvaluationRequired: false,
          endingQuestions: [],
          evaluationForms: certificateEvaluationForms.map((evaluationForm) => ({
            id: evaluationForm.id,
            title: evaluationForm.title.trim(),
            requiredBeforeCertificate: evaluationForm.requiredBeforeCertificate,
            questions: evaluationForm.questions,
            qrActiveAt: evaluationForm.qrActiveAt ? parseDateTimeLocal(formatStoredDateTime(evaluationForm.qrActiveAt) || '') ?? undefined : undefined,
            mode: evaluationForm.mode,
          })),
        },
        remoteAttendanceForm: {
          enabled: form.remoteAttendanceEnabled,
          instructions: form.remoteAttendanceInstructions,
          requirePhotoProof: form.remotePhotoProofRequired,
          questions: remoteQuestions,
        },
        venueName: form.venueName.trim(),
        venueAddress: form.venueAddress.trim() || undefined,
        startDate,
        endDate,
        status: eventStatus,
        location: { latitude, longitude },
        allowedRadius: radiusValue,
        eventType: 'seminar' as const,
      };

      if (editingEventId) {
        let nextCoverImageUrl = coverImageUri || undefined;
        if (coverImageUri && !coverImageUri.startsWith('http')) {
          nextCoverImageUrl = await uploadEventCoverImage(editingEventId, coverImageUri);
        }

        await updateEvent(editingEventId, {
          ...basePayload,
          coverImageUrl: nextCoverImageUrl,
        });

        Alert.alert(
          'Event updated',
          `The event was updated successfully and is now ${eventStatus.toUpperCase()} using this device's ${getDeviceTimeZone()} time.`,
          [
            {
              text: 'Open Event',
              onPress: () => navigation.replace('OrganizerEventDetails', { eventId: editingEventId }),
            },
          ]
        );
        return;
      }

      const createdEventId = await createEvent({
        ...basePayload,
        qrCodeData: `veritrack:${userProfile!.uid}:${Date.now()}`,
        createdAt: new Date(),
        coverImageUrl: undefined,
      });

      let coverImageUploadFailed = false;
      if (coverImageUri) {
        try {
          const uploadedCoverImageUrl = await uploadEventCoverImage(createdEventId, coverImageUri);
          await updateEvent(createdEventId, {
            ...basePayload,
            coverImageUrl: uploadedCoverImageUrl,
          });
        } catch (coverImageError) {
          // The event document already exists. Keep it usable and tell the
          // organizer the optional banner can be added later from Edit Event.
          console.error('Event was created, but its cover image could not be uploaded:', coverImageError);
          coverImageUploadFailed = true;
        }
      }

      await clearCreateEventDraft(userProfile!.uid);
      setDraftStatus('idle');
      setDraftRestoredAt(null);

      const createdMessage = coverImageUploadFailed
        ? 'The event is ready, but its banner could not be uploaded. You can add it later from Edit Event.'
        : 'The new event is ready.';

      Alert.alert(
        'Event created',
        createdMessage,
        [
          {
            text: 'Go to Dashboard',
            onPress: () =>
              navigation.reset({
                index: 0,
                routes: [{ name: dashboardRoute }],
              }),
          },
          {
            text: 'Open Event',
            onPress: () =>
              navigation.replace('OrganizerEventDetails', {
                eventId: createdEventId,
                redirectToDashboardOnBack: true,
              }),
          },
        ]
      );
    } catch (saveError) {
      console.error(saveError);
      setError(saveError instanceof Error ? saveError.message : 'Unable to save this event right now.');
    } finally {
      setLoading(false);
    }
  };

  const renderQuestionEditor = (
    questions: RemoteFormQuestion[],
    updateQuestion: (questionId: string, updates: Partial<RemoteFormQuestion>) => void,
    removeQuestion: (questionId: string) => void
  ) =>
    questions.map((question, index) => (
      <Card key={question.id}>
        <View style={styles.checkpointHeader}>
          <Text style={styles.sectionTitle}>
            Question {index + 1} •{' '}
            {question.type === 'likert' ? 'Likert Scale' : question.type === 'checkbox' ? 'Checkbox' : 'Text'}
          </Text>
          <TouchableOpacity style={styles.iconButton} onPress={() => removeQuestion(question.id)}>
            <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
          </TouchableOpacity>
        </View>
        <TextField
          label="Prompt"
          value={question.prompt}
          onChangeText={(value) => updateQuestion(question.id, { prompt: value })}
          hint={
            question.type === 'likert'
              ? 'Example: The guest speaker explained the topic clearly.'
              : undefined
          }
        />
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchTitle}>Required</Text>
            <Text style={styles.switchText}>Attendees must answer this question.</Text>
          </View>
          <Switch
            value={question.required}
            onValueChange={(value) => updateQuestion(question.id, { required: value })}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>
        {question.type === 'checkbox' ? (
          <>
            {(question.options ?? []).map((option, optionIndex) => (
              <TextField
                key={`${question.id}-${optionIndex}`}
                label={`Option ${optionIndex + 1}`}
                value={option}
                onChangeText={(value) => {
                  const options = [...(question.options ?? [])];
                  options[optionIndex] = value;
                  updateQuestion(question.id, { options });
                }}
              />
            ))}
            <CustomButton
              title="Add option"
              variant="secondary"
              onPress={() => updateQuestion(question.id, { options: [...(question.options ?? []), ''] })}
            />
          </>
        ) : question.type === 'likert' ? (
          <View style={styles.settingBlock}>
            <Text style={styles.switchTitle}>Likert Scale Options</Text>
            <Text style={styles.switchText}>Choose a preset 5-point scale or customize each rating label below.</Text>
            <View style={styles.chipRow}>
              <TouchableOpacity
                style={styles.chip}
                onPress={() => updateQuestion(question.id, { options: [...LIKERT_AGREEMENT_OPTIONS] })}
              >
                <Text style={styles.chipText}>1-5 Agreement</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.chip}
                onPress={() => updateQuestion(question.id, { options: [...LIKERT_QUALITY_OPTIONS] })}
              >
                <Text style={styles.chipText}>1-5 Quality</Text>
              </TouchableOpacity>
            </View>
            {(question.options?.length ? question.options : DEFAULT_LIKERT_OPTIONS).map((option, optionIndex) => (
              <TextField
                key={`${question.id}-likert-${optionIndex}`}
                label={`Scale level ${optionIndex + 1}`}
                value={option}
                onChangeText={(value) => {
                  const base = question.options?.length ? [...question.options] : [...DEFAULT_LIKERT_OPTIONS];
                  base[optionIndex] = value;
                  updateQuestion(question.id, { options: base });
                }}
              />
            ))}
          </View>
        ) : null}
      </Card>
    ));

  const draftStatusCopy = useMemo(() => {
    if (editingEventId) {
      return '';
    }

    if (draftStatus === 'saving') {
      return 'Saving your draft to the cloud...';
    }

    if (draftStatus === 'error') {
      return 'Draft save failed. Your latest edits are still on this screen.';
    }

    if (draftRestoredAt) {
      return `Draft restored from ${draftRestoredAt.toLocaleString()}.`;
    }

    if (draftStatus === 'saved') {
      return 'Your draft is saved to the cloud.';
    }

    return 'Your event draft saves to the cloud automatically.';
  }, [draftRestoredAt, draftStatus, editingEventId]);

  if (!hasAccess) {
    return null;
  }

  if (initializing) {
    return (
      <View style={[styles.container, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={styles.sectionCopy}>Loading event editor...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>VERITRACK</Text>
        <Text style={styles.heroTitle}>{editingEventId ? 'Edit event' : 'Create event'}</Text>
        <Text style={styles.heroCopy}>
          Build an academic seminar or event with checkpoint windows, geofences, and certificate rules in one place.
        </Text>
        {!editingEventId ? <Text style={styles.heroStatus}>{draftStatusCopy}</Text> : null}
      </View>

      <Card>
        <Text style={styles.sectionTitle}>Core details</Text>
        <TouchableOpacity style={styles.coverTouchable} activeOpacity={0.9} onPress={() => void pickCoverImage()}>
          {coverImageUri ? (
            <Image source={{ uri: coverImageUri }} style={styles.coverPreview} resizeMode="cover" />
          ) : (
            <View style={styles.coverPlaceholder}>
              <MaterialCommunityIcons name="image-plus-outline" size={28} color={colors.primary} />
              <Text style={styles.coverPlaceholderTitle}>Add an event banner</Text>
              <Text style={styles.coverPlaceholderCopy}>
                Upload a wide cover image so the event card and detail page feel complete.
              </Text>
            </View>
          )}
        </TouchableOpacity>
        <View style={styles.actionRow}>
          <CustomButton
            title={coverImageUri ? 'Change banner' : 'Upload banner'}
            variant="secondary"
            onPress={() => void pickCoverImage()}
          />
          {coverImageUri ? (
            <CustomButton title="Remove banner" variant="secondary" onPress={() => setCoverImageUri(null)} />
          ) : null}
        </View>
        <TextField label="Title" value={form.title} onChangeText={(value) => updateForm('title', value)} />
        <TextField
          label="Description"
          value={form.description}
          onChangeText={(value) => updateForm('description', value)}
          multiline
          style={{ minHeight: 100, textAlignVertical: 'top' }}
        />
        <View style={styles.scheduleFields}>
          <View>
            <TextField label="Venue" value={form.venueName} onChangeText={(value) => updateForm('venueName', value)} />
          </View>
          <View>
            <TextField label="Address" value={form.venueAddress} onChangeText={(value) => updateForm('venueAddress', value)} />
          </View>
        </View>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Schedule and location</Text>
        <View style={styles.scheduleFields}>
          <View>
            <Text style={styles.pickerFieldLabel}>Start</Text>
            <DateTimeInput value={form.startDate} onChange={(value) => updateForm('startDate', value)} accessibilityLabel="Event start date and time" />
          </View>
          <View>
            <Text style={styles.pickerFieldLabel}>End</Text>
            <DateTimeInput value={form.endDate} onChange={(value) => updateForm('endDate', value)} accessibilityLabel="Event end date and time" />
          </View>
        </View>
        <Text style={styles.pickerFieldHint}>
          Use each field to choose the event date and time.
        </Text>
        <Text style={styles.pickerFieldHint}>
          Device time: {new Date(deviceTime).toLocaleString()} ({getDeviceTimeZone()})
          {schedulePreview ? ` · This schedule is ${schedulePreview.toUpperCase()}.` : ''}
        </Text>
        <TextField label="Radius (meters)" value={form.radius} onChangeText={(value) => updateForm('radius', value)} keyboardType="numeric" />
        <Text style={styles.coordinateSummary}>
          {form.latitude && form.longitude
            ? `Selected coordinates: ${form.latitude}, ${form.longitude}`
            : 'Choose a point on the map or use your current location to fill the coordinates.'}
        </Text>
        <View style={styles.locationActions}>
          <CustomButton title="Pick on Map" variant="secondary" onPress={openMapPicker} />
          <CustomButton title="Use Current Location" variant="secondary" onPress={() => void useCurrentLocation()} />
        </View>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Professor CSV Recipient</Text>
        <Text style={styles.sectionCopy}>
          Select the professor who will receive exported attendance and evaluation CSV results for this event.
        </Text>
        {professorOptions.length > 0 ? (
          <View style={[styles.chipRow, { marginBottom: spacing.md }]}>
            {professorOptions.map((professor) => {
              const isSelected =
                form.professorId === professor.uid
                || (Boolean(form.professorEmail?.trim())
                  && form.professorEmail?.trim().toLowerCase() === professor.email.trim().toLowerCase());
              return (
                <TouchableOpacity
                  key={professor.uid}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() =>
                    setForm((current) => ({
                      ...current,
                      professorId: professor.uid,
                      professorName: professor.displayName || professor.email,
                      professorEmail: professor.email,
                    }))
                  }
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {professor.displayName ? `${professor.displayName} (${professor.email})` : professor.email}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
        <TextField
          label="Professor Name"
          value={form.professorName ?? ''}
          placeholder="Juan dela Cruz"
          onChangeText={(value) => updateForm('professorName', value)}
        />
        <TextField
          label="Professor Email *"
          value={form.professorEmail ?? ''}
          placeholder="professor@neu.edu.ph"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(value) =>
            setForm((current) => ({
              ...current,
              professorId: '',
              professorEmail: value,
            }))
          }
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Audience and certificates</Text>
        <Text style={styles.sectionCopy}>Leave all audience options unselected to make the event visible to everyone.</Text>
        <View style={[styles.chipRow, { marginBottom: spacing.md }]}>
          {(() => {
            const isActive = selectedAudienceTags.includes(FREE_ELECTIVE_AUDIENCE_TAG);
            return (
              <TouchableOpacity
                style={[styles.chip, isActive && styles.chipActive]}
                onPress={() => toggleAudienceTag(FREE_ELECTIVE_AUDIENCE_TAG)}
              >
                <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{FREE_ELECTIVE_AUDIENCE_LABEL}</Text>
              </TouchableOpacity>
            );
          })()}
        </View>
        <View style={styles.chipRow}>
          {departmentOptions.map((department) => {
            const isActive = selectedDepartments.includes(department);
            return (
              <TouchableOpacity
                key={department}
                style={[styles.chip, isActive && styles.chipActive]}
                onPress={() => toggleDepartment(department)}
              >
                <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{department}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {yearOptions.length > 0 ? (
          <View style={{ marginTop: spacing.md }}>
            <Text style={styles.switchTitle}>Target Year Levels</Text>
            <Text style={styles.switchText}>Leave empty to allow all year levels, or choose which years can see this event.</Text>
            <View style={[styles.chipRow, { marginTop: spacing.xs }]}>
              {yearOptions.map((year) => {
                const isActive = selectedYears.includes(year);
                return (
                  <TouchableOpacity
                    key={year}
                    style={[styles.chip, isActive && styles.chipActive]}
                    onPress={() => toggleYear(year)}
                  >
                    <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{year}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}
        <View style={{ marginTop: spacing.md }}>
          <Text style={styles.switchTitle}>Target Free Elective Sections</Text>
          <Text style={styles.switchText}>
            {sectionOptions.length > 0
              ? 'Select specific sections from the uploaded Free Elective CSV master list, or leave empty for all sections.'
              : 'Upload a Free Elective CSV master list to populate section filters here.'}
          </Text>
          {sectionOptions.length > 0 ? (
            <View style={[styles.chipRow, { marginTop: spacing.xs }]}>
              {sectionOptions.map((section) => {
                const isActive = selectedSections.includes(section);
                return (
                  <TouchableOpacity
                    key={section}
                    style={[styles.chip, isActive && styles.chipActive]}
                    onPress={() => toggleSection(section)}
                  >
                    <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{section}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
        </View>
        <View style={[styles.switchRow, { marginTop: spacing.md }]}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchTitle}>In-app certificates</Text>
            <Text style={styles.switchText}>Disable this if certificate generation happens outside VeriTrack.</Text>
          </View>
          <Switch
            value={form.certificateMode === 'app'}
            onValueChange={(value) => updateForm('certificateMode', value ? 'app' : 'external')}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>
        {form.certificateMode === 'app' ? (
          <View style={styles.chipRow}>
            {(['classic', 'formal', 'modern'] as CertificateTemplate[]).map((template) => {
              const isActive = certificateTemplate === template;
              return (
                <TouchableOpacity
                  key={template}
                  style={[styles.chip, isActive && styles.chipActive]}
                  onPress={() => setCertificateTemplate(template)}
                >
                  <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{template.toUpperCase()}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Certificate evaluation flow</Text>
        <Text style={styles.sectionCopy}>
          Add evaluations for Guest Speakers (including Likert scale ratings) or an After Event form.
        </Text>
        <Text style={styles.sectionCopy}>
          {certificateEvaluationForms.length > 0
            ? `Current flow: ${certificateEvaluationTiming === 'perSpeaker'
              ? 'speaker-only'
              : certificateEvaluationTiming === 'both'
                ? 'speaker and after-event'
                : 'after-event only'}.`
            : 'No evaluations have been added yet.'}
        </Text>
        <View style={[
          styles.actionRow,
          certificateEvaluationForms.length > 0 && styles.evaluationActionRow,
        ]}>
          <CustomButton title="Add evaluation" variant="secondary" onPress={openCertificateEvaluationModePicker} />
        </View>
        {certificateEvaluationForms.length > 0 ? (
          <View style={{ gap: spacing.md }}>
            {certificateEvaluationForms.map((evaluationForm, index) => (
              <Card key={evaluationForm.id}>
                <View style={styles.checkpointHeader}>
                  <View style={{ flex: 1, gap: spacing.xs }}>
                    <Text style={styles.sectionTitle}>Evaluation {index + 1}</Text>
                    <View
                      style={[
                        styles.evaluationTimingBadge,
                        evaluationForm.mode === 'afterEvent' ? styles.afterEventTimingBadge : styles.speakerTimingBadge,
                      ]}
                    >
                      <Text
                        style={[
                          styles.evaluationTimingBadgeText,
                          evaluationForm.mode === 'afterEvent'
                            ? styles.afterEventTimingBadgeText
                            : styles.speakerTimingBadgeText,
                        ]}
                      >
                        {getEvaluationModeLabel(evaluationForm.mode ?? 'afterEvent')}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity style={styles.iconButton} onPress={() => removeCertificateEvaluationForm(evaluationForm.id)}>
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                  </TouchableOpacity>
                </View>
                <TextField
                  label="Evaluation title"
                  value={evaluationForm.title}
                  onChangeText={(value) => updateCertificateEvaluationForm(evaluationForm.id, { title: value })}
                  hint="Examples: Guest Speaker 1 - Dr. Cruz, Speaker Feedback, Takeaways"
                />
                <View style={styles.settingBlock}>
                  <Text style={styles.switchTitle}>Mode</Text>
                  <Text style={styles.switchText}>Pick which flow this evaluation belongs to.</Text>
                  <View style={styles.chipRow}>
                    {(['speaker1', 'speaker2', 'speaker3', 'speaker4', 'afterEvent'] as const).map((mode) => {
                      const isActive = (evaluationForm.mode ?? 'afterEvent') === mode;
                      return (
                        <TouchableOpacity
                          key={mode}
                          style={[styles.chip, isActive && styles.chipActive]}
                          onPress={() => updateCertificateEvaluationFormMode(evaluationForm.id, mode)}
                        >
                          <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                            {getEvaluationModeLabel(mode)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                <View style={styles.settingBlock}>
                  <View style={styles.settingRow}>
                    <Text style={styles.switchTitle}>Required before certificate</Text>
                    <Switch
                      value={evaluationForm.requiredBeforeCertificate}
                      onValueChange={(value) =>
                        updateCertificateEvaluationForm(evaluationForm.id, { requiredBeforeCertificate: value })
                      }
                      trackColor={{ true: colors.primary, false: colors.border }}
                    />
                  </View>
                  <Text style={styles.switchText}>
                    Turn this off if the evaluation should not block certificate generation.
                  </Text>
                </View>
                {evaluationForm.mode !== 'afterEvent' ? (
                  <View style={styles.settingBlock}>
                    <DateTimeInput
                      value={formatStoredDateTime(evaluationForm.qrActiveAt) || ''}
                      onChange={(value) => {
                        const parsed = parseDateTimeLocal(value);
                        if (parsed) {
                          updateCertificateEvaluationForm(evaluationForm.id, { qrActiveAt: parsed });
                        }
                      }}
                      accessibilityLabel="Speaker evaluation QR active time"
                    />
                  </View>
                ) : (
                  <Text style={styles.sectionCopy}>
                    Attendees will see this after the event and must complete it before their certificate is generated.
                  </Text>
                )}
                <View style={styles.actionRow}>
                  <CustomButton
                    title="Add Likert scale"
                    variant="secondary"
                    onPress={() => addCertificateEvaluationQuestion(evaluationForm.id, 'likert')}
                  />
                  <CustomButton
                    title="Add text question"
                    variant="secondary"
                    onPress={() => addCertificateEvaluationQuestion(evaluationForm.id, 'text')}
                  />
                  <CustomButton
                    title="Add checkbox question"
                    variant="secondary"
                    onPress={() => addCertificateEvaluationQuestion(evaluationForm.id, 'checkbox')}
                  />
                  {isSpeakerEvaluationMode(evaluationForm.mode) ? (
                    <CustomButton
                      title="Add speaker Likert rubric"
                      variant="secondary"
                      onPress={() => addSpeakerLikertRubric(evaluationForm.id)}
                    />
                  ) : null}
                </View>
                {renderQuestionEditor(
                  evaluationForm.questions,
                  (questionId, updates) => updateCertificateEvaluationQuestion(evaluationForm.id, questionId, updates),
                  (questionId) => removeCertificateEvaluationQuestion(evaluationForm.id, questionId)
                )}
              </Card>
            ))}
          </View>
        ) : (
          <Text style={styles.sectionCopy}>Add at least one evaluation so attendees can complete the certificate requirements.</Text>
        )}
      </Card>

      <Modal
        transparent
        animationType="fade"
        visible={evaluationModePickerVisible}
        onRequestClose={() => setEvaluationModePickerVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Choose evaluation mode</Text>
            <Text style={styles.sectionCopy}>
              Select which flow this new evaluation belongs to.
            </Text>
            <View style={{ gap: spacing.sm }}>
              {(['speaker1', 'speaker2', 'speaker3', 'speaker4', 'afterEvent'] as const).map((mode) => (
                <TouchableOpacity
                  key={mode}
                  style={styles.modeOption}
                  onPress={() => createEvaluationWithMode(mode)}
                >
                  <Text style={styles.modeOptionTitle}>{getEvaluationModeTitle(mode)}</Text>
                  <Text style={styles.modeOptionCopy}>
                    {mode === 'afterEvent'
                      ? 'Use this for the final post-event evaluation.'
                      : 'Use this for a speaker-session evaluation with its own QR window.'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <CustomButton title="Cancel" variant="secondary" onPress={() => setEvaluationModePickerVisible(false)} />
          </View>
        </View>
      </Modal>

      <Card>
        <Text style={styles.sectionTitle}>Remote attendance</Text>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchTitle}>Enable remote attendance</Text>
            <Text style={styles.switchText}>Allow attendees outside the geofence to submit remote attendance requests for review.</Text>
          </View>
          <Switch
            value={form.remoteAttendanceEnabled}
            onValueChange={(value) => updateForm('remoteAttendanceEnabled', value)}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>
        {form.remoteAttendanceEnabled ? (
          <>
            <TextField
              label="Instructions"
              value={form.remoteAttendanceInstructions}
              onChangeText={(value) => updateForm('remoteAttendanceInstructions', value)}
              multiline
              style={{ minHeight: 90, textAlignVertical: 'top' }}
            />
            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={styles.switchTitle}>Require photo proof</Text>
                <Text style={styles.switchText}>Remote submissions can include organizer-reviewed evidence.</Text>
              </View>
              <Switch
                value={form.remotePhotoProofRequired}
                onValueChange={(value) => updateForm('remotePhotoProofRequired', value)}
                trackColor={{ true: colors.primary, false: colors.border }}
              />
            </View>
            <View style={styles.actionRow}>
              <CustomButton title="Add text question" variant="secondary" onPress={() => addRemoteQuestion('text')} />
              <CustomButton title="Add checkbox question" variant="secondary" onPress={() => addRemoteQuestion('checkbox')} />
            </View>
            {remoteQuestions.map((question, index) => (
              <Card key={question.id}>
                <View style={styles.checkpointHeader}>
                  <Text style={styles.sectionTitle}>Question {index + 1}</Text>
                  <TouchableOpacity style={styles.iconButton} onPress={() => removeRemoteQuestion(question.id)}>
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                  </TouchableOpacity>
                </View>
                <TextField
                  label="Prompt"
                  value={question.prompt}
                  onChangeText={(value) => updateRemoteQuestion(question.id, { prompt: value })}
                />
                <View style={styles.switchRow}>
                  <View style={styles.switchCopy}>
                    <Text style={styles.switchTitle}>Required</Text>
                    <Text style={styles.switchText}>Attendees must answer this before submitting.</Text>
                  </View>
                  <Switch
                    value={question.required}
                    onValueChange={(value) => updateRemoteQuestion(question.id, { required: value })}
                    trackColor={{ true: colors.primary, false: colors.border }}
                  />
                </View>
                {question.type === 'checkbox' ? (
                  <>
                    {(question.options ?? []).map((option, optionIndex) => (
                      <TextField
                        key={`${question.id}-${optionIndex}`}
                        label={`Option ${optionIndex + 1}`}
                        value={option}
                        onChangeText={(value) => {
                          const options = [...(question.options ?? [])];
                          options[optionIndex] = value;
                          updateRemoteQuestion(question.id, { options });
                        }}
                      />
                    ))}
                    <CustomButton
                      title="Add option"
                      variant="secondary"
                      onPress={() =>
                        updateRemoteQuestion(question.id, { options: [...(question.options ?? []), ''] })
                      }
                    />
                  </>
                ) : null}
              </Card>
            ))}
          </>
        ) : null}
      </Card>

      {error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.actionRow}>
        <CustomButton title={editingEventId ? 'Save event' : 'Create event'} onPress={handleSave} loading={loading} />
        <CustomButton title="Cancel" variant="secondary" onPress={() => navigation.goBack()} />
      </View>

      {canUseMapPicker && MapViewComponent && MarkerComponent ? (
        <Modal
          animationType={useFullscreenAndroidMapModal ? 'fade' : 'slide'}
          transparent={!useFullscreenAndroidMapModal}
          hardwareAccelerated
          visible={mapPickerVisible}
          onRequestClose={() => {
            setMapPickerVisible(false);
          }}
        >
          <View
            style={[
              styles.modalBackdrop,
              useFullscreenAndroidMapModal && styles.modalBackdropAndroid,
            ]}
          >
            <View
              style={[
                styles.modalCard,
                useFullscreenAndroidMapModal && styles.modalCardAndroid,
              ]}
            >
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md }}>
              <View style={styles.modalHeader}>
                <View style={styles.flex}>
                <Text style={styles.modalTitle}>Pick event location</Text>
                  <Text style={styles.sectionCopy}>
                    Hover to preview coordinates, drag to pan, scroll or tap +/- to zoom, and click to place the event marker.
                  </Text>
                  <Text style={styles.sectionCopy}>
                    Switch between standard and satellite view for easier landmark spotting.
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setMapPickerVisible(false);
                  }}
                >
                  <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              <View style={styles.mapTypeRow}>
                {(['standard', 'satellite'] as const).map((type) => {
                  const isActive = mapViewType === type;

                  return (
                    <TouchableOpacity
                      key={type}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => setMapViewType(type)}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                        {type === 'satellite' ? 'Satellite' : 'Standard'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <MapViewComponent
                style={[
                  styles.modalMap,
                  useFullscreenAndroidMapModal && styles.modalMapAndroid,
                ]}
                mapType={mapViewType}
                showsCompass
                showsBuildings
                initialRegion={mapDraftRegion}
                region={mapDraftRegion}
                onRegionChangeComplete={setMapDraftRegion}
                onPress={handleMapPress}
              >
                <MarkerComponent coordinate={{ latitude: mapDraftRegion.latitude, longitude: mapDraftRegion.longitude }} />
              </MapViewComponent>
              <Text style={styles.coordinateSummary}>
                {mapDraftRegion.latitude.toFixed(6)}, {mapDraftRegion.longitude.toFixed(6)}
              </Text>
              <View style={styles.modalActions}>
                <CustomButton
                  title="Use my current location"
                  variant="secondary"
                  onPress={() => void useCurrentLocationInMapPicker()}
                />
                <CustomButton title="Use this location" onPress={confirmMapSelection} />
                <CustomButton
                  title="Cancel"
                  variant="secondary"
                  onPress={() => {
                    setMapPickerVisible(false);
                  }}
                />
              </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </ScrollView>
  );
};

export default CreateEventScreen;

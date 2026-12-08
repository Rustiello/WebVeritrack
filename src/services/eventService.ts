import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  updateDoc,
  deleteDoc,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import {
  CertificateTemplate,
  Event,
  EventCertificateEvaluation,
  EventCertificateEvaluationMode,
  EventEvaluationConfig,
  RemoteAttendanceFormConfig,
  RemoteFormQuestion,
} from '../models/types';
import { normalizeCertificateTemplateConfig } from './certificateTemplateService';
import { getNormalizedLikertOptions } from './eventEvaluationService';
import {
  getNormalizedCourses,
  getNormalizedDepartments,
  getNormalizedSections,
  getNormalizedYears,
} from './eventAudienceService';
import { subscribeToSharedFirestoreListener } from './sharedFirestoreListener';
import {
  sanitizeEmailAddress,
  sanitizeFiniteNumber,
  sanitizeOptionalPlainText,
  sanitizePlainText,
  sanitizeDateValue,
} from '../utils/inputSecurity';

const sanitizeFirestoreValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeFirestoreValue(entry)).filter((entry) => entry !== undefined);
  }

  if (value instanceof Date) {
    return Timestamp.fromDate(value);
  }

  if (value instanceof Timestamp || value === null) {
    return value;
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, entryValue]) => [key, sanitizeFirestoreValue(entryValue)])
        .filter(([, entryValue]) => entryValue !== undefined)
    );
  }

  return value;
};

const sanitizeFirestorePayload = <T extends Record<string, unknown>>(value: T): T =>
  sanitizeFirestoreValue(value) as T;

export const getDeviceTimeZone = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || 'device local time';

export const getEventStatusFromDates = (
  startDate: Date,
  endDate: Date,
  now: Date = new Date(Date.now())
): Event['status'] => {
  if (now < startDate) return 'upcoming';
  if (now > endDate) return 'completed';
  return 'live';
};

const normalizeRemoteQuestion = (question: RemoteFormQuestion): RemoteFormQuestion => {
  const sanitizedOptions = Array.from(
    new Set(
      (question.options ?? [])
        .map((option) =>
          sanitizeOptionalPlainText(option, {
            fieldName: 'Question option',
            maxLength: 120,
          })
        )
        .filter(Boolean) as string[]
    )
  );

  return {
    id: sanitizePlainText(question.id, { fieldName: 'Question ID', minLength: 1, maxLength: 120 }),
    prompt: sanitizePlainText(question.prompt, {
      fieldName: 'Question prompt',
      minLength: 1,
      maxLength: 200,
    }),
    type: question.type,
    required: Boolean(question.required),
    options:
      question.type === 'checkbox'
        ? sanitizedOptions
        : question.type === 'likert'
          ? getNormalizedLikertOptions(sanitizedOptions)
          : undefined,
  };
};

const normalizeRemoteAttendanceForm = (
  config: RemoteAttendanceFormConfig | undefined
): RemoteAttendanceFormConfig => ({
  enabled: Boolean(config?.enabled),
  instructions: sanitizeOptionalPlainText(config?.instructions, {
    fieldName: 'Remote attendance instructions',
    allowMultiline: true,
    maxLength: 1000,
  }) || '',
  requirePhotoProof: Boolean(config?.requirePhotoProof),
  questions: (config?.questions ?? [])
    .map(normalizeRemoteQuestion)
    .filter((question) => question.prompt.length > 0),
});

const normalizeEventEvaluationConfig = (
  config: EventEvaluationConfig | undefined
): EventEvaluationConfig => ({
  certificateEvaluationTiming:
    config?.certificateEvaluationTiming === 'perSpeaker'
    || config?.certificateEvaluationTiming === 'both'
      ? config.certificateEvaluationTiming
      : 'afterEvent',
  requireSpeakerEvaluations: Boolean(config?.requireSpeakerEvaluations),
  speakerQuestions: (config?.speakerQuestions ?? [])
    .map(normalizeRemoteQuestion)
    .filter((question) => question.prompt.length > 0),
  endingEvaluationEnabled: Boolean(config?.endingEvaluationEnabled),
  endingEvaluationRequired: Boolean(config?.endingEvaluationRequired),
  endingQuestions: (config?.endingQuestions ?? [])
    .map(normalizeRemoteQuestion)
    .filter((question) => question.prompt.length > 0),
  evaluationForms: normalizeEvaluationForms(config),
});

const normalizeEvaluationMode = (value: unknown): EventCertificateEvaluationMode => {
  if (value === 'speaker2') {
    return 'speaker2';
  }

  if (value === 'speaker1') {
    return 'speaker1';
  }

  if (value === 'speaker3') {
    return 'speaker3';
  }

  if (value === 'speaker4') {
    return 'speaker4';
  }

  return 'afterEvent';
};

const getFallbackSpeakerMode = (index: number): EventCertificateEvaluationMode =>
  index === 0 ? 'speaker1'
    : index === 1 ? 'speaker2'
      : index === 2 ? 'speaker3'
        : 'speaker4';

const normalizeEvaluationForm = (form: any, index: number): EventCertificateEvaluation => ({
  id: sanitizePlainText(form?.id ?? `evaluation-${index + 1}`, {
    fieldName: 'Evaluation form ID',
    minLength: 1,
    maxLength: 120,
  }),
  title: sanitizePlainText(form?.title ?? `Evaluation ${index + 1}`, {
    fieldName: 'Evaluation form title',
    minLength: 1,
    maxLength: 120,
  }),
  requiredBeforeCertificate: Boolean(form?.requiredBeforeCertificate ?? true),
  qrActiveAt: form?.qrActiveAt ? convertDate(form.qrActiveAt) : undefined,
  mode: form?.mode ? normalizeEvaluationMode(form.mode) : form?.qrActiveAt ? getFallbackSpeakerMode(index) : 'afterEvent',
  questions: (form?.questions ?? [])
    .map(normalizeRemoteQuestion)
    .filter((question: RemoteFormQuestion) => question.prompt.length > 0),
});

const normalizeEvaluationForms = (config: EventEvaluationConfig | undefined): EventCertificateEvaluation[] | undefined => {
  const explicitForms = Array.isArray((config as any)?.evaluationForms)
    ? ((config as any).evaluationForms as any[])
    : [];

  if (explicitForms.length > 0) {
    const seenIds = new Set<string>();
    return explicitForms
      .map(normalizeEvaluationForm)
      .filter((form) => form.questions.length > 0)
      .filter((form) => {
        if (seenIds.has(form.id)) {
          console.warn(`Ignoring duplicate evaluation form ID: ${form.id}`);
          return false;
        }

        seenIds.add(form.id);
        return true;
      });
  }

  return undefined;
};

const convertDate = (value: any) => value?.toDate?.() ?? new Date(value);

const convertEvent = (id: string, data: any): Event => {
  const startDate = convertDate(data.startDate);
  const endDate = convertDate(data.endDate);
  const createdAt = convertDate(data.createdAt);

  return {
    ...data,
    id,
    startDate,
    endDate,
    createdAt,
    certificateMode: data.certificateMode ?? 'app',
    certificateTemplate: data.certificateTemplate ?? 'classic',
    certificateTemplateConfig: normalizeCertificateTemplateConfig(
      data.certificateTemplate ?? 'classic',
      data.certificateTemplateConfig
    ),
    autoGenerateCertificates: data.autoGenerateCertificates ?? false,
    evaluationConfig: normalizeEventEvaluationConfig(data.evaluationConfig),
    remoteAttendanceForm: normalizeRemoteAttendanceForm(data.remoteAttendanceForm),
    visibleToCourses: getNormalizedCourses(data.visibleToCourses),
    visibleToDepartments: getNormalizedDepartments(data.visibleToDepartments),
    visibleToAudienceTags: getNormalizedCourses(data.visibleToAudienceTags),
    visibleToYears: getNormalizedYears(data.visibleToYears),
    visibleToSections: getNormalizedSections(data.visibleToSections),
    attendeeCount: Number.isFinite(data.attendeeCount) ? Number(data.attendeeCount) : 0,
    status: getEventStatusFromDates(startDate, endDate),
    eventType: 'seminar',
  };
};

const sortEventsByStartDate = (events: Event[]): Event[] =>
  [...events].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

const getNextStatusTransitionDelay = (events: Event[]): number | null => {
  const now = Date.now();
  const nextTransition = events
    .flatMap((event) => [event.startDate.getTime(), event.endDate.getTime()])
    .filter((timestamp) => timestamp > now)
    .reduce<number | null>((earliest, timestamp) =>
      earliest === null || timestamp < earliest ? timestamp : earliest,
    null);

  // Add a small buffer so the status cannot remain live at the exact end-time
  // millisecond (the comparison is `now > endDate`).
  return nextTransition === null ? null : Math.max(1_000, nextTransition - now + 1_000);
};

const normalizeEventInput = (eventData: Partial<Event>) => ({
  ...eventData,
  title: sanitizePlainText(eventData.title, { fieldName: 'Event title', minLength: 3, maxLength: 120 }),
  description: sanitizePlainText(eventData.description, {
    fieldName: 'Event description',
    minLength: 10,
    maxLength: 2000,
    allowMultiline: true,
  }),
  organizerName: sanitizePlainText(eventData.organizerName, { fieldName: 'Organizer name', minLength: 2, maxLength: 80 }),
  organizerCourse: sanitizeOptionalPlainText(eventData.organizerCourse, { fieldName: 'Organizer course', maxLength: 120 }) || null,
  professorId: sanitizeOptionalPlainText(eventData.professorId, { fieldName: 'Professor ID', maxLength: 128 }) || null,
  professorName: sanitizeOptionalPlainText(eventData.professorName, { fieldName: 'Professor name', maxLength: 80 }) || null,
  professorEmail: eventData.professorEmail?.trim()
    ? sanitizeEmailAddress(eventData.professorEmail)
    : null,
  venueName: sanitizePlainText(eventData.venueName, { fieldName: 'Venue name', minLength: 2, maxLength: 120 }),
  venueAddress: sanitizeOptionalPlainText(eventData.venueAddress, {
    fieldName: 'Venue address',
    allowMultiline: true,
    maxLength: 200,
  }) || null,
  certificateTemplate:
    eventData.certificateMode === 'app'
      ? eventData.certificateTemplate ?? 'classic'
      : null,
  certificateTemplateConfig:
    eventData.certificateMode === 'app'
      ? normalizeCertificateTemplateConfig(
          eventData.certificateTemplate ?? 'classic',
          eventData.certificateTemplateConfig
        )
      : null,
  autoGenerateCertificates:
    eventData.certificateMode === 'app' ? Boolean(eventData.autoGenerateCertificates) : false,
  evaluationConfig: normalizeEventEvaluationConfig(eventData.evaluationConfig),
  remoteAttendanceForm: normalizeRemoteAttendanceForm(eventData.remoteAttendanceForm),
  visibleToCourses: getNormalizedCourses(eventData.visibleToCourses),
  visibleToDepartments: getNormalizedDepartments(eventData.visibleToDepartments),
  visibleToAudienceTags: getNormalizedCourses(eventData.visibleToAudienceTags),
  visibleToYears: getNormalizedYears(eventData.visibleToYears),
  visibleToSections: getNormalizedSections(eventData.visibleToSections),
  eventType: 'seminar',
});

const validateEventPayload = (eventData: Partial<Event>) => {
  const startDate = sanitizeDateValue(eventData.startDate, 'Event start date');
  const endDate = sanitizeDateValue(eventData.endDate, 'Event end date');

  if (endDate <= startDate) {
    throw new Error('Event end date must be after the start date.');
  }

  sanitizeFiniteNumber(eventData.location?.latitude, { fieldName: 'Event latitude', min: -90, max: 90 });
  sanitizeFiniteNumber(eventData.location?.longitude, { fieldName: 'Event longitude', min: -180, max: 180 });
  sanitizeFiniteNumber(eventData.allowedRadius, { fieldName: 'Event radius', min: 1, max: 100000 });
};

export const createEvent = async (eventData: Omit<Event, 'id'>): Promise<string> => {
  const eventsRef = collection(db, 'events');
  validateEventPayload(eventData);
  const payload = {
    ...normalizeEventInput(eventData),
    attendeeCount: 0,
  };
  const docRef = await addDoc(eventsRef, sanitizeFirestorePayload(payload as Record<string, unknown>));
  return docRef.id;
};

export const getEvent = async (eventId: string): Promise<Event | null> => {
  const docRef = doc(db, 'events', eventId);
  const snapshot = await getDoc(docRef);
  if (!snapshot.exists()) return null;
  return convertEvent(snapshot.id, snapshot.data());
};

export const subscribeToEvent = (
  eventId: string,
  onUpdate: (event: Event | null) => void,
  onError?: (error: Error) => void
): (() => void) => {
  let statusRefreshTimer: ReturnType<typeof setTimeout> | undefined;

  const unsubscribe = onSnapshot(
    doc(db, 'events', eventId),
    (snapshot) => {
      const event = snapshot.exists() ? convertEvent(snapshot.id, snapshot.data()) : null;
      const publish = () => {
        onUpdate(event ? { ...event, status: getEventStatusFromDates(event.startDate, event.endDate) } : null);
        if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
        const delay = event ? getNextStatusTransitionDelay([event]) : null;
        if (delay !== null) statusRefreshTimer = setTimeout(publish, delay);
      };

      publish();
    },
    (error) => onError?.(error)
  );

  return () => {
    if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
    unsubscribe();
  };
};

export const getAllEvents = async (): Promise<Event[]> => {
  const q = query(collection(db, 'events'), orderBy('startDate', 'asc'));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => convertEvent(d.id, d.data()));
};

export const getOrganizerEvents = async (organizerId: string): Promise<Event[]> => {
  const q = query(collection(db, 'events'), where('organizerId', '==', organizerId));
  const snapshot = await getDocs(q);
  return sortEventsByStartDate(snapshot.docs.map((d) => convertEvent(d.id, d.data())));
};

export const subscribeToOrganizerEvents = (
  organizerId: string,
  onUpdate: (events: Event[]) => void,
  onError?: (error: Error) => void
): (() => void) => {
  const q = query(collection(db, 'events'), where('organizerId', '==', organizerId));
  let statusRefreshTimer: ReturnType<typeof setTimeout> | undefined;

  const unsubscribe = onSnapshot(
    q,
    (snapshot) => {
      const events = snapshot.docs.map((d) => convertEvent(d.id, d.data()));
      const publish = () => {
        onUpdate(sortEventsByStartDate(events.map((event) => ({
          ...event,
          status: getEventStatusFromDates(event.startDate, event.endDate),
        }))));
        if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
        const delay = getNextStatusTransitionDelay(events);
        if (delay !== null) statusRefreshTimer = setTimeout(publish, delay);
      };

      publish();
    },
    (error) => onError?.(error)
  );

  return () => {
    if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
    unsubscribe();
  };
};

export const subscribeToEvents = (
  onUpdate: (events: Event[]) => void,
  onError?: (error: Error) => void
): (() => void) => {
  const q = query(collection(db, 'events'), orderBy('startDate', 'asc'));
  let statusRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = subscribeToSharedFirestoreListener<Event[]>(
    'events:all',
    (publish, fail) => onSnapshot(
      q,
      (snapshot) => publish(snapshot.docs.map((d) => convertEvent(d.id, d.data()))),
      fail,
    ),
    (events) => {
      const publish = () => {
        onUpdate(events.map((event) => ({
          ...event,
          status: getEventStatusFromDates(event.startDate, event.endDate),
        })));
        if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
        const delay = getNextStatusTransitionDelay(events);
        if (delay !== null) statusRefreshTimer = setTimeout(publish, delay);
      };

      publish();
    },
    onError,
  );

  return () => {
    if (statusRefreshTimer) clearTimeout(statusRefreshTimer);
    unsubscribe();
  };
};

export const updateEventStatus = async (eventId: string, status: Event['status']): Promise<void> => {
  await updateDoc(doc(db, 'events', eventId), { status });
};

export const updateEventCertificateTemplate = async (
  eventId: string,
  certificateTemplate: CertificateTemplate
): Promise<void> => {
  await updateDoc(doc(db, 'events', eventId), {
    certificateTemplate,
    certificateTemplateConfig: normalizeCertificateTemplateConfig(certificateTemplate),
  });
};

export const updateEventCertificateTemplateDesign = async (
  eventId: string,
  certificateTemplate: CertificateTemplate,
  certificateTemplateConfig: Event['certificateTemplateConfig']
): Promise<void> => {
  await updateDoc(
    doc(db, 'events', eventId),
    sanitizeFirestorePayload({
      certificateTemplate,
      certificateTemplateConfig: normalizeCertificateTemplateConfig(
        certificateTemplate,
        certificateTemplateConfig
      ),
    })
  );
};

export const updateEventVisibleCourses = async (
  eventId: string,
  visibleToCourses: string[]
): Promise<void> => {
  await updateDoc(doc(db, 'events', eventId), {
    visibleToCourses: getNormalizedCourses(visibleToCourses),
  });
};

export const updateEventVisibleDepartments = async (
  eventId: string,
  visibleToDepartments: string[]
): Promise<void> => {
  await updateDoc(doc(db, 'events', eventId), {
    visibleToDepartments: getNormalizedDepartments(visibleToDepartments),
    visibleToCourses: [],
  });
};

export const updateEventVisibleAudienceTags = async (
  eventId: string,
  visibleToAudienceTags: string[]
): Promise<void> => {
  await updateDoc(doc(db, 'events', eventId), {
    visibleToAudienceTags: getNormalizedCourses(visibleToAudienceTags),
  });
};

export const updateEventAudienceSettings = async (
  eventId: string,
  audience: {
    visibleToDepartments: string[];
    visibleToAudienceTags: string[];
    visibleToYears: string[];
    visibleToSections: string[];
  }
): Promise<void> => {
  await updateDoc(
    doc(db, 'events', eventId),
    sanitizeFirestorePayload({
      visibleToCourses: [],
      visibleToDepartments: getNormalizedDepartments(audience.visibleToDepartments),
      visibleToAudienceTags: getNormalizedCourses(audience.visibleToAudienceTags),
      visibleToYears: getNormalizedYears(audience.visibleToYears),
      visibleToSections: getNormalizedSections(audience.visibleToSections),
    })
  );
};

export const updateEventDetails = async (
  eventId: string,
  details: Pick<Event, 'title' | 'description' | 'venueName'> & Partial<Pick<Event, 'venueAddress'>>
): Promise<void> => {
  await updateDoc(doc(db, 'events', eventId), {
    title: sanitizePlainText(details.title, { fieldName: 'Event title', minLength: 3, maxLength: 120 }),
    description: sanitizePlainText(details.description, {
      fieldName: 'Event description',
      minLength: 10,
      maxLength: 2000,
      allowMultiline: true,
    }),
    venueName: sanitizePlainText(details.venueName, { fieldName: 'Venue name', minLength: 2, maxLength: 120 }),
    venueAddress: sanitizeOptionalPlainText(details.venueAddress, {
      fieldName: 'Venue address',
      allowMultiline: true,
      maxLength: 200,
    }) || null,
  });
};

export const updateEvent = async (
  eventId: string,
  eventData: Pick<
    Event,
    | 'title'
    | 'description'
    | 'certificateMode'
    | 'certificateTemplate'
    | 'certificateTemplateConfig'
    | 'autoGenerateCertificates'
    | 'evaluationConfig'
    | 'remoteAttendanceForm'
    | 'venueName'
    | 'venueAddress'
    | 'startDate'
    | 'endDate'
    | 'status'
    | 'location'
    | 'allowedRadius'
    | 'visibleToCourses'
    | 'visibleToDepartments'
    | 'visibleToAudienceTags'
    | 'visibleToYears'
    | 'visibleToSections'
    | 'professorId'
    | 'professorName'
    | 'professorEmail'
    | 'coverImageUrl'
    | 'eventType'
  >
): Promise<void> => {
  validateEventPayload(eventData);
  const payload = normalizeEventInput(eventData);
  await updateDoc(doc(db, 'events', eventId), sanitizeFirestorePayload(payload as Record<string, unknown>));
};

export const updateEventOrganizer = async (
  eventId: string,
  organizer: Pick<Event, 'organizerId' | 'organizerName'> & Partial<Pick<Event, 'organizerCourse'>>
): Promise<void> => {
  await updateDoc(doc(db, 'events', eventId), {
    organizerId: organizer.organizerId,
    organizerName: sanitizePlainText(organizer.organizerName, { fieldName: 'Organizer name', minLength: 2, maxLength: 80 }),
    organizerCourse: sanitizeOptionalPlainText(organizer.organizerCourse, { fieldName: 'Organizer course', maxLength: 120 }) || null,
  });
};

export const deleteEvent = async (eventId: string): Promise<void> => {
  await deleteDoc(doc(db, 'events', eventId));
};

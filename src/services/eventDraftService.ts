import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';

import { auth, db } from '../config/firebase';
import {
  CertificateEvaluationTiming,
  CertificateTemplate,
  EventCategory,
  EventCertificateEvaluation,
  RemoteFormQuestion,
} from '../models/types';

export type CreateEventDraftForm = {
  title: string;
  description: string;
  venueName: string;
  venueAddress: string;
  startDate: string;
  endDate: string;
  latitude: string;
  longitude: string;
  radius: string;
  eventType: EventCategory;
  remoteAttendanceEnabled: boolean;
  remoteAttendanceInstructions: string;
  remotePhotoProofRequired: boolean;
  certificateMode: 'app' | 'external';
  certificateEvaluationTiming: CertificateEvaluationTiming;
  requireSpeakerEvaluations: boolean;
  endingEvaluationEnabled: boolean;
  endingEvaluationRequired: boolean;
  professorId?: string;
  professorName?: string;
  professorEmail?: string;
};

export type CreateEventDraft = {
  form: CreateEventDraftForm;
  selectedDepartments: string[];
  selectedAudienceTags: string[];
  selectedYears?: string[];
  selectedSections?: string[];
  certificateTemplate: CertificateTemplate;
  certificateEvaluationTiming: CertificateEvaluationTiming;
  remoteQuestions: RemoteFormQuestion[];
  speakerEvaluationQuestions: RemoteFormQuestion[];
  endingEvaluationQuestions: RemoteFormQuestion[];
  certificateEvaluationForms: EventCertificateEvaluation[];
  coverImageUri: string | null;
  updatedAt: Date | null;
};

type StoredCreateEventDraft = Omit<CreateEventDraft, 'updatedAt'> & {
  updatedAt?: { toDate?: () => Date } | Date | string | null;
};

const CREATE_EVENT_DRAFT_ID = 'createEvent';

const resolveDraftOwnerUid = (uid: string): string => {
  const authenticatedUid = auth.currentUser?.uid;

  if (!authenticatedUid) {
    return uid;
  }

  if (uid && uid !== authenticatedUid) {
    console.warn('Create-event draft UID mismatch detected; using authenticated UID instead.', {
      requestedUid: uid,
      authenticatedUid,
    });
  }

  return authenticatedUid;
};

const getCreateEventDraftRef = (uid: string) =>
  doc(db, 'users', resolveDraftOwnerUid(uid), 'drafts', CREATE_EVENT_DRAFT_ID);

const toDate = (value: StoredCreateEventDraft['updatedAt']): Date | null => {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value;
  }

  if (typeof value === 'object' && typeof value.toDate === 'function') {
    return value.toDate();
  }

  if (typeof value !== 'string') {
    return null;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const sanitizeDraftValue = (value: unknown): unknown => {
  if (value === undefined) {
    return undefined;
  }

  if (value instanceof Date) {
    return Timestamp.fromDate(value);
  }

  if (Array.isArray(value)) {
    return value
      .map((entry) => sanitizeDraftValue(entry))
      .filter((entry) => entry !== undefined);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, entryValue]) => [key, sanitizeDraftValue(entryValue)])
        .filter(([, entryValue]) => entryValue !== undefined)
    );
  }

  return value;
};

export const getCreateEventDraft = async (uid: string): Promise<CreateEventDraft | null> => {
  const snapshot = await getDoc(getCreateEventDraftRef(uid));
  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data() as StoredCreateEventDraft;

  return {
    form: data.form,
    selectedDepartments: Array.isArray(data.selectedDepartments) ? data.selectedDepartments : [],
    selectedAudienceTags: Array.isArray(data.selectedAudienceTags) ? data.selectedAudienceTags : [],
    selectedYears: Array.isArray(data.selectedYears) ? data.selectedYears : [],
    selectedSections: Array.isArray(data.selectedSections) ? data.selectedSections : [],
    certificateTemplate: data.certificateTemplate ?? 'classic',
    certificateEvaluationTiming:
      data.form?.certificateEvaluationTiming ?? data.certificateEvaluationTiming ?? 'afterEvent',
    remoteQuestions: Array.isArray(data.remoteQuestions) ? data.remoteQuestions : [],
    speakerEvaluationQuestions: Array.isArray(data.speakerEvaluationQuestions)
      ? data.speakerEvaluationQuestions
      : [],
    endingEvaluationQuestions: Array.isArray(data.endingEvaluationQuestions)
      ? data.endingEvaluationQuestions
      : [],
    certificateEvaluationForms: Array.isArray(data.certificateEvaluationForms)
      ? data.certificateEvaluationForms
      : [],
    coverImageUri: typeof data.coverImageUri === 'string' ? data.coverImageUri : null,
    updatedAt: toDate(data.updatedAt),
  };
};

export const saveCreateEventDraft = async (
  uid: string,
  draft: Omit<CreateEventDraft, 'updatedAt'>
): Promise<void> => {
  await setDoc(
    getCreateEventDraftRef(uid),
    sanitizeDraftValue({
      ...draft,
      updatedAt: serverTimestamp(),
    }) as Record<string, unknown>,
    { merge: true }
  );
};

export const clearCreateEventDraft = async (uid: string): Promise<void> => {
  await deleteDoc(getCreateEventDraftRef(uid));
};

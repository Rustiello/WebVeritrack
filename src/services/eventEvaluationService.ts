import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';

import { db } from '../config/firebase';
import {
  EvaluationResponse,
  EventEvaluationSubmission,
  EventEvaluationTargetType,
} from '../models/types';
import { sanitizePlainText } from '../utils/inputSecurity';

const convertDate = (value: any) =>
  value?.toDate?.() ?? (value ? new Date(value) : new Date());

const convertSubmission = (id: string, data: any): EventEvaluationSubmission => ({
  ...data,
  id,
  responses: Array.isArray(data.responses) ? data.responses : [],
  submittedAt: convertDate(data.submittedAt),
  updatedAt: convertDate(data.updatedAt),
});

const deduplicateSubmissions = (submissions: EventEvaluationSubmission[]) =>
  Array.from(
    submissions.reduce((unique, submission) => unique.set(submission.id, submission), new Map<string, EventEvaluationSubmission>()).values()
  );

export const getEventEvaluationSubmissionId = (
  eventId: string,
  userId: string,
  targetType: EventEvaluationTargetType,
  targetId: string
) => `${eventId}_${userId}_${targetType}_${targetId}`;

export const saveEventEvaluationSubmission = async ({
  eventId,
  userId,
  userName,
  userEmail,
  targetType,
  targetId,
  targetName,
  responses,
}: Omit<EventEvaluationSubmission, 'id' | 'submittedAt' | 'updatedAt'>): Promise<string> => {
  const submissionId = getEventEvaluationSubmissionId(eventId, userId, targetType, targetId);
  const now = new Date();
  const sanitizedResponses: EvaluationResponse[] = responses.map((response) => ({
    question: sanitizePlainText(response.question, {
      fieldName: 'Evaluation question',
      minLength: 1,
      maxLength: 200,
      allowMultiline: true,
    }),
    answer: sanitizePlainText(response.answer || 'No response', {
      fieldName: 'Evaluation answer',
      minLength: 1,
      maxLength: 1000,
      allowMultiline: true,
    }),
  }));

  await setDoc(
    doc(db, 'eventEvaluations', submissionId),
    {
      eventId,
      userId,
      userName: sanitizePlainText(userName, { fieldName: 'Attendee name', minLength: 1, maxLength: 80 }),
      userEmail: sanitizePlainText(userEmail, { fieldName: 'Attendee email', minLength: 3, maxLength: 254 }),
      targetType,
      targetId: sanitizePlainText(targetId, { fieldName: 'Evaluation target ID', minLength: 1, maxLength: 120 }),
      targetName: sanitizePlainText(targetName, { fieldName: 'Evaluation target name', minLength: 1, maxLength: 120 }),
      responses: sanitizedResponses,
      submittedAt: Timestamp.fromDate(now),
      updatedAt: Timestamp.fromDate(now),
    },
    { merge: true }
  );

  return submissionId;
};

export const getEventEvaluationSubmissions = async (eventId: string): Promise<EventEvaluationSubmission[]> => {
  const q = query(collection(db, 'eventEvaluations'), where('eventId', '==', eventId));
  const snapshot = await getDocsFromServer(q).catch(() => getDocs(q));
  return deduplicateSubmissions(snapshot.docs.map((item) => convertSubmission(item.id, item.data())));
};

export const getUserEventEvaluationSubmissions = async (
  userId: string,
  eventId: string
): Promise<EventEvaluationSubmission[]> => {
  const q = query(
    collection(db, 'eventEvaluations'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );
  const snapshot = await getDocsFromServer(q).catch(() => getDocs(q));
  return deduplicateSubmissions(snapshot.docs.map((item) => convertSubmission(item.id, item.data())));
};

export const subscribeToUserEventEvaluationSubmissions = (
  userId: string,
  eventId: string,
  onUpdate: (submissions: EventEvaluationSubmission[]) => void
): (() => void) => {
  const q = query(
    collection(db, 'eventEvaluations'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );

  return onSnapshot(q, (snapshot) => {
    onUpdate(deduplicateSubmissions(snapshot.docs.map((item) => convertSubmission(item.id, item.data()))));
  });
};

import {
  Timestamp,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { EventResponse, EventResponseStatus } from '../models/types';
import { subscribeToSharedFirestoreListener } from './sharedFirestoreListener';
import { sanitizeHttpUrl, sanitizeOptionalPlainText, sanitizePlainText } from '../utils/inputSecurity';

const convertDate = (value: any) =>
  value?.toDate?.() ?? (value ? new Date(value) : new Date());

const convertEventResponse = (id: string, data: any): EventResponse => ({
  id,
  eventId: data.eventId,
  userId: data.userId,
  userName: typeof data.userName === 'string' && data.userName.trim().length > 0 ? data.userName : undefined,
  userEmail: typeof data.userEmail === 'string' && data.userEmail.trim().length > 0 ? data.userEmail : undefined,
  status: data.status,
  excuseNote: typeof data.excuseNote === 'string' && data.excuseNote.trim().length > 0 ? data.excuseNote : undefined,
  excusePhotoUrl: typeof data.excusePhotoUrl === 'string' && data.excusePhotoUrl.trim().length > 0 ? data.excusePhotoUrl : undefined,
  excuseSubmittedAt: convertDate(data.excuseSubmittedAt),
  createdAt: convertDate(data.createdAt),
  updatedAt: convertDate(data.updatedAt),
});

export const getEventResponseId = (eventId: string, userId: string) => `${eventId}_${userId}`;

export const setEventResponse = async (
  eventId: string,
  userId: string,
  status: EventResponseStatus,
  options?: {
    userName?: string;
    userEmail?: string;
    excuseNote?: string;
    excusePhotoUrl?: string;
  }
): Promise<string> => {
  const sanitizedEventId = sanitizePlainText(eventId, { fieldName: 'Event ID', minLength: 1, maxLength: 120 });
  const sanitizedUserId = sanitizePlainText(userId, { fieldName: 'User ID', minLength: 1, maxLength: 120 });
  const responseId = getEventResponseId(sanitizedEventId, sanitizedUserId);
  const responseRef = doc(db, 'eventResponses', responseId);
  const now = Timestamp.fromDate(new Date());
  const sanitizedExcuse = sanitizeOptionalPlainText(options?.excuseNote, {
    fieldName: 'Excuse note',
    allowMultiline: true,
    maxLength: 2000,
  });
  const sanitizedExcusePhotoUrl = sanitizeHttpUrl(options?.excusePhotoUrl, 'Excuse photo URL');
  const sanitizedUserName = options?.userName
    ? sanitizePlainText(options.userName, { fieldName: 'User name', minLength: 2, maxLength: 80 })
    : null;
  const sanitizedUserEmail = options?.userEmail
    ? sanitizePlainText(options.userEmail, { fieldName: 'User email', minLength: 5, maxLength: 254 })
    : null;

  await setDoc(
    responseRef,
    {
      eventId: sanitizedEventId,
      userId: sanitizedUserId,
      userName: sanitizedUserName,
      userEmail: sanitizedUserEmail,
      status,
      excuseNote: status === 'declined' && sanitizedExcuse ? sanitizedExcuse : null,
      excusePhotoUrl: status === 'declined' && sanitizedExcusePhotoUrl ? sanitizedExcusePhotoUrl : null,
      excuseSubmittedAt: status === 'declined' && sanitizedExcuse ? now : null,
      createdAt: now,
      updatedAt: now,
    },
    { merge: true }
  );

  return responseId;
};

export const getEventResponses = async (eventId: string): Promise<EventResponse[]> => {
  const snapshot = await getDocs(query(collection(db, 'eventResponses'), where('eventId', '==', eventId)));
  return snapshot.docs.map((item) => convertEventResponse(item.id, item.data()));
};

export const subscribeToEventResponses = (
  eventId: string,
  onUpdate: (responses: EventResponse[]) => void,
  onError?: (error: Error) => void
): (() => void) => {
  const responsesQuery = query(collection(db, 'eventResponses'), where('eventId', '==', eventId));

  return subscribeToSharedFirestoreListener(
    `event-responses:event:${eventId}`,
    (publish, fail) => onSnapshot(
      responsesQuery,
      (snapshot) => publish(snapshot.docs.map((item) => convertEventResponse(item.id, item.data()))),
      fail,
    ),
    onUpdate,
    onError,
  );
};

export const subscribeToUserEventResponses = (
  userId: string,
  onUpdate: (responses: EventResponse[]) => void
): (() => void) => {
  const responsesQuery = query(collection(db, 'eventResponses'), where('userId', '==', userId));

  return subscribeToSharedFirestoreListener(
    `event-responses:user:${userId}`,
    (publish, fail) => onSnapshot(
      responsesQuery,
      (snapshot) => publish(snapshot.docs.map((item) => convertEventResponse(item.id, item.data()))),
      fail,
    ),
    onUpdate,
  );
};

export const subscribeToUserEventResponse = (
  userId: string,
  eventId: string,
  onUpdate: (response: EventResponse | null) => void
): (() => void) => {
  const responsesQuery = query(
    collection(db, 'eventResponses'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );

  return subscribeToSharedFirestoreListener(
    `event-responses:user-event:${userId}:${eventId}`,
    (publish, fail) => onSnapshot(
      responsesQuery,
      (snapshot) => {
        const response = snapshot.docs[0];
        publish(response ? convertEventResponse(response.id, response.data()) : null);
      },
      fail,
    ),
    onUpdate,
  );
};

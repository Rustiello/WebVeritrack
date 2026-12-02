import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, Timestamp, updateDoc, where } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { Platform } from 'react-native';

import { db, storage } from '../config/firebase';
import { SupportMessage, SupportMessageStatus, VeriTrackUser } from '../models/types';
import { sanitizeOptionalPlainText, sanitizePlainText } from '../utils/inputSecurity';
import { assertClientRateLimit } from './clientRateLimitService';

const fileUriToBlob = async (uri: string): Promise<Blob> => {
  const response = await fetch(uri);
  return await response.blob();
};

const convertDate = (value: any) =>
  value?.toDate?.() ?? (value ? new Date(value) : new Date());

export const uploadSupportMessageImage = async (
  userId: string,
  imageUri: string
): Promise<string> => {
  await assertClientRateLimit(`support-message-image:${userId}`, {
    maxAttempts: 4,
    windowMs: 10 * 60 * 1000,
    message: 'Too many support image uploads were attempted. Please wait a few minutes and try again.',
  });

  const blob = await fileUriToBlob(imageUri);
  const extensionMatch = imageUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
  const extension = extensionMatch?.[1]?.toLowerCase() || 'jpg';
  const storageRef = ref(storage, `support_messages/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`);

  await uploadBytes(storageRef, blob);
  return await getDownloadURL(storageRef);
};

const convertSupportMessage = (id: string, data: any): SupportMessage => ({
  ...data,
  id,
  role: data.role ?? null,
  imageUrl: data.imageUrl ?? null,
  appVersion: data.appVersion ?? undefined,
  platform: data.platform ?? undefined,
  createdAt: convertDate(data.createdAt),
  updatedAt: convertDate(data.updatedAt),
  resolvedAt: data.resolvedAt ? convertDate(data.resolvedAt) : null,
});

export const sendSupportMessage = async ({
  user,
  message,
  imageUri,
  appVersion,
  platform,
}: {
  user: VeriTrackUser;
  message: string;
  imageUri?: string | null;
  appVersion?: string;
  platform?: string;
}): Promise<string> => {
  const trimmedMessage = sanitizeOptionalPlainText(message, {
    fieldName: 'Support message',
    maxLength: 2000,
    allowMultiline: true,
  });

  const imageUrl = imageUri ? await uploadSupportMessageImage(user.uid, imageUri) : null;

  if (!trimmedMessage && !imageUrl) {
    throw new Error('Please write a message or attach an image.');
  }

  const now = new Date();

  const docRef = await addDoc(collection(db, 'supportMessages'), {
    userId: user.uid,
    userName: sanitizePlainText(user.displayName, { fieldName: 'User name', minLength: 2, maxLength: 80 }),
    userEmail: sanitizePlainText(user.email, { fieldName: 'User email', minLength: 5, maxLength: 254 }),
    role: user.role ?? null,
    message: trimmedMessage ?? '',
    imageUrl,
    appVersion: sanitizeOptionalPlainText(appVersion, { fieldName: 'App version', maxLength: 40 }) || null,
    platform: sanitizeOptionalPlainText(platform, { fieldName: 'Platform', maxLength: 40 }) || Platform.OS,
    status: 'open' as SupportMessageStatus,
    createdAt: Timestamp.fromDate(now),
    updatedAt: Timestamp.fromDate(now),
  });

  return docRef.id;
};

export const subscribeToUserSupportMessages = (
  userId: string,
  onUpdate: (messages: SupportMessage[]) => void,
  onError?: (error: Error) => void
): (() => void) => {
  const q = query(collection(db, 'supportMessages'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const messages = snapshot.docs
        .map((item) => convertSupportMessage(item.id, item.data()))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      onUpdate(messages);
    },
    (error) => onError?.(error instanceof Error ? error : new Error('Support messages could not be loaded.'))
  );
};

export const subscribeToAllSupportMessages = (
  onUpdate: (messages: SupportMessage[]) => void,
  onError?: (error: Error) => void
): (() => void) => {
  const q = query(collection(db, 'supportMessages'), orderBy('createdAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      onUpdate(snapshot.docs.map((item) => convertSupportMessage(item.id, item.data())));
    },
    (error) => onError?.(error instanceof Error ? error : new Error('Support messages could not be loaded.'))
  );
};

export const updateSupportMessageStatus = async (
  messageId: string,
  status: SupportMessageStatus,
  admin: Pick<VeriTrackUser, 'uid' | 'displayName'>,
  adminNotes?: string
): Promise<void> => {
  const now = new Date();
  await updateDoc(doc(db, 'supportMessages', messageId), {
    status,
    updatedAt: Timestamp.fromDate(now),
    resolvedAt: status === 'resolved' ? Timestamp.fromDate(now) : null,
    resolvedBy: status === 'resolved' ? admin.uid : null,
    resolvedByName: status === 'resolved' ? admin.displayName : null,
    adminNotes: sanitizeOptionalPlainText(adminNotes, { fieldName: 'Admin notes', allowMultiline: true, maxLength: 1000 }) || null,
  });
};

export const deleteSupportMessage = async (messageId: string): Promise<void> => {
  await deleteDoc(doc(db, 'supportMessages', messageId));
};

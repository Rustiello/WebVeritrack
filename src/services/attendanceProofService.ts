import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { storage } from '../config/firebase';
import { assertClientRateLimit } from './clientRateLimitService';

const fileUriToBlob = async (uri: string): Promise<Blob> => {
  const response = await fetch(uri);
  return await response.blob();
};

export const uploadAttendanceProofImage = async (
  eventId: string,
  userId: string,
  imageUri: string,
  checkpointId?: string
): Promise<string> => {
  await assertClientRateLimit(`attendance-proof:${eventId}:${userId}:${checkpointId ?? 'general'}`, {
    maxAttempts: 6,
    windowMs: 5 * 60 * 1000,
    message: 'Too many attendance proof uploads were attempted. Please wait a few minutes and try again.',
  });
  const blob = await fileUriToBlob(imageUri);
  const extensionMatch = imageUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
  const extension = extensionMatch?.[1]?.toLowerCase() || 'jpg';
  const checkpointSegment = checkpointId ?? 'general';
  const storageRef = ref(
    storage,
    `attendance_photos/${eventId}/${userId}/${checkpointSegment}_${Date.now()}.${extension}`
  );

  await uploadBytes(storageRef, blob);
  return await getDownloadURL(storageRef);
};

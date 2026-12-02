import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { storage } from '../config/firebase';
import { assertClientRateLimit } from './clientRateLimitService';

const fileUriToBlob = async (uri: string): Promise<Blob> => {
  const response = await fetch(uri);
  return await response.blob();
};

export const uploadEventResponseProofImage = async (
  eventId: string,
  userId: string,
  imageUri: string
): Promise<string> => {
  await assertClientRateLimit(`event-response-proof:${eventId}:${userId}`, {
    maxAttempts: 4,
    windowMs: 10 * 60 * 1000,
    message: 'Too many response proof uploads were attempted. Please wait 10 minutes before trying again.',
  });
  const blob = await fileUriToBlob(imageUri);
  const extensionMatch = imageUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
  const extension = extensionMatch?.[1]?.toLowerCase() || 'jpg';
  const storageRef = ref(
    storage,
    `event_response_photos/${eventId}/${userId}/excuse-${Date.now()}.${extension}`
  );

  await uploadBytes(storageRef, blob);
  return await getDownloadURL(storageRef);
};

import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { storage } from '../config/firebase';
import { assertClientRateLimit } from './clientRateLimitService';

const fileUriToUploadData = async (uri: string): Promise<Blob> => {
  const response = await fetch(uri);
  return await response.blob();
};

const getImageContentType = (extension: string) => {
  if (extension === 'jpg' || extension === 'jpeg') {
    return 'image/jpeg';
  }

  if (extension === 'png' || extension === 'webp' || extension === 'gif') {
    return `image/${extension}`;
  }

  return 'image/png';
};

export const uploadEventCoverImage = async (eventId: string, imageUri: string): Promise<string> => {
  await assertClientRateLimit(`event-cover:${eventId}`, {
    maxAttempts: 5,
    windowMs: 10 * 60 * 1000,
    message: 'Too many event image uploads were attempted. Please wait 10 minutes before uploading again.',
  });
  const uploadData = await fileUriToUploadData(imageUri);
  const extensionMatch = imageUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
  const extension = extensionMatch?.[1]?.toLowerCase() || 'jpg';
  const storageRef = ref(storage, `events/${eventId}/cover-${Date.now()}.${extension}`);

  await uploadBytes(storageRef, uploadData, { contentType: getImageContentType(extension) });
  return await getDownloadURL(storageRef);
};

export const uploadCertificateSignatureImage = async (eventId: string, imageUri: string): Promise<string> => {
  await assertClientRateLimit(`certificate-signature:${eventId}`, {
    maxAttempts: 5,
    windowMs: 10 * 60 * 1000,
    message: 'Too many signature uploads were attempted. Please wait 10 minutes before uploading again.',
  });
  const uploadData = await fileUriToUploadData(imageUri);
  const extensionMatch = imageUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
  const extension = extensionMatch?.[1]?.toLowerCase() || 'png';
  const storageRef = ref(storage, `events/${eventId}/certificate-signature-${Date.now()}.${extension}`);

  await uploadBytes(storageRef, uploadData, { contentType: getImageContentType(extension) });
  return await getDownloadURL(storageRef);
};

export const uploadCertificateBackgroundImage = async (eventId: string, imageUri: string): Promise<string> => {
  await assertClientRateLimit(`certificate-background:${eventId}`, {
    maxAttempts: 5,
    windowMs: 10 * 60 * 1000,
    message: 'Too many certificate template uploads were attempted. Please wait 10 minutes before uploading again.',
  });
  const uploadData = await fileUriToUploadData(imageUri);
  const extensionMatch = imageUri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/);
  const extension = extensionMatch?.[1]?.toLowerCase() || 'png';
  const storageRef = ref(storage, `events/${eventId}/certificate-background-${Date.now()}.${extension}`);

  await uploadBytes(storageRef, uploadData, { contentType: getImageContentType(extension) });
  return await getDownloadURL(storageRef);
};

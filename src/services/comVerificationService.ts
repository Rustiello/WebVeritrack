import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { storage } from '../config/firebase';
import { FreeElectiveVerificationStatus } from '../models/types';
import { assertClientRateLimit } from './clientRateLimitService';

const fileUriToBlob = async (uri: string): Promise<Blob> => {
  const response = await fetch(uri);
  return await response.blob();
};

const sanitizeFileName = (fileName: string) =>
  fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120) || 'certificate-of-matriculation.pdf';

export type ComAutoReviewResult = {
  approved: boolean;
  reason: string;
  matchedPhrases: string[];
  extractedTextLength: number;
};

export type ComSubmissionReviewFields = {
  comPdfUrl: string;
  comPdfFileName: string;
  comSubmittedAt: Date;
  freeElectiveVerificationStatus: FreeElectiveVerificationStatus;
  comReviewedAt?: Date;
  comReviewedBy?: string;
  comReviewedByName?: string;
};

const extractReadableTextFromPdfBytes = (bytes: Uint8Array): string => {
  const chunks: string[] = [];
  let current = '';

  for (const byte of bytes) {
    const isPrintableAscii =
      byte === 9
      || byte === 10
      || byte === 13
      || (byte >= 32 && byte <= 126);

    if (isPrintableAscii) {
      current += String.fromCharCode(byte);
      continue;
    }

    if (current.length >= 4) {
      chunks.push(current);
    }
    current = '';
  }

  if (current.length >= 4) {
    chunks.push(current);
  }

  return chunks.join(' ').replace(/\s+/g, ' ').trim();
};

const findEvidenceSnippets = (text: string, phrases: string[]) => {
  const lowerText = text.toLowerCase();
  const snippets: string[] = [];

  phrases.forEach((phrase) => {
    const index = lowerText.indexOf(phrase);
    if (index < 0) {
      return;
    }

    const start = Math.max(0, index - 80);
    const end = Math.min(text.length, index + phrase.length + 80);
    snippets.push(text.slice(start, end).replace(/\s+/g, ' ').trim());
  });

  return snippets;
};

export const evaluateComPdfForFreeElective = async (pdfUri: string): Promise<ComAutoReviewResult> => {
  const response = await fetch(pdfUri);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const extractedText = extractReadableTextFromPdfBytes(bytes);
  const normalizedText = extractedText.toLowerCase();

  const evidencePhrases = [
    'free elective',
    'certificate of matriculation',
    'certificate of matricular',
    'matriculation',
    'enrolled',
    'registered',
    'registration',
    'currently enrolled',
    'enrollment',
  ];

  const matchedPhrases = evidencePhrases.filter((phrase) => normalizedText.includes(phrase));
  const hasFreeElectiveMention = normalizedText.includes('free elective');
  const hasEnrollmentMention = matchedPhrases.some((phrase) => [
    'enrolled',
    'registered',
    'registration',
    'currently enrolled',
    'enrollment',
    'matriculation',
    'certificate of matriculation',
    'certificate of matricular',
  ].includes(phrase));

  if (hasFreeElectiveMention && hasEnrollmentMention) {
    const evidence = findEvidenceSnippets(extractedText, ['free elective', 'certificate of matriculation', 'certificate of matricular', 'enrolled', 'registered']);
    return {
      approved: true,
      reason: evidence.length
        ? `Detected Free Elective enrollment language in the PDF: ${evidence[0]}`
        : 'Detected Free Elective enrollment language in the PDF.',
      matchedPhrases,
      extractedTextLength: extractedText.length,
    };
  }

  if (!extractedText) {
    return {
      approved: false,
      reason: 'The PDF did not contain readable text for automatic verification. It will need manual review.',
      matchedPhrases,
      extractedTextLength: 0,
    };
  }

  return {
    approved: false,
    reason: hasFreeElectiveMention
      ? 'The PDF mentions Free Elective, but it did not clearly show enrollment language yet.'
      : 'The PDF did not clearly show Free Elective enrollment.',
    matchedPhrases,
    extractedTextLength: extractedText.length,
  };
};

export const uploadComPdf = async (
  userId: string,
  pdfUri: string,
  fileName: string
): Promise<string> => {
  await assertClientRateLimit(`com-upload:${userId}`, {
    maxAttempts: 4,
    windowMs: 10 * 60 * 1000,
    message: 'Too many COM uploads were attempted. Please wait a few minutes and try again.',
  });

  const blob = await fileUriToBlob(pdfUri);
  const storageRef = ref(storage, `com-verifications/${userId}/${Date.now()}-${sanitizeFileName(fileName)}`);

  await uploadBytes(storageRef, blob, { contentType: 'application/pdf' });
  return await getDownloadURL(storageRef);
};

export const submitComPdfForFreeElectiveReview = async (
  userId: string,
  pdfUri: string,
  fileName: string
): Promise<ComSubmissionReviewFields> => {
  const sanitizedFileName = sanitizeFileName(fileName || 'certificate-of-matriculation.pdf');
  const comPdfUrl = await uploadComPdf(userId, pdfUri, sanitizedFileName);

  return {
    comPdfUrl,
    comPdfFileName: sanitizedFileName,
    comSubmittedAt: new Date(),
    freeElectiveVerificationStatus: 'pending',
  };
};

import { Linking } from 'react-native';
import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';

import { functions } from '../config/firebase';
import { downloadTextFile } from '../utils/webDownload';

export const PROFESSOR_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MAX_MAILTO_BODY_CHARS = 1500;

export type SendCsvCopyParams = {
  fileName: string;
  csvContent: string;
  professorEmail?: string | null;
  professorName?: string | null;
  eventTitle: string;
  reportTitle: string;
  summaryLines?: string[];
};

export type SendCsvCopyResult = {
  deliveryMethod: 'cloud-function' | 'mailto';
  recipientEmail: string;
  fileName: string;
};

const isCallableUnavailableError = (error: unknown) =>
  error instanceof FirebaseError
  && [
    'functions/not-found',
    'functions/unavailable',
    'functions/unimplemented',
    'functions/internal',
  ].includes(error.code);

const buildMailtoBody = ({
  professorName,
  eventTitle,
  reportTitle,
  fileName,
  summaryLines,
  csvContent,
}: {
  professorName?: string | null;
  eventTitle: string;
  reportTitle: string;
  fileName: string;
  summaryLines?: string[];
  csvContent: string;
}) => {
  const greeting = professorName?.trim() ? `Hello ${professorName.trim()},` : 'Hello Professor,';
  const summaryBlock = summaryLines && summaryLines.length > 0
    ? `${summaryLines.join('\n')}\n\n`
    : '';
  const headerBlock =
    `${greeting}\n\n`
    + `Attached/exported is the ${reportTitle} CSV for "${eventTitle}" (${fileName}).\n\n`
    + summaryBlock;

  const cleanCsv = csvContent.replace(/^\ufeff/, '').trim();
  const remaining = Math.max(0, MAX_MAILTO_BODY_CHARS - headerBlock.length - 40);

  if (remaining > 120 && cleanCsv.length <= remaining) {
    return `${headerBlock}CSV Preview:\n${cleanCsv}`;
  }

  return `${headerBlock}Please attach the downloaded CSV file (${fileName}) before sending.`;
};

export const sendCsvCopyToProfessor = async ({
  fileName,
  csvContent,
  professorEmail,
  professorName,
  eventTitle,
  reportTitle,
  summaryLines = [],
}: SendCsvCopyParams): Promise<SendCsvCopyResult> => {
  const normalizedEmail = professorEmail?.trim().toLowerCase() ?? '';
  if (!normalizedEmail || !PROFESSOR_EMAIL_REGEX.test(normalizedEmail)) {
    throw new Error('Select a valid professor email for this event before sending the CSV copy.');
  }

  // Always download the CSV copy locally first so the organizer never loses the export.
  downloadTextFile(fileName, csvContent, 'text/csv;charset=utf-8');

  const summaryText = summaryLines.join('\n');
  const sendReportCsvEmail = httpsCallable<
    {
      to: string;
      professorName: string;
      eventTitle: string;
      reportTitle: string;
      fileName: string;
      csvContent: string;
      summaryText: string;
    },
    { sent?: boolean }
  >(functions, 'sendReportCsvEmail');

  try {
    const response = await sendReportCsvEmail({
      to: normalizedEmail,
      professorName: professorName?.trim() || '',
      eventTitle,
      reportTitle,
      fileName,
      csvContent,
      summaryText,
    });

    if (response.data?.sent) {
      return {
        deliveryMethod: 'cloud-function',
        recipientEmail: normalizedEmail,
        fileName,
      };
    }
  } catch (error) {
    if (!isCallableUnavailableError(error)) {
      throw error;
    }
  }

  const subject = `[VeriTrack] ${reportTitle} - ${eventTitle}`;
  const body = buildMailtoBody({
    professorName,
    eventTitle,
    reportTitle,
    fileName,
    summaryLines,
    csvContent,
  });
  const mailtoUrl = `mailto:${encodeURIComponent(normalizedEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  await Linking.openURL(mailtoUrl);

  return {
    deliveryMethod: 'mailto',
    recipientEmail: normalizedEmail,
    fileName,
  };
};

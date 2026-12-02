import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  where,
  Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { format } from 'date-fns';
import { FirebaseError } from 'firebase/app';
import QRCodeLib from 'qrcode';

import { db, storage } from '../config/firebase';
import { Attendance, Certificate, CertificateTemplate, CertificateTemplateConfig, Event, EventEvaluationSubmission } from '../models/types';
import { checkDailyLimit } from './firebaseQuotaService';
import { subscribeToSharedFirestoreListener } from './sharedFirestoreListener';
import {
  applyCertificateTemplatePlaceholders,
  normalizeCertificateTemplateConfig,
} from './certificateTemplateService';
import { getUserData } from './authService';
import { isAttendanceCounted } from './attendanceService';
import { getEventEvaluationSubmissions } from './eventEvaluationService';
import { renderCertificateHtmlPagesToPdfBlob } from '../utils/webPdf';

const shouldRenderVerificationQr = true;
const getCertificateFontStack = (fontFamily: CertificateTemplateConfig['fontFamily']) => {
  if (fontFamily === 'serif') return "Georgia, 'Times New Roman', serif";
  if (fontFamily === 'mono') return "'Courier New', monospace";
  return 'Arial, Helvetica, sans-serif';
};
const CERTIFICATE_VERIFICATION_ENDPOINT =
  process.env.EXPO_PUBLIC_CERTIFICATE_VERIFY_URL?.trim() || '';

export const getCertificateVerificationUrl = (verificationCode: string) => {
  if (!CERTIFICATE_VERIFICATION_ENDPOINT) {
    throw new Error('Missing EXPO_PUBLIC_CERTIFICATE_VERIFY_URL environment variable.');
  }
  return `${CERTIFICATE_VERIFICATION_ENDPOINT}?code=${encodeURIComponent(verificationCode)}`;
};

export type CertificateGenerationFailure = {
  attendee: Attendance;
  reason: string;
};

export type CertificateGenerationResult = {
  created: Certificate[];
  skipped: Attendance[];
  failed: CertificateGenerationFailure[];
};

export type CertificateGenerationProgress = {
  completed: number;
  total: number;
  attendee?: Attendance;
  created: number;
  failed: number;
  alreadyIssued: number;
};

const convertCertificate = (id: string, data: any): Certificate => ({
  ...data,
  id,
  eventDate: data.eventDate?.toDate?.() ?? new Date(data.eventDate),
  issuedAt: data.issuedAt?.toDate?.() ?? new Date(data.issuedAt),
});

const sortCertificatesByIssuedAt = (records: Certificate[]): Certificate[] =>
  [...records].sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());
const toSafeDisplayValue = (value: unknown, fallback: string) => {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
};
const getDisplayNameForAttendance = (attendee: Attendance) =>
  toSafeDisplayValue(attendee.userName, toSafeDisplayValue(attendee.userEmail, attendee.userId));
const getCertificateIssuedByFallback = (event: Event) =>
  toSafeDisplayValue(event.organizerName, 'Event Organizer');
const resolveCertificateIssuedBy = async (event: Event) => {
  const creatorUid = toSafeDisplayValue(event.creatorId, event.organizerId);

  try {
    const creatorProfile = await getUserData(creatorUid);
    const creatorDepartment = creatorProfile?.department?.trim();

    if (creatorDepartment) {
      return creatorDepartment;
    }
  } catch (error) {
    console.warn('Unable to resolve event creator department for certificate.', {
      eventId: event.id,
      creatorUid,
      error,
    });
  }

  return getCertificateIssuedByFallback(event);
};
const getCertificateGenerationErrorReason = (error: unknown): string => {
  const rawMessage =
    typeof error === 'string'
      ? error
      : error instanceof Error && error.message
        ? error.message
        : '';
  if (error instanceof FirebaseError) {
    if (error.code === 'storage/unauthorized' || error.code === 'storage/unauthenticated') {
      return 'Storage rules blocked certificate file access. Publish storage.rules so organizers/admins can read and write under certificates/.';
    }

    if (error.code === 'permission-denied') {
      return 'Firestore rules blocked certificate record creation. Publish firestore.rules and verify organizer/admin permissions.';
    }

    if (error.code === 'storage/unknown') {
      const serverResponse = (error as FirebaseError & {
        customData?: { serverResponse?: unknown };
      }).customData?.serverResponse;
      const responseDetail = typeof serverResponse === 'string' ? serverResponse.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';

      return responseDetail
        ? `Firebase Storage rejected the certificate upload: ${responseDetail}`
        : 'Firebase Storage rejected the certificate upload. This happens after checklist and evaluation checks; verify that Firebase Storage is enabled for this project and that the deployed storage.rules allow organizer/admin writes to certificates/.';
    }
  }
  if (/(permission|unauthori[sz]ed)/i.test(rawMessage) && /(storage|getdownloadurl|object)/i.test(rawMessage)) {
    return 'Storage rules blocked certificate file access. Publish storage.rules so organizers/admins can read and write under certificates/.';
  }

  if (/(permission[- ]?denied|missing or insufficient permissions)/i.test(rawMessage)) {
    return 'Firestore rules blocked certificate record creation. Publish firestore.rules and verify organizer/admin permissions.';
  }

  return rawMessage || 'Unknown certificate generation error';
};

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const createVerificationCode = (eventId: string, userId: string) =>
  `VT-${eventId.slice(0, 4).toUpperCase()}-${userId.slice(0, 4).toUpperCase()}-${Date.now()
    .toString()
    .slice(-6)}`;

const createCertificateFilename = (event: Event, attendee: Attendance) => {
  const eventTitle = toSafeDisplayValue(event.title, 'event');
  const attendeeName = getDisplayNameForAttendance(attendee);
  const safeEvent = eventTitle.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  const safeName = attendeeName.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  return `${safeEvent || 'event'}-${safeName || toSafeDisplayValue(attendee.userId, 'participant')}.pdf`;
};

export const isAttendanceEligibleForCertificate = (attendance: Attendance) =>
  attendance.type === 'on-site'
  || (attendance.type === 'remote' && attendance.reviewStatus === 'approved');

export const getPendingRemoteAttendanceForCertificate = (records: Attendance[]) =>
  records.filter((attendance) => attendance.type === 'remote' && (attendance.reviewStatus ?? 'pending') === 'pending');

const getCertificateTheme = (template: CertificateTemplate = 'classic') => {
  switch (template) {
    case 'formal':
      return {
        border: '#7c2d12',
        accent: '#9a3412',
        subtitle: '#57534e',
        panel: 'rgba(255,255,255,0.95)',
      };
    case 'modern':
      return {
        border: '#0f766e',
        accent: '#0f766e',
        subtitle: '#334155',
        panel: 'rgba(255,255,255,0.94)',
      };
    case 'classic':
    default:
      return {
        border: '#1e3a8a',
        accent: '#1e3a8a',
        subtitle: '#475569',
        panel: 'rgba(255,255,255,0.92)',
      };
  }
};

const getBackgroundDesignCss = (design: NonNullable<Event['certificateTemplateConfig']>) => {
  if (design.backgroundImageUrl) {
    return '';
  }

  switch (design.backgroundDesign) {
    case 'diagonal-bands':
      return `
    .frame::before,
    .frame::after { content: ""; position: absolute; background: linear-gradient(135deg, transparent 0%, ${design.accentColor}18 100%); transform: rotate(-8deg); }
    .frame::before { width: 340px; height: 140px; top: 36px; right: -100px; }
    .frame::after { width: 420px; height: 160px; bottom: 24px; left: -130px; }`;
    case 'grid-lines':
      return `
    .frame::before,
    .frame::after { content: ""; position: absolute; inset: 0; }
    .frame::before {
      background-image: linear-gradient(${design.accentColor}12 1px, transparent 1px), linear-gradient(90deg, ${design.accentColor}12 1px, transparent 1px);
      background-size: 44px 44px;
    }
    .frame::after {
      inset: auto;
      width: 260px;
      height: 260px;
      right: -80px;
      top: -80px;
      border-radius: 999px;
      background: radial-gradient(circle, ${design.accentColor}22 0%, transparent 70%);
    }`;
    case 'soft-orbs':
    default:
      return `
    .frame::before,
    .frame::after { content: ""; position: absolute; border-radius: 999px; background: ${design.accentColor}14; }
    .frame::before { width: 240px; height: 240px; top: -120px; right: -40px; }
    .frame::after { width: 320px; height: 320px; bottom: -180px; left: -90px; }`;
  }
};

const buildSignatureMarkup = (signatureImageUrl: string | undefined) => {
  if (!signatureImageUrl) {
    return '<div class="line"></div>';
  }

  return `
    <div class="signature-image-wrap">
      <img class="signature-image" src="${escapeHtml(signatureImageUrl)}" alt="Organizer signature" />
    </div>
    <div class="line"></div>`;
};

const buildBackgroundImageMarkup = (backgroundImageUrl: string | undefined) => {
  if (!backgroundImageUrl) {
    return '';
  }

  return `<img class="frame-bg-image" src="${escapeHtml(backgroundImageUrl)}" alt="" />`;
};

const buildUploadedTemplateMarkup = ({
  attendeeName,
  eventTitle,
  eventDate,
  eventTime,
  verificationQrSvgMarkup,
  design,
}: {
  attendeeName: string;
  eventTitle: string;
  eventDate: string;
  eventTime: string;
  verificationQrSvgMarkup: string | null;
  design: NonNullable<Event['certificateTemplateConfig']>;
}) => `
  <div class="uploaded-page">
    <div class="uploaded-frame">
      <img class="uploaded-template-image" src="${escapeHtml(design.backgroundImageUrl)}" alt="" />
      <div class="uploaded-recipient" style="left: ${design.recipientNameX}%; top: ${design.recipientNameY}%;">
        ${escapeHtml(attendeeName)}
      </div>
      ${design.showEventTitle ? `<div class="uploaded-text uploaded-event-title" style="left: ${design.eventTitleX}%; top: ${design.eventTitleY}%;">${escapeHtml(eventTitle)}</div>` : ''}
      ${design.showEventDate ? `<div class="uploaded-text uploaded-event-date" style="left: ${design.eventDateX}%; top: ${design.eventDateY}%;">${escapeHtml(eventDate)}</div>` : ''}
      ${design.showEventTime ? `<div class="uploaded-text uploaded-event-time" style="left: ${design.eventTimeX}%; top: ${design.eventTimeY}%;">${escapeHtml(eventTime)}</div>` : ''}
      ${design.showSignature
        ? `<div class="uploaded-signature" style="left: ${design.signatureX}%; top: ${design.signatureY}%;">${
          design.signatureImageUrl
            ? `<img class="uploaded-signature-image" src="${escapeHtml(design.signatureImageUrl)}" alt="Organizer signature" />`
            : '<div class="uploaded-signature-placeholder">Signature</div>'
        }</div>`
        : ''}
      ${design.showVerificationQr && verificationQrSvgMarkup
        ? `<div class="uploaded-qr" style="left: ${design.verificationQrX}%; top: ${design.verificationQrY}%;">${verificationQrSvgMarkup}</div>`
        : ''}
    </div>
  </div>`;

export const buildCertificateMarkup = async ({
  attendeeName,
  eventTitle,
  issuedBy,
  eventDate,
  eventTime,
  verificationCode,
  template,
  templateConfig,
  includeVerificationQr = true,
}: {
  attendeeName: string;
  eventTitle: string;
  issuedBy: string;
  eventDate: string;
  eventTime: string;
  verificationCode: string;
  template?: CertificateTemplate;
  templateConfig?: Event['certificateTemplateConfig'];
  includeVerificationQr?: boolean;
}) => {
  const theme = getCertificateTheme(template);
  const design = normalizeCertificateTemplateConfig(template, templateConfig);
  const certificateIssuer = design.issuedByName || issuedBy;
  let verificationQrSvgMarkup: string | null = null;
  if (includeVerificationQr && shouldRenderVerificationQr) {
    try {
      verificationQrSvgMarkup = await QRCodeLib.toString(getCertificateVerificationUrl(verificationCode), {
        type: 'svg', errorCorrectionLevel: 'M', margin: 1, width: 180,
        color: { dark: design.accentColor, light: '#FFFFFF' },
      });
    } catch {
      verificationQrSvgMarkup = null;
    }
  }
  if (design.backgroundImageUrl) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; font-family: Arial, sans-serif; background: #fff; color: #0f172a; }
    .uploaded-page { width: 1123px; height: 794px; margin: 0 auto; background: #fff; overflow: hidden; }
    .uploaded-frame { position: relative; width: 1123px; height: 794px; overflow: hidden; }
    .uploaded-template-image {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .uploaded-recipient {
      position: absolute;
      transform: translate(-50%, -50%);
      background: transparent;
      text-align: center;
      font-family: ${getCertificateFontStack(design.fontFamily)};
      font-size: ${design.recipientNameFontSize}px;
      line-height: 1.2;
      font-weight: 700;
      color: #111827;
      max-width: 72%;
      white-space: nowrap;
      box-shadow: none;
    }
    .uploaded-text {
      position: absolute;
      transform: translate(-50%, -50%);
      background: transparent;
      text-align: center;
      font-family: ${getCertificateFontStack(design.fontFamily)};
      font-size: ${design.eventInfoFontSize}px;
      line-height: 1.2;
      font-weight: 600;
      color: #111827;
      max-width: 72%;
      white-space: nowrap;
      box-shadow: none;
    }
    .uploaded-signature {
      position: absolute;
      transform: translate(-50%, -50%);
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 180px;
      min-height: 70px;
    }
    .uploaded-signature-image {
      max-width: 220px;
      max-height: 76px;
      object-fit: contain;
    }
    .uploaded-signature-placeholder {
      padding: 8px 16px;
      border: 2px dashed #64748b;
      border-radius: 999px;
      background: rgba(255,255,255,0.9);
      color: #475569;
      font-size: 16px;
      font-weight: 700;
    }
    .uploaded-qr { position: absolute; transform: translate(-50%, -50%); width: 112px; height: 112px; padding: 6px; background: #fff; border-radius: 8px; }
    .uploaded-qr svg { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
  ${buildUploadedTemplateMarkup({ attendeeName, eventTitle, eventDate, eventTime, verificationQrSvgMarkup, design })}
</body>
</html>`;
  }
  const awardLine = applyCertificateTemplatePlaceholders(design.awardLine, { eventTitle, eventDate });
  const backgroundDesignCss = getBackgroundDesignCss(design);
  const backgroundImageMarkup = buildBackgroundImageMarkup(design.backgroundImageUrl);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; font-family: ${getCertificateFontStack(design.fontFamily)}; background: #f8fafc; color: #0f172a; }
    .page { width: 1123px; height: 794px; margin: 0 auto; padding: 30px; overflow: hidden; background: linear-gradient(135deg, ${design.backgroundStart} 0%, #f8fafc 45%, ${design.backgroundEnd} 100%); }
    .frame { height: 734px; border: 2px solid ${design.borderColor}; border-radius: 22px; background: ${theme.panel}; padding: 34px 52px 30px; position: relative; overflow: hidden; display: flex; flex-direction: column; }
    ${backgroundDesignCss}
    .frame-bg-image {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.24;
      z-index: 0;
      display: block;
    }
    .frame > :not(.frame-bg-image) {
      position: relative;
      z-index: 1;
    }
    .eyebrow { text-transform: uppercase; letter-spacing: 2.6px; color: ${design.accentColor}; font-size: 12px; font-weight: 700; text-align: center; margin-bottom: 10px; }
    h1 { text-align: center; font-size: 38px; line-height: 1.1; margin: 0; color: #0f172a; }
    .subtitle { text-align: center; color: ${theme.subtitle}; font-size: 16px; line-height: 1.4; margin-top: 10px; }
    .recipient-label { text-align: center; color: #64748b; font-size: 14px; margin-top: 26px; margin-bottom: 8px; }
    .recipient { text-align: center; font-size: ${design.recipientNameFontSize}px; color: #0f172a; margin: 0; font-weight: 700; }
    .divider { width: 180px; height: 2px; background: ${design.accentColor}; margin: 13px auto 20px; border-radius: 999px; }
    .body { text-align: center; font-size: 17px; line-height: 1.55; color: #334155; max-width: 760px; margin: 0 auto; }
    .event { color: ${design.accentColor}; font-weight: 700; }
    .summary { margin: 20px auto 0; max-width: 680px; border: 1px solid #cbd5e1; border-radius: 12px; padding: 10px 16px; background: rgba(255,255,255,0.72); }
    .summary-title { font-size: 12px; text-transform: uppercase; letter-spacing: 1.3px; color: ${design.accentColor}; font-weight: 700; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 5px 0; border-bottom: 1px solid #e2e8f0; text-align: left; }
    .footer { margin-top: auto; padding-top: 22px; display: flex; justify-content: space-between; gap: 24px; align-items: end; }
    .signature { flex: 1; }
    .signature-image-wrap { height: 62px; display: flex; align-items: end; justify-content: center; margin-bottom: 4px; }
    .signature-image { max-width: 220px; max-height: 56px; object-fit: contain; object-position: center bottom; display: block; }
    .line { height: 2px; background: #cbd5e1; margin-bottom: 10px; }
    .label { font-size: 13px; color: #475569; }
    .value { font-size: 16px; color: #0f172a; font-weight: 700; }
    .code-card { min-width: 280px; border: 1px solid #cbd5e1; border-radius: 12px; padding: 10px 14px; background: #f8fafc; text-align: left; display: flex; align-items: center; gap: 12px; }
    .code-label { font-size: 11px; text-transform: uppercase; letter-spacing: 1.3px; color: #64748b; margin-bottom: 5px; }
    .code-qr { width: 70px; height: 70px; flex: 0 0 70px; display: flex; border-radius: 8px; background: #fff; padding: 4px; align-items: center; justify-content: center; overflow: hidden; }
    .code-qr svg { width: 100%; height: 100%; display: block; }
    .code-value { font-size: 11px; font-weight: 700; color: ${design.accentColor}; word-break: break-word; letter-spacing: 0.4px; }
  </style>
</head>
<body>
  <div class="page">
    <div class="frame">
      ${backgroundImageMarkup}
      <div class="eyebrow">VeriTrack Certificate</div>
      <h1>${escapeHtml(design.title)}</h1>
      <div class="subtitle">${escapeHtml(design.subtitle)}</div>
      <div class="recipient-label">Presented to</div>
      <h2 class="recipient">${escapeHtml(attendeeName)}</h2>
      <div class="divider"></div>
      <div class="body">
        ${escapeHtml(awardLine).replace(
          escapeHtml(eventTitle),
          `<span class="event">${escapeHtml(eventTitle)}</span>`
        )}
      </div>
      <div class="footer">
        <div class="signature">
          ${buildSignatureMarkup(design.signatureImageUrl)}
          <div class="label">${escapeHtml(design.issuedByLabel)}</div>
          <div class="value">${escapeHtml(certificateIssuer)}</div>
        </div>
        <div class="code-card">
          ${verificationQrSvgMarkup ? `<div class=\"code-qr\" aria-label=\"Verification QR code\">${verificationQrSvgMarkup}</div>` : ''}
          <div><div class="code-label">${escapeHtml(design.verificationLabel)}</div><div class="code-value">${escapeHtml(verificationCode)}</div></div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
};

export const saveCertificate = async (certData: Omit<Certificate, 'id'>): Promise<string> => {
  const ref2 = collection(db, 'certificates');
  const docRef = await addDoc(ref2, {
    ...certData,
    eventDate: Timestamp.fromDate(certData.eventDate),
    issuedAt: Timestamp.fromDate(certData.issuedAt),
  });
  return docRef.id;
};

export const getUserCertificates = async (userId: string): Promise<Certificate[]> => {
  const q = query(collection(db, 'certificates'), where('userId', '==', userId));
  const snapshot = await getDocsFromServer(q).catch(() => getDocs(q));
  return sortCertificatesByIssuedAt(snapshot.docs.map((d) => convertCertificate(d.id, d.data())));
};

export const subscribeToUserCertificates = (
  userId: string,
  onUpdate: (certificates: Certificate[]) => void
): (() => void) => {
  const q = query(collection(db, 'certificates'), where('userId', '==', userId));
  return subscribeToSharedFirestoreListener(
    `certificates:user:${userId}`,
    (publish, fail) => onSnapshot(
      q,
      (snapshot) => publish(sortCertificatesByIssuedAt(snapshot.docs.map((d) => convertCertificate(d.id, d.data())))),
      fail,
    ),
    onUpdate,
  );
};

export const getEventCertificates = async (eventId: string): Promise<Certificate[]> => {
  const q = query(collection(db, 'certificates'), where('eventId', '==', eventId));
  const snapshot = await getDocs(q);
  return sortCertificatesByIssuedAt(snapshot.docs.map((d) => convertCertificate(d.id, d.data())));
};

export const uploadCertificatePdf = async (
  uploadSource: Blob | string,
  filename: string
): Promise<string> => {
  const uploadData =
    typeof uploadSource === 'string'
      ? await (async () => {
          const response = await fetch(uploadSource);
          if (!response.ok) {
            throw new Error(`Unable to read the generated certificate PDF (${response.status}).`);
          }
          return await response.blob();
        })()
      : uploadSource;

  const storageRef = ref(storage, `certificates/${filename}`);
  await uploadBytes(storageRef, uploadData, { contentType: 'application/pdf' });
  return await getDownloadURL(storageRef);
};

export const deleteCertificateRecord = async (certificate: Certificate): Promise<void> => {
  await deleteDoc(doc(db, 'certificates', certificate.id));

  try {
    if (certificate.pdfUrl?.trim()) {
      const storageRef = ref(storage, certificate.pdfUrl);
      await deleteObject(storageRef);
    }
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'storage/object-not-found') {
      return;
    }

    console.warn('Certificate PDF cleanup failed after record deletion.', {
      certificateId: certificate.id,
      pdfUrl: certificate.pdfUrl,
      error,
    });
  }
};

const createCertificateDocumentHtml = (pages: string[]) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    @page { size: A4 landscape; margin: 0; }
    html, body { margin: 0; padding: 0; background: #f8fafc; }
    body { font-family: Arial, sans-serif; }
    .certificate-page { page-break-after: always; break-after: page; }
    .certificate-page:last-child { page-break-after: auto; break-after: auto; }
  </style>
</head>
<body>
  ${pages.map((page) => `<div class="certificate-page">${page}</div>`).join('')}
</body>
</html>`;

const hasSubmittedEvaluation = (
  submissions: EventEvaluationSubmission[],
  userId: string,
  targetType: EventEvaluationSubmission['targetType'],
  targetId: string
) =>
  submissions.some(
    (submission) =>
      submission.userId === userId &&
      submission.targetType === targetType &&
      submission.targetId === targetId &&
      submission.responses.length > 0
  );

export const getMissingEvaluationRequirements = (
  event: Event,
  userId: string,
  submissions: EventEvaluationSubmission[]
): string[] => {
  const config = event.evaluationConfig;
  const missing: string[] = [];

  const evaluationForms =
    config?.evaluationForms?.filter((form) => form.requiredBeforeCertificate && form.questions.length > 0)
    ?? [];

  evaluationForms.forEach((form) => {
    if (!hasSubmittedEvaluation(submissions, userId, 'evaluation', form.id)) {
      missing.push(`Certificate evaluation: ${form.title}`);
    }
  });

  if (config?.requireSpeakerEvaluations && config.speakerQuestions.length > 0) {
    if (!hasSubmittedEvaluation(submissions, userId, 'checkpoint', 'event-general')) {
      missing.push(`Event evaluation: ${event.title} evaluation`);
    }
  }

  if (
    config?.endingEvaluationEnabled &&
    config.endingEvaluationRequired &&
    !hasSubmittedEvaluation(submissions, userId, 'ending', 'event-ending')
  ) {
    missing.push('Ending event evaluation');
  }

  return missing;
};

export const generateCertificateForAttendance = async ({
  attendee,
  event,
  allAttendance,
}: {
  attendee: Attendance;
  event: Event;
  allAttendance: Attendance[];
}): Promise<Certificate> => {
  const issuedAt = new Date();
  const attendeeUserId = toSafeDisplayValue(attendee.userId, 'unknown-user');
  const attendeeName = getDisplayNameForAttendance(attendee);
  const eventTitle = toSafeDisplayValue(event.title, 'Untitled Event');
  const organizerName = toSafeDisplayValue(event.organizerName, 'Event Organizer');
  const issuedBy = await resolveCertificateIssuedBy(event);
  const verificationCode = createVerificationCode(event.id, attendeeUserId);
  const markup = await buildCertificateMarkup({
    attendeeName,
    eventTitle,
    issuedBy,
    eventDate: event.startDate.toDateString(),
    eventTime: format(event.startDate, 'p'),
    verificationCode,
    template: event.certificateTemplate,
    templateConfig: event.certificateTemplateConfig,
  });

  const pdfBlob = await renderCertificateHtmlPagesToPdfBlob([markup]);
  const pdfUrl = await uploadCertificatePdf(pdfBlob, createCertificateFilename(event, attendee));
  const certificateData: Omit<Certificate, 'id'> = {
    userId: attendeeUserId,
    userName: attendeeName,
    eventId: event.id,
    eventTitle,
    eventDate: event.startDate,
    issuedAt,
    pdfUrl,
    verificationCode,
    organizerName,
    issuedBy,
  };

  const id = await saveCertificate(certificateData);
  return { id, ...certificateData };
};

export const generateCertificatesPdfForEvent = async ({
  event,
  certificates,
}: {
  event: Event;
  certificates: Certificate[];
}): Promise<Blob> => {
  const sortedCertificates = sortCertificatesByIssuedAt(certificates).reverse();

  if (!sortedCertificates.length) {
    throw new Error('No generated certificates are available for this event yet.');
  }

  const pages = await Promise.all(
    sortedCertificates.map((certificate) =>
      buildCertificateMarkup({
        attendeeName: certificate.userName,
        eventTitle: event.title,
        issuedBy: certificate.issuedBy || getCertificateIssuedByFallback(event),
        eventDate: certificate.eventDate.toDateString(),
        eventTime: format(event.startDate, 'p'),
        verificationCode: certificate.verificationCode,
        template: event.certificateTemplate,
        templateConfig: event.certificateTemplateConfig,
        includeVerificationQr: false,
      })
    )
  );

  return await renderCertificateHtmlPagesToPdfBlob(pages);
};

export const generateCertificatesForEvent = async ({
  event,
  attendees,
  existingCertificates,
  onProgress,
}: {
  event: Event;
  attendees: Attendance[];
  existingCertificates?: Certificate[];
  onProgress?: (progress: CertificateGenerationProgress) => void;
}): Promise<CertificateGenerationResult> => {
  const quota = await checkDailyLimit('bulk_certificate_generation', 3);
  if (!quota.allowed) {
    throw new Error('Daily bulk certificate generation limit reached. Please try again after the Firebase daily quota resets.');
  }

  const evaluationSubmissions = await getEventEvaluationSubmissions(event.id);
  const existingUserIds = new Set((existingCertificates ?? []).map((item) => item.userId));
  const uniqueEligibleAttendance = Object.values(
    attendees
      .filter(isAttendanceEligibleForCertificate)
      .reduce<Record<string, Attendance>>((acc, attendance) => {
        const current = acc[attendance.userId];
        if (!current || current.scannedAt < attendance.scannedAt) {
          acc[attendance.userId] = attendance;
        }
        return acc;
      }, {})
  );

  const skipped = uniqueEligibleAttendance.filter((attendee) => existingUserIds.has(attendee.userId));
  const pendingAttendees = uniqueEligibleAttendance.filter((attendee) => !existingUserIds.has(attendee.userId));
  const created: Certificate[] = [];
  const failed: CertificateGenerationFailure[] = [];

  for (let index = 0; index < pendingAttendees.length; index += 1) {
    const attendee = pendingAttendees[index];
    onProgress?.({
      completed: index,
      total: pendingAttendees.length,
      attendee,
      created: created.length,
      failed: failed.length,
      alreadyIssued: skipped.length,
    });
    try {
      const missingEvaluationRequirements = getMissingEvaluationRequirements(
        event,
        attendee.userId,
        evaluationSubmissions
      );
      if (missingEvaluationRequirements.length > 0) {
        failed.push({
          attendee,
          reason: `Missing required evaluations: ${missingEvaluationRequirements.join(', ')}.`,
        });
      } else {
        const certificate = await generateCertificateForAttendance({
          attendee,
          event,
          allAttendance: attendees,
        });
        created.push(certificate);
      }
    } catch (error) {
      console.error('Certificate generation failed for attendee', {
        attendeeUserId: attendee.userId,
        attendeeName: attendee.userName,
        eventId: event.id,
        error,
      });
      failed.push({
        attendee,
        reason: getCertificateGenerationErrorReason(error),
      });
    }
    onProgress?.({
      completed: index + 1,
      total: pendingAttendees.length,
      attendee,
      created: created.length,
      failed: failed.length,
      alreadyIssued: skipped.length,
    });
  }

  return { created, skipped, failed };
};

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');

if (!admin.apps.length) {
  admin.initializeApp();
}

const SMTP_EMAIL = defineSecret('SMTP_EMAIL');
const SMTP_APP_PASSWORD = defineSecret('SMTP_APP_PASSWORD');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_CSV_BYTES = 2 * 1024 * 1024;

const sanitizeHeaderText = (value, maxLength = 160) =>
  String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLength);

const sanitizeFileName = (value) => {
  const cleaned = String(value ?? '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  if (!cleaned) {
    return 'veritrack-report.csv';
  }
  return cleaned.toLowerCase().endsWith('.csv') ? cleaned : `${cleaned}.csv`;
};

exports.sendReportCsvEmail = onCall(
  {
    region: 'asia-southeast1',
    secrets: [SMTP_EMAIL, SMTP_APP_PASSWORD],
    cors: true,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in to send report emails.');
    }

    const userSnap = await admin.firestore().collection('users').doc(uid).get();
    const userData = userSnap.data() || {};
    const role = userData.role;
    if (role !== 'admin' && role !== 'dev' && role !== 'organizer') {
      throw new HttpsError(
        'permission-denied',
        'Only organizers or admins can send CSV reports to professors.'
      );
    }

    const data = request.data || {};
    const recipientEmail = String(data.to ?? '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(recipientEmail)) {
      throw new HttpsError('invalid-argument', 'A valid professor email address is required.');
    }

    const csvContent = typeof data.csvContent === 'string' ? data.csvContent : '';
    if (!csvContent.trim()) {
      throw new HttpsError('invalid-argument', 'CSV content cannot be empty.');
    }
    if (Buffer.byteLength(csvContent, 'utf8') > MAX_CSV_BYTES) {
      throw new HttpsError('invalid-argument', 'CSV attachment exceeds the 2 MB size limit.');
    }

    const smtpEmail = SMTP_EMAIL.value()?.trim();
    const smtpPass = SMTP_APP_PASSWORD.value()?.trim();
    if (!smtpEmail || !smtpPass) {
      throw new HttpsError(
        'failed-precondition',
        'Gmail sender secrets (SMTP_EMAIL / SMTP_APP_PASSWORD) are not configured on Firebase.'
      );
    }

    const professorName = sanitizeHeaderText(data.professorName, 80);
    const eventTitle = sanitizeHeaderText(data.eventTitle || 'VeriTrack Event', 140);
    const reportTitle = sanitizeHeaderText(data.reportTitle || 'Event Report', 100);
    const fileName = sanitizeFileName(data.fileName);
    const summaryText = String(data.summaryText ?? '').trim().slice(0, 2000);
    const senderName = sanitizeHeaderText(userData.displayName || userData.email || 'VeriTrack Organizer', 80);

    const greeting = professorName ? `Hello ${professorName},` : 'Hello Professor,';
    const bodyLines = [
      greeting,
      '',
      `Attached is the ${reportTitle} CSV report for "${eventTitle}".`,
      ...(summaryText ? ['', summaryText] : []),
      '',
      `Exported by: ${senderName}`,
      `Sent automatically via VeriTrack`,
    ];

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: smtpEmail,
        pass: smtpPass,
      },
    });

    try {
      await transporter.sendMail({
        from: `VeriTrack Reports <${smtpEmail}>`,
        to: recipientEmail,
        replyTo: typeof userData.email === 'string' && EMAIL_REGEX.test(userData.email) ? userData.email : undefined,
        subject: `[VeriTrack] ${reportTitle} - ${eventTitle}`,
        text: bodyLines.join('\n'),
        attachments: [
          {
            filename: fileName,
            content: csvContent,
            contentType: 'text/csv;charset=utf-8',
          },
        ],
      });
    } catch (mailError) {
      const details = mailError instanceof Error ? mailError.message : 'SMTP delivery failed.';
      throw new HttpsError(
        'failed-precondition',
        `Gmail delivery failed (${details}). Verify SMTP_EMAIL and SMTP_APP_PASSWORD in Firebase Secrets.`
      );
    }

    return {
      sent: true,
      to: recipientEmail,
      fileName,
    };
  }
);

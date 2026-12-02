import { CertificateBackgroundDesign, CertificateTemplate, CertificateTemplateConfig } from '../models/types';

const TEMPLATE_DEFAULTS: Record<CertificateTemplate, CertificateTemplateConfig> = {
  classic: {
    title: 'Certificate of Attendance',
    subtitle: 'This certificate is presented in recognition of verified attendance.',
    awardLine: 'for participating in {eventTitle}, held on {eventDate}. Attendance has been verified through the VeriTrack system.',
    verificationLabel: 'Verification QR',
    issuedByLabel: 'Issued by',
    issuedByName: '',
    fontFamily: 'sans',
    recipientNameFontSize: 36,
    eventInfoFontSize: 22,
    recipientNameX: 50,
    recipientNameY: 50,
    showEventTitle: false,
    eventTitleX: 50,
    eventTitleY: 62,
    showEventDate: false,
    eventDateX: 50,
    eventDateY: 70,
    showEventTime: false,
    eventTimeX: 50,
    eventTimeY: 76,
    showSignature: false,
    signatureX: 50,
    signatureY: 84,
    showVerificationQr: true,
    verificationQrX: 88,
    verificationQrY: 82,
    backgroundDesign: 'soft-orbs',
    accentColor: '#1E3A8A',
    borderColor: '#1E3A8A',
    backgroundStart: '#EFF6FF',
    backgroundEnd: '#ECFEFF',
  },
  formal: {
    title: 'Certificate of Attendance',
    subtitle: 'This certificate is presented in recognition of verified attendance.',
    awardLine: 'for participating in {eventTitle}, held on {eventDate}. Attendance has been verified through the VeriTrack system.',
    verificationLabel: 'Verification QR',
    issuedByLabel: 'Issued by',
    issuedByName: '',
    fontFamily: 'serif',
    recipientNameFontSize: 36,
    eventInfoFontSize: 22,
    recipientNameX: 50,
    recipientNameY: 50,
    showEventTitle: false,
    eventTitleX: 50,
    eventTitleY: 62,
    showEventDate: false,
    eventDateX: 50,
    eventDateY: 70,
    showEventTime: false,
    eventTimeX: 50,
    eventTimeY: 76,
    showSignature: false,
    signatureX: 50,
    signatureY: 84,
    showVerificationQr: true,
    verificationQrX: 88,
    verificationQrY: 82,
    backgroundDesign: 'diagonal-bands',
    accentColor: '#9A3412',
    borderColor: '#7C2D12',
    backgroundStart: '#FAF5FF',
    backgroundEnd: '#FFF7ED',
  },
  modern: {
    title: 'Certificate of Attendance',
    subtitle: 'This certificate is presented in recognition of verified attendance.',
    awardLine: 'for participating in {eventTitle}, held on {eventDate}. Attendance has been verified through the VeriTrack system.',
    verificationLabel: 'Verification QR',
    issuedByLabel: 'Issued by',
    issuedByName: '',
    fontFamily: 'sans',
    recipientNameFontSize: 36,
    eventInfoFontSize: 22,
    recipientNameX: 50,
    recipientNameY: 50,
    showEventTitle: false,
    eventTitleX: 50,
    eventTitleY: 62,
    showEventDate: false,
    eventDateX: 50,
    eventDateY: 70,
    showEventTime: false,
    eventTimeX: 50,
    eventTimeY: 76,
    showSignature: false,
    signatureX: 50,
    signatureY: 84,
    showVerificationQr: true,
    verificationQrX: 88,
    verificationQrY: 82,
    backgroundDesign: 'grid-lines',
    accentColor: '#0F766E',
    borderColor: '#0F766E',
    backgroundStart: '#ECFEFF',
    backgroundEnd: '#ECFCCB',
  },
};

const sanitizeColor = (value: string | undefined, fallback: string) => {
  const normalized = value?.trim().toUpperCase();
  return /^#([0-9A-F]{6})$/.test(normalized ?? '') ? normalized! : fallback;
};

const sanitizeBackgroundDesign = (
  value: CertificateBackgroundDesign | undefined,
  fallback: CertificateBackgroundDesign
) => {
  if (value === 'soft-orbs' || value === 'diagonal-bands' || value === 'grid-lines') {
    return value;
  }
  return fallback;
};

const sanitizePercent = (value: unknown, fallback: number) => {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.min(100, Math.max(0, numeric));
};

const sanitizeFontSize = (value: unknown, fallback: number) => {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? Math.min(72, Math.max(10, numeric)) : fallback;
};

export const getDefaultCertificateTemplateConfig = (template: CertificateTemplate = 'classic'): CertificateTemplateConfig => ({
  ...TEMPLATE_DEFAULTS[template],
});

export const normalizeCertificateTemplateConfig = (
  template: CertificateTemplate = 'classic',
  config?: Partial<CertificateTemplateConfig> | null
): CertificateTemplateConfig => {
  const defaults = getDefaultCertificateTemplateConfig(template);
  const signatureImageUrl = config?.signatureImageUrl?.trim();
  const backgroundImageUrl = config?.backgroundImageUrl?.trim();

  return {
    title: config?.title?.trim() || defaults.title,
    subtitle: config?.subtitle?.trim() || defaults.subtitle,
    awardLine: config?.awardLine?.trim() || defaults.awardLine,
    verificationLabel: config?.verificationLabel?.trim() || defaults.verificationLabel,
    issuedByLabel: config?.issuedByLabel?.trim() || defaults.issuedByLabel,
    issuedByName: config?.issuedByName?.trim() || '',
    fontFamily: config?.fontFamily === 'serif' || config?.fontFamily === 'mono' ? config.fontFamily : 'sans',
    recipientNameFontSize: sanitizeFontSize(config?.recipientNameFontSize, defaults.recipientNameFontSize),
    eventInfoFontSize: sanitizeFontSize(config?.eventInfoFontSize, defaults.eventInfoFontSize),
    signatureImageUrl: signatureImageUrl || undefined,
    backgroundImageUrl: backgroundImageUrl || undefined,
    recipientNameX: sanitizePercent(config?.recipientNameX, defaults.recipientNameX),
    recipientNameY: sanitizePercent(config?.recipientNameY, defaults.recipientNameY),
    showEventTitle: Boolean(config?.showEventTitle),
    eventTitleX: sanitizePercent(config?.eventTitleX, defaults.eventTitleX),
    eventTitleY: sanitizePercent(config?.eventTitleY, defaults.eventTitleY),
    showEventDate: Boolean(config?.showEventDate),
    eventDateX: sanitizePercent(config?.eventDateX, defaults.eventDateX),
    eventDateY: sanitizePercent(config?.eventDateY, defaults.eventDateY),
    showEventTime: Boolean(config?.showEventTime),
    eventTimeX: sanitizePercent(config?.eventTimeX, defaults.eventTimeX),
    eventTimeY: sanitizePercent(config?.eventTimeY, defaults.eventTimeY),
    showSignature: Boolean(config?.showSignature),
    signatureX: sanitizePercent(config?.signatureX, defaults.signatureX),
    signatureY: sanitizePercent(config?.signatureY, defaults.signatureY),
    showVerificationQr: config?.showVerificationQr !== false,
    verificationQrX: sanitizePercent(config?.verificationQrX, defaults.verificationQrX),
    verificationQrY: sanitizePercent(config?.verificationQrY, defaults.verificationQrY),
    backgroundDesign: sanitizeBackgroundDesign(config?.backgroundDesign, defaults.backgroundDesign),
    accentColor: sanitizeColor(config?.accentColor, defaults.accentColor),
    borderColor: sanitizeColor(config?.borderColor, defaults.borderColor),
    backgroundStart: sanitizeColor(config?.backgroundStart, defaults.backgroundStart),
    backgroundEnd: sanitizeColor(config?.backgroundEnd, defaults.backgroundEnd),
  };
};

export const applyCertificateTemplatePlaceholders = (
  text: string,
  values: { eventTitle: string; eventDate: string }
) =>
  text
    .replace(/\{eventTitle\}/g, values.eventTitle)
    .replace(/\{eventDate\}/g, values.eventDate);

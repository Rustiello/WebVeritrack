const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const DANGEROUS_INPUT_REGEX = /<\s*\/?\s*script\b|javascript:|data:\s*text\/html|on\w+\s*=|<[^>]+>/i;
const SECTION_CODE_REGEX = /^[A-Z0-9]+(?:-[A-Z0-9]+)+$/i;

type SanitizeTextOptions = {
  allowMultiline?: boolean;
  minLength?: number;
  maxLength?: number;
  fieldName?: string;
};

const buildFieldLabel = (fieldName?: string) => fieldName || 'This field';

const normalizeWhitespace = (value: string, allowMultiline: boolean) => {
  const withoutControls = value.replace(CONTROL_CHARS_REGEX, '');

  if (allowMultiline) {
    return withoutControls
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  return withoutControls.replace(/\s+/g, ' ').trim();
};

export const sanitizePlainText = (
  value: unknown,
  {
    allowMultiline = false,
    minLength = 0,
    maxLength = 200,
    fieldName,
  }: SanitizeTextOptions = {}
): string => {
  if (typeof value !== 'string') {
    throw new Error(`${buildFieldLabel(fieldName)} must be text.`);
  }

  const normalized = normalizeWhitespace(value, allowMultiline);

  if (normalized.length < minLength) {
    if (normalized.length === 0 && minLength > 0) {
      throw new Error(`${buildFieldLabel(fieldName)} is required.`);
    }

    throw new Error(`${buildFieldLabel(fieldName)} must be at least ${minLength} characters.`);
  }

  if (normalized.length > maxLength) {
    throw new Error(`${buildFieldLabel(fieldName)} must be ${maxLength} characters or fewer.`);
  }

  if (DANGEROUS_INPUT_REGEX.test(normalized)) {
    throw new Error(`${buildFieldLabel(fieldName)} contains blocked content.`);
  }

  return normalized;
};

export const sanitizeOptionalPlainText = (
  value: unknown,
  options: SanitizeTextOptions = {}
): string | undefined => {
  if (value == null) {
    return undefined;
  }

  const normalized = sanitizePlainText(value, { ...options, minLength: 0 });
  return normalized.length ? normalized : undefined;
};

export const sanitizeEmailAddress = (value: unknown, fieldName = 'Email address'): string => {
  const normalized = sanitizePlainText(value, {
    fieldName,
    maxLength: 254,
  }).toLowerCase();

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalized)) {
    throw new Error(`${fieldName} is invalid.`);
  }

  return normalized;
};

export const sanitizeSectionCode = (value: unknown, fieldName = 'Section'): string => {
  const normalized = sanitizePlainText(value, {
    fieldName,
    minLength: 1,
    maxLength: 60,
  }).toUpperCase();

  if (!SECTION_CODE_REGEX.test(normalized)) {
    throw new Error(`${fieldName} must include a hyphen, like 3BSIS-1.`);
  }

  return normalized;
};

export const sanitizeHttpUrl = (value: unknown, fieldName = 'URL'): string | undefined => {
  const normalized = sanitizeOptionalPlainText(value, { fieldName, maxLength: 2000 });
  if (!normalized) {
    return undefined;
  }

  let parsed: URL;

  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`${fieldName} is invalid.`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`${fieldName} must use http or https.`);
  }

  return parsed.toString();
};

export const sanitizeFiniteNumber = (
  value: unknown,
  {
    fieldName,
    min,
    max,
  }: {
    fieldName?: string;
    min?: number;
    max?: number;
  } = {}
): number => {
  const numericValue = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(numericValue)) {
    throw new Error(`${buildFieldLabel(fieldName)} must be a valid number.`);
  }

  if (min != null && numericValue < min) {
    throw new Error(`${buildFieldLabel(fieldName)} must be at least ${min}.`);
  }

  if (max != null && numericValue > max) {
    throw new Error(`${buildFieldLabel(fieldName)} must be ${max} or less.`);
  }

  return numericValue;
};

export const sanitizeDateValue = (value: unknown, fieldName: string): Date => {
  const parsed =
    value instanceof Date
      ? new Date(value)
      : typeof value === 'string' || typeof value === 'number'
        ? new Date(value)
        : null;

  if (!parsed || Number.isNaN(parsed.getTime())) {
    throw new Error(`${fieldName} is invalid.`);
  }

  return parsed;
};

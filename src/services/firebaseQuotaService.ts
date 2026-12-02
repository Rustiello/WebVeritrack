import AsyncStorage from '@react-native-async-storage/async-storage';

import { auth } from '../config/firebase';

type FirebaseLikeError = {
  code?: unknown;
  message?: unknown;
};

type DailyQuotaRecord = { date: string; count: number };

const STORAGE_PREFIX = 'veritrack.firebaseDailyQuota.';

const getPacificDateKey = (): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

const normalizeKeyPart = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 120);

const getStorageKey = (action: string) => {
  // This is intentionally device-local: it reduces expensive retries without
  // consuming Firestore reads/writes to maintain global quota state.
  const userId = auth.currentUser?.uid ?? 'anonymous';
  return `${STORAGE_PREFIX}${normalizeKeyPart(userId)}.${normalizeKeyPart(action)}`;
};

const readRecord = (raw: string | null, date: string): DailyQuotaRecord => {
  if (!raw) return { date, count: 0 };

  try {
    const parsed = JSON.parse(raw) as Partial<DailyQuotaRecord>;
    if (parsed.date === date && Number.isInteger(parsed.count) && (parsed.count ?? 0) >= 0) {
      return { date, count: parsed.count! };
    }
  } catch {
    // A corrupt local entry should not prevent normal app use.
  }

  return { date, count: 0 };
};

/**
 * Consumes one device-local allowance for an expensive action. Counts reset at
 * midnight Pacific time, aligned with Firebase's daily quota reset schedule.
 */
export const checkDailyLimit = async (
  action: string,
  maxPerDay: number
): Promise<{ allowed: boolean; remaining: number }> => {
  if (!Number.isInteger(maxPerDay) || maxPerDay < 1) {
    return { allowed: false, remaining: 0 };
  }

  const date = getPacificDateKey();
  const storageKey = getStorageKey(action);
  const record = readRecord(await AsyncStorage.getItem(storageKey), date);

  if (record.count >= maxPerDay) {
    return { allowed: false, remaining: 0 };
  }

  const nextCount = record.count + 1;
  await AsyncStorage.setItem(storageKey, JSON.stringify({ date, count: nextCount }));
  return { allowed: true, remaining: maxPerDay - nextCount };
};

/**
 * Firebase does not expose a live project-wide usage counter to mobile apps.
 * This detects the authoritative rejection returned after a quota is reached
 * so the app can explain what happened instead of showing a generic error.
 */
export const isQuotaExceededError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false;

  const { code, message } = error as FirebaseLikeError;
  const normalizedCode = typeof code === 'string' ? code.toLowerCase() : '';
  const normalizedMessage = typeof message === 'string' ? message.toLowerCase() : '';

  return normalizedCode === 'resource-exhausted'
    || normalizedCode === 'firestore/resource-exhausted'
    || normalizedCode === 'storage/quota-exceeded'
    || normalizedMessage.includes('quota')
    || normalizedMessage.includes('resource exhausted')
    || normalizedMessage.includes('too many requests');
};

export const isFirebaseQuotaReachedError = isQuotaExceededError;

export const getFirebaseQuotaReachedMessage = (error: unknown): string | null =>
  isQuotaExceededError(error)
    ? 'VeriTrack has reached a Firebase usage limit. Please try again after the next Firebase quota reset.'
    : null;

import AsyncStorage from '@react-native-async-storage/async-storage';

type ClientRateLimitOptions = {
  maxAttempts: number;
  windowMs: number;
  message: string;
};

const STORAGE_PREFIX = 'veritrack.rateLimit.';

const buildRateLimitError = (message: string): Error & { code: string } => {
  const error = new Error(message) as Error & { code: string };
  error.code = 'rate-limit/exceeded';
  return error;
};

const normalizeKeyPart = (value: string) => value.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 120);

const getStorageKey = (key: string) => `${STORAGE_PREFIX}${normalizeKeyPart(key)}`;

export const assertClientRateLimit = async (
  key: string,
  { maxAttempts, windowMs, message }: ClientRateLimitOptions
): Promise<void> => {
  const storageKey = getStorageKey(key);
  const now = Date.now();
  const windowStart = now - windowMs;

  const raw = await AsyncStorage.getItem(storageKey);
  const timestamps = raw ? (JSON.parse(raw) as number[]) : [];
  const activeTimestamps = timestamps.filter((value) => Number.isFinite(value) && value >= windowStart);

  if (activeTimestamps.length >= maxAttempts) {
    throw buildRateLimitError(message);
  }

  activeTimestamps.push(now);
  await AsyncStorage.setItem(storageKey, JSON.stringify(activeTimestamps));
};

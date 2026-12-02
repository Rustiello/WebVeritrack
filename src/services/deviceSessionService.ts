import AsyncStorage from '@react-native-async-storage/async-storage';

const DEVICE_ID_STORAGE_KEY = 'veritrack:session-device-id';

const buildFallbackId = () => `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const getOrCreateSessionDeviceId = async (): Promise<string> => {
  const existingId = (await AsyncStorage.getItem(DEVICE_ID_STORAGE_KEY))?.trim();

  if (existingId) {
    return existingId;
  }

  const nextId = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : buildFallbackId();

  await AsyncStorage.setItem(DEVICE_ID_STORAGE_KEY, nextId);
  return nextId;
};

export const getSessionDeviceLabel = () => {
  if (typeof navigator === 'undefined') {
    return 'Web browser';
  }

  const ua = navigator.userAgent || '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua)
      ? 'macOS'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad|iPod/.test(ua)
          ? 'iOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Web';

  return `${browser} (${os})`;
};

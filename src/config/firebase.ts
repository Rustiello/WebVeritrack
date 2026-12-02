import { initializeApp, getApps, getApp } from 'firebase/app';
import { Auth, browserLocalPersistence, getAuth, initializeAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getStorage } from 'firebase/storage';

const requirePublicEnv = (name: string, value: string | undefined): string => {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error(`Missing required environment variable: ${name}. Set it in .env or Vercel project settings.`);
  }
  return trimmed;
};

const firebaseConfig = {
  apiKey: requirePublicEnv('EXPO_PUBLIC_FIREBASE_API_KEY', process.env.EXPO_PUBLIC_FIREBASE_API_KEY),
  authDomain: requirePublicEnv('EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN),
  projectId: requirePublicEnv('EXPO_PUBLIC_FIREBASE_PROJECT_ID', process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID),
  storageBucket: requirePublicEnv('EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET', process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: requirePublicEnv('EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID),
  appId: requirePublicEnv('EXPO_PUBLIC_FIREBASE_APP_ID', process.env.EXPO_PUBLIC_FIREBASE_APP_ID),
};

const PRIMARY_APP_NAME = '[DEFAULT]';
const FALLBACK_APP_NAME = 'veritrack-app';

const existingPrimaryApp = getApps().find((app) => app.name === PRIMARY_APP_NAME);
const existingFallbackApp = getApps().find((app) => app.name === FALLBACK_APP_NAME);

const hasConfigMismatch =
  !!existingPrimaryApp &&
  (existingPrimaryApp.options.apiKey !== firebaseConfig.apiKey ||
    existingPrimaryApp.options.projectId !== firebaseConfig.projectId);

const app =
  !existingPrimaryApp
    ? initializeApp(firebaseConfig)
    : hasConfigMismatch
      ? existingFallbackApp ?? initializeApp(firebaseConfig, FALLBACK_APP_NAME)
      : getApp();

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, { persistence: browserLocalPersistence });
} catch {
  authInstance = getAuth(app);
}

export const auth = authInstance;
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, 'asia-southeast1');

export default app;

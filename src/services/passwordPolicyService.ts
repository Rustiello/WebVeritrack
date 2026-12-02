import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';

import { db } from '../config/firebase';
import { PasswordRequirementsConfig } from '../utils/passwordValidation';

const PASSWORD_POLICY_DOC = doc(db, 'appSettings', 'passwordRequirements');

export const DEFAULT_PASSWORD_REQUIREMENTS: PasswordRequirementsConfig = {
  requireUppercase: true,
  requireLowercase: true,
  requireSpecialCharacter: true,
  requireNumericCharacter: true,
  requireMinimumLength: true,
  minimumLength: 8,
};

const normalizeMinimumLength = (value: unknown) => {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return DEFAULT_PASSWORD_REQUIREMENTS.minimumLength;
  }

  return Math.min(32, Math.max(1, Math.round(value)));
};

export const normalizePasswordRequirements = (value: Partial<PasswordRequirementsConfig> | undefined | null): PasswordRequirementsConfig => ({
  requireUppercase: value?.requireUppercase ?? DEFAULT_PASSWORD_REQUIREMENTS.requireUppercase,
  requireLowercase: value?.requireLowercase ?? DEFAULT_PASSWORD_REQUIREMENTS.requireLowercase,
  requireSpecialCharacter: value?.requireSpecialCharacter ?? DEFAULT_PASSWORD_REQUIREMENTS.requireSpecialCharacter,
  requireNumericCharacter: value?.requireNumericCharacter ?? DEFAULT_PASSWORD_REQUIREMENTS.requireNumericCharacter,
  requireMinimumLength: value?.requireMinimumLength ?? DEFAULT_PASSWORD_REQUIREMENTS.requireMinimumLength,
  minimumLength: normalizeMinimumLength(value?.minimumLength),
});

export const getPasswordRequirements = async (): Promise<PasswordRequirementsConfig> => {
  const snapshot = await getDoc(PASSWORD_POLICY_DOC);
  if (!snapshot.exists()) {
    return DEFAULT_PASSWORD_REQUIREMENTS;
  }

  return normalizePasswordRequirements(snapshot.data() as Partial<PasswordRequirementsConfig>);
};

export const subscribeToPasswordRequirements = (
  callback: (config: PasswordRequirementsConfig) => void,
  onError?: (error: Error) => void
) =>
  onSnapshot(
    PASSWORD_POLICY_DOC,
    (snapshot) => {
      if (!snapshot.exists()) {
        callback(DEFAULT_PASSWORD_REQUIREMENTS);
        return;
      }

      callback(normalizePasswordRequirements(snapshot.data() as Partial<PasswordRequirementsConfig>));
    },
    (error) => {
      onError?.(error);
    }
  );

export const savePasswordRequirements = async (config: PasswordRequirementsConfig): Promise<void> => {
  await setDoc(PASSWORD_POLICY_DOC, normalizePasswordRequirements(config), { merge: true });
};

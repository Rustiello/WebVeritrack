import AsyncStorage from '@react-native-async-storage/async-storage';

import { AccountMode } from '../models/types';

const MODE_KEY = 'veritrack.preAuth.mode';
const CREATOR_REQUEST_CODE_KEY = 'veritrack.preAuth.creatorRequestCode';

export const getStoredAccountMode = async (): Promise<AccountMode | null> => {
  const value = await AsyncStorage.getItem(MODE_KEY);
  return value === 'attendee' || value === 'creator' ? value : null;
};

export const setStoredAccountMode = async (mode: AccountMode): Promise<void> => {
  await AsyncStorage.setItem(MODE_KEY, mode);
};

export const clearStoredAccountMode = async (): Promise<void> => {
  await AsyncStorage.removeItem(MODE_KEY);
};

export const getStoredCreatorRequestCode = async (): Promise<string | null> => {
  const value = await AsyncStorage.getItem(CREATOR_REQUEST_CODE_KEY);
  return value?.trim() || null;
};

export const setStoredCreatorRequestCode = async (requestCode: string): Promise<void> => {
  await AsyncStorage.setItem(CREATOR_REQUEST_CODE_KEY, requestCode.trim());
};

export const clearStoredCreatorRequestCode = async (): Promise<void> => {
  await AsyncStorage.removeItem(CREATOR_REQUEST_CODE_KEY);
};

export const clearPreAuthOnboardingState = async (): Promise<void> => {
  await AsyncStorage.multiRemove([MODE_KEY, CREATOR_REQUEST_CODE_KEY]);
};

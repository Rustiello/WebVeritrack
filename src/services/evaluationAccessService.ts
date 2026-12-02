import AsyncStorage from '@react-native-async-storage/async-storage';

import { EventEvaluationTargetType } from '../models/types';

const STORAGE_PREFIX = 'veritrack:evaluation-access:v1';

export const getEvaluationAccessKey = ({
  eventId,
  userId,
  targetType,
  targetId,
}: {
  eventId: string;
  userId: string;
  targetType: EventEvaluationTargetType;
  targetId: string;
}) => `${STORAGE_PREFIX}:${userId}:${eventId}:${targetType}:${targetId}`;

export const grantEvaluationAccess = async (params: {
  eventId: string;
  userId: string;
  targetType: EventEvaluationTargetType;
  targetId: string;
}): Promise<void> => {
  await AsyncStorage.setItem(
    getEvaluationAccessKey(params),
    JSON.stringify({
      grantedAt: new Date().toISOString(),
    })
  );
};

export const hasEvaluationAccess = async (params: {
  eventId: string;
  userId: string;
  targetType: EventEvaluationTargetType;
  targetId: string;
}): Promise<boolean> => {
  const value = await AsyncStorage.getItem(getEvaluationAccessKey(params));
  return Boolean(value);
};

export const clearEvaluationAccess = async (params: {
  eventId: string;
  userId: string;
  targetType: EventEvaluationTargetType;
  targetId: string;
}): Promise<void> => {
  await AsyncStorage.removeItem(getEvaluationAccessKey(params));
};

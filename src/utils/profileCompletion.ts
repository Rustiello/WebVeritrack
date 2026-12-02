import { VeriTrackUser } from '../models/types';

const INCOMPLETE_PROFILE_VALUES = new Set(['', 'not provided']);

const isMissingValue = (value?: string | null) => INCOMPLETE_PROFILE_VALUES.has(value?.trim().toLowerCase() ?? '');

export const isAudienceProfileIncomplete = (userProfile: VeriTrackUser | null | undefined) => {
  if (!userProfile) {
    return false;
  }

  return (
    isMissingValue(userProfile.department)
    || isMissingValue(userProfile.course)
    || isMissingValue(userProfile.year)
    || isMissingValue(userProfile.section)
  );
};

import { Event, isAdminRole, VeriTrackUser } from '../models/types';
import { DEPARTMENT_OPTIONS } from '../constants/academicOptions';

export const FREE_ELECTIVE_AUDIENCE_TAG = 'free-elective';
export const FREE_ELECTIVE_AUDIENCE_LABEL = 'Free Elective Students';

const normalizeAudienceValue = (value?: string | null) => value?.trim().toLowerCase() ?? '';

const getNormalizedValues = (values: Array<string | null | undefined> = []) =>
  Array.from(
    new Set(
      values
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value))
    )
  );

export const getNormalizedCourses = (courses: Array<string | null | undefined> = []) =>
  getNormalizedValues(courses);

export const getNormalizedDepartments = (departments: Array<string | null | undefined> = []) =>
  getNormalizedValues(departments);

export const getDepartmentForCourse = (course?: string | null) => {
  const normalizedCourse = normalizeAudienceValue(course);
  if (!normalizedCourse) {
    return null;
  }

  const match = DEPARTMENT_OPTIONS.find((option) =>
    option.programs.some((program) => normalizeAudienceValue(program) === normalizedCourse)
  );

  return match?.department ?? null;
};

const matchesAudienceValues = (allowedValues: string[], userValue?: string | null) => {
  const normalizedUserValue = normalizeAudienceValue(userValue);
  if (!normalizedUserValue) {
    return false;
  }

  return allowedValues.some((value) => normalizeAudienceValue(value) === normalizedUserValue);
};

const eventMatchesDepartment = (event: Event, department?: string | null) => {
  const allowedDepartments = event.visibleToDepartments ?? [];
  const fallbackDepartmentsFromCourses = getNormalizedDepartments(
    getNormalizedCourses(event.visibleToCourses).map((course) => getDepartmentForCourse(course) ?? course)
  );

  if (allowedDepartments.length === 0 && fallbackDepartmentsFromCourses.length === 0) {
    return true;
  }

  return matchesAudienceValues(
    [...allowedDepartments, ...fallbackDepartmentsFromCourses],
    department
  );
};

const getAudienceDepartmentForUser = (userProfile: VeriTrackUser | null) =>
  userProfile?.department?.trim() || getDepartmentForCourse(userProfile?.course) || null;

export const canUserViewEvent = (event: Event, userProfile: VeriTrackUser | null) => {
  if (!userProfile) {
    return false;
  }

  if (isAdminRole(userProfile.role)) {
    return true;
  }

  if (userProfile.role === 'organizer' && event.organizerId === userProfile.uid) {
    return true;
  }

  if (event.status === 'completed') {
    return true;
  }

  const allowedDepartments = event.visibleToDepartments ?? [];
  const allowedCourses = event.visibleToCourses ?? [];
  const allowedAudienceTags = event.visibleToAudienceTags ?? [];
  if (allowedDepartments.length === 0 && allowedCourses.length === 0 && allowedAudienceTags.length === 0) {
    return true;
  }

  const userDepartment = getAudienceDepartmentForUser(userProfile);

  return matchesAudienceValues(allowedDepartments, userDepartment)
    || matchesAudienceValues(allowedCourses, userProfile.course)
    || (
      matchesAudienceValues(allowedAudienceTags, FREE_ELECTIVE_AUDIENCE_TAG)
      && userProfile.freeElectiveVerificationStatus === 'approved'
    );
};

export const canOrganizerAccessEvent = (event: Event, userProfile: VeriTrackUser | null) => {
  if (!userProfile) {
    return false;
  }

  if (isAdminRole(userProfile.role)) {
    return true;
  }

  if (userProfile.role !== 'organizer') {
    return false;
  }

  if (event.organizerId === userProfile.uid) {
    return true;
  }

  return eventMatchesDepartment(event, getAudienceDepartmentForUser(userProfile));
};

export const formatAudienceLabel = (values: string[] = [], emptyLabel = 'All audiences') => {
  const normalized = getNormalizedValues(values);
  return normalized.length > 0 ? normalized.join(', ') : emptyLabel;
};

export const formatEventAudienceLabel = (event: Pick<Event, 'visibleToDepartments' | 'visibleToCourses' | 'visibleToAudienceTags'>) => {
  const departments = getNormalizedDepartments(event.visibleToDepartments);
  const fallbackDepartmentsFromCourses = getNormalizedDepartments(
    getNormalizedCourses(event.visibleToCourses).map((course) => getDepartmentForCourse(course) ?? course)
  );
  const audienceTags = getNormalizedValues(event.visibleToAudienceTags);
  const labels = [
    ...getNormalizedDepartments([
      ...departments,
      ...fallbackDepartmentsFromCourses,
    ]),
    ...(audienceTags.includes(FREE_ELECTIVE_AUDIENCE_TAG) ? [FREE_ELECTIVE_AUDIENCE_LABEL] : []),
  ];

  if (!labels.length) {
    return 'All departments';
  }

  return `Audience: ${labels.join(', ')}`;
};

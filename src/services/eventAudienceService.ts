import { Event, isAdminRole, VeriTrackUser } from '../models/types';
import { DEPARTMENT_OPTIONS } from '../constants/academicOptions';
import { normalizeFreeElectiveSection, normalizeFreeElectiveYear } from './freeElectiveMasterListService';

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

export const getNormalizedYears = (years: Array<string | null | undefined> = []) =>
  getNormalizedValues(years.map((value) => normalizeFreeElectiveYear(value)));

export const getNormalizedSections = (sections: Array<string | null | undefined> = []) =>
  getNormalizedValues(sections.map((value) => normalizeFreeElectiveSection(value)));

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

export const doesAttendeeMatchEventAudience = (event: Event, userProfile: VeriTrackUser | null) => {
  if (!userProfile) {
    return false;
  }

  const allowedDepartments = getNormalizedDepartments(event.visibleToDepartments ?? []);
  const allowedCourses = getNormalizedCourses(event.visibleToCourses ?? []);
  const allowedAudienceTags = getNormalizedValues(event.visibleToAudienceTags ?? []);
  const allowedYears = getNormalizedYears(event.visibleToYears ?? []);
  const allowedSections = getNormalizedSections(event.visibleToSections ?? []);

  if (
    allowedDepartments.length === 0
    && allowedCourses.length === 0
    && allowedAudienceTags.length === 0
    && allowedYears.length === 0
    && allowedSections.length === 0
  ) {
    return true;
  }

  const userDepartment = getAudienceDepartmentForUser(userProfile);
  const matchesDepartment = matchesAudienceValues(allowedDepartments, userDepartment);
  const matchesCourse = matchesAudienceValues(allowedCourses, userProfile.course);
  const requiresFreeElective = matchesAudienceValues(allowedAudienceTags, FREE_ELECTIVE_AUDIENCE_TAG);
  const matchesFreeElective = requiresFreeElective && userProfile.freeElectiveVerificationStatus === 'approved';
  const hasGroupFilter =
    allowedDepartments.length > 0
    || allowedCourses.length > 0
    || allowedAudienceTags.length > 0;

  if (hasGroupFilter && !(matchesDepartment || matchesCourse || matchesFreeElective)) {
    return false;
  }

  if (allowedYears.length > 0) {
    const userYearCandidates = getNormalizedYears([
      ...(matchesFreeElective ? [userProfile.freeElectiveYear] : []),
      userProfile.year,
    ]);
    if (!userYearCandidates.some((candidate) => allowedYears.includes(candidate))) {
      return false;
    }
  }

  if (allowedSections.length > 0) {
    const userSectionCandidates = getNormalizedSections([
      ...(matchesFreeElective ? [userProfile.freeElectiveSection] : []),
      ...(!requiresFreeElective || matchesDepartment || matchesCourse || !userProfile.freeElectiveSection
        ? [userProfile.section]
        : []),
    ]);
    if (!userSectionCandidates.some((candidate) => allowedSections.includes(candidate))) {
      return false;
    }
  }

  return true;
};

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

  return doesAttendeeMatchEventAudience(event, userProfile);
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

export const formatEventAudienceLabel = (
  event: Pick<Event, 'visibleToDepartments' | 'visibleToCourses' | 'visibleToAudienceTags' | 'visibleToYears' | 'visibleToSections'>
) => {
  const departments = getNormalizedDepartments(event.visibleToDepartments);
  const fallbackDepartmentsFromCourses = getNormalizedDepartments(
    getNormalizedCourses(event.visibleToCourses).map((course) => getDepartmentForCourse(course) ?? course)
  );
  const audienceTags = getNormalizedValues(event.visibleToAudienceTags);
  const years = getNormalizedYears(event.visibleToYears);
  const sections = getNormalizedSections(event.visibleToSections);
  const labels = [
    ...getNormalizedDepartments([
      ...departments,
      ...fallbackDepartmentsFromCourses,
    ]),
    ...(audienceTags.includes(FREE_ELECTIVE_AUDIENCE_TAG) ? [FREE_ELECTIVE_AUDIENCE_LABEL] : []),
    ...(years.length > 0 ? [`Years: ${years.join(', ')}`] : []),
    ...(sections.length > 0 ? [`Sections: ${sections.join(', ')}`] : []),
  ];

  if (!labels.length) {
    return 'All audiences';
  }

  return `Audience: ${labels.join(' · ')}`;
};

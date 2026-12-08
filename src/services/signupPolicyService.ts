import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';

import { DEPARTMENT_OPTIONS } from '../constants/academicOptions';
import { db } from '../config/firebase';

export type SignupMode = 'school' | 'company';
export type EmailRestrictionMode = 'domain' | 'open';

export interface SignupDepartmentProgramOption {
  department: string;
  programs: string[];
}

export interface SignupPolicyConfig {
  mode: SignupMode;
  organizationName: string;
  emailRestrictionMode: EmailRestrictionMode;
  allowedEmailDomain: string;
  requireEmailVerification: boolean;
  attendeeDeviceLockEnabled: boolean;
  attendeeDeviceLockHours: number;
  departmentLabel: string;
  departmentPlaceholder: string;
  departmentOptions: string[];
  departmentProgramOptions: SignupDepartmentProgramOption[];
  roleOrProgramLabel: string;
  roleOrProgramPlaceholder: string;
  roleOrProgramOptions: string[];
  levelLabel: string;
  levelPlaceholder: string;
  levelOptions: string[];
  groupLabel: string;
  groupPlaceholder: string;
}

const SIGNUP_POLICY_DOC = doc(db, 'appSettings', 'signupPolicy');

const SCHOOL_DEPARTMENT_PROGRAM_OPTIONS: SignupDepartmentProgramOption[] = DEPARTMENT_OPTIONS.map((option) => ({
  department: option.department,
  programs: [...option.programs],
}));

const COMPANY_DEPARTMENT_PROGRAM_OPTIONS: SignupDepartmentProgramOption[] = [
  { department: 'Human Resources', programs: ['Staff', 'Supervisor', 'Manager', 'Team Lead', 'Executive'] },
  { department: 'Finance', programs: ['Staff', 'Supervisor', 'Manager', 'Team Lead', 'Executive'] },
  { department: 'Operations', programs: ['Staff', 'Supervisor', 'Manager', 'Team Lead', 'Executive'] },
  { department: 'Marketing', programs: ['Staff', 'Supervisor', 'Manager', 'Team Lead', 'Executive'] },
  { department: 'Engineering', programs: ['Staff', 'Supervisor', 'Manager', 'Team Lead', 'Executive'] },
];

const getUniqueValues = (values: Array<string | null | undefined>) =>
  Array.from(
    new Set(
      values
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
    )
  );

const getDepartmentsFromMappings = (mappings: SignupDepartmentProgramOption[]) =>
  getUniqueValues(mappings.map((item) => item.department));

const getProgramsFromMappings = (mappings: SignupDepartmentProgramOption[]) =>
  getUniqueValues(mappings.flatMap((item) => item.programs));

export const SCHOOL_SIGNUP_POLICY_PRESET: SignupPolicyConfig = {
  mode: 'school',
  organizationName: 'New Era University',
  emailRestrictionMode: 'domain',
  allowedEmailDomain: '@neu.edu.ph',
  requireEmailVerification: true,
  attendeeDeviceLockEnabled: true,
  attendeeDeviceLockHours: 24,
  departmentLabel: 'Department',
  departmentPlaceholder: 'Select your department',
  departmentOptions: getDepartmentsFromMappings(SCHOOL_DEPARTMENT_PROGRAM_OPTIONS),
  departmentProgramOptions: SCHOOL_DEPARTMENT_PROGRAM_OPTIONS,
  roleOrProgramLabel: 'Program',
  roleOrProgramPlaceholder: 'Select your program',
  roleOrProgramOptions: getProgramsFromMappings(SCHOOL_DEPARTMENT_PROGRAM_OPTIONS),
  levelLabel: 'Year Level',
  levelPlaceholder: 'Select your year level',
  levelOptions: ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'],
  groupLabel: 'Section',
  groupPlaceholder: 'Enter your section',
};

export const COMPANY_SIGNUP_POLICY_PRESET: SignupPolicyConfig = {
  mode: 'company',
  organizationName: 'Your Company',
  emailRestrictionMode: 'open',
  allowedEmailDomain: '',
  requireEmailVerification: true,
  attendeeDeviceLockEnabled: true,
  attendeeDeviceLockHours: 24,
  departmentLabel: 'Department',
  departmentPlaceholder: 'Enter your department',
  departmentOptions: getDepartmentsFromMappings(COMPANY_DEPARTMENT_PROGRAM_OPTIONS),
  departmentProgramOptions: COMPANY_DEPARTMENT_PROGRAM_OPTIONS,
  roleOrProgramLabel: 'Role',
  roleOrProgramPlaceholder: 'Enter your role',
  roleOrProgramOptions: getProgramsFromMappings(COMPANY_DEPARTMENT_PROGRAM_OPTIONS),
  levelLabel: 'Employment Level',
  levelPlaceholder: 'Enter your employment level',
  levelOptions: ['Entry Level', 'Associate', 'Senior', 'Lead', 'Executive'],
  groupLabel: 'Team',
  groupPlaceholder: 'Enter your team or unit',
};

export const DEFAULT_SIGNUP_POLICY: SignupPolicyConfig = SCHOOL_SIGNUP_POLICY_PRESET;

const normalizeText = (value: unknown, fallback: string) => {
  if (typeof value !== 'string') {
    return fallback;
  }

  const trimmedValue = value.trim();
  return trimmedValue.length ? trimmedValue : fallback;
};

const normalizeOptionalText = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const normalizePositiveHours = (value: unknown, fallback: number) => {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }

  return Math.min(720, Math.max(1, Math.round(value)));
};

const normalizeOptions = (value: unknown, fallback: string[]) => {
  if (!Array.isArray(value)) {
    return fallback;
  }

  const normalized = getUniqueValues(value as Array<string | null | undefined>);
  return normalized.length ? normalized : fallback;
};

const normalizeDepartmentProgramOptions = (
  value: unknown,
  fallbackMappings: SignupDepartmentProgramOption[],
  fallbackDepartments: string[],
  fallbackPrograms: string[]
): SignupDepartmentProgramOption[] => {
  if (Array.isArray(value)) {
    const normalized = value
      .map((item) => {
        if (!item || typeof item !== 'object') {
          return null;
        }

        const entry = item as Partial<SignupDepartmentProgramOption>;
        const department = typeof entry.department === 'string' ? entry.department.trim() : '';
        const programs = getUniqueValues(Array.isArray(entry.programs) ? entry.programs : []);

        if (!department) {
          return null;
        }

        return {
          department,
          programs,
        };
      })
      .filter((item): item is SignupDepartmentProgramOption => Boolean(item));

    if (normalized.length) {
      return normalized;
    }
  }

  const legacyDepartments = normalizeOptions(fallbackDepartments, []);
  const legacyPrograms = normalizeOptions(fallbackPrograms, []);

  if (legacyDepartments.length) {
    return legacyDepartments.map((department) => ({
      department,
      programs: [...legacyPrograms],
    }));
  }

  return fallbackMappings.map((item) => ({
    department: item.department,
    programs: [...item.programs],
  }));
};

export const getSignupPolicyPreset = (mode: SignupMode): SignupPolicyConfig =>
  mode === 'company' ? COMPANY_SIGNUP_POLICY_PRESET : SCHOOL_SIGNUP_POLICY_PRESET;

export const normalizeAllowedEmailDomain = (allowedEmailDomain: string) => {
  const trimmed = allowedEmailDomain.trim().toLowerCase().replace(/\.+$/, '');

  if (!trimmed) {
    return '';
  }

  return trimmed.startsWith('@') ? trimmed : `@${trimmed.replace(/^@+/, '')}`;
};

export const getSignupPolicyDepartmentOptions = (policy: SignupPolicyConfig) =>
  getDepartmentsFromMappings(policy.departmentProgramOptions);

export const getSignupProgramsForDepartment = (policy: SignupPolicyConfig, department: string) => {
  const normalizedDepartment = department.trim().toLowerCase();
  if (!normalizedDepartment) {
    return [];
  }

  const mapping = policy.departmentProgramOptions.find(
    (item) => item.department.trim().toLowerCase() === normalizedDepartment
  );

  if (!mapping) {
    return policy.roleOrProgramOptions;
  }

  return mapping.programs;
};

export const normalizeSignupPolicy = (value: Partial<SignupPolicyConfig> | undefined | null): SignupPolicyConfig => {
  const mode: SignupMode = value?.mode === 'company' ? 'company' : 'school';
  const preset = getSignupPolicyPreset(mode);
  const emailRestrictionMode: EmailRestrictionMode =
    value?.emailRestrictionMode === 'open' ? 'open' : 'domain';

  const departmentProgramOptions = normalizeDepartmentProgramOptions(
    value?.departmentProgramOptions,
    preset.departmentProgramOptions,
    Array.isArray(value?.departmentOptions) ? value?.departmentOptions : preset.departmentOptions,
    Array.isArray(value?.roleOrProgramOptions) ? value?.roleOrProgramOptions : preset.roleOrProgramOptions
  );

  return {
    mode,
    organizationName: normalizeText(value?.organizationName, preset.organizationName),
    emailRestrictionMode,
    allowedEmailDomain:
      emailRestrictionMode === 'open'
        ? normalizeOptionalText(value?.allowedEmailDomain)
        : normalizeAllowedEmailDomain(normalizeText(value?.allowedEmailDomain, preset.allowedEmailDomain)),
    requireEmailVerification: value?.requireEmailVerification ?? preset.requireEmailVerification,
    attendeeDeviceLockEnabled: value?.attendeeDeviceLockEnabled ?? preset.attendeeDeviceLockEnabled,
    attendeeDeviceLockHours: normalizePositiveHours(value?.attendeeDeviceLockHours, preset.attendeeDeviceLockHours),
    departmentLabel: normalizeText(value?.departmentLabel, preset.departmentLabel),
    departmentPlaceholder: normalizeText(value?.departmentPlaceholder, preset.departmentPlaceholder),
    departmentOptions: getSignupPolicyDepartmentOptions({ ...preset, ...value, departmentProgramOptions } as SignupPolicyConfig),
    departmentProgramOptions,
    roleOrProgramLabel: normalizeText(value?.roleOrProgramLabel, preset.roleOrProgramLabel),
    roleOrProgramPlaceholder: normalizeText(value?.roleOrProgramPlaceholder, preset.roleOrProgramPlaceholder),
    roleOrProgramOptions: getProgramsFromMappings(departmentProgramOptions),
    levelLabel: normalizeText(value?.levelLabel, preset.levelLabel),
    levelPlaceholder: normalizeText(value?.levelPlaceholder, preset.levelPlaceholder),
    levelOptions: normalizeOptions(value?.levelOptions, preset.levelOptions),
    groupLabel: normalizeText(value?.groupLabel, preset.groupLabel),
    groupPlaceholder: normalizeText(value?.groupPlaceholder, preset.groupPlaceholder),
  };
};

export const getSignupPolicy = async (): Promise<SignupPolicyConfig> => {
  const snapshot = await getDoc(SIGNUP_POLICY_DOC);
  if (!snapshot.exists()) {
    return DEFAULT_SIGNUP_POLICY;
  }

  return normalizeSignupPolicy(snapshot.data() as Partial<SignupPolicyConfig>);
};

export const subscribeToSignupPolicy = (
  callback: (config: SignupPolicyConfig) => void,
  onError?: (error: Error) => void
) =>
  onSnapshot(
    SIGNUP_POLICY_DOC,
    (snapshot) => {
      if (!snapshot.exists()) {
        callback(DEFAULT_SIGNUP_POLICY);
        return;
      }

      callback(normalizeSignupPolicy(snapshot.data() as Partial<SignupPolicyConfig>));
    },
    (error) => {
      onError?.(error);
    }
  );

export const saveSignupPolicy = async (config: SignupPolicyConfig): Promise<void> => {
  await setDoc(SIGNUP_POLICY_DOC, normalizeSignupPolicy(config), { merge: true });
};

export const isEmailAllowedBySignupPolicy = (email: string, policy: SignupPolicyConfig): boolean => {
  if (policy.emailRestrictionMode !== 'domain') {
    return true;
  }

  const normalizedDomain = normalizeAllowedEmailDomain(policy.allowedEmailDomain);

  if (!normalizedDomain) {
    return true;
  }

  return email.trim().toLowerCase().endsWith(normalizedDomain);
};

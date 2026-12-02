export type PasswordRequirementsConfig = {
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireSpecialCharacter: boolean;
  requireNumericCharacter: boolean;
  requireMinimumLength: boolean;
  minimumLength: number;
};

export type PasswordValidationResult = {
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireSpecialCharacter: boolean;
  requireNumericCharacter: boolean;
  requireMinimumLength: boolean;
  isValid: boolean;
};

export const validatePassword = (
  password: string,
  requirementsConfig: PasswordRequirementsConfig
): PasswordValidationResult => {
  const result: PasswordValidationResult = {
    requireUppercase: !requirementsConfig.requireUppercase || /[A-Z]/.test(password),
    requireLowercase: !requirementsConfig.requireLowercase || /[a-z]/.test(password),
    requireSpecialCharacter: !requirementsConfig.requireSpecialCharacter || /[^A-Za-z0-9]/.test(password),
    requireNumericCharacter: !requirementsConfig.requireNumericCharacter || /\d/.test(password),
    requireMinimumLength:
      !requirementsConfig.requireMinimumLength || password.length >= requirementsConfig.minimumLength,
    isValid: false,
  };

  result.isValid =
    result.requireUppercase &&
    result.requireLowercase &&
    result.requireSpecialCharacter &&
    result.requireNumericCharacter &&
    result.requireMinimumLength;

  return result;
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FirebaseError } from 'firebase/app';
import * as DocumentPicker from 'expo-document-picker';

import TextField from '../../components/TextField';
import SelectField from '../../components/SelectField';
import CustomButton from '../../components/CustomButton';
import { useAppTheme } from '../../context/ThemeContext';
import { AuthStackParamList } from '../../models/types';
import { DEFAULT_PASSWORD_REQUIREMENTS, subscribeToPasswordRequirements } from '../../services/passwordPolicyService';
import {
  DEFAULT_SIGNUP_POLICY,
  getSignupPolicyDepartmentOptions,
  getSignupProgramsForDepartment,
  normalizeAllowedEmailDomain,
  subscribeToSignupPolicy,
} from '../../services/signupPolicyService';
import { checkEmailExists, signUp } from '../../services/authService';
import { setStoredAccountMode } from '../../services/preAuthOnboardingService';
import { sanitizeSectionCode } from '../../utils/inputSecurity';
import { PasswordRequirementsConfig, validatePassword } from '../../utils/passwordValidation';
import { useResponsiveLayout } from '../../utils/responsive';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'SignUp'>;
};

type ComPdfFile = {
  uri: string;
  name: string;
  size?: number;
};

const MAX_COM_PDF_SIZE_BYTES = 10 * 1024 * 1024;

const SignUpScreen: React.FC<Props> = ({ navigation }) => {
  const { mode, colors, radius, spacing, typography } = useAppTheme();
  const { isWide, isCompact } = useResponsiveLayout();
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [isProfessor, setIsProfessor] = useState<boolean | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [section, setSection] = useState('');
  const [course, setCourse] = useState('');
  const [comPdf, setComPdf] = useState<ComPdfFile | null>(null);
  const [freeElectiveBypassSelected, setFreeElectiveBypassSelected] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordRequirements, setPasswordRequirements] = useState<PasswordRequirementsConfig>(DEFAULT_PASSWORD_REQUIREMENTS);
  const [signupPolicy, setSignupPolicy] = useState(DEFAULT_SIGNUP_POLICY);
  const [pickerOpen, setPickerOpen] = useState<'department' | 'program' | 'year' | null>(null);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [passwordPolicyUnavailable, setPasswordPolicyUnavailable] = useState(false);
  const [signupPolicyUnavailable, setSignupPolicyUnavailable] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [emailExists, setEmailExists] = useState(false);
  const signupScrollRef = useRef<ScrollView>(null);
  const passwordValidation = useMemo(
    () => validatePassword(password, passwordRequirements),
    [password, passwordRequirements]
  );
  const confirmPasswordMismatch = !!confirmPassword && password !== confirmPassword;
  // The availability hint is best-effort only. A failed or delayed callable
  // check must never disable the sign-up flow; Firebase Auth is authoritative
  // and reports a duplicate address when the account is created.
  const canSubmit = passwordValidation.isValid && !confirmPasswordMismatch;
  const hasStepOneValues =
    !!displayName.trim() &&
    !!email.trim() &&
    !!department.trim() &&
    !!year.trim() &&
    !!section.trim() &&
    !!course.trim();
  const departments = useMemo(() => getSignupPolicyDepartmentOptions(signupPolicy), [signupPolicy]);
  const availablePrograms = useMemo(
    () => getSignupProgramsForDepartment(signupPolicy, department),
    [department, signupPolicy]
  );
  const levelOptions = useMemo(() => signupPolicy.levelOptions, [signupPolicy.levelOptions]);
  const emailRestrictionEnabled = signupPolicy.emailRestrictionMode === 'domain';
  const normalizedAllowedEmailDomain = useMemo(
    () => normalizeAllowedEmailDomain(signupPolicy.allowedEmailDomain),
    [signupPolicy.allowedEmailDomain]
  );
  const normalizedEmail = email.trim().toLowerCase();
  const emailViolatesPolicy =
    !!normalizedEmail &&
    emailRestrictionEnabled &&
    !!normalizedAllowedEmailDomain &&
    !normalizedEmail.endsWith(normalizedAllowedEmailDomain);
  const passwordRequirementItems = [
    {
      key: 'requireUppercase' as const,
      label: 'Require uppercase character (A-Z)',
      satisfied: passwordValidation.requireUppercase,
      enabled: passwordRequirements.requireUppercase,
    },
    {
      key: 'requireLowercase' as const,
      label: 'Require lowercase character (a-z)',
      satisfied: passwordValidation.requireLowercase,
      enabled: passwordRequirements.requireLowercase,
    },
    {
      key: 'requireSpecialCharacter' as const,
      label: 'Require special character (e.g., !@#$%^&*)',
      satisfied: passwordValidation.requireSpecialCharacter,
      enabled: passwordRequirements.requireSpecialCharacter,
    },
    {
      key: 'requireNumericCharacter' as const,
      label: 'Require numeric character (0-9)',
      satisfied: passwordValidation.requireNumericCharacter,
      enabled: passwordRequirements.requireNumericCharacter,
    },
    {
      key: 'requireMinimumLength' as const,
      label: `Minimum length (${passwordRequirements.minimumLength} characters)`,
      satisfied: passwordValidation.requireMinimumLength,
      enabled: passwordRequirements.requireMinimumLength,
    },
  ];
  const policyWarning =
    passwordPolicyUnavailable || signupPolicyUnavailable
      ? 'Live signup settings could not be loaded, so default signup settings are being used.'
      : '';
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'flex-start',
      paddingHorizontal: isWide ? spacing.xl : 0,
      paddingVertical: isWide ? spacing['2xl'] : 0,
      paddingBottom: isWide ? spacing['2xl'] : spacing.lg,
    },
    shell: {
      width: '100%',
      maxWidth: isWide ? 620 : undefined,
      alignSelf: 'center',
    },
    header: {
      backgroundColor: colors.secondary,
      borderTopLeftRadius: isWide ? radius.xl : 0,
      borderTopRightRadius: isWide ? radius.xl : 0,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      padding: isCompact ? spacing.xl : spacing['2xl'],
      marginBottom: spacing.xl,
    },
    logoBadge: {
      width: 56,
      height: 56,
      borderRadius: radius.lg,
      backgroundColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    logo: { ...typography.hero, color: '#fff' },
    tagline: { ...typography.body, color: 'rgba(255,255,255,0.84)', marginTop: spacing.sm },
    form: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      padding: isCompact ? spacing.xl : spacing['2xl'],
      borderWidth: 1,
      borderColor: colors.border,
      marginHorizontal: isWide ? 0 : spacing.lg,
    },
    passwordToggleButton: {
      width: 40,
      height: 40,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { ...typography.title, marginBottom: spacing.xs },
    subtitle: { ...typography.body, marginBottom: spacing.xl },
    stepIndicatorRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginBottom: spacing.lg,
    },
    stepChip: {
      flex: 1,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    stepChipActive: {
      borderColor: colors.primary,
      backgroundColor: mode === 'dark' ? 'rgba(59,130,246,0.16)' : '#DBEAFE',
    },
    stepChipLabel: {
      ...typography.caption,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    stepChipLabelActive: {
      color: colors.primary,
    },
    stepChipTitle: {
      ...typography.bodyStrong,
      marginTop: spacing.xs,
      color: colors.text,
    },
    stepChipTitleActive: {
      color: colors.primary,
    },
    professorQuestion: {
      marginBottom: spacing.lg,
      gap: spacing.sm,
    },
    professorQuestionTitle: {
      ...typography.bodyStrong,
    },
    professorQuestionCopy: {
      ...typography.caption,
      color: colors.textMuted,
    },
    professorOptions: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    professorOption: {
      flex: 1,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.xs,
    },
    professorOptionSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    professorOptionLabel: {
      ...typography.bodyStrong,
    },
    professorOptionCopy: {
      ...typography.caption,
      color: colors.textMuted,
    },
    emailHint: {
      ...typography.caption,
      color: colors.textMuted,
      marginTop: -spacing.md,
      marginBottom: spacing.md,
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.md,
      marginTop: spacing.sm,
    },
    actionButton: {
      flex: 1,
    },
    signUpButton: { marginTop: spacing.sm },
    confirmMessage: {
      ...typography.caption,
      color: colors.error,
      marginTop: -spacing.md,
      marginBottom: spacing.md,
    },
    errorCard: {
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.16)' : '#FEE2E2',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.error,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.lg,
    },
    errorText: {
      ...typography.caption,
      color: colors.error,
      fontWeight: '700',
    },
    passwordSection: {
      marginTop: -spacing.md,
      marginBottom: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.lg,
      gap: spacing.md,
    },
    passwordSectionTitle: {
      ...typography.bodyStrong,
    },
    passwordSectionCopy: {
      ...typography.caption,
      color: colors.textMuted,
    },
    requirementRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    requirementCopy: {
      flex: 1,
      ...typography.body,
      color: colors.text,
    },
    statusIconWrap: {
      width: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loginLink: { alignItems: 'center', marginTop: spacing.xl },
    loginText: { ...typography.body },
    loginHighlight: { color: colors.primary, fontWeight: '700' },
    uploadCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: comPdf || freeElectiveBypassSelected ? colors.primary : colors.border,
      backgroundColor: comPdf || freeElectiveBypassSelected ? colors.primarySoft : colors.surfaceMuted,
      padding: spacing.lg,
      gap: spacing.sm,
      marginBottom: spacing.lg,
    },
    uploadTrigger: {
      gap: spacing.sm,
    },
    uploadHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    uploadTitle: {
      ...typography.bodyStrong,
      flex: 1,
    },
    uploadCopy: {
      ...typography.caption,
      color: colors.textMuted,
    },
    uploadFileName: {
      ...typography.caption,
      color: colors.primary,
      fontWeight: '700',
    },
    uploadActions: {
      gap: spacing.sm,
    },
    bypassButton: {
      borderColor: freeElectiveBypassSelected ? colors.primary : colors.border,
      backgroundColor: freeElectiveBypassSelected ? colors.primarySoft : colors.surface,
    },
    bypassCopy: {
      ...typography.caption,
      color: colors.textMuted,
      marginTop: spacing.xs,
    },
    consentCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      marginTop: spacing.md,
      marginBottom: spacing.md,
      padding: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: termsAccepted ? colors.primary : colors.border,
      backgroundColor: termsAccepted ? colors.primarySoft : colors.surfaceMuted,
    },
    consentCopy: { flex: 1, gap: spacing.xs },
    consentTitle: { ...typography.bodyStrong, color: colors.text },
    consentText: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
  });

  useEffect(() => {
    const unsubscribe = subscribeToPasswordRequirements(
      (config) => {
        setPasswordRequirements(config);
        setPasswordPolicyUnavailable(false);
      },
      () => {
        setPasswordRequirements(DEFAULT_PASSWORD_REQUIREMENTS);
        setPasswordPolicyUnavailable(true);
      }
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToSignupPolicy(
      (config) => {
        setSignupPolicy(config);
        setSignupPolicyUnavailable(false);
      },
      () => {
        setSignupPolicy(DEFAULT_SIGNUP_POLICY);
        setSignupPolicyUnavailable(true);
      }
    );

    return unsubscribe;
  }, []);

  const validateEmailAgainstPolicy = (normalizedEmail: string) => {
    if (!emailRestrictionEnabled) {
      return true;
    }

    if (!normalizedAllowedEmailDomain) {
      return true;
    }

    return normalizedEmail.endsWith(normalizedAllowedEmailDomain);
  };

  const getEmailPolicyMessage = () => {
    if (!emailRestrictionEnabled || !normalizedAllowedEmailDomain) {
      return 'Use any valid email address for your account.';
    }

    return `Please use an email address ending with ${normalizedAllowedEmailDomain}.`;
  };

  const getEmailHintMessage = () => {
    if (!normalizedEmail) {
      return 'We will check if this email is already registered.';
    }

    if (checkingEmail) {
      return 'Checking email availability...';
    }

    if (emailExists) {
      return 'This email is already registered.';
    }

    return 'This email is available so far.';
  };

  useEffect(() => {
    if (!normalizedEmail) {
      setCheckingEmail(false);
      setEmailExists(false);
      return;
    }

    if (!validateEmailAgainstPolicy(normalizedEmail)) {
      setCheckingEmail(false);
      setEmailExists(false);
      return;
    }

    let cancelled = false;
    const timeoutId = setTimeout(() => {
      void (async () => {
        try {
          setCheckingEmail(true);
          const exists = await checkEmailExists(normalizedEmail);

          if (!cancelled) {
            setEmailExists(exists);
          }
        } catch {
          if (!cancelled) {
            setEmailExists(false);
          }
        } finally {
          if (!cancelled) {
            setCheckingEmail(false);
          }
        }
      })();
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [normalizedEmail, emailRestrictionEnabled, normalizedAllowedEmailDomain]);

  // On the web the Continue button is near the bottom of a long form while
  // validation feedback is at the top. Bring that feedback into view so a
  // failed validation never looks like an unresponsive button.
  useEffect(() => {
    if (formError) {
      signupScrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [formError]);

  const ensureEmailIsAvailable = async (normalizedEmail: string) => {
    setCheckingEmail(true);

    try {
      const exists = await checkEmailExists(normalizedEmail);
      setEmailExists(exists);

      if (exists) {
        throw new Error('This email is already registered.');
      }
    } catch (error) {
      if (error instanceof FirebaseError && error.code === 'auth/network-request-failed') {
        setEmailExists(false);
        return;
      }

      throw error;
    } finally {
      setCheckingEmail(false);
    }
  };

  const handlePickComPdf = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled) {
        return;
      }

      const asset = result.assets[0];
      if (!asset) {
        return;
      }

      const fileName = asset.name || 'certificate-of-matriculation.pdf';
      const isPdf = asset.mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');

      if (!isPdf) {
        setFormError('Please upload your Certificate of Matriculation as a PDF file.');
        return;
      }

      if (asset.size && asset.size > MAX_COM_PDF_SIZE_BYTES) {
        setFormError('The COM PDF must be 10 MB or smaller.');
        return;
      }

      setComPdf({
        uri: asset.uri,
        name: fileName,
        size: asset.size,
      });
      setFreeElectiveBypassSelected(false);
      setFormError('');
    } catch (error) {
      console.error('COM PDF picker failed:', error);
      setFormError('We could not open the file picker right now. Please try again.');
    }
  };

  const handleNotYetEnrolledPress = () => {
    setComPdf(null);
    setFreeElectiveBypassSelected(true);
    setFormError('');
  };

  const handleSignUp = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    setFormError('');

      if (
        !displayName.trim() ||
        !email.trim() ||
        !department.trim() ||
        !year.trim() ||
        !section.trim() ||
        !course.trim() ||
        !password ||
        !confirmPassword
      ) {
        setFormError('Please fill in all required fields.');
        return;
    }

    if (!validateEmailAgainstPolicy(normalizedEmail)) {
      setFormError(getEmailPolicyMessage());
      return;
    }

    try {
      sanitizeSectionCode(section, signupPolicy.groupLabel);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : `${signupPolicy.groupLabel} is invalid.`);
      return;
    }

    if (password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    if (!passwordValidation.isValid) {
      setFormError('Your password does not meet all enabled password requirements.');
      return;
    }

    if (!termsAccepted) {
      setFormError('Please accept the Terms and Privacy Notice before creating an account.');
      return;
    }

    try {
      setLoading(true);
      await signUp(
        normalizedEmail,
        password,
        displayName.trim(),
        department.trim(),
        year.trim(),
        section.trim(),
        course.trim(),
        comPdf ?? undefined
      );
      Alert.alert(
        'Verify your email',
        comPdf
          ? `We sent a verification link to ${normalizedEmail}. Your COM was submitted for Free Elective review. Please verify your email before your account becomes an attendee account.`
          : `We sent a verification link to ${normalizedEmail}. You can upload your COM later from Profile > Account Details. You will not see events specifically for Free Elective students until your COM is uploaded and approved.`
      );
    } catch (error: any) {
      let message = 'Registration failed. Please try again.';
      if (error instanceof Error && error.message) message = error.message;
      if (error.code === 'auth/email-already-in-use') message = 'This email is already registered.';
      if (error.code === 'auth/invalid-email') message = 'Please enter a valid email address.';
      if (error.code === 'auth/operation-not-allowed') {
        message = 'Email/password sign-up is disabled in Firebase Auth. Enable it in Firebase Console > Authentication > Sign-in method.';
      }
      if (error.code === 'auth/admin-restricted-operation') {
        message = 'Account creation is restricted by Firebase. An administrator must allow end-user account creation before new accounts can be registered.';
      }
      if (error.code === 'auth/network-request-failed') {
        message = 'Network error. Please check your internet connection and try again.';
      }
      if (error.code === 'auth/too-many-requests') {
        message = 'Too many attempts. Please wait a moment, then try again.';
      }
      setFormError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAccountPress = () => {
    // React Native Web does not reliably support Alert button callbacks.
    // Submitting directly on the website keeps the final account-creation
    // action functional, while native clients retain the confirmation dialog.
    if (signupPolicy.mode === 'school' && Platform.OS !== 'web') {
      Alert.alert(
        'Institutional Account Check',
        'Are you sure this is your institutional account? We will validate this later.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Continue', onPress: () => void handleSignUp() },
        ]
      );
      return;
    }

    void handleSignUp();
  };

  const handleContinueToStepTwo = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    setFormError('');

    if (isProfessor === null) {
      setFormError('Please let us know whether you are a professor before continuing.');
      return;
    }

    if (!hasStepOneValues) {
      setFormError('Please fill in all required fields in step 1 before continuing.');
      return;
    }

    if (!validateEmailAgainstPolicy(normalizedEmail)) {
      setFormError(getEmailPolicyMessage());
      return;
    }

    try {
      sanitizeSectionCode(section, signupPolicy.groupLabel);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : `${signupPolicy.groupLabel} is invalid.`);
      return;
    }

    // Email availability is checked in the background for feedback only. Do
    // not make account setup depend on a Cloud Function response: a slow or
    // unavailable connection must not prevent users from reaching step 2.
    setCurrentStep(2);
  };

  const handleBackToStepOne = () => {
    setFormError('');
    setCurrentStep(1);
  };

  const handleProfessorSelection = async () => {
    setIsProfessor(true);
    setFormError('');

    try {
      await setStoredAccountMode('creator');
      navigation.reset({ index: 0, routes: [{ name: 'CreatorRequest' }] });
    } catch {
      setFormError('We could not start your professor access request. Please try again.');
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={signupScrollRef}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.shell}>
        <View style={styles.header}>
          <View style={styles.logoBadge}>
            <MaterialCommunityIcons name="account-check-outline" size={28} color="#fff" />
          </View>
          <Text style={styles.eyebrow}>Get Started</Text>
          <Text style={styles.logo}>Create your VeriTrack account</Text>
          <Text style={styles.tagline}>
            Sign up for {signupPolicy.organizationName}. Organizer access is still managed by an admin after account creation.
          </Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.title}>Account details</Text>
          <Text style={styles.subtitle}>
            {emailRestrictionEnabled && normalizedAllowedEmailDomain
              ? `Use your approved ${signupPolicy.organizationName} email and complete your profile details.`
              : `Use your email and complete your ${signupPolicy.mode === 'company' ? 'employee' : 'school'} profile details.`}
          </Text>

          <View style={styles.stepIndicatorRow}>
            <View style={[styles.stepChip, currentStep === 1 && styles.stepChipActive]}>
              <Text style={[styles.stepChipLabel, currentStep === 1 && styles.stepChipLabelActive]}>Step 1</Text>
              <Text style={[styles.stepChipTitle, currentStep === 1 && styles.stepChipTitleActive]}>Profile details</Text>
            </View>
            <View style={[styles.stepChip, currentStep === 2 && styles.stepChipActive]}>
              <Text style={[styles.stepChipLabel, currentStep === 2 && styles.stepChipLabelActive]}>Step 2</Text>
              <Text style={[styles.stepChipTitle, currentStep === 2 && styles.stepChipTitleActive]}>Password setup</Text>
            </View>
          </View>

          {formError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{formError}</Text>
            </View>
          ) : null}

          {!formError && policyWarning ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{policyWarning}</Text>
            </View>
          ) : null}

          {currentStep === 1 ? (
            <>
              <View style={styles.professorQuestion}>
                <Text style={styles.professorQuestionTitle}>Are you a professor?</Text>
                <Text style={styles.professorQuestionCopy}>
                  Professors submit an admin-access request; everyone else creates an attendee account.
                </Text>
                <View style={styles.professorOptions}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={[styles.professorOption, isProfessor === false && styles.professorOptionSelected]}
                    onPress={() => {
                      setIsProfessor(false);
                      if (formError) setFormError('');
                    }}
                  >
                    <Text style={styles.professorOptionLabel}>No</Text>
                    <Text style={styles.professorOptionCopy}>Create an attendee account</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={[styles.professorOption, isProfessor === true && styles.professorOptionSelected]}
                    onPress={() => void handleProfessorSelection()}
                  >
                    <Text style={styles.professorOptionLabel}>Yes</Text>
                    <Text style={styles.professorOptionCopy}>Request professor admin access</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <TextField
                label="Full Name"
                placeholder="Dr. Juan dela Cruz"
                value={displayName}
                onChangeText={(value) => {
                  setDisplayName(value);
                  if (formError) setFormError('');
                }}
                autoCapitalize="words"
                autoCorrect={false}
              />

              <TextField
                label="Email Address"
                placeholder={emailRestrictionEnabled && normalizedAllowedEmailDomain ? `you${normalizedAllowedEmailDomain}` : 'you@example.com'}
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setEmailExists(false);
                  if (formError) setFormError('');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Text style={styles.emailHint}>
                {getEmailHintMessage()}
              </Text>

              <SelectField
                label={signupPolicy.levelLabel}
                placeholder={signupPolicy.levelPlaceholder}
                value={year}
                options={levelOptions}
                visible={pickerOpen === 'year'}
                title={`Choose your ${signupPolicy.levelLabel.toLowerCase()}`}
                onOpen={() => setPickerOpen('year')}
                onClose={() => setPickerOpen(null)}
                onSelect={(value) => {
                  setYear(value);
                  if (formError) setFormError('');
                }}
              />

              <TextField
                label={signupPolicy.groupLabel}
                placeholder="3BSIS-1"
                value={section}
                onChangeText={(value) => {
                  setSection(value);
                  if (formError) setFormError('');
                }}
                autoCapitalize="characters"
                hint={`Required format: include a hyphen, like 3BSIS-1.`}
              />

              <SelectField
                label={signupPolicy.departmentLabel}
                placeholder={signupPolicy.departmentPlaceholder}
                value={department}
                options={departments}
                visible={pickerOpen === 'department'}
                title={`Choose your ${signupPolicy.departmentLabel.toLowerCase()}`}
                onOpen={() => setPickerOpen('department')}
                onClose={() => setPickerOpen(null)}
                onSelect={(value) => {
                  setDepartment(value);
                  setCourse('');
                  if (formError) setFormError('');
                }}
              />

              <SelectField
                label={signupPolicy.roleOrProgramLabel}
                placeholder={department ? signupPolicy.roleOrProgramPlaceholder : `Select ${signupPolicy.departmentLabel.toLowerCase()} first`}
                value={course}
                options={availablePrograms}
                visible={pickerOpen === 'program'}
                title={`Choose your ${signupPolicy.roleOrProgramLabel.toLowerCase()}`}
                onOpen={() => {
                  if (!department) {
                    setFormError(`Please select your ${signupPolicy.departmentLabel.toLowerCase()} first.`);
                    return;
                  }
                  setPickerOpen('program');
                }}
                onClose={() => setPickerOpen(null)}
                onSelect={(value) => {
                  setCourse(value);
                  if (formError) setFormError('');
                }}
                disabled={!department}
                hint={
                  department
                    ? `${signupPolicy.roleOrProgramLabel} options are based on the active signup policy.`
                    : `Pick your ${signupPolicy.departmentLabel.toLowerCase()} first to continue.`
                }
              />

              <View style={styles.uploadCard}>
                <TouchableOpacity style={styles.uploadTrigger} activeOpacity={0.85} onPress={() => void handlePickComPdf()}>
                  <View style={styles.uploadHeader}>
                    <MaterialCommunityIcons
                      name={comPdf ? 'file-check-outline' : freeElectiveBypassSelected ? 'file-clock-outline' : 'file-upload-outline'}
                      size={22}
                      color={comPdf || freeElectiveBypassSelected ? colors.primary : colors.textMuted}
                    />
                    <Text style={styles.uploadTitle}>Certificate of Matriculation PDF</Text>
                    <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textMuted} />
                  </View>
                  <Text style={styles.uploadCopy}>
                    Upload your COM if you're already enrolled in Free Elective.
                  </Text>
                  {comPdf ? (
                    <Text style={styles.uploadFileName}>{comPdf.name}</Text>
                  ) : freeElectiveBypassSelected ? (
                    <Text style={styles.uploadFileName}>You can upload it later from Account Details</Text>
                  ) : (
                    <Text style={styles.uploadCopy}>PDF only, up to 10 MB.</Text>
                  )}
                </TouchableOpacity>
                <View style={styles.uploadActions}>
                  <CustomButton
                    title="Not yet enrolled to free elective"
                    onPress={handleNotYetEnrolledPress}
                    variant="secondary"
                    style={styles.bypassButton}
                  />
                  <Text style={styles.bypassCopy}>
                    Use this if you haven't enrolled in Free Elective yet. You can upload your COM later from Profile &gt; Account Details. Free Elective-only events will stay hidden until your COM is uploaded and approved.
                  </Text>
                </View>
              </View>

              <CustomButton
                title="Continue to Step 2"
                onPress={() => void handleContinueToStepTwo()}
                style={styles.signUpButton}
              />
            </>
          ) : (
            <>
              <TextField
                label="Password"
                placeholder="Create a secure password"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  if (formError) setFormError('');
                }}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                rightAccessory={(
                  <TouchableOpacity
                    style={styles.passwordToggleButton}
                    onPress={() => setShowPassword((current) => !current)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <MaterialCommunityIcons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                )}
              />

              <View style={styles.passwordSection}>
                <View>
                  <Text style={styles.passwordSectionTitle}>Password requirements</Text>
                  <Text style={styles.passwordSectionCopy}>
                    Each active requirement turns green when the current password satisfies it.
                  </Text>
                </View>

                {passwordRequirementItems.filter((item) => item.enabled).map((item) => (
                  <View key={item.key} style={styles.requirementRow}>
                    <View style={styles.statusIconWrap}>
                      <MaterialCommunityIcons
                        name={item.satisfied ? 'check-circle' : 'close-circle'}
                        size={20}
                        color={item.satisfied ? colors.success : colors.error}
                      />
                    </View>
                    <Text style={styles.requirementCopy}>{item.label}</Text>
                  </View>
                ))}
              </View>

              <TextField
                label="Confirm Password"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChangeText={(value) => {
                  setConfirmPassword(value);
                  if (formError) setFormError('');
                }}
                secureTextEntry={!showConfirmPassword}
                autoCapitalize="none"
                autoCorrect={false}
                rightAccessory={(
                  <TouchableOpacity
                    style={styles.passwordToggleButton}
                    onPress={() => setShowConfirmPassword((current) => !current)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                  >
                    <MaterialCommunityIcons
                      name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                )}
              />
              {confirmPasswordMismatch ? <Text style={styles.confirmMessage}>Passwords do not match yet.</Text> : null}

              <TouchableOpacity
                style={styles.consentCard}
                activeOpacity={0.8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: termsAccepted }}
                accessibilityLabel="Accept Terms and Privacy Notice"
                onPress={() => {
                  setTermsAccepted((accepted) => !accepted);
                  if (formError) setFormError('');
                }}
              >
                <MaterialCommunityIcons
                  name={termsAccepted ? 'checkbox-marked' : 'checkbox-blank-outline'}
                  size={24}
                  color={termsAccepted ? colors.primary : colors.textMuted}
                />
                <View style={styles.consentCopy}>
                  <Text style={styles.consentTitle}>I accept the Terms and Privacy Notice</Text>
                  <Text style={styles.consentText}>
                    VeriTrack requests camera access only when you scan a QR code, location only when validating attendance or an event location, and photo-library access only when you choose to upload a file or image. You can decline or change permissions in your device or browser settings; features that require them will not work without access.
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.actionRow}>
                <CustomButton
                  title="Back"
                  onPress={handleBackToStepOne}
                  variant="secondary"
                  style={styles.actionButton}
                />
                <CustomButton
                  title="Create Account"
                  onPress={handleCreateAccountPress}
                  loading={loading}
                  disabled={!canSubmit || !termsAccepted}
                  style={styles.actionButton}
                />
              </View>
            </>
          )}

          <TouchableOpacity style={styles.loginLink} onPress={() => navigation.navigate('Login')}>
            <Text style={styles.loginText}>
              Already have an account? <Text style={styles.loginHighlight}>Sign in</Text>
            </Text>
          </TouchableOpacity>
        </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default SignUpScreen;

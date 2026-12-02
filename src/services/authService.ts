import {
  ActionCodeSettings,
  applyActionCode,
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  deleteField,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { auth, db, functions, storage } from '../config/firebase';
import { AccountMode, DEVELOPER_EMAIL, isAdminRole, VeriTrackUser, UserRole } from '../models/types';
import { getSignupPolicy, isEmailAllowedBySignupPolicy, normalizeAllowedEmailDomain } from './signupPolicyService';
import { assertClientRateLimit } from './clientRateLimitService';
import { sanitizeEmailAddress, sanitizePlainText, sanitizeSectionCode } from '../utils/inputSecurity';
import { getOrCreateSessionDeviceId, getSessionDeviceLabel } from './deviceSessionService';
import { ComSubmissionReviewFields, submitComPdfForFreeElectiveReview } from './comVerificationService';

const getAuthContinueUrl = () =>
  typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : `https://${auth.config.authDomain}/verify-email-complete`;

const authActionSettings: ActionCodeSettings = {
  url: getAuthContinueUrl(),
  handleCodeInApp: true,
};

export const convertUserData = (data: any, fallbackUid?: string): VeriTrackUser => ({
  ...data,
  // The document ID is the source of truth for auth-linked user records.
  uid: fallbackUid ?? data.uid ?? '',
  role: data.role ?? null,
  emailVerified: Boolean(data.emailVerified),
  adminOnboardingRequired: Boolean(data.adminOnboardingRequired),
  creatorRequestedAt: data.creatorRequestedAt?.toDate?.() ?? (data.creatorRequestedAt ? new Date(data.creatorRequestedAt) : undefined),
  comSubmittedAt: data.comSubmittedAt?.toDate?.() ?? (data.comSubmittedAt ? new Date(data.comSubmittedAt) : undefined),
  comReviewedAt: data.comReviewedAt?.toDate?.() ?? (data.comReviewedAt ? new Date(data.comReviewedAt) : undefined),
  sessionBoundAt: data.sessionBoundAt?.toDate?.() ?? (data.sessionBoundAt ? new Date(data.sessionBoundAt) : undefined),
  lastSignInAt: data.lastSignInAt?.toDate?.() ?? (data.lastSignInAt ? new Date(data.lastSignInAt) : undefined),
  adminOnboardingCompletedAt: data.adminOnboardingCompletedAt?.toDate?.() ?? (data.adminOnboardingCompletedAt ? new Date(data.adminOnboardingCompletedAt) : undefined),
  createdAt: data.createdAt?.toDate?.() ?? new Date(data.createdAt),
});

const buildCodedError = (code: string, message: string): Error & { code: string } => {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
};

const getSessionLockExpiresAt = (sessionBoundAt: Date | undefined, hours: number) => {
  if (!sessionBoundAt) {
    return null;
  }

  return new Date(sessionBoundAt.getTime() + (hours * 60 * 60 * 1000));
};

const isSessionLockedRole = (role: UserRole | null | undefined) =>
  role === 'attendee' || role === 'organizer';

const getSessionLockedRoleLabel = (role: UserRole | null | undefined) =>
  role === 'organizer' ? 'organizer' : 'attendee';

const shouldApplyAttendeeDeviceLock = (policy: Awaited<ReturnType<typeof getSignupPolicy>>, role: UserRole | null | undefined) =>
  policy.attendeeDeviceLockEnabled
  && policy.attendeeDeviceLockHours > 0
  && isSessionLockedRole(role);

const formatLockUntil = (date: Date) => date.toLocaleString();

const registerTrustedDeviceSession = async (uid: string) => {
  const deviceId = await getOrCreateSessionDeviceId();
  const now = new Date();

  await setDoc(
    doc(db, 'users', uid),
    {
      sessionDeviceId: deviceId,
      sessionDeviceLabel: getSessionDeviceLabel(),
      sessionBoundAt: now,
      lastSignInAt: now,
    },
    { merge: true }
  );
};

export const syncCurrentUserDeviceLockSession = async (): Promise<void> => {
  if (!auth.currentUser) {
    return;
  }

  const signupPolicy = await getSignupPolicy();
  const profile = await getUserData(auth.currentUser.uid);

  if (!profile || !shouldApplyAttendeeDeviceLock(signupPolicy, profile.role)) {
    return;
  }

  const deviceId = await getOrCreateSessionDeviceId();
  const sessionLockExpiresAt = getSessionLockExpiresAt(profile.sessionBoundAt, signupPolicy.attendeeDeviceLockHours);
  const hasActiveLockOnDifferentDevice = Boolean(
    profile.sessionDeviceId
    && profile.sessionDeviceId !== deviceId
    && sessionLockExpiresAt
    && sessionLockExpiresAt.getTime() > Date.now()
  );

  if (hasActiveLockOnDifferentDevice) {
    return;
  }

  const hasActiveLockOnCurrentDevice = Boolean(
    profile.sessionDeviceId === deviceId
    && sessionLockExpiresAt
    && sessionLockExpiresAt.getTime() > Date.now()
  );

  if (hasActiveLockOnCurrentDevice) {
    return;
  }

  await registerTrustedDeviceSession(auth.currentUser.uid);
};

export const syncVerifiedCurrentUser = async (): Promise<User | null> => {
  if (!auth.currentUser) {
    return null;
  }

  await reload(auth.currentUser);
  await syncUserVerificationStatus(auth.currentUser.uid, auth.currentUser.emailVerified);

  if (auth.currentUser.emailVerified) {
    await activateVerifiedAttendee(auth.currentUser.uid);
  }

  return auth.currentUser;
};

export const finalizeSignedInUserSession = async (user: User): Promise<VeriTrackUser | null> => {
  const signupPolicy = await getSignupPolicy();
  const existingProfile = await getUserData(user.uid);

  if (!existingProfile) {
    return null;
  }

  // The designated developer account is provisioned on sign-in. Firestore
  // rules independently restrict this transition to this Firebase identity.
  if (user.email?.trim().toLowerCase() === DEVELOPER_EMAIL && existingProfile.role !== 'dev') {
    await setDoc(doc(db, 'users', user.uid), {
      role: 'dev',
      adminOnboardingRequired: false,
    }, { merge: true });
  }

  await syncUserVerificationStatus(user.uid, user.emailVerified);

  let effectiveRole: UserRole | null = user.email?.trim().toLowerCase() === DEVELOPER_EMAIL
    ? 'dev'
    : existingProfile.role;
  if (user.emailVerified && !effectiveRole) {
    await activateVerifiedAttendee(user.uid);
    effectiveRole = 'attendee';
  }

  if (!shouldApplyAttendeeDeviceLock(signupPolicy, effectiveRole)) {
    return getUserData(user.uid);
  }

  const deviceId = await getOrCreateSessionDeviceId();
  const sessionLockExpiresAt = getSessionLockExpiresAt(existingProfile.sessionBoundAt, signupPolicy.attendeeDeviceLockHours);
  const hasActiveLockOnDifferentDevice = Boolean(
    existingProfile.sessionDeviceId
    && existingProfile.sessionDeviceId !== deviceId
    && sessionLockExpiresAt
    && sessionLockExpiresAt.getTime() > Date.now()
  );

  if (hasActiveLockOnDifferentDevice) {
    await signOut(auth);
    const roleLabel = getSessionLockedRoleLabel(effectiveRole);
    throw buildCodedError(
      'auth/device-session-locked',
      `This ${roleLabel} account is still locked to ${existingProfile.sessionDeviceLabel || 'another device'} until ${formatLockUntil(sessionLockExpiresAt!)}.`
    );
  }

  await registerTrustedDeviceSession(user.uid);
  return getUserData(user.uid);
};

/**
 * Register a new user with email and password.
 * Also creates their user document in Firestore.
 */
type SignUpOptions = {
  sendVerificationEmail?: boolean;
  accountMode?: AccountMode;
};

export const signUp = async (
  email: string,
  password: string,
  displayName: string,
  department: string,
  year: string,
  section: string,
  course: string,
  comPdf?: { uri: string; name: string },
  options: SignUpOptions = {}
): Promise<User> => {
  const sanitizedEmail = sanitizeEmailAddress(email);
  const sanitizedDisplayName = sanitizePlainText(displayName, { fieldName: 'Full name', minLength: 2, maxLength: 80 });
  const sanitizedDepartment = sanitizePlainText(department, { fieldName: 'Department', minLength: 1, maxLength: 120 });
  const sanitizedYear = sanitizePlainText(year, { fieldName: 'Year level', minLength: 1, maxLength: 40 });
  const sanitizedSection = sanitizeSectionCode(section, 'Section');
  const sanitizedCourse = sanitizePlainText(course, { fieldName: 'Program / role', minLength: 1, maxLength: 120 });
  const userCredential = await createUserWithEmailAndPassword(auth, sanitizedEmail, password);
  const user = userCredential.user;
  let comSubmissionFields: Partial<Pick<
    VeriTrackUser,
    | 'comPdfUrl'
    | 'comPdfFileName'
    | 'comSubmittedAt'
    | 'freeElectiveVerificationStatus'
    | 'comReviewedAt'
    | 'comReviewedBy'
    | 'comReviewedByName'
  >> = {};

  if (comPdf) {
    const comFileName = sanitizePlainText(comPdf.name || 'certificate-of-matriculation.pdf', {
      fieldName: 'COM file name',
      minLength: 1,
      maxLength: 160,
    });
    comSubmissionFields = await submitComPdfForFreeElectiveReview(user.uid, comPdf.uri, comFileName);
  }

  // Keep registration successful even if profile/firestore setup has a transient issue.
  try {
    await updateProfile(user, { displayName: sanitizedDisplayName });
  } catch (error) {
    console.warn('Profile update failed after sign-up:', error);
  }

  // Create a user document in Firestore
  const userDoc: VeriTrackUser = {
    uid: user.uid,
    email: sanitizedEmail,
    displayName: sanitizedDisplayName,
    department: sanitizedDepartment,
    year: sanitizedYear,
    section: sanitizedSection,
    course: sanitizedCourse,
    role: 'attendee',
    accountMode: options.accountMode ?? 'attendee',
    requestedOrganizerAccess: false,
    organizerRequestStatus: 'none',
    creatorPlanStatus: 'coming_soon',
    termsAcceptedAt: new Date(),
    termsVersion: '2026-12-03',
    freeElectiveVerificationStatus: comSubmissionFields.freeElectiveVerificationStatus ?? 'not_submitted',
    ...(comSubmissionFields.comPdfUrl
      ? {
          comPdfUrl: comSubmissionFields.comPdfUrl,
          comPdfFileName: comSubmissionFields.comPdfFileName,
          comSubmittedAt: comSubmissionFields.comSubmittedAt,
          ...(comSubmissionFields.comReviewedAt
            ? {
                comReviewedAt: comSubmissionFields.comReviewedAt,
                comReviewedBy: comSubmissionFields.comReviewedBy,
                comReviewedByName: comSubmissionFields.comReviewedByName,
              }
            : {}),
        }
      : {}),
    emailVerified: user.emailVerified,
    createdAt: new Date(),
  };

  try {
    await setDoc(doc(db, 'users', user.uid), userDoc);
  } catch (error) {
    console.warn('User document creation failed after sign-up:', error);
  }

  if (options.sendVerificationEmail !== false) {
    try {
      await sendEmailVerification(user, authActionSettings);
    } catch (error) {
      console.warn('Verification email failed after sign-up:', error);
    }
  }

  return user;
};

/**
 * Sign in an existing user.
 */
export const signIn = async (email: string, password: string): Promise<User> => {
  const userCredential = await signInWithEmailAndPassword(auth, email, password);
  return userCredential.user;
};

export const submitCurrentUserComForFreeElectiveReview = async (comPdf: { uri: string; name: string }): Promise<ComSubmissionReviewFields> => {
  if (!auth.currentUser) {
    throw new Error('No authenticated user found.');
  }

  const uid = auth.currentUser.uid;
  const currentProfile = await getUserData(uid);

  if (!currentProfile) {
    throw new Error('Your profile could not be loaded. Please sign in again and retry.');
  }

  if (currentProfile.role !== 'attendee') {
    throw new Error('Only attendee accounts can submit a COM for Free Elective review.');
  }

  if (
    currentProfile.freeElectiveVerificationStatus === 'pending'
    || currentProfile.freeElectiveVerificationStatus === 'approved'
  ) {
    throw new Error('Your COM is already under review or has been approved. You can upload another only if it is rejected.');
  }

  const sanitizedFileName = sanitizePlainText(comPdf.name || 'certificate-of-matriculation.pdf', {
    fieldName: 'COM file name',
    minLength: 1,
    maxLength: 160,
  });
  const submissionFields = await submitComPdfForFreeElectiveReview(uid, comPdf.uri, sanitizedFileName);

  try {
    await setDoc(
      doc(db, 'users', uid),
      submissionFields,
      { merge: true }
    );
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw new Error('Your COM upload was blocked by Firestore rules. Publish the latest firestore.rules and try again.');
    }

    throw error;
  }

  return submissionFields;
};

/**
 * Sign out the current user.
 */
export const logOut = async (): Promise<void> => {
  if (auth.currentUser) {
    const profile = await getUserData(auth.currentUser.uid);

    if (isSessionLockedRole(profile?.role)) {
      const signupPolicy = await getSignupPolicy();
      const deviceId = await getOrCreateSessionDeviceId();
      const sessionLockExpiresAt = getSessionLockExpiresAt(profile.sessionBoundAt, signupPolicy.attendeeDeviceLockHours);
      const logoutLocked = shouldApplyAttendeeDeviceLock(signupPolicy, profile.role)
        && profile.sessionDeviceId === deviceId
        && sessionLockExpiresAt
        && sessionLockExpiresAt.getTime() > Date.now();

      if (logoutLocked) {
        const roleLabel = getSessionLockedRoleLabel(profile.role);
        throw buildCodedError(
          'auth/logout-locked',
          `This ${roleLabel} account stays signed in on this device until ${formatLockUntil(sessionLockExpiresAt)}.`
        );
      }
    }

    await setDoc(
      doc(db, 'users', auth.currentUser.uid),
      {
        sessionDeviceId: null,
        sessionDeviceLabel: null,
        sessionBoundAt: null,
      },
      { merge: true }
    );
  }

  await signOut(auth);
};

/**
 * Send a password reset email to the given address.
 */
export const sendPasswordReset = async (email: string): Promise<void> => {
  const sanitizedEmail = sanitizeEmailAddress(email);
  await assertClientRateLimit(`password-reset:${sanitizedEmail}`, {
    maxAttempts: 3,
    windowMs: 15 * 60 * 1000,
    message: 'Too many reset requests. Please wait 15 minutes before trying again.',
  });
  await sendPasswordResetEmail(auth, sanitizedEmail);
};

export const checkEmailExists = async (email: string): Promise<boolean> => {
  const sanitizedEmail = sanitizeEmailAddress(email);
  const checkEmailExistsCallable = httpsCallable<{ email: string }, { exists: boolean }>(functions, 'checkEmailExists');
  try {
    const result = await checkEmailExistsCallable({ email: sanitizedEmail });
    return Boolean(result.data?.exists);
  } catch (error) {
    if (
      error instanceof FirebaseError &&
      [
        'functions/not-found',
        'functions/unavailable',
        'functions/internal',
        'functions/permission-denied',
        'functions/unauthenticated',
      ].includes(error.code)
    ) {
      console.warn('Callable email existence check is unavailable; continuing without pre-check.', error);
      return false;
    }

    throw error;
  }
};

export const sendVerificationEmailToCurrentUser = async (): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error('No authenticated user found.');
  }

  await assertClientRateLimit(`verify-email:${auth.currentUser.uid}`, {
    maxAttempts: 3,
    windowMs: 15 * 60 * 1000,
    message: 'Too many verification email requests. Please wait 15 minutes before trying again.',
  });
  await sendEmailVerification(auth.currentUser, authActionSettings);
};

export const reloadCurrentUser = async (): Promise<User | null> => {
  if (!auth.currentUser) {
    return null;
  }

  await reload(auth.currentUser);
  return auth.currentUser;
};

export const applyEmailVerificationLink = async (incomingUrl: string): Promise<User | null> => {
  const parsedUrl = new URL(incomingUrl);
  const mode = parsedUrl.searchParams.get('mode');
  const oobCode = parsedUrl.searchParams.get('oobCode');

  if (mode !== 'verifyEmail' || !oobCode) {
    return null;
  }

  await applyActionCode(auth, oobCode);
  return syncVerifiedCurrentUser();
};

/**
 * Fetch a user's data from Firestore by their UID.
 */
export const getUserData = async (uid: string): Promise<VeriTrackUser | null> => {
  const userRef = doc(db, 'users', uid);
  const snapshot = await getDoc(userRef);

  if (snapshot.exists()) {
    return convertUserData(snapshot.data(), snapshot.id);
  }
  return null;
};

/** Fetches the authoritative profile rather than a pending local cache entry. */
export const getUserDataFromServer = async (uid: string): Promise<VeriTrackUser | null> => {
  const snapshot = await getDocFromServer(doc(db, 'users', uid));
  return snapshot.exists() ? convertUserData(snapshot.data(), snapshot.id) : null;
};

export const getUsersData = async (uids: string[]): Promise<Record<string, VeriTrackUser>> => {
  const uniqueUids = Array.from(new Set(uids.filter(Boolean)));
  const snapshots = await Promise.all(uniqueUids.map((uid) => getDoc(doc(db, 'users', uid))));

  return snapshots.reduce<Record<string, VeriTrackUser>>((acc, snapshot) => {
    if (snapshot.exists()) {
      const user = convertUserData(snapshot.data(), snapshot.id);
      acc[user.uid] = user;
    }
    return acc;
  }, {});
};

const buildUserListPermissionError = async (fallbackMessage: string): Promise<Error> => {
  const currentUid = auth.currentUser?.uid;

  if (currentUid) {
    try {
      const currentUserProfile = await getUserDataFromServer(currentUid);

      if (!isAdminRole(currentUserProfile?.role)) {
        return new Error('Your admin access changed, so the user list was closed.');
      }
    } catch {
      // Fall back to the original message if the current profile cannot be read.
    }
  }

  return new Error(fallbackMessage);
};

export const getAllUsers = async (): Promise<VeriTrackUser[]> => {
  try {
    const snapshot = await getDocs(collection(db, 'users'));

    return snapshot.docs
      .map((docSnapshot) => convertUserData(docSnapshot.data(), docSnapshot.id))
      .sort((a, b) => {
        const roleOrder: Record<string, number> = { admin: 0, organizer: 1, attendee: 2 };
        return (
          (roleOrder[a.role ?? 'attendee'] ?? 99) - (roleOrder[b.role ?? 'attendee'] ?? 99) ||
          a.displayName.localeCompare(b.displayName) ||
          a.email.localeCompare(b.email)
        );
      });
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw await buildUserListPermissionError(
        'Firestore rules do not allow admins to list users yet. Publish the project firestore.rules file, then reopen Manage User Roles.'
      );
    }

    throw error;
  }
};

export const subscribeToUsers = (
  onUsers: (users: VeriTrackUser[]) => void,
  onError?: (error: Error) => void
) => onSnapshot(
  collection(db, 'users'),
  (snapshot) => {
    const users = snapshot.docs
      .map((docSnapshot) => convertUserData(docSnapshot.data(), docSnapshot.id))
      .sort((a, b) => {
        const roleOrder: Record<string, number> = { admin: 0, organizer: 1, attendee: 2 };
        return (
          (roleOrder[a.role ?? 'attendee'] ?? 99) - (roleOrder[b.role ?? 'attendee'] ?? 99) ||
          a.displayName.localeCompare(b.displayName) ||
          a.email.localeCompare(b.email)
        );
      });

    onUsers(users);
  },
  (error) => {
    if (onError) {
      if (error instanceof FirebaseError && error.code === 'permission-denied') {
        void (async () => {
          onError(
            await buildUserListPermissionError(
              'Firestore rules do not allow admins to list users yet. Publish the project firestore.rules file, then reopen the admin dashboard.'
            )
          );
        })();
        return;
      }

      onError(error instanceof Error ? error : new Error('Users could not be loaded.'));
    }
  }
);

const sortFreeElectiveStudents = (users: VeriTrackUser[]) => {
  const statusOrder: Record<string, number> = {
    pending: 0,
    approved: 1,
    rejected: 2,
    not_submitted: 3,
  };

  return [...users].sort((a, b) => (
    (statusOrder[a.freeElectiveVerificationStatus ?? 'not_submitted'] ?? 99)
    - (statusOrder[b.freeElectiveVerificationStatus ?? 'not_submitted'] ?? 99)
    || (b.comSubmittedAt?.getTime?.() ?? 0) - (a.comSubmittedAt?.getTime?.() ?? 0)
    || a.displayName.localeCompare(b.displayName)
    || a.email.localeCompare(b.email)
  ));
};

export const subscribeToFreeElectiveStudents = (
  onUsers: (users: VeriTrackUser[]) => void,
  onError?: (error: Error) => void
) => onSnapshot(
  query(
    collection(db, 'users'),
    where('freeElectiveVerificationStatus', 'in', ['pending', 'approved', 'rejected'])
  ),
  (snapshot) => {
    const users = snapshot.docs
      .map((docSnapshot) => convertUserData(docSnapshot.data(), docSnapshot.id))
      .filter((user) => user.role === 'attendee' || !user.role);

    onUsers(sortFreeElectiveStudents(users));
  },
  (error) => {
    if (onError) {
      onError(error instanceof Error ? error : new Error('Free Elective students could not be loaded.'));
    }
  }
);

/**
 * Set or update a user's role in Firestore.
 */
export const setUserRole = async (uid: string, role: UserRole): Promise<void> => {
  const userRef = doc(db, 'users', uid);
  const currentProfile = await getUserData(uid);
  const requiresAdminOnboarding = role === 'admin' && currentProfile?.role !== 'admin';

  await setDoc(userRef, {
    role,
    requestedOrganizerAccess: false,
    organizerRequestStatus: role === 'organizer' ? 'approved' : 'none',
    adminOnboardingRequired: requiresAdminOnboarding,
    ...(requiresAdminOnboarding ? { adminOnboardingCompletedAt: null } : {}),
  }, { merge: true });
};

export const requestOrganizerAccess = async (): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error('No authenticated user found.');
  }

  const uid = auth.currentUser.uid;
  const currentProfile = await getUserData(uid);

  if (!currentProfile) {
    throw new Error('Your profile could not be loaded. Please sign in again and retry.');
  }

  if (currentProfile.role !== 'attendee') {
    throw new Error('Only attendee accounts can request organizer access from this screen.');
  }

  if (currentProfile.requestedOrganizerAccess && currentProfile.organizerRequestStatus === 'pending') {
    throw new Error('Your organizer access request is already pending admin review.');
  }

  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        requestedOrganizerAccess: true,
        organizerRequestStatus: 'pending',
        creatorRequestedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw new Error('Your organizer access request was blocked by Firestore rules. Publish the latest firestore.rules and try again.');
    }

    throw error;
  }
};

export const reviewOrganizerAccessRequest = async (
  uid: string,
  status: 'approved' | 'rejected'
): Promise<void> => {
  const userRef = doc(db, 'users', uid);

  try {
    await setDoc(
      userRef,
      {
        role: status === 'approved' ? 'organizer' : 'attendee',
        requestedOrganizerAccess: false,
        organizerRequestStatus: status,
      },
      { merge: true }
    );
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw new Error('This organizer access review was blocked by Firestore rules. Publish the latest firestore.rules and try again.');
    }

    throw error;
  }
};

export const reviewFreeElectiveVerification = async (
  uid: string,
  status: 'approved' | 'rejected'
): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error('Your reviewer session is no longer active. Please sign in again and retry.');
  }

  const reviewerProfile = await getUserData(auth.currentUser.uid);
  const userRef = doc(db, 'users', uid);

  try {
    await setDoc(
      userRef,
      {
        freeElectiveVerificationStatus: status,
        comReviewedAt: serverTimestamp(),
        comReviewedBy: auth.currentUser.uid,
        comReviewedByName: reviewerProfile?.displayName ?? auth.currentUser.email ?? 'Admin',
      },
      { merge: true }
    );
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw new Error('This COM review was blocked by Firestore rules. Publish the latest firestore.rules and try again.');
    }

    throw error;
  }
};

export const deleteFreeElectiveComSubmission = async (user: Pick<VeriTrackUser, 'uid' | 'comPdfUrl'>): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error('Your reviewer session is no longer active. Please sign in again and retry.');
  }

  // Remove the database record first so the request leaves every review queue
  // immediately. A failed storage cleanup is safe to retry and does not expose it.
  try {
    await setDoc(doc(db, 'users', user.uid), {
      freeElectiveVerificationStatus: 'not_submitted',
      comPdfUrl: deleteField(),
      comPdfFileName: deleteField(),
      comSubmittedAt: deleteField(),
      comReviewedAt: deleteField(),
      comReviewedBy: deleteField(),
      comReviewedByName: deleteField(),
    }, { merge: true });
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw new Error('This COM deletion was blocked by Firestore rules. Publish the latest firestore.rules and try again.');
    }
    throw error;
  }

  if (user.comPdfUrl) {
    try {
      await deleteObject(ref(storage, user.comPdfUrl));
    } catch (error) {
      console.warn('COM file cleanup failed after the submission was removed.', error);
    }
  }
};

export const syncUserVerificationStatus = async (uid: string, emailVerified: boolean): Promise<void> => {
  const userRef = doc(db, 'users', uid);
  await setDoc(userRef, { emailVerified }, { merge: true });
};

export const activateVerifiedAttendee = async (uid: string): Promise<void> => {
  const userRef = doc(db, 'users', uid);
  // New accounts are created as attendees. Do not overwrite a role that an
  // admin may have assigned while the user was verifying their email.
  await setDoc(userRef, { emailVerified: true }, { merge: true });
};

export const deleteUserProfile = async (uid: string): Promise<void> => {
  await deleteDoc(doc(db, 'users', uid));
};

export const deleteUserAndOwnedData = async (uid: string): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error('Your admin session is no longer active. Please sign in again and retry account deletion.');
  }

  const deleteUserAccountCompletelyCallable = httpsCallable<
    { uid: string },
    { success: boolean; authDeleted: boolean; firestoreDeleted: boolean; step?: string | null; error?: string | null }
  >(functions, 'deleteUserAccountCompletely');

  try {
    // Refresh the auth token before calling the privileged function so the
    // callable request includes the latest signed-in admin credentials.
    await auth.currentUser.getIdToken(true);
    const result = await deleteUserAccountCompletelyCallable({ uid });

    if (!result.data?.success) {
      throw new Error(
        typeof result.data?.error === 'string' && result.data.error.trim()
          ? result.data.error
          : 'The server could not complete account deletion right now.'
      );
    }
  } catch (error) {
    if (error instanceof FirebaseError) {
      if (error.code === 'functions/unauthenticated') {
        throw new Error('Your admin session expired before account deletion. Please sign out, sign back in, and try again.');
      }

      if (error.code === 'functions/failed-precondition') {
        throw new Error('Delete another account from admin controls. Do not delete the account currently in use.');
      }

      if (error.code === 'functions/permission-denied') {
        throw new Error('Only admins can delete user accounts, and the latest cloud function must be deployed first.');
      }

      if (error.code === 'functions/not-found') {
        throw new Error('Account deletion is unavailable because the latest cloud function is not deployed to this Firebase project or region yet.');
      }

      if (error.code === 'functions/unavailable') {
        throw new Error('Account deletion is temporarily unavailable. Check your network connection and confirm the cloud function is deployed, then try again.');
      }

      if (error.code === 'functions/internal') {
        throw new Error(
          typeof error.message === 'string' && error.message.trim()
            ? error.message
            : 'The server could not complete account deletion right now.'
        );
      }

      if (typeof error.message === 'string' && error.message.trim()) {
        throw new Error(error.message);
      }
    }

    throw error;
  }
};

export const updateCurrentUserProfile = async (profile: {
  displayName: string;
  department: string;
  year: string;
  section: string;
  course: string;
}): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error('No authenticated user found.');
  }

  const uid = auth.currentUser.uid;
  const sanitizedDisplayName = sanitizePlainText(profile.displayName, { fieldName: 'Full name', minLength: 2, maxLength: 80 });
  const sanitizedDepartment = sanitizePlainText(profile.department, { fieldName: 'Department', minLength: 1, maxLength: 120 });
  const sanitizedYear = sanitizePlainText(profile.year, { fieldName: 'Year level', minLength: 1, maxLength: 40 });
  const sanitizedSection = sanitizeSectionCode(profile.section, 'Section');
  const sanitizedCourse = sanitizePlainText(profile.course, { fieldName: 'Program / role', minLength: 1, maxLength: 120 });

  try {
    await updateProfile(auth.currentUser, { displayName: sanitizedDisplayName });
  } catch (error) {
    console.warn('Firebase Auth display name update failed; continuing with Firestore profile update.', error);
  }

  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        displayName: sanitizedDisplayName,
        department: sanitizedDepartment,
        year: sanitizedYear,
        section: sanitizedSection,
        course: sanitizedCourse,
      },
      { merge: true }
    );
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw new Error('Your profile changes were blocked by Firestore rules. Publish the latest firestore.rules and try again.');
    }

    throw error;
  }
};

export const completeAdminOnboarding = async (profile: {
  displayName: string;
  department: string;
  telegramContact: string;
}): Promise<void> => {
  if (!auth.currentUser) {
    throw new Error('No authenticated user found. Please sign in again.');
  }

  const currentProfile = await getUserData(auth.currentUser.uid);
  if (!isAdminRole(currentProfile?.role)) {
    throw new Error('Only admin accounts can complete this setup.');
  }

  const displayName = sanitizePlainText(profile.displayName, { fieldName: 'Full name', minLength: 2, maxLength: 80 });
  const department = sanitizePlainText(profile.department, { fieldName: 'Department', minLength: 2, maxLength: 120 });
  const telegramContact = sanitizePlainText(profile.telegramContact, { fieldName: 'Telegram contact number', minLength: 7, maxLength: 40 });

  try {
    await updateProfile(auth.currentUser, { displayName });
  } catch (error) {
    console.warn('Firebase Auth display name update failed; continuing with Firestore profile update.', error);
  }

  await setDoc(
    doc(db, 'users', auth.currentUser.uid),
    {
      displayName,
      department,
      adminTelegramContact: telegramContact,
      adminOnboardingRequired: false,
      adminOnboardingCompletedAt: new Date(),
    },
    { merge: true }
  );
};

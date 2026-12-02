import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { FirebaseError } from 'firebase/app';

import { auth, db } from '../config/firebase';
import { CreatorPlanStatus, CreatorRequest, CreatorRequestStatus, isAdminRole } from '../models/types';
import { getUserData } from './authService';
import { sanitizeEmailAddress, sanitizeOptionalPlainText, sanitizePlainText } from '../utils/inputSecurity';

type CreatorRequestInput = {
  applicantUid: string;
  fullName: string;
  email: string;
  contactNumber: string;
  requestReason: string;
};

const REQUEST_COLLECTION = 'creatorRequests';

const buildRequestCode = () => `VT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

const convertDate = (value: any) => value?.toDate?.() ?? (value ? new Date(value) : undefined);

const buildCreatorRequestPermissionError = async (fallbackMessage: string): Promise<Error> => {
  const currentUid = auth.currentUser?.uid;

  if (currentUid) {
    try {
      const currentUserProfile = await getUserData(currentUid);

      if (!isAdminRole(currentUserProfile?.role)) {
        return new Error('Your admin access changed, so creator request review was closed.');
      }
    } catch {
      // Fall back to the original message if the current profile cannot be read.
    }
  }

  return new Error(fallbackMessage);
};

const convertCreatorRequest = (requestCode: string, data: any): CreatorRequest => ({
  requestCode,
  applicantUid: data.applicantUid ?? undefined,
  fullName: data.fullName ?? '',
  email: data.email ?? '',
  organizationName: data.organizationName ?? '',
  contactNumber: data.contactNumber ?? '',
  useCase: data.useCase ?? '',
  isProfessor: data.isProfessor === true,
  requestStatus: data.requestStatus ?? 'pending',
  paymentStatus: data.paymentStatus ?? 'coming_soon',
  createdAt: convertDate(data.createdAt) ?? new Date(),
  updatedAt: convertDate(data.updatedAt) ?? new Date(),
  reviewedAt: convertDate(data.reviewedAt),
  reviewedBy: data.reviewedBy ?? undefined,
  reviewedByName: data.reviewedByName ?? undefined,
  adminNotes: data.adminNotes ?? undefined,
});

const sanitizeCreatorRequestInput = (input: CreatorRequestInput) => ({
  fullName: sanitizePlainText(input.fullName, { fieldName: 'Full name', minLength: 2, maxLength: 80 }),
  email: (() => {
    const email = sanitizeEmailAddress(input.email);
    if (!email.endsWith('@neu.edu.ph')) {
      throw new Error('Use your New Era University email address ending in @neu.edu.ph.');
    }
    return email;
  })(),
  // Retain this field so current Firestore rules and historical records remain compatible.
  organizationName: 'Professor',
  contactNumber: sanitizePlainText(input.contactNumber, { fieldName: 'Contact number', minLength: 7, maxLength: 40 }),
  useCase: sanitizePlainText(input.requestReason, { fieldName: 'Reason for admin access', minLength: 10, maxLength: 500, allowMultiline: true }),
});

export const submitCreatorRequest = async (input: CreatorRequestInput): Promise<string> => {
  const requestCode = buildRequestCode();
  const sanitized = sanitizeCreatorRequestInput(input);
  const applicantUid = input.applicantUid.trim();

  if (!applicantUid || applicantUid !== auth.currentUser?.uid) {
    throw new Error('Create and sign in to your professor account before submitting this request.');
  }
  if (auth.currentUser.email?.trim().toLowerCase() !== sanitized.email) {
    throw new Error('Use the email address of the professor account you just created.');
  }

  const profile = await getUserData(applicantUid);
  if (profile?.adminAccessRequestStatus === 'pending') {
    throw new Error('You already have an admin access request waiting for review.');
  }
  if (isAdminRole(profile?.role) || profile?.adminAccessRequestStatus === 'approved') {
    throw new Error('This account already has approved admin access.');
  }

  const batch = writeBatch(db);
  batch.set(doc(db, REQUEST_COLLECTION, requestCode), {
    requestCode,
    applicantUid,
    ...sanitized,
    isProfessor: true,
    requestStatus: 'pending' as CreatorRequestStatus,
    paymentStatus: 'coming_soon' as CreatorPlanStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    reviewedAt: null,
    reviewedBy: null,
    reviewedByName: null,
    adminNotes: null,
  });
  batch.update(doc(db, 'users', applicantUid), {
    // This durable marker keeps the applicant in the web approval flow on
    // every device until an administrator makes a decision.
    accountMode: 'creator',
    adminAccessRequestStatus: 'pending',
    adminAccessRequestCode: requestCode,
  });
  await batch.commit();

  return requestCode;
};

export const getCreatorRequest = async (requestCode: string): Promise<CreatorRequest | null> => {
  const snapshot = await getDoc(doc(db, REQUEST_COLLECTION, requestCode));
  return snapshot.exists() ? convertCreatorRequest(snapshot.id, snapshot.data()) : null;
};

/**
 * Repairs an account whose request was approved before its role update reached
 * the user profile. Firestore rules restrict this to the approved applicant's
 * own request, so a user cannot grant themselves access with another code.
 */
export const activateApprovedAdminAccess = async (requestCode: string): Promise<void> => {
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error('Sign in before syncing your admin access.');
  }

  const request = await getCreatorRequest(requestCode);

  if (request?.requestStatus !== 'approved' || request.applicantUid !== uid) {
    throw new Error('This approved request is not linked to the signed-in account.');
  }

  await updateDoc(doc(db, 'users', uid), {
    role: 'admin',
    adminAccessRequestStatus: 'approved',
    adminOnboardingRequired: false,
    adminOnboardingCompletedAt: null,
  });
};

export const subscribeToCreatorRequest = (
  requestCode: string,
  onUpdate: (request: CreatorRequest | null) => void,
  onError?: (error: Error) => void
) => onSnapshot(
  doc(db, REQUEST_COLLECTION, requestCode),
  (snapshot) => {
    onUpdate(snapshot.exists() ? convertCreatorRequest(snapshot.id, snapshot.data()) : null);
  },
  (error) => onError?.(error instanceof Error ? error : new Error('Request could not be loaded.'))
);

export const subscribeToCreatorRequests = (
  onUpdate: (requests: CreatorRequest[]) => void,
  onError?: (error: Error) => void
) => onSnapshot(
  // The admin review queue contains only actionable requests. Approved and
  // rejected records remain available through their direct request code so
  // applicants can see their final status, but must not reappear for review.
  query(collection(db, REQUEST_COLLECTION), where('requestStatus', '==', 'pending')),
  (snapshot) => {
    onUpdate(
      snapshot.docs
        .map((item) => convertCreatorRequest(item.id, item.data()))
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
    );
  },
  (error) => {
    if (!onError) {
      return;
    }

    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      void (async () => {
        onError(
          await buildCreatorRequestPermissionError(
            'Firestore rules do not allow admins to list creator requests yet. Publish the project firestore.rules file, then reopen Creator Requests.'
          )
        );
      })();
      return;
    }

    onError(error instanceof Error ? error : new Error('Creator requests could not be loaded.'));
  }
);

export const reviewCreatorRequest = async (
  requestCode: string,
  status: CreatorRequestStatus,
  adminNotes?: string
): Promise<void> => {
  try {
    const requestRef = doc(db, REQUEST_COLLECTION, requestCode);
    const requestSnapshot = await getDoc(requestRef);

    if (!requestSnapshot.exists()) {
      throw new Error('This request no longer exists.');
    }

    const request = convertCreatorRequest(requestSnapshot.id, requestSnapshot.data());
    let applicantUid = request.applicantUid;

    // Requests created before applicantUid was introduced still need to grant
    // access to the matching account. This lookup is performed only by an
    // admin reviewing the request and refuses ambiguous matches.
    if (status === 'approved' && !applicantUid) {
      const applicantEmail = sanitizeEmailAddress(request.email);
      const matchingUsers = await getDocs(query(collection(db, 'users'), where('email', '==', applicantEmail)));

      if (matchingUsers.size !== 1) {
        throw new Error(
          matchingUsers.empty
            ? 'No VeriTrack account matches this request email. The account must be created before it can receive admin access.'
            : 'More than one account matches this request email. Resolve the duplicate accounts before approving access.'
        );
      }

      applicantUid = matchingUsers.docs[0].id;
    }

    const batch = writeBatch(db);
    batch.update(requestRef, {
      requestStatus: status,
      updatedAt: serverTimestamp(),
      reviewedAt: serverTimestamp(),
      reviewedBy: auth.currentUser?.uid ?? null,
      reviewedByName: auth.currentUser?.displayName ?? auth.currentUser?.email ?? 'Admin',
      adminNotes: sanitizeOptionalPlainText(adminNotes, {
        fieldName: 'Admin notes',
        maxLength: 500,
        allowMultiline: true,
      }) ?? null,
    });

    if (applicantUid) {
      batch.update(doc(db, 'users', applicantUid), {
        adminAccessRequestStatus: status,
        ...(status === 'approved'
          ? {
              role: 'admin',
              adminOnboardingRequired: false,
              adminOnboardingCompletedAt: null,
            }
          : {}),
      });
    }

    await batch.commit();
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      throw await buildCreatorRequestPermissionError(
        'Firestore rules do not allow admins to review creator requests yet. Publish the project firestore.rules file, then try again.'
      );
    }

    throw error;
  }
};

import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { VeriTrackUser } from '../models/types';
import { assertClientRateLimit } from './clientRateLimitService';

export const areRemotePushNotificationsSupported = () => false;

export const registerForPushNotificationsAsync = async (): Promise<string | null> => null;

export const sendEmergencyAlertToUsers = async ({
  users,
  eventTitle,
  message,
}: {
  users: VeriTrackUser[];
  eventTitle: string;
  message: string;
}) => {
  const pushTargets = users
    .map((user) => user.fcmToken)
    .filter((token): token is string => Boolean(token && token.startsWith('ExponentPushToken')));
  const skippedCount = users.length - pushTargets.length;

  if (!pushTargets.length) {
    return { sent: 0, skipped: users.length };
  }

  await assertClientRateLimit(`emergency-alert:${eventTitle}`, {
    maxAttempts: 2,
    windowMs: 5 * 60 * 1000,
    message: 'Too many emergency alerts were sent recently. Please wait 5 minutes before sending another one.',
  });

  const payload = pushTargets.map((to) => ({
    to,
    sound: 'default',
    title: `Emergency alert: ${eventTitle}`,
    body: message,
    priority: 'high',
  }));

  const response = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error('Expo push delivery failed.');
  }

  return {
    sent: pushTargets.length,
    skipped: skippedCount,
  };
};

export const syncCurrentUserPushToken = async (userProfile: VeriTrackUser | null): Promise<void> => {
  if (!auth.currentUser || !userProfile) {
    return;
  }

  const token = await registerForPushNotificationsAsync();

  if (!token || token === userProfile.fcmToken) {
    return;
  }

  await setDoc(
    doc(db, 'users', auth.currentUser.uid),
    {
      fcmToken: token,
      pushTokenUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
};

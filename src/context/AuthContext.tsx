import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { convertUserData, getUserDataFromServer } from '../services/authService';
import { syncCurrentUserPushToken } from '../services/notificationService';
import { VeriTrackUser } from '../models/types';
import { Alert } from 'react-native';

interface AuthContextType {
  user: User | null;
  userProfile: VeriTrackUser | null;
  isEmailVerified: boolean;
  loading: boolean;
  firestoreStatus: 'connected' | 'degraded';
  firestoreNotice: string | null;
  refreshProfile: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  isEmailVerified: false,
  loading: true,
  firestoreStatus: 'connected',
  firestoreNotice: null,
  refreshProfile: async () => {},
  refreshAuthUser: async () => {},
});

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<VeriTrackUser | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  const [firestoreStatus, setFirestoreStatus] = useState<'connected' | 'degraded'>('connected');
  const [firestoreNotice, setFirestoreNotice] = useState<string | null>(null);
  const hasShownFirestoreAlert = useRef(false);

  const handleFirestoreConnectionIssue = (error: unknown) => {
    const message = error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
    const isFirestoreConnectivityIssue =
      message.includes('Could not reach Cloud Firestore backend') ||
      message.includes('Backend didn\'t respond within 10 seconds') ||
      code === 'unavailable' ||
      code === 'deadline-exceeded' ||
      message.includes('unavailable') ||
      message.includes('deadline-exceeded');

    if (!isFirestoreConnectivityIssue) {
      return false;
    }

    setFirestoreStatus('degraded');
    setFirestoreNotice('Firestore is temporarily unavailable. The app is using offline mode and will reconnect automatically.');

    if (!hasShownFirestoreAlert.current) {
      hasShownFirestoreAlert.current = true;
      Alert.alert(
        'Connection issue',
        'We are having trouble reaching Firestore right now. The app will keep working in offline mode and will reconnect automatically.'
      );
    }

    return true;
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      try {
        const profile = await getUserDataFromServer(auth.currentUser.uid);
        setUserProfile(profile);
      } catch (error) {
        if (handleFirestoreConnectionIssue(error)) {
          return;
        }

        throw error;
      }
    }
  };

  const refreshAuthUser = async () => {
    if (auth.currentUser) {
      try {
        await auth.currentUser.reload();
        setUser(auth.currentUser);
        setIsEmailVerified(auth.currentUser.emailVerified);
      } catch (error) {
        if (handleFirestoreConnectionIssue(error)) {
          return;
        }

        throw error;
      }
    }
  };

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null;
    let profileLoadTimeout: ReturnType<typeof setTimeout> | null = null;

    const clearProfileLoadTimeout = () => {
      if (profileLoadTimeout) {
        clearTimeout(profileLoadTimeout);
        profileLoadTimeout = null;
      }
    };

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setIsEmailVerified(Boolean(firebaseUser?.emailVerified));

      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }
      clearProfileLoadTimeout();

      if (firebaseUser) {
        setLoading(true);
        // Firestore can keep retrying its first connection without calling the
        // snapshot error callback. Do not leave the app on the startup spinner
        // in that case; Firestore will continue reconnecting in the background.
        profileLoadTimeout = setTimeout(() => {
          setFirestoreStatus('degraded');
          setFirestoreNotice('Firestore is taking longer than expected to connect. Check your internet connection; the app will reconnect automatically.');
          setLoading(false);

          if (!hasShownFirestoreAlert.current) {
            hasShownFirestoreAlert.current = true;
            Alert.alert(
              'Firestore unavailable',
              'We could not connect to Firestore. You can retry when your connection is back; the app will also reconnect automatically.'
            );
          }
        }, 12_000);
        unsubscribeProfile = onSnapshot(
          doc(db, 'users', firebaseUser.uid),
          (snapshot) => {
            clearProfileLoadTimeout();
            setUserProfile(snapshot.exists() ? convertUserData(snapshot.data(), snapshot.id) : null);
            setFirestoreStatus('connected');
            setFirestoreNotice(null);
            setLoading(false);
          },
          (error) => {
            clearProfileLoadTimeout();
            console.error('Failed to subscribe to user profile:', error);
            if (handleFirestoreConnectionIssue(error)) {
              setLoading(false);
              return;
            }
            setUserProfile(null);
            setLoading(false);
          }
        );
      } else {
        setUserProfile(null);
        setLoading(false);
      }
    });

    return () => {
      clearProfileLoadTimeout();
      unsubscribe();
      unsubscribeProfile?.();
    };
  }, []);

  useEffect(() => {
    if (!user?.uid || !userProfile) {
      return;
    }

    void syncCurrentUserPushToken(userProfile);
  }, [user?.uid, userProfile?.uid, userProfile?.fcmToken]);

  return (
    <AuthContext.Provider value={{ user, userProfile, isEmailVerified, loading, firestoreStatus, firestoreNotice, refreshProfile, refreshAuthUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

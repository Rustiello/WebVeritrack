import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LinkingOptions, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, Alert, Platform, View, StyleSheet, Text, TouchableOpacity } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { useAuth } from '../context/AuthContext';
import { AccountMode, AuthStackParamList, isAdminRole, UserRole } from '../models/types';
import LoginScreen from '../screens/auth/LoginScreen';
import SignUpScreen from '../screens/auth/SignUpScreen';
import VerifyEmailScreen from '../screens/auth/VerifyEmailScreen';
import EmailActionScreen from '../screens/auth/EmailActionScreen';
import LaunchScreen from '../screens/auth/LaunchScreen';
import UseModeScreen from '../screens/auth/UseModeScreen';
import CreatorRequestScreen from '../screens/auth/CreatorRequestScreen';
import CreatorRequestStatusScreen from '../screens/auth/CreatorRequestStatusScreen';
import AttendeeNavigator from './AttendeeNavigator';
import AdminNavigator from './AdminNavigator';
import OrganizerNavigator from './OrganizerNavigator';
import { useAppTheme } from '../context/ThemeContext';
import { getStoredAccountMode, getStoredCreatorRequestCode } from '../services/preAuthOnboardingService';
import { DEFAULT_SIGNUP_POLICY, getSignupPolicy, subscribeToSignupPolicy } from '../services/signupPolicyService';
import { runSafely, showGenericErrorAlert } from '../utils/errorHandling';
import { useResponsiveLayout, WEB_CONTENT_MAX_WIDTH } from '../utils/responsive';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();

const ROUTE_TITLES: Record<string, string> = {
  UseMode: 'Get Started',
  Login: 'Sign In',
  SignUp: 'Create Account',
  VerifyEmail: 'Verify Email',
  CreatorRequest: 'Request Admin Access',
  CreatorRequestStatus: 'Request Status',
  AttendeeTabs: 'Home',
  Dashboard: 'Dashboard',
  Events: 'Events',
  Scan: 'Scan QR',
  RemoteSubmissions: 'Remote Attendance',
  Certificates: 'Certificates',
  Profile: 'Profile',
  EventDetails: 'Event Details',
  EventEvaluation: 'Event Evaluation',
  QRScanner: 'QR Scanner',
  RemoteAttendance: 'Remote Attendance',
  OrganizerTabs: 'Organizer',
  OrganizerDashboard: 'Organizer Dashboard',
  OrganizerEvents: 'Organizer Events',
  CreateEventTab: 'Create Event',
  CreateEvent: 'Create Event',
  AnalyticsTab: 'Analytics',
  Analytics: 'Analytics',
  PendingReviews: 'Pending Reviews',
  FreeElectiveStudents: 'Free Elective Students',
  OrganizerEventDetails: 'Manage Event',
  CertificateTemplateEditor: 'Certificate Editor',
  CertificateTemplateLandscapeEditor: 'Certificate Editor',
  EventQr: 'Event QR',
  AttendanceList: 'Attendance List',
  Admin: 'User Roles',
  AdminDashboard: 'Admin Dashboard',
  AdminUsers: 'Manage Users',
  AdminCreatorRequests: 'Creator Requests',
  AdminPasswordPolicy: 'Security & Signup Policy',
  AdminEventCenter: 'Event Center',
  CertificateEditor: 'Certificate Editor',
  SupportInbox: 'Support Inbox',
  ProfileSettings: 'Profile & Settings',
  ProfileAccountDetails: 'Account Details',
  ProfileAbout: 'About',
  ContactSupport: 'Contact Support',
};

const formatRouteTitle = (routeName?: string) => {
  if (!routeName) return 'VeriTrack';
  return `${ROUTE_TITLES[routeName] ?? routeName} · VeriTrack`;
};

const AppNavigator: React.FC = () => {
  const { user, userProfile, isEmailVerified, loading, firestoreNotice, firestoreStatus, refreshProfile } = useAuth();
  const { colors } = useAppTheme();
  const { isWeb, width } = useResponsiveLayout();
  const [showLaunch, setShowLaunch] = useState(Platform.OS !== 'web');
  const [onboardingReady, setOnboardingReady] = useState(false);
  const [storedAccountMode, setStoredAccountMode] = useState<AccountMode | null>(null);
  const [storedCreatorRequestCode, setStoredCreatorRequestCode] = useState<string | null>(null);
  const [requireEmailVerification, setRequireEmailVerification] = useState(
    DEFAULT_SIGNUP_POLICY.requireEmailVerification
  );
  const [emailActionOobCode, setEmailActionOobCode] = useState<string | null>(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location?.search) {
      return null;
    }
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'verifyEmail' ? params.get('oobCode') : null;
  });
  const previousRoleRef = useRef<UserRole | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') {
      setShowLaunch(false);
      return undefined;
    }

    const timer = setTimeout(() => setShowLaunch(false), 1400);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    void (async () => {
      const result = await runSafely(
        () => Promise.all([
          getStoredAccountMode(),
          getStoredCreatorRequestCode(),
          getSignupPolicy().catch(() => DEFAULT_SIGNUP_POLICY),
        ]),
        'pre-auth-onboarding-load',
        () => showGenericErrorAlert()
      );

      if (!result) {
        setStoredAccountMode(null);
        setStoredCreatorRequestCode(null);
        setOnboardingReady(true);
        return;
      }

      const [accountMode, creatorRequestCode, policy] = result;
      setStoredAccountMode(accountMode);
      setStoredCreatorRequestCode(creatorRequestCode);
      setRequireEmailVerification(policy.requireEmailVerification);
      setOnboardingReady(true);
    })();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToSignupPolicy(
      (policy) => {
        setRequireEmailVerification(policy.requireEmailVerification);
      },
      () => {
        setRequireEmailVerification(DEFAULT_SIGNUP_POLICY.requireEmailVerification);
      }
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    const currentRole = userProfile?.role ?? null;
    const previousRole = previousRoleRef.current;

    if (
      previousRole
      && previousRole !== currentRole
      && previousRole === 'admin'
      && currentRole === 'organizer'
    ) {
      Alert.alert(
        'Role updated',
        'You are now an organizer. Admin-only screens have been closed for this session.'
      );
    } else if (
      previousRole
      && previousRole !== currentRole
      && (previousRole === 'admin' || previousRole === 'organizer')
      && currentRole === 'attendee'
    ) {
      Alert.alert(
        'Role updated',
        'You are now an attendee. Organizer and admin screens have been closed for this session.'
      );
    }

    previousRoleRef.current = currentRole;
  }, [userProfile?.role]);

  const isAttendee = userProfile?.role === 'attendee';
  const isAdmin = isAdminRole(userProfile?.role);
  // Keep pending applicants on the request-status screen until an admin
  // approves access. Approved requests also remain here briefly if an older
  // profile needs its admin role repaired. The locally stored request code is
  // a fallback for the brief period before Firestore delivers the profile
  // update that marks the request as pending.
  const hasAdminAccessRequest = (
    ((userProfile?.adminAccessRequestStatus === 'pending'
      || userProfile?.adminAccessRequestStatus === 'approved'
      || userProfile?.adminAccessRequestStatus === 'rejected')
      && Boolean(userProfile?.adminAccessRequestCode))
    || (userProfile?.accountMode === 'creator'
      && !isAdmin)
    || (storedAccountMode === 'creator' && Boolean(storedCreatorRequestCode))
  );
  const hasAdminAccessRequestToResolve = !isAdmin && hasAdminAccessRequest;
  const effectiveEmailVerified =
    isEmailVerified || !requireEmailVerification || userProfile?.emailVerified === true;
  const isSignedInWorkspace = Boolean(
    user && !hasAdminAccessRequestToResolve && (effectiveEmailVerified || hasAdminAccessRequest)
  );
  const useConstrainedWebShell = isWeb && isSignedInWorkspace && width > WEB_CONTENT_MAX_WIDTH;
  const signedInNavigatorKey = isAttendee ? 'attendee' : isAdmin ? 'admin' : 'organizer';
  const activeNavGroup = !user
    ? 'auth'
    : hasAdminAccessRequestToResolve
      ? 'creator-pending'
      : !effectiveEmailVerified && !hasAdminAccessRequest
        ? 'verify-email'
        : isAttendee
          ? 'attendee'
          : isAdmin
            ? 'admin'
            : 'organizer';
  const linking = useMemo<LinkingOptions<Record<string, object | undefined>> | undefined>(() => {
    if (Platform.OS !== 'web') {
      return undefined;
    }

    const screensByGroup: Record<string, Record<string, any>> = {
      auth: {
        UseMode: 'welcome',
        Login: 'login',
        SignUp: 'signup',
        CreatorRequest: 'creator-request',
        CreatorRequestStatus: 'creator-request-status',
      },
      'creator-pending': {
        CreatorRequestStatus: 'creator-request-status',
        CreatorRequest: 'creator-request',
      },
      'verify-email': {
        VerifyEmail: 'verify-email-pending',
      },
      attendee: {
        AttendeeTabs: {
          path: '',
          screens: {
            Dashboard: '',
            Events: 'events',
            Scan: 'scan',
            RemoteSubmissions: 'remote-submissions',
            Certificates: 'certificates',
            Profile: 'profile',
          },
        },
        EventDetails: 'events/:eventId',
        EventEvaluation: 'events/:eventId/evaluate',
        QRScanner: 'events/:eventId/scan',
        RemoteAttendance: 'events/:eventId/remote',
        ProfileSettings: 'settings',
        ProfileAccountDetails: 'settings/account',
        ProfileAbout: 'settings/about',
        ContactSupport: 'support',
      },
      organizer: {
        OrganizerTabs: {
          path: '',
          screens: {
            Events: '',
            CreateEventTab: 'create-event',
            AnalyticsTab: 'analytics',
            PendingReviews: 'reviews',
            FreeElectiveStudents: 'elective-students',
            Profile: 'profile',
          },
        },
        OrganizerDashboard: 'organizer',
        OrganizerEvents: 'organizer/events',
        CreateEvent: 'organizer/create-event',
        OrganizerEventDetails: 'organizer/events/:eventId',
        CertificateTemplateEditor: 'organizer/events/:eventId/certificate',
        CertificateTemplateLandscapeEditor: 'organizer/events/:eventId/certificate-preview',
        EventQr: 'organizer/events/:eventId/qr',
        AttendanceList: 'organizer/events/:eventId/attendance',
        Analytics: 'organizer/analytics',
        Admin: 'organizer/users',
        FreeElectiveStudents: 'organizer/elective-students',
        ProfileSettings: 'settings',
        ProfileAccountDetails: 'settings/account',
        ProfileAbout: 'settings/about',
        ContactSupport: 'support',
      },
      admin: {
        AdminDashboard: '',
        AdminUsers: 'admin/users',
        AdminCreatorRequests: 'admin/creator-requests',
        AdminPasswordPolicy: 'admin/policy',
        AdminEventCenter: 'admin/events',
        CertificateEditor: 'admin/certificates',
        SupportInbox: 'admin/support',
        CreateEvent: 'admin/create-event',
        OrganizerEventDetails: 'admin/events/:eventId',
        CertificateTemplateEditor: 'admin/events/:eventId/certificate',
        CertificateTemplateLandscapeEditor: 'admin/events/:eventId/certificate-preview',
        EventQr: 'admin/events/:eventId/qr',
        AttendanceList: 'admin/events/:eventId/attendance',
        Analytics: 'admin/analytics',
        FreeElectiveStudents: 'admin/elective-students',
        ProfileSettings: 'settings',
        ProfileAccountDetails: 'settings/account',
        ProfileAbout: 'settings/about',
        ContactSupport: 'support',
      },
    };

    return {
      prefixes: [typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'http://localhost:8081'],
      config: {
        screens: screensByGroup[activeNavGroup],
      },
    };
  }, [activeNavGroup]);

  if (showLaunch) {
    return <LaunchScreen />;
  }

  if (emailActionOobCode) {
    return (
      <EmailActionScreen
        oobCode={emailActionOobCode}
        onDone={() => {
          if (typeof window !== 'undefined' && window.history?.replaceState) {
            window.history.replaceState({}, '', '/');
          }
          setEmailActionOobCode(null);
        }}
      />
    );
  }

  if (loading || !onboardingReady) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (user && !userProfile) {
    if (firestoreStatus === 'degraded') {
      return (
        <View style={styles.connectionError}>
          <MaterialCommunityIcons name="cloud-alert-outline" size={44} color="#B45309" />
          <Text style={[styles.connectionErrorTitle, { color: colors.text }]}>Unable to load your profile</Text>
          <Text style={[styles.connectionErrorMessage, { color: colors.text }]}>Firestore is offline or taking too long to respond. The app will keep trying to reconnect.</Text>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
            onPress={() => { void refreshProfile().catch(() => undefined); }}
          >
            <Text style={styles.retryButtonText}>Retry now</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const authInitialRouteName: keyof AuthStackParamList =
    storedAccountMode === 'creator'
      ? (storedCreatorRequestCode ? 'CreatorRequestStatus' : 'CreatorRequest')
      : 'Login';

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {firestoreNotice ? (
        <View style={[styles.firestoreBanner, firestoreStatus === 'degraded' ? styles.firestoreBannerWarning : null]}>
          <MaterialCommunityIcons name="cloud-alert-outline" size={18} color="#92400E" />
          <Text style={styles.firestoreBannerText}>{firestoreNotice}</Text>
        </View>
      ) : null}
      <View
        style={[
          styles.navigationFrame,
          useConstrainedWebShell && {
            maxWidth: WEB_CONTENT_MAX_WIDTH,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: colors.border,
          },
        ]}
      >
      <NavigationContainer
        key={activeNavGroup}
        linking={linking}
        documentTitle={{
          formatter: (options, route) => options?.title ? `${options.title} · VeriTrack` : formatRouteTitle(route?.name),
        }}
      >
        {!user ? (
          <AuthStack.Navigator initialRouteName={authInitialRouteName} screenOptions={{ headerShown: false, freezeOnBlur: true }}>
            <AuthStack.Screen name="UseMode" component={UseModeScreen} />
            <AuthStack.Screen name="Login" component={LoginScreen} />
            <AuthStack.Screen name="SignUp" component={SignUpScreen} />
            <AuthStack.Screen name="CreatorRequest" component={CreatorRequestScreen} />
            <AuthStack.Screen name="CreatorRequestStatus" component={CreatorRequestStatusScreen} />
          </AuthStack.Navigator>
        ) : hasAdminAccessRequestToResolve ? (
          <AuthStack.Navigator screenOptions={{ headerShown: false, freezeOnBlur: true }}>
            <AuthStack.Screen name="CreatorRequestStatus" component={CreatorRequestStatusScreen} />
            <AuthStack.Screen name="CreatorRequest" component={CreatorRequestScreen} />
          </AuthStack.Navigator>
        ) : !effectiveEmailVerified && !hasAdminAccessRequest ? (
          <AuthStack.Navigator screenOptions={{ headerShown: false, freezeOnBlur: true }}>
            <AuthStack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
          </AuthStack.Navigator>
        ) : isAttendee ? (
          <AttendeeNavigator key={signedInNavigatorKey} />
        ) : isAdmin ? (
          <AdminNavigator key={signedInNavigatorKey} />
        ) : (
          <OrganizerNavigator key={signedInNavigatorKey} />
        )}
      </NavigationContainer>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  navigationFrame: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectionError: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 14,
  },
  connectionErrorTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  connectionErrorMessage: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    opacity: 0.78,
  },
  retryButton: {
    marginTop: 6,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  firestoreBanner: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    maxWidth: 960,
    alignSelf: 'center',
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    marginTop: 12,
  },
  firestoreBannerWarning: {
    backgroundColor: '#FEF3C7',
  },
  firestoreBannerText: {
    flex: 1,
    color: '#92400E',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
});

export default AppNavigator;

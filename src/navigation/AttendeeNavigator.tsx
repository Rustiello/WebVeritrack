import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { AttendeeTabParamList, AttendeeStackParamList } from '../models/types';
import DashboardScreen from '../screens/attendee/DashboardScreen';
import EventListScreen from '../screens/attendee/EventListScreen';
import ScanHubScreen from '../screens/attendee/ScanHubScreen';
import CertificateVaultScreen from '../screens/attendee/CertificateVaultScreen';
import EventDetailsScreen from '../screens/attendee/EventDetailsScreen';
import ProfileSettingsScreen from '../screens/attendee/ProfileSettingsScreen';
import ProfileAccountDetailsScreen from '../screens/attendee/ProfileAccountDetailsScreen';
import ProfileAboutScreen from '../screens/attendee/ProfileAboutScreen';
import ContactSupportScreen from '../screens/shared/ContactSupportScreen';
import QRScannerScreen from '../screens/attendee/QRScannerScreen';
import EventEvaluationScreen from '../screens/attendee/EventEvaluationScreen';
import RemoteAttendanceScreen from '../screens/attendee/RemoteAttendanceScreen';
import RemoteSubmissionsScreen from '../screens/attendee/RemoteSubmissionsScreen';
import ResponsiveTabBar from '../components/ResponsiveTabBar';
import { useAppTheme } from '../context/ThemeContext';
import { useResponsiveLayout } from '../utils/responsive';

const Tab = createBottomTabNavigator<AttendeeTabParamList>();
const Stack = createNativeStackNavigator<AttendeeStackParamList>();

const AttendeeTabs: React.FC = () => {
  const { colors } = useAppTheme();
  const { isCompact, isWide } = useResponsiveLayout();

  return (
    <Tab.Navigator
      tabBar={(tabBarProps) => <ResponsiveTabBar {...tabBarProps} />}
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSoft,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingBottom: 10,
          paddingTop: 8,
          height: 74,
          paddingHorizontal: isWide ? 24 : 4,
        },
        tabBarItemStyle: {
          minWidth: 0,
        },
        tabBarLabelStyle: {
          fontSize: isCompact ? 11 : 12,
          fontWeight: '700',
        },
      }}
    >
    <Tab.Screen
      name="Dashboard"
      component={DashboardScreen}
      options={{
        tabBarIcon: ({ color }) => <MaterialCommunityIcons name="view-dashboard-outline" size={22} color={color} />,
        tabBarLabel: 'Dashboard',
      }}
    />
    <Tab.Screen
      name="Events"
      component={EventListScreen}
      options={{
        tabBarIcon: ({ color }) => <MaterialCommunityIcons name="calendar-month-outline" size={22} color={color} />,
        tabBarLabel: 'Events',
      }}
    />
    <Tab.Screen
      name="Scan"
      component={ScanHubScreen}
      options={{
        tabBarIcon: ({ color }) => <MaterialCommunityIcons name="qrcode-scan" size={22} color={color} />,
        tabBarLabel: 'Scan',
      }}
    />
    <Tab.Screen
      name="RemoteSubmissions"
      component={RemoteSubmissionsScreen}
      options={{
        tabBarIcon: ({ color }) => <MaterialCommunityIcons name="clipboard-text-clock-outline" size={22} color={color} />,
        tabBarLabel: 'Remote',
      }}
    />
    <Tab.Screen
      name="Certificates"
      component={CertificateVaultScreen}
      options={{
        tabBarIcon: ({ color }) => <MaterialCommunityIcons name="file-certificate-outline" size={22} color={color} />,
        tabBarLabel: 'Certificates',
      }}
    />
    <Tab.Screen
      name="Profile"
      component={ProfileSettingsScreen}
      options={{
        tabBarIcon: ({ color }) => <MaterialCommunityIcons name="account-circle-outline" size={22} color={color} />,
        tabBarLabel: 'Profile',
      }}
    />
    </Tab.Navigator>
  );
};

const AttendeeNavigator: React.FC = () => (
  <Stack.Navigator screenOptions={{ headerShown: false, freezeOnBlur: true }}>
    <Stack.Screen name="AttendeeTabs" component={AttendeeTabs} />
    <Stack.Screen name="EventDetails" component={EventDetailsScreen} />
    <Stack.Screen name="EventEvaluation" component={EventEvaluationScreen} />
    <Stack.Screen name="QRScanner" component={QRScannerScreen} />
    <Stack.Screen name="RemoteAttendance" component={RemoteAttendanceScreen} />
    <Stack.Screen name="ProfileSettings" component={ProfileSettingsScreen} />
    <Stack.Screen name="ProfileAccountDetails" component={ProfileAccountDetailsScreen} />
    <Stack.Screen name="ProfileAbout" component={ProfileAboutScreen} />
    <Stack.Screen name="ContactSupport" component={ContactSupportScreen} />
  </Stack.Navigator>
);

export default AttendeeNavigator;

import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import AnalyticsScreen from '../screens/organizer/AnalyticsScreen';
import CreateEventScreen from '../screens/organizer/CreateEventScreen';
import CertificateTemplateEditorScreen from '../screens/organizer/CertificateTemplateEditorScreen';
import { OrganizerStackParamList, OrganizerTabParamList } from '../models/types';
import OrganizerDashboardScreen from '../screens/organizer/OrganizerDashboardScreen';
import OrganizerEventsScreen from '../screens/organizer/OrganizerEventsScreen';
import EventQrScreen from '../screens/organizer/EventQrScreen';
import OrganizerEventDetailsScreen from '../screens/organizer/OrganizerEventDetailsScreen';
import AttendanceListScreen from '../screens/organizer/AttendanceListScreen';
import AdminScreen from '../screens/organizer/AdminScreen';
import PendingRemoteReviewsScreen from '../screens/organizer/PendingRemoteReviewsScreen';
import FreeElectiveStudentsScreen from '../screens/organizer/FreeElectiveStudentsScreen';
import ProfileSettingsScreen from '../screens/organizer/ProfileSettingsScreen';
import ProfileAccountDetailsScreen from '../screens/organizer/ProfileAccountDetailsScreen';
import ProfileAboutScreen from '../screens/organizer/ProfileAboutScreen';
import ContactSupportScreen from '../screens/shared/ContactSupportScreen';
import ResponsiveTabBar from '../components/ResponsiveTabBar';
import { useAppTheme } from '../context/ThemeContext';
import { useResponsiveLayout } from '../utils/responsive';

const Tab = createBottomTabNavigator<OrganizerTabParamList>();
const Stack = createNativeStackNavigator<OrganizerStackParamList>();

const OrganizerTabs: React.FC = () => {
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
        name="Events"
        component={OrganizerDashboardScreen}
        options={{
          tabBarLabel: 'Events',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="calendar-month-outline" size={22} color={color} />,
        }}
      />
      <Tab.Screen
        name="CreateEventTab"
        component={CreateEventScreen}
        options={{
          tabBarLabel: 'Create',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="calendar-plus" size={22} color={color} />,
        }}
      />
      <Tab.Screen
        name="AnalyticsTab"
        component={AnalyticsScreen}
        options={{
          tabBarLabel: 'Analytics',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="chart-bar" size={22} color={color} />,
        }}
      />
      <Tab.Screen
        name="PendingReviews"
        component={PendingRemoteReviewsScreen}
        options={{
          tabBarLabel: 'Reviews',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="clipboard-alert-outline" size={22} color={color} />,
        }}
      />
      <Tab.Screen
        name="FreeElectiveStudents"
        component={FreeElectiveStudentsScreen}
        options={{
          tabBarLabel: 'Elective',
          tabBarAccessibilityLabel: 'Free Elective Students',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="account-school-outline" size={22} color={color} />,
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileSettingsScreen}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color }) => <MaterialCommunityIcons name="account-circle-outline" size={22} color={color} />,
        }}
      />
    </Tab.Navigator>
  );
};

const OrganizerNavigator: React.FC = () => (
  <Stack.Navigator screenOptions={{ headerShown: false, freezeOnBlur: true }}>
    <Stack.Screen name="OrganizerTabs" component={OrganizerTabs} />
    <Stack.Screen name="OrganizerDashboard" component={OrganizerDashboardScreen} />
    <Stack.Screen name="OrganizerEvents" component={OrganizerEventsScreen} />
    <Stack.Screen name="CreateEvent" component={CreateEventScreen} />
    <Stack.Screen name="OrganizerEventDetails" component={OrganizerEventDetailsScreen} />
    <Stack.Screen name="CertificateTemplateEditor" component={CertificateTemplateEditorScreen} />
    <Stack.Screen
      name="CertificateTemplateLandscapeEditor"
      component={CertificateTemplateEditorScreen}
      options={{ presentation: 'modal' }}
    />
    <Stack.Screen name="EventQr" component={EventQrScreen} options={{ presentation: 'modal' }} />
    <Stack.Screen name="AttendanceList" component={AttendanceListScreen} />
    <Stack.Screen name="Analytics" component={AnalyticsScreen} />
    <Stack.Screen name="Admin" component={AdminScreen} />
    <Stack.Screen name="FreeElectiveStudents" component={FreeElectiveStudentsScreen} />
    <Stack.Screen name="ProfileSettings" component={ProfileSettingsScreen} />
    <Stack.Screen name="ProfileAccountDetails" component={ProfileAccountDetailsScreen} />
    <Stack.Screen name="ProfileAbout" component={ProfileAboutScreen} />
    <Stack.Screen name="ContactSupport" component={ContactSupportScreen} />
  </Stack.Navigator>
);

export default OrganizerNavigator;

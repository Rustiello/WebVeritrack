import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { AdminStackParamList } from '../models/types';
import AdminUsersScreen from '../screens/admin/AdminUsersScreen';
import AnalyticsScreen from '../screens/admin/AnalyticsScreen';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import AdminEventCenterScreen from '../screens/admin/AdminEventCenterScreen';
import AdminCreatorRequestsScreen from '../screens/admin/AdminCreatorRequestsScreen';
import FreeElectiveStudentsScreen from '../screens/admin/FreeElectiveStudentsScreen';
import CertificateTemplateEditorScreen from '../screens/admin/CertificateTemplateEditorScreen';
import CertificateEditorScreen from '../screens/organizer/CertificateEditorTabScreen';
import CreateEventScreen from '../screens/admin/CreateEventScreen';
import PasswordPolicyScreen from '../screens/admin/PasswordPolicyScreen';
import AttendanceListScreen from '../screens/organizer/AttendanceListScreen';
import EventQrScreen from '../screens/organizer/EventQrScreen';
import OrganizerEventDetailsScreen from '../screens/organizer/OrganizerEventDetailsScreen';
import ProfileSettingsScreen from '../screens/admin/ProfileSettingsScreen';
import ProfileAccountDetailsScreen from '../screens/admin/ProfileAccountDetailsScreen';
import ProfileAboutScreen from '../screens/admin/ProfileAboutScreen';
import ContactSupportScreen from '../screens/shared/ContactSupportScreen';
import SupportInboxScreen from '../screens/admin/SupportInboxScreen';

const Stack = createNativeStackNavigator<AdminStackParamList>();

const AdminNavigator: React.FC = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, freezeOnBlur: true }}>
      <Stack.Screen name="AdminDashboard" component={AdminDashboardScreen} />
      <Stack.Screen name="AdminUsers" component={AdminUsersScreen} />
      <Stack.Screen name="AdminCreatorRequests" component={AdminCreatorRequestsScreen} />
      <Stack.Screen name="AdminPasswordPolicy" component={PasswordPolicyScreen} />
      <Stack.Screen name="AdminEventCenter" component={AdminEventCenterScreen} />
      <Stack.Screen name="CertificateEditor" component={CertificateEditorScreen} />
      <Stack.Screen name="SupportInbox" component={SupportInboxScreen} />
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
      <Stack.Screen name="FreeElectiveStudents" component={FreeElectiveStudentsScreen} />
      <Stack.Screen name="ProfileSettings" component={ProfileSettingsScreen} />
      <Stack.Screen name="ProfileAccountDetails" component={ProfileAccountDetailsScreen} />
      <Stack.Screen name="ProfileAbout" component={ProfileAboutScreen} />
      <Stack.Screen name="ContactSupport" component={ContactSupportScreen} />
    </Stack.Navigator>
  );
};

export default AdminNavigator;

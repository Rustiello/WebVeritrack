import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { useAuth } from '../context/AuthContext';
import { isAdminRole, UserRole } from '../models/types';

type AccessMode = 'organizer' | 'admin';

export const useOrganizerAccess = (mode: AccessMode = 'organizer') => {
  const navigation = useNavigation<any>();
  const { userProfile } = useAuth();
  const previousRoleRef = useRef<UserRole | null>(null);

  const isAllowed =
    mode === 'admin'
      ? isAdminRole(userProfile?.role)
      : userProfile?.role === 'organizer' || isAdminRole(userProfile?.role);

  useEffect(() => {
    const previousRole = previousRoleRef.current;
    const wasDemotedToAttendee =
      previousRole != null
      && previousRole !== userProfile?.role
      && (previousRole === 'admin' || previousRole === 'organizer')
      && userProfile?.role === 'attendee';
    const wasDemotedFromAdminToOrganizer =
      mode === 'admin'
      && previousRole === 'admin'
      && userProfile?.role === 'organizer';

    if (userProfile?.role === 'attendee' && !wasDemotedToAttendee) {
      Alert.alert('Access denied', 'This area is only available to organizers and admins.');
    } else if (mode === 'admin' && userProfile?.role === 'organizer' && !wasDemotedFromAdminToOrganizer) {
      Alert.alert('Admin only', 'Only admins can manage user roles.');
    }

    if (!isAllowed) {
      const parent = navigation.getParent?.();

      if (parent) {
        parent.reset({
          index: 0,
          routes: [
            {
              name: 'AttendeeTabs',
              state: {
                index: 0,
                routes: [{ name: 'Dashboard' }],
              },
            },
          ],
        });
        return;
      }

      if (mode === 'admin' && userProfile?.role === 'organizer') {
        navigation.reset({
          index: 0,
          routes: [{ name: 'OrganizerTabs' }],
        });
      }
    }

    previousRoleRef.current = userProfile?.role ?? null;
  }, [isAllowed, mode, navigation, userProfile?.role]);

  return isAllowed;
};

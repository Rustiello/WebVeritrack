import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { DEVELOPER_EMAIL, isAdminRole, UserRole, VeriTrackUser } from '../../models/types';
import {
  deleteUserAndOwnedData,
  getAllUsers,
  reviewOrganizerAccessRequest,
  setUserRole,
} from '../../services/authService';
import { checkDailyLimit } from '../../services/firebaseQuotaService';
import { removeAttendeeFromFreeElective } from '../../services/freeElectiveMasterListService';

const AdminScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { userProfile, refreshProfile } = useAuth();
  const hasAccess = useOrganizerAccess('admin');
  const navigation = useNavigation();
  const scrollViewRef = useRef<ScrollView | null>(null);
  const scrollOffsetRef = useRef(0);
  const [users, setUsers] = useState<VeriTrackUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [closingForRoleChange, setClosingForRoleChange] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [requestFilter, setRequestFilter] = useState<'all' | 'organizerRequests' | 'freeElective'>('all');
  const isExpectedAccessChangeError = (error: unknown) =>
    error instanceof Error && error.message === 'Your admin access changed, so the user list was closed.';

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: spacing['3xl'] },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
    hero: {
      backgroundColor: colors.secondary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
      marginBottom: spacing.lg,
    },
    body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    heading: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subheading: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.md,
    },
    backButtonText: { ...typography.label, color: '#fff' },
    list: { gap: spacing.lg },
    searchCard: { gap: spacing.sm },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    searchInput: {
      ...typography.body,
      flex: 1,
      minWidth: 0,
      fontSize: 16,
      color: colors.text,
      paddingVertical: 0,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    filterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    filterChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    filterChipText: {
      ...typography.label,
      color: colors.textMuted,
    },
    filterChipTextActive: {
      color: colors.primary,
    },
    searchHint: { ...typography.caption, color: colors.textMuted },
    sectionBlock: { gap: spacing.md },
    sectionTitle: { ...typography.sectionTitle },
    userCard: { gap: spacing.md },
    userPressable: { gap: spacing.md },
    userHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
    userNameWrap: { flex: 1, gap: spacing.xs },
    userName: { ...typography.bodyStrong },
    expandedDetails: { gap: spacing.xs },
    expandedMeta: { ...typography.caption, color: colors.textMuted },
    requestMeta: { ...typography.caption, color: colors.secondary, fontWeight: '700' },
    roleBadge: {
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      alignSelf: 'flex-start',
    },
    roleText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
    actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    actionButtonText: { ...typography.label, color: colors.text },
    actionButtonDisabled: { opacity: 0.55 },
    errorCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.error,
      padding: spacing.xl,
      gap: spacing.sm,
    },
    errorTitle: { ...typography.bodyStrong, color: colors.error },
    errorCopy: { ...typography.body },
    emptyCard: { gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body },
  });

  const loadUsers = useCallback(async () => {
    const allUsers = await getAllUsers();
    setUsers(allUsers);
  }, []);

  useEffect(() => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        setLoadError(null);
        await loadUsers();
      } catch (error) {
        if (closingForRoleChange) {
          return;
        }
        if (isExpectedAccessChangeError(error)) {
          setLoadError(null);
          return;
        }
        console.error(error);
        const message = error instanceof Error ? error.message : 'Please try again in a moment.';
        setLoadError(message);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [hasAccess, loadUsers]);

  const handleRefresh = useCallback(async () => {
    try {
      setRefreshing(true);
      setLoadError(null);
      const quota = await checkDailyLimit('admin_user_search', 10);
      if (!quota.allowed) {
        setLoadError('Daily admin user search limit reached. Please try again after the Firebase daily quota resets.');
        return;
      }
      await loadUsers();
      await refreshProfile();
    } catch (error) {
      if (closingForRoleChange) {
        return;
      }
      if (isExpectedAccessChangeError(error)) {
        setLoadError(null);
        return;
      }
      console.error(error);
      const message = error instanceof Error ? error.message : 'Please try again in a moment.';
      setLoadError(message);
    } finally {
      setRefreshing(false);
    }
  }, [loadUsers, refreshProfile]);

  const handleRoleChange = async (uid: string, role: UserRole) => {
    if (uid === userProfile?.uid && !isAdminRole(role)) {
      Alert.alert(
        'Role change blocked',
        'For account safety, an admin cannot remove their own admin access. Ask another admin to change your role.'
      );
      return;
    }

    try {
      setUpdatingUid(uid);
      await setUserRole(uid, role);
      const updatedUser = users.find((user) => user.uid === uid);
      const isSelfUpdate = uid === userProfile?.uid;
      const losesAdminAccess = isSelfUpdate && !isAdminRole(role);

      if (losesAdminAccess) {
        setClosingForRoleChange(true);
      }

      if (isSelfUpdate) {
        await refreshProfile();
      } else {
        await loadUsers();
      }

      const roleLabel = `${role.charAt(0).toUpperCase()}${role.slice(1)}`;
      const courseLabel = updatedUser?.course?.trim() || 'Not set';
      const successMessage = role === 'organizer'
        ? isSelfUpdate
          ? `You are now an ${roleLabel}. Your department organizer is ${courseLabel}.`
          : `This user is now an ${roleLabel}. Their department organizer is ${courseLabel}.`
        : isSelfUpdate
          ? `You are now a ${roleLabel}.`
          : `This user is now a ${roleLabel}.`;
      if (!losesAdminAccess) {
        Alert.alert('Role updated', successMessage);
      }
    } catch (error) {
      console.error(error);
      setClosingForRoleChange(false);
      Alert.alert('Update failed', 'We could not change that user role right now.');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleDeleteUser = async (uid: string) => {
    if (uid === userProfile?.uid) {
      Alert.alert('Action blocked', 'Delete another account from admin controls. Do not delete the account currently in use.');
      return;
    }

    const deleteUser = async () => {
      try {
        setUpdatingUid(uid);
        await deleteUserAndOwnedData(uid);
        await loadUsers();
        Alert.alert('User deleted', 'The account was removed from Firebase Authentication and its related app data was deleted.');
      } catch (error) {
        console.error(error);
        Alert.alert(
          'Delete failed',
          error instanceof Error && error.message.trim()
            ? error.message
            : 'We could not delete that user right now.'
        );
      } finally {
        setUpdatingUid(null);
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm('Delete user\n\nThis will permanently delete the user from Firebase Authentication and remove their related app data, including attendance, responses, certificates, and events they own.')) {
        void deleteUser();
      }
      return;
    }

    Alert.alert('Delete user', 'This will permanently delete the user from Firebase Authentication and remove their related app data, including attendance, responses, certificates, and events they own.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void deleteUser(),
      },
    ]);
  };

  const handleOrganizerRequestReview = async (uid: string, status: 'approved' | 'rejected') => {
    try {
      setUpdatingUid(uid);
      await reviewOrganizerAccessRequest(uid, status);
      await loadUsers();
      Alert.alert(
        status === 'approved' ? 'Organizer access approved' : 'Organizer access rejected',
        status === 'approved'
          ? 'This attendee has been promoted to organizer.'
          : 'The organizer access request has been rejected.'
      );
    } catch (error) {
      console.error(error);
      Alert.alert(
        'Update failed',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'We could not review that organizer access request right now.'
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleRemoveFreeElectiveStudent = (targetUser: VeriTrackUser) => {
    const executeRemoval = async () => {
      if (!userProfile?.uid) {
        return;
      }

      try {
        setUpdatingUid(targetUser.uid);
        await removeAttendeeFromFreeElective({
          uid: targetUser.uid,
          email: targetUser.email,
          updatedBy: userProfile.uid,
          updatedByName: userProfile.displayName || userProfile.email || 'Admin',
        });
        await loadUsers();
        Alert.alert(
          'Removed from Free Elective',
          `${targetUser.displayName || targetUser.email} is no longer marked as a Free Elective student.`
        );
      } catch (error) {
        console.error(error);
        Alert.alert(
          'Update failed',
          error instanceof Error && error.message.trim()
            ? error.message
            : 'We could not remove this student from Free Elective right now.'
        );
      } finally {
        setUpdatingUid(null);
      }
    };

    const label = targetUser.displayName || targetUser.email || 'this student';
    const message = `Remove ${label} as a Free Elective student? This clears their Free Elective section and removes their email from the CSV master list.`;

    if (Platform.OS === 'web') {
      if (window.confirm(`Remove Free Elective status\n\n${message}`)) {
        void executeRemoval();
      }
      return;
    }

    Alert.alert('Remove Free Elective status', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => void executeRemoval(),
      },
    ]);
  };

  const handleToggleExpandedUser = (userId: string) => {
    setExpandedUserId((current) => {
      const nextExpandedUserId = current === userId ? null : userId;

      if (nextExpandedUserId) {
        requestAnimationFrame(() => {
          scrollViewRef.current?.scrollTo({
            y: Math.max(scrollOffsetRef.current + spacing.xl, 0),
            animated: true,
          });
        });
      }

      return nextExpandedUserId;
    });
  };

  const isFreeElectiveStudent = (user: VeriTrackUser) =>
    (user.role === 'attendee' || !user.role)
    && user.freeElectiveVerificationStatus === 'approved';

  const filteredUsers = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return users.filter((user) => {
      const matchesQuery = !normalizedQuery || [
        user.displayName,
        user.email,
        user.course,
        user.department,
        user.freeElectiveSection,
        user.freeElectiveYear,
        user.section,
      ].some((value) => value?.toLowerCase().includes(normalizedQuery));

      const matchesRequestFilter = requestFilter === 'all'
        || (requestFilter === 'organizerRequests'
          && user.role === 'attendee'
          && user.requestedOrganizerAccess
          && user.organizerRequestStatus === 'pending')
        || (requestFilter === 'freeElective' && isFreeElectiveStudent(user));

      return matchesQuery && matchesRequestFilter;
    });
  }, [requestFilter, searchQuery, users]);

  const pendingOrganizerRequestCount = useMemo(
    () => users.filter((user) => user.role === 'attendee' && user.requestedOrganizerAccess && user.organizerRequestStatus === 'pending').length,
    [users]
  );

  const freeElectiveStudentCount = useMemo(
    () => users.filter(isFreeElectiveStudent).length,
    [users]
  );

  const groupedUsers = {
    admins: filteredUsers.filter((user) => isAdminRole(user.role)),
    organizers: filteredUsers.filter((user) => user.role === 'organizer'),
    attendees: filteredUsers.filter((user) => user.role === 'attendee' || !user.role),
  };

  if (!hasAccess || loading || closingForRoleChange) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      ref={scrollViewRef}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={colors.primary} />}
      onScroll={(scrollEvent) => {
        scrollOffsetRef.current = scrollEvent.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}
    >
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Admin Controls</Text>
        <Text style={styles.heading}>Manage user roles</Text>
        <Text style={styles.subheading}>Admins are grouped first, organizers next, and attendees last so role changes stay easy to audit.</Text>
      </View>

      <View style={styles.body}>
        <View style={styles.list}>
          <Card style={styles.searchCard}>
            <View style={styles.searchWrap}>
              <MaterialCommunityIcons name="magnify" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search by name, email, course, department, or section"
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {searchQuery.trim() ? (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <MaterialCommunityIcons name="close-circle-outline" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.filterRow}>
              <TouchableOpacity
                style={[styles.filterChip, requestFilter === 'all' && styles.filterChipActive]}
                onPress={() => setRequestFilter('all')}
              >
                <MaterialCommunityIcons
                  name="account-group-outline"
                  size={16}
                  color={requestFilter === 'all' ? colors.primary : colors.textMuted}
                />
                <Text style={[styles.filterChipText, requestFilter === 'all' && styles.filterChipTextActive]}>
                  All users
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, requestFilter === 'organizerRequests' && styles.filterChipActive]}
                onPress={() => setRequestFilter('organizerRequests')}
              >
                <MaterialCommunityIcons
                  name="account-arrow-up-outline"
                  size={16}
                  color={requestFilter === 'organizerRequests' ? colors.primary : colors.textMuted}
                />
                <Text style={[styles.filterChipText, requestFilter === 'organizerRequests' && styles.filterChipTextActive]}>
                  Organizer requests ({pendingOrganizerRequestCount})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.filterChip, requestFilter === 'freeElective' && styles.filterChipActive]}
                onPress={() => setRequestFilter('freeElective')}
              >
                <MaterialCommunityIcons
                  name="school-outline"
                  size={16}
                  color={requestFilter === 'freeElective' ? colors.primary : colors.textMuted}
                />
                <Text style={[styles.filterChipText, requestFilter === 'freeElective' && styles.filterChipTextActive]}>
                  Free Elective students ({freeElectiveStudentCount})
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.searchHint}>Use search to quickly find the account you want to promote or manage.</Text>
          </Card>

          {loadError ? (
            <Card style={styles.errorCard}>
              <Text style={styles.errorTitle}>Unable to load users</Text>
              <Text style={styles.errorCopy}>{loadError}</Text>
            </Card>
          ) : null}

          {users.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No users found</Text>
              <Text style={styles.emptyCopy}>Registered accounts will appear here once users sign up.</Text>
            </Card>
          ) : filteredUsers.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {requestFilter === 'organizerRequests'
                  ? 'No organizer requests found'
                  : requestFilter === 'freeElective'
                    ? 'No Free Elective students found'
                    : 'No matching users'}
              </Text>
              <Text style={styles.emptyCopy}>
                {requestFilter === 'organizerRequests'
                  ? 'No attendee accounts currently have a pending organizer access request.'
                  : requestFilter === 'freeElective'
                    ? 'No student accounts currently match the uploaded Free Elective CSV master list.'
                    : 'Try a different name, email, course, department, or section.'}
              </Text>
            </Card>
          ) : (
            ([
              ['Admins', groupedUsers.admins],
              ['Organizers', groupedUsers.organizers],
              ['Attendees', groupedUsers.attendees],
            ] as const)
              .filter(([, items]) => requestFilter === 'all' || items.length > 0)
              .map(([title, items]) => (
              <View key={title} style={styles.sectionBlock}>
                <Text style={styles.sectionTitle}>{title}</Text>
                {items.length === 0 ? (
                  <Card style={styles.emptyCard}>
                    <Text style={styles.emptyTitle}>No users in this group</Text>
                    <Text style={styles.emptyCopy}>Accounts will appear here when their role matches this section.</Text>
                  </Card>
                ) : (
                  items.map((user) => {
                    const isCurrentUser = user.uid === userProfile?.uid;
                    const isUpdating = updatingUid === user.uid;
                    const isAdmin = isAdminRole(user.role);
                    const isExpanded = expandedUserId === user.uid;
                    const hasPendingOrganizerRequest = user.requestedOrganizerAccess && user.organizerRequestStatus === 'pending';

                    return (
                      <View key={user.uid}>
                        <Card style={styles.userCard}>
                          <TouchableOpacity
                            style={styles.userPressable}
                            activeOpacity={0.85}
                            onPress={() => handleToggleExpandedUser(user.uid)}
                          >
                          <View style={styles.userHeader}>
                            <View style={styles.userNameWrap}>
                              <Text style={styles.userName}>
                                {user.displayName || 'Unnamed user'}
                                {isCurrentUser ? ' (You)' : ''}
                              </Text>
                            </View>
                            <View style={styles.roleBadge}>
                              <Text style={styles.roleText}>
                                {user.role ? user.role.toUpperCase() : user.emailVerified === false ? 'PENDING' : 'UNASSIGNED'}
                              </Text>
                            </View>
                          </View>

                        </TouchableOpacity>

                        {isExpanded ? (
                          <>
                            <View style={styles.expandedDetails}>
                              <Text style={styles.expandedMeta}>Email: {user.email || 'Not set'}</Text>
                              <Text style={styles.expandedMeta}>Department: {user.department?.trim() || 'Not set'}</Text>
                              <Text style={styles.expandedMeta}>Course: {user.course?.trim() || 'Not set'}</Text>
                              {user.freeElectiveVerificationStatus === 'approved' ? (
                                <Text style={styles.expandedMeta}>
                                  Free Elective: {[user.freeElectiveYear || user.year, user.freeElectiveSection].filter(Boolean).join(' • ') || 'Verified'}
                                </Text>
                              ) : null}
                              {user.organizerRequestStatus && user.organizerRequestStatus !== 'none' ? (
                                <Text style={styles.requestMeta}>
                                  Organizer request: {user.organizerRequestStatus}
                                  {user.creatorRequestedAt ? ` • ${user.creatorRequestedAt.toLocaleString()}` : ''}
                                </Text>
                              ) : null}
                            </View>
                            <View style={styles.actionRow}>
                              {hasPendingOrganizerRequest ? (
                                <>
                                  <TouchableOpacity
                                    style={[styles.actionButton, isUpdating && styles.actionButtonDisabled]}
                                    onPress={() => void handleOrganizerRequestReview(user.uid, 'approved')}
                                    disabled={isUpdating}
                                  >
                                    <MaterialCommunityIcons name="account-check-outline" size={18} color={colors.primary} />
                                    <Text style={styles.actionButtonText}>{isUpdating ? 'Updating...' : 'Approve Request'}</Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[styles.actionButton, isUpdating && styles.actionButtonDisabled]}
                                    onPress={() => void handleOrganizerRequestReview(user.uid, 'rejected')}
                                    disabled={isUpdating}
                                  >
                                    <MaterialCommunityIcons name="account-remove-outline" size={18} color={colors.error} />
                                    <Text style={styles.actionButtonText}>Reject Request</Text>
                                  </TouchableOpacity>
                                </>
                              ) : null}

                              {isFreeElectiveStudent(user) ? (
                                <TouchableOpacity
                                  style={[styles.actionButton, isUpdating && styles.actionButtonDisabled]}
                                  onPress={() => handleRemoveFreeElectiveStudent(user)}
                                  disabled={isUpdating}
                                >
                                  <MaterialCommunityIcons name="account-minus-outline" size={18} color={colors.warning} />
                                  <Text style={styles.actionButtonText}>
                                    {isUpdating ? 'Updating...' : 'Remove Free Elective'}
                                  </Text>
                                </TouchableOpacity>
                              ) : null}

                              <TouchableOpacity
                                style={[styles.actionButton, (isAdmin || isUpdating) && styles.actionButtonDisabled]}
                                onPress={() => void handleRoleChange(user.uid, 'admin')}
                                disabled={isAdmin || isUpdating}
                              >
                                <MaterialCommunityIcons name="shield-crown-outline" size={18} color={colors.accent} />
                                <Text style={styles.actionButtonText}>{isUpdating && !isAdmin ? 'Updating...' : 'Make Admin'}</Text>
                              </TouchableOpacity>

                              {user.email.trim().toLowerCase() === DEVELOPER_EMAIL ? (
                                <TouchableOpacity
                                  style={[styles.actionButton, (user.role === 'dev' || isUpdating) && styles.actionButtonDisabled]}
                                  onPress={() => void handleRoleChange(user.uid, 'dev')}
                                  disabled={user.role === 'dev' || isUpdating}
                                >
                                  <MaterialCommunityIcons name="code-tags" size={18} color={colors.secondary} />
                                  <Text style={styles.actionButtonText}>Make Dev</Text>
                                </TouchableOpacity>
                              ) : null}

                              <TouchableOpacity
                                style={[styles.actionButton, (isCurrentUser || user.role === 'organizer' || isUpdating) && styles.actionButtonDisabled]}
                                onPress={() => void handleRoleChange(user.uid, 'organizer')}
                                disabled={isCurrentUser || user.role === 'organizer' || isUpdating}
                              >
                                <MaterialCommunityIcons name="account-tie-outline" size={18} color={colors.primary} />
                                <Text style={styles.actionButtonText}>Make Organizer</Text>
                              </TouchableOpacity>

                              <TouchableOpacity
                                style={[styles.actionButton, (isCurrentUser || user.role === 'attendee' || isUpdating) && styles.actionButtonDisabled]}
                                onPress={() => void handleRoleChange(user.uid, 'attendee')}
                                disabled={isCurrentUser || user.role === 'attendee' || isUpdating}
                              >
                                <MaterialCommunityIcons name="account-school-outline" size={18} color={colors.secondary} />
                                <Text style={styles.actionButtonText}>Make Attendee</Text>
                              </TouchableOpacity>

                              <TouchableOpacity
                                style={[styles.actionButton, (isCurrentUser || isUpdating) && styles.actionButtonDisabled]}
                                onPress={() => void handleDeleteUser(user.uid)}
                                disabled={isCurrentUser || isUpdating}
                                accessibilityRole="button"
                                accessibilityLabel={isCurrentUser ? 'You cannot delete the account currently in use' : `Delete ${user.displayName || user.email || 'user'} account`}
                              >
                                <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                                <Text style={styles.actionButtonText}>Delete User</Text>
                              </TouchableOpacity>

                              {isAdmin ? (
                                <TouchableOpacity style={[styles.actionButton, styles.actionButtonDisabled]} disabled>
                                  <MaterialCommunityIcons name="shield-account" size={18} color={colors.accent} />
                                  <Text style={styles.actionButtonText}>Admin account</Text>
                                </TouchableOpacity>
                              ) : null}
                            </View>
                          </>
                        ) : null}
                        </Card>
                      </View>
                    );
                  })
                )}
              </View>
            ))
          )}
        </View>
      </View>
    </ScrollView>
  );
};

export default AdminScreen;

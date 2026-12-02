import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { format } from 'date-fns';
import * as DocumentPicker from 'expo-document-picker';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import SelectField from '../../components/SelectField';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import {
  requestOrganizerAccess,
  submitCurrentUserComForFreeElectiveReview,
  updateCurrentUserProfile,
} from '../../services/authService';
import {
  DEFAULT_SIGNUP_POLICY,
  getSignupPolicyDepartmentOptions,
  getSignupProgramsForDepartment,
  subscribeToSignupPolicy,
} from '../../services/signupPolicyService';
import { isAdminRole } from '../../models/types';

const MAX_COM_PDF_SIZE_BYTES = 10 * 1024 * 1024;

const ProfileAccountDetailsScreen: React.FC = () => {
  const { user, userProfile, refreshProfile } = useAuth();
  const { colors, radius, spacing, typography } = useAppTheme();
  const navigation = useNavigation<any>();
  const [savingProfile, setSavingProfile] = useState(false);
  const [requestingOrganizerAccess, setRequestingOrganizerAccess] = useState(false);
  const [uploadingCom, setUploadingCom] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [section, setSection] = useState('');
  const [course, setCourse] = useState('');
  const [pickerOpen, setPickerOpen] = useState<'department' | 'program' | 'year' | null>(null);
  const [signupPolicy, setSignupPolicy] = useState(DEFAULT_SIGNUP_POLICY);
  const departments = useMemo(() => getSignupPolicyDepartmentOptions(signupPolicy), [signupPolicy]);
  const availablePrograms = useMemo(
    () => getSignupProgramsForDepartment(signupPolicy, department),
    [department, signupPolicy]
  );
  const yearOptions = useMemo(() => signupPolicy.levelOptions, [signupPolicy.levelOptions]);
  const isOrganizer = userProfile?.role === 'organizer';
  const freeElectiveStatus = userProfile?.freeElectiveVerificationStatus ?? 'not_submitted';
  const canUploadCom = userProfile?.role === 'attendee'
    && (freeElectiveStatus === 'not_submitted' || freeElectiveStatus === 'rejected');
  const freeElectiveStatusLabel =
    freeElectiveStatus === 'approved'
      ? 'Approved'
      : freeElectiveStatus === 'pending'
        ? 'Pending review'
        : freeElectiveStatus === 'rejected'
          ? 'Rejected'
          : 'Not submitted';
  const freeElectiveStatusCopy =
    isOrganizer
      ? 'Your Free Elective eligibility was verified before your organizer access was approved.'
      : freeElectiveStatus === 'approved'
      ? 'You are already included as a Free Elective Student.'
      : freeElectiveStatus === 'pending'
        ? 'Your COM has been uploaded and is waiting for review.'
        : freeElectiveStatus === 'rejected'
          ? 'Your last COM upload was not approved. You can upload a clearer copy below.'
          : 'If you are already included as a Free Elective Student, upload your COM here so we can verify it.';

  const navigateToRoleHome = () => {
    if (isAdminRole(userProfile?.role)) {
      navigation.navigate('AdminDashboard');
      return;
    }

    if (userProfile?.role === 'organizer') {
      navigation.navigate('OrganizerTabs');
      return;
    }

    navigation.navigate('AttendeeTabs');
  };

  const handleBackPress = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigateToRoleHome();
  };

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      backgroundColor: colors.primary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing['2xl'],
    },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: spacing.lg,
    },
    backButtonText: { ...typography.label, color: '#fff' },
    heroTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    heroIcon: {
      width: 54,
      height: 54,
      borderRadius: radius.lg,
      backgroundColor: 'rgba(255,255,255,0.14)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroCopy: { flex: 1 },
    heading: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subheading: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    bodyContent: { padding: spacing.lg, paddingBottom: spacing['3xl'] },
    summaryStrip: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.lg,
    },
    summaryCard: {
      flex: 1,
      borderRadius: radius.lg,
      backgroundColor: 'rgba(15,23,42,0.16)',
      padding: spacing.md,
    },
    summaryLabel: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.72)',
      marginBottom: spacing.xs,
    },
    summaryValue: {
      ...typography.bodyStrong,
      color: '#fff',
    },
    sectionTitle: { ...typography.sectionTitle, marginBottom: spacing.md },
    helperText: {
      ...typography.caption,
      color: colors.textMuted,
      marginBottom: spacing.lg,
    },
    infoRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    infoLabel: { ...typography.caption, marginBottom: spacing.xs },
    infoValue: { ...typography.bodyStrong },
    rolePill: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      marginBottom: spacing.md,
    },
    rolePillText: {
      ...typography.label,
      color: colors.primary,
    },
    saveButton: { marginTop: spacing.md },
    requestCard: { marginTop: spacing.lg, gap: spacing.md },
    requestHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    requestIcon: {
      width: 42,
      height: 42,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    requestTitleWrap: { flex: 1 },
    requestTitle: { ...typography.bodyStrong },
    requestCopy: { ...typography.body, color: colors.textMuted },
    requestMeta: { ...typography.caption, color: colors.textMuted },
    freeElectiveCard: { marginTop: spacing.lg, gap: spacing.md },
    freeElectiveHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    freeElectiveIcon: {
      width: 42,
      height: 42,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    freeElectiveTitleWrap: { flex: 1 },
    freeElectiveTitle: { ...typography.bodyStrong },
    freeElectiveMeta: { ...typography.caption, color: colors.textMuted },
    freeElectiveStatusPill: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    freeElectiveStatusText: {
      ...typography.label,
      color: colors.primary,
    },
    freeElectiveCopy: {
      ...typography.body,
      color: colors.textMuted,
    },
  });

  useEffect(() => {
    const unsubscribe = subscribeToSignupPolicy(
      (policy) => {
        setSignupPolicy(policy);
      },
      (error) => {
        console.error('Failed to subscribe to signup policy for profile account details:', error);
        setSignupPolicy(DEFAULT_SIGNUP_POLICY);
      }
    );

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!userProfile) {
      return;
    }

    setDisplayName(userProfile.displayName ?? '');
    setDepartment(userProfile.department ?? '');
    setYear(userProfile.year ?? '');
    setSection(userProfile.section ?? '');
    setCourse(userProfile.course ?? '');
  }, [userProfile]);

  const handleSaveProfile = async () => {
    if (!displayName.trim() || !department.trim() || !year.trim() || !section.trim() || !course.trim()) {
      Alert.alert('Missing information', 'Please complete all editable profile fields before saving.');
      return;
    }

    try {
      setSavingProfile(true);
      await updateCurrentUserProfile({
        displayName: displayName.trim(),
        department: department.trim(),
        year: year.trim(),
        section: section.trim(),
        course: course.trim(),
      });

      try {
        await refreshProfile();
      } catch (refreshError) {
        console.warn('Profile refresh after save failed, but the write may have already succeeded.', refreshError);
      }

      Alert.alert('Profile updated', 'Your profile details were saved successfully.');
      handleBackPress();
    } catch (error) {
      console.error(error);
      Alert.alert(
        'Update failed',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'We could not save your profile changes right now.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePickComPdf = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled) {
        return;
      }

      const asset = result.assets[0];
      if (!asset) {
        return;
      }

      const fileName = asset.name || 'certificate-of-matriculation.pdf';
      const isPdf = asset.mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');

      if (!isPdf) {
        Alert.alert('Invalid file', 'Please upload your Certificate of Matriculation as a PDF file.');
        return;
      }

      if (asset.size && asset.size > MAX_COM_PDF_SIZE_BYTES) {
        Alert.alert('File too large', 'The COM PDF must be 10 MB or smaller.');
        return;
      }

      setUploadingCom(true);
      const submission = await submitCurrentUserComForFreeElectiveReview({
        uri: asset.uri,
        name: fileName,
      });

      try {
        await refreshProfile();
      } catch (refreshError) {
        console.warn('Profile refresh after COM upload failed, but the write may have already succeeded.', refreshError);
      }

      Alert.alert(
        'COM uploaded',
        submission.freeElectiveVerificationStatus === 'approved'
          ? 'Your COM was approved automatically. You are now included as a Free Elective Student.'
          : 'Your COM was uploaded and is now waiting for review.'
      );
    } catch (error) {
      console.error(error);
      Alert.alert(
        'Upload failed',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'We could not upload your COM right now.'
      );
    } finally {
      setUploadingCom(false);
    }
  };

  const roleLabel =
    isAdminRole(userProfile?.role)
      ? 'Admin'
      : userProfile?.role === 'organizer'
        ? 'Organizer'
        : userProfile?.role === 'attendee'
          ? 'Attendee'
          : userProfile?.emailVerified === false
            ? 'Pending Verification'
            : 'Unassigned';

  const organizerRequestStatus = userProfile?.organizerRequestStatus ?? 'none';
  const canRequestOrganizerAccess = userProfile?.role === 'attendee';
  const hasPendingOrganizerRequest = canRequestOrganizerAccess && organizerRequestStatus === 'pending';
  const requestButtonLabel = hasPendingOrganizerRequest
    ? 'Request Pending'
    : organizerRequestStatus === 'rejected'
      ? 'Request Organizer Access Again'
      : 'Request Organizer Access';

  const requestStatusCopy = hasPendingOrganizerRequest
    ? 'Your request is waiting for admin approval. Once approved, your account will be promoted to organizer automatically.'
    : organizerRequestStatus === 'approved'
      ? 'Your organizer access request has already been approved.'
      : organizerRequestStatus === 'rejected'
        ? 'Your previous request was not approved. You can send another request from here when you are ready.'
        : 'Want to help run events? Send a request here so an admin can approve your organizer access without a manual search.';

  const handleRequestOrganizerAccess = async () => {
    Alert.alert(
      'Request organizer access',
      'This will notify the admin that you want to be promoted to organizer using your current profile details.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send request',
          onPress: () => {
            void (async () => {
              try {
                setRequestingOrganizerAccess(true);
                await requestOrganizerAccess();
                await refreshProfile();
                Alert.alert('Request submitted', 'Your organizer access request is now pending admin review.');
              } catch (error) {
                console.error(error);
                Alert.alert(
                  'Request failed',
                  error instanceof Error && error.message.trim()
                    ? error.message
                    : 'We could not send your organizer access request right now.'
                );
              } finally {
                setRequestingOrganizerAccess(false);
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleBackPress}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <View style={styles.heroTitleRow}>
          <View style={styles.heroIcon}>
            <MaterialCommunityIcons name="account-details-outline" size={28} color="#fff" />
          </View>
          <View style={styles.heroCopy}>
            <Text style={styles.heading}>Account Details</Text>
            <Text style={styles.subheading}>Review your profile information and update the fields that can be edited.</Text>
          </View>
        </View>
        <View style={styles.summaryStrip}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>{signupPolicy.roleOrProgramLabel}</Text>
            <Text style={styles.summaryValue}>{course || 'Not set'}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>{signupPolicy.levelLabel}</Text>
            <Text style={styles.summaryValue}>{year || 'Not set'}</Text>
          </View>
        </View>
      </View>

      <View style={styles.bodyContent}>
        <Card>
          <View style={styles.rolePill}>
            <Text style={styles.rolePillText}>{roleLabel}</Text>
          </View>
          <Text style={styles.sectionTitle}>Profile Information</Text>
          <Text style={styles.helperText}>This is where you can change some of your information. Read-only details are still shown so your full account stays easy to review.</Text>
          <TextField
            label="Full Name"
            placeholder="Dr. Juan dela Cruz"
            value={displayName}
            onChangeText={setDisplayName}
            autoCapitalize="words"
            autoCorrect={false}
          />
          <TextField
            label="Email Address"
            placeholder="you@neu.edu.ph"
            value={userProfile?.email ?? user?.email ?? ''}
            editable={false}
            hint="Email cannot be changed here."
          />
          <SelectField
            label={signupPolicy.levelLabel}
            placeholder={signupPolicy.levelPlaceholder}
            value={year}
            options={yearOptions}
            visible={pickerOpen === 'year'}
            title={`Choose your ${signupPolicy.levelLabel.toLowerCase()}`}
            onOpen={() => setPickerOpen('year')}
            onClose={() => setPickerOpen(null)}
            onSelect={setYear}
          />
          <TextField
            label={signupPolicy.groupLabel}
            placeholder="3BSIS-1"
            value={section}
            onChangeText={setSection}
            autoCapitalize="characters"
            hint="Use a hyphenated format like 3BSIS-1."
          />
          <SelectField
            label={signupPolicy.departmentLabel}
            placeholder={signupPolicy.departmentPlaceholder}
            value={department}
            options={departments}
            visible={pickerOpen === 'department'}
            title={`Choose your ${signupPolicy.departmentLabel.toLowerCase()}`}
            onOpen={() => setPickerOpen('department')}
            onClose={() => setPickerOpen(null)}
            onSelect={(value) => {
              setDepartment(value);
              setCourse('');
            }}
          />
          <SelectField
            label={signupPolicy.roleOrProgramLabel}
            placeholder={department ? signupPolicy.roleOrProgramPlaceholder : `Select a ${signupPolicy.departmentLabel.toLowerCase()} first`}
            value={course}
            options={availablePrograms}
            visible={pickerOpen === 'program'}
            title={`Choose your ${signupPolicy.roleOrProgramLabel.toLowerCase()}`}
            onOpen={() => {
              if (!department) {
                Alert.alert(
                  `Select ${signupPolicy.departmentLabel.toLowerCase()} first`,
                  `Choose your ${signupPolicy.departmentLabel.toLowerCase()} before selecting a ${signupPolicy.roleOrProgramLabel.toLowerCase()}.`
                );
                return;
              }
              setPickerOpen('program');
            }}
            onClose={() => setPickerOpen(null)}
            onSelect={setCourse}
            disabled={!department}
            hint={
              department
                ? `${signupPolicy.roleOrProgramLabel} options are filtered by the active ${signupPolicy.departmentLabel.toLowerCase()}.`
                : `Pick your ${signupPolicy.departmentLabel.toLowerCase()} to load the correct ${signupPolicy.roleOrProgramLabel.toLowerCase()} options.`
            }
          />
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Role</Text>
            <Text style={styles.infoValue}>{roleLabel}</Text>
          </View>
          <CustomButton
            title="Save Changes"
            onPress={handleSaveProfile}
            loading={savingProfile}
            style={styles.saveButton}
          />
        </Card>

        {!isAdminRole(userProfile?.role) ? (
        <Card style={styles.freeElectiveCard}>
          <View style={styles.freeElectiveHeader}>
            <View style={styles.freeElectiveIcon}>
              <MaterialCommunityIcons name="file-check-outline" size={22} color={colors.secondary} />
            </View>
            <View style={styles.freeElectiveTitleWrap}>
              <Text style={styles.freeElectiveTitle}>Free Elective Status</Text>
              <Text style={styles.freeElectiveMeta}>Current status: {freeElectiveStatusLabel}</Text>
            </View>
          </View>

          <View style={styles.freeElectiveStatusPill}>
            <Text style={styles.freeElectiveStatusText}>{freeElectiveStatusCopy}</Text>
          </View>

          {canUploadCom ? (
            <>
              <Text style={styles.freeElectiveCopy}>
                Upload your COM here if you skipped it during signup, or replace an older file on your account.
              </Text>

              <CustomButton
                title="Upload COM PDF"
                onPress={handlePickComPdf}
                loading={uploadingCom}
                variant="secondary"
              />
            </>
          ) : null}
        </Card>
        ) : null}

        {canRequestOrganizerAccess ? (
          <Card style={styles.requestCard}>
            <View style={styles.requestHeader}>
              <View style={styles.requestIcon}>
                <MaterialCommunityIcons name="account-arrow-up-outline" size={22} color={colors.secondary} />
              </View>
              <View style={styles.requestTitleWrap}>
                <Text style={styles.requestTitle}>Organizer Access</Text>
                <Text style={styles.requestMeta}>Status: {organizerRequestStatus === 'none' ? 'Not requested' : organizerRequestStatus}</Text>
              </View>
            </View>

            <Text style={styles.requestCopy}>{requestStatusCopy}</Text>
            {userProfile?.creatorRequestedAt ? (
              <Text style={styles.requestMeta}>Last request: {format(userProfile.creatorRequestedAt, 'MMM d, yyyy h:mm a')}</Text>
            ) : null}
            <CustomButton
              title={requestButtonLabel}
              onPress={handleRequestOrganizerAccess}
              loading={requestingOrganizerAccess}
              disabled={hasPendingOrganizerRequest}
              variant="secondary"
            />
          </Card>
        ) : null}
      </View>
    </ScrollView>
  );
};

export default ProfileAccountDetailsScreen;

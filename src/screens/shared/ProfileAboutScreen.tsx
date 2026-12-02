import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import Constants from 'expo-constants';

import Card from '../../components/Card';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { isAdminRole } from '../../models/types';

const ProfileAboutScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { userProfile } = useAuth();
  const { colors, radius, spacing, typography } = useAppTheme();

  const appName = Constants.expoConfig?.name ?? 'VeriTrack';
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      backgroundColor: colors.primary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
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
      marginBottom: spacing.md,
    },
    backButtonText: { ...typography.label, color: '#fff' },
    heroPanel: {
      borderRadius: radius.xl,
      backgroundColor: 'rgba(255,255,255,0.12)',
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
      gap: spacing.sm,
    },
    heroTitle: { ...typography.title, color: '#fff' },
    heroText: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    content: {
      padding: spacing.lg,
      gap: spacing.lg,
      paddingBottom: spacing['3xl'],
      marginTop: -spacing.lg,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    iconWrap: {
      width: 38,
      height: 38,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionTitle: { ...typography.sectionTitle },
    bodyText: { ...typography.body, color: colors.textMuted, lineHeight: 22 },
    infoRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    infoLabel: { ...typography.caption, marginBottom: spacing.xs },
    infoValue: { ...typography.bodyStrong },
    featureList: { gap: spacing.md },
    featureItem: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    featureCopy: { flex: 1, gap: spacing.xs },
    featureTitle: { ...typography.bodyStrong },
    featureText: { ...typography.body, color: colors.textMuted },
  });

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>

        <View style={styles.heroPanel}>
          <Text style={styles.heroTitle}>About {appName}</Text>
          <Text style={styles.heroText}>
            VeriTrack is your all-in-one companion for event participation, attendance tracking, and certificate access.
          </Text>
        </View>
      </View>

      <View style={styles.content}>
        <Card>
          <View style={styles.cardHeader}>
            <View style={styles.iconWrap}>
              <MaterialCommunityIcons name="information-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.sectionTitle}>Application Info</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>App Name</Text>
            <Text style={styles.infoValue}>{appName}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Version</Text>
            <Text style={styles.infoValue}>{appVersion}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Role View</Text>
            <Text style={styles.infoValue}>{userProfile?.role ?? 'attendee'}</Text>
          </View>
        </Card>

        <Card>
          <View style={styles.cardHeader}>
            <View style={styles.iconWrap}>
              <MaterialCommunityIcons name="star-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.sectionTitle}>What you can do</Text>
          </View>

          <View style={styles.featureList}>
            <View style={styles.featureItem}>
              <MaterialCommunityIcons name="calendar-check-outline" size={20} color={colors.primary} />
              <View style={styles.featureCopy}>
                <Text style={styles.featureTitle}>Track events</Text>
                <Text style={styles.featureText}>Browse schedules, view event details, and stay updated on upcoming activities.</Text>
              </View>
            </View>

            <View style={styles.featureItem}>
              <MaterialCommunityIcons name="qrcode-scan" size={20} color={colors.primary} />
              <View style={styles.featureCopy}>
                <Text style={styles.featureTitle}>Validate attendance</Text>
                <Text style={styles.featureText}>Use scanning and remote attendance tools to record your presence accurately.</Text>
              </View>
            </View>

            <View style={styles.featureItem}>
              <MaterialCommunityIcons name="file-certificate-outline" size={20} color={colors.primary} />
              <View style={styles.featureCopy}>
                <Text style={styles.featureTitle}>Access certificates</Text>
                <Text style={styles.featureText}>Open and manage your issued certificates from one secure location.</Text>
              </View>
            </View>

            <View style={styles.featureItem}>
              <MaterialCommunityIcons name="account-cog-outline" size={20} color={colors.primary} />
              <View style={styles.featureCopy}>
                <Text style={styles.featureTitle}>Manage profile settings</Text>
                <Text style={styles.featureText}>Review your account details, appearance preferences, and security options.</Text>
              </View>
            </View>
          </View>
        </Card>

        <Card>
          <View style={styles.cardHeader}>
            <View style={styles.iconWrap}>
              <MaterialCommunityIcons name="shield-check-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.sectionTitle}>Why VeriTrack</Text>
          </View>
          <Text style={styles.bodyText}>
            The app is designed to simplify event participation with a clear profile experience, reliable attendance tools,
            and quick access to event-related records. Everything is organized so attendees can move through tasks faster
            and with less confusion.
          </Text>
        </Card>

        <Card>
          <View style={styles.cardHeader}>
            <View style={styles.iconWrap}>
              <MaterialCommunityIcons name="shield-account-outline" size={20} color={colors.primary} />
            </View>
            <Text style={styles.sectionTitle}>Terms & Privacy Notice</Text>
          </View>
          <Text style={styles.bodyText}>
            By using VeriTrack, you agree to use it only for legitimate event participation and administration, provide accurate account information, and keep your sign-in details secure. Event organizers and administrators may review attendance, submitted forms, certificates, and support requests as needed to operate the service.
          </Text>
          <Text style={[styles.bodyText, { marginTop: spacing.md }]}>
            Camera access is requested only when you choose QR scanning or take a support photo. Location access is requested only when an attendance or event feature needs to verify your presence or show a location. Photo-library access is requested only when you choose to upload an image or document. You can deny or later revoke permissions in device or browser settings, but the related feature may be unavailable.
          </Text>
          <Text style={[styles.bodyText, { marginTop: spacing.md }]}>
            VeriTrack stores account and event-related information needed to provide these features. Do not upload content you do not have the right to share. For questions about your data or these terms, contact your organization or the app support team.
          </Text>
        </Card>

        <Card>
          <View style={styles.cardHeader}>
            <View style={styles.iconWrap}>
              <MaterialCommunityIcons name="harddisk" size={20} color={colors.primary} />
            </View>
            <Text style={styles.sectionTitle}>Why the app uses storage</Text>
          </View>
          <Text style={styles.bodyText}>
            VeriTrack can use extra storage because it keeps app resources, cached screens, downloaded event images,
            certificates, and temporary files that help features load faster and continue working more reliably. Storage
            use may also grow over time as more event records and generated files are saved on the device.
          </Text>
        </Card>

        {!isAdminRole(userProfile?.role) && (
          <Card>
            <View style={styles.cardHeader}>
              <View style={styles.iconWrap}>
                <MaterialCommunityIcons name="message-alert-outline" size={20} color={colors.primary} />
              </View>
              <Text style={styles.sectionTitle}>Need help?</Text>
            </View>
            <Text style={styles.bodyText}>
              If something in the app looks wrong, send a message and attach a screenshot so the admin team can check it.
            </Text>
            <TouchableOpacity
              style={[styles.backButton, { backgroundColor: colors.primary, marginTop: spacing.md }]}
              onPress={() => navigation.navigate('ContactSupport')}
            >
              <MaterialCommunityIcons name="face-agent" size={18} color="#fff" />
              <Text style={styles.backButtonText}>Contact Support</Text>
            </TouchableOpacity>
          </Card>
        )}
      </View>
    </ScrollView>
  );
};

export default ProfileAboutScreen;

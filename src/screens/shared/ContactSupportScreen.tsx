import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { SupportMessage } from '../../models/types';
import { sendSupportMessage, subscribeToUserSupportMessages } from '../../services/supportService';

const ContactSupportScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const navigation = useNavigation<any>();
  const [message, setMessage] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reports, setReports] = useState<SupportMessage[]>([]);
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing['3xl'] },
    hero: {
      backgroundColor: colors.primary,
      borderRadius: radius.xl,
      padding: spacing.xl,
      gap: spacing.sm,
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
      marginBottom: spacing.xs,
    },
    backButtonText: { ...typography.label, color: '#fff' },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    title: { ...typography.title, color: '#fff' },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)', lineHeight: 22 },
    sectionTitle: { ...typography.bodyStrong },
    sectionCopy: { ...typography.body, color: colors.textMuted, lineHeight: 20 },
    field: {
      minHeight: 140,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      color: colors.text,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      textAlignVertical: 'top',
    },
    helperRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    chip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    chipText: { ...typography.label, color: colors.primary },
    imageCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
    },
    imagePreview: { width: '100%', height: 220 },
    imageActions: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
    metaCard: {
      gap: spacing.sm,
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
    },
    infoRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    infoLabel: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.xs },
    infoValue: { ...typography.bodyStrong, color: colors.text },
    reportCard: { gap: spacing.sm },
    reportTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
    reportDate: { ...typography.caption, color: colors.textMuted },
    statusPill: { borderRadius: radius.pill, backgroundColor: colors.primarySoft, paddingHorizontal: spacing.sm, paddingVertical: 5 },
    statusPillResolved: { backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7' },
    statusText: { ...typography.caption, color: colors.primary, fontWeight: '700', textTransform: 'uppercase' },
    statusTextResolved: { color: colors.success },
    replyBox: { gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
    replyLabel: { ...typography.label, color: colors.text },
    replyText: { ...typography.body, color: colors.text, lineHeight: 21 },
    noReply: { ...typography.caption, color: colors.textMuted },
  });

  useEffect(() => {
    if (!userProfile?.uid) {
      setReports([]);
      return;
    }

    return subscribeToUserSupportMessages(userProfile.uid, setReports, (error) => {
      console.error('Unable to load support reports', error);
      setReports([]);
    });
  }, [userProfile?.uid]);

  const handlePickImage = async (useCamera: boolean) => {
    const permission = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        'Permission needed',
        useCamera
          ? 'Camera access is required to take a support screenshot.'
          : 'Photo library access is required to attach an image.'
      );
      return;
    }

    const result = useCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.85,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.85,
        });

    if (!result.canceled && result.assets[0]?.uri) {
      setImageUri(result.assets[0].uri);
    }
  };

  const handleSubmit = async () => {
    if (!userProfile) {
      Alert.alert('Unavailable', 'Please sign in and try again.');
      return;
    }

    if (!message.trim() && !imageUri) {
      Alert.alert('Add details', 'Please write a message or attach a picture before sending.');
      return;
    }

    try {
      setSubmitting(true);
      await sendSupportMessage({
        user: userProfile,
        message,
        imageUri,
        appVersion,
        platform: 'web',
      });
      Alert.alert('Message sent', 'Thanks. Your report has been sent to the admin team.');
      setMessage('');
      setImageUri(null);
    } catch (error) {
      console.error(error);
      Alert.alert(
        'Unable to send',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'We could not send your message right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const backLabel = useMemo(() => (navigation.canGoBack() ? 'Back' : 'Close'), [navigation]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} activeOpacity={0.85}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>{backLabel}</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Contact Us</Text>
        <Text style={styles.title}>Send app feedback or report an issue</Text>
        <Text style={styles.subtitle}>
          Share what happened, and attach a screenshot or photo if it helps explain the problem.
        </Text>
      </View>

      <Card style={styles.metaCard}>
        <Text style={styles.sectionTitle}>Before you send</Text>
        <Text style={styles.sectionCopy}>
          Include what you were trying to do, what went wrong, and when it happened if you can. The admin team will review it in the support inbox.
        </Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Signed in as</Text>
          <Text style={styles.infoValue}>{userProfile?.displayName ?? 'Unknown user'}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Account email</Text>
          <Text style={styles.infoValue}>{userProfile?.email ?? 'Not set'}</Text>
        </View>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Your message</Text>
        <Text style={styles.sectionCopy}>Tell us what you saw, what you expected, and whether the issue blocks you from using the app.</Text>
        <TextInput
          style={styles.field}
          multiline
          placeholder="Write your message here"
          placeholderTextColor={colors.textSoft}
          value={message}
          onChangeText={setMessage}
        />
      </Card>

      <Card style={styles.imageCard}>
        <View style={{ padding: spacing.lg, gap: spacing.md }}>
          <Text style={styles.sectionTitle}>Attach a photo</Text>
          <Text style={styles.sectionCopy}>Add a screenshot or picture that helps the admin team reproduce the issue.</Text>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.imagePreview} resizeMode="cover" />
          ) : null}
          <View style={styles.imageActions}>
            <CustomButton title="Take Photo" variant="secondary" onPress={() => void handlePickImage(true)} />
            <CustomButton title="Choose Image" variant="secondary" onPress={() => void handlePickImage(false)} />
            {imageUri ? (
              <CustomButton title="Remove Image" variant="secondary" onPress={() => setImageUri(null)} />
            ) : null}
          </View>
        </View>
      </Card>

      <CustomButton
        title={submitting ? 'Sending...' : 'Send to Admin'}
        onPress={() => void handleSubmit()}
        loading={submitting}
      />

      <View style={{ gap: spacing.md }}>
        <Text style={styles.sectionTitle}>Your report progress</Text>
        <Text style={styles.sectionCopy}>
          Follow each concern here. Admin replies and status changes appear automatically.
        </Text>
        {reports.length === 0 ? (
          <Card>
            <Text style={styles.sectionCopy}>You have not sent a support report yet.</Text>
          </Card>
        ) : (
          reports.map((report) => (
            <Card key={report.id} style={styles.reportCard}>
              <View style={styles.reportTop}>
                <Text style={styles.reportDate}>{report.createdAt.toLocaleString()}</Text>
                <View style={[styles.statusPill, report.status === 'resolved' && styles.statusPillResolved]}>
                  <Text style={[styles.statusText, report.status === 'resolved' && styles.statusTextResolved]}>
                    {report.status === 'resolved' ? 'Resolved' : 'In review'}
                  </Text>
                </View>
              </View>
              {report.message ? <Text style={styles.sectionCopy}>{report.message}</Text> : null}
              <View style={styles.replyBox}>
                <Text style={styles.replyLabel}>Admin reply</Text>
                {report.adminNotes ? (
                  <Text style={styles.replyText}>{report.adminNotes}</Text>
                ) : (
                  <Text style={styles.noReply}>No reply yet. Your report is being reviewed.</Text>
                )}
              </View>
            </Card>
          ))
        )}
      </View>
    </ScrollView>
  );
};

export default ContactSupportScreen;

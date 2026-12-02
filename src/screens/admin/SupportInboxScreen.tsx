import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { format } from 'date-fns';
import { useNavigation } from '@react-navigation/native';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import SectionHeader from '../../components/SectionHeader';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { SupportMessage, SupportMessageStatus } from '../../models/types';
import { deleteSupportMessage, subscribeToAllSupportMessages, updateSupportMessageStatus } from '../../services/supportService';

type Filter = 'all' | SupportMessageStatus;

const SupportInboxScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const compactScreen = width < 390;
  const contentPadding = compactScreen ? spacing.md : spacing.lg;
  const contentGap = compactScreen ? spacing.md : spacing.lg;
  const heroPaddingTop = compactScreen ? spacing.xl : spacing['3xl'];
  const heroPaddingBottom = compactScreen ? spacing.lg : spacing.xl;

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingTop: spacing.sm, paddingBottom: spacing['3xl'] },
    hero: {
      backgroundColor: colors.secondary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: contentPadding,
      paddingTop: heroPaddingTop,
      paddingBottom: heroPaddingBottom,
      gap: spacing.sm,
      marginBottom: contentGap,
    },
    body: { paddingHorizontal: contentPadding, gap: contentGap },
    backButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginBottom: compactScreen ? spacing.sm : spacing.md,
    },
    backButtonText: { ...typography.label, color: '#fff' },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    title: { ...typography.title, color: '#fff', fontSize: compactScreen ? 25 : undefined },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)', lineHeight: compactScreen ? 20 : 22 },
    filterRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
    filterChip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    filterChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    filterChipText: { ...typography.label, color: colors.textMuted },
    filterChipTextActive: { color: colors.primary },
    messageCard: { gap: spacing.md },
    messageTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, alignItems: 'flex-start' },
    messageTitleWrap: { flex: 1, gap: spacing.xs },
    messageTitle: { ...typography.bodyStrong },
    messageMeta: { ...typography.caption, color: colors.textMuted, lineHeight: 18 },
    statusPill: {
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      backgroundColor: colors.primarySoft,
    },
    statusPillResolved: {
      backgroundColor: mode === 'dark' ? 'rgba(16,185,129,0.18)' : '#DCFCE7',
    },
    statusPillText: { ...typography.caption, color: colors.primary, fontWeight: '700', textTransform: 'uppercase' },
    statusPillTextResolved: { color: colors.success },
    bodyText: { ...typography.body, color: colors.text, lineHeight: 22 },
    replyInput: {
      minHeight: 92,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      color: colors.text,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      textAlignVertical: 'top',
    },
    replyLabel: { ...typography.label, color: colors.text },
    image: { width: '100%', height: 220, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
    actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    emptyState: { alignItems: 'center', paddingVertical: spacing['3xl'], gap: spacing.sm },
    emptyTitle: { ...typography.bodyStrong },
    emptyCopy: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
  });

  useEffect(() => {
    const unsubscribe = subscribeToAllSupportMessages(
      (nextMessages) => {
        setMessages(nextMessages);
        setLoading(false);
      },
      (error) => {
        console.error(error);
        setMessages([]);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, []);

  const filteredMessages = useMemo(
    () => messages.filter((message) => filter === 'all' || message.status === filter),
    [filter, messages]
  );

  const counts = useMemo(
    () => ({
      all: messages.length,
      open: messages.filter((message) => message.status === 'open').length,
      resolved: messages.filter((message) => message.status === 'resolved').length,
    }),
    [messages]
  );

  const handleChangeStatus = async (message: SupportMessage, status: SupportMessageStatus, reply?: string) => {
    if (!userProfile) {
      return;
    }

    try {
      setBusyId(message.id);
      await updateSupportMessageStatus(message.id, status, {
        uid: userProfile.uid,
        displayName: userProfile.displayName,
      }, reply);
      if (reply !== undefined) {
        setReplyDrafts((current) => ({ ...current, [message.id]: reply }));
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Update failed', 'We could not update that support message right now.');
    } finally {
      setBusyId(null);
    }
  };

  const deleteResolvedMessage = async (message: SupportMessage) => {
    try {
      setBusyId(message.id);
      await deleteSupportMessage(message.id);
      setReplyDrafts((current) => {
        const next = { ...current };
        delete next[message.id];
        return next;
      });
    } catch (error) {
      console.error(error);
      Alert.alert('Delete failed', 'We could not delete that resolved support message right now.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteResolvedMessage = (message: SupportMessage) => {
    const confirmDelete = () => void deleteResolvedMessage(message);

    if (Platform.OS === 'web') {
      if (globalThis.confirm('Delete this resolved support message permanently?')) {
        confirmDelete();
      }
      return;
    }

    Alert.alert(
      'Delete resolved message?',
      'This permanently removes the support message and cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: confirmDelete },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.emptyState]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} activeOpacity={0.85}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Admin Workspace</Text>
        <Text style={styles.title}>Support Inbox</Text>
        <Text style={styles.subtitle}>
          Review issue reports, screenshots, and feedback sent from attendee and organizer profiles.
        </Text>
      </View>

      <View style={styles.body}>
        <SectionHeader title="Filters" />
        <View style={styles.filterRow}>
        {([
          ['all', `All (${counts.all})`],
          ['open', `Open (${counts.open})`],
          ['resolved', `Resolved (${counts.resolved})`],
        ] as const).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.filterChip, filter === key && styles.filterChipActive]}
            onPress={() => setFilter(key)}
          >
            <Text style={[styles.filterChipText, filter === key && styles.filterChipTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
        </View>

        <SectionHeader title="Messages" />
        {filteredMessages.length === 0 ? (
        <Card style={styles.emptyState}>
          <MaterialCommunityIcons name="message-alert-outline" size={30} color={colors.primary} />
          <Text style={styles.emptyTitle}>No support messages</Text>
          <Text style={styles.emptyCopy}>
            {filter === 'all' ? 'New reports will appear here as soon as users send them.' : 'No messages match this filter yet.'}
          </Text>
        </Card>
        ) : (
        filteredMessages.map((message) => (
          <Card key={message.id} style={styles.messageCard}>
            <View style={styles.messageTop}>
              <View style={styles.messageTitleWrap}>
                <Text style={styles.messageTitle}>{message.userName}</Text>
                <Text style={styles.messageMeta}>
                  {message.userEmail}
                  {message.role ? ` • ${message.role}` : ''}
                  {message.appVersion ? ` • v${message.appVersion}` : ''}
                </Text>
                <Text style={styles.messageMeta}>
                  {message.platform ? `${message.platform} • ` : ''}
                  {format(message.createdAt, 'PPP p')}
                </Text>
              </View>
              <View style={[styles.statusPill, message.status === 'resolved' && styles.statusPillResolved]}>
                <Text style={[styles.statusPillText, message.status === 'resolved' && styles.statusPillTextResolved]}>
                  {message.status}
                </Text>
              </View>
            </View>

            <Text style={styles.bodyText}>{message.message}</Text>

            {message.imageUrl ? <Image source={{ uri: message.imageUrl }} style={styles.image} resizeMode="cover" /> : null}

            <Text style={styles.replyLabel}>Reply to attendee</Text>
            <TextInput
              style={styles.replyInput}
              multiline
              placeholder="Write a reply or update for this report"
              placeholderTextColor={colors.textSoft}
              value={replyDrafts[message.id] ?? message.adminNotes ?? ''}
              onChangeText={(value) => setReplyDrafts((current) => ({ ...current, [message.id]: value }))}
            />

            <View style={styles.actionRow}>
              <CustomButton
                title={busyId === message.id ? 'Saving...' : 'Save Reply'}
                variant="secondary"
                onPress={() => void handleChangeStatus(message, message.status, replyDrafts[message.id] ?? message.adminNotes ?? '')}
                loading={busyId === message.id}
              />
              {message.status === 'open' ? (
                <CustomButton
                  title={busyId === message.id ? 'Updating...' : 'Mark Resolved'}
                  onPress={() => void handleChangeStatus(message, 'resolved', replyDrafts[message.id] ?? message.adminNotes ?? '')}
                  loading={busyId === message.id}
                />
              ) : (
                <>
                  <CustomButton
                    title={busyId === message.id ? 'Updating...' : 'Reopen'}
                    variant="secondary"
                    onPress={() => void handleChangeStatus(message, 'open', replyDrafts[message.id] ?? message.adminNotes ?? '')}
                    loading={busyId === message.id}
                  />
                  <CustomButton
                    title={busyId === message.id ? 'Deleting...' : 'Delete'}
                    variant="danger"
                    onPress={() => handleDeleteResolvedMessage(message)}
                    loading={busyId === message.id}
                  />
                </>
              )}
            </View>
          </Card>
        ))
        )}
      </View>
    </ScrollView>
  );
};

export default SupportInboxScreen;

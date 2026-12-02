import React, { ReactNode, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { useAppTheme } from '../context/ThemeContext';
import { Event } from '../models/types';
import { getUniqueCountedAttendeeCount, subscribeToEventAttendance } from '../services/attendanceService';
import Card from './Card';

interface Props {
  event: Event;
  onPress?: () => void;
  showCoverImage?: boolean;
  topContent?: ReactNode;
  footer?: React.ReactNode;
}

const AttendeeEventCard: React.FC<Props> = ({ event, onPress, showCoverImage = false, topContent, footer }) => {
  const { colors, mode, radius, spacing, typography } = useAppTheme();
  const [attendeeCount, setAttendeeCount] = useState(event.attendeeCount ?? 0);

  const styles = StyleSheet.create({
    pressable: { marginBottom: spacing.md },
    card: { gap: spacing.sm, marginBottom: 0 },
    coverImage: {
      width: '100%',
      height: 180,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceMuted,
    },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between' },
    statusBadge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    liveBadge: { backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.18)' : '#FEE2E2' },
    statusBadgeText: { ...typography.caption, fontWeight: '700', color: colors.textMuted },
    liveBadgeText: { color: colors.error },
    eventTitle: { ...typography.bodyStrong, fontSize: 18 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    metaText: { ...typography.body },
    footerWrap: { marginTop: spacing.sm },
  });

  useEffect(() => {
    setAttendeeCount(event.attendeeCount ?? 0);

    return subscribeToEventAttendance(event.id, (records) => {
      setAttendeeCount(getUniqueCountedAttendeeCount(records));
    });
  }, [event.attendeeCount, event.id]);

  const content = (
    <Card style={styles.card}>
      {showCoverImage && event.coverImageUrl ? (
        <Image source={{ uri: event.coverImageUrl }} style={styles.coverImage} resizeMode="cover" />
      ) : null}
      <View style={styles.cardTop}>
        <View style={[styles.statusBadge, event.status === 'live' && styles.liveBadge]}>
          <Text style={[styles.statusBadgeText, event.status === 'live' && styles.liveBadgeText]}>
            {event.status === 'live' ? 'LIVE' : event.status.toUpperCase()}
          </Text>
        </View>
      </View>

      {topContent ? <View>{topContent}</View> : null}

      <Text style={styles.eventTitle}>{event.title}</Text>

      <View style={styles.metaRow}>
        <MaterialCommunityIcons name="account-group-outline" size={16} color={colors.textMuted} />
        <Text style={styles.metaText}>{attendeeCount} checked in</Text>
      </View>

      {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
    </Card>
  );

  if (!onPress) {
    return content;
  }

  return (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={styles.pressable}>
      {content}
    </TouchableOpacity>
  );
};

export default AttendeeEventCard;

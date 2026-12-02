import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { format } from 'date-fns';

import Card from '../../components/Card';
import CustomButton from '../../components/CustomButton';
import SectionHeader from '../../components/SectionHeader';
import { useAuth } from '../../context/AuthContext';
import { useOrganizerAccess } from '../../hooks/useOrganizerAccess';
import { CreatorRequest } from '../../models/types';
import { useAppTheme } from '../../context/ThemeContext';
import { reviewCreatorRequest, subscribeToCreatorRequests } from '../../services/creatorRequestService';

const AdminCreatorRequestsScreen: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { userProfile } = useAuth();
  const hasAccess = useOrganizerAccess('admin');
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const [requests, setRequests] = useState<CreatorRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [processingCode, setProcessingCode] = useState<string | null>(null);
  const compactScreen = width < 390;
  const contentPadding = compactScreen ? spacing.md : spacing.lg;
  const contentGap = compactScreen ? spacing.md : spacing.lg;
  const heroPaddingTop = compactScreen ? spacing.xl : spacing['3xl'];
  const heroPaddingBottom = compactScreen ? spacing.lg : spacing.xl;
  const isExpectedAccessChangeMessage = (message: string) =>
    message === 'Your admin access changed, so creator request review was closed.';
  const hasAccessRef = useRef(hasAccess);
  const roleRef = useRef(userProfile?.role ?? null);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
      color: 'rgba(255,255,255,0.8)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
    },
    heading: { ...typography.title, color: '#fff', fontSize: compactScreen ? 25 : undefined },
    subheading: { ...typography.body, color: 'rgba(255,255,255,0.84)', lineHeight: compactScreen ? 20 : undefined },
    requestCard: {
      gap: spacing.md,
    },
    requestHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    requestTitle: {
      ...typography.bodyStrong,
      flex: 1,
    },
    statusPill: {
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    statusPillText: {
      ...typography.label,
      color: colors.primary,
      textTransform: 'capitalize',
    },
    requestMeta: {
      ...typography.caption,
      color: colors.textMuted,
    },
    detailText: {
      ...typography.body,
      color: colors.textMuted,
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    actionButton: {
      flex: 1,
    },
    emptyTitle: {
      ...typography.bodyStrong,
      marginBottom: spacing.xs,
    },
    emptyCopy: {
      ...typography.body,
      color: colors.textMuted,
    },
    errorText: {
      ...typography.caption,
      color: colors.error,
    },
  });

  useEffect(() => {
    hasAccessRef.current = hasAccess;
    roleRef.current = userProfile?.role ?? null;
  }, [hasAccess, userProfile?.role]);

  useEffect(() => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToCreatorRequests(
      (nextRequests) => {
        setRequests(nextRequests);
        setError('');
        setLoading(false);
      },
      (loadError) => {
        const lostAdminAccess = roleRef.current !== 'admin' || !hasAccessRef.current;

        if (lostAdminAccess || isExpectedAccessChangeMessage(loadError.message)) {
          setLoading(false);
          return;
        }

        setError(loadError.message);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [hasAccess]);

  const groupedRequests = useMemo(
    () => ({
      pending: requests.filter((request) => request.requestStatus === 'pending'),
    }),
    [requests]
  );

  const handleReview = async (requestCode: string, status: 'approved' | 'rejected') => {
    try {
      setProcessingCode(requestCode);
      await reviewCreatorRequest(requestCode, status);
      Alert.alert(status === 'approved' ? 'Request approved' : 'Request rejected', `Request ${requestCode} is now marked as ${status}.`);
    } catch (reviewError) {
      const message = reviewError instanceof Error ? reviewError.message : 'We could not update the request.';
      Alert.alert('Update failed', message);
    } finally {
      setProcessingCode(null);
    }
  };

  const handleBackPress = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigation.navigate('AdminDashboard');
  };

  if (!hasAccess) {
    return null;
  }

  if (loading) {
    return (
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const renderRequest = (request: CreatorRequest) => {
    const isBusy = processingCode === request.requestCode;

    return (
      <Card key={request.requestCode} style={styles.requestCard}>
        <View style={styles.requestHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.requestTitle}>{request.fullName}</Text>
            <Text style={styles.requestMeta}>{request.email}</Text>
            <Text style={styles.requestMeta}>{request.isProfessor ? 'Professor' : request.organizationName}</Text>
          </View>
          <View style={styles.statusPill}>
            <Text style={styles.statusPillText}>{request.requestStatus}</Text>
          </View>
        </View>

        <Text style={styles.detailText}>Request Code: {request.requestCode}</Text>
        <Text style={styles.detailText}>Telegram contact: {request.contactNumber}</Text>
        <Text style={styles.detailText}>Submitted: {format(request.createdAt, 'MMM d, yyyy h:mm a')}</Text>
        <Text style={styles.detailText}>Reason for admin access: {request.useCase}</Text>
        {request.reviewedAt ? (
          <Text style={styles.detailText}>
            Reviewed: {format(request.reviewedAt, 'MMM d, yyyy h:mm a')} by {request.reviewedByName || 'Admin'}
          </Text>
        ) : null}

        <View style={styles.actionRow}>
          <CustomButton
            title={request.requestStatus === 'approved' ? 'Sync admin access' : 'Approve'}
            onPress={() => void handleReview(request.requestCode, 'approved')}
            loading={isBusy}
            disabled={isBusy}
            style={styles.actionButton}
          />
          <CustomButton
            title="Reject"
            onPress={() => void handleReview(request.requestCode, 'rejected')}
            loading={isBusy}
            disabled={isBusy || request.requestStatus === 'rejected'}
            variant="danger"
            style={styles.actionButton}
          />
        </View>
      </Card>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <TouchableOpacity style={styles.backButton} onPress={handleBackPress}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#fff" />
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.eyebrow}>Admin Review</Text>
        <Text style={styles.heading}>Admin access requests</Text>
        <Text style={styles.subheading}>Review professor admin-access requests and update the status that public users see without logging in.</Text>
      </View>

      <View style={styles.body}>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <SectionHeader title={`Pending (${groupedRequests.pending.length})`} />
        {groupedRequests.pending.length > 0 ? groupedRequests.pending.map(renderRequest) : (
          <Card>
            <Text style={styles.emptyTitle}>No pending requests</Text>
            <Text style={styles.emptyCopy}>New professor admin-access requests will appear here when users submit them from the public onboarding flow.</Text>
          </Card>
        )}

      </View>
    </ScrollView>
  );
};

export default AdminCreatorRequestsScreen;

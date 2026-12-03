import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import Card from '../../components/Card';
import ComPdfViewerModal from '../../components/ComPdfViewerModal';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { Certificate } from '../../models/types';
import { getUserCertificates, subscribeToUserCertificates } from '../../services/certificateService';
import { downloadFileFromUrl } from '../../utils/webDownload';

const CertificateVaultScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const { userProfile } = useAuth();
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [bottomReloadArmed, setBottomReloadArmed] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [viewerCertificate, setViewerCertificate] = useState<Certificate | null>(null);

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      backgroundColor: colors.secondary,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing['3xl'],
      paddingBottom: spacing.xl,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    headerCopy: { flex: 1 },
    refreshButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    refreshButtonText: { ...typography.label, color: '#fff' },
    eyebrow: {
      ...typography.caption,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: spacing.sm,
    },
    title: { ...typography.title, color: '#fff', marginBottom: spacing.sm },
    subtitle: { ...typography.body, color: 'rgba(255,255,255,0.84)' },
    listContent: { padding: spacing.lg, paddingBottom: spacing['3xl'] },
    listContentEmpty: { flexGrow: 1, justifyContent: 'center' },
    card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    cardIcon: {
      width: 52,
      height: 52,
      borderRadius: radius.md,
      backgroundColor: mode === 'dark' ? 'rgba(239,68,68,0.18)' : '#FEF2F2',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardBody: { flex: 1, gap: spacing.xs },
    eventTitle: { ...typography.bodyStrong },
    metaText: { ...typography.caption },
    buttonColumn: { gap: spacing.sm },
    openButton: {
      backgroundColor: colors.primary,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignItems: 'center',
    },
    openButtonText: { ...typography.label, color: '#fff' },
    downloadButton: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      alignItems: 'center',
    },
    downloadButtonText: { ...typography.label, color: colors.primary },
    emptyState: { alignItems: 'center', paddingVertical: spacing['3xl'] },
    emptyTitle: { ...typography.bodyStrong, marginBottom: spacing.xs },
    emptyCopy: { ...typography.body, textAlign: 'center', maxWidth: 260 },
    footer: { alignItems: 'center', paddingTop: spacing.md, paddingBottom: spacing.xl },
    footerText: { ...typography.caption, color: colors.textMuted, textAlign: 'center' },
  });

  const loadCertificates = useCallback(async () => {
    if (!userProfile?.uid) {
      setCertificates([]);
      return;
    }

    const data = await getUserCertificates(userProfile.uid);
    setCertificates(data);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!userProfile?.uid) {
      setCertificates([]);
      return undefined;
    }

    return subscribeToUserCertificates(userProfile.uid, setCertificates);
  }, [userProfile?.uid]);

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      await loadCertificates();
    } catch (error) {
      console.error(error);
      Alert.alert('Refresh failed', 'We could not refresh your certificates right now.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleBottomReload = async () => {
    if (!bottomReloadArmed || refreshing) {
      return;
    }

    setBottomReloadArmed(false);
    await handleRefresh();
  };

  const handleDownload = async (certificate: Certificate) => {
    try {
      setDownloadingId(certificate.id);
      const safeEvent = certificate.eventTitle.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
      const filename = `${safeEvent || 'certificate'}-${certificate.id}.pdf`;
      await downloadFileFromUrl(certificate.pdfUrl, filename);
    } catch (error) {
      console.error(error);
      Alert.alert('Download failed', 'We could not download the certificate right now.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Certificate Vault</Text>
            <Text style={styles.title}>Your verified credentials</Text>
            <Text style={styles.subtitle}>Open, download, and manage the certificates issued from your completed events.</Text>
          </View>
          <TouchableOpacity
            style={styles.refreshButton}
            onPress={() => void handleRefresh()}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh certificates"
          >
            {refreshing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <MaterialCommunityIcons name="refresh" size={18} color="#fff" />
            )}
            <Text style={styles.refreshButtonText}>{refreshing ? 'Refreshing' : 'Refresh'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={certificates}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.listContent, certificates.length === 0 && styles.listContentEmpty]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={colors.primary} />}
        onMomentumScrollBegin={() => setBottomReloadArmed(true)}
        onEndReachedThreshold={0.25}
        onEndReached={() => {
          void handleBottomReload();
        }}
        renderItem={({ item }) => (
          <Card style={styles.card}>
            <View style={styles.cardIcon}>
              <MaterialCommunityIcons name="file-pdf-box" size={28} color={colors.error} />
            </View>
            <View style={styles.cardBody}>
              <Text style={styles.eventTitle}>{item.eventTitle}</Text>
              <Text style={styles.metaText}>Issued {item.issuedAt.toDateString()}</Text>
            </View>
            <View style={styles.buttonColumn}>
              <TouchableOpacity style={styles.openButton} onPress={() => setViewerCertificate(item)}>
                <Text style={styles.openButtonText}>Open</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.downloadButton}
                onPress={() => void handleDownload(item)}
                disabled={downloadingId === item.id}
              >
                <Text style={styles.downloadButtonText}>{downloadingId === item.id ? 'Downloading...' : 'Download'}</Text>
              </TouchableOpacity>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No certificates yet</Text>
            <Text style={styles.emptyCopy}>Once an organizer issues a certificate, tap Refresh to load it.</Text>
          </View>
        }
        ListFooterComponent={
          certificates.length > 0 ? (
            <View style={styles.footer}>
              <Text style={styles.footerText}>
                Use Refresh above anytime to check for newly issued certificates.
              </Text>
            </View>
          ) : null
        }
      />
      <ComPdfViewerModal
        visible={Boolean(viewerCertificate)}
        uri={viewerCertificate?.pdfUrl ?? null}
        title={`${viewerCertificate?.eventTitle ?? 'Certificate'} certificate`}
        onClose={() => setViewerCertificate(null)}
      />
    </View>
  );
};

export default CertificateVaultScreen;

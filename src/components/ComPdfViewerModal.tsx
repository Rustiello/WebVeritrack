import React from 'react';
import { Linking, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { useAppTheme } from '../context/ThemeContext';

type Props = { visible: boolean; uri: string | null; title: string; onClose: () => void };

const ComPdfViewerModal: React.FC<Props> = ({ visible, uri, title, onClose }) => {
  const { colors, spacing, typography } = useAppTheme();

  const openInNewTab = async () => {
    if (!uri) return;

    try {
      await Linking.openURL(uri);
    } catch (error) {
      console.error('Unable to open COM PDF in a new tab.', error);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { borderBottomColor: colors.border, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }]}>
          <View style={styles.titleWrap}>
            <Text numberOfLines={1} style={[typography.bodyStrong, { color: colors.text }]}>{title}</Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>Scroll to review the document</Text>
          </View>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close COM viewer" style={[styles.close, { backgroundColor: colors.surfaceMuted }]}>
            <MaterialCommunityIcons name="close" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
        {uri ? (
          <>
            <View style={[styles.fallback, { borderBottomColor: colors.border, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }]}>
              <Text style={[typography.caption, { color: colors.textMuted, flex: 1 }]}>If the preview is blank, open the original PDF in a new tab.</Text>
              <TouchableOpacity
                onPress={() => void openInNewTab()}
                accessibilityRole="link"
                accessibilityLabel="Open COM PDF in a new tab"
                style={[styles.openButton, { backgroundColor: colors.primarySoft }]}
              >
                <MaterialCommunityIcons name="open-in-new" size={17} color={colors.primary} />
                <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>Open PDF</Text>
              </TouchableOpacity>
            </View>
            {React.createElement('iframe', { title, src: uri, style: styles.frame })}
          </>
        ) : null}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1 }, titleWrap: { flex: 1, gap: 2 }, close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 }, fallback: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1 }, openButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }, frame: { flex: 1, width: '100%', borderWidth: 0 },
});

export default ComPdfViewerModal;

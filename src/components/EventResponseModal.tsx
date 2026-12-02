import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ImagePicker from 'expo-image-picker';

import { useAppTheme } from '../context/ThemeContext';
import TextField from './TextField';
import CustomButton from './CustomButton';

interface Props {
  visible: boolean;
  loading?: boolean;
  initialValue?: string;
  initialPhotoUri?: string;
  onClose: () => void;
  onSkip: () => void;
  onSubmit: (excuseNote: string, photoUri?: string) => void;
}

const EventResponseModal: React.FC<Props> = ({
  visible,
  loading = false,
  initialValue = '',
  initialPhotoUri,
  onClose,
  onSkip,
  onSubmit,
}) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const [excuseNote, setExcuseNote] = useState(initialValue);
  const [photoUri, setPhotoUri] = useState<string | undefined>(initialPhotoUri);

  useEffect(() => {
    if (visible) {
      setExcuseNote(initialValue);
      setPhotoUri(initialPhotoUri);
    }
  }, [initialPhotoUri, initialValue, visible]);

  const pickPhoto = async () => {
    Keyboard.dismiss();

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Photo library access is needed to upload supporting proof.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const styles = StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(15,23,42,0.45)',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    keyboardWrap: {
      flex: 1,
      justifyContent: 'center',
    },
    card: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      maxHeight: '88%',
      backgroundColor: colors.background,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    scrollContent: {
      padding: spacing.xl,
      gap: spacing.md,
    },
    title: { ...typography.sectionTitle },
    copy: { ...typography.body, color: colors.textMuted },
    keyboardHintButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    keyboardHintText: { ...typography.label, color: colors.primary },
    photoCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      padding: spacing.md,
      gap: spacing.sm,
    },
    photoTitle: { ...typography.bodyStrong },
    photoCopy: { ...typography.caption, color: colors.textMuted },
    photoPreview: {
      width: '100%',
      height: 180,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    photoPlaceholder: {
      height: 140,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderStyle: 'dashed',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
    },
    photoPlaceholderTitle: { ...typography.bodyStrong, textAlign: 'center' },
    photoPlaceholderCopy: { ...typography.caption, color: colors.textMuted, textAlign: 'center' },
    actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    actionButtonText: { ...typography.label, color: colors.primary },
    buttonRow: { gap: spacing.sm },
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <KeyboardAvoidingView
          style={styles.keyboardWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
        >
          <Pressable style={styles.card} onPress={(event) => event.stopPropagation()}>
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.title}>Excuse letter form</Text>
              <Text style={styles.copy}>
                We would like to know why. If you want, answer this form and it will count as your excuse letter for the event.
              </Text>
              <TouchableOpacity style={styles.keyboardHintButton} onPress={() => Keyboard.dismiss()} activeOpacity={0.85}>
                <MaterialCommunityIcons name="keyboard-close-outline" size={18} color={colors.primary} />
                <Text style={styles.keyboardHintText}>Done typing</Text>
              </TouchableOpacity>
              <TextField
                label="Reason"
                value={excuseNote}
                onChangeText={setExcuseNote}
                placeholder="Share why you can't attend"
                multiline
                numberOfLines={5}
                textAlignVertical="top"
                hint="You can dismiss the keyboard, then scroll down to attach an optional photo."
                style={{ minHeight: 120 }}
              />
              <View style={styles.photoCard}>
                <Text style={styles.photoTitle}>Optional photo proof</Text>
                <Text style={styles.photoCopy}>
                  If you have something to show, you can attach a photo to support your excuse letter.
                </Text>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.photoPreview} resizeMode="cover" />
                ) : (
                  <View style={styles.photoPlaceholder}>
                    <MaterialCommunityIcons name="image-outline" size={28} color={colors.primary} />
                    <Text style={styles.photoPlaceholderTitle}>Add supporting photo</Text>
                    <Text style={styles.photoPlaceholderCopy}>
                      This is optional. You can still submit the excuse letter without a photo.
                    </Text>
                  </View>
                )}
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.actionButton} onPress={() => void pickPhoto()} disabled={loading}>
                    <MaterialCommunityIcons name="image-plus-outline" size={18} color={colors.primary} />
                    <Text style={styles.actionButtonText}>{photoUri ? 'Change Photo' : 'Upload Photo'}</Text>
                  </TouchableOpacity>
                  {photoUri ? (
                    <TouchableOpacity style={styles.actionButton} onPress={() => setPhotoUri(undefined)} disabled={loading}>
                      <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.primary} />
                      <Text style={styles.actionButtonText}>Remove</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
              <View style={styles.buttonRow}>
                <CustomButton
                  title="Submit Excuse"
                  onPress={() => onSubmit(excuseNote, photoUri)}
                  loading={loading}
                  disabled={loading || excuseNote.trim().length === 0}
                />
                <CustomButton title="Skip Form" variant="secondary" onPress={onSkip} disabled={loading} />
              </View>
            </ScrollView>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
};

export default EventResponseModal;

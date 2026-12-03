import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useAppTheme } from '../context/ThemeContext';
import {
  dismissCurrentWebAlert,
  subscribeToWebAlert,
  WebAlertRequest,
} from '../utils/webAlert';

const WebAlertHost: React.FC = () => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const [currentAlert, setCurrentAlert] = useState<WebAlertRequest | null>(null);

  useEffect(() => subscribeToWebAlert(setCurrentAlert), []);

  const handleBackdropDismiss = () => {
    if (!currentAlert || currentAlert.options?.cancelable === false) {
      return;
    }

    const cancelButton = currentAlert.buttons.find((btn) => btn.style === 'cancel');
    dismissCurrentWebAlert(cancelButton);
    if (cancelButton === undefined && currentAlert.options?.onDismiss) {
      currentAlert.options.onDismiss();
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || !currentAlert) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleBackdropDismiss();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentAlert]);

  if (!currentAlert) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={handleBackdropDismiss}
    >
      <Pressable style={styles.backdrop} onPress={handleBackdropDismiss}>
        <Pressable
          style={[
            styles.dialog,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.xl,
              padding: spacing.xl,
            },
          ]}
          onPress={(event) => event.stopPropagation()}
        >
          <Text style={[typography.sectionTitle, { color: colors.text }]}>
            {currentAlert.title}
          </Text>
          {currentAlert.message ? (
            <Text style={[typography.body, styles.message, { color: colors.textMuted }]}>
              {currentAlert.message}
            </Text>
          ) : null}
          <View style={styles.buttonRow}>
            {currentAlert.buttons.map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';

              return (
                <TouchableOpacity
                  key={`${currentAlert.id}-${index}-${button.text ?? 'ok'}`}
                  style={[
                    styles.button,
                    {
                      borderRadius: radius.md,
                      backgroundColor: isDestructive
                        ? colors.error
                        : isCancel
                          ? colors.surfaceMuted
                          : colors.primary,
                    },
                  ]}
                  onPress={() => dismissCurrentWebAlert(button)}
                >
                  <Text
                    style={[
                      typography.label,
                      {
                        color: isCancel ? colors.text : '#FFFFFF',
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {button.text || 'OK'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    gap: 12,
  },
  message: {
    lineHeight: 22,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  button: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    minWidth: 84,
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
});

export default WebAlertHost;

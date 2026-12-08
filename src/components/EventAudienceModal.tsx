import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import CustomButton from './CustomButton';
import { useAppTheme } from '../context/ThemeContext';
import { Event } from '../models/types';
import {
  FREE_ELECTIVE_AUDIENCE_LABEL,
  FREE_ELECTIVE_AUDIENCE_TAG,
  getNormalizedDepartments,
  getNormalizedSections,
  getNormalizedYears,
} from '../services/eventAudienceService';
import { updateEventAudienceSettings } from '../services/eventService';
import {
  DEFAULT_FREE_ELECTIVE_MASTER_LIST,
  subscribeToFreeElectiveMasterList,
} from '../services/freeElectiveMasterListService';
import {
  DEFAULT_SIGNUP_POLICY,
  getSignupPolicyDepartmentOptions,
  SignupPolicyConfig,
  subscribeToSignupPolicy,
} from '../services/signupPolicyService';

type AudienceUpdates = {
  visibleToDepartments: string[];
  visibleToAudienceTags: string[];
  visibleToYears: string[];
  visibleToSections: string[];
};

type Props = {
  visible: boolean;
  event: Event | null;
  onClose: () => void;
  onSaved?: (updates: AudienceUpdates) => void;
};

const toggleListItem = (items: string[], value: string) =>
  items.includes(value) ? items.filter((item) => item !== value) : [...items, value];

const EventAudienceModal: React.FC<Props> = ({ visible, event, onClose, onSaved }) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const [signupPolicy, setSignupPolicy] = useState<SignupPolicyConfig>(DEFAULT_SIGNUP_POLICY);
  const [masterListYears, setMasterListYears] = useState<string[]>(DEFAULT_FREE_ELECTIVE_MASTER_LIST.years);
  const [masterListSections, setMasterListSections] = useState<string[]>(DEFAULT_FREE_ELECTIVE_MASTER_LIST.sections);
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedAudienceTags, setSelectedAudienceTags] = useState<string[]>([]);
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    const unsubscribePolicy = subscribeToSignupPolicy(
      (policy) => setSignupPolicy(policy),
      () => setSignupPolicy(DEFAULT_SIGNUP_POLICY)
    );
    const unsubscribeMasterList = subscribeToFreeElectiveMasterList(
      (config) => {
        setMasterListYears(config.years);
        setMasterListSections(config.sections);
      },
      () => {
        setMasterListYears(DEFAULT_FREE_ELECTIVE_MASTER_LIST.years);
        setMasterListSections(DEFAULT_FREE_ELECTIVE_MASTER_LIST.sections);
      }
    );

    return () => {
      unsubscribePolicy();
      unsubscribeMasterList();
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !event) {
      return;
    }

    setSelectedDepartments(getNormalizedDepartments(event.visibleToDepartments ?? []));
    setSelectedAudienceTags(event.visibleToAudienceTags ?? []);
    setSelectedYears(getNormalizedYears(event.visibleToYears ?? []));
    setSelectedSections(getNormalizedSections(event.visibleToSections ?? []));
  }, [event, visible]);

  const departmentOptions = useMemo(
    () => getNormalizedDepartments([...getSignupPolicyDepartmentOptions(signupPolicy), ...selectedDepartments]),
    [selectedDepartments, signupPolicy]
  );

  const yearOptions = useMemo(
    () => getNormalizedYears([...signupPolicy.levelOptions, ...masterListYears, ...selectedYears]),
    [masterListYears, selectedYears, signupPolicy.levelOptions]
  );

  const sectionOptions = useMemo(
    () => getNormalizedSections([...masterListSections, ...selectedSections]),
    [masterListSections, selectedSections]
  );

  const styles = StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    card: {
      width: '100%',
      maxWidth: 560,
      maxHeight: '88%',
      alignSelf: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.md,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    titleWrap: { flex: 1, gap: 2 },
    title: { ...typography.sectionTitle, color: colors.text },
    subtitle: { ...typography.caption, color: colors.textMuted },
    closeButton: {
      width: 34,
      height: 34,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scrollContent: {
      gap: spacing.md,
      paddingBottom: spacing.sm,
    },
    group: { gap: spacing.xs },
    groupTitle: { ...typography.label, color: colors.text },
    groupHint: { ...typography.caption, color: colors.textMuted },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    chip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    chipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    chipText: { ...typography.caption, color: colors.textMuted, fontWeight: '700' },
    chipTextActive: { color: colors.primary },
    footer: {
      gap: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: spacing.md,
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    actionFlex: { flex: 1 },
  });

  const handleClearAll = () => {
    setSelectedDepartments([]);
    setSelectedAudienceTags([]);
    setSelectedYears([]);
    setSelectedSections([]);
  };

  const handleSave = async () => {
    if (!event || saving) {
      return;
    }

    const updates: AudienceUpdates = {
      visibleToDepartments: getNormalizedDepartments(selectedDepartments),
      visibleToAudienceTags: selectedAudienceTags,
      visibleToYears: getNormalizedYears(selectedYears),
      visibleToSections: getNormalizedSections(selectedSections),
    };

    try {
      setSaving(true);
      await updateEventAudienceSettings(event.id, updates);
      onSaved?.(updates);
      onClose();
    } catch (error) {
      console.error('Failed to update event audience:', error);
      Alert.alert(
        'Unable to save audience',
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Please try again in a moment.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.titleWrap}>
              <Text style={styles.title}>Event Audience Visibility</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {event?.title ?? 'Select who can view this event'}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeButton} onPress={onClose} disabled={saving}>
              <MaterialCommunityIcons name="close" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            <Text style={styles.groupHint}>
              Leave all options unselected to make this event visible to every attendee.
            </Text>

            <View style={styles.group}>
              <Text style={styles.groupTitle}>Audience Group</Text>
              <View style={styles.chipRow}>
                {(() => {
                  const isActive = selectedAudienceTags.includes(FREE_ELECTIVE_AUDIENCE_TAG);
                  return (
                    <TouchableOpacity
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => setSelectedAudienceTags((current) => toggleListItem(current, FREE_ELECTIVE_AUDIENCE_TAG))}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                        {FREE_ELECTIVE_AUDIENCE_LABEL}
                      </Text>
                    </TouchableOpacity>
                  );
                })()}
              </View>
            </View>

            <View style={styles.group}>
              <Text style={styles.groupTitle}>Target Year Levels</Text>
              <Text style={styles.groupHint}>Choose which year levels can see this event, or leave empty for all years.</Text>
              <View style={styles.chipRow}>
                {yearOptions.map((year) => {
                  const isActive = selectedYears.includes(year);
                  return (
                    <TouchableOpacity
                      key={year}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => setSelectedYears((current) => toggleListItem(current, year))}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{year}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.group}>
              <Text style={styles.groupTitle}>Target Free Elective Sections</Text>
              <Text style={styles.groupHint}>
                {sectionOptions.length > 0
                  ? 'Select Free Elective sections from the CSV master list, or leave empty for all sections.'
                  : 'Upload a Free Elective CSV master list to populate section filters.'}
              </Text>
              {sectionOptions.length > 0 ? (
                <View style={styles.chipRow}>
                  {sectionOptions.map((section) => {
                    const isActive = selectedSections.includes(section);
                    return (
                      <TouchableOpacity
                        key={section}
                        style={[styles.chip, isActive && styles.chipActive]}
                        onPress={() => setSelectedSections((current) => toggleListItem(current, section))}
                      >
                        <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{section}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
            </View>

            <View style={styles.group}>
              <Text style={styles.groupTitle}>Target {signupPolicy.groupLabel}s</Text>
              <View style={styles.chipRow}>
                {departmentOptions.map((department) => {
                  const isActive = selectedDepartments.includes(department);
                  return (
                    <TouchableOpacity
                      key={department}
                      style={[styles.chip, isActive && styles.chipActive]}
                      onPress={() => setSelectedDepartments((current) => toggleListItem(current, department))}
                    >
                      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{department}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity onPress={handleClearAll} disabled={saving}>
              <Text style={[styles.groupHint, { color: colors.primary, fontWeight: '700' }]}>
                Clear all filters (visible to everyone)
              </Text>
            </TouchableOpacity>
            <View style={styles.actionRow}>
              <View style={styles.actionFlex}>
                <CustomButton title="Cancel" variant="secondary" onPress={onClose} disabled={saving} />
              </View>
              <View style={styles.actionFlex}>
                <CustomButton
                  title={saving ? 'Saving...' : 'Save Audience'}
                  onPress={() => void handleSave()}
                  loading={saving}
                />
              </View>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default EventAudienceModal;

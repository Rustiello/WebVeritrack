import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../../context/ThemeContext';

const LaunchScreen: React.FC = () => {
  const { colors, radius, spacing, typography, mode } = useAppTheme();
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: mode === 'dark' ? colors.background : colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing['2xl'],
    },
    mark: {
      width: 84,
      height: 84,
      borderRadius: radius.xl,
      backgroundColor: mode === 'dark' ? colors.primary : 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    brand: {
      ...typography.hero,
      color: '#fff',
      marginBottom: spacing.sm,
    },
    tagline: {
      ...typography.body,
      color: mode === 'dark' ? colors.textMuted : 'rgba(255,255,255,0.8)',
    },
  });

  return (
    <View style={styles.container}>
      <View style={styles.mark}>
        <MaterialCommunityIcons name="shield-check-outline" size={34} color="#fff" />
      </View>
      <Text style={styles.brand}>VeriTrack</Text>
      <Text style={styles.tagline}>Smart Attendance Validation</Text>
    </View>
  );
};

export default LaunchScreen;

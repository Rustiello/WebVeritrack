import React from 'react';
import { BottomTabBar, BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useAppTheme } from '../context/ThemeContext';
import { useResponsiveLayout } from '../utils/responsive';

const ResponsiveTabBar: React.FC<BottomTabBarProps> = (props) => {
  const { colors, radius, spacing, typography } = useAppTheme();
  const { isDesktop, isWeb } = useResponsiveLayout();

  if (!isWeb || !isDesktop) {
    return <BottomTabBar {...props} />;
  }

  const { state, descriptors, navigation } = props;

  const styles = StyleSheet.create({
    topNav: {
      ...(Platform.OS === 'web' ? ({ order: -1 } as any) : null),
      width: '100%',
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    brand: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingRight: spacing.sm,
    },
    brandDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.primary,
    },
    brandText: {
      ...typography.bodyStrong,
      color: colors.text,
      letterSpacing: 0.2,
    },
    tabsRow: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.xs,
    },
    tabButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.pill,
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
    },
    tabButtonActive: {
      backgroundColor: colors.primarySoft,
    },
    tabLabel: {
      ...typography.label,
      color: colors.textMuted,
    },
    tabLabelActive: {
      color: colors.primary,
    },
  });

  return (
    <View style={styles.topNav}>
      <View style={styles.brand}>
        <View style={styles.brandDot} />
        <Text style={styles.brandText}>VeriTrack</Text>
      </View>

      <View style={styles.tabsRow}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : options.title ?? route.name;
          const color = focused ? colors.primary : colors.textMuted;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <TouchableOpacity
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              onPress={onPress}
              onLongPress={onLongPress}
              activeOpacity={0.8}
              style={[styles.tabButton, focused && styles.tabButtonActive]}
            >
              {options.tabBarIcon
                ? options.tabBarIcon({ focused, color, size: 18 })
                : null}
              <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

export default ResponsiveTabBar;

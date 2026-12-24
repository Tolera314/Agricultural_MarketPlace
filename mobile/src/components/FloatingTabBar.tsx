import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { FontSize, Spacing } from '../constants/theme';
import { AnimatedPressable } from './AnimatedPressable';

export interface FloatingTabItemConfig {
  name: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon?: keyof typeof Ionicons.glyphMap;
  badgeCount?: number;
  isCenter?: boolean;
  accessibilityLabel?: string;
}

export interface TabBarRouteLike {
  key: string;
  name: string;
}

export interface TabBarStateLike {
  index: number;
  routes: TabBarRouteLike[];
}

export interface TabBarEmitterLike {
  emit: (event: {
    type: 'tabPress';
    target?: string;
    canPreventDefault: true;
  }) => { defaultPrevented?: boolean };
}

export interface FloatingTabBarProps {
  state: TabBarStateLike;
  items: readonly FloatingTabItemConfig[];
  insets?: { bottom?: number };
  emitter?: TabBarEmitterLike;
  navigateToTab?: (routeKey: string) => void;
}

function formatBadgeCount(count?: number): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? '99+' : String(Math.floor(count));
}

export function FloatingTabBar({
  state,
  items,
  insets: propInsets,
  emitter,
  navigateToTab,
}: FloatingTabBarProps) {
  const { colors: theme, isDark } = useTheme();
  const safeInsets = useSafeAreaInsets();
  const bottomInset = propInsets?.bottom ?? safeInsets.bottom ?? 0;
  const activeRouteName = state.routes[state.index]?.name;

  const pillSurface = isDark ? theme.surface : '#FFFFFF';
  const inactiveColor = isDark ? theme.textMuted : '#52606D';
  const inactiveIconColor = isDark ? theme.textMuted : '#5E6C7A';
  const pillBorderColor = isDark ? theme.border : 'rgba(7, 92, 59, 0.08)';

  const handlePress = (item: FloatingTabItemConfig, isFocused: boolean) => {
    const matched = state.routes.find((r) => r.name === item.name);
    if (!matched) return;
    const event = emitter?.emit({
      type: 'tabPress',
      target: matched.key,
      canPreventDefault: true,
    });
    if (!isFocused && !event?.defaultPrevented) {
      navigateToTab?.(matched.key);
    }
  };

  return (
    <View
      style={[
        styles.dock,
        {
          backgroundColor: theme.background,
          paddingBottom: Math.max(bottomInset, 10),
        },
      ]}
    >
      <View
        style={[
          styles.pill,
          {
            backgroundColor: pillSurface,
            borderColor: pillBorderColor,
            shadowOpacity: isDark ? 0.32 : 0.1,
          },
        ]}
      >
        {items.map((item) => {
          const isFocused = activeRouteName === item.name;
          const badge = formatBadgeCount(item.badgeCount);
          const iconName = isFocused ? item.activeIcon || item.icon : item.icon;

          if (item.isCenter) {
            return (
              <View key={item.name} style={styles.centerSlot}>
                <AnimatedPressable
                  onPress={() => handlePress(item, isFocused)}
                  scaleTo={0.93}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isFocused }}
                  accessibilityLabel={item.accessibilityLabel || item.label}
                  style={styles.centerButtonTouch}
                >
                  <View
                    style={[
                      styles.centerHalo,
                      {
                        backgroundColor: pillSurface,
                        shadowColor: theme.primary,
                        shadowOpacity: isFocused ? 0.34 : 0.22,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.centerOrb,
                        { backgroundColor: theme.primary },
                      ]}
                    >
                      <View style={styles.orbSheen} />
                      <Ionicons name={iconName} size={25} color="#FFFFFF" />
                    </View>

                    {badge ? (
                      <View
                        style={[
                          styles.centerBadge,
                          {
                            backgroundColor: theme.danger,
                            borderColor: pillSurface,
                          },
                        ]}
                      >
                        <Text style={styles.badgeText}>{badge}</Text>
                      </View>
                    ) : null}
                  </View>

                  <View
                    style={[
                      styles.centerActiveBar,
                      {
                        backgroundColor: isFocused ? theme.primary : 'transparent',
                      },
                    ]}
                  />
                </AnimatedPressable>
              </View>
            );
          }

          return (
            <AnimatedPressable
              key={item.name}
              onPress={() => handlePress(item, isFocused)}
              scaleTo={0.95}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={item.accessibilityLabel || item.label}
              style={styles.tabButton}
            >
              <View style={styles.iconBox}>
                <Ionicons
                  name={iconName}
                  size={21}
                  color={isFocused ? theme.primary : inactiveIconColor}
                />
                {badge ? (
                  <View
                    style={[
                      styles.tabBadge,
                      {
                        backgroundColor: theme.danger,
                        borderColor: pillSurface,
                      },
                    ]}
                  >
                    <Text style={styles.badgeText}>{badge}</Text>
                  </View>
                ) : null}
              </View>

              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  {
                    color: isFocused ? theme.primary : inactiveColor,
                    fontWeight: isFocused ? '800' : '600',
                  },
                ]}
              >
                {item.label}
              </Text>

              <View
                style={[
                  styles.activeBar,
                  {
                    backgroundColor: isFocused ? theme.primary : 'transparent',
                  },
                ]}
              />
            </AnimatedPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    paddingTop: 28,
    paddingHorizontal: Spacing.md + 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: 64,
    borderRadius: 32,
    paddingHorizontal: 8,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    shadowColor: '#052E16',
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  tabButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 4,
  },
  iconBox: {
    position: 'relative',
    width: 28,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadge: {
    position: 'absolute',
    top: -4,
    right: -7,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    lineHeight: 11,
  },
  label: {
    fontSize: FontSize.xs - 1,
    marginTop: 2,
    letterSpacing: 0.1,
  },
  activeBar: {
    width: 24,
    height: 3,
    borderRadius: 2,
    marginTop: 3,
  },
  centerSlot: {
    width: 72,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  centerButtonTouch: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -24,
  },
  centerHalo: {
    width: 66,
    height: 66,
    borderRadius: 33,
    padding: 5,
    position: 'relative',
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 12,
  },
  centerOrb: {
    flex: 1,
    width: '100%',
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  orbSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  centerBadge: {
    position: 'absolute',
    top: 1,
    right: 1,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  centerActiveBar: {
    width: 20,
    height: 3,
    borderRadius: 2,
    marginTop: 4,
  },
});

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
  const orbBase = isDark ? '#059669' : '#065235';
  const orbGlow = isDark ? '#10B981' : '#16A34A';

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

          // Dynamic focus orb: whichever tab the user touches receives the
          // elevated emerald circular spotlight instead of locking it on Cart.
          if (isFocused) {
            return (
              <View key={item.name} style={styles.activeSlot}>
                <AnimatedPressable
                  onPress={() => handlePress(item, true)}
                  scaleTo={0.93}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: true }}
                  accessibilityLabel={item.accessibilityLabel || item.label}
                  style={styles.activeButtonTouch}
                >
                  <View
                    style={[
                      styles.activeHalo,
                      {
                        backgroundColor: pillSurface,
                        shadowColor: theme.primary,
                      },
                    ]}
                  >
                    <View style={[styles.activeOrb, { backgroundColor: orbBase }]}>
                      <View style={[styles.orbGlowTopRight, { backgroundColor: orbGlow }]} />
                      <View style={styles.orbSheen} />
                      <Ionicons name={iconName} size={23} color="#FFFFFF" />
                    </View>

                    {badge ? (
                      <View
                        style={[
                          styles.activeBadge,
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
                      styles.activeLabel,
                      {
                        color: theme.primary,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>

                  <View
                    style={[
                      styles.activeBar,
                      {
                        backgroundColor: theme.primary,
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
              onPress={() => handlePress(item, false)}
              scaleTo={0.92}
              pressedBg={isDark ? 'rgba(16,185,129,0.10)' : 'rgba(7,92,59,0.07)'}
              accessibilityRole="tab"
              accessibilityState={{ selected: false }}
              accessibilityLabel={item.accessibilityLabel || item.label}
              style={styles.tabButton}
            >
              <View style={[styles.iconBox, { borderRadius: 14 }]}>
                <Ionicons
                  name={iconName}
                  size={21}
                  color={inactiveIconColor}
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
                    color: inactiveColor,
                  },
                ]}
              >
                {item.label}
              </Text>

              <View style={styles.inactiveBar} />
            </AnimatedPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    paddingTop: 32,
    paddingHorizontal: Spacing.md + 2,
    overflow: 'visible',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: 66,
    borderRadius: 33,
    paddingHorizontal: 6,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    shadowColor: '#052E16',
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
    overflow: 'visible',
  },
  tabButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 4,
    borderRadius: 20,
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
    fontWeight: '600',
    marginTop: 2,
    letterSpacing: 0.1,
  },
  inactiveBar: {
    width: 22,
    height: 3,
    borderRadius: 2,
    marginTop: 3,
    backgroundColor: 'transparent',
  },
  activeSlot: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'visible',
  },
  activeButtonTouch: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -24,
  },
  activeHalo: {
    width: 58,
    height: 58,
    borderRadius: 29,
    padding: 4,
    position: 'relative',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 12,
  },
  activeOrb: {
    flex: 1,
    width: '100%',
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  orbGlowTopRight: {
    position: 'absolute',
    top: -12,
    right: -12,
    width: 44,
    height: 44,
    borderRadius: 22,
    opacity: 0.72,
  },
  orbSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  activeBadge: {
    position: 'absolute',
    top: -1,
    right: -1,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  activeLabel: {
    fontSize: FontSize.xs - 1,
    fontWeight: '800',
    marginTop: 2,
    letterSpacing: 0.1,
  },
  activeBar: {
    width: 24,
    height: 3,
    borderRadius: 2,
    marginTop: 2,
  },
});

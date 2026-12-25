import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { FontSize, Spacing } from '../constants/theme';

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

// ─── Orb size constants ───────────────────────────────────────────────────────
// The orb sits centred above the pill. Its bottom edge is flush with the pill
// top so the halo ring overlaps the pill boundary without shifting any layout.
const ORB_SIZE = 60;         // outer halo diameter
const ORB_INNER = 50;        // green circle diameter inside the halo
const ORB_LIFT = 24;         // how many px above the pill top the orb rises
// dock paddingTop must be at least ORB_SIZE - ORB_LIFT + a few px breathing room
const DOCK_PADDING_TOP = ORB_SIZE - ORB_LIFT + 6; // = 42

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
  const inactiveIconColor = isDark ? theme.textMuted : '#5E6C7A';
  const inactiveTextColor = isDark ? theme.textMuted : '#52606D';
  const pillBorderColor = isDark ? theme.border : 'rgba(7, 92, 59, 0.08)';
  const orbGreen = isDark ? '#059669' : '#1A7A47';
  const orbHighlight = isDark ? '#10B981' : '#22A05A';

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
            shadowOpacity: isDark ? 0.28 : 0.09,
          },
        ]}
      >
        {items.map((item) => {
          const isFocused = activeRouteName === item.name;
          const badge = formatBadgeCount(item.badgeCount);
          const iconName = isFocused
            ? item.activeIcon ?? item.icon
            : item.icon;

          return (
            <Pressable
              key={item.name}
              onPress={() => handlePress(item, isFocused)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={item.accessibilityLabel ?? item.label}
              style={styles.tabSlot}
            >
              {/* ── Active orb — absolutely positioned above pill, zero layout impact ── */}
              {isFocused ? (
                <View style={styles.orbAnchor} pointerEvents="none">
                  {/* Halo ring (white circle that creates the lifted ring effect) */}
                  <View
                    style={[
                      styles.orbHalo,
                      {
                        backgroundColor: pillSurface,
                        shadowColor: orbGreen,
                      },
                    ]}
                  >
                    {/* Green orb */}
                    <View style={[styles.orbInner, { backgroundColor: orbGreen }]}>
                      {/* Top-right accent glow */}
                      <View
                        style={[styles.orbAccent, { backgroundColor: orbHighlight }]}
                      />
                      {/* Top sheen */}
                      <View style={styles.orbSheen} />
                      <Ionicons name={iconName} size={24} color="#FFFFFF" />
                    </View>

                    {/* Badge on orb */}
                    {badge ? (
                      <View
                        style={[
                          styles.orbBadge,
                          { backgroundColor: theme.danger, borderColor: pillSurface },
                        ]}
                      >
                        <Text style={styles.badgeText}>{badge}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ) : null}

              {/* ── Icon area (always at same vertical position) ── */}
              <View style={styles.iconWrap}>
                {!isFocused ? (
                  <>
                    <Ionicons name={iconName} size={22} color={inactiveIconColor} />
                    {badge ? (
                      <View
                        style={[
                          styles.inlineBadge,
                          { backgroundColor: theme.danger, borderColor: pillSurface },
                        ]}
                      >
                        <Text style={styles.badgeText}>{badge}</Text>
                      </View>
                    ) : null}
                  </>
                ) : (
                  /* Spacer so active tab label sits at the same height as inactive */
                  <View style={styles.iconSpacer} />
                )}
              </View>

              {/* ── Label ── */}
              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  isFocused
                    ? { color: theme.primary, fontWeight: '800' }
                    : { color: inactiveTextColor, fontWeight: '500' },
                ]}
              >
                {item.label}
              </Text>

              {/* ── Active underbar ── */}
              <View
                style={[
                  styles.underbar,
                  { backgroundColor: isFocused ? theme.primary : 'transparent' },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  dock: {
    paddingTop: DOCK_PADDING_TOP,
    paddingHorizontal: Spacing.md,
    // Overflow visible so the orb can protrude above the pill
    overflow: 'visible',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 66,
    borderRadius: 33,
    paddingHorizontal: 4,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    shadowColor: '#052E16',
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 10,
    // Must be visible so the orb (absolute child) shows above pill top
    overflow: 'visible',
  },

  // Every tab occupies the same flex slot — layout never shifts
  tabSlot: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 6,
    // Clip nothing — orb must be allowed to overflow
    overflow: 'visible',
  },

  // The orb is absolutely positioned relative to tabSlot.
  // top: -(ORB_SIZE - ORB_LIFT) places it so the bottom of the halo sits at
  // the vertical midpoint of the pill, and the top protrudes ORB_LIFT px above.
  orbAnchor: {
    position: 'absolute',
    top: -(ORB_SIZE - ORB_LIFT),   // = -36 → orb bottom at pill midpoint area
    alignSelf: 'center',
    zIndex: 10,
  },
  orbHalo: {
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    padding: (ORB_SIZE - ORB_INNER) / 2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    elevation: 14,
  },
  orbInner: {
    width: ORB_INNER,
    height: ORB_INNER,
    borderRadius: ORB_INNER / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  orbAccent: {
    position: 'absolute',
    top: -10,
    right: -10,
    width: 36,
    height: 36,
    borderRadius: 18,
    opacity: 0.65,
  },
  orbSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '44%',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  orbBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },

  // Icon area — fixed height so the label row is always at the same Y
  iconWrap: {
    width: 28,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 2,
  },
  iconSpacer: {
    // Same height as the icon so the label doesn't jump up for active tab
    width: 28,
    height: 24,
  },
  inlineBadge: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },

  tabLabel: {
    fontSize: 10,
    letterSpacing: 0.1,
    marginBottom: 1,
  },

  underbar: {
    width: 22,
    height: 3,
    borderRadius: 2,
    marginTop: 2,
  },

  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    lineHeight: 11,
  },
});

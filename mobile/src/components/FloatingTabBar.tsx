import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { FontSize, Spacing } from '../constants/theme';

// ─── Public types ─────────────────────────────────────────────────────────────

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

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatBadgeCount(count?: number): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? '99+' : String(Math.floor(count));
}

// ─── Orb geometry ─────────────────────────────────────────────────────────────
//
// The active tab shows a green circle (orb) that is half inside the pill and
// half above it. We achieve this by absolutely positioning the orb on each
// tab slot so it has ZERO effect on flex layout — the tab buttons never move.
//
//  ORB_SIZE   = total diameter of the white halo ring
//  ORB_INNER  = diameter of the green circle inside the halo
//  ORB_LIFT   = how many px the top of the orb protrudes above the pill top
//               ORB_LIFT = ORB_SIZE / 2 → orb centre sits exactly on pill top
//               → bottom half inside pill, top half above
//
// The dock needs paddingTop ≥ ORB_LIFT so the protruding top half isn't clipped
// by whatever is above the tab bar.

const ORB_SIZE = 64;
const ORB_INNER = 54;
const ORB_LIFT = ORB_SIZE / 2; // = 32
const PILL_HEIGHT = 76;
const DOCK_PADDING_TOP = ORB_LIFT + 4; // = 36

// ─── Component ────────────────────────────────────────────────────────────────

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

  function handlePress(item: FloatingTabItemConfig, isFocused: boolean) {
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
  }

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
          const iconName = isFocused ? (item.activeIcon ?? item.icon) : item.icon;

          return (
            <Pressable
              key={item.name}
              onPress={() => handlePress(item, isFocused)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={item.accessibilityLabel ?? item.label}
              style={styles.tabSlot}
            >
              {/* ── Active orb — absolutely positioned, zero layout impact ── */}
              {isFocused ? (
                <View
                  style={styles.orbAnchor}
                  pointerEvents="none"
                >
                  {/* White halo ring */}
                  <View
                    style={[
                      styles.orbHalo,
                      {
                        backgroundColor: pillSurface,
                        shadowColor: orbGreen,
                      },
                    ]}
                  >
                    {/* Green circle */}
                    <View style={[styles.orbInner, { backgroundColor: orbGreen }]}>
                      <View style={[styles.orbAccent, { backgroundColor: orbHighlight }]} />
                      <View style={styles.orbSheen} />
                      <Ionicons name={iconName} size={26} color="#FFFFFF" />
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

              {/* ── Icon slot — same fixed height for active and inactive ── */}
              <View style={styles.iconSlot}>
                {isFocused ? (
                  // Invisible spacer — orb shows the icon, this keeps label Y aligned
                  <View style={styles.iconSpacer} />
                ) : (
                  <View style={styles.iconSpacer}>
                    <Ionicons name={iconName} size={23} color={inactiveIconColor} />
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
                  </View>
                )}
              </View>

              {/* ── Label — always rendered, same position ── */}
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
  // Outer container — paddingTop reserves space for the orb top-half protrusion
  dock: {
    paddingTop: DOCK_PADDING_TOP,
    paddingHorizontal: Spacing.md,
    overflow: 'visible',
  },

  // The pill itself — overflow visible so the orb (absolute child) shows above
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: PILL_HEIGHT,
    borderRadius: PILL_HEIGHT / 2,
    paddingHorizontal: 4,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    shadowColor: '#052E16',
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 10,
    overflow: 'visible',
  },

  // Every tab occupies an equal flex slot — NOTHING changes in layout when
  // the active tab changes. The orb is absolutely positioned so it does not
  // push or pull any sibling.
  tabSlot: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 8,
    overflow: 'visible',
  },

  // Orb anchor: position:absolute, centred over the tab slot, lifted so its
  // centre sits at the pill top edge (top half above pill, bottom half inside).
  //   top = -(ORB_SIZE - ORB_LIFT) = -(64 - 32) = -32
  //   This means: orb top at -32 from tabSlot top (= pill top),
  //               orb centre at -32 + 32 = 0 (= pill top),
  //               orb bottom at 0 + 32 = +32px inside the pill.
  orbAnchor: {
    position: 'absolute',
    top: -(ORB_SIZE - ORB_LIFT),
    alignSelf: 'center',
    zIndex: 10,
  },

  // White halo ring surrounding the green circle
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

  // Green circle
  orbInner: {
    width: ORB_INNER,
    height: ORB_INNER,
    borderRadius: ORB_INNER / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  // Subtle top-right accent glow inside orb
  orbAccent: {
    position: 'absolute',
    top: -10,
    right: -10,
    width: 36,
    height: 36,
    borderRadius: 18,
    opacity: 0.6,
  },

  // Top sheen gloss effect
  orbSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '44%',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },

  // Badge on the orb (top-right)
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

  // Fixed-height wrapper so icon and spacer occupy the same vertical space,
  // keeping the label at the same Y position regardless of active state.
  iconSlot: {
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },

  // The spacer (active) and icon container (inactive) share the same dimensions
  iconSpacer: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },

  // Badge next to the icon (inactive tabs)
  inlineBadge: {
    position: 'absolute',
    top: -2,
    right: -6,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },

  // Label below icon/spacer
  tabLabel: {
    fontSize: FontSize.xs,
    letterSpacing: 0.1,
    marginBottom: 1,
  },

  // Green underbar for the active tab
  underbar: {
    width: 36,
    height: 4,
    borderRadius: 4,
    marginTop: 3,
  },

  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    lineHeight: 11,
  },
});

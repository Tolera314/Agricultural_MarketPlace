import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { AnimatedPressable } from './AnimatedPressable';
import { Avatar } from './ui';
import { LanguageSelector } from './LanguageSelector';
import { HeaderProfileAvatar } from './HeaderProfileAvatar';

export function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export interface DashboardHeaderProps {
  title: string;
  onMenuPress: () => void;
  onNotificationPress?: () => void;
  unreadCount?: number;
  rightAction?: React.ReactNode;
}

export function DashboardHeader({
  title,
  onMenuPress,
  onNotificationPress,
  unreadCount = 0,
  rightAction,
}: DashboardHeaderProps) {
  const theme = useThemeColors();
  const surfaceBorder = theme.isDark ? theme.border : 'rgba(7, 92, 59, 0.08)';

  return (
    <View style={styles.headerRow}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Open menu"
        onPress={onMenuPress}
        activeOpacity={0.82}
        style={[
          styles.circleBtn,
          {
            backgroundColor: theme.surface,
            borderColor: surfaceBorder,
          },
        ]}
      >
        <Ionicons name="menu-outline" size={22} color={theme.primary} />
      </TouchableOpacity>

      <Text
        style={[styles.headerTitle, { color: theme.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {title}
      </Text>

      <View style={styles.headerRightGroup}>
        <LanguageSelector variant="compact" />
        {rightAction ? (
          rightAction
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            onPress={onNotificationPress}
            activeOpacity={0.82}
            style={[
              styles.circleBtn,
              {
                backgroundColor: theme.surface,
                borderColor: surfaceBorder,
              },
            ]}
          >
            <Ionicons name="notifications-outline" size={20} color={theme.primary} />
            {unreadCount > 0 ? (
              <View style={[styles.notifBadge, { backgroundColor: theme.danger }]}>
                <Text style={styles.notifBadgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        )}
        <HeaderProfileAvatar size={36} />
      </View>
    </View>
  );
}

export interface HeroStatusCardProps {
  label: string;
  headline: string;
  progress: number;
  rightBadge?: React.ReactNode;
  footerSlot?: React.ReactNode;
  onPress?: () => void;
}

export function HeroStatusCard({
  label,
  headline,
  progress,
  rightBadge,
  footerSlot,
  onPress,
}: HeroStatusCardProps) {
  const theme = useThemeColors();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));

  const baseBg = theme.isDark ? '#063220' : '#043C24';
  const midGlow = theme.isDark ? '#0A6E47' : '#0B7A43';
  const topRightGlow = theme.isDark ? '#10B981' : '#1AA34A';

  const cardBody = (
    <View style={[styles.heroCard, { backgroundColor: baseBg }]}>
      {/* Layered soft radial glows replicate the smooth forest-to-emerald gradient */}
      <View style={[styles.heroGlowCenter, { backgroundColor: midGlow }]} />
      <View style={[styles.heroGlowTopRight, { backgroundColor: topRightGlow }]} />
      <View style={styles.heroGlowHighlight} />

      <View style={styles.heroTopRow}>
        <Text style={styles.heroLabel} numberOfLines={1}>
          {label}
        </Text>
        {rightBadge}
      </View>

      <Text style={styles.heroHeadline} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
        {headline}
      </Text>

      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${Math.round(clamped * 100)}%`,
            },
          ]}
        />
      </View>

      {footerSlot ? <View style={styles.heroFooter}>{footerSlot}</View> : null}
    </View>
  );

  if (onPress) {
    return (
      <AnimatedPressable onPress={onPress} scaleTo={0.98} style={styles.heroOuter}>
        {cardBody}
      </AnimatedPressable>
    );
  }
  return <View style={styles.heroOuter}>{cardBody}</View>;
}

export function DashboardSearchPill({
  placeholder,
  onPress,
}: {
  placeholder: string;
  onPress: () => void;
}) {
  const theme = useThemeColors();
  const borderColor = theme.isDark ? theme.border : 'rgba(7, 92, 59, 0.08)';

  return (
    <AnimatedPressable
      onPress={onPress}
      scaleTo={0.985}
      style={[
        styles.searchPill,
        {
          backgroundColor: theme.surface,
          borderColor,
        },
      ]}
    >
      <Ionicons name="search-outline" size={19} color={theme.text} />
      <Text style={[styles.searchPlaceholder, { color: theme.textMuted }]} numberOfLines={1}>
        {placeholder}
      </Text>
    </AnimatedPressable>
  );
}

export interface QuickActionTileConfig {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  badgeCount?: number;
  onPress: () => void;
}

export function QuickActionGrid({ items }: { items: readonly QuickActionTileConfig[] }) {
  const theme = useThemeColors();
  const borderColor = theme.isDark ? theme.border : 'rgba(7, 92, 59, 0.07)';

  return (
    <View style={styles.tileGrid}>
      {items.map((item) => {
        const badge =
          typeof item.badgeCount === 'number' && item.badgeCount > 0
            ? item.badgeCount > 99
              ? '99+'
              : String(item.badgeCount)
            : null;
        return (
          <AnimatedPressable
            key={item.id}
            onPress={item.onPress}
            scaleTo={0.965}
            style={[
              styles.tileCard,
              {
                backgroundColor: theme.surface,
                borderColor,
              },
            ]}
          >
            <View style={[styles.tileIconBox, { backgroundColor: theme.primaryTint }]}>
              <Ionicons name={item.icon} size={21} color={theme.primary} />
            </View>
            <Text style={[styles.tileLabel, { color: theme.text }]} numberOfLines={1}>
              {item.label}
            </Text>
            {badge ? (
              <View style={[styles.tileBadge, { backgroundColor: theme.danger }]}>
                <Text style={styles.tileBadgeText}>{badge}</Text>
              </View>
            ) : null}
          </AnimatedPressable>
        );
      })}
    </View>
  );
}

export interface DashboardActivityRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  rightText?: string;
  rightSubtext?: string;
  iconColor?: string;
  iconTint?: string;
  rightColor?: string;
  onPress?: () => void;
  footer?: React.ReactNode;
}

export function DashboardActivityRow({
  icon,
  title,
  subtitle,
  rightText,
  rightSubtext,
  iconColor,
  iconTint,
  rightColor,
  onPress,
  footer,
}: DashboardActivityRowProps) {
  const theme = useThemeColors();
  const borderColor = theme.isDark ? theme.border : 'rgba(7, 92, 59, 0.07)';

  const body = (
    <View
      style={[
        styles.activityRowCard,
        {
          backgroundColor: theme.surface,
          borderColor,
        },
      ]}
    >
      <View style={styles.activityMain}>
        <View
          style={[
            styles.activityIconBox,
            { backgroundColor: iconTint ?? theme.primaryTint },
          ]}
        >
          <Ionicons name={icon} size={21} color={iconColor ?? theme.primary} />
        </View>
        <View style={styles.activityTextCol}>
          <Text style={[styles.activityTitle, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.activitySubtitle, { color: theme.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        {rightText || rightSubtext ? (
          <View style={styles.activityRight}>
            {rightText ? (
              <Text
                style={[styles.activityRightText, { color: rightColor ?? theme.text }]}
                numberOfLines={1}
              >
                {rightText}
              </Text>
            ) : null}
            {rightSubtext ? (
              <Text style={[styles.activityRightSub, { color: theme.textMuted }]} numberOfLines={1}>
                {rightSubtext}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      {footer ? <View style={styles.activityFooter}>{footer}</View> : null}
    </View>
  );

  if (onPress) {
    return (
      <AnimatedPressable onPress={onPress} scaleTo={0.985}>
        {body}
      </AnimatedPressable>
    );
  }
  return body;
}

export interface QuickMenuItem {
  id: string;
  label: string;
  subtitle?: string;
  icon: keyof typeof Ionicons.glyphMap;
  badgeCount?: number;
  onPress: () => void;
}

export function DashboardQuickMenuModal({
  visible,
  onClose,
  userName,
  userRoleLabel,
  avatarUrl,
  items,
  headerSlot,
}: {
  visible: boolean;
  onClose: () => void;
  userName: string;
  userRoleLabel: string;
  avatarUrl?: string | null;
  items: readonly QuickMenuItem[];
  headerSlot?: React.ReactNode;
}) {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.menuBackdrop}>
        <Pressable style={styles.menuScrim} onPress={onClose} />
        <View
          style={[
            styles.menuSheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingTop: Math.max(insets.top + Spacing.md, Spacing.xl),
              paddingBottom: Math.max(insets.bottom + Spacing.lg, Spacing.xl),
            },
          ]}
        >
          <View style={[styles.menuHeader, { borderBottomColor: theme.border }]}>
            <Avatar uri={avatarUrl} name={userName} size={44} />
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <Text style={[styles.menuName, { color: theme.text }]} numberOfLines={1}>
                {userName}
              </Text>
              <Text style={[styles.menuRole, { color: theme.primary }]}>
                {userRoleLabel}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel="Close menu"
              style={[styles.menuCloseBtn, { backgroundColor: theme.surfaceAlt }]}
            >
              <Ionicons name="close" size={20} color={theme.text} />
            </TouchableOpacity>
          </View>

          {headerSlot ? <View style={styles.menuHeaderSlot}>{headerSlot}</View> : null}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.menuList}
          >
            {items.map((item) => (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.78}
                onPress={() => {
                  onClose();
                  item.onPress();
                }}
                style={[
                  styles.menuRow,
                  { backgroundColor: theme.surfaceAlt },
                ]}
              >
                <View style={[styles.menuIconWrap, { backgroundColor: theme.primaryTint }]}>
                  <Ionicons name={item.icon} size={19} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuItemLabel, { color: theme.text }]}>
                    {item.label}
                  </Text>
                  {item.subtitle ? (
                    <Text style={[styles.menuItemSub, { color: theme.textMuted }]} numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  ) : null}
                </View>
                {item.badgeCount && item.badgeCount > 0 ? (
                  <View style={[styles.menuBadge, { backgroundColor: theme.danger }]}>
                    <Text style={styles.tileBadgeText}>
                      {item.badgeCount > 99 ? '99+' : item.badgeCount}
                    </Text>
                  </View>
                ) : (
                  <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#052E16',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  headerTitle: {
    flex: 1,
    fontSize: FontSize.xl,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  notifBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  notifBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  heroOuter: {
    marginBottom: Spacing.lg,
  },
  heroCard: {
    overflow: 'hidden',
    borderRadius: 24,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.xl - 2,
    shadowColor: '#043C24',
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  heroGlowCenter: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    top: -60,
    left: '28%',
    opacity: 0.55,
  },
  heroGlowTopRight: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    top: -70,
    right: -50,
    opacity: 0.85,
  },
  heroGlowHighlight: {
    position: 'absolute',
    top: -40,
    right: 24,
    width: 140,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  heroLabel: {
    flex: 1,
    color: 'rgba(236, 253, 245, 0.88)',
    fontSize: FontSize.xs + 1,
    fontWeight: '600',
  },
  heroHeadline: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 4,
    marginBottom: Spacing.lg - 2,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.26)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  heroFooter: {
    marginTop: Spacing.md,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md - 2,
    height: 50,
    borderRadius: Radius.full,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
    shadowColor: '#052E16',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: FontSize.sm + 1,
    fontWeight: '500',
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  tileCard: {
    width: '48.2%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: 20,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: Spacing.md + 2,
    position: 'relative',
    shadowColor: '#052E16',
    shadowOpacity: 0.045,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  tileIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    flex: 1,
    fontSize: FontSize.md,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  tileBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  tileBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  activityRowCard: {
    borderRadius: 20,
    borderWidth: Platform.OS === 'android' ? 0.8 : 0.6,
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: Spacing.md + 2,
    shadowColor: '#052E16',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  activityMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  activityIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTextCol: {
    flex: 1,
    minWidth: 0,
  },
  activityTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  activitySubtitle: {
    fontSize: FontSize.xs + 1,
    fontWeight: '500',
    marginTop: 2,
  },
  activityRight: {
    alignItems: 'flex-end',
    marginLeft: Spacing.sm,
  },
  activityRightText: {
    fontSize: FontSize.sm + 1,
    fontWeight: '800',
  },
  activityRightSub: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    marginTop: 2,
  },
  activityFooter: {
    marginTop: Spacing.sm + 2,
    paddingTop: Spacing.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(7, 92, 59, 0.12)',
  },
  menuBackdrop: {
    flex: 1,
    flexDirection: 'row',
  },
  menuScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(4, 24, 15, 0.45)',
  },
  menuSheet: {
    width: '82%',
    maxWidth: 340,
    height: '100%',
    borderRightWidth: 1,
    paddingHorizontal: Spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 4, height: 0 },
    elevation: 16,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    marginBottom: Spacing.md,
  },
  menuName: {
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  menuRole: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    marginTop: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  menuCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuHeaderSlot: {
    marginBottom: Spacing.md,
  },
  menuList: {
    gap: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
  },
  menuIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemLabel: {
    fontSize: FontSize.sm + 1,
    fontWeight: '700',
  },
  menuItemSub: {
    fontSize: FontSize.xs,
    marginTop: 1,
  },
  menuBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { useReducedMotion } from '../utils/motion';
import { AnimatedPressable } from './AnimatedPressable';

export function DashboardSkeleton() {
  const theme = useThemeColors();
  const reducedMotion = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(reducedMotion ? 0.7 : 0.45));

  useEffect(() => {
    if (reducedMotion || typeof Animated?.loop !== 'function') {
      pulse.setValue(0.7);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion]);

  const blockStyle = { backgroundColor: theme.border, opacity: pulse };

  return (
    <View style={[styles.skeletonScreen, { backgroundColor: theme.background }]}>
      <View style={styles.skelHeader}>
        <Animated.View style={[styles.skelCircle, blockStyle]} />
        <View style={{ flex: 1, gap: 6 }}>
          <Animated.View style={[styles.skelLineWide, blockStyle]} />
          <Animated.View style={[styles.skelLineShort, blockStyle]} />
        </View>
        <Animated.View style={[styles.skelIconBtn, blockStyle]} />
      </View>

      <Animated.View style={[styles.skelHero, blockStyle]} />

      <View style={styles.skelGrid}>
        <Animated.View style={[styles.skelTile, blockStyle]} />
        <Animated.View style={[styles.skelTile, blockStyle]} />
        <Animated.View style={[styles.skelTile, blockStyle]} />
        <Animated.View style={[styles.skelTile, blockStyle]} />
      </View>

      <Animated.View style={[styles.skelCard, blockStyle]} />
      <Animated.View style={[styles.skelCard, blockStyle]} />
    </View>
  );
}

export interface VerificationBannerProps {
  status?: string | null;
  note?: string | null;
  justSubmitted?: boolean;
  onPress: () => void;
}

export function VerificationBanner({
  status,
  note,
  justSubmitted = false,
  onPress,
}: VerificationBannerProps) {
  const theme = useThemeColors();
  const upper = String(status || '').toUpperCase();
  if (upper === 'VERIFIED' && !justSubmitted) return null;

  const isRejected = upper === 'REJECTED';
  const bg = isRejected ? theme.dangerBg : justSubmitted ? theme.successBg : theme.warningBg;
  const accent = isRejected ? theme.danger : justSubmitted ? theme.success : theme.warning;
  const title = isRejected
    ? 'KYC Verification Returned'
    : justSubmitted
    ? 'KYC Submitted — Pending Review'
    : `Verification: ${upper ? upper.replace(/_/g, ' ') : 'PENDING REVIEW'}`;

  const body = isRejected
    ? note || 'Tap to review feedback and resubmit your documents.'
    : 'Our team is reviewing your profile. Tap to view status or edit details.';

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.banner, { backgroundColor: bg, borderColor: accent + '44' }]}
    >
      <View style={[styles.bannerIcon, { backgroundColor: accent + '20' }]}>
        <Ionicons
          name={isRejected ? 'alert-circle' : justSubmitted ? 'checkmark-circle' : 'shield-checkmark-outline'}
          size={18}
          color={accent}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.bannerTitle, { color: accent }]}>{title}</Text>
        <Text style={[styles.bannerBody, { color: theme.textSecondary }]} numberOfLines={2}>
          {body}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={accent} />
    </TouchableOpacity>
  );
}

export interface KpiTileProps {
  label: string;
  value: string | number;
  icon: keyof typeof Ionicons.glyphMap;
  tint?: string;
  iconColor?: string;
  subtitle?: string;
  onPress?: () => void;
}

export function KpiTile({
  label,
  value,
  icon,
  tint,
  iconColor,
  subtitle,
  onPress,
}: KpiTileProps) {
  const theme = useThemeColors();
  const resolvedTint = tint ?? theme.primaryTint;
  const resolvedIconColor = iconColor ?? theme.primary;

  const inner = (
    <>
      <View style={styles.kpiTop}>
        <View style={[styles.kpiIcon, { backgroundColor: resolvedTint }]}>
          <Ionicons name={icon} size={18} color={resolvedIconColor} />
        </View>
        {onPress ? <Ionicons name="chevron-forward" size={14} color={theme.textMuted} /> : null}
      </View>
      <Text style={[styles.kpiValue, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.kpiLabel, { color: theme.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
      {subtitle ? (
        <Text style={[styles.kpiSub, { color: theme.textMuted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </>
  );

  const cardStyle = [
    styles.kpiTile,
    { backgroundColor: theme.surface, borderColor: theme.border },
  ];

  if (onPress) {
    return (
      <AnimatedPressable style={cardStyle} onPress={onPress}>
        {inner}
      </AnimatedPressable>
    );
  }
  return <View style={cardStyle}>{inner}</View>;
}

const styles = StyleSheet.create({
  skeletonScreen: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    paddingTop: 56,
    gap: Spacing.md,
  },
  skelHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm },
  skelCircle: { width: 46, height: 46, borderRadius: 23 },
  skelLineWide: { height: 14, width: '58%', borderRadius: 7 },
  skelLineShort: { height: 11, width: '36%', borderRadius: 6 },
  skelIconBtn: { width: 40, height: 40, borderRadius: 20 },
  skelHero: { height: 132, borderRadius: Radius.xxl },
  skelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  skelTile: { width: '48.5%', height: 96, borderRadius: Radius.xl },
  skelCard: { height: 84, borderRadius: Radius.xl },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  bannerIcon: {
    width: 34,
    height: 34,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: { fontSize: FontSize.xs, fontWeight: '800' },
  bannerBody: { fontSize: FontSize.xs, marginTop: 2 },
  kpiTile: {
    width: '48.5%',
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    shadowColor: '#052E16',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  kpiTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  kpiIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  kpiValue: { fontSize: FontSize.xl, fontWeight: '800' },
  kpiLabel: { fontSize: FontSize.xs, fontWeight: '700', marginTop: 2 },
  kpiSub: { fontSize: 10, marginTop: 2 },
});

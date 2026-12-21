import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';

export function DashboardSkeleton() {
  const pulse = useState(() => new Animated.Value(0.45))[0];

  useEffect(() => {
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
  }, [pulse]);

  return (
    <View style={styles.skeletonScreen}>
      <View style={styles.skelHeader}>
        <Animated.View style={[styles.skelCircle, { opacity: pulse }]} />
        <View style={{ flex: 1, gap: 6 }}>
          <Animated.View style={[styles.skelLineWide, { opacity: pulse }]} />
          <Animated.View style={[styles.skelLineShort, { opacity: pulse }]} />
        </View>
        <Animated.View style={[styles.skelIconBtn, { opacity: pulse }]} />
      </View>

      <Animated.View style={[styles.skelHero, { opacity: pulse }]} />

      <View style={styles.skelGrid}>
        <Animated.View style={[styles.skelTile, { opacity: pulse }]} />
        <Animated.View style={[styles.skelTile, { opacity: pulse }]} />
        <Animated.View style={[styles.skelTile, { opacity: pulse }]} />
        <Animated.View style={[styles.skelTile, { opacity: pulse }]} />
      </View>

      <Animated.View style={[styles.skelCard, { opacity: pulse }]} />
      <Animated.View style={[styles.skelCard, { opacity: pulse }]} />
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
  const upper = String(status || '').toUpperCase();
  if (upper === 'VERIFIED' && !justSubmitted) return null;

  const isRejected = upper === 'REJECTED';
  const bg = isRejected ? Colors.dangerBg : justSubmitted ? Colors.successBg : Colors.warningBg;
  const accent = isRejected ? Colors.danger : justSubmitted ? Colors.success : Colors.warning;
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
        <Text style={[styles.bannerTitle, { color: isRejected ? '#991B1B' : justSubmitted ? '#065F46' : '#92400E' }]}>
          {title}
        </Text>
        <Text style={styles.bannerBody} numberOfLines={2}>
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
  tint = Colors.primaryLight,
  iconColor = Colors.primary,
  subtitle,
  onPress,
}: KpiTileProps) {
  const inner = (
    <>
      <View style={styles.kpiTop}>
        <View style={[styles.kpiIcon, { backgroundColor: tint }]}>
          <Ionicons name={icon} size={18} color={iconColor} />
        </View>
        {onPress ? <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} /> : null}
      </View>
      <Text style={styles.kpiValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.kpiLabel} numberOfLines={1}>
        {label}
      </Text>
      {subtitle ? (
        <Text style={styles.kpiSub} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity style={styles.kpiTile} onPress={onPress} activeOpacity={0.85}>
        {inner}
      </TouchableOpacity>
    );
  }
  return <View style={styles.kpiTile}>{inner}</View>;
}

const styles = StyleSheet.create({
  skeletonScreen: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.lg,
    paddingTop: 56,
    gap: Spacing.md,
  },
  skelHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm },
  skelCircle: { width: 46, height: 46, borderRadius: 23, backgroundColor: Colors.border },
  skelLineWide: { height: 14, width: '58%', borderRadius: 7, backgroundColor: Colors.border },
  skelLineShort: { height: 11, width: '36%', borderRadius: 6, backgroundColor: Colors.border },
  skelIconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.border },
  skelHero: { height: 132, borderRadius: Radius.xxl, backgroundColor: Colors.border },
  skelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  skelTile: { width: '48.5%', height: 96, borderRadius: Radius.xl, backgroundColor: Colors.border },
  skelCard: { height: 84, borderRadius: Radius.xl, backgroundColor: Colors.border },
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
  bannerBody: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  kpiTile: {
    width: '48.5%',
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    shadowColor: '#052E16',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  kpiTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  kpiIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  kpiValue: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  kpiLabel: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary, marginTop: 2 },
  kpiSub: { fontSize: 10, color: Colors.textMuted, marginTop: 2 },
});

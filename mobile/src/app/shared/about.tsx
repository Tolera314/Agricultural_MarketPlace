import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buyerApi } from '../../services/buyerApi';
import { unwrapResponse } from '../../utils/format';
import { useThemeColors } from '../../constants/theme';
import { FontSize, Radius, Spacing } from '../../constants/theme';

interface PlatformStats {
  verifiedFarmersCount: number;
  activeBuyersCount: number;
  activeCitiesCount: number;
  totalProductsCount: number;
  deliverySuccessRatePct: number;
  finishedDeliveriesCount: number;
}

const MISSION_POINTS = [
  { icon: 'shield-checkmark-outline' as const, label: 'Verified Growers', desc: 'Every farmer is KYC-verified and ID-approved before they can list produce.' },
  { icon: 'location-outline' as const, label: 'GPS-Powered Discovery', desc: 'Find farms and produce sorted by real distance from your location.' },
  { icon: 'cash-outline' as const, label: 'Ethiopian Payments', desc: 'Secure Chapa integration — Telebirr, CBE Birr, and bank transfers.' },
  { icon: 'people-outline' as const, label: 'Community First', desc: 'Direct farm-to-buyer channel keeps more money in farmers\' pockets.' },
  { icon: 'bus-outline' as const, label: 'Intercity Freight', desc: 'Bulk logistics across Ethiopian cities for large-volume buyers.' },
  { icon: 'sparkles-outline' as const, label: 'AI Assistant', desc: 'Ask our AI anything about products, prices, or delivery — 24/7.' },
];

export default function AboutScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    buyerApi
      .publicOverview()
      .then((res) => {
        const payload = unwrapResponse<{ stats?: PlatformStats }>(res as never);
        if (payload?.stats) setStats(payload.stats);
      })
      .catch(() => {})
      .finally(() => setStatsLoading(false));
  }, []);

  const statItems = stats
    ? [
        { label: 'Verified Farmers', value: stats.verifiedFarmersCount, icon: 'people-outline' as const },
        { label: 'Active Buyers', value: stats.activeBuyersCount, icon: 'person-outline' as const },
        { label: 'Ethiopian Cities', value: stats.activeCitiesCount, icon: 'location-outline' as const },
        { label: 'Products Listed', value: stats.totalProductsCount, icon: 'leaf-outline' as const },
        { label: 'Deliveries Done', value: stats.finishedDeliveriesCount, icon: 'bicycle-outline' as const },
        { label: 'Delivery Success', value: `${stats.deliverySuccessRatePct}%`, icon: 'checkmark-circle-outline' as const },
      ]
    : [];

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.background,
            borderBottomColor: theme.border,
            paddingTop: insets.top + 8,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>About AgriMarket</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={[styles.heroBanner, { backgroundColor: theme.isDark ? '#0A2518' : '#065F46' }]}>
          <View style={styles.heroIconRow}>
            <Ionicons name="leaf" size={32} color="#fff" />
          </View>
          <Text style={styles.heroTitle}>AgriMarket Ethiopia</Text>
          <Text style={styles.heroSub}>
            Ethiopia's trusted farm-direct marketplace — connecting verified growers with buyers across every region.
          </Text>
        </View>

        {/* Mission */}
        <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>OUR MISSION</Text>
        <View style={[styles.missionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.missionText, { color: theme.text }]}>
            We eliminate the middleman between Ethiopian farmers and consumers — giving growers fair prices and buyers direct access to the freshest seasonal produce, backed by GPS logistics and verified identity.
          </Text>
        </View>

        {/* Live stats */}
        <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: Spacing.xl }]}>
          PLATFORM IN NUMBERS
        </Text>
        {statsLoading ? (
          <View style={styles.statsLoading}>
            <ActivityIndicator color={theme.primary} />
          </View>
        ) : (
          <View style={styles.statsGrid}>
            {statItems.map((s) => (
              <View
                key={s.label}
                style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <View style={[styles.statIconWrap, { backgroundColor: theme.primaryTint }]}>
                  <Ionicons name={s.icon} size={18} color={theme.primary} />
                </View>
                <Text style={[styles.statValue, { color: theme.text }]}>
                  {typeof s.value === 'number' ? s.value.toLocaleString() : s.value}
                </Text>
                <Text style={[styles.statLabel, { color: theme.textMuted }]}>{s.label}</Text>
              </View>
            ))}
          </View>
        )}

        {/* What we offer */}
        <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: Spacing.xl }]}>
          WHAT WE OFFER
        </Text>
        {MISSION_POINTS.map((point) => (
          <View
            key={point.label}
            style={[styles.pointRow, { borderBottomColor: theme.border }]}
          >
            <View style={[styles.pointIconWrap, { backgroundColor: theme.primaryTint }]}>
              <Ionicons name={point.icon} size={20} color={theme.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.pointLabel, { color: theme.text }]}>{point.label}</Text>
              <Text style={[styles.pointDesc, { color: theme.textSecondary }]}>{point.desc}</Text>
            </View>
          </View>
        ))}

        {/* CTA row */}
        <View style={styles.ctaRow}>
          <TouchableOpacity
            style={[styles.ctaPrimary, { backgroundColor: theme.primary }]}
            onPress={() => router.push('/(buyer)/browse')}
            activeOpacity={0.88}
          >
            <Text style={[styles.ctaPrimaryText, { color: theme.primaryOnDarkText }]}>
              Browse Marketplace
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.ctaOutline, { borderColor: theme.primary }]}
            onPress={() => router.push('/shared/how-it-works')}
            activeOpacity={0.88}
          >
            <Text style={[styles.ctaOutlineText, { color: theme.primary }]}>How It Works</Text>
          </TouchableOpacity>
        </View>

        {/* Legal links */}
        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'terms' } })}>
            <Text style={[styles.legalLink, { color: theme.primary }]}>Terms of Service</Text>
          </TouchableOpacity>
          <Text style={[styles.legalDot, { color: theme.textMuted }]}>·</Text>
          <TouchableOpacity onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'privacy' } })}>
            <Text style={[styles.legalLink, { color: theme.primary }]}>Privacy Policy</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: FontSize.lg, fontWeight: '800' },
  content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },

  heroBanner: {
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.xl,
    alignItems: 'flex-start',
  },
  heroIconRow: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  heroTitle: { color: '#fff', fontSize: FontSize.xxl, fontWeight: '800', marginBottom: 8 },
  heroSub: { color: 'rgba(255,255,255,0.80)', fontSize: FontSize.sm, lineHeight: 20 },

  sectionLabel: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: Spacing.md,
  },

  missionCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
  },
  missionText: { fontSize: FontSize.md, lineHeight: 24 },

  statsLoading: { paddingVertical: Spacing.xl, alignItems: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  statCard: {
    width: '30%',
    flexGrow: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  statIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  statValue: { fontSize: FontSize.lg, fontWeight: '900' },
  statLabel: { fontSize: FontSize.xs, textAlign: 'center' },

  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pointIconWrap: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  pointLabel: { fontSize: FontSize.sm + 1, fontWeight: '700', marginBottom: 2 },
  pointDesc: { fontSize: FontSize.sm, lineHeight: 19 },

  ctaRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl },
  ctaPrimary: {
    flex: 1,
    height: 50,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaPrimaryText: { fontSize: FontSize.sm + 1, fontWeight: '800' },
  ctaOutline: {
    flex: 1,
    height: 50,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaOutlineText: { fontSize: FontSize.sm + 1, fontWeight: '800' },

  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xl,
  },
  legalLink: { fontSize: FontSize.sm, fontWeight: '600' },
  legalDot: { fontSize: FontSize.sm },
});

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '../../constants/theme';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { API_BASE_URL } from '../../services/api';
import { unwrapResponse } from '../../utils/format';

// ─── Types (mirror backend AboutContent) ─────────────────────────────────────

interface AboutTeamMember {
  id: string;
  name: string;
  title: string;
  imageUrl: string | null;
  bio?: string | null;
  order: number;
}

interface AboutContent {
  headline: string;
  description: string;
  mission: string;
  vision: string;
  teamMembers: AboutTeamMember[];
  updatedAt: string;
}

interface PlatformStats {
  verifiedFarmersCount: number;
  activeBuyersCount: number;
  activeCitiesCount: number;
  totalProductsCount: number;
  deliverySuccessRatePct: number;
  finishedDeliveriesCount: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const PILLARS = [
  { icon: 'shield-checkmark-outline' as const, label: 'Verified Growers', desc: 'Every farmer is KYC-verified before listing.' },
  { icon: 'location-outline' as const, label: 'GPS Discovery', desc: 'Produce sorted by real distance from you.' },
  { icon: 'cash-outline' as const, label: 'Chapa Payments', desc: 'Telebirr, CBE Birr, and bank transfers.' },
  { icon: 'people-outline' as const, label: 'Community First', desc: 'Direct farm-to-buyer keeps more money with farmers.' },
  { icon: 'bus-outline' as const, label: 'Intercity Freight', desc: 'Bulk logistics across Ethiopian cities.' },
  { icon: 'sparkles-outline' as const, label: 'AI Assistant', desc: '24/7 answers about products, prices, and delivery.' },
];

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function AboutSkeleton() {
  const theme = useThemeColors();
  const bg = theme.isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  return (
    <View style={{ flex: 1, backgroundColor: theme.background, padding: Spacing.lg }}>
      <View style={[styles.skRow, { backgroundColor: bg, width: '60%', height: 20 }]} />
      <View style={[styles.skRow, { backgroundColor: bg, width: '100%', height: 90, marginTop: Spacing.md }]} />
      <View style={[styles.skRow, { backgroundColor: bg, width: '100%', height: 60, marginTop: Spacing.md }]} />
      <View style={[styles.skRow, { backgroundColor: bg, width: '100%', height: 60, marginTop: Spacing.md }]} />
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function AboutScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [about, setAbout] = useState<AboutContent | null>(null);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aboutRes, statsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/superadmin/about`).then((r) => r.json()),
        fetch(`${API_BASE_URL}/api/buyer/public-overview`).then((r) => r.json()),
      ]);
      const aboutData = aboutRes?.data as AboutContent | null;
      setAbout(aboutData);
      const statsPayload = unwrapResponse<{ stats?: PlatformStats }>(statsRes);
      if (statsPayload?.stats) setStats(statsPayload.stats);
    } catch (e: unknown) {
      setError((e as Error).message || 'Failed to load about page.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const statItems = stats
    ? [
        { label: 'Verified Farmers', value: stats.verifiedFarmersCount, icon: 'people-outline' as const },
        { label: 'Active Buyers', value: stats.activeBuyersCount, icon: 'person-outline' as const },
        { label: 'Ethiopian Cities', value: stats.activeCitiesCount, icon: 'location-outline' as const },
        { label: 'Products Listed', value: stats.totalProductsCount, icon: 'leaf-outline' as const },
        { label: 'Deliveries Done', value: stats.finishedDeliveriesCount, icon: 'bicycle-outline' as const },
        { label: 'Success Rate', value: `${stats.deliverySuccessRatePct}%`, icon: 'checkmark-circle-outline' as const },
      ]
    : [];

  if (loading) return <AboutSkeleton />;

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: theme.background, borderBottomColor: theme.border, paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>About AgriMarket</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} showsVerticalScrollIndicator={false}>

        {/* Error banner */}
        {error && (
          <View style={[styles.errorRow, { backgroundColor: theme.dangerBg }]}>
            <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            <TouchableOpacity onPress={load}>
              <Text style={[styles.retryText, { color: theme.danger }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Hero banner */}
        <View style={[styles.hero, { backgroundColor: theme.isDark ? '#0A2518' : Colors.primaryDark }]}>
          <View style={styles.heroIcon}>
            <Ionicons name="leaf" size={30} color="#fff" />
          </View>
          <Text style={styles.heroTitle}>{about?.headline ?? 'AgriMarket Ethiopia'}</Text>
          <Text style={styles.heroSub}>{about?.description ?? "Ethiopia's trusted farm-direct marketplace."}</Text>
        </View>

        {/* Mission & Vision */}
        {(about?.mission || about?.vision) && (
          <>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>OUR PURPOSE</Text>
            {about.mission ? (
              <View style={[styles.purposeCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.purposeIconWrap, { backgroundColor: theme.primaryTint }]}>
                  <Ionicons name="flag-outline" size={18} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.purposeLabel, { color: theme.text }]}>Mission</Text>
                  <Text style={[styles.purposeText, { color: theme.textSecondary }]}>{about.mission}</Text>
                </View>
              </View>
            ) : null}
            {about.vision ? (
              <View style={[styles.purposeCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={[styles.purposeIconWrap, { backgroundColor: theme.primaryTint }]}>
                  <Ionicons name="eye-outline" size={18} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.purposeLabel, { color: theme.text }]}>Vision</Text>
                  <Text style={[styles.purposeText, { color: theme.textSecondary }]}>{about.vision}</Text>
                </View>
              </View>
            ) : null}
          </>
        )}

        {/* Live stats */}
        {statItems.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: Spacing.xl }]}>PLATFORM IN NUMBERS</Text>
            <View style={styles.statsGrid}>
              {statItems.map((s) => (
                <View key={s.label} style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={[styles.statIcon, { backgroundColor: theme.primaryTint }]}>
                    <Ionicons name={s.icon} size={17} color={theme.primary} />
                  </View>
                  <Text style={[styles.statValue, { color: theme.text }]}>
                    {typeof s.value === 'number' ? s.value.toLocaleString() : s.value}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.textMuted }]}>{s.label}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {/* What we offer */}
        <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: Spacing.xl }]}>WHAT WE OFFER</Text>
        {PILLARS.map((p) => (
          <View key={p.label} style={[styles.pillarRow, { borderBottomColor: theme.border }]}>
            <View style={[styles.pillarIcon, { backgroundColor: theme.primaryTint }]}>
              <Ionicons name={p.icon} size={20} color={theme.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.pillarLabel, { color: theme.text }]}>{p.label}</Text>
              <Text style={[styles.pillarDesc, { color: theme.textSecondary }]}>{p.desc}</Text>
            </View>
          </View>
        ))}

        {/* Team */}
        {about?.teamMembers && about.teamMembers.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: Spacing.xl }]}>OUR TEAM</Text>
            <FlatList
              data={[...about.teamMembers].sort((a, b) => a.order - b.order)}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={(m) => m.id}
              contentContainerStyle={{ gap: Spacing.md, paddingRight: Spacing.lg }}
              scrollEnabled
              nestedScrollEnabled
              renderItem={({ item }) => (
                <View style={[styles.memberCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  {item.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={styles.memberPhoto} />
                  ) : (
                    <View style={[styles.memberPhoto, styles.memberPhotoPlaceholder, { backgroundColor: theme.primaryTint }]}>
                      <Ionicons name="person" size={28} color={theme.primary} />
                    </View>
                  )}
                  <Text style={[styles.memberName, { color: theme.text }]} numberOfLines={1}>{item.name}</Text>
                  <Text style={[styles.memberTitle, { color: theme.primary }]} numberOfLines={1}>{item.title}</Text>
                  {item.bio ? (
                    <Text style={[styles.memberBio, { color: theme.textSecondary }]} numberOfLines={3}>{item.bio}</Text>
                  ) : null}
                </View>
              )}
            />
          </>
        )}

        {/* CTA */}
        <View style={styles.ctaRow}>
          <TouchableOpacity style={[styles.ctaPrimary, { backgroundColor: theme.primary }]} onPress={() => router.push('/(buyer)/browse')} activeOpacity={0.88}>
            <Text style={[styles.ctaText, { color: theme.primaryOnDarkText }]}>Browse Marketplace</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.ctaOutline, { borderColor: theme.primary }]} onPress={() => router.push('/shared/how-it-works')} activeOpacity={0.88}>
            <Text style={[styles.ctaOutlineText, { color: theme.primary }]}>How It Works</Text>
          </TouchableOpacity>
        </View>

        {/* Legal */}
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

  skRow: { borderRadius: Radius.md },

  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    marginBottom: Spacing.md,
  },
  errorText: { flex: 1, fontSize: FontSize.xs + 1, fontWeight: '600' },
  retryText: { fontSize: FontSize.xs + 1, fontWeight: '800' },

  hero: {
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.xl,
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  heroTitle: { color: '#fff', fontSize: FontSize.xxl, fontWeight: '800', marginBottom: 6 },
  heroSub: { color: 'rgba(255,255,255,0.80)', fontSize: FontSize.sm, lineHeight: 20 },

  sectionLabel: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    letterSpacing: 1.1,
    marginBottom: Spacing.md,
  },

  purposeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  purposeIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  purposeLabel: { fontSize: FontSize.sm + 1, fontWeight: '800', marginBottom: 4 },
  purposeText: { fontSize: FontSize.sm, lineHeight: 20 },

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
  statIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  statValue: { fontSize: FontSize.lg, fontWeight: '900' },
  statLabel: { fontSize: FontSize.xs, textAlign: 'center' },

  pillarRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pillarIcon: { width: 40, height: 40, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  pillarLabel: { fontSize: FontSize.sm + 1, fontWeight: '700', marginBottom: 2 },
  pillarDesc: { fontSize: FontSize.sm, lineHeight: 19 },

  memberCard: {
    width: 148,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    alignItems: 'center',
  },
  memberPhoto: { width: 72, height: 72, borderRadius: 36, marginBottom: Spacing.md },
  memberPhotoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  memberName: { fontSize: FontSize.sm, fontWeight: '800', textAlign: 'center' },
  memberTitle: { fontSize: FontSize.xs + 1, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  memberBio: { fontSize: FontSize.xs + 1, lineHeight: 16, textAlign: 'center', marginTop: 4 },

  ctaRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl },
  ctaPrimary: { flex: 1, height: 50, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: FontSize.sm + 1, fontWeight: '800' },
  ctaOutline: { flex: 1, height: 50, borderRadius: Radius.lg, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  ctaOutlineText: { fontSize: FontSize.sm + 1, fontWeight: '800' },

  legalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xl },
  legalLink: { fontSize: FontSize.sm, fontWeight: '600' },
  legalDot: { fontSize: FontSize.sm },
});

import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { Avatar, Card, ErrorView } from '../../components/ui';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { DashboardSkeleton, KpiTile, VerificationBanner } from '../../components/dashboard';
import { OrderCard } from '../../components/cards';
import { RevenueChart } from '../../components/RevenueChart';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import {
  FarmerDashboard,
  FarmerEarnings,
  Notification,
  Order,
  ProductListing,
} from '../../types';

interface FarmerOverviewData {
  dashboard: FarmerDashboard | null;
  recentOrders: Order[];
  products: ProductListing[];
  notifications: Notification[];
  earnings: FarmerEarnings | null;
}

export default function FarmerDashboardScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { onboardingSubmitted } = useLocalSearchParams<{ onboardingSubmitted?: string }>();
  const { user } = useAuth();
  const [chartReload, setChartReload] = useState(0);

  const fetchOverview = useCallback(async (): Promise<FarmerOverviewData> => {
    const [dashRes, ordersRes, prodsRes, notifsRes, earnRes] = await Promise.all([
      farmerApi.dashboard(),
      farmerApi.orders().catch(() => null),
      farmerApi.products().catch(() => null),
      farmerApi.notifications().catch(() => null),
      farmerApi.earnings().catch(() => null),
    ]);
    return {
      dashboard: unwrapResponse<FarmerDashboard>(dashRes),
      recentOrders: extractList<Order>(ordersRes, 'orders', 'items'),
      products: extractList<ProductListing>(prodsRes, 'products', 'items'),
      notifications: extractList<Notification>(notifsRes, 'notifications', 'items'),
      earnings: unwrapResponse<FarmerEarnings>(earnRes),
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchOverview,
    'Failed to load dashboard.'
  );

  const handleRefresh = useCallback(() => {
    setChartReload((n) => n + 1);
    refresh();
  }, [refresh]);

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const metrics = data?.dashboard?.metrics;
  const recentOrders = data?.recentOrders ?? [];
  const unreadNotifs = (data?.notifications ?? []).filter((n) => !n.isRead && !n.readAt).length;
  const earnings = data?.earnings ?? null;
  const profile = data?.dashboard?.profile;
  const verification = profile?.verificationStatus;
  const totalRevenue = metrics?.totalRevenue ?? 0;
  const reviewsCount = metrics?.reviewsCount ?? 0;
  const averageRating = metrics?.averageRating ?? metrics?.rating ?? null;
  const hasRatings = averageRating != null && averageRating > 0 && reviewsCount > 0;
  const farmLocationText = [profile?.woreda, profile?.region].filter(Boolean).join(', ');

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top + Spacing.sm, Spacing.lg) },
      ]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={theme.primary} />
      }
    >
      <View style={styles.headerRow}>
        <TouchableOpacity
          style={styles.profileHead}
          onPress={() => router.push('/(farmer)/profile')}
          activeOpacity={0.85}
        >
          <Avatar uri={user?.avatarUrl} name={user?.fullName} size={46} />
          <View style={{ marginLeft: Spacing.md, flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.greeting, { color: theme.text }]} numberOfLines={1}>
                Hello, {user?.fullName?.split(' ')[0] || 'Farmer'}
              </Text>
              {verification === 'VERIFIED' ? (
                <Ionicons name="checkmark-circle" size={16} color={theme.success} />
              ) : null}
            </View>
            <Text style={[styles.farmName, { color: theme.textSecondary }]} numberOfLines={1}>
              {profile?.farmName || 'Your Farm'}
              {farmLocationText ? ` · ${farmLocationText}` : ''}
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={() => router.push('/shared/notifications')}
        >
          <Ionicons name="notifications-outline" size={20} color={theme.text} />
          {unreadNotifs > 0 ? (
            <View style={[styles.notifBadge, { backgroundColor: theme.danger }]}>
              <Text style={styles.notifBadgeText}>{unreadNotifs > 9 ? '9+' : unreadNotifs}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </View>

      <VerificationBanner
        status={verification}
        note={profile?.verificationNote}
        justSubmitted={onboardingSubmitted === '1'}
        onPress={() => router.push('/(onboarding)/verification-status')}
      />

      <View style={[styles.heroCard, { backgroundColor: theme.primary }]}>
        <View style={styles.heroDecor} />
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>TOTAL FARM REVENUE</Text>
            <Text style={styles.heroRevenue}>ETB {Number(totalRevenue).toLocaleString()}</Text>
          </View>
          <TouchableOpacity
            style={styles.ratingPill}
            onPress={() => router.push('/(farmer)/reviews')}
            activeOpacity={0.85}
          >
            <Ionicons name="star" size={13} color="#FBBF24" />
            <Text style={styles.ratingText}>
              {hasRatings ? `${Number(averageRating).toFixed(1)} (${reviewsCount})` : 'No reviews yet'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.heroActions}>
          <TouchableOpacity
            style={styles.heroPrimaryBtn}
            onPress={() => router.push('/(farmer)/product-new')}
            activeOpacity={0.85}
          >
            <Ionicons name="add-circle" size={17} color={theme.primary} />
            <Text style={[styles.heroPrimaryText, { color: theme.primary }]}>Add Produce</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.heroSecondaryBtn}
            onPress={() => router.push('/(farmer)/orders')}
            activeOpacity={0.85}
          >
            <Ionicons name="receipt-outline" size={16} color="#fff" />
            <Text style={styles.heroSecondaryText}>Orders ({metrics?.pendingOrders ?? 0})</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.kpiGrid}>
        <KpiTile
          label="Listed Products"
          value={metrics?.totalProducts ?? 0}
          icon="leaf"
          onPress={() => router.push('/(farmer)/products')}
        />
        <KpiTile
          label="Active Stock"
          value={metrics?.activeProducts ?? 0}
          icon="checkmark-circle"
          tint={theme.successBg}
          iconColor={theme.success}
          onPress={() => router.push('/(farmer)/products')}
        />
        <KpiTile
          label="Pending Orders"
          value={metrics?.pendingOrders ?? 0}
          icon="time"
          tint={theme.warningBg}
          iconColor={theme.warning}
          onPress={() => router.push('/(farmer)/orders')}
        />
        <KpiTile
          label="Total Orders"
          value={metrics?.totalOrders ?? 0}
          icon="trophy"
          tint={theme.infoBg}
          iconColor={theme.info}
          onPress={() => router.push('/(farmer)/orders')}
        />
      </View>

      <View
        style={[
          styles.shortcutsCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.shortcutRow}>
          <Shortcut
            icon="add-outline"
            label="New Crop"
            onPress={() => router.push('/(farmer)/product-new')}
          />
          <Shortcut
            icon="bicycle-outline"
            label="Deliveries"
            onPress={() => router.push('/(farmer)/deliveries')}
          />
          <Shortcut
            icon="newspaper-outline"
            label="Posts"
            onPress={() => router.push('/(farmer)/posts')}
          />
          <Shortcut
            icon="star-outline"
            label="Reviews"
            onPress={() => router.push('/(farmer)/reviews')}
          />
        </View>
        <View style={[styles.shortcutRow, { marginTop: Spacing.sm }]}>
          <Shortcut
            icon="cash-outline"
            label="Earnings"
            onPress={() => router.push('/(farmer)/earnings')}
          />
          <Shortcut
            icon="cube-outline"
            label="Listings"
            onPress={() => router.push('/(farmer)/products')}
          />
          <Shortcut
            icon="chatbubbles-outline"
            label="Messages"
            onPress={() => router.push('/(farmer)/messages')}
          />
          <Shortcut
            icon="settings-outline"
            label="Settings"
            onPress={() => router.push('/(farmer)/settings')}
          />
        </View>
      </View>

      {earnings ? (
        <AnimatedPressable
          style={[
            styles.earningsCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          onPress={() => router.push('/(farmer)/earnings')}
        >
          <View style={styles.earningsCol}>
            <Text style={[styles.earningsLabel, { color: theme.textSecondary }]}>
              Available Balance
            </Text>
            <Text style={[styles.earningsValue, { color: theme.primary }]}>
              ETB {Number(earnings.availableBalance ?? 0).toLocaleString()}
            </Text>
          </View>
          <View style={styles.earningsCol}>
            <Text style={[styles.earningsLabel, { color: theme.textSecondary }]}>
              Pending Settlement
            </Text>
            <Text style={[styles.earningsPending, { color: theme.text }]}>
              ETB {Number(earnings.pendingSettlement ?? 0).toLocaleString()}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        </AnimatedPressable>
      ) : null}

      <Card style={{ marginBottom: Spacing.md }}>
        <RevenueChart reloadToken={chartReload} />
      </Card>

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent Orders</Text>
        <TouchableOpacity onPress={() => router.push('/(farmer)/orders')}>
          <Text style={[styles.seeAll, { color: theme.primary }]}>See all</Text>
        </TouchableOpacity>
      </View>
      {recentOrders.length === 0 ? (
        <View
          style={[
            styles.emptyInline,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Ionicons name="receipt-outline" size={28} color={theme.textMuted} />
          <Text style={[styles.emptyInlineText, { color: theme.textSecondary }]}>
            No orders yet — they will appear here as soon as buyers purchase your produce.
          </Text>
        </View>
      ) : (
        <View style={{ gap: Spacing.sm }}>
          {recentOrders.slice(0, 4).map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              onPress={() => router.push({ pathname: '/shared/order/[id]', params: { id: o.id } })}
            />
          ))}
        </View>
      )}

      <View style={{ height: Spacing.xxxl }} />
    </ScrollView>
  );
}

function Shortcut({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useThemeColors();
  return (
    <TouchableOpacity style={styles.shortcutItem} onPress={onPress} activeOpacity={0.8}>
      <View style={[styles.shortcutIcon, { backgroundColor: theme.primaryTint }]}>
        <Ionicons name={icon} size={19} color={theme.primary} />
      </View>
      <Text style={[styles.shortcutLabel, { color: theme.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  profileHead: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  greeting: { fontSize: FontSize.xl, fontWeight: '800' },
  farmName: { fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    overflow: 'hidden',
    borderRadius: Radius.xxl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  heroDecor: {
    position: 'absolute',
    right: -28,
    top: -28,
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  heroLabel: { fontSize: 10, fontWeight: '800', color: '#A7F3D0', letterSpacing: 0.8 },
  heroRevenue: { fontSize: FontSize.xxxl, fontWeight: '800', color: '#fff', marginTop: 4 },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
  },
  ratingText: { color: '#fff', fontSize: FontSize.xs, fontWeight: '700' },
  heroActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  heroPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: Radius.lg,
    paddingVertical: 10,
  },
  heroPrimaryText: { fontWeight: '800', fontSize: FontSize.sm },
  heroSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: Radius.lg,
    paddingVertical: 10,
  },
  heroSecondaryText: { color: '#fff', fontWeight: '700', fontSize: FontSize.sm },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  shortcutsCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  shortcutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  shortcutItem: { flex: 1, alignItems: 'center', gap: 6 },
  shortcutIcon: {
    width: 42,
    height: 42,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: { fontSize: FontSize.xs, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800' },
  seeAll: { fontSize: FontSize.xs, fontWeight: '800' },
  emptyInline: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyInlineText: { fontSize: FontSize.sm, textAlign: 'center' },
  notifBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  notifBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  earningsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    gap: Spacing.md,
  },
  earningsCol: { flex: 1 },
  earningsLabel: { fontSize: FontSize.xs, fontWeight: '600' },
  earningsValue: { fontSize: FontSize.lg, fontWeight: '800', marginTop: 2 },
  earningsPending: { fontSize: FontSize.md, fontWeight: '800', marginTop: 2 },
});

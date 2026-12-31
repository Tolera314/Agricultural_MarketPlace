import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { ErrorView } from '../../components/ui';
import { DashboardSkeleton, VerificationBanner } from '../../components/dashboard';
import {
  DashboardActivityRow,
  DashboardHeader,
  DashboardQuickMenuModal,
  DashboardSearchPill,
  HeroStatusCard,
  QuickActionGrid,
  getTimeGreeting,
  type QuickActionTileConfig,
  type QuickMenuItem,
} from '../../components/DashboardDesign';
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

function orderDisplayTitle(order: Order): string {
  const items = order.items || order.orderItems || [];
  if (items.length > 0) {
    const first = items[0].productName || items[0].name || 'Farm order';
    const qty = items[0].quantity;
    return qty != null ? `${first} ×${qty}` : first;
  }
  if (order.productName) {
    return order.quantity != null ? `${order.productName} ×${order.quantity}` : order.productName;
  }
  return order.orderNumber || `Order ${String(order.id).slice(0, 8)}`;
}

function formatShortStatus(status?: string): string {
  return String(status || 'Pending')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function FarmerDashboardScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { onboardingSubmitted } = useLocalSearchParams<{ onboardingSubmitted?: string }>();
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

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

  const firstName = user?.fullName?.split(' ')[0] || 'Farmer';
  const metrics = data?.dashboard?.metrics;
  const recentOrders = data?.recentOrders ?? [];
  const products = data?.products ?? [];
  const unreadNotifs = (data?.notifications ?? []).filter((n) => !n.isRead && !n.readAt).length;
  const earnings = data?.earnings ?? null;
  const profile = data?.dashboard?.profile;
  const verification = profile?.verificationStatus;
  const totalRevenue = metrics?.totalRevenue ?? 0;
  const pendingOrders = metrics?.pendingOrders ?? 0;
  const totalOrders = metrics?.totalOrders ?? recentOrders.length;
  const totalProducts = metrics?.totalProducts ?? products.length;
  const activeProducts = metrics?.activeProducts ?? 0;
  const reviewsCount = metrics?.reviewsCount ?? 0;
  const averageRating = metrics?.averageRating ?? metrics?.rating ?? null;
  const hasRatings = averageRating != null && averageRating > 0 && reviewsCount > 0;

  const fulfilledCount = recentOrders.filter((o) =>
    ['DELIVERED', 'COMPLETED'].includes(String(o.status).toUpperCase())
  ).length;
  const heroProgress =
    totalOrders > 0
      ? Math.max(0.15, fulfilledCount / Math.max(totalOrders, 1))
      : totalProducts > 0
      ? Math.max(0.18, activeProducts / Math.max(totalProducts, 1))
      : 0.12;

  const quickActions = useMemo<readonly QuickActionTileConfig[]>(
    () => [
      {
        id: 'products',
        label: 'Products',
        icon: 'leaf-outline',
        badgeCount: activeProducts,
        onPress: () => router.push('/(farmer)/products'),
      },
      {
        id: 'add-crop',
        label: 'Add Crop',
        icon: 'add-circle-outline',
        onPress: () => router.push('/(farmer)/product-new'),
      },
      {
        id: 'earnings',
        label: 'Earnings',
        icon: 'wallet-outline',
        onPress: () => router.push('/(farmer)/earnings'),
      },
      {
        id: 'deliveries',
        label: 'Deliveries',
        icon: 'bicycle-outline',
        badgeCount: pendingOrders,
        onPress: () => router.push('/(farmer)/deliveries'),
      },
    ],
    [activeProducts, pendingOrders, router]
  );

  const menuItems = useMemo<readonly QuickMenuItem[]>(
    () => [
      {
        id: 'products',
        label: 'My Products',
        subtitle: `${activeProducts} active of ${totalProducts} listing(s)`,
        icon: 'leaf-outline',
        onPress: () => router.push('/(farmer)/products'),
      },
      {
        id: 'new',
        label: 'Add New Crop',
        subtitle: 'Publish harvest stock & pricing',
        icon: 'add-circle-outline',
        onPress: () => router.push('/(farmer)/product-new'),
      },
      {
        id: 'orders',
        label: 'Orders',
        subtitle: `${pendingOrders} pending · ${totalOrders} total`,
        icon: 'bag-handle-outline',
        badgeCount: pendingOrders,
        onPress: () => router.push('/(farmer)/orders'),
      },
      {
        id: 'deliveries',
        label: 'Deliveries & Handover',
        subtitle: 'Track pickups and gate handovers',
        icon: 'bicycle-outline',
        onPress: () => router.push('/(farmer)/deliveries'),
      },
      {
        id: 'earnings',
        label: 'Earnings & Payouts',
        subtitle: earnings
          ? `Available: ETB ${Number(earnings.availableBalance ?? 0).toLocaleString()}`
          : 'Revenue history & withdrawals',
        icon: 'cash-outline',
        onPress: () => router.push('/(farmer)/earnings'),
      },
      {
        id: 'posts',
        label: 'Farm Activity Posts',
        subtitle: 'Share harvest updates with buyers',
        icon: 'newspaper-outline',
        onPress: () => router.push('/(farmer)/posts'),
      },
      {
        id: 'reviews',
        label: 'Customer Reviews',
        subtitle: hasRatings
          ? `${Number(averageRating).toFixed(1)} average (${reviewsCount} reviews)`
          : 'No reviews yet',
        icon: 'star-outline',
        onPress: () => router.push('/(farmer)/reviews'),
      },
      {
        id: 'messages',
        label: 'Messages',
        subtitle: 'Talk directly with buyers',
        icon: 'chatbubbles-outline',
        onPress: () => router.push('/(farmer)/messages'),
      },
      {
        id: 'verification',
        label: 'Verification Status',
        subtitle: verification ? formatShortStatus(verification) : 'Check KYC status',
        icon: 'shield-checkmark-outline',
        onPress: () => router.push('/(onboarding)/verification-status'),
      },
      {
        id: 'settings',
        label: 'Settings',
        subtitle: 'Payout methods & notifications',
        icon: 'settings-outline',
        onPress: () => router.push('/(farmer)/settings'),
      },
      {
        id: 'support',
        label: 'Ask AI & Support',
        subtitle: 'Get assistance or open a ticket',
        icon: 'sparkles-outline',
        onPress: () => router.push('/shared/support'),
      },
    ],
    [
      activeProducts,
      averageRating,
      earnings,
      hasRatings,
      pendingOrders,
      reviewsCount,
      router,
      totalOrders,
      totalProducts,
      verification,
    ]
  );

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const heroLabel = `${profile?.farmName || 'Your Farm'} · ${
    verification === 'VERIFIED' ? 'Verified' : 'Revenue'
  }`;
  const showingOrders = recentOrders.length > 0;

  return (
    <>
      <ScrollView
        style={[styles.screen, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top + Spacing.sm, Spacing.lg) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
      >
        <DashboardHeader
          title={`${getTimeGreeting()}, ${firstName}`}
          onMenuPress={() => setMenuOpen(true)}
          onNotificationPress={() => router.push('/(farmer)/notifications')}
          unreadCount={unreadNotifs}
        />

        <VerificationBanner
          status={verification}
          note={profile?.verificationNote}
          justSubmitted={onboardingSubmitted === '1'}
          onPress={() => router.push('/(onboarding)/verification-status')}
        />

        <HeroStatusCard
          label={heroLabel}
          headline={`ETB ${Number(totalRevenue).toLocaleString()}`}
          progress={heroProgress}
          rightBadge={
            hasRatings ? (
              <TouchableOpacity
                onPress={() => router.push('/(farmer)/reviews')}
                style={styles.heroPill}
                activeOpacity={0.85}
              >
                <Ionicons name="star" size={12} color="#FBBF24" />
                <Text style={styles.heroPillText}>{Number(averageRating).toFixed(1)}</Text>
              </TouchableOpacity>
            ) : pendingOrders > 0 ? (
              <View style={styles.heroPill}>
                <Text style={styles.heroPillText}>{pendingOrders} pending</Text>
              </View>
            ) : undefined
          }
          onPress={() => router.push('/(farmer)/earnings')}
        />

        <DashboardSearchPill
          placeholder="Search products and orders"
          onPress={() => router.push('/(farmer)/products')}
        />

        <QuickActionGrid items={quickActions} />

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {showingOrders ? 'Recent orders' : 'Your listings'}
          </Text>
          <TouchableOpacity
            onPress={() => router.push(showingOrders ? '/(farmer)/orders' : '/(farmer)/products')}
          >
            <Text style={[styles.seeAll, { color: theme.primary }]}>See all</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.listStack}>
          {showingOrders ? (
            recentOrders.slice(0, 4).map((o) => {
              const total = o.totalAmount ?? o.totalPrice ?? o.subtotal ?? 0;
              const sub = [o.buyerName, formatShortStatus(o.status)].filter(Boolean).join(' · ');
              return (
                <DashboardActivityRow
                  key={o.id}
                  icon="bag-handle-outline"
                  title={orderDisplayTitle(o)}
                  subtitle={sub || 'Incoming buyer order'}
                  rightText={`ETB ${Number(total).toLocaleString()}`}
                  onPress={() =>
                    router.push({ pathname: '/shared/order/[id]', params: { id: o.id } })
                  }
                />
              );
            })
          ) : products.length > 0 ? (
            products.slice(0, 4).map((p) => {
              const stock = p.availableStock ?? p.stockQuantity ?? p.availableQuantity;
              const sub =
                stock != null
                  ? `${stock} ${p.unit || 'unit'} in stock · ${formatShortStatus(p.status || 'Active')}`
                  : formatShortStatus(p.status || 'Active');
              return (
                <DashboardActivityRow
                  key={p.id}
                  icon="leaf-outline"
                  title={p.name}
                  subtitle={sub}
                  rightText={`ETB ${Number(p.pricePerUnit || 0).toLocaleString()}`}
                  rightSubtext={p.unit ? `/${p.unit}` : undefined}
                  onPress={() => router.push('/(farmer)/products')}
                />
              );
            })
          ) : (
            <DashboardActivityRow
              icon="add-circle-outline"
              title="Add your first crop listing"
              subtitle="Start selling directly to verified buyers"
              onPress={() => router.push('/(farmer)/product-new')}
            />
          )}
        </View>

        <View style={{ height: Spacing.xxl }} />
      </ScrollView>

      <DashboardQuickMenuModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        userName={user?.fullName || 'Farmer'}
        userRoleLabel={profile?.farmName || 'Farmer Portal'}
        avatarUrl={user?.avatarUrl}
        items={menuItems}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  heroPillText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: FontSize.lg + 1,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  seeAll: {
    fontSize: FontSize.xs + 1,
    fontWeight: '700',
  },
  listStack: {
    gap: Spacing.md,
  },
});

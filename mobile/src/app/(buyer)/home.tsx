import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { useAutoLocationDiscovery } from '../../hooks/useAutoLocationDiscovery';
import { extractList, unwrapResponse } from '../../utils/format';
import { ErrorView } from '../../components/ui';
import { DashboardSkeleton } from '../../components/dashboard';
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
import { BuyerDashboard, FarmerSummary, Order, ProductListing } from '../../types';

interface HomeData {
  dash: BuyerDashboard | null;
  farmers: FarmerSummary[];
  products: ProductListing[];
  orders: Order[];
}

const TERMINAL_STATUSES = new Set(['DELIVERED', 'CANCELLED', 'COMPLETED', 'REFUNDED']);

function orderProgress(status?: string): number {
  const s = String(status || '').toUpperCase();
  if (s === 'DELIVERED' || s === 'COMPLETED') return 1;
  if (s === 'EN_ROUTE') return 0.85;
  if (s === 'PICKED_UP') return 0.68;
  if (s === 'READY_FOR_PICKUP') return 0.52;
  if (s === 'PREPARING' || s === 'PACKING') return 0.38;
  if (s === 'CONFIRMED' || s === 'PAID') return 0.25;
  return 0.14;
}

function orderHeadline(status?: string): string {
  const s = String(status || '').toUpperCase();
  if (s === 'EN_ROUTE') return 'On the way to you';
  if (s === 'PICKED_UP') return 'Picked up by courier';
  if (s === 'READY_FOR_PICKUP') return 'Ready for pickup';
  if (s === 'PREPARING' || s === 'PACKING') return 'Packing your order';
  if (s === 'CONFIRMED' || s === 'PAID') return 'Order confirmed';
  if (s === 'DELIVERED' || s === 'COMPLETED') return 'Delivered';
  return 'Awaiting confirmation';
}

function orderTitle(order: Order): string {
  const items = order.items || order.orderItems || [];
  if (items.length > 0) {
    const first = items[0].productName || items[0].name || 'Fresh produce';
    return items.length > 1 ? `${first} +${items.length - 1}` : first;
  }
  return order.productName || order.orderNumber || `Order ${String(order.id).slice(0, 8)}`;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function iconForTitle(name: string): keyof typeof Ionicons.glyphMap {
  const lower = name.toLowerCase();
  if (
    lower.includes('green') ||
    lower.includes('leaf') ||
    lower.includes('lettuce') ||
    lower.includes('spinach') ||
    lower.includes('cabbage') ||
    lower.includes('tomato') ||
    lower.includes('vegetable')
  ) {
    return 'leaf-outline';
  }
  if (lower.includes('coffee') || lower.includes('bean') || lower.includes('grain') || lower.includes('teff')) {
    return 'cube-outline';
  }
  if (lower.includes('fruit') || lower.includes('orange') || lower.includes('mango') || lower.includes('banana')) {
    return 'nutrition-outline';
  }
  return 'bag-handle-outline';
}

export default function BuyerHomeScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { count: cartCount } = useCart();
  const autoGeo = useAutoLocationDiscovery();
  const gps = autoGeo.gps;
  const [menuOpen, setMenuOpen] = useState(false);

  const fetchHome = useCallback(async (): Promise<HomeData> => {
    const [d, f, p, o] = await Promise.all([
      user ? buyerApi.dashboard(gps?.latitude, gps?.longitude).catch(() => null) : Promise.resolve(null),
      buyerApi.farmers(gps?.latitude, gps?.longitude).catch(() => null),
      buyerApi.products({ limit: 8, lat: gps?.latitude, lng: gps?.longitude, sortBy: 'distance' }).catch(() => null),
      user ? buyerApi.orders().catch(() => null) : Promise.resolve(null),
    ]);
    return {
      dash: unwrapResponse<BuyerDashboard>(d),
      farmers: extractList<FarmerSummary>(f, 'farmers'),
      products: extractList<ProductListing>(p, 'products', 'items'),
      orders: extractList<Order>(o, 'orders'),
    };
  }, [user, gps]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(fetchHome, 'Failed to load marketplace.');

  const detectNearbyGps = useCallback(async () => {
    const coords = await autoGeo.requestAndEnableLocation();
    if (coords) {
      showToast('Location updated for nearby farmers.', 'success', 2200);
    } else if (autoGeo.errorMessage) {
      showToast(autoGeo.errorMessage, 'warning', 2800);
    }
  }, [autoGeo, showToast]);

  const firstName = user?.fullName?.split(' ')[0] || 'Guest';
  const metrics = data?.dash?.metrics;
  const unreadCount = data?.dash?.unreadNotificationsCount ?? 0;
  const farmers = data?.farmers ?? [];
  const products = data?.products ?? [];
  const orders = data?.orders ?? [];

  const activeOrdersList = useMemo(
    () => orders.filter((o) => !TERMINAL_STATUSES.has(String(o.status).toUpperCase())),
    [orders]
  );
  const deliveredOrders = useMemo(
    () => orders.filter((o) => ['DELIVERED', 'COMPLETED'].includes(String(o.status).toUpperCase())),
    [orders]
  );
  const activeOrdersCount = metrics?.ongoingDeliveries ?? activeOrdersList.length;
  const spotlightOrder =
    activeOrdersList.find((o) => Boolean(o.deliveryJobId)) ?? activeOrdersList[0] ?? null;

  const quickActions = useMemo<readonly QuickActionTileConfig[]>(
    () => [
      {
        id: 'orders',
        label: 'Orders',
        icon: 'cube-outline',
        badgeCount: activeOrdersCount,
        onPress: () => router.push('/(buyer)/orders'),
      },
      {
        id: 'saved',
        label: 'Saved',
        icon: 'heart-outline',
        badgeCount: metrics?.savedFarmers ?? 0,
        onPress: () => router.push('/(buyer)/favorites'),
      },
      {
        id: 'track',
        label: 'Track',
        icon: 'location-outline',
        onPress: () => {
          if (spotlightOrder) {
            router.push({
              pathname: '/shared/order/[id]',
              params: { id: spotlightOrder.id, tracking: '1' },
            });
          } else {
            router.push('/shared/farmers');
          }
        },
      },
      {
        id: 'ai',
        label: 'Ask AI',
        icon: 'sparkles-outline',
        onPress: () => router.push('/shared/support'),
      },
    ],
    [activeOrdersCount, metrics?.savedFarmers, router, spotlightOrder]
  );

  const menuItems = useMemo<readonly QuickMenuItem[]>(
    () => [
      {
        id: 'browse',
        label: 'Marketplace',
        subtitle: 'Browse fresh produce & categories',
        icon: 'storefront-outline',
        onPress: () => router.push('/(buyer)/browse'),
      },
      {
        id: 'farmers',
        label: 'Farmers Map',
        subtitle: `${farmers.length} verified grower${farmers.length === 1 ? '' : 's'} nearby`,
        icon: 'map-outline',
        onPress: () => router.push('/shared/farmers'),
      },
      {
        id: 'cart',
        label: 'Shopping Cart',
        subtitle: cartCount > 0 ? `${cartCount} item(s) waiting` : 'View your basket',
        icon: 'cart-outline',
        badgeCount: cartCount,
        onPress: () => router.push('/(buyer)/cart'),
      },
      {
        id: 'orders',
        label: 'My Orders',
        subtitle: `${metrics?.totalOrders ?? orders.length} total order(s)`,
        icon: 'receipt-outline',
        badgeCount: activeOrdersCount,
        onPress: () => router.push('/(buyer)/orders'),
      },
      {
        id: 'saved',
        label: 'Saved & Favorites',
        subtitle: 'Saved products and verified farms',
        icon: 'heart-outline',
        onPress: () => router.push('/(buyer)/favorites'),
      },
      {
        id: 'messages',
        label: 'Messages',
        subtitle: 'Chat directly with farmers',
        icon: 'chatbubbles-outline',
        onPress: () => router.push('/shared/messages'),
      },
      {
        id: 'addresses',
        label: 'Delivery Addresses',
        subtitle: 'Manage saved drop-off locations',
        icon: 'location-outline',
        onPress: () => router.push('/shared/addresses'),
      },
      {
        id: 'gps',
        label: gps ? 'Refresh GPS Location' : 'Enable GPS Nearby',
        subtitle: gps ? 'Location active for distance sorting' : 'Find farms closest to you',
        icon: 'navigate-outline',
        onPress: () => void detectNearbyGps(),
      },
      {
        id: 'support',
        label: 'Ask AI & Support',
        subtitle: 'Get answers or open a ticket',
        icon: 'sparkles-outline',
        onPress: () => router.push('/shared/support'),
      },
      ...(user
        ? [
            {
              id: 'settings',
              label: 'Account Settings',
              subtitle: 'Profile, language & security',
              icon: 'settings-outline' as const,
              onPress: () => router.push('/shared/account-settings'),
            },
          ]
        : [
            {
              id: 'login',
              label: 'Sign In',
              subtitle: 'Access orders, saved farms & chat',
              icon: 'log-in-outline' as const,
              onPress: () => router.push('/(auth)/login'),
            },
          ]),
    ],
    [
      activeOrdersCount,
      cartCount,
      detectNearbyGps,
      farmers.length,
      gps,
      metrics?.totalOrders,
      orders.length,
      router,
      user,
    ]
  );

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const heroLabel = spotlightOrder
    ? spotlightOrder.orderNumber || `Order #${String(spotlightOrder.id).slice(0, 6)}`
    : gps
    ? 'GPS Active · Nearby Farms'
    : 'AgriMarket Direct';

  const heroHeadline = spotlightOrder
    ? orderHeadline(spotlightOrder.status)
    : user && (metrics?.totalOrders ?? orders.length) > 0
    ? `${metrics?.totalOrders ?? orders.length} orders placed`
    : products.length > 0
    ? `${products.length} fresh harvests live`
    : 'Fresh from Ethiopian farms';

  const heroProgress = spotlightOrder
    ? orderProgress(spotlightOrder.status)
    : user && (metrics?.totalOrders ?? orders.length) > 0
    ? Math.max(0.2, deliveredOrders.length / Math.max(orders.length, 1))
    : Math.min(1, Math.max(0.35, farmers.length / 10));

  const buyAgainOrders = deliveredOrders.length > 0 ? deliveredOrders : orders;
  const showingOrders = buyAgainOrders.length > 0;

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
          onNotificationPress={() =>
            user ? router.push('/shared/notifications') : router.push('/(auth)/login')
          }
          unreadCount={user ? unreadCount : 0}
          rightAction={
            user ? undefined : (
              <TouchableOpacity
                onPress={() => router.push('/(auth)/login')}
                style={[styles.signInBtn, { backgroundColor: theme.primary }]}
                activeOpacity={0.85}
              >
                <Text style={[styles.signInText, { color: theme.primaryOnDarkText }]}>
                  Sign In
                </Text>
              </TouchableOpacity>
            )
          }
        />

        <HeroStatusCard
          label={heroLabel}
          headline={heroHeadline}
          progress={heroProgress}
          onPress={() => {
            if (spotlightOrder) {
              router.push({
                pathname: '/shared/order/[id]',
                params: { id: spotlightOrder.id, tracking: '1' },
              });
            } else {
              router.push('/(buyer)/browse');
            }
          }}
        />

        <DashboardSearchPill
          placeholder="Search products and farmers"
          onPress={() => router.push('/(buyer)/browse')}
        />

        <QuickActionGrid items={quickActions} />

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {showingOrders ? 'Buy again' : 'Fresh from farms'}
          </Text>
          <TouchableOpacity
            onPress={() => router.push(showingOrders ? '/(buyer)/orders' : '/(buyer)/browse')}
          >
            <Text style={[styles.seeAll, { color: theme.primary }]}>
              {showingOrders ? 'See all' : 'Browse all'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.listStack}>
          {showingOrders ? (
            buyAgainOrders.slice(0, 4).map((o) => {
              const title = orderTitle(o);
              const total = o.totalAmount ?? o.totalPrice ?? o.subtotal ?? 0;
              const dateLabel = formatShortDate(o.updatedAt || o.createdAt);
              const statusLabel = String(o.status || 'Ordered')
                .replace(/_/g, ' ')
                .toLowerCase()
                .replace(/\b\w/g, (ch) => ch.toUpperCase());
              return (
                <DashboardActivityRow
                  key={o.id}
                  icon={iconForTitle(title)}
                  title={title}
                  subtitle={dateLabel ? `${statusLabel} ${dateLabel}` : statusLabel}
                  rightText={`ETB ${Number(total).toLocaleString()}`}
                  onPress={() =>
                    router.push({ pathname: '/shared/order/[id]', params: { id: o.id } })
                  }
                />
              );
            })
          ) : products.length > 0 ? (
            products.slice(0, 4).map((p) => {
              const sub = p.farmName || p.farmerName || p.originCity || 'Verified grower';
              return (
                <DashboardActivityRow
                  key={p.id}
                  icon={iconForTitle(p.name)}
                  title={p.name}
                  subtitle={sub}
                  rightText={`ETB ${Number(p.pricePerUnit || 0).toLocaleString()}`}
                  rightSubtext={p.unit ? `/${p.unit}` : undefined}
                  onPress={() =>
                    router.push({ pathname: '/shared/product/[id]', params: { id: p.id } })
                  }
                />
              );
            })
          ) : (
            <DashboardActivityRow
              icon="storefront-outline"
              title="Explore fresh harvests"
              subtitle="Verified Ethiopian farms are waiting in the marketplace"
              onPress={() => router.push('/(buyer)/browse')}
            />
          )}
        </View>

        <View style={{ height: Spacing.xxl }} />
      </ScrollView>

      <DashboardQuickMenuModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        userName={user?.fullName || 'Guest Buyer'}
        userRoleLabel={user ? 'Buyer Account' : 'Guest'}
        avatarUrl={user?.avatarUrl}
        items={menuItems}
      />
    </>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  signInBtn: {
    height: 38,
    paddingHorizontal: Spacing.md + 2,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInText: {
    fontSize: FontSize.xs + 1,
    fontWeight: '800',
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

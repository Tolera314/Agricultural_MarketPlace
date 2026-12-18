import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard, OrderCard, ProductCard, StatCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { BuyerDashboard, FarmerSummary, Order, ProductListing } from '../../types';
import React, { useCallback, useEffect, useState } from 'react';

const FALLBACK_CATEGORIES: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Vegetables', icon: 'nutrition-outline' },
  { label: 'Fruits', icon: 'flower-outline' },
  { label: 'Grains', icon: 'grid-outline' },
  { label: 'Dairy', icon: 'water-outline' },
  { label: 'Meat', icon: 'restaurant-outline' },
  { label: 'Spices', icon: 'flame-outline' },
];

const RADIUS_OPTIONS = [5, 10, 15, 20];

interface HomeData {
  dash: BuyerDashboard | null;
  farmers: FarmerSummary[];
  products: ProductListing[];
  orders: Order[];
}

function timeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function BuyerHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { count: cartCount } = useCart();
  const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null);
  const [radiusKm, setRadiusKm] = useState(10);

  useEffect(() => {
    let active = true;
    Location.getForegroundPermissionsAsync()
      .then((perm) => (perm.status === 'granted' ? Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }) : null))
      .then((pos) => {
        if (active && pos) {
          setGps({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const fetchHome = useCallback(async (): Promise<HomeData> => {
    const [d, f, p, o] = await Promise.all([
      buyerApi.dashboard(gps?.latitude, gps?.longitude).catch(() => null),
      buyerApi.farmers(gps?.latitude, gps?.longitude, gps ? radiusKm : undefined).catch(() => null),
      buyerApi.products({ limit: 10 }).catch(() => null),
      buyerApi.orders().catch(() => null),
    ]);
    return {
      dash: unwrapResponse<BuyerDashboard>(d),
      farmers: extractList<FarmerSummary>(f, 'farmers'),
      products: extractList<ProductListing>(p, 'products', 'items'),
      orders: extractList<Order>(o, 'orders'),
    };
  }, [gps, radiusKm]);

  const detectNearbyGps = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setGps({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    } catch {
      // Keep default catalog browse when GPS is declined.
    }
  };

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchHome,
    'Failed to load marketplace.'
  );

  if (loading && !data) return <LoadingView label="Loading marketplace…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const metrics = data?.dash?.metrics;
  const farmers = data?.farmers ?? [];
  const products = data?.products ?? [];
  const orders = data?.orders ?? [];
  const categories = (data?.dash?.popularCategories ?? []).filter((c) => c.id !== 'all');
  const unreadNotifs = data?.dash?.unreadNotificationsCount ?? 0;
  const firstName =
    (data?.dash?.buyerProfile?.fullName || user?.fullName || 'Customer').trim().split(' ')[0];
  const activeOrders =
    metrics?.ongoingDeliveries ??
    orders.filter((o) => !['DELIVERED', 'CANCELLED', 'COMPLETED', 'REFUNDED'].includes(o.status)).length;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>
            {timeGreeting()}, {firstName}!
          </Text>
          <Text style={styles.sub}>
            {data?.dash?.buyerProfile?.subtitle || 'Fresh products. Local farmers. Better food.'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/(buyer)/cart')}>
            <Ionicons name="cart-outline" size={20} color={Colors.text} />
            {cartCount > 0 ? (
              <View style={styles.cartBadge}><Text style={styles.cartBadgeText}>{cartCount}</Text></View>
            ) : null}
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/shared/notifications')}>
            <Ionicons name="notifications-outline" size={20} color={Colors.text} />
            {unreadNotifs > 0 ? (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>{unreadNotifs > 9 ? '9+' : unreadNotifs}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity style={styles.searchBar} onPress={() => router.push('/(buyer)/browse')}>
        <Ionicons name="search" size={16} color={Colors.textMuted} />
        <Text style={styles.searchText}>Search produce, farmers, categories…</Text>
      </TouchableOpacity>

      <View style={styles.promoBanner}>
        <View style={{ flex: 1 }}>
          <Text style={styles.promoTitle}>Fresh from Ethiopian farms</Text>
          <Text style={styles.promoSub}>Buy direct · Fair prices · Verified growers</Text>
        </View>
        <Ionicons name="leaf" size={36} color="rgba(255,255,255,0.85)" />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
        {categories.length > 0
          ? categories.slice(0, 10).map((c) => (
              <TouchableOpacity
                key={c.id || c.slug || c.name}
                style={styles.catChip}
                onPress={() =>
                  router.push({
                    pathname: '/(buyer)/browse',
                    params: { category: c.slug || c.name },
                  })
                }
              >
                {c.image ? (
                  <Image source={{ uri: c.image }} style={styles.catThumb} contentFit="cover" />
                ) : (
                  <Ionicons name="nutrition-outline" size={16} color={Colors.primary} />
                )}
                <Text style={styles.catText} numberOfLines={1}>{c.name}</Text>
              </TouchableOpacity>
            ))
          : FALLBACK_CATEGORIES.map((c) => (
              <TouchableOpacity
                key={c.label}
                style={styles.catChip}
                onPress={() => router.push({ pathname: '/(buyer)/browse', params: { category: c.label } })}
              >
                <Ionicons name={c.icon} size={16} color={Colors.primary} />
                <Text style={styles.catText}>{c.label}</Text>
              </TouchableOpacity>
            ))}
      </ScrollView>

      <View style={styles.statsRow}>
        <StatCard
          label="Total Orders"
          value={metrics?.totalOrders ?? orders.length}
          sub={metrics?.totalOrdersChange || 'all time'}
          icon="receipt"
        />
        <StatCard
          label="Ongoing Deliveries"
          value={metrics?.ongoingDeliveries ?? activeOrders}
          sub={metrics?.ongoingStatus || 'in progress'}
          icon="navigate"
          tint="#DBEAFE"
        />
        <StatCard
          label="Saved Farmers"
          value={metrics?.savedFarmers ?? '—'}
          sub={metrics?.savedFarmersStatus || 'near you'}
          icon="heart"
          tint="#FEE2E2"
        />
        <StatCard
          label="Total Spent"
          value={metrics?.totalSpent ?? `ETB ${Number(metrics?.totalSpentNumeric ?? 0).toLocaleString()}`}
          sub={metrics?.totalSpentChange || 'lifetime'}
          icon="cash"
          tint="#DCFCE7"
        />
      </View>

      <View style={styles.sectionHeader}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flex: 1 }}>
          <Text style={styles.sectionTitle}>
            Nearby Farmers{gps ? ` · ${radiusKm} km` : ''}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {gps ? (
              <View style={styles.radiusRow}>
                {RADIUS_OPTIONS.map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[styles.radiusChip, radiusKm === r && styles.radiusChipActive]}
                    onPress={() => setRadiusKm(r)}
                  >
                    <Text style={[styles.radiusText, radiusKm === r && styles.radiusTextActive]}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            <TouchableOpacity onPress={detectNearbyGps}>
              <Text style={styles.seeAll}>{gps ? 'Refresh GPS' : 'Use GPS'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
      {farmers.length === 0 ? (
        <Text style={styles.muted}>No verified farmers in your area yet.</Text>
      ) : (
        farmers.slice(0, 5).map((f) => {
          const farmerId = f.id || f.userId || '';
          return (
            <FarmerCard
              key={farmerId}
              farmer={f}
              onPress={() => router.push({ pathname: '/shared/farmer/[id]', params: { id: farmerId } })}
              onSave={async () => {
                if (!farmerId) return;
                try {
                  await buyerApi.toggleSavedFarmer(farmerId);
                  reload();
                } catch {}
              }}
            />
          );
        })
      )}
      {farmers.length > 5 ? (
        <TouchableOpacity onPress={() => router.push('/shared/farmers')} style={{ marginTop: Spacing.sm }}>
          <Text style={styles.seeAll}>View all farmers →</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Fresh This Week</Text>
        <TouchableOpacity onPress={() => router.push('/(buyer)/browse')}>
          <Text style={styles.seeAll}>Browse all</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.sm }}>
        {products.slice(0, 10).map((p) => (
          <ProductCard
            key={p.id}
            product={p}
            showFarmer
            onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: p.id } })}
            onFavorite={async () => {
              try {
                await buyerApi.toggleFavorite(p.id);
                reload();
              } catch {}
            }}
          />
        ))}
      </ScrollView>

      <View style={styles.deliveryCard}>
        <Ionicons name="bicycle" size={22} color="#fff" />
        <View style={{ flex: 1, marginLeft: Spacing.md }}>
          <Text style={styles.deliveryTitle}>Fast & Reliable Delivery</Text>
          <Text style={styles.deliverySub}>Fresh from farm to your door</Text>
        </View>
        <TouchableOpacity
          style={styles.deliveryBtn}
          onPress={() => router.push('/(buyer)/orders')}
        >
          <Text style={styles.deliveryBtnText}>Track</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Orders</Text>
        <TouchableOpacity onPress={() => router.push('/(buyer)/orders')}>
          <Text style={styles.seeAll}>See all</Text>
        </TouchableOpacity>
      </View>
      {orders.length === 0 ? (
        <Text style={styles.muted}>No orders yet — start shopping from the Market tab.</Text>
      ) : (
        orders.slice(0, 3).map((o) => (
          <OrderCard
            key={o.id}
            order={o}
            onPress={() => router.push({ pathname: '/shared/order/[id]', params: { id: o.id } })}
          />
        ))
      )}
      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  greeting: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary },
  iconBtn: {
    width: 40, height: 40, borderRadius: Radius.full, backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center',
  },
  cartBadge: {
    position: 'absolute', top: -4, right: -4, backgroundColor: Colors.danger,
    borderRadius: Radius.full, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
  },
  cartBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  notifBadge: {
    position: 'absolute', top: -4, right: -4, backgroundColor: Colors.danger,
    borderRadius: Radius.full, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
  },
  notifBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.surface,
    borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.lg, paddingVertical: 12, marginBottom: Spacing.md,
  },
  searchText: { color: Colors.textMuted, fontSize: FontSize.sm },
  promoBanner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: Colors.primary, borderRadius: Radius.xl,
    padding: Spacing.lg, marginBottom: Spacing.md,
  },
  promoTitle: { color: '#fff', fontSize: FontSize.lg, fontWeight: '800' },
  promoSub: { color: '#D1FAE5', fontSize: FontSize.xs, marginTop: 2 },
  catRow: { gap: Spacing.sm, paddingBottom: Spacing.md },
  catChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.surface, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.md, paddingVertical: 8,
  },
  catThumb: { width: 20, height: 20, borderRadius: Radius.full },
  catText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.text, maxWidth: 90 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg },
  sectionHeader: { marginBottom: Spacing.sm, marginTop: Spacing.sm },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, flexShrink: 1 },
  seeAll: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary, marginTop: 4 },
  radiusRow: { flexDirection: 'row', gap: 4 },
  radiusChip: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  radiusChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  radiusText: { fontSize: 10, fontWeight: '800', color: Colors.primary },
  radiusTextActive: { color: '#fff' },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted, paddingVertical: Spacing.md },
  deliveryCard: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: '#0F3D2E', borderRadius: Radius.xl,
    padding: Spacing.lg, marginTop: Spacing.sm, marginBottom: Spacing.sm,
  },
  deliveryTitle: { color: '#fff', fontSize: FontSize.md, fontWeight: '800' },
  deliverySub: { color: '#A7F3D0', fontSize: FontSize.xs, marginTop: 2 },
  deliveryBtn: {
    backgroundColor: '#fff', borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md, paddingVertical: 8,
  },
  deliveryBtnText: { color: '#0F3D2E', fontSize: FontSize.xs, fontWeight: '800' },
});

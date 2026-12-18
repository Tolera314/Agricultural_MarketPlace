import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { buyerApi } from '../../services/buyerApi';
import { ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard, OrderCard, ProductCard, StatCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

const CATEGORIES: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Vegetables', icon: 'nutrition-outline' },
  { label: 'Fruits', icon: 'flower-outline' },
  { label: 'Grains', icon: 'grid-outline' },
  { label: 'Dairy', icon: 'water-outline' },
  { label: 'Meat', icon: 'restaurant-outline' },
  { label: 'Spices', icon: 'flame-outline' },
];

export default function BuyerHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { count: cartCount } = useCart();
  const [dash, setDash] = useState<any>(null);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [d, f, p, o] = await Promise.all([
        buyerApi.dashboard().catch(() => null),
        buyerApi.farmers().catch(() => null),
        buyerApi.products({ limit: 10 }).catch(() => null),
        buyerApi.orders().catch(() => null),
      ]);
      const dd = d?.data ?? d;
      setDash(dd);
      setFarmers(Array.isArray((f?.data ?? f)) ? (f?.data ?? f) : (f?.data ?? f)?.farmers || []);
      setProducts(Array.isArray((p?.data ?? p)) ? (p?.data ?? p) : (p?.data ?? p)?.products || (p?.data ?? p)?.items || []);
      setOrders(Array.isArray((o?.data ?? o)) ? (o?.data ?? o) : (o?.data ?? o)?.orders || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading marketplace…" />;
  if (error && !dash) return <ErrorView message={error} onRetry={load} />;

  const stats = dash?.stats || {};
  const activeOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED', 'COMPLETED'].includes(o.status)).length;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>Hello, {user?.fullName?.split(' ')[0] || 'Buyer'}</Text>
          <Text style={styles.sub}>Fresh produce from Ethiopian farmers</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/(buyer)/cart' as any)}>
            <Ionicons name="cart-outline" size={20} color={Colors.text} />
            {cartCount > 0 ? (
              <View style={styles.cartBadge}><Text style={styles.cartBadgeText}>{cartCount}</Text></View>
            ) : null}
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/shared/notifications' as any)}>
            <Ionicons name="notifications-outline" size={20} color={Colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search shortcut */}
      <TouchableOpacity style={styles.searchBar} onPress={() => router.push('/(buyer)/browse' as any)}>
        <Ionicons name="search" size={16} color={Colors.textMuted} />
        <Text style={styles.searchText}>Search produce, farmers, categories…</Text>
      </TouchableOpacity>

      {/* Promo banner */}
      <View style={styles.promoBanner}>
        <View style={{ flex: 1 }}>
          <Text style={styles.promoTitle}>Fresh from Ethiopian farms</Text>
          <Text style={styles.promoSub}>Buy direct · Fair prices · Verified growers</Text>
        </View>
        <Ionicons name="leaf" size={36} color="rgba(255,255,255,0.85)" />
      </View>

      {/* Category shortcuts */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
        {CATEGORIES.map((c) => (
          <TouchableOpacity key={c.label} style={styles.catChip} onPress={() => router.push({ pathname: '/(buyer)/browse', params: { category: c.label } } as any)}>
            <Ionicons name={c.icon} size={18} color={Colors.primary} />
            <Text style={styles.catText}>{c.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.statsRow}>
        <StatCard label="Orders" value={stats.totalOrders ?? orders.length} icon="receipt" />
        <StatCard label="Active" value={activeOrders} icon="navigate" tint="#DBEAFE" />
        <StatCard label="Favorites" value={stats.favorites ?? '—'} icon="heart" tint="#FEE2E2" />
      </View>

      {/* Nearby farmers */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Farmers Near You</Text>
      </View>
      {farmers.length === 0 ? (
        <Text style={styles.muted}>No verified farmers in your area yet.</Text>
      ) : (
        farmers.slice(0, 5).map((f: any) => (
          <FarmerCard
            key={f.id || f.userId}
            farmer={f}
            onPress={() => router.push(`/shared/farmer/${f.id || f.userId}` as any)}
            onSave={async () => {
              try { await buyerApi.toggleSavedFarmer(f.id || f.userId); load(); } catch {}
            }}
          />
        ))
      )}
      {farmers.length > 5 ? (
        <TouchableOpacity onPress={() => router.push('/shared/farmers' as any)} style={{ marginTop: Spacing.sm }}>
          <Text style={styles.seeAll}>View all farmers →</Text>
        </TouchableOpacity>
      ) : null}

      {/* Fresh products */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Fresh This Week</Text>
        <TouchableOpacity onPress={() => router.push('/(buyer)/browse' as any)}>
          <Text style={styles.seeAll}>Browse all</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.sm }}>
        {products.slice(0, 10).map((p: any) => (
          <ProductCard
            key={p.id}
            product={p}
            showFarmer
            onPress={() => router.push(`/shared/product/${p.id}` as any)}
            onFavorite={async () => {
              try { await buyerApi.toggleFavorite(p.id); load(); } catch {}
            }}
          />
        ))}
      </ScrollView>

      {/* Recent orders */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Orders</Text>
        <TouchableOpacity onPress={() => router.push('/(buyer)/orders' as any)}>
          <Text style={styles.seeAll}>See all</Text>
        </TouchableOpacity>
      </View>
      {orders.length === 0 ? (
        <Text style={styles.muted}>No orders yet — start shopping from the Market tab.</Text>
      ) : (
        orders.slice(0, 3).map((o: any) => (
          <OrderCard key={o.id} order={o} onPress={() => router.push(`/shared/order/${o.id}` as any)} />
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
  catText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.text },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  sectionHeader: { marginBottom: Spacing.sm, marginTop: Spacing.sm },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  seeAll: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary, marginTop: 4 },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted, paddingVertical: Spacing.md },
});

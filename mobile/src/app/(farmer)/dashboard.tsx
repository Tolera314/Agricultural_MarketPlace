import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { Card, ErrorView, LoadingView } from '../../components/ui';
import { OrderCard, StatCard } from '../../components/cards';
import { RevenueChart } from '../../components/RevenueChart';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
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

function productImage(p: ProductListing): string | null {
  const imgs = p.images;
  if (Array.isArray(imgs) && imgs.length > 0) {
    const first = imgs[0];
    return typeof first === 'string' ? first : first?.url || null;
  }
  return p.imageUrl || null;
}

export default function FarmerDashboardScreen() {
  const router = useRouter();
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

  const onRefresh = useCallback(() => {
    refresh();
    setChartReload((c) => c + 1);
  }, [refresh]);

  if (loading && !data) return <LoadingView label="Loading your farm…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const metrics = data?.dashboard?.metrics;
  const recentOrders = data?.recentOrders ?? [];
  const products = data?.products ?? [];
  const profile = data?.dashboard?.profile;
  const verification = profile?.verificationStatus;
  const verificationNote = profile?.verificationNote;
  const unreadNotifs = (data?.notifications ?? []).filter((n) => !n.isRead).length;
  const earnings = data?.earnings ?? null;
  const featured = products[0] ?? null;
  const featuredImg = featured ? productImage(featured) : null;
  const marketLabel = [profile?.region, profile?.woreda].filter(Boolean).join(', ');

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>Hello, {user?.fullName?.split(' ')[0] || 'Farmer'}</Text>
          <Text style={styles.farmName} numberOfLines={1}>
            {profile?.farmName || 'Your Farm'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => router.push('/shared/notifications')}
        >
          <Ionicons name="notifications-outline" size={20} color={Colors.text} />
          {unreadNotifs > 0 ? (
            <View style={styles.notifBadge}>
              <Text style={styles.notifBadgeText}>{unreadNotifs > 9 ? '9+' : unreadNotifs}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      </View>

      <Text style={styles.tagline}>Your farm. Your products. Your future.</Text>

      {verification && verification !== 'VERIFIED' ? (
        <View
          style={[
            styles.verifyBanner,
            verification === 'REJECTED' || verification === 'SUSPENDED'
              ? styles.verifyBannerDanger
              : styles.verifyBannerWarn,
          ]}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.verifyTitleRow}>
              <Ionicons
                name={verification === 'PENDING' ? 'time' : 'warning'}
                size={16}
                color={verification === 'PENDING' ? Colors.warning : Colors.danger}
              />
              <Text style={styles.verifyTitle}>
                {verification === 'PENDING'
                  ? 'Seller Account Pending Verification'
                  : 'Action Required: Verification Corrections Needed'}
              </Text>
            </View>
            <Text style={styles.verifySub}>
              {verification === 'PENDING'
                ? 'Your application is awaiting administrator approval. Selling operations activate once verified.'
                : verificationNote || 'Review the administrator remarks and resubmit your documents.'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.verifyBtn}
            onPress={() => router.push('/(farmer)/profile')}
          >
            <Text style={styles.verifyBtnText}>View Status</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.statsGrid}>
        <StatCard
          label="Active Listings"
          value={metrics?.activeProducts ?? 0}
          sub={`of ${metrics?.totalProducts ?? 0}`}
          icon="leaf"
        />
        <StatCard
          label="Pending Orders"
          value={metrics?.pendingOrders ?? 0}
          sub="needs packing"
          icon="time"
          tint="#FEF3C7"
        />
        <StatCard
          label="Total Orders"
          value={metrics?.totalOrders ?? 0}
          sub="fulfilled & active"
          icon="cart"
          tint="#DBEAFE"
        />
        <StatCard
          label="Total Products"
          value={metrics?.totalProducts ?? 0}
          sub="farm catalog"
          icon="albums"
          tint="#EDE9FE"
        />
      </View>

      <Card style={styles.sectionCard}>
        <RevenueChart reloadToken={chartReload} />
      </Card>

      <View style={styles.quickRow}>
        <TouchableOpacity
          style={styles.quickBtn}
          onPress={() => router.push('/(farmer)/product-new')}
        >
          <Ionicons name="add-circle" size={20} color="#fff" />
          <Text style={styles.quickText}>Add Product</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickBtnSecondary}
          onPress={() => router.push('/(farmer)/orders')}
        >
          <Ionicons name="cart-outline" size={18} color={Colors.primary} />
          <Text style={[styles.quickText, { color: Colors.primary }]}>View Orders</Text>
        </TouchableOpacity>
      </View>

      {earnings ? (
        <TouchableOpacity
          style={styles.earningsCard}
          onPress={() => router.push('/(farmer)/earnings')}
          activeOpacity={0.85}
        >
          <View style={styles.earningsCol}>
            <Text style={styles.earningsLabel}>Available Balance</Text>
            <Text style={styles.earningsValue}>
              ETB {Number(earnings.availableBalance ?? 0).toLocaleString()}
            </Text>
          </View>
          <View style={styles.earningsCol}>
            <Text style={styles.earningsLabel}>Pending Settlement</Text>
            <Text style={styles.earningsPending}>
              ETB {Number(earnings.pendingSettlement ?? 0).toLocaleString()}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
        </TouchableOpacity>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Orders</Text>
        <TouchableOpacity onPress={() => router.push('/(farmer)/orders')}>
          <Text style={styles.seeAll}>See all</Text>
        </TouchableOpacity>
      </View>
      {recentOrders.length === 0 ? (
        <View style={styles.emptyInline}>
          <Ionicons name="receipt-outline" size={28} color={Colors.textMuted} />
          <Text style={styles.emptyInlineText}>
            No orders yet — they will appear here when buyers purchase your produce.
          </Text>
        </View>
      ) : (
        recentOrders.slice(0, 5).map((o) => (
          <OrderCard
            key={o.id}
            order={o}
            onPress={() => router.push({ pathname: '/shared/order/[id]', params: { id: o.id } })}
          />
        ))
      )}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Your Products</Text>
        <TouchableOpacity onPress={() => router.push('/(farmer)/products')}>
          <Text style={styles.seeAll}>Manage</Text>
        </TouchableOpacity>
      </View>
      {featured ? (
        <Card style={styles.productCard}>
          {featuredImg ? (
            <Image source={{ uri: featuredImg }} style={styles.productThumbImg} contentFit="cover" />
          ) : (
            <View style={styles.productThumb}>
              <Ionicons name="leaf" size={22} color={Colors.primary} />
            </View>
          )}
          <View style={{ flex: 1, marginLeft: Spacing.md }}>
            <Text style={styles.productName} numberOfLines={1}>{featured.name}</Text>
            <Text style={styles.productPrice}>
              ETB {Number(featured.pricePerUnit ?? 0).toLocaleString()} / {featured.unit || 'kg'}
            </Text>
            <Text style={styles.productMeta}>
              {featured.category && typeof featured.category === 'object'
                ? featured.category.name
                : featured.category || 'Produce'}
              {' · '}
              {featured.stockQuantity ?? featured.availableStock ?? 0}{' '}
              {featured.unit || 'kg'} available
            </Text>
          </View>
          <TouchableOpacity
            style={styles.manageBtn}
            onPress={() => router.push('/(farmer)/products')}
          >
            <Text style={styles.manageBtnText}>Manage</Text>
          </TouchableOpacity>
        </Card>
      ) : (
        <Card style={styles.productCard}>
          <Ionicons name="cube-outline" size={26} color={Colors.textMuted} />
          <View style={{ flex: 1, marginLeft: Spacing.md }}>
            <Text style={styles.productName}>No active listings</Text>
            <Text style={styles.productMeta}>Add produce to start receiving buyer orders.</Text>
          </View>
          <TouchableOpacity
            style={styles.manageBtn}
            onPress={() => router.push('/(farmer)/product-new')}
          >
            <Text style={styles.manageBtnText}>Add</Text>
          </TouchableOpacity>
        </Card>
      )}

      <View style={styles.infoRow}>
        <Card style={styles.infoCard}>
          <Ionicons name="location" size={18} color={Colors.primary} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.infoTitle}>Local Market</Text>
            <Text style={styles.infoSub} numberOfLines={1}>
              {marketLabel ? `Serving ${marketLabel}` : 'Set your farm region & woreda in Profile'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(farmer)/profile')}>
            <Text style={styles.infoAction}>Change</Text>
          </TouchableOpacity>
        </Card>
      </View>

      <Card style={styles.tipCard}>
        <Ionicons name="bulb" size={18} color="#D97706" />
        <Text style={styles.tipText}>
          Tip: Keep your stock updated to get more orders from nearby buyers.
        </Text>
      </Card>

      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  greeting: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  farmName: { fontSize: FontSize.sm, color: Colors.textSecondary },
  tagline: { fontSize: FontSize.sm, color: Colors.textSecondary, marginBottom: Spacing.md },
  iconBtn: {
    width: 40, height: 40, borderRadius: Radius.full,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  notifBadge: {
    position: 'absolute', top: -4, right: -4, backgroundColor: Colors.danger,
    borderRadius: Radius.full, minWidth: 16, height: 16,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
  },
  notifBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  verifyBanner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderRadius: Radius.lg, borderWidth: 1,
    padding: Spacing.md, marginBottom: Spacing.md,
  },
  verifyBannerWarn: { backgroundColor: Colors.warningBg, borderColor: '#FDE68A' },
  verifyBannerDanger: { backgroundColor: Colors.dangerBg, borderColor: '#FECACA' },
  verifyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  verifyTitle: { flex: 1, fontSize: FontSize.sm, fontWeight: '800', color: '#92400E' },
  verifySub: { fontSize: FontSize.xs, color: '#B45309', marginTop: 4, lineHeight: 16 },
  verifyBtn: {
    backgroundColor: '#D97706', borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 8,
  },
  verifyBtnText: { color: '#fff', fontSize: FontSize.xs, fontWeight: '800' },
  statsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md,
  },
  sectionCard: { marginBottom: Spacing.md },
  quickRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md },
  quickBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingVertical: 12,
  },
  quickBtnSecondary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: Colors.surface, borderRadius: Radius.lg, paddingVertical: 12,
    borderWidth: 1, borderColor: Colors.primary,
  },
  quickText: { color: '#fff', fontWeight: '700', fontSize: FontSize.sm },
  earningsCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: Radius.xl,
    borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.lg, marginBottom: Spacing.md, gap: Spacing.md,
  },
  earningsCol: { flex: 1 },
  earningsLabel: { fontSize: FontSize.xs, color: Colors.textSecondary },
  earningsValue: { fontSize: FontSize.md, fontWeight: '800', color: Colors.primary, marginTop: 2 },
  earningsPending: { fontSize: FontSize.md, fontWeight: '700', color: '#B45309', marginTop: 2 },
  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: Spacing.sm, marginTop: Spacing.xs,
  },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  seeAll: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  emptyInline: {
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.xl, alignItems: 'center', gap: Spacing.sm,
  },
  emptyInlineText: { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center' },
  productCard: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  productThumb: {
    width: 52, height: 52, borderRadius: Radius.lg,
    backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center',
  },
  productThumbImg: { overflow: 'hidden' },
  productName: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  productPrice: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.primary, marginTop: 1 },
  productMeta: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  manageBtn: {
    backgroundColor: '#173F35', borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md, paddingVertical: 8,
  },
  manageBtnText: { color: '#fff', fontSize: FontSize.xs, fontWeight: '800' },
  infoRow: { marginTop: Spacing.xs, marginBottom: Spacing.sm },
  infoCard: { flexDirection: 'row', alignItems: 'center' },
  infoTitle: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.text },
  infoSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 1 },
  infoAction: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary },
  tipCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  tipText: { flex: 1, fontSize: FontSize.xs, color: Colors.textSecondary, lineHeight: 16 },
});

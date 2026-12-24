import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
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
import { useReducedMotion } from '../../utils/motion';
import { optimizeCloudinaryUrl } from '../../utils/cloudinaryUrl';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Avatar, ErrorView, StatusBadge } from '../../components/ui';
import { DashboardSkeleton } from '../../components/dashboard';
import { FarmerCard, OrderCard, ProductCard, StatCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { BuyerDashboard, CategoryItem, FarmerSummary, Order, ProductListing } from '../../types';

interface CategoryChipData {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  image?: string | null;
}

const FALLBACK_CATEGORIES: CategoryChipData[] = [
  { label: 'Vegetables', icon: 'nutrition-outline' },
  { label: 'Fruits', icon: 'flower-outline' },
  { label: 'Grains', icon: 'grid-outline' },
  { label: 'Dairy', icon: 'water-outline' },
  { label: 'Meat', icon: 'restaurant-outline' },
  { label: 'Spices', icon: 'flame-outline' },
];

function iconForCategory(name: string): keyof typeof Ionicons.glyphMap {
  const lower = name.toLowerCase();
  if (lower.includes('fruit')) return 'flower-outline';
  if (lower.includes('grain') || lower.includes('cereal')) return 'grid-outline';
  if (lower.includes('dairy') || lower.includes('milk')) return 'water-outline';
  if (lower.includes('meat') || lower.includes('poultry')) return 'restaurant-outline';
  if (lower.includes('spice') || lower.includes('coffee')) return 'flame-outline';
  return 'nutrition-outline';
}

interface HomeData {
  dash: BuyerDashboard | null;
  farmers: FarmerSummary[];
  products: ProductListing[];
  orders: Order[];
  categories: CategoryChipData[];
  categoriesFallback: boolean;
}

function timeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function BuyerHomeScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { showToast } = useToast();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { count: cartCount, addItem } = useCart();
  const autoGeo = useAutoLocationDiscovery();
  const gps = autoGeo.gps;
  const [cartScale] = useState(() => new Animated.Value(1));
  const prevCartCountRef = useRef(cartCount);

  useEffect(() => {
    if (
      cartCount > prevCartCountRef.current &&
      !reducedMotion &&
      typeof Animated?.sequence === 'function'
    ) {
      Animated.sequence([
        Animated.spring(cartScale, {
          toValue: 1.28,
          useNativeDriver: true,
          friction: 4,
          tension: 180,
        }),
        Animated.spring(cartScale, {
          toValue: 1,
          useNativeDriver: true,
          friction: 6,
          tension: 140,
        }),
      ]).start();
    }
    prevCartCountRef.current = cartCount;
  }, [cartCount, cartScale, reducedMotion]);

  const fetchHome = useCallback(async (): Promise<HomeData> => {
    const [d, f, p, o, c] = await Promise.all([
      user ? buyerApi.dashboard(gps?.latitude, gps?.longitude).catch(() => null) : Promise.resolve(null),
      buyerApi.farmers(gps?.latitude, gps?.longitude).catch(() => null),
      buyerApi
        .products({
          limit: 10,
          lat: gps?.latitude,
          lng: gps?.longitude,
          sortBy: 'distance',
        })
        .catch(() => null),
      user ? buyerApi.orders().catch(() => null) : Promise.resolve(null),
      buyerApi.categories().catch(() => null),
    ]);
    const dashData = unwrapResponse<BuyerDashboard>(d);
    const catList = extractList<CategoryItem | string>(c, 'categories')
      .filter((item) => {
        const label = typeof item === 'string' ? item : item.name;
        return Boolean(label) && label.toLowerCase() !== 'all';
      });
    const popularByName = new Map<string, string | null>();
    const popularList = (dashData as { popularCategories?: CategoryItem[] } | null)?.popularCategories;
    if (Array.isArray(popularList)) {
      popularList.forEach((pc) => {
        if (pc?.name && pc?.image) {
          popularByName.set(pc.name.toLowerCase(), pc.image);
        }
      });
    }
    const categories: CategoryChipData[] =
      catList.length > 0
        ? catList.map((item) => {
            const label = typeof item === 'string' ? item : item.name;
            const img =
              (typeof item !== 'string' ? item.image : null) ??
              popularByName.get(label.toLowerCase()) ??
              null;
            return {
              label,
              icon: iconForCategory(label),
              image: img && /^https?:\/\//i.test(img) ? optimizeCloudinaryUrl(img, { width: 128, height: 128 }) : null,
            };
          })
        : FALLBACK_CATEGORIES;
    return {
      dash: dashData,
      farmers: extractList<FarmerSummary>(f, 'farmers'),
      products: extractList<ProductListing>(p, 'products', 'items'),
      orders: extractList<Order>(o, 'orders'),
      categories,
      categoriesFallback: catList.length === 0,
    };
  }, [user, gps]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchHome,
    'Failed to load marketplace.'
  );

  const detectNearbyGps = async () => {
    const coords = await autoGeo.requestAndEnableLocation();
    if (coords) {
      showToast('GPS updated to find nearest farmers.', 'success', 2200);
    } else if (autoGeo.errorMessage) {
      showToast(autoGeo.errorMessage, 'warning', 2800);
    }
  };

  const handleQuickAddToCart = (p: ProductListing) => {
    const imgs = p.images;
    const firstImg =
      Array.isArray(imgs) && imgs.length > 0
        ? typeof imgs[0] === 'string'
          ? imgs[0]
          : imgs[0]?.url || null
        : p.imageUrl || null;
    addItem(
      {
        listingId: p.id,
        name: p.name,
        unitPrice: p.pricePerUnit,
        unit: p.unit || 'kg',
        imageUrl: firstImg,
        farmerName: p.farmName || p.farmerName,
      },
      1
    );
    showToast(`Added ${p.name} to cart`, 'success', 2200);
  };

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const metrics = data?.dash?.metrics;
  const unreadCount = data?.dash?.unreadNotificationsCount ?? 0;
  const farmers = data?.farmers ?? [];
  const products = data?.products ?? [];
  const orders = data?.orders ?? [];
  const categoryList = data?.categories ?? FALLBACK_CATEGORIES;
  const activeOrdersList = orders.filter(
    (o) => !['DELIVERED', 'CANCELLED', 'COMPLETED', 'REFUNDED'].includes(String(o.status).toUpperCase())
  );
  const activeOrders = metrics?.ongoingDeliveries ?? activeOrdersList.length;
  const spotlightOrder = activeOrdersList.find((o) => Boolean(o.deliveryJobId)) ?? activeOrdersList[0] ?? null;

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top + Spacing.sm, Spacing.lg) },
      ]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
    >
      <View style={styles.headerRow}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName || 'Guest'} size={44} />
        <View style={{ flex: 1, marginLeft: Spacing.md }}>
          <Text style={[styles.greeting, { color: theme.text }]}>
            {user ? `Hello, ${user.fullName?.split(' ')[0] || 'Buyer'}` : `${timeGreeting()}, Guest`}
          </Text>
          <TouchableOpacity
            onPress={() => (gps ? router.push('/shared/farmers') : void detectNearbyGps())}
            style={styles.locPill}
            activeOpacity={0.8}
          >
            <Ionicons name="location" size={12} color={gps ? theme.success : theme.primary} />
            <Text style={[styles.locPillText, { color: theme.textSecondary }]}>
              {gps ? 'GPS Active · Near You' : 'Enable GPS Nearby'}
            </Text>
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }}>
          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => router.push('/(buyer)/cart')}
          >
            <Ionicons name="cart-outline" size={20} color={theme.text} />
            {cartCount > 0 ? (
              <Animated.View
                style={[
                  styles.cartBadge,
                  { backgroundColor: theme.danger, transform: [{ scale: cartScale }] },
                ]}
              >
                <Text style={styles.cartBadgeText}>{cartCount}</Text>
              </Animated.View>
            ) : null}
          </TouchableOpacity>
          {user ? (
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => router.push('/shared/notifications')}
            >
              <Ionicons name="notifications-outline" size={20} color={theme.text} />
              {unreadCount > 0 ? <View style={[styles.unreadDot, { backgroundColor: theme.danger }]} /> : null}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={{
                paddingHorizontal: Spacing.md,
                paddingVertical: 8,
                borderRadius: Radius.full,
                backgroundColor: theme.primary,
              }}
              onPress={() => router.push('/(auth)/login')}
            >
              <Text style={{ color: '#fff', fontSize: FontSize.xs, fontWeight: '800' }}>Sign In</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <TouchableOpacity
        style={[styles.searchBar, { backgroundColor: theme.surface, borderColor: theme.border }]}
        onPress={() => router.push('/(buyer)/browse')}
        activeOpacity={0.85}
      >
        <Ionicons name="search" size={17} color={theme.textMuted} />
        <Text style={[styles.searchText, { color: theme.textMuted }]}>Search fresh produce, farmers, categories…</Text>
        <Ionicons name="options-outline" size={16} color={theme.primary} />
      </TouchableOpacity>

      <View style={styles.heroCard}>
        <View style={styles.heroDecor} />
        <View style={{ flex: 1 }}>
          <View style={styles.heroTag}>
            <Ionicons name="sparkles" size={11} color="#D1FAE5" />
            <Text style={styles.heroTagText}>FARM-DIRECT MARKETPLACE</Text>
          </View>
          <Text style={styles.heroTitle}>{t('buyer.greeting', 'Fresh from Ethiopian farms')}</Text>
          <Text style={styles.heroSub}>Fair harvest pricing · Verified growers · Live tracking</Text>
          <View style={styles.heroBtns}>
            <TouchableOpacity style={styles.heroCta} onPress={() => router.push('/(buyer)/browse')}>
              <Text style={styles.heroCtaText}>Explore Produce</Text>
              <Ionicons name="arrow-forward" size={14} color={Colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.heroGhost} onPress={() => router.push('/shared/farmers')}>
              <Ionicons name="map-outline" size={14} color="#fff" />
              <Text style={styles.heroGhostText}>Farmer Map</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
        {categoryList.map((c) => (
          <TouchableOpacity
            key={c.label}
            style={[styles.catChip, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => router.push({ pathname: '/(buyer)/browse', params: { category: c.label } })}
          >
            {c.image ? (
              <Image
                source={{ uri: c.image }}
                style={{ width: 22, height: 22, borderRadius: 11 }}
                contentFit="cover"
              />
            ) : (
              <Ionicons name={c.icon} size={17} color={theme.primary} />
            )}
            <Text style={[styles.catText, { color: theme.text }]}>{c.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {data?.categoriesFallback ? (
        <Text style={[styles.muted, { color: theme.warning, marginBottom: Spacing.sm, fontSize: FontSize.xs }]}>
          Showing offline category shortcuts — pull down to refresh live catalog categories.
        </Text>
      ) : null}

      {user ? (
        <View style={styles.statsRow}>
          <StatCard label="Orders" value={metrics?.totalOrders ?? orders.length} icon="receipt" />
          <StatCard label="In Delivery" value={activeOrders} icon="navigate" tint="#DBEAFE" />
          <StatCard label="Saved Farms" value={metrics?.savedFarmers ?? 0} icon="heart" tint="#FEE2E2" />
          <StatCard label="Spent" value={metrics?.totalSpent ?? 'ETB 0'} icon="wallet" tint="#DCFCE7" />
        </View>
      ) : null}

      {spotlightOrder ? (
        <TouchableOpacity
          style={styles.trackSpotlight}
          activeOpacity={0.85}
          onPress={() =>
            router.push({
              pathname: '/shared/order/[id]',
              params: { id: spotlightOrder.id, tracking: '1' },
            })
          }
        >
          <View style={styles.trackIcon}>
            <Ionicons name="bicycle" size={20} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.trackTitle}>
              Active Order · {spotlightOrder.orderNumber || String(spotlightOrder.id).slice(0, 8)}
            </Text>
            <Text style={styles.trackSub}>Tap to open live delivery map & route ETA</Text>
          </View>
          <StatusBadge status={spotlightOrder.status} />
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={[
          styles.mapPreviewCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
        activeOpacity={0.85}
        onPress={() => router.push('/shared/farmers')}
      >
        <View style={[styles.mapPreviewBadge, { backgroundColor: theme.primaryTint }]}>
          <Ionicons name="map-outline" size={20} color={theme.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.mapPreviewTitle, { color: theme.text }]}>
            {t('buyer.mapPreview', 'Nearby Farmers Map Preview')}
          </Text>
          <Text style={[styles.mapPreviewSub, { color: theme.textSecondary }]}>
            {farmers.length > 0
              ? `${farmers.length} verified producer${farmers.length === 1 ? '' : 's'} mapped near ${gps ? 'your GPS location' : 'Ethiopia hubs'}`
              : 'Inspect regional growers, farm-gate distances & direct chat'}
          </Text>
        </View>
        <View style={[styles.mapPreviewCta, { backgroundColor: theme.primaryTint }]}>
          <Text style={[styles.mapPreviewCtaText, { color: theme.primary }]}>Open Map</Text>
          <Ionicons name="chevron-forward" size={14} color={theme.primary} />
        </View>
      </TouchableOpacity>

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('buyer.nearbyFarmers', 'Farmers Near You')}</Text>
        <View style={styles.sectionActions}>
          <TouchableOpacity onPress={detectNearbyGps}>
            <Text style={[styles.seeAll, { color: theme.primary }]}>{gps ? 'Refresh GPS' : 'Use GPS'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/shared/farmers')}>
            <Text style={[styles.seeAll, { color: theme.primary }]}>Map & All</Text>
          </TouchableOpacity>
        </View>
      </View>
      {farmers.length === 0 ? (
        <Text style={[styles.muted, { color: theme.textMuted }]}>No verified farmers in your area yet.</Text>
      ) : (
        <View style={{ gap: Spacing.sm }}>
          {farmers.slice(0, 4).map((f) => {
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
                  } catch (e: unknown) {
                    showToast(getErrorMessage(e, 'Could not update saved farmer.'), 'error');
                  }
                }}
              />
            );
          })}
        </View>
      )}

      <View style={[styles.sectionHeader, { marginTop: Spacing.lg }]}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('buyer.freshThisWeek', 'Fresh This Week')}</Text>
        <TouchableOpacity onPress={() => router.push('/(buyer)/browse')}>
          <Text style={[styles.seeAll, { color: theme.primary }]}>Browse all</Text>
        </TouchableOpacity>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.sm, alignItems: 'flex-start' }}
      >
        {products.slice(0, 10).map((p) => (
          <ProductCard
            key={p.id}
            product={p}
            showFarmer
            onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: p.id } })}
            onAddToCart={() => handleQuickAddToCart(p)}
            onFavorite={async () => {
              try {
                await buyerApi.toggleFavorite(p.id);
                reload();
              } catch (e: unknown) {
                showToast(getErrorMessage(e, 'Could not update favorite product.'), 'error');
              }
            }}
          />
        ))}
      </ScrollView>

      <View style={[styles.sectionHeader, { marginTop: Spacing.lg }]}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('buyer.recentOrders', 'Recent Orders')}</Text>
        <TouchableOpacity onPress={() => router.push('/(buyer)/orders')}>
          <Text style={[styles.seeAll, { color: theme.primary }]}>See all</Text>
        </TouchableOpacity>
      </View>
      {orders.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Ionicons name="bag-handle-outline" size={26} color={theme.textMuted} />
          <Text style={[styles.muted, { color: theme.textMuted }]}>No orders yet — explore harvests from the Market tab.</Text>
        </View>
      ) : (
        <View style={{ gap: Spacing.sm }}>
          {orders.slice(0, 3).map((o) => (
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  greeting: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  locPill: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  locPillText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: Colors.danger,
    borderRadius: Radius.full,
    minWidth: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  cartBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  unreadDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.danger,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 12,
    marginBottom: Spacing.md,
  },
  searchText: { flex: 1, color: Colors.textMuted, fontSize: FontSize.sm },
  heroCard: {
    overflow: 'hidden',
    backgroundColor: Colors.primary,
    borderRadius: Radius.xxl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    shadowColor: '#052E16',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  heroDecor: {
    position: 'absolute',
    right: -30,
    top: -30,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  heroTag: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  heroTagText: { fontSize: 10, fontWeight: '800', color: '#D1FAE5', letterSpacing: 0.8 },
  heroTitle: { color: '#fff', fontSize: FontSize.xl, fontWeight: '800' },
  heroSub: { color: '#D1FAE5', fontSize: FontSize.xs, marginTop: 3 },
  heroBtns: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  heroCtaText: { color: Colors.primary, fontSize: FontSize.xs, fontWeight: '800' },
  heroGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  heroGhostText: { color: '#fff', fontSize: FontSize.xs, fontWeight: '700' },
  catRow: { gap: Spacing.sm, paddingBottom: Spacing.md },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  catText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.text },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  mapPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  mapPreviewBadge: {
    width: 40,
    height: 40,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapPreviewTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  mapPreviewSub: { fontSize: FontSize.xs, marginTop: 2, lineHeight: 16 },
  mapPreviewCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  mapPreviewCtaText: { fontSize: FontSize.xs, fontWeight: '800' },
  trackSpotlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.infoBg,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.info + '33',
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  trackIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.info,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackTitle: { fontSize: FontSize.sm, fontWeight: '800', color: '#1E3A8A' },
  trackSub: { fontSize: FontSize.xs, color: '#1D4ED8', marginTop: 1 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  seeAll: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted, textAlign: 'center' },
});

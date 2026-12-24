import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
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
import { Avatar, ErrorView } from '../../components/ui';
import { DashboardSkeleton } from '../../components/dashboard';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { BuyerDashboard, CategoryItem, FarmerSummary, Order, ProductListing } from '../../types';

const { width: SCREEN_W } = Dimensions.get('window');
const CARD_W = (SCREEN_W - Spacing.lg * 2 - Spacing.md) / 2;

// ─── Types ───────────────────────────────────────────────────────────────────

interface CategoryChipData {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  image?: string | null;
  tint: string;
  darkTint: string;
}

interface HomeData {
  dash: BuyerDashboard | null;
  farmers: FarmerSummary[];
  products: ProductListing[];
  orders: Order[];
  categories: CategoryChipData[];
  categoriesFallback: boolean;
}

// ─── Category helpers ─────────────────────────────────────────────────────────

const CATEGORY_TINTS: { light: string; dark: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { light: '#D1FAE5', dark: 'rgba(16,185,129,0.22)', icon: 'leaf-outline' },
  { light: '#FEF3C7', dark: 'rgba(217,164,65,0.22)', icon: 'cafe-outline' },
  { light: '#FEE2E2', dark: 'rgba(220,38,38,0.20)', icon: 'nutrition-outline' },
  { light: '#DBEAFE', dark: 'rgba(37,99,235,0.18)', icon: 'water-outline' },
  { light: '#F3E8FF', dark: 'rgba(139,92,246,0.18)', icon: 'grid-outline' },
  { light: '#FFEDD5', dark: 'rgba(199,109,74,0.22)', icon: 'flame-outline' },
];

function iconForCategory(name: string): keyof typeof Ionicons.glyphMap {
  const l = name.toLowerCase();
  if (l.includes('vegetable') || l.includes('green') || l.includes('herb')) return 'leaf-outline';
  if (l.includes('fruit')) return 'nutrition-outline';
  if (l.includes('grain') || l.includes('cereal') || l.includes('teff')) return 'grid-outline';
  if (l.includes('dairy') || l.includes('milk')) return 'water-outline';
  if (l.includes('meat') || l.includes('poultry') || l.includes('chicken')) return 'restaurant-outline';
  if (l.includes('spice') || l.includes('coffee') || l.includes('honey')) return 'cafe-outline';
  return 'leaf-outline';
}

const FALLBACK_CATEGORIES: CategoryChipData[] = [
  { label: 'All', icon: 'grid-outline', tint: '#D1FAE5', darkTint: 'rgba(16,185,129,0.22)' },
  { label: 'Vegetables', icon: 'leaf-outline', tint: '#D1FAE5', darkTint: 'rgba(16,185,129,0.22)' },
  { label: 'Fruits', icon: 'nutrition-outline', tint: '#FEE2E2', darkTint: 'rgba(220,38,38,0.20)' },
  { label: 'Coffee', icon: 'cafe-outline', tint: '#FEF3C7', darkTint: 'rgba(217,164,65,0.22)' },
  { label: 'Honey', icon: 'cafe-outline', tint: '#FFEDD5', darkTint: 'rgba(199,109,74,0.22)' },
  { label: 'Grains', icon: 'grid-outline', tint: '#DBEAFE', darkTint: 'rgba(37,99,235,0.18)' },
];

// ─── Product mini-card ────────────────────────────────────────────────────────

function MiniProductCard({
  product,
  onPress,
  onFavorite,
}: {
  product: ProductListing;
  onPress: () => void;
  onFavorite: () => void;
}) {
  const theme = useThemeColors();
  const [liked, setLiked] = useState(false);

  const imgs = product.images;
  let imgUrl: string | null = null;
  if (Array.isArray(imgs) && imgs.length > 0) {
    imgUrl = typeof imgs[0] === 'string' ? imgs[0] : imgs[0]?.url || null;
  } else {
    imgUrl = product.imageUrl || null;
  }
  if (imgUrl) imgUrl = optimizeCloudinaryUrl(imgUrl, { width: 400, height: 300 });

  // Pick a stable tint per product id
  const tintSet = CATEGORY_TINTS[Math.abs(product.id.charCodeAt(0) + product.id.charCodeAt(product.id.length - 1)) % CATEGORY_TINTS.length];
  const cardBg = theme.isDark ? tintSet.dark : tintSet.light;

  const handleFavorite = () => {
    setLiked((v) => !v);
    onFavorite();
  };

  return (
    <TouchableOpacity
      style={[styles.miniCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
      onPress={onPress}
      activeOpacity={0.88}
    >
      <View style={[styles.miniImageBox, { backgroundColor: cardBg }]}>
        {imgUrl ? (
          <Image source={{ uri: imgUrl }} style={styles.miniImage} contentFit="cover" />
        ) : (
          <Ionicons name={iconForCategory(product.name)} size={36} color={theme.primary} />
        )}
      </View>
      <View style={styles.miniInfo}>
        <Text style={[styles.miniName, { color: theme.text }]} numberOfLines={1}>
          {product.name}
        </Text>
        <View style={styles.miniBottom}>
          <Text style={[styles.miniPrice, { color: theme.textSecondary }]}>
            ETB {typeof product.pricePerUnit === 'number' ? product.pricePerUnit.toLocaleString() : product.pricePerUnit}
          </Text>
          <TouchableOpacity onPress={handleFavorite} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons
              name={liked ? 'heart' : 'heart-outline'}
              size={18}
              color={liked ? '#E53E3E' : theme.textMuted}
            />
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// ─── Sign-in nudge banner (guest only) ───────────────────────────────────────

function GuestSignInBanner({ onSignIn }: { onSignIn: () => void }) {
  const theme = useThemeColors();
  return (
    <View style={[styles.guestBanner, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.guestBannerText, { color: theme.text }]}>
        Save items and track orders
      </Text>
      <TouchableOpacity
        style={[styles.guestSignInBtn, { backgroundColor: theme.primary }]}
        onPress={onSignIn}
        activeOpacity={0.85}
      >
        <Text style={[styles.guestSignInText, { color: theme.isDark ? '#032216' : '#fff' }]}>
          Sign in
        </Text>
      </TouchableOpacity>
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

function timeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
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
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const prevCartCountRef = useRef(cartCount);

  useEffect(() => {
    if (cartCount > prevCartCountRef.current && !reducedMotion) {
      Animated.sequence([
        Animated.spring(cartScale, { toValue: 1.28, useNativeDriver: true, friction: 4, tension: 180 }),
        Animated.spring(cartScale, { toValue: 1, useNativeDriver: true, friction: 6, tension: 140 }),
      ]).start();
    }
    prevCartCountRef.current = cartCount;
  }, [cartCount, cartScale, reducedMotion]);

  const fetchHome = useCallback(async (): Promise<HomeData> => {
    const [d, f, p, o, c] = await Promise.all([
      user ? buyerApi.dashboard(gps?.latitude, gps?.longitude).catch(() => null) : Promise.resolve(null),
      buyerApi.farmers(gps?.latitude, gps?.longitude).catch(() => null),
      buyerApi.products({ limit: 8, lat: gps?.latitude, lng: gps?.longitude, sortBy: 'distance' }).catch(() => null),
      user ? buyerApi.orders().catch(() => null) : Promise.resolve(null),
      buyerApi.categories().catch(() => null),
    ]);
    const dashData = unwrapResponse<BuyerDashboard>(d);
    const catList = extractList<CategoryItem | string>(c, 'categories').filter((item) => {
      const label = typeof item === 'string' ? item : item.name;
      return Boolean(label) && label.toLowerCase() !== 'all';
    });
    const categories: CategoryChipData[] =
      catList.length > 0
        ? catList.map((item, idx) => {
            const label = typeof item === 'string' ? item : item.name;
            const tintSet = CATEGORY_TINTS[idx % CATEGORY_TINTS.length];
            const img = typeof item !== 'string' ? item.image : null;
            return {
              label,
              icon: iconForCategory(label),
              image: img && /^https?:\/\//i.test(img) ? optimizeCloudinaryUrl(img, { width: 128, height: 128 }) : null,
              tint: tintSet.light,
              darkTint: tintSet.dark,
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

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(fetchHome, 'Failed to load marketplace.');

  const detectNearbyGps = async () => {
    const coords = await autoGeo.requestAndEnableLocation();
    if (coords) showToast('GPS updated.', 'success', 2200);
    else if (autoGeo.errorMessage) showToast(autoGeo.errorMessage, 'warning', 2800);
  };

  const handleQuickAdd = (p: ProductListing) => {
    const imgs = p.images;
    const firstImg = Array.isArray(imgs) && imgs.length > 0
      ? (typeof imgs[0] === 'string' ? imgs[0] : imgs[0]?.url || null)
      : p.imageUrl || null;
    addItem({ listingId: p.id, name: p.name, unitPrice: p.pricePerUnit, unit: p.unit || 'kg', imageUrl: firstImg, farmerName: p.farmName || p.farmerName }, 1);
    showToast(`Added ${p.name} to cart`, 'success', 2200);
  };

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const products = data?.products ?? [];
  const categoryList = data?.categories ?? FALLBACK_CATEGORIES;

  const filteredProducts = selectedCat && selectedCat !== 'All'
    ? products.filter((p) => {
        const cat = typeof p.category === 'string' ? p.category : (p.category as { name?: string } | undefined)?.name ?? '';
        return cat.toLowerCase() === selectedCat.toLowerCase() || p.name.toLowerCase().includes(selectedCat.toLowerCase());
      })
    : products;

  // Header gradient colors is handled inline via theme.isDark in LinearGradient props

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      {/* ── Top header ── */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + (Platform.OS === 'android' ? 8 : 4),
            borderBottomColor: theme.border,
          },
        ]}
      >
        <TouchableOpacity onPress={() => router.push('/shared/farmers')} activeOpacity={0.7}>
          <Ionicons name="menu-outline" size={26} color={theme.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: theme.text }]}>AgriMarket</Text>

        <TouchableOpacity
          onPress={() => router.push('/(buyer)/browse')}
          style={[styles.headerIcon, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Ionicons name="search-outline" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollContent]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Hero banner ── */}
        <View style={styles.heroPad}>
          <View
            style={[
              styles.heroBanner,
              { backgroundColor: theme.isDark ? '#0F2D1F' : Colors.primary },
            ]}
          >
            {/* decorative circles */}
            <View style={styles.heroCircle1} />
            <View style={styles.heroCircle2} />

            <Text style={styles.heroTitle}>
              {user
                ? `${timeGreeting()}, ${user.fullName?.split(' ')[0] ?? 'Buyer'}`
                : 'Fresh finds from farms\nnear you'}
            </Text>
            <Text style={styles.heroSub}>
              {user
                ? 'Your personalised farm-direct marketplace'
                : "Browse freely. Sign in when you're ready to buy."}
            </Text>
          </View>
        </View>

        {/* ── Category chips ── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catScroll}
        >
          {/* "All" pill */}
          <TouchableOpacity
            style={[
              styles.catPill,
              selectedCat === null || selectedCat === 'All'
                ? { backgroundColor: theme.primary, borderColor: theme.primary }
                : { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={() => setSelectedCat(null)}
          >
            <Text
              style={[
                styles.catPillText,
                selectedCat === null || selectedCat === 'All'
                  ? { color: theme.isDark ? '#032216' : '#fff' }
                  : { color: theme.textSecondary },
              ]}
            >
              All
            </Text>
          </TouchableOpacity>

          {categoryList
            .filter((c) => c.label !== 'All')
            .map((c) => {
              const active = selectedCat === c.label;
              return (
                <TouchableOpacity
                  key={c.label}
                  style={[
                    styles.catPill,
                    active
                      ? { backgroundColor: theme.primary, borderColor: theme.primary }
                      : { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                  onPress={() => setSelectedCat(c.label)}
                >
                  <Text
                    style={[
                      styles.catPillText,
                      active
                        ? { color: theme.isDark ? '#032216' : '#fff' }
                        : { color: theme.textSecondary },
                    ]}
                  >
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
        </ScrollView>

        {/* ── Product grid ── */}
        <View style={styles.grid}>
          {filteredProducts.length === 0 ? (
            <View style={styles.emptyRow}>
              <Ionicons name="leaf-outline" size={32} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                No products found — pull down to refresh.
              </Text>
            </View>
          ) : (
            filteredProducts.slice(0, 8).reduce<React.ReactNode[]>((acc, item, idx) => {
              if (idx % 2 === 0) {
                const next = filteredProducts[idx + 1];
                acc.push(
                  <View key={item.id} style={styles.gridRow}>
                    <MiniProductCard
                      product={item}
                      onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: item.id } })}
                      onFavorite={async () => {
                        try { await buyerApi.toggleFavorite(item.id); reload(); }
                        catch (e) { showToast(getErrorMessage(e, 'Could not update.'), 'error'); }
                      }}
                    />
                    {next ? (
                      <MiniProductCard
                        product={next}
                        onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: next.id } })}
                        onFavorite={async () => {
                          try { await buyerApi.toggleFavorite(next.id); reload(); }
                          catch (e) { showToast(getErrorMessage(e, 'Could not update.'), 'error'); }
                        }}
                      />
                    ) : (
                      <View style={{ width: CARD_W }} />
                    )}
                  </View>
                );
              }
              return acc;
            }, [])
          )}
        </View>

        {/* ── Guest sign-in nudge OR see-all link for logged-in ── */}
        {!user ? (
          <GuestSignInBanner onSignIn={() => router.push('/(auth)/login')} />
        ) : (
          <TouchableOpacity
            style={[styles.seeAllRow, { borderColor: theme.border }]}
            onPress={() => router.push('/(buyer)/browse')}
          >
            <Text style={[styles.seeAllText, { color: theme.primary }]}>Browse all products</Text>
            <Ionicons name="arrow-forward" size={15} color={theme.primary} />
          </TouchableOpacity>
        )}

        <View style={{ height: Spacing.xxxl + 20 }} />
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: FontSize.lg + 1,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  scrollContent: {
    paddingBottom: Spacing.xxxl,
  },

  heroPad: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  heroBanner: {
    borderRadius: Radius.xxl,
    padding: Spacing.lg + 4,
    overflow: 'hidden',
    minHeight: 120,
    justifyContent: 'flex-end',
  },
  heroCircle1: {
    position: 'absolute',
    right: -24,
    top: -24,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  heroCircle2: {
    position: 'absolute',
    right: 48,
    top: -40,
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  heroTitle: {
    color: '#fff',
    fontSize: FontSize.xl + 1,
    fontWeight: '800',
    lineHeight: 28,
    marginBottom: 6,
  },
  heroSub: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: FontSize.sm,
    lineHeight: 18,
  },

  catScroll: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  catPill: {
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 7,
    borderRadius: Radius.full,
    borderWidth: 1.5,
  },
  catPillText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },

  grid: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },

  miniCard: {
    width: CARD_W,
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  miniImageBox: {
    height: CARD_W * 0.78,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniImage: {
    width: '100%',
    height: '100%',
  },
  miniInfo: {
    padding: Spacing.sm + 2,
  },
  miniName: {
    fontSize: FontSize.sm + 1,
    fontWeight: '700',
    marginBottom: 4,
  },
  miniBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  miniPrice: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },

  guestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  guestBannerText: {
    fontSize: FontSize.sm + 1,
    fontWeight: '600',
    flex: 1,
    marginRight: Spacing.sm,
  },
  guestSignInBtn: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    borderRadius: Radius.full,
  },
  guestSignInText: {
    fontSize: FontSize.sm,
    fontWeight: '800',
  },

  seeAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  seeAllText: {
    fontSize: FontSize.sm + 1,
    fontWeight: '700',
  },

  emptyRow: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xxxl,
  },
  emptyText: {
    fontSize: FontSize.sm,
    textAlign: 'center',
  },
});

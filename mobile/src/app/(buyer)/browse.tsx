import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buyerApi } from '../../services/buyerApi';
import { locationApi } from '../../services/locationApi';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { useAutoLocationDiscovery } from '../../hooks/useAutoLocationDiscovery';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { optimizeCloudinaryUrl } from '../../utils/cloudinaryUrl';
import { EmptyState, ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard } from '../../components/cards';
import { LocationMap, MapMarkerItem } from '../../components/map/LocationMap';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { CategoryItem, FarmerSummary, NearbyFarmersGeoResponse, ProductListing } from '../../types';

const { width: SCREEN_W } = Dimensions.get('window');
const CARD_W = (SCREEN_W - Spacing.lg * 2 - Spacing.md) / 2;

const BROWSE_RADII = [5, 10, 20] as const;
type Tab = 'products' | 'farmers';
type SortOption = 'distance' | 'price_asc' | 'price_desc' | 'rating';

interface BrowseData {
  products: ProductListing[];
  farmers: FarmerSummary[];
  categories: string[];
}

// ─── Category tints (same mapping as home) ───────────────────────────────────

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
  if (l.includes('meat') || l.includes('poultry')) return 'restaurant-outline';
  if (l.includes('spice') || l.includes('coffee') || l.includes('honey')) return 'cafe-outline';
  return 'leaf-outline';
}

// ─── Sign-in modal (shown when guest taps heart / add-to-cart) ───────────────

function SignInModal({
  visible,
  onDismiss,
  onSignIn,
  onGoogle,
  onKeepBrowsing,
}: {
  visible: boolean;
  onDismiss: () => void;
  onSignIn: () => void;
  onGoogle: () => void;
  onKeepBrowsing: () => void;
}) {
  const theme = useThemeColors();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <Pressable style={styles.modalOverlay} onPress={onDismiss}>
        <Pressable
          style={[styles.modalSheet, { backgroundColor: theme.surface }]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* drag handle */}
          <View style={[styles.modalHandle, { backgroundColor: theme.border }]} />

          <View style={[styles.modalIconWrap, { backgroundColor: theme.isDark ? 'rgba(16,185,129,0.14)' : '#D1FAE5' }]}>
            <Ionicons name="lock-closed-outline" size={28} color={theme.primary} />
          </View>

          <Text style={[styles.modalTitle, { color: theme.text }]}>Sign in to check out</Text>
          <Text style={[styles.modalSub, { color: theme.textSecondary }]}>
            Your cart will be kept for you.
          </Text>

          <TouchableOpacity
            style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]}
            onPress={onSignIn}
            activeOpacity={0.88}
          >
            <Text style={[styles.modalPrimaryText, { color: theme.isDark ? '#032216' : '#fff' }]}>
              Continue with phone number
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modalSecondaryBtn, {
              backgroundColor: theme.isDark ? 'rgba(16,185,129,0.12)' : '#EBF7F0',
              borderColor: theme.isDark ? 'rgba(16,185,129,0.25)' : '#A7F3D0',
            }]}
            onPress={onGoogle}
            activeOpacity={0.88}
          >
            <Text style={[styles.modalSecondaryText, { color: theme.primary }]}>
              Continue with Google
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onKeepBrowsing} style={styles.modalGhostBtn}>
            <Text style={[styles.modalGhostText, { color: theme.textSecondary }]}>
              Keep browsing
            </Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ─── Product card for the grid ────────────────────────────────────────────────

function GridProductCard({
  product,
  isFavorite,
  onPress,
  onFavorite,
}: {
  product: ProductListing;
  isFavorite: boolean;
  onPress: () => void;
  onFavorite: () => void;
  onAddToCart: () => void;
}) {
  const theme = useThemeColors();

  const imgs = product.images;
  let imgUrl: string | null = null;
  if (Array.isArray(imgs) && imgs.length > 0) {
    imgUrl = typeof imgs[0] === 'string' ? imgs[0] : imgs[0]?.url || null;
  } else {
    imgUrl = product.imageUrl || null;
  }
  if (imgUrl) imgUrl = optimizeCloudinaryUrl(imgUrl, { width: 400, height: 300 });

  const tintIdx = Math.abs(
    (product.id.charCodeAt(0) ?? 0) + (product.id.charCodeAt(product.id.length - 1) ?? 0)
  ) % CATEGORY_TINTS.length;
  const tint = CATEGORY_TINTS[tintIdx];
  const cardBg = theme.isDark ? tint.dark : tint.light;

  return (
    <TouchableOpacity
      style={[styles.gridCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
      onPress={onPress}
      activeOpacity={0.88}
    >
      {/* image area */}
      <View style={[styles.gridImageBox, { backgroundColor: cardBg }]}>
        {imgUrl ? (
          <Image source={{ uri: imgUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Ionicons name={iconForCategory(product.name)} size={40} color={theme.primary} />
        )}
      </View>

      {/* info row */}
      <View style={styles.gridInfo}>
        <Text style={[styles.gridName, { color: theme.text }]} numberOfLines={1}>
          {product.name}
        </Text>
        <View style={styles.gridBottom}>
          <Text style={[styles.gridPrice, { color: theme.textSecondary }]}>
            ETB {typeof product.pricePerUnit === 'number' ? product.pricePerUnit.toLocaleString() : product.pricePerUnit}
          </Text>
          <TouchableOpacity onPress={onFavorite} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={18}
              color={isFavorite ? '#E53E3E' : theme.textMuted}
            />
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function BuyerBrowseScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { addItem } = useCart();
  const toast = useToast();
  const autoGeo = useAutoLocationDiscovery();
  const params = useLocalSearchParams<{ category?: string; scrollTo?: string; intercity?: string }>();

  const [tab, setTab] = useState<Tab>('products');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [intercityOnly, setIntercityOnly] = useState<boolean>(params.intercity === '1');
  const [favoriteOverrides, setFavoriteOverrides] = useState<Record<string, boolean>>({});
  const [sortBy, setSortBy] = useState<SortOption>('distance');
  const gps = autoGeo.gps;
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [showMap, setShowMap] = useState(false);
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerSummary | null>(null);
  const [signInModalVisible, setSignInModalVisible] = useState(false);

  useEffect(() => {
    if (params.intercity === '1') {
      setIntercityOnly(true);
      setTab('products');
    } else if (params.scrollTo === 'categories') {
      setTab('products');
    }
  }, [params.intercity, params.scrollTo]);

  const category = selectedCategory ?? params.category ?? '';
  const debouncedQuery = useDebouncedValue(query, 350);

  const fetchMarketplace = useCallback(async (): Promise<BrowseData> => {
    const [p, geoF, fallbackF, c] = await Promise.all([
      buyerApi.products({
        search: debouncedQuery.trim() || undefined,
        category: category || undefined,
        sortBy,
        lat: gps?.latitude,
        lng: gps?.longitude,
        radius: gps ? radiusKm : undefined,
      }),
      user && gps
        ? locationApi.nearbyFarmers({ latitude: gps.latitude, longitude: gps.longitude, radiusKm, limit: 30 }).catch(() => null)
        : Promise.resolve(null),
      buyerApi.farmers(gps?.latitude, gps?.longitude, radiusKm).catch(() => null),
      buyerApi.categories().catch(() => null),
    ]);
    const geoPayload = unwrapResponse<NearbyFarmersGeoResponse>(geoF);
    const farmers: FarmerSummary[] = geoPayload?.farmers
      ? geoPayload.farmers.map((f) => ({
          id: f.farmerId,
          fullName: f.fullName,
          farmName: f.farmName ?? undefined,
          locationName: f.farmLocation ?? undefined,
          isVerified: f.isVerified,
          rating: f.ratingAverage ?? undefined,
          productCount: (f as { activeProductsCount?: number; activeProductCount?: number }).activeProductsCount ?? f.activeProductCount,
          distanceKm: f.straightLineDistanceKm,
          latitude: f.farmLatitude,
          longitude: f.farmLongitude,
        }))
      : extractList<FarmerSummary>(fallbackF, 'farmers');
    const rawCats = extractList<CategoryItem | string>(c, 'categories');
    return {
      products: extractList<ProductListing>(p, 'products', 'items'),
      farmers,
      categories: rawCats.map((item) => (typeof item === 'string' ? item : item.name)).filter(Boolean),
    };
  }, [debouncedQuery, category, sortBy, gps, radiusKm, user]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(fetchMarketplace, 'Failed to load marketplace.');

  const allProducts = data?.products ?? [];
  const products = useMemo(
    () => (intercityOnly ? allProducts.filter((p) => Boolean(p.intercityEligible)) : allProducts),
    [allProducts, intercityOnly]
  );
  const farmers = data?.farmers ?? [];
  const categories = data?.categories ?? [];

  if (loading && !data) return <LoadingView label="Loading marketplace…" />;
  if (error && products.length === 0 && farmers.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const mapMarkers: MapMarkerItem[] = [
    ...(gps ? [{ id: 'buyer-me', latitude: gps.latitude, longitude: gps.longitude, title: 'Your Location', role: 'BUYER' as const }] : []),
    ...farmers
      .filter((f) => typeof f.latitude === 'number' && typeof f.longitude === 'number')
      .map((f) => ({
        id: f.id || f.userId || f.farmName || 'f',
        latitude: f.latitude!,
        longitude: f.longitude!,
        title: f.farmName || f.fullName || 'Farmer',
        subtitle: f.distanceKm != null ? `${f.distanceKm.toFixed(1)} km away` : undefined,
        role: 'FARMER' as const,
        onPress: () => setSelectedFarmer(f),
      })),
  ];

  const handleToggleFavorite = async (item: ProductListing) => {
    if (!user) {
      setSignInModalVisible(true);
      return;
    }
    const prev = favoriteOverrides[item.id] ?? Boolean(item.isFavorite);
    setFavoriteOverrides((curr) => ({ ...curr, [item.id]: !prev }));
    try {
      await buyerApi.toggleFavorite(item.id);
    } catch (err) {
      setFavoriteOverrides((curr) => ({ ...curr, [item.id]: prev }));
      toast.showToast(getErrorMessage(err, 'Could not update favorite product.'), 'error');
    }
  };

  const handleAddToCart = (item: ProductListing) => {
    if (!user) { setSignInModalVisible(true); return; }
    const imgs = item.images;
    const firstImg = Array.isArray(imgs) && imgs.length > 0
      ? (typeof imgs[0] === 'string' ? imgs[0] : imgs[0]?.url || null)
      : item.imageUrl || null;
    addItem({ listingId: item.id, name: item.name, unitPrice: item.pricePerUnit, unit: item.unit || 'kg', imageUrl: firstImg, farmerName: item.farmName || item.farmerName }, 1);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      {/* ── Header ── */}
      <View
        style={[
          styles.headerRow,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + (Platform.OS === 'android' ? 8 : 4),
            borderBottomColor: theme.border,
          },
        ]}
      >
        {router.canGoBack() ? (
          <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 24 }} />
        )}

        <Text style={[styles.headerTitle, { color: theme.text }]}>Marketplace</Text>

        <TouchableOpacity
          style={[styles.headerIcon, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={!user ? () => setSignInModalVisible(true) : () => router.push('/shared/notifications')}
        >
          <Ionicons name="notifications-outline" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      {/* ── Filter bar ── */}
      <View style={[styles.filterBar, { backgroundColor: theme.background }]}>
        {/* Search */}
        <View style={[styles.searchRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Ionicons name="search-outline" size={16} color={theme.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Search produce, farmers…"
            placeholderTextColor={theme.textMuted}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={16} color={theme.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Tabs + sort */}
        <View style={styles.tabsRow}>
          {(['products', 'farmers'] as Tab[]).map((t) => (
            <TouchableOpacity
              key={t}
              style={[
                styles.tabBtn,
                tab === t
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => setTab(t)}
            >
              <Text
                style={[
                  styles.tabText,
                  tab === t
                    ? { color: theme.isDark ? '#032216' : '#fff' }
                    : { color: theme.textSecondary },
                ]}
              >
                {t === 'products' ? 'Products' : 'Farmers'}
              </Text>
            </TouchableOpacity>
          ))}

          <View style={{ flex: 1 }} />

          <TouchableOpacity
            style={styles.sortBtn}
            onPress={() =>
              setSortBy((s) =>
                s === 'distance' ? 'price_asc' : s === 'price_asc' ? 'price_desc' : s === 'price_desc' ? 'rating' : 'distance'
              )
            }
          >
            <Ionicons name="swap-vertical-outline" size={14} color={theme.primary} />
            <Text style={[styles.sortText, { color: theme.primary }]}>
              {sortBy === 'distance' ? 'Nearest' : sortBy === 'price_asc' ? 'Price ↑' : sortBy === 'price_desc' ? 'Price ↓' : 'Top rated'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Category chips */}
        {tab === 'products' && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipScroll}
          >
            <TouchableOpacity
              style={[
                styles.chip,
                intercityOnly
                  ? { backgroundColor: theme.isDark ? 'rgba(16,185,129,0.22)' : Colors.primaryLight, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => setIntercityOnly((v) => !v)}
            >
              <Ionicons name="bus-outline" size={13} color={intercityOnly ? theme.primary : theme.textSecondary} />
              <Text style={[styles.chipText, intercityOnly ? { color: theme.primary, fontWeight: '700' } : { color: theme.textSecondary }]}>
                Intercity Bulk
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.chip, !category ? { backgroundColor: theme.isDark ? 'rgba(16,185,129,0.22)' : Colors.primaryLight, borderColor: theme.primary } : { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => setSelectedCategory('')}
            >
              <Text style={[styles.chipText, !category ? { color: theme.primary, fontWeight: '700' } : { color: theme.textSecondary }]}>
                All
              </Text>
            </TouchableOpacity>
            {categories.slice(0, 12).map((c) => {
              const active = category === c;
              return (
                <TouchableOpacity
                  key={c}
                  style={[
                    styles.chip,
                    active
                      ? { backgroundColor: theme.isDark ? 'rgba(16,185,129,0.22)' : Colors.primaryLight, borderColor: theme.primary }
                      : { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                  onPress={() => setSelectedCategory(c)}
                >
                  <Text style={[styles.chipText, active ? { color: theme.primary, fontWeight: '700' } : { color: theme.textSecondary }]}>
                    {c}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Radius chips for farmer tab */}
        {tab === 'farmers' && gps && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
            {BROWSE_RADII.map((r) => (
              <TouchableOpacity
                key={r}
                style={[
                  styles.chip,
                  radiusKm === r
                    ? { backgroundColor: theme.isDark ? 'rgba(16,185,129,0.22)' : Colors.primaryLight, borderColor: theme.primary }
                    : { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
                onPress={() => setRadiusKm(r)}
              >
                <Text style={[styles.chipText, radiusKm === r ? { color: theme.primary, fontWeight: '700' } : { color: theme.textSecondary }]}>
                  {r} km
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.chip, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => setShowMap((v) => !v)}
            >
              <Ionicons name={showMap ? 'list-outline' : 'map-outline'} size={13} color={theme.primary} />
              <Text style={[styles.chipText, { color: theme.primary, fontWeight: '700' }]}>
                {showMap ? 'List' : 'Map'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>

      {/* ── Map (farmers) ── */}
      {tab === 'farmers' && showMap && gps && (
        <View style={{ marginHorizontal: Spacing.lg, marginBottom: Spacing.sm }}>
          <LocationMap height={190} markers={mapMarkers} radiusCircle={{ center: gps, radiusKm }} />
          {selectedFarmer && (
            <View style={[styles.farmerPreview, { backgroundColor: theme.surface, borderColor: theme.primary + '55' }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.farmerPreviewName, { color: theme.text }]} numberOfLines={1}>
                  {selectedFarmer.farmName || selectedFarmer.fullName || 'Farmer'}
                </Text>
                <Text style={[styles.farmerPreviewSub, { color: theme.textSecondary }]} numberOfLines={1}>
                  {selectedFarmer.locationName || 'Verified farm'}
                  {selectedFarmer.distanceKm != null ? ` · ${selectedFarmer.distanceKm.toFixed(1)} km` : ''}
                  {selectedFarmer.rating != null ? ` · ★ ${Number(selectedFarmer.rating).toFixed(1)}` : ''}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.farmerPreviewBtn, { backgroundColor: theme.primary }]}
                onPress={() => {
                  const fid = selectedFarmer.id || selectedFarmer.userId || '';
                  if (fid) router.push({ pathname: '/shared/farmer/[id]', params: { id: fid } });
                }}
              >
                <Text style={{ color: theme.isDark ? '#032216' : '#fff', fontSize: FontSize.xs, fontWeight: '800' }}>
                  View Farm
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedFarmer(null)} style={{ padding: 4 }}>
                <Ionicons name="close" size={16} color={theme.textMuted} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {/* ── Products grid ── */}
      {tab === 'products' ? (
        <FlatList
          key="browse-products-grid"
          data={products}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={styles.colWrapper}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
          ListEmptyComponent={
            <EmptyState icon="leaf-outline" title="No products found" subtitle="Try a different search or category." />
          }
          renderItem={({ item }) => (
            <GridProductCard
              product={item}
              isFavorite={favoriteOverrides[item.id] ?? Boolean(item.isFavorite)}
              onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: item.id } })}
              onFavorite={() => void handleToggleFavorite(item)}
              onAddToCart={() => handleAddToCart(item)}
            />
          )}
        />
      ) : (
        <FlatList
          key="browse-farmers-list"
          data={farmers}
          keyExtractor={(f) => f.id || f.userId || f.farmName || 'farmer'}
          contentContainerStyle={[styles.listContent, { paddingTop: Spacing.sm }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
          ListEmptyComponent={<EmptyState icon="people-outline" title="No farmers found" />}
          renderItem={({ item }) => {
            const farmerId = item.id || item.userId || '';
            return (
              <FarmerCard
                farmer={item}
                onPress={() => farmerId && router.push({ pathname: '/shared/farmer/[id]', params: { id: farmerId } })}
                onSave={async () => {
                  if (!user) { setSignInModalVisible(true); return; }
                  if (!farmerId) return;
                  try {
                    await buyerApi.toggleSavedFarmer(farmerId);
                    reload();
                  } catch (err) {
                    toast.showToast(getErrorMessage(err, 'Could not update saved farmer.'), 'error');
                  }
                }}
              />
            );
          }}
        />
      )}

      {/* ── Sign-in modal ── */}
      <SignInModal
        visible={signInModalVisible}
        onDismiss={() => setSignInModalVisible(false)}
        onSignIn={() => {
          setSignInModalVisible(false);
          router.push('/(auth)/login');
        }}
        onGoogle={() => {
          setSignInModalVisible(false);
          router.push('/(auth)/login');
        }}
        onKeepBrowsing={() => setSignInModalVisible(false)}
      />
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1 },

  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: FontSize.xl,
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

  filterBar: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xs,
    // Explicit background so scrolling product list doesn't bleed through
    // (actual color is applied inline via { backgroundColor: theme.background })
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'android' ? 2 : 4,
    marginBottom: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: FontSize.md,
    paddingVertical: 10,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  tabBtn: {
    paddingHorizontal: Spacing.md + 2,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1.5,
  },
  tabText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
  },
  sortText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  chipScroll: {
    gap: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  chipText: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },

  colWrapper: {
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  listContent: {
    paddingTop: Spacing.md,
    paddingBottom: 100,
    paddingHorizontal: 0,
  },

  gridCard: {
    width: CARD_W,
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  gridImageBox: {
    height: CARD_W * 0.78,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gridInfo: {
    padding: Spacing.sm + 2,
  },
  gridName: {
    fontSize: FontSize.sm + 1,
    fontWeight: '700',
    marginBottom: 4,
  },
  gridBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gridPrice: {
    fontSize: FontSize.sm,
    fontWeight: '600',
  },

  farmerPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  farmerPreviewName: { fontSize: FontSize.sm, fontWeight: '800' },
  farmerPreviewSub: { fontSize: FontSize.xs, marginTop: 2 },
  farmerPreviewBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.sm,
    paddingBottom: 40,
    alignItems: 'center',
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: Spacing.lg,
  },
  modalIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    fontSize: FontSize.xl,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  modalSub: {
    fontSize: FontSize.sm + 1,
    textAlign: 'center',
    marginBottom: Spacing.xl,
    lineHeight: 20,
  },
  modalPrimaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: Radius.xl,
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  modalPrimaryText: {
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  modalSecondaryBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: Radius.xl,
    alignItems: 'center',
    marginBottom: Spacing.sm,
    borderWidth: 1,
  },
  modalSecondaryText: {
    fontSize: FontSize.md,
    fontWeight: '800',
  },
  modalGhostBtn: {
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  modalGhostText: {
    fontSize: FontSize.md,
    fontWeight: '600',
  },
});

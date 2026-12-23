import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buyerApi } from '../../services/buyerApi';
import { locationApi } from '../../services/locationApi';
import { useCart } from '../../contexts/CartContext';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { useAutoLocationDiscovery } from '../../hooks/useAutoLocationDiscovery';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { extractList, unwrapResponse } from '../../utils/format';
import { EmptyState, ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard, ProductCard } from '../../components/cards';
import { NearestFarmersLocationModal } from '../../components/location/NearestFarmersLocationModal';
import { LocationMap, MapMarkerItem } from '../../components/map/LocationMap';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { CategoryItem, FarmerSummary, NearbyFarmersGeoResponse, ProductListing } from '../../types';

const BROWSE_RADII = [5, 10, 20] as const;

type Tab = 'products' | 'farmers';
type SortOption = 'distance' | 'price_asc' | 'price_desc' | 'rating';

interface BrowseData {
  products: ProductListing[];
  farmers: FarmerSummary[];
  categories: string[];
}

export default function BuyerBrowseScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const { addItem } = useCart();
  const autoGeo = useAutoLocationDiscovery();
  const params = useLocalSearchParams<{ category?: string }>();
  const [tab, setTab] = useState<Tab>('products');
  const [query, setQuery] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('distance');
  const gps = autoGeo.gps;
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [showMap, setShowMap] = useState(false);
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerSummary | null>(null);

  const category = selectedCategory ?? params.category ?? '';
  const debouncedQuery = useDebouncedValue(query, 350);
  const debouncedMin = useDebouncedValue(minPrice, 350);
  const debouncedMax = useDebouncedValue(maxPrice, 350);

  const fetchMarketplace = useCallback(async (): Promise<BrowseData> => {
    const parsedMin = debouncedMin.trim() !== '' && Number.isFinite(Number(debouncedMin)) ? Number(debouncedMin) : undefined;
    const parsedMax = debouncedMax.trim() !== '' && Number.isFinite(Number(debouncedMax)) ? Number(debouncedMax) : undefined;
    const [p, geoF, fallbackF, c] = await Promise.all([
      buyerApi.products({
        search: debouncedQuery.trim() || undefined,
        category: category || undefined,
        minPrice: parsedMin,
        maxPrice: parsedMax,
        sortBy,
        lat: gps?.latitude,
        lng: gps?.longitude,
        radius: gps ? radiusKm : undefined,
      }),
      gps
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
          productCount: f.activeProductCount,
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
  }, [debouncedQuery, debouncedMin, debouncedMax, category, sortBy, gps, radiusKm]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchMarketplace,
    'Failed to load marketplace.'
  );

  const products = data?.products ?? [];
  const farmers = data?.farmers ?? [];
  const categories = data?.categories ?? [];

  if (loading && !data) return <LoadingView label="Loading marketplace…" />;
  if (error && products.length === 0 && farmers.length === 0) {
    return <ErrorView message={error} onRetry={reload} />;
  }

  const detectGps = async () => {
    await autoGeo.requestAndEnableLocation();
  };

  const mapMarkers: MapMarkerItem[] = [
    ...(gps
      ? [{ id: 'buyer-me', latitude: gps.latitude, longitude: gps.longitude, title: 'Your Location', role: 'BUYER' as const }]
      : []),
    ...farmers
      .filter((f) => typeof f.latitude === 'number' && typeof f.longitude === 'number')
      .map((f) => ({
        id: f.id || f.userId || f.farmName || 'f',
        latitude: f.latitude!,
        longitude: f.longitude!,
        title: f.farmName || f.fullName || f.name || 'Farmer',
        subtitle: f.distanceKm != null ? `${f.distanceKm.toFixed(1)} km away` : undefined,
        role: 'FARMER' as const,
        onPress: () => setSelectedFarmer(f),
      })),
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm }}>
          <Text style={[styles.title, { marginBottom: 0 }]}>Marketplace</Text>
          <TouchableOpacity
            onPress={() => (gps && tab === 'farmers' ? setShowMap((v) => !v) : void detectGps())}
            style={styles.sortBtn}
          >
            <Ionicons name={showMap && tab === 'farmers' ? 'list-outline' : 'locate-outline'} size={15} color={Colors.primary} />
            <Text style={styles.sortText}>
              {gps ? (tab === 'farmers' ? (showMap ? 'List' : 'Map') : `${radiusKm} km GPS`) : 'Near Me'}
            </Text>
          </TouchableOpacity>
        </View>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search produce, farmers…"
            placeholderTextColor={Colors.textMuted}
            value={query}
            onChangeText={setQuery}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          ) : null}
      </View>
        <View style={styles.tabsRow}>
          {(['products', 'farmers'] as Tab[]).map((t) => (
            <TouchableOpacity
              key={t}
              style={[styles.tab, tab === t && { backgroundColor: theme.primary, borderColor: theme.primary }]}
              onPress={() => setTab(t)}
            >
              <Text style={[styles.tabText, tab === t && { color: theme.primaryOnDarkText }]}>
                {t === 'products' ? 'Products' : 'Farmers'}
              </Text>
            </TouchableOpacity>
          ))}
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            onPress={() =>
              setSortBy((s) =>
                s === 'distance'
                  ? 'price_asc'
                  : s === 'price_asc'
                  ? 'price_desc'
                  : s === 'price_desc'
                  ? 'rating'
                  : 'distance'
              )
            }
            style={styles.sortBtn}
          >
            <Ionicons name="swap-vertical" size={14} color={Colors.primary} />
            <Text style={styles.sortText}>
              {sortBy === 'distance'
                ? 'Nearest'
                : sortBy === 'price_asc'
                ? 'Price ↑'
                : sortBy === 'price_desc'
                ? 'Price ↓'
                : 'Top Rated'}
            </Text>
          </TouchableOpacity>
      </View>
        {tab === 'products' && (
          <View style={{ flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm }}>
            <TextInput
              style={[styles.searchWrap, { flex: 1, marginBottom: 0, paddingVertical: 6, fontSize: FontSize.xs }]}
              placeholder="Min ETB"
              placeholderTextColor={Colors.textMuted}
              keyboardType="numeric"
              value={minPrice}
              onChangeText={setMinPrice}
            />
            <TextInput
              style={[styles.searchWrap, { flex: 1, marginBottom: 0, paddingVertical: 6, fontSize: FontSize.xs }]}
              placeholder="Max ETB"
              placeholderTextColor={Colors.textMuted}
              keyboardType="numeric"
              value={maxPrice}
              onChangeText={setMaxPrice}
            />
          </View>
        )}
        {tab === 'products' && categories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.sm }}>
            <TouchableOpacity style={[styles.chip, !category && styles.chipActive]} onPress={() => setSelectedCategory('')}>
              <Text style={[styles.chipText, !category && styles.chipTextActive]}>All</Text>
            </TouchableOpacity>
            {categories.slice(0, 12).map((c) => (
              <TouchableOpacity key={c} style={[styles.chip, category === c && styles.chipActive]} onPress={() => setSelectedCategory(c)}>
                <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
        {tab === 'farmers' && gps && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.sm }}>
              {BROWSE_RADII.map((r) => (
                <TouchableOpacity key={r} style={[styles.chip, radiusKm === r && styles.chipActive]} onPress={() => setRadiusKm(r)}>
                  <Text style={[styles.chipText, radiusKm === r && styles.chipTextActive]}>{r} km radius</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {showMap && (
              <View style={{ marginBottom: Spacing.sm }}>
                <LocationMap height={200} markers={mapMarkers} radiusCircle={{ center: gps, radiusKm }} />
                {selectedFarmer && (
                  <View style={[styles.farmerPreviewCard, { backgroundColor: theme.surface, borderColor: theme.primary + '55' }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.farmerPreviewName, { color: theme.text }]} numberOfLines={1}>
                        {selectedFarmer.farmName || selectedFarmer.fullName || selectedFarmer.name || 'Farmer'}
                      </Text>
                      <Text style={[styles.farmerPreviewSub, { color: theme.textSecondary }]} numberOfLines={1}>
                        {selectedFarmer.locationName || 'Farm verified'}
                        {selectedFarmer.distanceKm != null ? ` · ${selectedFarmer.distanceKm.toFixed(1)} km` : ''}
                        {selectedFarmer.rating != null ? ` · ★ ${Number(selectedFarmer.rating).toFixed(1)}` : ''}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.farmerPreviewCta, { backgroundColor: theme.primary }]}
                      onPress={() => {
                        const fid = selectedFarmer.id || selectedFarmer.userId || '';
                        if (fid) router.push({ pathname: '/shared/farmer/[id]', params: { id: fid } });
                      }}
                    >
                      <Text style={[styles.farmerPreviewCtaText, { color: theme.primaryOnDarkText }]}>View Farm</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setSelectedFarmer(null)} style={{ padding: 4 }}>
                      <Ionicons name="close" size={16} color={theme.textMuted} />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          </>
        )}
      </View>

      {tab === 'products' ? (
        <FlatList
          data={products}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={{ gap: Spacing.md, alignItems: 'flex-start' }}
          contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={<EmptyState icon="leaf-outline" title="No products found" subtitle="Try a different search or category." />}
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              showFarmer
              onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: item.id } })}
              onAddToCart={() => {
                const imgs = item.images;
                const firstImg =
                  Array.isArray(imgs) && imgs.length > 0
                    ? typeof imgs[0] === 'string'
                      ? imgs[0]
                      : imgs[0]?.url || null
                    : item.imageUrl || null;
                addItem(
                  {
                    listingId: item.id,
                    name: item.name,
                    unitPrice: item.pricePerUnit,
                    unit: item.unit || 'kg',
                    imageUrl: firstImg,
                    farmerName: item.farmName || item.farmerName,
                  },
                  1
                );
              }}
              onFavorite={async () => {
                try {
                  await buyerApi.toggleFavorite(item.id);
                  reload();
                } catch {}
              }}
            />
          )}
        />
      ) : (
        <FlatList
          data={farmers}
          keyExtractor={(f) => f.id || f.userId || f.farmName || 'farmer'}
          contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={<EmptyState icon="people-outline" title="No farmers found" />}
          renderItem={({ item }) => {
            const farmerId = item.id || item.userId || '';
            return (
              <FarmerCard
                farmer={item}
                onPress={() =>
                  farmerId && router.push({ pathname: '/shared/farmer/[id]', params: { id: farmerId } })
                }
                onSave={async () => {
                  if (!farmerId) return;
                  try {
                    await buyerApi.toggleSavedFarmer(farmerId);
                    reload();
                  } catch {}
                }}
              />
            );
          }}
        />
      )}
      <NearestFarmersLocationModal
        gps={gps}
        permissionStatus={autoGeo.permissionStatus}
        canAskAgain={autoGeo.canAskAgain}
        requesting={autoGeo.requesting}
        errorMessage={autoGeo.errorMessage}
        enablePromptOpen={autoGeo.enablePromptOpen}
        nearestPopupOpen={autoGeo.nearestPopupOpen}
        onEnableLocation={() => void autoGeo.requestAndEnableLocation()}
        onDismissEnablePrompt={autoGeo.dismissEnablePrompt}
        onCloseNearestPopup={autoGeo.closeNearestPopup}
        onBrowseNearestProducts={() => {
          setTab('products');
          setSortBy('distance');
        }}
        onBrowseAllFarmers={() => setTab('farmers')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  title: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.text, marginBottom: Spacing.md },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.surface,
    borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.lg, paddingVertical: 4, marginBottom: Spacing.md,
  },
  searchInput: { flex: 1, fontSize: FontSize.md, color: Colors.text, paddingVertical: 10 },
  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  tab: { paddingHorizontal: Spacing.lg, paddingVertical: 8, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.textSecondary },
  tabTextActive: { color: '#fff' },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, paddingVertical: 6 },
  sortText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  farmerPreviewCard: {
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
  farmerPreviewCta: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  farmerPreviewCtaText: { fontSize: FontSize.xs, fontWeight: '800' },
});

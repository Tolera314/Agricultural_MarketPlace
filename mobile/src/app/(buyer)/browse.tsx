import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { extractList } from '../../utils/format';
import { EmptyState, ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard, ProductCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { CategoryItem, FarmerSummary, ProductListing } from '../../types';

type Tab = 'products' | 'farmers';
type SortOption = 'nearest' | 'price_asc' | 'price_desc';

interface BrowseData {
  products: ProductListing[];
  farmers: FarmerSummary[];
  categories: string[];
}

export default function BuyerBrowseScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string }>();
  const [tab, setTab] = useState<Tab>('products');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('nearest');

  const category = selectedCategory ?? params.category ?? '';
  const debouncedQuery = useDebouncedValue(query, 350);

  const fetchMarketplace = useCallback(async (): Promise<BrowseData> => {
    const [p, f, c] = await Promise.all([
      buyerApi.products({
        search: debouncedQuery.trim() || undefined,
        category: category || undefined,
        sortBy,
      }),
      buyerApi.farmers().catch(() => null),
      buyerApi.categories().catch(() => null),
    ]);
    const rawCats = extractList<CategoryItem | string>(c, 'categories');
    return {
      products: extractList<ProductListing>(p, 'products', 'items'),
      farmers: extractList<FarmerSummary>(f, 'farmers'),
      categories: rawCats.map((item) => (typeof item === 'string' ? item : item.name)).filter(Boolean),
    };
  }, [debouncedQuery, category, sortBy]);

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

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <Text style={styles.title}>Marketplace</Text>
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
            <TouchableOpacity key={t} style={[styles.tab, tab === t && styles.tabActive]} onPress={() => setTab(t)}>
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                {t === 'products' ? 'Products' : 'Farmers'}
              </Text>
            </TouchableOpacity>
          ))}
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            onPress={() =>
              setSortBy((s) => (s === 'nearest' ? 'price_asc' : s === 'price_asc' ? 'price_desc' : 'nearest'))
            }
            style={styles.sortBtn}
          >
            <Ionicons name="swap-vertical" size={14} color={Colors.primary} />
            <Text style={styles.sortText}>
              {sortBy === 'nearest' ? 'Nearest' : sortBy === 'price_asc' ? 'Price ↑' : 'Price ↓'}
            </Text>
          </TouchableOpacity>
        </View>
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
      </View>

      {tab === 'products' ? (
        <FlatList
          data={products}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={{ gap: Spacing.md }}
          contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={<EmptyState icon="leaf-outline" title="No products found" subtitle="Try a different search or category." />}
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              showFarmer
              onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: item.id } })}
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
});

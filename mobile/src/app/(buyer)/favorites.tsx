import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { buyerApi } from '../../services/buyerApi';
import { EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { ProductCard } from '../../components/cards';
import { Colors, Spacing } from '../../constants/theme';

export default function BuyerFavoritesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await buyerApi.favorites();
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.favorites || d?.products || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load favorites.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading favorites…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  const remove = async (listingId: string) => {
    try { await buyerApi.toggleFavorite(listingId); load(); } catch {}
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Favorites" subtitle="Products you saved for later" />
      </View>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id || p.listingId}
        numColumns={2}
        columnWrapperStyle={{ gap: Spacing.md }}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="heart-outline" title="No favorites yet" subtitle="Tap the heart on any product to save it here." />}
        renderItem={({ item }) => {
          const product = item.product || item.listing || item;
          return (
            <View>
              <ProductCard
                product={{ ...product, isFavorite: true }}
                onPress={() => router.push(`/shared/product/${product.id}` as any)}
                onFavorite={() => remove(product.id)}
              />
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
});

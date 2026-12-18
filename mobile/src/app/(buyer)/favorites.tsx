import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { ProductCard } from '../../components/cards';
import { Colors, Spacing } from '../../constants/theme';
import { FavoriteRecord, ProductListing } from '../../types';

function resolveFavoriteProduct(entry: FavoriteRecord | ProductListing): ProductListing {
  if ('product' in entry && entry.product) return entry.product;
  if ('listing' in entry && entry.listing) return entry.listing;
  return entry as ProductListing;
}

export default function BuyerFavoritesScreen() {
  const router = useRouter();
  const fetchFavorites = useCallback(async (): Promise<ProductListing[]> => {
    const res = await buyerApi.favorites();
    const payload = unwrapResponse<FavoriteRecord[] | { favorites?: FavoriteRecord[]; products?: ProductListing[] }>(res);
    if (Array.isArray(payload)) return payload.map(resolveFavoriteProduct);
    if (payload?.favorites) return payload.favorites.map(resolveFavoriteProduct);
    return extractList<ProductListing>(res, 'products');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchFavorites,
    'Failed to load favorites.'
  );
  const items = data ?? [];

  if (loading && !data) return <LoadingView label="Loading favorites…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const remove = async (listingId: string) => {
    try {
      await buyerApi.toggleFavorite(listingId);
      reload();
    } catch {
      // ignore transient toggle error
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Favorites" subtitle="Products you saved for later" />
      </View>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        numColumns={2}
        columnWrapperStyle={{ gap: Spacing.md }}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="heart-outline" title="No favorites yet" subtitle="Tap the heart on any product to save it here." />}
        renderItem={({ item }) => (
          <View>
            <ProductCard
              product={{ ...item, isFavorite: true }}
              onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: item.id } })}
              onFavorite={() => remove(item.id)}
            />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
});

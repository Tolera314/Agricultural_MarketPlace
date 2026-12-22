import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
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
  const { isAuthenticated } = useAuth();
  const fetchFavorites = useCallback(async (): Promise<ProductListing[]> => {
    if (!isAuthenticated) return [];
    const res = await buyerApi.favorites();
    const payload = unwrapResponse<FavoriteRecord[] | { favorites?: FavoriteRecord[]; products?: ProductListing[] }>(res);
    if (Array.isArray(payload)) return payload.map(resolveFavoriteProduct);
    if (payload?.favorites) return payload.favorites.map(resolveFavoriteProduct);
    return extractList<ProductListing>(res, 'products');
  }, [isAuthenticated]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchFavorites,
    'Failed to load favorites.'
  );
  const items = data ?? [];

  if (!isAuthenticated) {
    return (
      <View style={styles.screen}>
        <View style={styles.headerPad}>
          <ScreenHeader title="Favorites" subtitle="Save your preferred farm produce" />
        </View>
        <EmptyState
          icon="heart-outline"
          title="Sign in to view saved items"
          subtitle="Create an account or sign in to bookmark produce and farmers."
          action={
            <Button
              title="Sign In"
              onPress={() => router.push({ pathname: '/(auth)/login', params: { redirect: '/(buyer)/favorites' } })}
              style={{ marginTop: Spacing.md }}
            />
          }
        />
      </View>
    );
  }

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

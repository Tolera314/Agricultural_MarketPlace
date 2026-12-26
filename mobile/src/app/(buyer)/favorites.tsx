import React, { useCallback, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { FarmerCard, ProductCard } from '../../components/cards';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerSummary, FavoriteRecord, ProductListing } from '../../types';

function resolveFavoriteProduct(entry: FavoriteRecord | ProductListing): ProductListing {
  if ('product' in entry && entry.product) return entry.product;
  if ('listing' in entry && entry.listing) return entry.listing;
  return entry as ProductListing;
}

function firstProductImage(p: ProductListing): string | null {
  if (Array.isArray(p.images) && p.images.length > 0) {
    const first = p.images[0];
    return typeof first === 'string' ? first : first?.url || null;
  }
  return p.imageUrl || null;
}

type SavedTab = 'products' | 'farmers';

interface SavedData {
  products: ProductListing[];
  farmers: FarmerSummary[];
}

export default function BuyerFavoritesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const [tab, setTab] = useState<SavedTab>('products');

  const fetchSaved = useCallback(async (): Promise<SavedData> => {
    if (!isAuthenticated) return { products: [], farmers: [] };
    const [favRes, farmersRes] = await Promise.all([
      buyerApi.favorites().catch(() => null),
      buyerApi.savedFarmers().catch(() => null),
    ]);
    const payload = unwrapResponse<FavoriteRecord[] | { favorites?: FavoriteRecord[]; products?: ProductListing[] }>(
      favRes
    );
    const products = Array.isArray(payload)
      ? payload.map(resolveFavoriteProduct)
      : payload?.favorites
      ? payload.favorites.map(resolveFavoriteProduct)
      : extractList<ProductListing>(favRes, 'products');
    const farmers = extractList<FarmerSummary>(farmersRes, 'farmers');
    return { products, farmers };
  }, [isAuthenticated]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchSaved,
    'Failed to load saved items.'
  );
  const items = data?.products ?? [];
  const savedFarmers = data?.farmers ?? [];

  if (!isAuthenticated) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <View style={styles.headerPad}>
          <ScreenHeader title="Saved" subtitle="Save your preferred farm produce & growers" />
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

  if (loading && !data) return <LoadingView label="Loading saved items…" />;
  if (error && items.length === 0 && savedFarmers.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const removeFavorite = async (listingId: string) => {
    try {
      await buyerApi.toggleFavorite(listingId);
      reload();
    } catch (err) {
      Alert.alert('Error', getErrorMessage(err, 'Could not update favorite product.'));
    }
  };

  const removeSavedFarmer = async (farmerId: string) => {
    try {
      await buyerApi.toggleSavedFarmer(farmerId);
      reload();
    } catch (err) {
      Alert.alert('Error', getErrorMessage(err, 'Could not update saved farmer.'));
    }
  };

  const quickAddToCart = (item: ProductListing) => {
    addItem(
      {
        listingId: item.id,
        name: item.name,
        unitPrice: Number(item.pricePerUnit ?? item.price ?? 0),
        unit: item.unit || 'kg',
        imageUrl: firstProductImage(item),
        farmerName: item.farmName || item.farmerName || undefined,
      },
      1
    );
    Alert.alert('Added to cart', `${item.name} added to your shopping bag.`);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Saved" subtitle="Favorites & followed farmers" />
        <View style={styles.tabsRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: tab === 'products' }}
            style={[
              styles.tabBtn,
              {
                backgroundColor: tab === 'products' ? theme.primary : theme.surface,
                borderColor: tab === 'products' ? theme.primary : theme.border,
              },
            ]}
            onPress={() => setTab('products')}
          >
            <Text style={[styles.tabText, { color: tab === 'products' ? theme.primaryOnDarkText : theme.textSecondary }]}>
              Produce ({items.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: tab === 'farmers' }}
            style={[
              styles.tabBtn,
              {
                backgroundColor: tab === 'farmers' ? theme.primary : theme.surface,
                borderColor: tab === 'farmers' ? theme.primary : theme.border,
              },
            ]}
            onPress={() => setTab('farmers')}
          >
            <Text style={[styles.tabText, { color: tab === 'farmers' ? theme.primaryOnDarkText : theme.textSecondary }]}>
              Farmers ({savedFarmers.length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {tab === 'products' ? (
        <FlatList
          key="saved-products-grid"
          data={items}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={{ gap: Spacing.md, alignItems: 'flex-start' }}
          contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 110, gap: Spacing.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
          ListEmptyComponent={<EmptyState icon="heart-outline" title="No favorite produce yet" subtitle="Tap the heart on any product to save it here." />}
          renderItem={({ item }) => (
            <View>
              <ProductCard
                product={{ ...item, isFavorite: true }}
                onPress={() => router.push({ pathname: '/shared/product/[id]', params: { id: item.id } })}
                onFavorite={() => void removeFavorite(item.id)}
                onAddToCart={() => quickAddToCart(item)}
              />
            </View>
          )}
        />
      ) : (
        <FlatList
          key="saved-farmers-list"
          data={savedFarmers}
          keyExtractor={(f) => f.id || f.userId || f.farmName || 'saved-farmer'}
          contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 110, gap: Spacing.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
          ListEmptyComponent={<EmptyState icon="storefront-outline" title="No saved farmers yet" subtitle="Bookmark verified growers to reorder quickly." />}
          renderItem={({ item }) => {
            const farmerId = item.id || item.userId || '';
            return (
              <FarmerCard
                farmer={{ ...item, isSaved: true }}
                onPress={() => farmerId && router.push({ pathname: '/shared/farmer/[id]', params: { id: farmerId } })}
                onSave={() => farmerId && void removeSavedFarmer(farmerId)}
              />
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  tabsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
  },
  tabText: { fontSize: FontSize.xs, fontWeight: '700' },
});

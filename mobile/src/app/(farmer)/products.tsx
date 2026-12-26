import React, { useCallback } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage } from '../../utils/format';
import { EmptyState, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { ProductListing } from '../../types';

function img(p: ProductListing): string | null {
  const i = p.images;
  if (Array.isArray(i) && i.length) {
    const first = i[0];
    return typeof first === 'string' ? first : first?.url || null;
  }
  return p.imageUrl || null;
}

export default function FarmerProductsScreen() {
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const fetchProducts = useCallback(async (): Promise<ProductListing[]> => {
    const res = await farmerApi.products();
    return extractList<ProductListing>(res, 'products', 'items');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchProducts,
    'Failed to load products.'
  );
  const items = data ?? [];

  const remove = (p: ProductListing) => {
    Alert.alert('Delete product', `Delete "${p.name}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await farmerApi.deleteProduct(p.id);
            reload();
          } catch (e: unknown) {
            Alert.alert('Error', getErrorMessage(e, 'Delete failed.'));
          }
        },
      },
    ]);
  };

  if (loading && !data) return <LoadingView label="Loading products…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title="My Products"
          subtitle={`${items.length} listing(s)`}
          right={
            <TouchableOpacity style={[styles.addBtn, { backgroundColor: theme.primary }]} onPress={() => router.push('/(farmer)/product-new')}>
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.addText}>New</Text>
            </TouchableOpacity>
          }
        />
        <Text style={[styles.note, { color: theme.textMuted }]}>
          New products may require verification before appearing in the marketplace.
        </Text>
      </View>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Math.max(insets.bottom + 90, 96) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        ListEmptyComponent={<EmptyState icon="leaf-outline" title="No products yet" subtitle="Tap New to list your first product." />}
        renderItem={({ item }) => {
          const uri = img(item);
          return (
            <View style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {uri ? (
                <Image source={{ uri }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbFallback, { backgroundColor: theme.surfaceAlt }]}>
                  <Ionicons name="leaf" size={18} color={theme.textMuted} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>{item.name}</Text>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  ETB {Number(item.pricePerUnit ?? 0).toLocaleString()}/{item.unit || 'unit'} · {item.stockQuantity ?? item.availableQuantity ?? 0} in stock
                </Text>
                <StatusBadge status={item.status || 'ACTIVE'} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity
                  onPress={() => router.push({ pathname: '/(farmer)/product-edit', params: { id: item.id } })}
                  style={styles.delBtn}
                >
                  <Ionicons name="create-outline" size={18} color={theme.primary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => remove(item)} style={styles.delBtn}>
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                </TouchableOpacity>
              </View>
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
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  addText: { color: '#fff', fontWeight: '700', fontSize: FontSize.sm },
  note: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: Spacing.sm, lineHeight: 16 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.md, marginBottom: Spacing.sm,
  },
  thumb: { width: 52, height: 52, borderRadius: Radius.md },
  thumbFallback: { backgroundColor: Colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  meta: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  delBtn: { padding: 8 },
});

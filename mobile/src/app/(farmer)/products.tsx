import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi } from '../../services/farmerApi';
import { EmptyState, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { ProductListing } from '../../types';
import { Image } from 'expo-image';

function img(p: ProductListing): string | null {
  const i = p.images;
  if (Array.isArray(i) && i.length) return typeof i[0] === 'string' ? i[0] : i[0]?.url || null;
  return null;
}

export default function FarmerProductsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<ProductListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await farmerApi.products();
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.products || d?.items || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load products.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const remove = (p: ProductListing) => {
    Alert.alert('Delete product', `Delete "${p.name}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try { await farmerApi.deleteProduct(p.id); load(); }
          catch (e: any) { Alert.alert('Error', e?.message || 'Delete failed.'); }
        },
      },
    ]);
  };

  if (loading) return <LoadingView label="Loading products…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title="My Products"
          subtitle={`${items.length} listing(s)`}
          right={
            <TouchableOpacity style={styles.addBtn} onPress={() => router.push('/(farmer)/product-new' as any)}>
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.addText}>New</Text>
            </TouchableOpacity>
          }
        />
        <Text style={styles.note}>
          New products may require verification before appearing in the marketplace.
        </Text>
      </View>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="leaf-outline" title="No products yet" subtitle="Tap New to list your first product." />}
        renderItem={({ item }) => {
          const uri = img(item);
          return (
            <View style={styles.row}>
              {uri ? <Image source={{ uri }} style={styles.thumb} contentFit="cover" /> : (
                <View style={[styles.thumb, styles.thumbFallback]}><Ionicons name="leaf" size={18} color={Colors.textMuted} /></View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.meta}>ETB {Number(item.pricePerUnit ?? 0).toLocaleString()}/{item.unit || 'unit'} · {item.stockQuantity ?? item.availableQuantity ?? 0} in stock</Text>
                <StatusBadge status={item.status || 'ACTIVE'} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity onPress={() => router.push(`/(farmer)/product-edit?id=${item.id}` as any)} style={styles.delBtn}>
                  <Ionicons name="create-outline" size={18} color={Colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => remove(item)} style={styles.delBtn}>
                  <Ionicons name="trash-outline" size={18} color={Colors.danger} />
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

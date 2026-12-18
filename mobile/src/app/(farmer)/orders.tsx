import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { farmerApi } from '../../services/farmerApi';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { OrderCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { Order } from '../../types';

// Valid next statuses per current status (mirrors backend transitions)
const NEXT: Record<string, { status: string; label: string }[]> = {
  PENDING: [
    { status: 'CONFIRMED', label: 'Confirm' },
    { status: 'CANCELLED', label: 'Cancel' },
  ],
  CONFIRMED: [
    { status: 'PREPARING', label: 'Mark Preparing' },
    { status: 'CANCELLED', label: 'Cancel' },
  ],
  PREPARING: [{ status: 'READY_FOR_PICKUP', label: 'Ready for Pickup' }],
  READY_FOR_PICKUP: [{ status: 'DISPATCHED', label: 'Dispatch' }],
  DISPATCHED: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
  IN_TRANSIT: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
};

export default function FarmerOrdersScreen() {
  const [items, setItems] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('ALL');
  const params = useLocalSearchParams<{ status?: string }>();

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await farmerApi.orders();
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.orders || d?.items || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (params.status) setFilter(params.status); }, [params.status]);

  const filtered = filter === 'ALL' ? items : items.filter((o) => o.status === filter);

  const advance = (o: Order, status: string, label: string) => {
    Alert.alert(label, `Change order ${o.orderNumber || o.id} to ${status.replace(/_/g, ' ')}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: label, style: status === 'CANCELLED' ? 'destructive' : 'default',
        onPress: async () => {
          try { await farmerApi.updateOrderStatus(o.id, status); load(); }
          catch (e: any) { Alert.alert('Error', e?.message || 'Status update failed.'); }
        },
      },
    ]);
  };

  if (loading) return <LoadingView label="Loading orders…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Orders" subtitle="Orders placed for your produce" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {['ALL', 'PENDING', 'CONFIRMED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'].map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.chip, filter === f && styles.chipActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f.replace(/_/g, ' ')}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="receipt-outline" title="No orders" subtitle="Incoming orders will appear here." />}
        renderItem={({ item }) => (
          <View>
            <OrderCard order={item} subtitle={item.buyerName || 'Buyer'} />
            {(NEXT[item.status] || []).length > 0 && (
              <View style={styles.actionsRow}>
                {(NEXT[item.status] || []).map((a) => (
                  <Button
                    key={a.status}
                    title={a.label}
                    variant={a.status === 'CANCELLED' ? 'danger' : 'secondary'}
                    onPress={() => advance(item, a.status, a.label)}
                    style={styles.actionBtn}
                  />
                ))}
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  chips: { gap: Spacing.sm, paddingBottom: Spacing.md },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  chipTextActive: { color: '#fff' },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, marginBottom: Spacing.xs },
  actionBtn: { flex: 1, paddingVertical: 8 },
});

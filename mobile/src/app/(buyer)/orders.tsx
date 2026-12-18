import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { buyerApi } from '../../services/buyerApi';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { OrderCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { Order } from '../../types';

const FILTERS = ['ALL', 'PENDING', 'CONFIRMED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];

export default function BuyerOrdersScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('ALL');
  const [paying, setPaying] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await buyerApi.orders();
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.orders || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading orders…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  const filtered = filter === 'ALL' ? items : items.filter((o) => o.status === filter);

  const payNow = async (o: Order) => {
    setPaying(o.id);
    try {
      const res: any = await buyerApi.initializeChapa(o.id);
      const d = res?.data ?? res;
      const url = d?.checkoutUrl || d?.paymentUrl || d?.url;
      if (url) {
        Linking.openURL(url);
      } else {
        Alert.alert('Payment', 'Payment link unavailable. Check payment status on the website.');
      }
    } catch (e: any) {
      Alert.alert('Payment failed', e?.message || 'Could not start payment.');
    } finally {
      setPaying(null);
    }
  };

  const cancel = (o: Order) => {
    Alert.alert('Cancel order', 'Cancel this order? Reserved stock will be released.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Order', style: 'destructive',
        onPress: async () => {
          try { await buyerApi.cancelOrder(o.id); load(); }
          catch (e: any) { Alert.alert('Cannot cancel', e?.message || 'This order can no longer be cancelled.'); }
        },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="My Orders" subtitle="Track purchases and deliveries" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => (
            <TouchableOpacity key={f} style={[styles.chip, filter === f && styles.chipActive]} onPress={() => setFilter(f)}>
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
        ListEmptyComponent={<EmptyState icon="receipt-outline" title="No orders" subtitle="Place your first order from the Market tab." />}
        renderItem={({ item }) => (
          <View>
            <OrderCard order={item} onPress={() => router.push(`/shared/order/${item.id}` as any)} />
            <View style={styles.actionsRow}>
              {item.paymentStatus === 'PENDING' || item.paymentStatus === 'UNPAID' ? (
                <Button title={paying === item.id ? 'Processing…' : 'Pay Now'} onPress={() => payNow(item)} loading={paying === item.id} style={styles.actionBtn} />
              ) : null}
              {['PENDING', 'CONFIRMED'].includes(item.status) ? (
                <Button title="Track" variant="outline" onPress={() => router.push(`/shared/order/${item.id}?tracking=1` as any)} style={styles.actionBtn} />
              ) : null}
              {['PENDING', 'CONFIRMED'].includes(item.status) ? (
                <Button title="Cancel" variant="danger" onPress={() => cancel(item)} style={styles.actionBtn} />
              ) : null}
            </View>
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

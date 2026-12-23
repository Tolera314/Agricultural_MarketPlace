import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { isValidChapaTxRef } from '../../utils/navigation';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { OrderCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { ChapaInitResponse, Order } from '../../types';

const FILTERS = ['ALL', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
const TRACKABLE_STATUSES = new Set(['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'PARTIALLY_DELIVERED']);
const CANCELLABLE_STATUSES = new Set(['PENDING', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED', 'CONFIRMED', 'PREPARING']);

export default function BuyerOrdersScreen() {
  const router = useRouter();
  const { tx_ref: txRefParam } = useLocalSearchParams<{ tx_ref?: string }>();
  const { isAuthenticated } = useAuth();
  const [filter, setFilter] = useState('ALL');
  const [paying, setPaying] = useState<string | null>(null);

  const fetchOrders = useCallback(async (): Promise<Order[]> => {
    if (!isAuthenticated) return [];
    const res = await buyerApi.orders();
    return extractList<Order>(res, 'orders');
  }, [isAuthenticated]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchOrders,
    'Failed to load orders.'
  );
  const items = data ?? [];

  useEffect(() => {
    if (!isAuthenticated || !isValidChapaTxRef(txRefParam)) return;
    buyerApi
      .verifyChapa(txRefParam.trim())
      .then(() => {
        Alert.alert('Payment Verified', 'Chapa payment confirmed by backend.');
      })
      .catch((err: unknown) => {
        Alert.alert('Verification Pending', getErrorMessage(err, 'Could not verify payment yet.'));
      })
      .finally(() => {
        reload();
      });
  }, [isAuthenticated, txRefParam, reload]);

  if (!isAuthenticated) {
    return (
      <View style={styles.screen}>
        <View style={styles.headerPad}>
          <ScreenHeader title="My Orders" subtitle="Track purchases and deliveries" />
        </View>
        <EmptyState
          icon="receipt-outline"
          title="Sign in to view orders"
          subtitle="Sign in or create an account to see order history and live tracking."
          action={
            <Button
              title="Sign In"
              onPress={() => router.push({ pathname: '/(auth)/login', params: { redirect: '/(buyer)/orders' } })}
              style={{ marginTop: Spacing.md }}
            />
          }
        />
      </View>
    );
  }

  if (loading && !data) return <LoadingView label="Loading orders…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const filtered = filter === 'ALL' ? items : items.filter((o) => o.status === filter);

  const payNow = async (o: Order) => {
    setPaying(o.id);
    try {
      const res = await buyerApi.initializeChapa(o.id);
      const d = unwrapResponse<ChapaInitResponse>(res);
      const url = d?.checkoutUrl || d?.paymentUrl || d?.url;
      if (url) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Payment', 'Payment link unavailable. Check payment status on the website.');
      }
    } catch (e: unknown) {
      Alert.alert('Payment failed', getErrorMessage(e, 'Could not start payment.'));
    } finally {
      setPaying(null);
    }
  };

  const cancel = (o: Order) => {
    Alert.alert('Cancel order', 'Cancel this order? Reserved stock will be released.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Order',
        style: 'destructive',
        onPress: async () => {
          try {
            await buyerApi.cancelOrder(o.id);
            reload();
          } catch (e: unknown) {
            Alert.alert('Cannot cancel', getErrorMessage(e, 'This order can no longer be cancelled.'));
          }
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="receipt-outline" title="No orders" subtitle="Place your first order from the Market tab." />}
        renderItem={({ item }) => (
          <View>
            <OrderCard
              order={item}
              onPress={() => router.push({ pathname: '/shared/order/[id]', params: { id: item.id } })}
            />
            <View style={styles.actionsRow}>
              {item.paymentMethod !== 'CASH_ON_DELIVERY' &&
              item.paymentStatus !== 'COMPLETED' &&
              item.paymentStatus !== 'PAID' &&
              ['PENDING_PAYMENT', 'APPROVED', 'CONFIRMED'].includes(item.status) ? (
                <Button
                  title={
                    paying === item.id
                      ? 'Processing…'
                      : ['FAILED', 'EXPIRED', 'CANCELLED'].includes(item.paymentStatus || '')
                      ? 'Retry Payment'
                      : 'Pay Now'
                  }
                  onPress={() => payNow(item)}
                  loading={paying === item.id}
                  style={styles.actionBtn}
                />
              ) : null}
              {TRACKABLE_STATUSES.has(item.status) ? (
                <Button
                  title="Track"
                  variant="outline"
                  onPress={() =>
                    router.push({ pathname: '/shared/order/[id]', params: { id: item.id, tracking: '1' } })
                  }
                  style={styles.actionBtn}
                />
              ) : null}
              {CANCELLABLE_STATUSES.has(item.status) ? (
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

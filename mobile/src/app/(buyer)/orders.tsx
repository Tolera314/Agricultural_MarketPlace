import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ExpoLinking from 'expo-linking';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { isValidChapaTxRef } from '../../utils/navigation';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { OrderCard } from '../../components/cards';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { ChapaInitResponse, Order } from '../../types';

const FILTERS = ['ALL', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
const TRACKABLE_STATUSES = new Set(['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'PARTIALLY_DELIVERED']);
const CANCELLABLE_STATUSES = new Set(['PENDING', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED', 'CONFIRMED', 'PREPARING']);

export default function BuyerOrdersScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const router = useRouter();
  const { tx_ref: txRefParam } = useLocalSearchParams<{ tx_ref?: string }>();
  const { isAuthenticated } = useAuth();
  const [filter, setFilter] = useState('ALL');
  const [paying, setPaying] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);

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

  const reloadOnFocusRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!reloadOnFocusRef.current) {
        reloadOnFocusRef.current = true;
        return;
      }
      if (isAuthenticated) {
        reload();
      }
    }, [isAuthenticated, reload])
  );

  useEffect(() => {
    if (!isAuthenticated || !isValidChapaTxRef(txRefParam)) return;
    buyerApi
      .verifyChapa(txRefParam.trim())
      .then(() => {
        showToast('Chapa payment verified and confirmed.', 'success');
      })
      .catch((err: unknown) => {
        showToast(getErrorMessage(err, 'Could not verify Chapa payment yet.'), 'warning');
      })
      .finally(() => {
        reload();
      });
  }, [isAuthenticated, txRefParam, reload, showToast]);

  if (!isAuthenticated) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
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
      const returnUrl = ExpoLinking.createURL('/(buyer)/orders');
      const res = await buyerApi.initializeChapa(o.id, returnUrl);
      const d = unwrapResponse<ChapaInitResponse>(res);
      const url = d?.checkoutUrl || d?.paymentUrl || d?.url;
      if (url) {
        await Linking.openURL(url);
      } else {
        showToast('Payment checkout URL is unavailable right now.', 'warning');
      }
    } catch (e: unknown) {
      showToast(getErrorMessage(e, 'Could not start payment.'), 'error');
    } finally {
      setPaying(null);
    }
  };

  const reVerifyPayment = async (o: Order) => {
    setVerifying(o.id);
    try {
      const statusRes = await buyerApi.paymentStatus(o.id);
      const payment = unwrapResponse<{
        status?: string;
        gatewayReference?: string | null;
        order?: { paymentStatus?: string };
      }>(statusRes);

      const curStatus = String(payment?.status || payment?.order?.paymentStatus || '').toUpperCase();
      if (curStatus === 'COMPLETED' || curStatus === 'PAID') {
        showToast('Payment is already confirmed.', 'success');
        reload();
        return;
      }

      const ref = payment?.gatewayReference;
      if (ref && isValidChapaTxRef(ref)) {
        await buyerApi.verifyChapa(ref);
        showToast('Payment verified with Chapa.', 'success');
      } else {
        showToast(`Current gateway status: ${curStatus || 'PENDING'}.`, 'info');
      }
      reload();
    } catch (e: unknown) {
      showToast(getErrorMessage(e, 'Payment not confirmed yet. Retry shortly.'), 'warning');
    } finally {
      setVerifying(null);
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
            showToast('Order cancelled and reserved stock released.', 'info');
            reload();
          } catch (e: unknown) {
            showToast(getErrorMessage(e, 'This order can no longer be cancelled.'), 'error');
          }
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader title="My Orders" subtitle="Track purchases and deliveries" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <TouchableOpacity
                key={f}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
                onPress={() => setFilter(f)}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? theme.primaryOnDarkText : theme.textSecondary },
                  ]}
                >
                  {f.replace(/_/g, ' ')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 80 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        ListEmptyComponent={<EmptyState icon="receipt-outline" title="No orders" subtitle="Place your first order from the Market tab." />}
        renderItem={({ item }) => {
          const canPayOnline =
            item.paymentMethod !== 'CASH_ON_DELIVERY' &&
            item.paymentStatus !== 'COMPLETED' &&
            item.paymentStatus !== 'PAID' &&
            ['PENDING_PAYMENT', 'APPROVED', 'CONFIRMED'].includes(item.status);
          return (
            <View>
              <OrderCard
                order={item}
                onPress={() => router.push({ pathname: '/shared/order/[id]', params: { id: item.id } })}
              />
              <View style={styles.actionsRow}>
                {canPayOnline ? (
                  <>
                    <Button
                      title={
                        paying === item.id
                          ? 'Processing…'
                          : ['FAILED', 'EXPIRED', 'CANCELLED'].includes(item.paymentStatus || '')
                          ? 'Retry Payment'
                          : 'Pay Now'
                      }
                      onPress={() => void payNow(item)}
                      loading={paying === item.id}
                      style={styles.actionBtn}
                    />
                    <Button
                      title="Verify"
                      variant="outline"
                      onPress={() => void reVerifyPayment(item)}
                      loading={verifying === item.id}
                      style={styles.actionBtn}
                    />
                  </>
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
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  chips: { gap: Spacing.sm, paddingBottom: Spacing.md },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full, borderWidth: 1 },
  chipText: { fontSize: FontSize.xs, fontWeight: '700' },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, marginBottom: Spacing.xs },
  actionBtn: { flex: 1, paddingVertical: 8 },
});

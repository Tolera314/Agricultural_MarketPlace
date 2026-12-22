import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { buyerApi } from '../../../services/buyerApi';
import { farmerApi } from '../../../services/farmerApi';
import { workerApi } from '../../../services/workerApi';
import { socialApi } from '../../../services/socialApi';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Button, Card, Divider, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../../components/ui';
import { Colors, FontSize, Spacing } from '../../../constants/theme';
import { DeliveryJob, DeliveryTrackingSnapshot, Order } from '../../../types';
import { LiveTrackingMap } from '../../../components/map/LiveTrackingMap';

interface OrderDetailData {
  order: Order | null;
  track: DeliveryTrackingSnapshot | null;
}

const STEPS = ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'] as const;
const STEP_LABELS: Record<(typeof STEPS)[number], string> = {
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY_FOR_PICKUP: 'Ready for Pickup',
  IN_TRANSIT: 'In Transit',
  DELIVERED: 'Delivered',
};

export default function OrderDetailScreen() {
  const { id, tracking } = useLocalSearchParams<{ id: string; tracking?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  const role = user?.role;
  const isBuyer = role === 'BUYER';
  const isFarmer = role === 'FARMER';
  const isWorker = role === 'DELIVERY_WORKER';

  const fetchOrder = useCallback(async (): Promise<OrderDetailData> => {
    let order: Order | null = null;
    if (isBuyer) {
      order = unwrapResponse<Order>(await buyerApi.orderDetails(id));
    } else if (isFarmer) {
      const list = extractList<Order>(await farmerApi.orders(), 'orders', 'items');
      order = list.find((o) => o.id === id) ?? null;
    } else if (isWorker) {
      const list = extractList<DeliveryJob>(await workerApi.deliveries(), 'deliveries', 'jobs');
      const match = list.find((d) => d.id === id || d.orderId === id);
      if (match) {
        order = {
          id: match.orderId || match.id,
          orderNumber: match.orderNumber,
          status: match.status || 'ASSIGNED',
          totalAmount: match.totalAmount,
          deliveryFee: match.deliveryFee,
          buyerName: match.buyerName || match.customerName,
          buyerPhone: match.buyerPhone || match.customerPhone,
          deliveryAddress: match.dropoffAddress || match.deliveryAddress,
          deliveryJobId: match.id,
          items: match.items || match.orderItems,
          createdAt: match.createdAt,
        };
      }
    } else {
      order = unwrapResponse<Order>(await buyerApi.orderDetails(id).catch(() => null));
    }

    let track: DeliveryTrackingSnapshot | null = null;
    if ((tracking === '1' || isBuyer) && isBuyer) {
      const trackRes = await buyerApi.orderTracking(id).catch(() => null);
      track = unwrapResponse<DeliveryTrackingSnapshot>(trackRes);
    }
    return { order, track };
  }, [id, tracking, isBuyer, isFarmer, isWorker]);

  const { data, loading, error, reload } = useAsyncResource(
    fetchOrder,
    'Failed to load order.'
  );
  const order = data?.order ?? null;
  const track = data?.track ?? null;

  if (loading && !data) return <LoadingView label="Loading order…" />;
  if (error || !order) return <ErrorView message={error || 'Order not found.'} onRetry={reload} />;

  const items = order.items || order.orderItems || [];
  const total = order.totalAmount ?? order.totalPrice ?? order.subtotal ?? 0;

  const upperStatus = String(order.status).toUpperCase();
  const CANCELLED = ['CANCELLED', 'REJECTED'].includes(upperStatus);
  const normalizedStatus = ['PENDING', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED'].includes(upperStatus)
    ? 'CONFIRMED'
    : upperStatus;
  const currentIdx = STEPS.indexOf(normalizedStatus as (typeof STEPS)[number]);

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      Alert.alert('Done', okMsg);
      reload();
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Action failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={order.orderNumber || `Order ${String(order.id).slice(0, 8)}`}
        subtitle={order.createdAt ? new Date(order.createdAt).toLocaleString() : undefined}
        right={<StatusBadge status={order.status} />}
      />

      {!CANCELLED && (
        <Card style={styles.timelineCard}>
          <Text style={styles.sectionTitle}>Order Progress</Text>
          <Divider />
          {STEPS.map((s, i) => {
            const done = currentIdx >= i;
            const isCurrent = currentIdx === i;
            return (
              <View key={s} style={styles.stepRow}>
                <View style={styles.stepLeft}>
                  <View style={[styles.stepDot, done && styles.stepDotDone, isCurrent && styles.stepDotCurrent]}>
                    {done ? <Ionicons name="checkmark" size={12} color="#fff" /> : null}
                  </View>
                  {i < STEPS.length - 1 ? <View style={[styles.stepLine, done && styles.stepLineDone]} /> : null}
                </View>
                <Text style={[styles.stepLabel, done && styles.stepLabelDone, isCurrent && styles.stepLabelCurrent]}>
                  {STEP_LABELS[s]}
                </Text>
              </View>
            );
          })}
        </Card>
      )}
      {CANCELLED && (
        <Card style={{ marginBottom: Spacing.md }}>
          <View style={styles.cancelledRow}>
            <Ionicons name="close-circle" size={20} color={Colors.danger} />
            <Text style={styles.cancelledText}>
              This order was {String(order.status).toLowerCase().replace(/_/g, ' ')}.
            </Text>
          </View>
        </Card>
      )}

      {(track || order.deliveryJobId) && !CANCELLED ? (
        <LiveTrackingMap
          deliveryId={order.deliveryJobId ?? track?.deliveryId}
          orderId={order.id}
          initialSnapshot={track}
        />
      ) : null}

      {isBuyer && order.deliveryOtp && !CANCELLED && upperStatus !== 'DELIVERED' ? (
        <Card style={{ marginBottom: Spacing.md, borderColor: Colors.primary }}>
          <Text style={styles.sectionTitle}>Delivery Release PIN</Text>
          <Divider />
          <Text style={{ fontSize: 28, fontWeight: '900', letterSpacing: 6, color: Colors.primary, textAlign: 'center', marginVertical: 4 }}>
            {order.deliveryOtp}
          </Text>
          <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, textAlign: 'center' }}>
            Share this PIN with your verified driver only after inspecting your produce at drop-off.
          </Text>
        </Card>
      ) : null}

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={styles.sectionTitle}>Items</Text>
        <Divider />
        {items.length > 0 ? (
          items.map((it, i) => (
            <View key={it.id || `item-${i}`} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{it.productName || it.name || 'Item'}</Text>
                <Text style={styles.itemMeta}>×{it.quantity ?? 1}{it.unit ? ` ${it.unit}` : ''}</Text>
              </View>
              <Text style={styles.itemPrice}>
                ETB {Number(it.totalPrice ?? it.subtotal ?? (it.unitPrice ?? it.agreedUnitPrice ?? it.pricePerUnit ?? 0) * (it.quantity ?? 1)).toLocaleString()}
              </Text>
            </View>
          ))
        ) : order.productName ? (
          <View style={styles.itemRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemName}>{order.productName}</Text>
              <Text style={styles.itemMeta}>×{order.quantity ?? 1}{order.unit ? ` ${order.unit}` : ''}</Text>
            </View>
            <Text style={styles.itemPrice}>ETB {Number(total).toLocaleString()}</Text>
          </View>
        ) : (
          <Text style={styles.muted}>{order.itemsCount ?? 0} item(s)</Text>
        )}
        <Divider />
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>ETB {Number(total).toLocaleString()}</Text>
        </View>
        {order.deliveryFee != null ? (
          <Text style={styles.itemMeta}>Delivery fee: ETB {Number(order.deliveryFee).toLocaleString()}</Text>
        ) : null}
      </Card>

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={styles.sectionTitle}>Details</Text>
        <Divider />
        {order.buyerName ? <Info label="Buyer" value={order.buyerName} /> : null}
        {order.buyerPhone ? <Info label="Buyer phone" value={order.buyerPhone} /> : null}
        {order.farmerName ? <Info label="Farmer" value={order.farmerName} /> : null}
        {order.driverName ? <Info label="Driver" value={order.driverName} /> : null}
        {order.paymentMethod ? <Info label="Payment" value={order.paymentMethod.replace(/_/g, ' ')} /> : null}
        {order.paymentStatus ? (
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Payment status</Text>
            <StatusBadge status={order.paymentStatus} />
          </View>
        ) : null}
        <Info label="Delivery address" value={formatAddress(order.deliveryAddress)} />
      </Card>

      {isBuyer && ['PENDING', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED', 'CONFIRMED', 'PREPARING'].includes(order.status) && (
        <Button
          title="Cancel Order"
          variant="danger"
          loading={busy}
          onPress={() => Alert.alert('Cancel order', 'Cancel this order?', [
            { text: 'Keep', style: 'cancel' },
            { text: 'Cancel Order', style: 'destructive', onPress: () => act(() => buyerApi.cancelOrder(order.id), 'Order cancelled.') },
          ])}
        />
      )}
      {isBuyer && (upperStatus === 'DELIVERED' || upperStatus === 'PARTIALLY_DELIVERED') && (
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          <Button
            title="Rate Farmer or Driver"
            variant="outline"
            icon="star-outline"
            loading={busy}
            onPress={() => {
              const promptStars = (label: string, onPick: (stars: number) => void) => {
                Alert.alert(`Rate ${label}`, 'Select a star rating (1 to 5):', [
                  { text: '5 ★ Excellent', onPress: () => onPick(5) },
                  { text: '4 ★ Good', onPress: () => onPick(4) },
                  { text: '3 ★ Okay', onPress: () => onPick(3) },
                  { text: '2 ★ Poor', onPress: () => onPick(2) },
                  { text: '1 ★ Very Poor', onPress: () => onPick(1) },
                  { text: 'Cancel', style: 'cancel' },
                ]);
              };
              void (async () => {
                try {
                  const res = await socialApi.getOrderRatingEligibility(order.id);
                  const elig = unwrapResponse<{
                    farmer?: { targetUserId: string; canRate: boolean; name?: string } | null;
                    deliveryWorker?: { targetUserId: string; canRate: boolean; name?: string } | null;
                  }>(res);
                  const actions: { text: string; onPress?: () => void; style?: 'cancel' }[] = [];
                  if (elig?.farmer?.canRate && elig.farmer.targetUserId) {
                    const tid = elig.farmer.targetUserId;
                    actions.push({
                      text: `Rate ${elig.farmer.name || 'Farmer'}`,
                      onPress: () =>
                        promptStars(elig.farmer?.name || 'Farmer', (stars) =>
                          void act(
                            () => socialApi.submitFarmerRating({ orderId: order.id, targetUserId: tid, rating: stars }),
                            `Farmer rated ${stars}★!`
                          )
                        ),
                    });
                  }
                  if (elig?.deliveryWorker?.canRate && elig.deliveryWorker.targetUserId) {
                    const wid = elig.deliveryWorker.targetUserId;
                    actions.push({
                      text: `Rate ${elig.deliveryWorker.name || 'Driver'}`,
                      onPress: () =>
                        promptStars(elig.deliveryWorker?.name || 'Driver', (stars) =>
                          void act(
                            () => socialApi.submitDeliveryWorkerRating({ orderId: order.id, targetUserId: wid, rating: stars }),
                            `Delivery worker rated ${stars}★!`
                          )
                        ),
                    });
                  }
                  if (actions.length === 0) {
                    Alert.alert('Ratings', 'You have already rated all eligible participants for this order.');
                    return;
                  }
                  actions.push({ text: 'Cancel', style: 'cancel' });
                  Alert.alert('Submit Rating', 'Choose who to rate for this completed order:', actions);
                } catch (e: unknown) {
                  Alert.alert('Error', getErrorMessage(e, 'Could not load rating options.'));
                }
              })();
            }}
          />
          <Button
            title="Report Order Issue"
            variant="outline"
            icon="flag-outline"
            onPress={() => router.push({ pathname: '/shared/support', params: { orderId: order.id } })}
          />
        </View>
      )}
      {isFarmer && ['APPROVED', 'CONFIRMED', 'PREPARING'].includes(order.status) && (
        <View style={{ gap: Spacing.sm }}>
          {['APPROVED', 'CONFIRMED'].includes(order.status) && (
            <Button title="Mark Preparing" loading={busy} onPress={() => act(() => farmerApi.updateOrderStatus(order.id, 'PREPARING'), 'Marked preparing.')} />
          )}
          <Button title="Mark Ready for Pickup" variant="secondary" loading={busy} onPress={() => act(() => farmerApi.updateOrderStatus(order.id, 'READY_FOR_PICKUP'), 'Marked ready.')} />
        </View>
      )}
      {isWorker && !['DELIVERED', 'CANCELLED'].includes(order.status) && order.deliveryJobId && (
        <Button
          title="Open Delivery"
          onPress={() => router.push({ pathname: '/shared/delivery/[id]', params: { id: order.deliveryJobId! } })}
        />
      )}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  trackCard: { borderColor: Colors.info, marginBottom: Spacing.md },
  trackHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm },
  itemName: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  itemMeta: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  itemPrice: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm },
  totalLabel: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  totalValue: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.primary },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, gap: Spacing.md },
  infoLabel: { fontSize: FontSize.xs, color: Colors.textMuted },
  infoValue: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text, flex: 1, textAlign: 'right' },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted },
  timelineCard: { marginBottom: Spacing.md },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 30 },
  stepLeft: { width: 22, alignItems: 'center' },
  stepDot: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: Colors.success },
  stepDotCurrent: { backgroundColor: Colors.primary, borderWidth: 3, borderColor: Colors.primaryLight },
  stepLine: { width: 2, flex: 1, backgroundColor: Colors.border, minHeight: 12 },
  stepLineDone: { backgroundColor: Colors.success },
  stepLabel: { fontSize: FontSize.sm, color: Colors.textMuted, marginLeft: Spacing.sm, paddingTop: 1 },
  stepLabelDone: { color: Colors.textSecondary, fontWeight: '600' },
  stepLabelCurrent: { color: Colors.primary, fontWeight: '800' },
  cancelledRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cancelledText: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.danger },
});

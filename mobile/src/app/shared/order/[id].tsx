import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { buyerApi } from '../../../services/buyerApi';
import { farmerApi } from '../../../services/farmerApi';
import { workerApi } from '../../../services/workerApi';
import { Button, Card, Divider, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../../components/ui';
import { Colors, FontSize, Spacing } from '../../../constants/theme';

function addr(a: any): string {
  if (!a) return '—';
  if (typeof a === 'string') return a;
  return [a.name, a.street, a.city, a.kebele, a.woreda, a.region].filter(Boolean).join(', ') || a.address || '—';
}

export default function OrderDetailScreen() {
  const { id, tracking } = useLocalSearchParams<{ id: string; tracking?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [order, setOrder] = useState<any>(null);
  const [track, setTrack] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const role = user?.role;
  const isBuyer = role === 'BUYER';
  const isFarmer = role === 'FARMER';
  const isWorker = role === 'DELIVERY_WORKER';

  const load = useCallback(async () => {
    try {
      setError(null);
      let res: any = null;
      if (isBuyer) res = await buyerApi.orderDetails(id!);
      else if (isFarmer) res = await farmerApi.orders().then((r: any) => {
        const d = r?.data ?? r;
        const list = Array.isArray(d) ? d : d?.orders || [];
        return { data: list.find((o: any) => o.id === id) };
      }).catch(() => null);
      else if (isWorker) res = await workerApi.deliveries().then((r: any) => {
        const d = r?.data ?? r;
        const list = Array.isArray(d) ? d : d?.deliveries || [];
        return { data: list.find((d2: any) => d2.id === id || d2.orderId === id) };
      }).catch(() => null);
      else res = await buyerApi.orderDetails(id!).catch(() => null);
      setOrder(res?.data ?? res);

      if (tracking === '1' && isBuyer) {
        const t: any = await buyerApi.orderTracking(id!).catch(() => null);
        setTrack(t?.data ?? t);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load order.');
    } finally {
      setLoading(false);
    }
  }, [id, tracking, isBuyer, isFarmer, isWorker]);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading order…" />;
  if (error || !order) return <ErrorView message={error || 'Order not found.'} onRetry={load} />;

  const items: any[] = order.items || order.orderItems || [];
  const total = order.totalAmount ?? order.subtotal ?? 0;

  const STEPS = ['PENDING', 'CONFIRMED', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'];
  const CANCELLED = ['CANCELLED', 'REJECTED'].includes(String(order.status).toUpperCase());
  const currentIdx = STEPS.indexOf(String(order.status).toUpperCase());
  const stepLabels: Record<string, string> = {
    PENDING: 'Awaiting Confirmation',
    CONFIRMED: 'Accepted',
    READY_FOR_PICKUP: 'Ready for Pickup',
    IN_TRANSIT: 'In Transit',
    DELIVERED: 'Delivered',
  };

  const act = async (fn: () => Promise<any>, okMsg: string) => {
    setBusy(true);
    try { await fn(); Alert.alert('Done', okMsg); load(); }
    catch (e: any) { Alert.alert('Error', e?.message || 'Action failed.'); }
    finally { setBusy(false); }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={order.orderNumber || `Order ${String(order.id).slice(0, 8)}`}
        subtitle={order.createdAt ? new Date(order.createdAt).toLocaleString() : undefined}
        right={<StatusBadge status={order.status} />}
      />

      {/* Order progress timeline */}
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
                  {stepLabels[s]}
                </Text>
              </View>
            );
          })}
        </Card>
      )}
      {CANCELLED && (
        <Card>
          <View style={styles.cancelledRow}>
            <Ionicons name="close-circle" size={20} color={Colors.danger} />
            <Text style={styles.cancelledText}>This order was {String(order.status).toLowerCase().replace(/_/g, ' ')}.</Text>
          </View>
        </Card>
      )}

      {track && (
        <Card style={styles.trackCard}>
          <Text style={styles.sectionTitle}>Live Tracking</Text>
          <Divider />
          <Text style={styles.trackText}>{JSON.stringify(track.location || track.position || track, null, 0).slice(0, 300)}</Text>
          {track.status ? <StatusBadge status={track.status} /> : null}
        </Card>
      )}

      <Card>
        <Text style={styles.sectionTitle}>Items</Text>
        <Divider />
        {items.length === 0 ? (
          <Text style={styles.muted}>{order.itemsCount ?? 0} item(s)</Text>
        ) : (
          items.map((it: any, i: number) => (
            <View key={it.id || i} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{it.productName || it.name || 'Item'}</Text>
                <Text style={styles.itemMeta}>×{it.quantity ?? 1}{it.unit ? ` ${it.unit}` : ''}</Text>
              </View>
              <Text style={styles.itemPrice}>ETB {Number(it.totalPrice ?? (it.unitPrice ?? it.pricePerUnit ?? 0) * (it.quantity ?? 1)).toLocaleString()}</Text>
            </View>
          ))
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

      <Card>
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
        <Info label="Delivery address" value={addr(order.deliveryAddress)} />
      </Card>

      {/* Role actions */}
      {isBuyer && ['PENDING', 'CONFIRMED'].includes(order.status) && (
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
      {isFarmer && ['PENDING', 'CONFIRMED'].includes(order.status) && (
        <View style={{ gap: Spacing.sm }}>
          <Button title="Accept Order" loading={busy} onPress={() => act(() => farmerApi.updateOrderStatus(order.id, 'CONFIRMED'), 'Order confirmed.')} />
          <Button title="Mark Ready for Pickup" variant="secondary" loading={busy} onPress={() => act(() => farmerApi.updateOrderStatus(order.id, 'READY_FOR_PICKUP'), 'Marked ready.')} />
        </View>
      )}
      {isWorker && !['DELIVERED', 'CANCELLED'].includes(order.status) && order.deliveryJobId && (
        <Button title="Open Delivery" onPress={() => router.push(`/shared/delivery/${order.deliveryJobId}` as any)} />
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
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  trackText: { fontSize: FontSize.xs, color: Colors.textSecondary, marginVertical: Spacing.sm },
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

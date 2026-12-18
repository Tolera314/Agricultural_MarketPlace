import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCart } from '../../contexts/CartContext';
import { buyerApi } from '../../services/buyerApi';
import { Button, Card, Divider, EmptyState, Input, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

const PAYMENT_METHODS = [
  { id: 'CASH_ON_DELIVERY', label: 'Cash on Delivery', icon: 'cash-outline' as const },
  { id: 'CHAPA', label: 'Chapa (Card/Mobile)', icon: 'card-outline' as const },
  { id: 'TELEBIRR', label: 'Telebirr', icon: 'phone-portrait-outline' as const },
];

function addrText(a: any): string {
  if (!a) return '';
  return [a.street, a.kebele, a.woreda, a.zone, a.city, a.region].filter(Boolean).join(', ') || a.address || '';
}

export default function CheckoutScreen() {
  const router = useRouter();
  const { items, clear } = useCart();
  const [addresses, setAddresses] = useState<any[]>([]);
  const [selectedAddr, setSelectedAddr] = useState<any>(null);
  const [manualAddress, setManualAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH_ON_DELIVERY');
  const [calc, setCalc] = useState<any>(null);
  const [calculating, setCalculating] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    buyerApi.addresses().then((r: any) => {
      const d = r?.data ?? r;
      const list = Array.isArray(d) ? d : d?.addresses || [];
      setAddresses(list);
      setSelectedAddr(list.find((a: any) => a.isDefault) || list[0] || null);
    }).catch(() => {});
  }, []);

  const effectiveAddress = selectedAddr ? addrText(selectedAddr) : manualAddress.trim();

  const recalc = useCallback(async () => {
    if (items.length === 0) return;
    setCalculating(true);
    try {
      const res: any = await buyerApi.checkoutCalculate(
        items.map((i) => ({ listingId: i.listingId, quantity: i.quantity })),
        selectedAddr?.id
      );
      setCalc(res?.data ?? res);
    } catch {
      setCalc(null);
    } finally {
      setCalculating(false);
    }
  }, [items, selectedAddr]);

  useEffect(() => { recalc(); }, [recalc]);

  const confirm = async () => {
    if (!effectiveAddress) {
      Alert.alert('Delivery address required', 'Select a saved address or type a delivery address.');
      return;
    }
    setPlacing(true);
    try {
      const res: any = await buyerApi.createOrder({
        items: items.map((i) => ({ listingId: i.listingId, quantity: i.quantity })),
        deliveryAddress: effectiveAddress,
        deliveryAddressId: selectedAddr?.id,
        paymentMethod,
        buyerNotes: notes.trim() || undefined,
        idempotencyKey: `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
      const order = res?.data ?? res;
      clear();
      if (paymentMethod === 'CASH_ON_DELIVERY') {
        Alert.alert('Order placed', `Order ${order?.orderNumber || ''} confirmed. Pay the driver on delivery.`, [
          { text: 'View Orders', onPress: () => router.replace('/(buyer)/orders' as any) },
          { text: 'OK' },
        ]);
      } else {
        // Digital payment: initialize Chapa and open checkout URL
        try {
          const pay: any = await buyerApi.initializeChapa(order.id);
          const url = pay?.data?.checkoutUrl || pay?.data?.paymentUrl || pay?.checkoutUrl;
          if (url) {
            Linking.openURL(url);
          }
        } catch {}
        Alert.alert('Order placed', `Order ${order?.orderNumber || ''} created. Complete payment to confirm.`, [
          { text: 'View Orders', onPress: () => router.replace('/(buyer)/orders' as any) },
          { text: 'OK' },
        ]);
      }
    } catch (e: any) {
      Alert.alert('Order failed', e?.message || 'Could not place order. Please try again.');
    } finally {
      setPlacing(false);
    }
  };

  if (items.length === 0) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Checkout" />
        <EmptyState icon="cart-outline" title="Cart is empty" subtitle="Add products before checkout." />
      </View>
    );
  }

  const totals = calc?.totals || calc || {};
  const subtotal = totals.subtotal ?? totals.productSubtotal ?? items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const deliveryFee = totals.deliveryFee ?? totals.delivery?.fee ?? totals.freightFee ?? null;
  const platformFee = totals.platformFee ?? totals.serviceFee ?? null;
  const total = totals.total ?? totals.grandTotal ?? (subtotal + (deliveryFee || 0) + (platformFee || 0));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Checkout" subtitle="Review and confirm your order" />

      <Card>
        <Text style={styles.sectionTitle}>Delivery Address</Text>
        <Divider />
        {addresses.length > 0 && (
          <View style={styles.addrList}>
            {addresses.slice(0, 4).map((a) => {
              const active = selectedAddr?.id === a.id;
              return (
                <TouchableOpacity key={a.id} style={[styles.addrChip, active && styles.addrChipActive]} onPress={() => setSelectedAddr(a)}>
                  <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={14} color={active ? Colors.primary : Colors.textMuted} />
                  <Text style={[styles.addrChipText, active && { color: Colors.primary }]} numberOfLines={1}>
                    {a.label || a.recipientName || 'Address'} · {addrText(a).slice(0, 40)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        <Input
          label={selectedAddr ? 'Or type a different address' : 'Delivery address *'}
          value={manualAddress}
          onChangeText={setManualAddress}
          placeholder="Kebele, Woreda, Zone, City…"
          multiline
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Payment Method</Text>
        <Divider />
        {PAYMENT_METHODS.map((m) => (
          <TouchableOpacity key={m.id} style={styles.payRow} onPress={() => setPaymentMethod(m.id)}>
            <Ionicons name={m.icon} size={18} color={paymentMethod === m.id ? Colors.primary : Colors.textMuted} />
            <Text style={[styles.payLabel, paymentMethod === m.id && { color: Colors.primary, fontWeight: '800' }]}>{m.label}</Text>
            <Ionicons name={paymentMethod === m.id ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={paymentMethod === m.id ? Colors.primary : Colors.textMuted} />
          </TouchableOpacity>
        ))}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Order Summary</Text>
        <Divider />
        {items.map((i) => (
          <View key={i.listingId} style={styles.sumRow}>
            <Text style={styles.sumName} numberOfLines={1}>{i.name} ×{i.quantity}</Text>
            <Text style={styles.sumPrice}>ETB {(i.unitPrice * i.quantity).toLocaleString()}</Text>
          </View>
        ))}
        <Divider />
        <SumRow label="Subtotal" value={subtotal} />
        <SumRow label="Delivery fee" value={deliveryFee ?? 'Calculated at dispatch'} />
        <SumRow label="Platform fee" value={platformFee ?? '—'} />
        {calculating ? <Text style={styles.calcNote}>Calculating exact fees…</Text> : null}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>ETB {Number(total).toLocaleString()}</Text>
        </View>
        <Input label="Delivery notes (optional)" value={notes} onChangeText={setNotes} placeholder="Gate code, landmark…" />
      </Card>

      <Button
        title={placing ? 'Placing order…' : `Confirm Order · ETB ${Number(total).toLocaleString()}`}
        onPress={confirm}
        loading={placing}
        style={{ marginBottom: Spacing.xl }}
      />
    </ScrollView>
  );
}

function SumRow({ label, value }: { label: string; value: any }) {
  return (
    <View style={styles.sumRow}>
      <Text style={styles.sumLabel}>{label}</Text>
      <Text style={styles.sumPrice}>
        {typeof value === 'number' ? `ETB ${value.toLocaleString()}` : String(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  addrList: { gap: Spacing.sm, marginBottom: Spacing.md },
  addrChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, paddingVertical: 8, backgroundColor: Colors.surfaceAlt,
  },
  addrChipActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryLight },
  addrChipText: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textSecondary, flex: 1 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  payLabel: { flex: 1, fontSize: FontSize.sm, fontWeight: '600', color: Colors.text },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 },
  sumName: { fontSize: FontSize.xs, color: Colors.textSecondary, flex: 1, marginRight: Spacing.sm },
  sumLabel: { fontSize: FontSize.sm, color: Colors.textSecondary },
  sumPrice: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  totalRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  totalLabel: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  totalValue: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.primary },
  calcNote: { fontSize: FontSize.xs, color: Colors.textMuted, fontStyle: 'italic' },
});

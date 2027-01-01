import React, { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ExpoLinking from 'expo-linking';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { buyerApi } from '../../services/buyerApi';
import { createIdempotencyKey, extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, Divider, EmptyState, Input, ScreenHeader } from '../../components/ui';
import { LocationPickerModal } from '../../components/map/LocationPickerModal';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { BuyerAddress, ChapaInitResponse, CheckoutCalculation, Order } from '../../types';

const PAYMENT_METHODS: { id: 'CHAPA' | 'CASH_ON_DELIVERY'; label: string; hint: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  {
    id: 'CHAPA',
    label: 'Pay Online via Chapa',
    hint: 'Telebirr, CBE Birr & Card via Chapa hosted checkout',
    icon: 'card-outline',
  },
  {
    id: 'CASH_ON_DELIVERY',
    label: 'Cash on Delivery',
    hint: 'Pay the verified courier upon produce arrival',
    icon: 'cash-outline',
  },
];

export default function CheckoutScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { items, clear } = useCart();
  const [addresses, setAddresses] = useState<BuyerAddress[]>([]);
  const [selectedAddrId, setSelectedAddrId] = useState<string | null>(null);
  const [requiresDelivery, setRequiresDelivery] = useState<boolean>(true);
  const [manualAddress, setManualAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CHAPA' | 'CASH_ON_DELIVERY'>('CHAPA');
  const [calc, setCalc] = useState<CheckoutCalculation | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [notes, setNotes] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customCoords, setCustomCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    buyerApi
      .addresses()
      .then((r) => {
        if (!active) return;
        const list = extractList<BuyerAddress>(r, 'addresses');
        setAddresses(list);
        const preferred = list.find((a) => a.isDefault) || list[0] || null;
        setSelectedAddrId(preferred?.id ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const selectedAddr = addresses.find((a) => a.id === selectedAddrId) ?? null;
  const typedManual = manualAddress.trim();
  const effectiveAddress = typedManual || (selectedAddr ? formatAddress(selectedAddr, '') : '');

  const fetchCalculation = useCallback(async () => {
    if (items.length === 0) return null;
    const destLat = requiresDelivery ? (typedManual ? customCoords?.latitude : selectedAddr?.latitude) : undefined;
    const destLng = requiresDelivery ? (typedManual ? customCoords?.longitude : selectedAddr?.longitude) : undefined;
    const destCity = requiresDelivery ? (typedManual ? undefined : selectedAddr?.city) : undefined;
    const res = await buyerApi.checkoutCalculate(
      items.map((i) => ({ listingId: i.listingId, quantity: i.quantity })),
      requiresDelivery && !typedManual ? selectedAddr?.id : undefined,
      {
        ...(destCity ? { destinationCity: destCity } : {}),
        ...(destLat !== undefined ? { destinationLat: destLat } : {}),
        ...(destLng !== undefined ? { destinationLng: destLng } : {}),
        requiresDelivery,
      }
    );
    return unwrapResponse<CheckoutCalculation>(res);
  }, [
    items,
    requiresDelivery,
    selectedAddr?.id,
    selectedAddr?.city,
    selectedAddr?.latitude,
    selectedAddr?.longitude,
    typedManual,
    customCoords?.latitude,
    customCoords?.longitude,
  ]);

  useEffect(() => {
    if (items.length === 0) return;
    let active = true;
    setCalculating(true);
    setCalcError(null);
    fetchCalculation()
      .then((res) => {
        if (active) setCalc(res);
      })
      .catch((err: unknown) => {
        if (active) {
          setCalc(null);
          setCalcError(getErrorMessage(err, 'Unable to load live delivery quote.'));
        }
      })
      .finally(() => {
        if (active) setCalculating(false);
      });
    return () => {
      active = false;
    };
  }, [fetchCalculation, items.length]);

  if (!isAuthenticated) {
    return (
      <View
        style={[
          styles.screen,
          { backgroundColor: theme.background, paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <View style={{ padding: Spacing.lg, paddingBottom: 0 }}>
          <ScreenHeader title="Checkout" />
        </View>
        <EmptyState
          icon="lock-closed-outline"
          title="Sign in to checkout"
          subtitle="Your cart is preserved while you sign in or create an account."
          action={
            <Button
              title="Sign In to Continue"
              onPress={() => router.replace({ pathname: '/(auth)/login', params: { redirect: '/(buyer)/checkout' } })}
              style={{ marginTop: Spacing.md }}
            />
          }
        />
      </View>
    );
  }

  const isUnfulfillable = calc?.fulfillmentType === 'UNFULFILLABLE' || calc?.isFulfillable === false;

  const confirm = async () => {
    if (requiresDelivery && !effectiveAddress) {
      Alert.alert('Delivery address required', 'Select a saved address, type an address, or uncheck delivery for farm self-pickup.');
      return;
    }
    if (isUnfulfillable) {
      Alert.alert('Cannot fulfill order', calc?.unfulfillableReason || 'Please adjust cart quantities or delivery destination.');
      return;
    }
    setPlacing(true);
    try {
      const resolvedPickupAddress =
        calc?.pickupSummary?.label || 'Customer Farm Self-Pickup';
      const res = await buyerApi.createOrder({
        items: items.map((i) => ({ listingId: i.listingId, quantity: i.quantity })),
        deliveryAddress: requiresDelivery ? effectiveAddress : resolvedPickupAddress,
        deliveryAddressId: requiresDelivery && !typedManual ? selectedAddr?.id : undefined,
        deliveryLatitude: requiresDelivery
          ? typedManual
            ? customCoords?.latitude
            : selectedAddr?.latitude
          : calc?.pickupSummary?.latitude,
        deliveryLongitude: requiresDelivery
          ? typedManual
            ? customCoords?.longitude
            : selectedAddr?.longitude
          : calc?.pickupSummary?.longitude,
        destinationCity: requiresDelivery && !typedManual ? selectedAddr?.city : undefined,
        quotationToken: requiresDelivery ? calc?.transportBreakdown?.quotationToken || undefined : undefined,
        requiresDelivery,
        paymentMethod,
        buyerNotes: notes.trim() || undefined,
        idempotencyKey: createIdempotencyKey('mobile'),
      });
      const order = unwrapResponse<Order>(res);
      clear();
      if (paymentMethod === 'CASH_ON_DELIVERY') {
        Alert.alert('Order placed', `Order ${order?.orderNumber || ''} confirmed. Pay the driver on delivery.`, [
          { text: 'View Orders', onPress: () => router.replace('/(buyer)/orders') },
        ]);
      } else if (order?.status === 'PENDING_APPROVAL') {
        Alert.alert('Order submitted', `Order ${order?.orderNumber || ''} is awaiting admin approval. You can pay via Chapa once approved.`, [
          { text: 'View Orders', onPress: () => router.replace('/(buyer)/orders') },
        ]);
      } else if (order?.id) {
        try {
          const returnUrl = ExpoLinking.createURL('/(buyer)/orders');
          const pay = await buyerApi.initializeChapa(order.id, returnUrl);
          const init = unwrapResponse<ChapaInitResponse>(pay);
          const url = init?.checkoutUrl || init?.paymentUrl || init?.url;
          if (url) {
            await Linking.openURL(url);
            router.replace('/(buyer)/orders');
            return;
          }
          Alert.alert(
            'Payment pending',
            'Your order is saved, but no Chapa checkout link was returned. Retry payment from My Orders without placing a duplicate order.',
            [{ text: 'View Orders', onPress: () => router.replace('/(buyer)/orders') }]
          );
        } catch (payErr: unknown) {
          Alert.alert(
            'Payment pending',
            `${getErrorMessage(payErr, 'Could not start Chapa checkout.')} Your order is saved—retry payment from My Orders.`,
            [{ text: 'View Orders', onPress: () => router.replace('/(buyer)/orders') }]
          );
        }
      }
    } catch (e: unknown) {
      Alert.alert('Order failed', getErrorMessage(e, 'Could not place order. Please try again.'));
    } finally {
      setPlacing(false);
    }
  };

  if (items.length === 0) {
    return (
      <View
        style={[
          styles.screen,
          { backgroundColor: theme.background, paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <View style={{ padding: Spacing.lg, paddingBottom: 0 }}>
          <ScreenHeader title="Checkout" />
        </View>
        <EmptyState icon="cart-outline" title="Cart is empty" subtitle="Add products before checkout." />
      </View>
    );
  }

  const fallbackSubtotal = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const subtotal = calc?.totals?.productSubtotal ?? calc?.productSubtotal ?? calc?.totals?.subtotal ?? calc?.subtotal ?? fallbackSubtotal;
  const deliveryFee = calc?.totals?.deliveryFee ?? calc?.deliveryFee ?? calc?.transportFee ?? null;
  const platformCommission = calc?.totals?.platformCommission ?? calc?.platformCommission ?? calc?.platformFee ?? calc?.serviceFee ?? null;
  const total =
    calc?.totals?.total ??
    calc?.totals?.grandTotal ??
    calc?.totalAmount ??
    calc?.total ??
    calc?.grandTotal ??
    subtotal + (deliveryFee ?? 0) + (platformCommission ?? 0);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={[styles.screen, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm), paddingBottom: insets.bottom + 80 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader title="Checkout" subtitle="Review and confirm your order" />

        <Card style={{ marginBottom: Spacing.md }}>
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityState={{ checked: requiresDelivery }}
            onPress={() => {
              setCalculating(true);
              setRequiresDelivery((prev) => !prev);
            }}
            activeOpacity={0.8}
            style={styles.checkboxRow}
          >
            <View
              style={[
                styles.checkboxBox,
                {
                  borderColor: requiresDelivery ? theme.primary : theme.borderStrong,
                  backgroundColor: requiresDelivery ? theme.primary : 'transparent',
                },
              ]}
            >
              {requiresDelivery ? (
                <Ionicons name="checkmark" size={15} color={theme.primaryOnDarkText} />
              ) : null}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.checkboxTitleRow}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Delivery needed
                </Text>
                <View
                  style={[
                    styles.modePill,
                    { backgroundColor: requiresDelivery ? theme.primaryTint : theme.successBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      { color: requiresDelivery ? theme.primary : theme.success },
                    ]}
                  >
                    {requiresDelivery ? 'Courier / Freight' : 'Free Self-Pickup'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.checkboxHint, { color: theme.textSecondary }]}>
                {requiresDelivery
                  ? 'A verified courier will deliver produce to your destination address.'
                  : 'Unchecked: Arrange pickup directly from the farm (ETB 0 delivery fee).'}
              </Text>
            </View>
          </TouchableOpacity>
        </Card>

        {requiresDelivery ? (
          <Card>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Delivery Address</Text>
            <Divider />
            {addresses.length > 0 && (
              <View style={styles.addrList}>
                {addresses.slice(0, 4).map((a) => {
                  const active = !typedManual && selectedAddr?.id === a.id;
                  return (
                    <TouchableOpacity
                      key={a.id}
                      style={[
                        styles.addrChip,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                        active && { borderColor: theme.primary, backgroundColor: theme.primaryTint },
                      ]}
                      onPress={() => {
                        setCalculating(true);
                        setManualAddress('');
                        setSelectedAddrId(a.id);
                      }}
                    >
                      <Ionicons
                        name={active ? 'radio-button-on' : 'radio-button-off'}
                        size={14}
                        color={active ? theme.primary : theme.textMuted}
                      />
                      <Text
                        style={[
                          styles.addrChipText,
                          { color: active ? theme.primary : theme.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {a.label || 'Address'} · {formatAddress(a, '').slice(0, 40)}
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
              placeholder="Street address, subcity, city…"
              multiline
            />
            <TouchableOpacity
              style={[
                styles.pinBtn,
                { backgroundColor: theme.primaryTint, borderColor: theme.primary + '55' },
              ]}
              onPress={() => setPickerOpen(true)}
            >
              <Ionicons name="location-outline" size={16} color={theme.primary} />
              <Text style={[styles.pinText, { color: theme.primary }]}>
                {customCoords
                  ? `Pinned drop-off: ${customCoords.latitude.toFixed(4)}, ${customCoords.longitude.toFixed(4)}`
                  : 'Pin exact drop-off on map / GPS'}
              </Text>
            </TouchableOpacity>
          </Card>
        ) : (
          <Card style={{ backgroundColor: theme.primaryTint, borderColor: theme.primary + '44' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="storefront-outline" size={18} color={theme.primary} />
              <Text style={[styles.sectionTitle, { color: theme.primary }]}>
                Customer Farm Self-Pickup
              </Text>
            </View>
            <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary, marginTop: 6, lineHeight: 18 }}>
              {calc?.pickupSummary?.label ||
                'Collect your produce directly from the seller farm. No delivery address is required.'}
            </Text>
          </Card>
        )}

        <Card style={{ marginVertical: Spacing.md }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Payment Method</Text>
          <Divider />
          {PAYMENT_METHODS.map((m) => (
            <TouchableOpacity key={m.id} style={styles.payRow} onPress={() => setPaymentMethod(m.id)}>
              <Ionicons
                name={m.icon}
                size={18}
                color={paymentMethod === m.id ? theme.primary : theme.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.payLabel,
                    { color: theme.text },
                    paymentMethod === m.id && { color: theme.primary, fontWeight: '800' },
                  ]}
                >
                  {m.label}
                </Text>
                <Text style={{ fontSize: FontSize.xs, color: theme.textMuted }}>{m.hint}</Text>
              </View>
              <Ionicons
                name={paymentMethod === m.id ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={paymentMethod === m.id ? theme.primary : theme.textMuted}
              />
            </TouchableOpacity>
          ))}
        </Card>

        <Card>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Order Summary</Text>
          <Divider />
          {items.map((i) => (
            <View key={i.listingId} style={styles.sumRow}>
              <Text style={[styles.sumName, { color: theme.textSecondary }]} numberOfLines={1}>
                {i.name} ×{i.quantity}
              </Text>
              <Text style={[styles.sumPrice, { color: theme.text }]}>
                ETB {(i.unitPrice * i.quantity).toLocaleString()}
              </Text>
            </View>
          ))}
          <Divider />
          <SumRow label="Subtotal" value={subtotal} />
          <SumRow
            label={requiresDelivery ? 'Delivery fee' : 'Self-Pickup (No Delivery)'}
            value={
              !requiresDelivery
                ? 'Free (ETB 0)'
                : deliveryFee ?? 'Calculated at dispatch'
            }
          />
          <SumRow label="Platform fee" value={platformCommission ?? '—'} />
          {calculating ? (
            <Text style={[styles.calcNote, { color: theme.textMuted }]}>Calculating exact fees…</Text>
          ) : null}
          {calcError ? (
            <Text style={[styles.calcNote, { color: theme.danger }]}>{calcError}</Text>
          ) : null}
          {isUnfulfillable ? (
            <Text style={[styles.calcNote, { color: theme.danger, fontWeight: '700' }]}>
              {calc?.unfulfillableReason || 'Order cannot be fulfilled for this route or quantity.'}
            </Text>
          ) : null}
          <View style={[styles.totalRow, { borderTopColor: theme.border }]}>
            <Text style={[styles.totalLabel, { color: theme.text }]}>Total</Text>
            <Text style={[styles.totalValue, { color: theme.primary }]}>ETB {Number(total).toLocaleString()}</Text>
          </View>
          <Input
            label={requiresDelivery ? 'Delivery notes (optional)' : 'Pickup notes (optional)'}
            value={notes}
            onChangeText={setNotes}
            placeholder={requiresDelivery ? 'Gate code, landmark…' : 'Preferred pickup time or vehicle…'}
          />
        </Card>

        <Button
          title={
            isUnfulfillable
              ? 'Adjust Order to Continue'
              : placing
              ? 'Placing order…'
              : `Confirm Order · ETB ${Number(total).toLocaleString()}`
          }
          onPress={confirm}
          loading={placing}
          disabled={isUnfulfillable || calculating}
          style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
        />

        <LocationPickerModal
          visible={pickerOpen}
          title="Pin Drop-off Destination"
          initialCoords={
            customCoords ??
            (selectedAddr ? { latitude: selectedAddr.latitude, longitude: selectedAddr.longitude } : null)
          }
          onClose={() => setPickerOpen(false)}
          onSelect={(sel) => {
            setCustomCoords({ latitude: sel.latitude, longitude: sel.longitude });
            if (sel.label && !manualAddress.trim()) {
              setManualAddress(sel.label);
            }
            setPickerOpen(false);
          }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SumRow({ label, value }: { label: string; value: number | string }) {
  const theme = useThemeColors();
  return (
    <View style={styles.sumRow}>
      <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.sumPrice, { color: theme.text }]}>
        {typeof value === 'number' ? `ETB ${value.toLocaleString()}` : value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm + 2,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  modePillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  checkboxHint: {
    fontSize: FontSize.xs,
    marginTop: 3,
    lineHeight: 16,
  },
  addrList: { gap: Spacing.sm, marginBottom: Spacing.md },
  addrChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, paddingVertical: 8,
  },
  addrChipText: { fontSize: FontSize.xs, fontWeight: '600', flex: 1 },
  pinBtn: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    paddingHorizontal: Spacing.md, paddingVertical: 10, borderRadius: Radius.lg,
    borderWidth: 1,
  },
  pinText: { fontSize: FontSize.xs, fontWeight: '700', flex: 1 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  payLabel: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 },
  sumName: { fontSize: FontSize.xs, flex: 1, marginRight: Spacing.sm },
  sumLabel: { fontSize: FontSize.sm },
  sumPrice: { fontSize: FontSize.sm, fontWeight: '700' },
  totalRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1,
  },
  totalLabel: { fontSize: FontSize.md, fontWeight: '800' },
  totalValue: { fontSize: FontSize.xl, fontWeight: '800' },
  calcNote: { fontSize: FontSize.xs, fontStyle: 'italic' },
});

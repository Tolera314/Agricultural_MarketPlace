import React from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { Button, EmptyState, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

export default function CartScreen() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { items, subtotal, count, warnings, dismissWarnings, updateQty, removeItem } = useCart();

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Cart" subtitle={count ? `${count} item(s) · ETB ${subtotal.toLocaleString()}` : 'Your shopping cart'} />
        {warnings.length > 0 ? (
          <TouchableOpacity
            onPress={dismissWarnings}
            style={{
              marginBottom: Spacing.sm,
              padding: Spacing.sm,
              borderRadius: Radius.md,
              backgroundColor: '#FEF3C7',
              borderWidth: 1,
              borderColor: '#F59E0B',
            }}
          >
            <Text style={{ fontSize: FontSize.xs, color: '#92400E', fontWeight: '600' }}>
              {warnings.join(' ')} (Tap to dismiss)
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.listingId}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        ListEmptyComponent={
          <EmptyState
            icon="cart-outline"
            title="Your cart is empty"
            subtitle="Browse the Market tab and add fresh produce."
            action={<Button title="Browse Market" onPress={() => router.push('/(buyer)/browse')} style={{ marginTop: Spacing.md }} />}
          />
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={[styles.thumb, styles.thumbFallback]}>
                <Ionicons name="leaf" size={18} color={Colors.textMuted} />
              </View>
            )}
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
              {item.farmerName ? <Text style={styles.meta}>{item.farmerName}</Text> : null}
              <Text style={styles.price}>ETB {item.unitPrice.toLocaleString()}<Text style={styles.unit}>/{item.unit || 'unit'}</Text></Text>
              <View style={styles.qtyRow}>
                <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(item.listingId, item.quantity - 1)}>
                  <Ionicons name="remove" size={16} color={Colors.primary} />
                </TouchableOpacity>
                <Text style={styles.qty}>{item.quantity}</Text>
                <TouchableOpacity style={styles.qtyBtn} onPress={() => updateQty(item.listingId, item.quantity + 1)}>
                  <Ionicons name="add" size={16} color={Colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.removeBtn} onPress={() => removeItem(item.listingId)}>
                  <Ionicons name="trash-outline" size={15} color={Colors.danger} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      />
      {items.length > 0 && (
        <View style={styles.footer}>
          <View>
            <Text style={styles.subtotalLabel}>Subtotal</Text>
            <Text style={styles.subtotal}>ETB {subtotal.toLocaleString()}</Text>
          </View>
          <Button
            title={isAuthenticated ? 'Checkout' : 'Sign in to Checkout'}
            onPress={() =>
              isAuthenticated
                ? router.push('/(buyer)/checkout')
                : router.push({ pathname: '/(auth)/login', params: { redirect: '/(buyer)/checkout' } })
            }
            style={styles.checkoutBtn}
          />
        </View>
      )}
      <View style={{ height: items.length > 0 ? 0 : 40 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  row: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.md, marginBottom: Spacing.sm,
  },
  thumb: { width: 56, height: 56, borderRadius: Radius.md },
  thumbFallback: { backgroundColor: Colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  meta: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 1 },
  price: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.primary, marginTop: 4 },
  unit: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textMuted },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  qtyBtn: {
    width: 28, height: 28, borderRadius: Radius.full, backgroundColor: Colors.primaryLight,
    alignItems: 'center', justifyContent: 'center',
  },
  qty: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.text, minWidth: 18, textAlign: 'center' },
  removeBtn: { marginLeft: 'auto', padding: 4 },
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: Spacing.lg, backgroundColor: Colors.surface,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },
  subtotalLabel: { fontSize: FontSize.xs, color: Colors.textMuted },
  subtotal: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.primary },
  checkoutBtn: { paddingHorizontal: Spacing.xl },
});

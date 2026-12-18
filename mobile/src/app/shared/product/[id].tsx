import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Dimensions, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { buyerApi } from '../../../services/buyerApi';
import { messageApi } from '../../../services/messageApi';
import { useCart } from '../../../contexts/CartContext';
import { Button, ErrorView, LoadingView, StatusBadge } from '../../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../../constants/theme';

const { width } = Dimensions.get('window');

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [ordering, setOrdering] = useState(false);
  const [addedToCart, setAddedToCart] = useState(false);
  const [messaging, setMessaging] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await buyerApi.productDetails(id!);
      setProduct(res?.data ?? res);
    } catch (e: any) {
      setError(e?.message || 'Failed to load product.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading product…" />;
  if (error || !product) return <ErrorView message={error || 'Product not found.'} onRetry={load} />;

  const images: string[] = Array.isArray(product.images)
    ? product.images.map((i: any) => (typeof i === 'string' ? i : i?.url)).filter(Boolean)
    : [];
  const price = Number(product.pricePerUnit ?? product.price ?? 0);
  const stock = product.stockQuantity ?? product.availableQuantity;
  const farmerId = product.farmerId || product.farmer?.id || product.userId;
  const farmerName = product.farmName || product.farmer?.name || product.farmerName;

  const toggleFav = async () => {
    if (!isAuthenticated) { Alert.alert('Sign in', 'Sign in to save favorites.'); return; }
    try {
      await buyerApi.toggleFavorite(product.id);
      setProduct((p: any) => ({ ...p, isFavorite: !p.isFavorite }));
    } catch (e: any) { Alert.alert('Error', e?.message || 'Could not update favorite.'); }
  };

  const messageFarmer = async () => {
    if (!isAuthenticated) { Alert.alert('Sign in', 'Sign in to message farmers.'); return; }
    if (!farmerId) return;
    setMessaging(true);
    try {
      const res: any = await messageApi.startConversation(farmerId);
      const conv = res?.data ?? res;
      const convId = conv?.id || conv?.conversationId;
      if (convId) router.push(`/shared/messages/${convId}` as any);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not start conversation.');
    } finally { setMessaging(false); }
  };

  const addToCart = () => {
    if (!isAuthenticated) { Alert.alert('Sign in', 'Sign in to add items to your cart.'); return; }
    const img0 = images[0] || null;
    addItem({
      listingId: product.id,
      name: product.name,
      unitPrice: price,
      unit: product.unit || 'unit',
      imageUrl: img0,
      farmerName: farmerName || undefined,
    }, qty);
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 1500);
  };

  const orderNow = async () => {
    if (!isAuthenticated) { Alert.alert('Sign in', 'Sign in to place orders.'); return; }
    setOrdering(true);
    try {
      const res: any = await buyerApi.createOrder({
        items: [{ productId: product.id, quantity: qty }],
        paymentMethod: 'CASH_ON_DELIVERY',
      });
      const order = res?.data ?? res;
      Alert.alert('Order placed', `Order ${order?.orderNumber || ''} created. Track it in Orders.`, [
        { text: 'View Orders', onPress: () => router.replace('/(buyer)/orders' as any) },
        { text: 'OK' },
      ]);
    } catch (e: any) {
      Alert.alert('Order failed', e?.message || 'Could not place order.');
    } finally { setOrdering(false); }
  };

  return (
    <View style={styles.screen}>
      <ScrollView>
        <View style={styles.imageWrap}>
          {images.length > 0 ? (
            <Image source={{ uri: images[0] }} style={styles.image} contentFit="cover" />
          ) : (
            <View style={[styles.image, styles.imageFallback]}>
              <Ionicons name="leaf" size={48} color={Colors.textMuted} />
            </View>
          )}
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color={Colors.text} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.favBtn} onPress={toggleFav}>
            <Ionicons name={product.isFavorite ? 'heart' : 'heart-outline'} size={20} color={product.isFavorite ? Colors.danger : Colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.body}>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{product.name}</Text>
              {product.category ? <Text style={styles.category}>{product.category}</Text> : null}
            </View>
            <StatusBadge status={product.status || 'ACTIVE'} />
          </View>

          <View style={styles.priceRow}>
            <Text style={styles.price}>ETB {price.toLocaleString()}<Text style={styles.unit}> /{product.unit || 'unit'}</Text></Text>
            {stock != null ? <Text style={styles.stock}>{stock} available</Text> : null}
          </View>

          {product.locationName || product.distanceKm != null ? (
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={14} color={Colors.primary} />
              <Text style={styles.metaText}>
                {product.locationName || ''}
                {product.distanceKm != null ? ` · ${product.distanceKm} km away` : ''}
              </Text>
            </View>
          ) : null}
          {product.rating != null ? (
            <View style={styles.metaRow}>
              <Ionicons name="star" size={14} color={Colors.gold} />
              <Text style={styles.metaText}>{Number(product.rating).toFixed(1)} rating</Text>
            </View>
          ) : null}

          {product.description ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Description</Text>
              <Text style={styles.desc}>{product.description}</Text>
            </View>
          ) : null}

          {farmerName ? (
            <TouchableOpacity style={styles.farmerRow} onPress={() => farmerId && router.push(`/shared/farmer/${farmerId}` as any)}>
              <Ionicons name="storefront-outline" size={18} color={Colors.primary} />
              <View style={{ flex: 1, marginLeft: Spacing.sm }}>
                <Text style={styles.farmerLabel}>Sold by</Text>
                <Text style={styles.farmerName}>{farmerName}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          ) : null}

          <View style={{ height: 110 }} />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.qtyWrap}>
          <TouchableOpacity style={styles.qtyBtn} onPress={() => setQty((q) => Math.max(1, q - 1))}>
            <Ionicons name="remove" size={18} color={Colors.primary} />
          </TouchableOpacity>
          <Text style={styles.qtyText}>{qty}</Text>
          <TouchableOpacity style={styles.qtyBtn} onPress={() => setQty((q) => Math.min(stock ?? 999, q + 1))}>
            <Ionicons name="add" size={18} color={Colors.primary} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1, gap: Spacing.sm }}>
          <Button
            title={addedToCart ? 'Added ✓' : `Add to Cart · ETB ${(price * qty).toLocaleString()}`}
            variant={addedToCart ? 'secondary' : 'primary'}
            onPress={addToCart}
          />
          <Button
            title={ordering ? 'Ordering…' : 'Buy Now'}
            variant="outline"
            onPress={orderNow}
            loading={ordering}
          />
        </View>
        <TouchableOpacity style={styles.chatBtn} onPress={messageFarmer} disabled={messaging}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={Colors.primary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  imageWrap: { position: 'relative' },
  image: { width, height: width * 0.75 },
  imageFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceAlt },
  backBtn: {
    position: 'absolute', top: 48, left: Spacing.lg, width: 38, height: 38,
    borderRadius: Radius.full, backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center', justifyContent: 'center',
  },
  favBtn: {
    position: 'absolute', top: 48, right: Spacing.lg, width: 38, height: 38,
    borderRadius: Radius.full, backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center', justifyContent: 'center',
  },
  body: { padding: Spacing.lg },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  name: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  category: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: '700', marginTop: 2, textTransform: 'uppercase' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: Spacing.md },
  price: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.primary },
  unit: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.textMuted },
  stock: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm },
  metaText: { fontSize: FontSize.sm, color: Colors.textSecondary },
  section: { marginTop: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, marginBottom: Spacing.xs },
  desc: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 20 },
  farmerRow: {
    flexDirection: 'row', alignItems: 'center', marginTop: Spacing.lg,
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.md,
  },
  farmerLabel: { fontSize: FontSize.xs, color: Colors.textMuted },
  farmerName: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    padding: Spacing.lg, backgroundColor: Colors.surface,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },
  qtyWrap: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.full,
    backgroundColor: Colors.surfaceAlt,
  },
  qtyBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  qtyText: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, minWidth: 24, textAlign: 'center' },
  orderBtn: { flex: 1 },
  chatBtn: {
    width: 46, height: 46, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.primary, alignItems: 'center', justifyContent: 'center',
  },
});

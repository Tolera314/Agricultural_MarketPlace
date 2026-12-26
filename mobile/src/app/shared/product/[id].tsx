import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Dimensions, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../../contexts/AuthContext';
import { buyerApi } from '../../../services/buyerApi';
import { messageApi } from '../../../services/messageApi';
import { useCart } from '../../../contexts/CartContext';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Button, ErrorView, LoadingView, StatusBadge } from '../../../components/ui';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../../constants/theme';
import { ProductListing } from '../../../types';

const { width } = Dimensions.get('window');

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const [qty, setQty] = useState(1);
  const [addedToCart, setAddedToCart] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    };
  }, []);

  const fetchProduct = useCallback(async (): Promise<ProductListing | null> => {
    const res = await buyerApi.productDetails(id);
    return unwrapResponse<ProductListing>(res);
  }, [id]);

  const { data: product, setData: setProduct, loading, error, reload } = useAsyncResource(
    fetchProduct,
    'Failed to load product.'
  );

  if (loading && !product) return <LoadingView label="Loading product…" />;
  if (error || !product) return <ErrorView message={error || 'Product not found.'} onRetry={reload} />;

  const images: string[] = Array.isArray(product.images)
    ? product.images
        .map((i) => (typeof i === 'string' ? i : i?.url))
        .filter((u): u is string => Boolean(u))
    : product.imageUrl
    ? [product.imageUrl]
    : [];
  const price = Number(product.pricePerUnit ?? product.price ?? 0);
  const stock = product.availableStock ?? product.stockQuantity ?? product.availableQuantity;
  const farmerId = product.farmerId || product.farmer?.id || product.userId;
  const farmerName = product.farmName || product.farmer?.farmName || product.farmer?.name || product.farmerName;
  const categoryLabel =
    typeof product.category === 'object' && product.category !== null
      ? product.category.name
      : product.category || product.categoryName;
  const locationLabel = product.originCity || product.locationName;
  const ratingVal = product.averageRating ?? product.rating;
  const hasRatings = ratingVal != null && ratingVal > 0 && (product.reviewsCount ?? 1) > 0;

  const toggleFav = async () => {
    if (!isAuthenticated) {
      Alert.alert('Sign in', 'Sign in to save favorites.');
      return;
    }
    try {
      await buyerApi.toggleFavorite(product.id);
      setProduct((p) => (p ? { ...p, isFavorite: !p.isFavorite } : p));
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not update favorite.'));
    }
  };

  const messageFarmer = async () => {
    if (!isAuthenticated) {
      Alert.alert('Sign in', 'Sign in to message farmers.');
      return;
    }
    if (!farmerId) return;
    setMessaging(true);
    try {
      const res = await messageApi.startConversation(farmerId);
      const conv = unwrapResponse<{ id?: string; conversationId?: string }>(res);
      const convId = conv?.id || conv?.conversationId;
      if (convId) router.push({ pathname: '/shared/messages/[id]', params: { id: convId } });
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not start conversation.'));
    } finally {
      setMessaging(false);
    }
  };

  const pushItemToCart = () => {
    addItem(
      {
        listingId: product.id,
        name: product.name,
        unitPrice: price,
        unit: product.unit || 'unit',
        imageUrl: images[0] || null,
        farmerName: farmerName || undefined,
      },
      qty
    );
  };

  const addToCart = () => {
    // Allow guests to build their temporary local cart without forced login.
    pushItemToCart();
    setAddedToCart(true);
    if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    addedTimerRef.current = setTimeout(() => setAddedToCart(false), 1500);
  };

  const buyNow = () => {
    pushItemToCart();
    if (!isAuthenticated) {
      router.push({ pathname: '/(auth)/login', params: { redirect: '/(buyer)/checkout' } });
      return;
    }
    router.push('/(buyer)/checkout');
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        <View style={styles.imageWrap}>
          {images.length > 0 ? (
            <Image source={{ uri: images[0] }} style={styles.image} contentFit="cover" />
          ) : (
            <View style={[styles.image, styles.imageFallback, { backgroundColor: theme.surfaceAlt }]}>
              <Ionicons name="leaf" size={48} color={theme.textMuted} />
            </View>
          )}
          <TouchableOpacity
            style={[styles.backBtn, { top: Math.max(Spacing.lg, insets.top + Spacing.xs), backgroundColor: theme.surface }]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={20} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.favBtn, { top: Math.max(Spacing.lg, insets.top + Spacing.xs), backgroundColor: theme.surface }]}
            onPress={toggleFav}
          >
            <Ionicons name={product.isFavorite ? 'heart' : 'heart-outline'} size={20} color={product.isFavorite ? theme.danger : theme.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.body}>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: theme.text }]}>{product.name}</Text>
              {categoryLabel ? <Text style={[styles.category, { color: theme.primary }]}>{categoryLabel}</Text> : null}
            </View>
            <StatusBadge status={product.status || 'ACTIVE'} />
          </View>

          <View style={styles.priceRow}>
            <Text style={[styles.price, { color: theme.primary }]}>
              ETB {price.toLocaleString()}<Text style={[styles.unit, { color: theme.textMuted }]}> /{product.unit || 'unit'}</Text>
            </Text>
            {stock != null ? <Text style={[styles.stock, { color: theme.textSecondary }]}>{stock} available</Text> : null}
          </View>

          {locationLabel || product.distanceKm != null ? (
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={14} color={theme.primary} />
              <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                {locationLabel || ''}
                {product.distanceKm != null ? ` · ${product.distanceKm} km away` : ''}
              </Text>
            </View>
          ) : null}

          <View style={styles.metaRow}>
            <Ionicons name="star" size={14} color={hasRatings ? Colors.gold : theme.textMuted} />
            <Text style={[styles.metaText, { color: theme.textSecondary }]}>
              {hasRatings ? `${Number(ratingVal).toFixed(1)} rating` : 'No ratings yet'}
            </Text>
          </View>

          {product.description ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Description</Text>
              <Text style={[styles.desc, { color: theme.textSecondary }]}>{product.description}</Text>
            </View>
          ) : null}

          {farmerName ? (
            <TouchableOpacity
              style={[styles.farmerRow, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() =>
                farmerId && router.push({ pathname: '/shared/farmer/[id]', params: { id: farmerId } })
              }
            >
              <Ionicons name="storefront-outline" size={18} color={theme.primary} />
              <View style={{ flex: 1, marginLeft: Spacing.sm }}>
                <Text style={[styles.farmerLabel, { color: theme.textMuted }]}>Sold by</Text>
                <Text style={[styles.farmerName, { color: theme.text }]}>{farmerName}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
            </TouchableOpacity>
          ) : null}

          <View style={{ height: 24 }} />
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: Math.max(Spacing.lg, insets.bottom + Spacing.sm),
          },
        ]}
      >
        <View style={[styles.qtyWrap, { borderColor: theme.border, backgroundColor: theme.surfaceAlt }]}>
          <TouchableOpacity style={styles.qtyBtn} onPress={() => setQty((q) => Math.max(1, q - 1))}>
            <Ionicons name="remove" size={18} color={theme.primary} />
          </TouchableOpacity>
          <Text style={[styles.qtyText, { color: theme.text }]}>{qty}</Text>
          <TouchableOpacity style={styles.qtyBtn} onPress={() => setQty((q) => Math.min(stock ?? 999, q + 1))}>
            <Ionicons name="add" size={18} color={theme.primary} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1, gap: Spacing.sm }}>
          <Button
            title={addedToCart ? 'Added ✓' : `Add to Cart · ETB ${(price * qty).toLocaleString()}`}
            variant={addedToCart ? 'secondary' : 'primary'}
            onPress={addToCart}
          />
          <Button
            title="Buy Now"
            variant="outline"
            onPress={buyNow}
          />
        </View>
        <TouchableOpacity style={[styles.chatBtn, { borderColor: theme.primary }]} onPress={messageFarmer} disabled={messaging}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={theme.primary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  imageWrap: { position: 'relative' },
  image: { width, height: width * 0.75 },
  imageFallback: { alignItems: 'center', justifyContent: 'center' },
  backBtn: {
    position: 'absolute', left: Spacing.lg, width: 38, height: 38,
    borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center',
  },
  favBtn: {
    position: 'absolute', right: Spacing.lg, width: 38, height: 38,
    borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center',
  },
  body: { padding: Spacing.lg },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  name: { fontSize: FontSize.xl, fontWeight: '800' },
  category: { fontSize: FontSize.xs, fontWeight: '700', marginTop: 2, textTransform: 'uppercase' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: Spacing.md },
  price: { fontSize: FontSize.xxl, fontWeight: '800' },
  unit: { fontSize: FontSize.sm, fontWeight: '600' },
  stock: { fontSize: FontSize.xs, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm },
  metaText: { fontSize: FontSize.sm },
  section: { marginTop: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', marginBottom: Spacing.xs },
  desc: { fontSize: FontSize.sm, lineHeight: 20 },
  farmerRow: {
    flexDirection: 'row', alignItems: 'center', marginTop: Spacing.lg,
    borderRadius: Radius.xl, borderWidth: 1,
    padding: Spacing.md,
  },
  farmerLabel: { fontSize: FontSize.xs },
  farmerName: { fontSize: FontSize.sm, fontWeight: '700' },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    padding: Spacing.lg, borderTopWidth: 1,
  },
  qtyWrap: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderRadius: Radius.full,
  },
  qtyBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  qtyText: { fontSize: FontSize.md, fontWeight: '800', minWidth: 24, textAlign: 'center' },
  chatBtn: {
    width: 46, height: 46, borderRadius: Radius.full,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
});

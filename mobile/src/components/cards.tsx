import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';
import { FarmerSummary, Order, ProductListing } from '../types';
import { Avatar, StatusBadge } from './ui';

function productImage(p: ProductListing): string | null {
  const imgs = p.images;
  if (Array.isArray(imgs) && imgs.length > 0) {
    const first = imgs[0];
    return typeof first === 'string' ? first : first?.url || null;
  }
  return p.imageUrl || null;
}

export function ProductCard({
  product,
  onPress,
  onFavorite,
  onAddToCart,
  showFarmer = false,
}: {
  product: ProductListing;
  onPress?: () => void;
  onFavorite?: () => void;
  onAddToCart?: () => void;
  showFarmer?: boolean;
}) {
  const img = productImage(product);
  const price = product.pricePerUnit;
  const unit = product.unit || 'unit';
  return (
    <TouchableOpacity style={styles.productCard} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.productImageWrap}>
        {img ? (
          <Image source={{ uri: img }} style={styles.productImage} contentFit="cover" />
        ) : (
          <View style={[styles.productImage, styles.imageFallback]}>
            <Ionicons name="leaf" size={28} color={Colors.textMuted} />
          </View>
        )}
        {product.isFavorite !== undefined && onFavorite ? (
          <TouchableOpacity style={styles.favBtn} onPress={onFavorite} hitSlop={8}>
            <Ionicons
              name={product.isFavorite ? 'heart' : 'heart-outline'}
              size={18}
              color={product.isFavorite ? Colors.danger : Colors.textSecondary}
            />
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={{ padding: Spacing.md }}>
        <Text style={styles.productName} numberOfLines={1}>{product.name}</Text>
        {showFarmer && (product.farmName || product.farmerName) ? (
          <Text style={styles.productMeta} numberOfLines={1}>
            {product.farmName || product.farmerName}
            {product.locationName ? ` · ${product.locationName}` : ''}
          </Text>
        ) : null}
        <View style={styles.productFooter}>
          <Text style={styles.productPrice}>
            ETB {typeof price === 'number' ? price.toLocaleString() : price}
            <Text style={styles.productUnit}> /{unit}</Text>
          </Text>
          {product.stockQuantity != null || product.availableQuantity != null || product.availableStock != null ? (
            <Text style={styles.stockText}>
              {product.availableStock ?? product.stockQuantity ?? product.availableQuantity} left
            </Text>
          ) : null}
        </View>
        {onAddToCart ? (
          <TouchableOpacity
            style={{
              marginTop: Spacing.sm,
              paddingVertical: 7,
              borderRadius: Radius.md,
              backgroundColor: Colors.primary,
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'center',
              gap: 4,
            }}
            onPress={onAddToCart}
          >
            <Ionicons name="cart-outline" size={14} color="#fff" />
            <Text style={{ color: '#fff', fontSize: FontSize.xs, fontWeight: '700' }}>Add to Cart</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export function FarmerCard({
  farmer,
  onPress,
  onSave,
}: {
  farmer: FarmerSummary;
  onPress?: () => void;
  onSave?: () => void;
}) {
  const displayName = farmer.name || farmer.fullName || farmer.farmName || 'Farmer';
  const effectiveRating = farmer.averageRating ?? farmer.rating ?? null;
  const hasRatings = effectiveRating != null && effectiveRating > 0 && (farmer.reviewsCount ?? 1) > 0;
  return (
    <TouchableOpacity style={styles.farmerCard} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.farmerTop}>
        <Avatar uri={farmer.avatarUrl} name={displayName} size={48} />
        <View style={{ flex: 1, marginLeft: Spacing.md }}>
          <Text style={styles.farmerName} numberOfLines={1}>{displayName}</Text>
          {farmer.farmName && farmer.farmName !== displayName ? (
            <Text style={styles.productMeta} numberOfLines={1}>{farmer.farmName}</Text>
          ) : null}
          <View style={styles.ratingRow}>
            <Ionicons
              name="star"
              size={12}
              color={hasRatings ? Colors.gold : Colors.textMuted}
            />
            <Text style={styles.ratingText}>
              {hasRatings
                ? `${Number(effectiveRating).toFixed(1)}${farmer.reviewsCount != null ? ` (${farmer.reviewsCount})` : ''}`
                : 'No ratings yet'}
            </Text>
            {farmer.distanceDisplay || farmer.distanceKm != null ? (
              <Text style={styles.productMeta}> · {farmer.distanceDisplay || `${farmer.distanceKm} km`}</Text>
            ) : null}
          </View>
        </View>
        {onSave ? (
          <TouchableOpacity onPress={onSave} hitSlop={8}>
            <Ionicons
              name={farmer.isSaved ? 'heart' : 'heart-outline'}
              size={20}
              color={farmer.isSaved ? Colors.danger : Colors.textMuted}
            />
          </TouchableOpacity>
        ) : null}
      </View>
      {farmer.productsSummary ? (
        <Text style={[styles.productMeta, { marginTop: Spacing.sm }]} numberOfLines={2}>
          {farmer.productsSummary}
        </Text>
      ) : null}
      {farmer.priceRangeDisplay ? (
        <Text style={styles.priceRange}>{farmer.priceRangeDisplay}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

export function OrderCard({
  order,
  onPress,
  subtitle,
}: {
  order: Order;
  onPress?: () => void;
  subtitle?: string;
}) {
  const items = order.items || order.orderItems || [];
  const total = order.totalAmount ?? order.totalPrice ?? order.subtotal ?? 0;
  const itemSummary =
    items.length > 0
      ? items.map((i) => `${i.productName || i.name || 'Item'} ×${i.quantity ?? 1}`).join(', ')
      : order.productName
      ? `${order.productName}${order.quantity != null ? ` ×${order.quantity}` : ''}`
      : `${order.itemsCount ?? 0} item(s)`;
  return (
    <TouchableOpacity style={styles.orderCard} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.orderTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.orderId}>{order.orderNumber || `Order ${String(order.id).slice(0, 8)}`}</Text>
          <Text style={styles.productMeta}>
            {subtitle || order.buyerName || order.farmerName || ''}
            {order.createdAt ? ` · ${new Date(order.createdAt).toLocaleDateString()}` : ''}
          </Text>
        </View>
        <StatusBadge status={order.status} />
      </View>
      <View style={styles.orderBottom}>
        <Text style={styles.productMeta} numberOfLines={1}>
          {itemSummary}
        </Text>
        <Text style={styles.orderTotal}>ETB {Number(total).toLocaleString()}</Text>
      </View>
      {order.paymentStatus ? (
        <View style={{ marginTop: Spacing.xs }}>
          <StatusBadge status={order.paymentStatus} />
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

export function StatCard({
  label,
  value,
  icon,
  tint = Colors.primaryLight,
  sub,
}: {
  label: string;
  value: string | number;
  icon: keyof typeof Ionicons.glyphMap;
  tint?: string;
  sub?: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={18} color={Colors.primary} />
      </View>
      <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
      {sub ? <Text style={styles.statSub} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  productCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    width: 160,
  },
  productImageWrap: { position: 'relative' },
  productImage: { width: '100%', height: 120 },
  imageFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceAlt },
  favBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: Radius.full,
    padding: 6,
  },
  productName: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  productMeta: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  productFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm },
  productPrice: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.primary },
  productUnit: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textMuted },
  stockText: { fontSize: FontSize.xs, color: Colors.textMuted },
  farmerCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  farmerTop: { flexDirection: 'row', alignItems: 'center' },
  farmerName: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  ratingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  ratingText: { fontSize: FontSize.xs, color: Colors.textSecondary, marginLeft: 3 },
  priceRange: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: '700', marginTop: Spacing.sm },
  orderCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  orderTop: { flexDirection: 'row', alignItems: 'flex-start' },
  orderId: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  orderBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm },
  orderTotal: { fontSize: FontSize.md, fontWeight: '800', color: Colors.primary },
  statCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    alignItems: 'center',
  },
  statIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  statValue: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  statLabel: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2, textAlign: 'center' },
  statSub: { fontSize: 10, color: Colors.textMuted, marginTop: 1, textAlign: 'center' },
});

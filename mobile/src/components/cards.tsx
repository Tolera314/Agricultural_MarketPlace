import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { triggerLayoutTransition, useReducedMotion } from '../utils/motion';
import { optimizeCloudinaryUrl } from '../utils/cloudinaryUrl';
import { FarmerSummary, Order, ProductListing } from '../types';
import { AnimatedPressable } from './AnimatedPressable';
import { Avatar, StatusBadge } from './ui';

function formatMobileDistanceRange(distanceKm?: number | null, explicitRange?: string | null): string {
  if (explicitRange && /\d+\s*[–-]\s*\d+\s*km/i.test(explicitRange)) return explicitRange;
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return 'Regional';
  }
  if (distanceKm < 1) return '0–1 km';
  if (distanceKm < 2) return '1–2 km';
  if (distanceKm < 5) return '2–5 km';
  if (distanceKm < 10) return '5–10 km';
  if (distanceKm < 25) return '10–25 km';
  if (distanceKm < 50) return '25–50 km';
  if (distanceKm < 100) return '50–100 km';
  const bandStart = Math.floor(distanceKm / 50) * 50;
  return `${bandStart}–${bandStart + 50} km`;
}

function productImage(p: ProductListing): string | null {
  const imgs = p.images;
  let rawUrl: string | null = null;
  if (Array.isArray(imgs) && imgs.length > 0) {
    const first = imgs[0];
    rawUrl = typeof first === 'string' ? first : first?.url || null;
  } else {
    rawUrl = p.imageUrl || null;
  }
  return optimizeCloudinaryUrl(rawUrl, { width: 520, height: 360 });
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
  const theme = useThemeColors();
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const img = productImage(product);
  const price = product.pricePerUnit;
  const unit = product.unit || 'unit';
  const rangeText = formatMobileDistanceRange(product.distanceKm, product.distanceRangeDisplay);
  const locationLabel = product.originCity
    ? `${product.originCity} (${rangeText})`
    : product.locationName
    ? `${product.locationName} (${rangeText})`
    : rangeText;
  const formattedHarvest =
    product.harvestDate && !Number.isNaN(Date.parse(product.harvestDate))
      ? new Date(product.harvestDate).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        })
      : null;

  return (
    <AnimatedPressable
      style={[
        styles.productCard,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
      onPress={onPress}
    >
      <View style={styles.productImageWrap}>
        {img ? (
          <Image source={{ uri: img }} style={styles.productImage} contentFit="cover" />
        ) : (
          <View style={[styles.productImage, styles.imageFallback, { backgroundColor: theme.surfaceAlt }]}>
            <Ionicons name="leaf" size={28} color={theme.textMuted} />
          </View>
        )}
        {product.isFavorite !== undefined && onFavorite ? (
          <TouchableOpacity style={styles.favBtn} onPress={onFavorite} hitSlop={8}>
            <Ionicons
              name={product.isFavorite ? 'heart' : 'heart-outline'}
              size={18}
              color={product.isFavorite ? theme.danger : theme.textSecondary}
            />
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={{ padding: Spacing.md }}>
        <Text style={[styles.productName, { color: theme.text }]} numberOfLines={1}>{product.name}</Text>
        <View style={styles.productFooter}>
          <Text style={[styles.productPrice, { color: theme.primary }]}>
            ETB {typeof price === 'number' ? price.toLocaleString() : price}
            <Text style={[styles.productUnit, { color: theme.textMuted }]}> /{unit}</Text>
          </Text>
        </View>
        {onAddToCart ? (
          <TouchableOpacity
            style={{
              marginTop: Spacing.sm,
              paddingVertical: 7,
              borderRadius: Radius.md,
              backgroundColor: theme.primary,
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'center',
              gap: 4,
            }}
            onPress={onAddToCart}
          >
            <Ionicons name="cart-outline" size={14} color={theme.primaryOnDarkText} />
            <Text style={{ color: theme.primaryOnDarkText, fontSize: FontSize.xs, fontWeight: '700' }}>
              Add to Cart
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.expandToggle}
          onPress={() => {
            triggerLayoutTransition(reducedMotion);
            setExpanded((prev) => !prev);
          }}
          hitSlop={6}
        >
          <Text style={[styles.expandToggleText, { color: theme.primary }]}>
            {expanded ? 'Hide details' : 'Details'}
          </Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={13}
            color={theme.primary}
          />
        </TouchableOpacity>
        {expanded ? (
          <View style={[styles.expandedBox, { backgroundColor: theme.surfaceAlt }]}>
            <Text style={[styles.expandedLine, { color: theme.textSecondary }]} numberOfLines={1}>
              Location: {locationLabel}
            </Text>
            {product.stockQuantity != null || product.availableQuantity != null || product.availableStock != null ? (
              <Text style={[styles.expandedLine, { color: theme.textSecondary }]}>
                Stock: {product.availableStock ?? product.stockQuantity ?? product.availableQuantity} {unit}
              </Text>
            ) : null}
            {(showFarmer || product.farmName || product.farmerName) ? (
              <Text style={[styles.expandedLine, { color: theme.textSecondary }]} numberOfLines={1}>
                Farm: {product.farmName || product.farmerName}
              </Text>
            ) : null}
            {product.qualityGrade ? (
              <Text style={[styles.expandedLine, { color: theme.textSecondary }]}>Grade: {product.qualityGrade}</Text>
            ) : null}
            {formattedHarvest ? (
              <Text style={[styles.expandedLine, { color: theme.textSecondary }]}>Harvested: {formattedHarvest}</Text>
            ) : null}
            {product.minOrderQty != null && product.minOrderQty > 0 ? (
              <Text style={[styles.expandedLine, { color: theme.textSecondary }]}>Min order: {product.minOrderQty} {unit}</Text>
            ) : null}
            {product.description ? (
              <Text style={[styles.expandedLine, { color: theme.textSecondary }]} numberOfLines={2}>{product.description}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </AnimatedPressable>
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
  const theme = useThemeColors();
  const displayName = farmer.name || farmer.fullName || farmer.farmName || 'Farmer';
  const effectiveRating = farmer.averageRating ?? farmer.rating ?? null;
  const hasRatings = effectiveRating != null && effectiveRating > 0 && (farmer.reviewsCount ?? 1) > 0;
  return (
    <AnimatedPressable
      style={[
        styles.farmerCard,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
      onPress={onPress}
    >
      <View style={styles.farmerTop}>
        <Avatar uri={farmer.avatarUrl} name={displayName} size={48} />
        <View style={{ flex: 1, marginLeft: Spacing.md }}>
          <Text style={[styles.farmerName, { color: theme.text }]} numberOfLines={1}>{displayName}</Text>
          {farmer.farmName && farmer.farmName !== displayName ? (
            <Text style={[styles.productMeta, { color: theme.textSecondary }]} numberOfLines={1}>{farmer.farmName}</Text>
          ) : null}
          <View style={styles.ratingRow}>
            <Ionicons
              name="star"
              size={12}
              color={hasRatings ? Colors.gold : theme.textMuted}
            />
            <Text style={[styles.ratingText, { color: theme.textSecondary }]}>
              {hasRatings
                ? `${Number(effectiveRating).toFixed(1)}${farmer.reviewsCount != null ? ` (${farmer.reviewsCount})` : ''}`
                : 'No ratings yet'}
            </Text>
            {farmer.distanceRangeDisplay || farmer.distanceKm != null || farmer.distanceDisplay ? (
              <Text style={[styles.productMeta, { color: theme.textSecondary }]}>
                {' '}
                · {formatMobileDistanceRange(farmer.distanceKm, farmer.distanceRangeDisplay)}
              </Text>
            ) : null}
          </View>
        </View>
        {onSave ? (
          <TouchableOpacity onPress={onSave} hitSlop={8}>
            <Ionicons
              name={farmer.isSaved ? 'heart' : 'heart-outline'}
              size={20}
              color={farmer.isSaved ? theme.danger : theme.textMuted}
            />
          </TouchableOpacity>
        ) : null}
      </View>
      {farmer.productsSummary ? (
        <Text style={[styles.productMeta, { marginTop: Spacing.sm, color: theme.textSecondary }]} numberOfLines={2}>
          {farmer.productsSummary}
        </Text>
      ) : null}
      {farmer.priceRangeDisplay ? (
        <Text style={[styles.priceRange, { color: theme.primary }]}>{farmer.priceRangeDisplay}</Text>
      ) : null}
    </AnimatedPressable>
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
  const theme = useThemeColors();
  const items = order.items || order.orderItems || [];
  const total = order.totalAmount ?? order.totalPrice ?? order.subtotal ?? 0;
  const childCount =
    order.isParentOrder && Array.isArray(order.childOrders) ? order.childOrders.length : 0;
  const itemSummary =
    items.length > 0
      ? items.map((i) => `${i.productName || i.name || 'Item'} ×${i.quantity ?? 1}`).join(', ')
      : order.productName
      ? `${order.productName}${order.quantity != null ? ` ×${order.quantity}` : ''}`
      : `${order.itemsCount ?? 0} item(s)`;
  return (
    <AnimatedPressable
      style={[
        styles.orderCard,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
      onPress={onPress}
    >
      <View style={styles.orderTop}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.orderId, { color: theme.text }]}>
            {order.orderNumber || `Order ${String(order.id).slice(0, 8)}`}
            {childCount > 1 ? ` · ${childCount} Farms` : ''}
          </Text>
          <Text style={[styles.productMeta, { color: theme.textSecondary }]}>
            {subtitle || order.buyerName || order.farmerName || ''}
            {order.createdAt ? ` · ${new Date(order.createdAt).toLocaleDateString()}` : ''}
          </Text>
        </View>
        <StatusBadge status={order.status} />
      </View>
      <View style={styles.orderBottom}>
        <Text style={[styles.productMeta, { color: theme.textSecondary }]} numberOfLines={1}>
          {itemSummary}
        </Text>
        <Text style={[styles.orderTotal, { color: theme.primary }]}>
          ETB {Number(total).toLocaleString()}
        </Text>
      </View>
      {order.paymentStatus ? (
        <View style={{ marginTop: Spacing.xs }}>
          <StatusBadge status={order.paymentStatus} />
        </View>
      ) : null}
    </AnimatedPressable>
  );
}

export function StatCard({
  label,
  value,
  icon,
  tint,
  sub,
}: {
  label: string;
  value: string | number;
  icon: keyof typeof Ionicons.glyphMap;
  tint?: string;
  sub?: string;
}) {
  const theme = useThemeColors();
  return (
    <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.statIcon, { backgroundColor: tint ?? theme.primaryTint }]}>
        <Ionicons name={icon} size={18} color={theme.primary} />
      </View>
      <Text style={[styles.statValue, { color: theme.text }]} numberOfLines={1}>{value}</Text>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]} numberOfLines={1}>{label}</Text>
      {sub ? <Text style={[styles.statSub, { color: theme.textMuted }]} numberOfLines={1}>{sub}</Text> : null}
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
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingVertical: 3,
  },
  expandToggleText: { fontSize: 11, fontWeight: '700', color: Colors.primary },
  expandedBox: {
    marginTop: 4,
    padding: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceAlt,
    gap: 2,
  },
  expandedLine: { fontSize: 10, color: Colors.textSecondary },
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

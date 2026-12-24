import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, formatAddress } from '../../utils/format';
import { Card, EmptyState, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { Colors, FontSize, Spacing } from '../../constants/theme';

interface FarmerDelivery {
  id: string;
  orderId?: string;
  orderNumber?: string;
  product?: string;
  quantity?: string;
  courierName?: string;
  courierPhone?: string | null;
  vehicle?: string;
  origin?: string;
  destination?: string;
  status?: string;
  eta?: string;
  trackingActive?: boolean;
}

function DeliveryCard({ item }: { item: FarmerDelivery }) {
  return (
    <Card>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.orderNumber}>{item.orderNumber || `Delivery ${item.id.slice(0, 8)}`}</Text>
          <Text style={styles.product}>{item.product || 'Farm produce'}</Text>
        </View>
        <StatusBadge status={item.status} />
      </View>

      <View style={styles.routeRow}>
        <Ionicons name="location" size={14} color={Colors.primary} />
        <Text style={styles.routeText} numberOfLines={1}>
          {formatAddress(item.origin) || 'Farm Gate'}
        </Text>
      </View>
      <View style={styles.routeRow}>
        <Ionicons name="navigate" size={14} color={Colors.danger} />
        <Text style={styles.routeText} numberOfLines={1}>
          {formatAddress(item.destination) || 'Customer'}
        </Text>
      </View>

      <View style={styles.metaRow}>
        {item.courierName ? (
          <Text style={styles.meta}>
            <Text style={styles.metaLabel}>Courier: </Text>
            {item.courierName}
            {item.courierPhone ? ` · ${item.courierPhone}` : ''}
          </Text>
        ) : null}
        {item.vehicle ? (
          <Text style={styles.meta}>
            <Text style={styles.metaLabel}>Vehicle: </Text>
            {item.vehicle}
          </Text>
        ) : null}
        {item.quantity ? (
          <Text style={styles.meta}>
            <Text style={styles.metaLabel}>Qty: </Text>
            {item.quantity}
          </Text>
        ) : null}
      </View>

      {item.eta ? <Text style={styles.eta}>{item.eta}</Text> : null}
    </Card>
  );
}

export default function FarmerDeliveriesScreen() {
  const fetchDeliveries = useCallback(async (): Promise<FarmerDelivery[]> => {
    const res = await farmerApi.deliveries();
    return extractList<FarmerDelivery>(res, 'deliveries', 'data', 'items');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchDeliveries,
    'Failed to load deliveries.'
  );
  const items = data ?? [];

  if (loading && !data) return <LoadingView label="Loading deliveries…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={items}
      keyExtractor={(d) => d.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
      ListHeaderComponent={
        <ScreenHeader
          title="Deliveries"
          subtitle="Courier assignments and live delivery status for your orders"
        />
      }
      ListEmptyComponent={
        <EmptyState
          icon="bicycle-outline"
          title="No deliveries yet"
          subtitle="When buyers order your produce, courier delivery details will appear here."
        />
      }
      renderItem={({ item }) => <DeliveryCard item={item} />}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md, flexGrow: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginBottom: Spacing.sm },
  orderNumber: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.text },
  product: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  routeText: { fontSize: FontSize.xs, color: Colors.text, flex: 1 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.sm },
  meta: { fontSize: FontSize.xs, color: Colors.textMuted },
  metaLabel: { fontWeight: '700', color: Colors.text },
  eta: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: '700', marginTop: Spacing.sm },
});

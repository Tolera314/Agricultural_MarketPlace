import React, { useCallback, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { DeliveryStatusUpdateExtra, workerApi } from '../../services/workerApi';
import { useDriverLocationTracker } from '../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage } from '../../utils/format';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { LocationStatusBadge } from '../../components/map/LocationStatusBadge';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { CorridorBatch, DeliveryJob, DeliveryStatusFilter } from '../../types';

const NEXT_STATUS: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: 'HEADING_TO_PICKUP', label: 'Head to Pickup' }],
  HEADING_TO_PICKUP: [{ status: 'PICKED_UP', label: 'Picked Up' }],
  PICKED_UP: [{ status: 'EN_ROUTE', label: 'Start Delivery' }],
  EN_ROUTE: [{ status: 'OPEN_COMPLETE', label: 'Complete Delivery' }],
};

const FILTERS: DeliveryStatusFilter[] = [
  'ALL',
  'ASSIGNED',
  'HEADING_TO_PICKUP',
  'PICKED_UP',
  'EN_ROUTE',
  'DELIVERED',
];

interface DeliveriesPayload {
  items: DeliveryJob[];
  batches: CorridorBatch[];
}

export default function DriverDeliveriesScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<DeliveryStatusFilter>('ALL');
  const [acting, setActing] = useState<string | null>(null);
  const tracker = useDriverLocationTracker({ enabled: false });

  const fetchDeliveries = useCallback(async (): Promise<DeliveriesPayload> => {
    const [d, b] = await Promise.all([
      workerApi.deliveries(),
      workerApi.corridorBatches().catch(() => null),
    ]);
    return {
      items: extractList<DeliveryJob>(d, 'deliveries', 'jobs'),
      batches: extractList<CorridorBatch>(b, 'batches'),
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchDeliveries,
    'Failed to load deliveries.'
  );
  const items = data?.items ?? [];
  const batches = data?.batches ?? [];

  if (loading && !data) return <LoadingView label="Loading deliveries…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const filtered =
    filter === 'ALL' ? items : items.filter((d) => String(d.status).toUpperCase() === filter);

  const shareLocation = async () => {
    try {
      const loc = await tracker.captureAndSendNow();
      Alert.alert(
        'Location Synced',
        `Live GPS sent to dispatch (${loc.coords.latitude.toFixed(5)}, ${loc.coords.longitude.toFixed(5)}).`
      );
    } catch (e: unknown) {
      Alert.alert('Location error', getErrorMessage(e, 'Could not sync your position.'));
    }
  };

  const setStatus = (job: DeliveryJob, status: string, label: string) => {
    Alert.alert(label, `Update delivery ${job.orderNumber || job.id} to ${status.replace(/_/g, ' ')}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: label,
        onPress: async () => {
          setActing(job.id);
          try {
            const extra: DeliveryStatusUpdateExtra = {};
            if (['EN_ROUTE', 'PICKED_UP'].includes(status)) {
              const { status: perm } = await Location.getForegroundPermissionsAsync();
              if (perm === 'granted') {
                try {
                  const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
                  extra.latitude = loc.coords.latitude;
                  extra.longitude = loc.coords.longitude;
                } catch {}
              }
            }
            await workerApi.updateDeliveryStatus(job.id, status, extra);
            reload();
          } catch (e: unknown) {
            Alert.alert('Update failed', getErrorMessage(e, 'Could not update status.'));
          } finally {
            setActing(null);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title="Deliveries"
          right={
            <TouchableOpacity style={styles.locBtn} onPress={shareLocation}>
              <Ionicons name="navigate" size={16} color={Colors.primary} />
              <Text style={styles.locText}>{tracker.isStreaming ? 'Streaming' : 'Sync GPS'}</Text>
            </TouchableOpacity>
          }
        />
        <View style={{ marginBottom: Spacing.sm }}>
          <LocationStatusBadge
            freshness={tracker.isOffline ? 'OFFLINE' : tracker.lastSentAt ? 'LIVE' : 'UNAVAILABLE'}
            accuracyMeters={tracker.lastAccuracy}
            recordedAt={tracker.lastSentAt}
            queuedCount={tracker.queuedCount}
            compact
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => (
            <TouchableOpacity key={f} style={[styles.chip, filter === f && styles.chipActive]} onPress={() => setFilter(f)}>
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f.replace(/_/g, ' ')}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
        ListHeaderComponent={
          batches.length > 0 ? (
            <View style={styles.batchBox} key="batches">
              <Text style={styles.batchTitle}>Corridor Batches ({batches.length})</Text>
              <Text style={styles.batchSub}>Grouped nearby deliveries — accept to claim the whole batch.</Text>
              {batches.slice(0, 2).map((b, i) => (
                <View key={b.id || `batch-${i}`} style={styles.batchRow}>
                  <Text style={styles.batchName}>{b.name || `Batch ${i + 1}`} · {b.jobIds?.length ?? b.stops ?? '?'} stops</Text>
                  <Button
                    title="Accept"
                    variant="secondary"
                    onPress={async () => {
                      try {
                        await workerApi.acceptCorridorBatch(b.jobIds || []);
                        reload();
                      } catch (e: unknown) {
                        Alert.alert('Error', getErrorMessage(e, 'Accept failed.'));
                      }
                    }}
                    style={{ paddingVertical: 6, paddingHorizontal: Spacing.md }}
                  />
                </View>
              ))}
            </View>
          ) : undefined
        }
        ListEmptyComponent={<EmptyState icon="bicycle-outline" title="No deliveries" subtitle="Assigned jobs will appear here." />}
        renderItem={({ item }) => {
          const drop = item.dropoffAddress || item.deliveryAddress || item.dropoff;
          const pick = item.pickupAddress || item.pickup;
          const nextActions = NEXT_STATUS[String(item.status).toUpperCase()] || [];
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => router.push({ pathname: '/shared/delivery/[id]', params: { id: item.id } })}
              activeOpacity={0.85}
            >
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.product || item.orderNumber || `Delivery ${String(item.id).slice(0, 8)}`}</Text>
                  <Text style={styles.cardSub}>{item.recipientName || item.buyerName || item.customerName || 'Recipient'}</Text>
                </View>
                <StatusBadge status={item.status} />
              </View>
              <View style={styles.addrRow}>
                <Ionicons name="cube-outline" size={13} color={Colors.textMuted} />
                <Text style={styles.addrText} numberOfLines={1}>{formatAddress(pick)}</Text>
              </View>
              <View style={styles.addrRow}>
                <Ionicons name="flag-outline" size={13} color={Colors.primary} />
                <Text style={[styles.addrText, { color: Colors.text }]} numberOfLines={1}>{formatAddress(drop)}</Text>
              </View>
              <View style={styles.metaRow}>
                {item.codAmount != null || item.totalAmount != null ? (
                  <Text style={styles.cod}>COD ETB {Number(item.codAmount ?? item.totalAmount ?? 0).toLocaleString()}</Text>
                ) : null}
                {item.distanceKm != null ? <Text style={styles.dist}>{item.distanceKm} km</Text> : null}
              </View>
              {nextActions.length > 0 && (
                <View style={styles.actionsRow}>
                  {nextActions.map((a) => (
                    <Button
                      key={a.status}
                      title={acting === item.id ? 'Updating…' : a.label}
                      variant={a.status === 'OPEN_COMPLETE' ? 'primary' : 'secondary'}
                      loading={acting === item.id}
                      onPress={() =>
                        a.status === 'OPEN_COMPLETE'
                          ? router.push({ pathname: '/shared/delivery/[id]', params: { id: item.id } })
                          : setStatus(item, a.status, a.label)
                      }
                      style={styles.actionBtn}
                    />
                  ))}
                  <Button
                    title="Details"
                    variant="outline"
                    onPress={() => router.push({ pathname: '/shared/delivery/[id]', params: { id: item.id } })}
                    style={styles.actionBtn}
                  />
                </View>
              )}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  locBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.md, paddingVertical: 8, borderRadius: Radius.full, backgroundColor: Colors.primaryLight },
  locText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  chips: { gap: Spacing.sm, paddingBottom: Spacing.md },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  chipTextActive: { color: '#fff' },
  batchBox: { backgroundColor: Colors.infoBg, borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md },
  batchTitle: { fontSize: FontSize.md, fontWeight: '800', color: '#1E40AF' },
  batchSub: { fontSize: FontSize.xs, color: '#1E40AF', opacity: 0.8, marginTop: 2, marginBottom: Spacing.sm },
  batchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  batchName: { fontSize: FontSize.sm, fontWeight: '700', color: '#1E40AF', flex: 1 },
  card: { backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.lg, marginBottom: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start' },
  cardTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  cardSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.xs },
  addrText: { fontSize: FontSize.xs, color: Colors.textSecondary, flex: 1 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm },
  cod: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  dist: { fontSize: FontSize.xs, color: Colors.textMuted },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  actionBtn: { flex: 1, paddingVertical: 8 },
});

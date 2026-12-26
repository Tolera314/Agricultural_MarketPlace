import React, { useCallback, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { DeliveryStatusUpdateExtra, workerApi } from '../../services/workerApi';
import { useDriverLocationTracker } from '../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage } from '../../utils/format';
import { executeOrQueueOffline } from '../../utils/offlineDispatch';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { OfflineQueueBanner } from '../../components/driver/OfflineQueueBanner';
import { LocationStatusBadge } from '../../components/map/LocationStatusBadge';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { CorridorBatch, DeliveryJob, DeliveryStatusFilter } from '../../types';

const NEXT_STATUS: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: 'HEADING_TO_PICKUP', label: 'Head to Pickup' }],
  HEADING_TO_PICKUP: [{ status: 'OPEN_HANDOVER', label: 'Pickup Checklist' }],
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
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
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
      showToast(
        `GPS synced (${loc.coords.latitude.toFixed(4)}, ${loc.coords.longitude.toFixed(4)}).`,
        'success'
      );
    } catch (e: unknown) {
      Alert.alert('Location error', getErrorMessage(e, 'Could not sync your position.'));
    }
  };

  const setStatus = (job: DeliveryJob, status: string, label: string) => {
    Alert.alert(label, `Update delivery ${job.orderNumber || String(job.id).slice(0, 8)} to ${status.replace(/_/g, ' ')}?`, [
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
            const outcome = await executeOrQueueOffline({
              userId: user?.id,
              actionType: 'DELIVERY_STATUS',
              endpoint: `/api/worker/deliveries/${encodeURIComponent(job.id)}/status`,
              method: 'PATCH',
              payload: { status, ...extra },
              label: `${label} (${job.product || String(job.id).slice(0, 8)})`,
              execute: () => workerApi.updateDeliveryStatus(job.id, status, extra),
            });
            if (outcome.mode === 'queued') {
              showToast(`Offline — "${label}" queued for sync.`, 'warning');
            } else {
              showToast(`Updated to ${status.replace(/_/g, ' ')}.`, 'success');
              reload();
            }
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
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title="Deliveries"
          right={
            <TouchableOpacity
              style={[styles.locBtn, { backgroundColor: theme.primaryTint }]}
              onPress={() => void shareLocation()}
            >
              <Ionicons name="navigate" size={16} color={theme.primary} />
              <Text style={[styles.locText, { color: theme.primary }]}>
                {tracker.isStreaming ? 'Streaming' : 'Sync GPS'}
              </Text>
            </TouchableOpacity>
          }
        />

        <AnimatedPressable
          onPress={() => router.push('/(driver)/intercity')}
          style={[
            styles.intercityStrip,
            { backgroundColor: theme.primaryTint, borderColor: theme.primary },
          ]}
        >
          <View style={[styles.intercityIcon, { backgroundColor: theme.primary }]}>
            <Ionicons name="bus-outline" size={18} color={theme.primaryOnDarkText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.intercityTitle, { color: theme.text }]}>
              Inter-City Bulk Freight Hub
            </Text>
            <Text style={[styles.intercitySub, { color: theme.textSecondary }]}>
              Claim highway truck loads, farm gate pickups &amp; settlements
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.primary} />
        </AnimatedPressable>

        <View style={{ marginBottom: Spacing.sm }}>
          <LocationStatusBadge
            freshness={tracker.isOffline ? 'OFFLINE' : tracker.lastSentAt ? 'LIVE' : 'UNAVAILABLE'}
            accuracyMeters={tracker.lastAccuracy}
            recordedAt={tracker.lastSentAt}
            queuedCount={tracker.queuedCount}
            compact
          />
        </View>

        <OfflineQueueBanner onFlushed={reload} />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <TouchableOpacity
                key={f}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
                onPress={() => setFilter(f)}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? theme.primaryOnDarkText : theme.textSecondary },
                  ]}
                >
                  {f.replace(/_/g, ' ')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 100 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
        ListHeaderComponent={
          batches.length > 0 ? (
            <View
              style={[styles.batchBox, { backgroundColor: theme.infoBg }]}
              key="batches"
            >
              <Text style={[styles.batchTitle, { color: theme.info }]}>
                Corridor Batches ({batches.length})
              </Text>
              <Text style={[styles.batchSub, { color: theme.info }]}>
                Grouped nearby deliveries — accept to claim the whole batch.
              </Text>
              {batches.slice(0, 2).map((b, i) => {
                const jobIds = Array.isArray(b.jobIds) ? b.jobIds.filter(Boolean) : [];
                return (
                  <View key={b.id || `batch-${i}`} style={styles.batchRow}>
                    <Text style={[styles.batchName, { color: theme.info }]}>
                      {b.name || `Batch ${i + 1}`} · {jobIds.length || b.stops || '?'} stops
                    </Text>
                    <Button
                      title="Accept"
                      variant="secondary"
                      disabled={jobIds.length === 0}
                      onPress={async () => {
                        if (jobIds.length === 0) return;
                        try {
                          await workerApi.acceptCorridorBatch(jobIds);
                          showToast('Corridor batch accepted!', 'success');
                          reload();
                        } catch (e: unknown) {
                          Alert.alert('Error', getErrorMessage(e, 'Accept failed.'));
                        }
                      }}
                      style={{ paddingVertical: 6, paddingHorizontal: Spacing.md }}
                    />
                  </View>
                );
              })}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            icon="bicycle-outline"
            title="No local deliveries"
            subtitle="Assigned deliveries appear here. Use the Inter-City Hub above for corridor freight."
          />
        }
        renderItem={({ item }) => {
          const drop = item.dropoffAddress || item.deliveryAddress || item.dropoff;
          const pick = item.pickupAddress || item.pickup;
          const nextActions = NEXT_STATUS[String(item.status).toUpperCase()] || [];
          return (
            <AnimatedPressable
              style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => router.push({ pathname: '/shared/delivery/[id]', params: { id: item.id } })}
            >
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    {item.product || item.orderNumber || `Delivery ${String(item.id).slice(0, 8)}`}
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                    {item.recipientName || item.buyerName || item.customerName || 'Recipient'}
                  </Text>
                </View>
                <StatusBadge status={item.status} />
              </View>
              <View style={styles.addrRow}>
                <Ionicons name="cube-outline" size={13} color={theme.textMuted} />
                <Text style={[styles.addrText, { color: theme.textSecondary }]} numberOfLines={1}>
                  {formatAddress(pick)}
                </Text>
              </View>
              <View style={styles.addrRow}>
                <Ionicons name="flag-outline" size={13} color={theme.primary} />
                <Text style={[styles.addrText, { color: theme.text }]} numberOfLines={1}>
                  {formatAddress(drop)}
                </Text>
              </View>
              <View style={styles.metaRow}>
                {item.codAmount != null || item.totalAmount != null ? (
                  <Text style={[styles.cod, { color: theme.primary }]}>
                    COD ETB {Number(item.codAmount ?? item.totalAmount ?? 0).toLocaleString()}
                  </Text>
                ) : null}
                {item.distanceKm != null ? (
                  <Text style={[styles.dist, { color: theme.textMuted }]}>{item.distanceKm} km</Text>
                ) : null}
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
                        a.status === 'OPEN_COMPLETE' || a.status === 'OPEN_HANDOVER'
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
            </AnimatedPressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  locBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  locText: { fontSize: FontSize.xs, fontWeight: '700' },
  intercityStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  intercityIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intercityTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  intercitySub: { fontSize: 11, marginTop: 1 },
  chips: { gap: Spacing.sm, paddingBottom: Spacing.md },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full, borderWidth: 1 },
  chipText: { fontSize: FontSize.xs, fontWeight: '700' },
  batchBox: { borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md },
  batchTitle: { fontSize: FontSize.md, fontWeight: '800' },
  batchSub: { fontSize: FontSize.xs, opacity: 0.85, marginTop: 2, marginBottom: Spacing.sm },
  batchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  batchName: { fontSize: FontSize.sm, fontWeight: '700', flex: 1 },
  card: { borderRadius: Radius.xl, borderWidth: 1, padding: Spacing.lg, marginBottom: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 6 },
  cardTitle: { fontSize: FontSize.md, fontWeight: '800' },
  cardSub: { fontSize: FontSize.xs, marginTop: 2 },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  addrText: { flex: 1, fontSize: FontSize.xs },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm },
  cod: { fontSize: FontSize.xs, fontWeight: '800' },
  dist: { fontSize: FontSize.xs, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  actionBtn: { flex: 1, paddingVertical: 10 },
});

import React, { useCallback } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/workerApi';
import { useDriverLocationTracker } from '../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { StatCard } from '../../components/cards';
import { LiveTrackingMap } from '../../components/map/LiveTrackingMap';
import { LocationStatusBadge } from '../../components/map/LocationStatusBadge';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { DeliveryJob, DeliveryOffer, WorkerDashboard } from '../../types';

interface DriverHomeData {
  dash: WorkerDashboard | null;
  active: DeliveryJob | null;
  offers: DeliveryOffer[];
}

export default function DriverDashboardScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const fetchDriverHome = useCallback(async (): Promise<DriverHomeData> => {
    const [d, a, o] = await Promise.all([
      workerApi.dashboard().catch(() => null),
      workerApi.activeDelivery().catch(() => null),
      workerApi.offers().catch(() => null),
    ]);
    const dash = unwrapResponse<WorkerDashboard>(d);
    const activePayload = unwrapResponse<DeliveryJob | { delivery?: DeliveryJob; job?: DeliveryJob } | null>(a);
    let activeJob: DeliveryJob | null = dash?.activeJob ?? null;
    if (activePayload) {
      if ('delivery' in activePayload && activePayload.delivery) activeJob = activePayload.delivery;
      else if ('job' in activePayload && activePayload.job) activeJob = activePayload.job;
      else if ('id' in activePayload) activeJob = activePayload as DeliveryJob;
    }
    return {
      dash,
      active: activeJob,
      offers: extractList<DeliveryOffer>(o, 'offers'),
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchDriverHome,
    'Failed to load dashboard.'
  );

  const metrics = data?.dash?.metrics;
  const active = data?.active ?? null;
  const offers = data?.offers ?? [];
  const activeStatus = String(active?.status || '').toUpperCase();
  const tracker = useDriverLocationTracker({
    enabled: Boolean(active?.id && ['HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'].includes(activeStatus)),
    deliveryJobId: active?.id,
  });

  if (loading && !data) return <LoadingView label="Loading deliveries…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const act = async (fn: () => Promise<unknown>, label: string) => {
    try {
      await fn();
      reload();
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, `${label} failed.`));
    }
  };

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={[] as DeliveryOffer[]}
      renderItem={() => null}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
      ListHeaderComponent={
        <>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.greeting}>Hi, {user?.fullName?.split(' ')[0] || 'Driver'}</Text>
              <Text style={styles.sub}>Delivery operations</Text>
            </View>
            <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/shared/notifications')}>
              <Ionicons name="notifications-outline" size={20} color={Colors.text} />
            </TouchableOpacity>
          </View>

          <ScreenHeader title="Today's Work" />
          <View style={styles.statsGrid}>
            <StatCard label="Active" value={active ? 1 : 0} icon="navigate" />
            <StatCard label="Offers" value={metrics?.availableOrders ?? offers.length} icon="time" tint="#FEF3C7" />
            <StatCard label="Completed" value={metrics?.completedToday ?? 0} icon="checkmark-done" tint="#DCFCE7" />
            <StatCard label="Today ETB" value={`ETB ${Number(metrics?.todayEarnings ?? 0).toLocaleString()}`} icon="cash" tint="#DBEAFE" />
          </View>

          {active ? (
            <View style={styles.activeCard}>
              <View style={styles.activeTop}>
                <Ionicons name="bicycle" size={22} color="#fff" />
                <View style={{ flex: 1, marginLeft: Spacing.md }}>
                  <Text style={styles.activeTitle}>Active Delivery</Text>
                  <Text style={styles.activeSub}>
                    {active.product || active.orderNumber || active.id} · {active.buyerName || active.recipientName || active.customerName || 'Customer'}
                  </Text>
                </View>
                <Text style={styles.activeStatus}>{String(active.status || '').replace(/_/g, ' ')}</Text>
              </View>
              <View style={styles.activeActions}>
                <TouchableOpacity
                  style={styles.activeBtn}
                  onPress={() => router.push({ pathname: '/shared/delivery/[id]', params: { id: active.id } })}
                >
                  <Text style={styles.activeBtnText}>View Details & Route</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.noActive}>
              <Ionicons name="bicycle-outline" size={30} color={Colors.textMuted} />
              <Text style={styles.noActiveText}>No active delivery right now.</Text>
            </View>
          )}

          {active ? (
            <View style={{ marginBottom: Spacing.md }}>
              <View style={{ marginBottom: Spacing.xs }}>
                <LocationStatusBadge
                  freshness={tracker.isOffline ? 'OFFLINE' : tracker.isStreaming ? 'LIVE' : 'REVOKED'}
                  accuracyMeters={tracker.lastAccuracy}
                  recordedAt={tracker.lastSentAt}
                  queuedCount={tracker.queuedCount}
                  backgroundActive={tracker.backgroundEnabled}
                />
              </View>
              <LiveTrackingMap deliveryId={active.id} orderId={active.orderId} height={200} />
            </View>
          ) : null}

          {offers.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>New Offers ({offers.length})</Text>
              {offers.slice(0, 3).map((o) => (
                <View key={o.offerId || o.jobId} style={styles.offerCard}>
                  <Text style={styles.offerTitle}>{o.product || `Job ${String(o.jobId).slice(0, 8)}`}</Text>
                  <Text style={styles.offerSub}>
                    {o.buyerName || 'Customer'}
                    {o.distanceKm != null ? ` · ${o.distanceKm} km away` : ''}
                    {o.deliveryFee != null ? ` · ETB ${Number(o.deliveryFee).toLocaleString()}` : ''}
                  </Text>
                  <View style={styles.offerActions}>
                    <TouchableOpacity style={styles.acceptBtn} onPress={() => act(() => workerApi.acceptOffer(o.offerId), 'Accept')}>
                      <Text style={styles.acceptText}>Accept</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.rejectBtn} onPress={() => act(() => workerApi.rejectOffer(o.offerId), 'Reject')}>
                      <Text style={styles.rejectText}>Reject</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          )}

          <TouchableOpacity style={styles.corridorBtn} onPress={() => router.push('/(driver)/deliveries')}>
            <Ionicons name="layers-outline" size={16} color={Colors.primary} />
            <Text style={styles.corridorText}>View all deliveries & corridor batches</Text>
          </TouchableOpacity>
          <View style={{ height: 100 }} />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  greeting: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary },
  iconBtn: { width: 40, height: 40, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  activeCard: { backgroundColor: Colors.primary, borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md },
  activeTop: { flexDirection: 'row', alignItems: 'center' },
  activeTitle: { color: '#fff', fontWeight: '800', fontSize: FontSize.md },
  activeSub: { color: '#D1FAE5', fontSize: FontSize.xs, marginTop: 2 },
  activeStatus: { color: '#fff', fontWeight: '700', fontSize: FontSize.xs, backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.full },
  activeActions: { marginTop: Spacing.md },
  activeBtn: { backgroundColor: '#fff', borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  activeBtnText: { color: Colors.primary, fontWeight: '800', fontSize: FontSize.sm },
  noActive: { backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.xl, alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md },
  noActiveText: { fontSize: FontSize.sm, color: Colors.textSecondary },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  offerCard: { backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.lg, marginBottom: Spacing.sm },
  offerTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  offerSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  offerActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  acceptBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  acceptText: { color: '#fff', fontWeight: '800', fontSize: FontSize.sm },
  rejectBtn: { flex: 1, borderWidth: 1, borderColor: Colors.danger, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  rejectText: { color: Colors.danger, fontWeight: '800', fontSize: FontSize.sm },
  corridorBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, marginTop: Spacing.sm },
  corridorText: { color: Colors.primary, fontWeight: '700', fontSize: FontSize.sm },
});

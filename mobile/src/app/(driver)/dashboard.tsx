import React, { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/workerApi';
import { useDriverLocationTracker } from '../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Card, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { StatCard } from '../../components/cards';
import { LiveTrackingMap } from '../../components/map/LiveTrackingMap';
import { LocationStatusBadge } from '../../components/map/LocationStatusBadge';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import {
  DeliveryJob,
  DeliveryOffer,
  Notification,
  WorkerDashboard,
  WorkerRecentActivity,
} from '../../types';

interface DriverHomeData {
  dash: WorkerDashboard | null;
  active: DeliveryJob | null;
  offers: DeliveryOffer[];
  unreadNotifs: number;
}

const ACTIVE_STATUSES = ['HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE', 'ASSIGNED'];

function activityTitle(status?: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'DELIVERED') return 'Delivery completed';
  return `Delivery ${s.replace(/_/g, ' ').toLowerCase() || 'update'}`;
}

export default function DriverDashboardScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [availabilityBusy, setAvailabilityBusy] = useState(false);

  const fetchDriverHome = useCallback(async (): Promise<DriverHomeData> => {
    const [d, a, o, n] = await Promise.all([
      workerApi.dashboard().catch(() => null),
      workerApi.activeDelivery().catch(() => null),
      workerApi.offers().catch(() => null),
      workerApi.notifications().catch(() => null),
    ]);
    const dash = unwrapResponse<WorkerDashboard>(d);
    const activePayload = unwrapResponse<DeliveryJob | { delivery?: DeliveryJob; job?: DeliveryJob } | null>(a);
    let activeJob: DeliveryJob | null = dash?.activeJob ?? null;
    if (activePayload) {
      if ('delivery' in activePayload && activePayload.delivery) activeJob = activePayload.delivery;
      else if ('job' in activePayload && activePayload.job) activeJob = activePayload.job;
      else if ('id' in activePayload) activeJob = activePayload as DeliveryJob;
    }
    const notifs = extractList<Notification>(n, 'notifications', 'items');
    return {
      dash,
      active: activeJob,
      offers: extractList<DeliveryOffer>(o, 'offers'),
      unreadNotifs: notifs.filter((x) => !x.isRead && !x.readAt).length,
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchDriverHome,
    'Failed to load dashboard.'
  );

  const metrics = data?.dash?.metrics;
  const profile = data?.dash?.profile;
  const active = data?.active ?? null;
  const offers = data?.offers ?? [];
  const activeStatus = String(active?.status || '').toUpperCase();
  const tracker = useDriverLocationTracker({
    enabled: Boolean(active?.id && ACTIVE_STATUSES.includes(activeStatus)),
    deliveryJobId: active?.id,
  });

  const recentActivity = useMemo<WorkerRecentActivity[]>(() => {
    const fromEvents = data?.dash?.recentActivity ?? [];
    if (fromEvents.length > 0) return fromEvents.slice(0, 5);
    return (data?.dash?.todayJobs ?? [])
      .filter((j) => j.status === 'DELIVERED' || j.deliveredAt || j.acceptedAt)
      .slice(0, 5)
      .map((j) => ({
        id: j.id,
        status: j.status,
        occurredAt: undefined,
        product: j.product,
        dropoffAddress: typeof j.dropoffAddress === 'string' ? j.dropoffAddress : undefined,
        deliveryFee: j.deliveryFee ?? null,
      }));
  }, [data?.dash]);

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

  const toggleAvailability = async (online: boolean) => {
    setAvailabilityBusy(true);
    try {
      await workerApi.updateProfile({ availability: online ? 'ONLINE' : 'OFFLINE' });
      reload();
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not update availability.'));
    } finally {
      setAvailabilityBusy(false);
    }
  };

  const ratingAvg = metrics?.averageRating ?? metrics?.rating ?? null;
  const ratingCount = metrics?.ratingCount ?? 0;
  const isOnline = String(profile?.availability || 'OFFLINE').toUpperCase() === 'ONLINE';
  const verification = profile?.verificationStatus;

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
              <Text style={styles.greeting}>
                Good day, {user?.fullName?.split(' ')[0] || 'Courier'}!
              </Text>
              <Text style={styles.sub}>Keep moving. Keep delivering.</Text>
            </View>
            <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/shared/notifications')}>
              <Ionicons name="notifications-outline" size={20} color={Colors.text} />
              {(data?.unreadNotifs ?? 0) > 0 ? (
                <View style={styles.notifBadge}>
                  <Text style={styles.notifBadgeText}>{data!.unreadNotifs > 9 ? '9+' : data!.unreadNotifs}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>

          {verification && verification !== 'VERIFIED' ? (
            <View style={[styles.verifyBanner, verification === 'REJECTED' ? styles.verifyDanger : styles.verifyWarn]}>
              <View style={{ flex: 1 }}>
                <View style={styles.verifyTitleRow}>
                  <Ionicons
                    name={verification === 'PENDING' ? 'time' : 'warning'}
                    size={16}
                    color={verification === 'PENDING' ? Colors.warning : Colors.danger}
                  />
                  <Text style={styles.verifyTitle}>
                    {verification === 'PENDING'
                      ? 'Fleet Verification Pending'
                      : 'Verification Corrections Needed'}
                  </Text>
                </View>
                <Text style={styles.verifySub}>
                  {verification === 'PENDING'
                    ? 'Your courier account is awaiting administrator approval. Order offers activate once verified.'
                    : profile?.verificationNote || 'Review administrator remarks and resubmit your details.'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.verifyBtn}
                onPress={() => router.push('/(driver)/profile')}
              >
                <Text style={styles.verifyBtnText}>Status</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <ScreenHeader title="Today's Work" />
          <View style={styles.statsGrid}>
            <StatCard
              label="Available Orders"
              value={metrics?.availableOrders ?? offers.length}
              sub="broadcasted"
              icon="navigate"
            />
            <StatCard
              label="Today's Deliveries"
              value={metrics?.todayDeliveries ?? 0}
              sub={`${metrics?.completedToday ?? 0} completed`}
              icon="bicycle"
              tint="#DCFCE7"
            />
            <StatCard
              label="Today's Earnings"
              value={`ETB ${Number(metrics?.todayEarnings ?? 0).toLocaleString()}`}
              sub={metrics?.todayEarnings ? 'Live' : '0 today'}
              icon="cash"
              tint="#DBEAFE"
            />
            <StatCard
              label="Rating"
              value={ratingCount > 0 && ratingAvg != null ? Number(ratingAvg).toFixed(1) : '—'}
              sub={ratingCount > 0 ? `(${ratingCount})` : 'No ratings yet'}
              icon="star"
              tint="#FEF3C7"
            />
          </View>

          {active ? (
            <View style={styles.activeCard}>
              <View style={styles.activeTop}>
                <Ionicons name="bicycle" size={22} color="#fff" />
                <View style={{ flex: 1, marginLeft: Spacing.md }}>
                  <Text style={styles.activeTitle}>Active Delivery</Text>
                  <Text style={styles.activeSub}>
                    {active.product || active.orderNumber || active.id} · {active.buyerName || active.recipientName || active.customerName || 'Customer'}
                    {active.estimatedDistanceKm != null ? ` · ${Number(active.estimatedDistanceKm).toFixed(1)} km` : ''}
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
              <Text style={styles.sectionTitle}>Nearby Delivery Requests ({offers.length})</Text>
              {offers.slice(0, 5).map((o) => {
                const minsLeft =
                  o.secondsLeft != null
                    ? Math.max(1, Math.ceil(o.secondsLeft / 60))
                    : o.expiresAt
                    ? Math.max(1, Math.ceil((new Date(o.expiresAt).getTime() - Date.now()) / 60000))
                    : null;
                return (
                  <View key={o.offerId || o.jobId} style={styles.offerCard}>
                    <View style={styles.offerTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.offerTitle}>{o.product || o.productSummary || `Job ${String(o.jobId).slice(0, 8)}`}</Text>
                        <Text style={styles.offerSub}>
                          {o.buyerName || 'Customer'}
                          {o.quantityKg != null ? ` · ${o.quantityKg} kg` : ''}
                          {o.distanceKm != null ? ` · ${o.distanceKm} km away` : ''}
                        </Text>
                        <Text style={styles.offerFee}>
                          {o.deliveryFee != null ? `ETB ${Number(o.deliveryFee).toLocaleString()}` : ''}
                          {o.pickupAddress ? ` · Pickup: ${o.pickupAddress}` : ''}
                        </Text>
                      </View>
                      {minsLeft != null ? (
                        <View style={styles.timerBadge}>
                          <Ionicons name="time" size={12} color="#B45309" />
                          <Text style={styles.timerText}>{minsLeft}m</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.offerActions}>
                      <TouchableOpacity
                        style={styles.acceptBtn}
                        disabled={verification !== 'VERIFIED'}
                        onPress={() => act(() => workerApi.acceptOffer(o.offerId), 'Accept')}
                      >
                        <Text style={styles.acceptText}>Accept</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.rejectBtn}
                        onPress={() => act(() => workerApi.rejectOffer(o.offerId), 'Reject')}
                      >
                        <Text style={styles.rejectText}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </>
          )}

          {recentActivity.length > 0 && (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Recent Activity</Text>
                <TouchableOpacity onPress={() => router.push('/(driver)/deliveries')}>
                  <Text style={styles.seeAll}>View all</Text>
                </TouchableOpacity>
              </View>
              {recentActivity.map((a) => (
                <Card key={a.id} style={styles.activityCard}>
                  <View style={styles.activityIcon}>
                    <Ionicons
                      name={a.status === 'DELIVERED' ? 'checkmark-circle' : 'bicycle'}
                      size={18}
                      color={a.status === 'DELIVERED' ? Colors.success : Colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.activityTitle}>{activityTitle(a.status)}</Text>
                    <Text style={styles.activitySub} numberOfLines={1}>
                      {a.product || 'Produce'}
                      {a.dropoffAddress ? ` · ${a.dropoffAddress}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {a.deliveryFee != null ? (
                      <Text style={styles.activityFee}>ETB {Number(a.deliveryFee).toLocaleString()}</Text>
                    ) : null}
                    <Text style={styles.activityTime}>
                      {a.occurredAt ? new Date(a.occurredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today'}
                    </Text>
                  </View>
                </Card>
              ))}
            </>
          )}

          <Card style={styles.vehicleCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.vehicleTitle}>Your Vehicle</Text>
              <Text style={styles.vehicleSub}>
                {profile?.vehicleType?.replace(/_/g, ' ') || 'Not configured'}
                {profile?.vehiclePlate ? ` · ${profile.vehiclePlate}` : ''}
                {profile?.vehicleCapacityKg ? ` · ${profile.vehicleCapacityKg} kg` : ''}
              </Text>
            </View>
            <View style={styles.availabilityRow}>
              <Text style={[styles.availabilityText, isOnline && { color: Colors.success }]}>
                {isOnline ? 'Online' : 'Offline'}
              </Text>
              <Switch
                value={isOnline}
                onValueChange={toggleAvailability}
                disabled={availabilityBusy}
                trackColor={{ true: Colors.primary, false: Colors.border }}
                thumbColor="#fff"
              />
            </View>
          </Card>

          {(data?.dash?.recentReviews?.length ?? 0) > 0 ? (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Customer Ratings & Reviews</Text>
              </View>
              <Card style={styles.ratingCard}>
                <View style={styles.ratingBig}>
                  <Ionicons name="star" size={22} color={Colors.gold} />
                  <Text style={styles.ratingValue}>
                    {ratingCount > 0 && ratingAvg != null ? Number(ratingAvg).toFixed(1) : '—'}
                  </Text>
                  <Text style={styles.ratingCount}>
                    {ratingCount > 0 ? `${ratingCount} review${ratingCount === 1 ? '' : 's'}` : 'No ratings yet'}
                  </Text>
                </View>
                {data!.dash!.recentReviews!.slice(0, 3).map((r) => (
                  <View key={r.id} style={styles.reviewRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Ionicons
                          key={s}
                          name={s <= Math.round(r.rating ?? 0) ? 'star' : 'star-outline'}
                          size={11}
                          color={Colors.gold}
                        />
                      ))}
                    </View>
                    {r.comment ? (
                      <Text style={styles.reviewText} numberOfLines={2}>
                        “{r.comment}”
                        {r.reviewerName ? ` — ${r.reviewerName}` : ''}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </Card>
            </>
          ) : null}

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
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  greeting: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary },
  iconBtn: {
    width: 40, height: 40, borderRadius: Radius.full, backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center',
  },
  notifBadge: {
    position: 'absolute', top: -4, right: -4, backgroundColor: Colors.danger,
    borderRadius: Radius.full, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
  },
  notifBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  verifyBanner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.md, marginBottom: Spacing.md,
  },
  verifyWarn: { backgroundColor: Colors.warningBg, borderColor: '#FDE68A' },
  verifyDanger: { backgroundColor: Colors.dangerBg, borderColor: '#FECACA' },
  verifyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  verifyTitle: { flex: 1, fontSize: FontSize.sm, fontWeight: '800', color: '#92400E' },
  verifySub: { fontSize: FontSize.xs, color: '#B45309', marginTop: 4, lineHeight: 16 },
  verifyBtn: { backgroundColor: '#D97706', borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  verifyBtnText: { color: '#fff', fontSize: FontSize.xs, fontWeight: '800' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  activeCard: { backgroundColor: Colors.primary, borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md },
  activeTop: { flexDirection: 'row', alignItems: 'center' },
  activeTitle: { color: '#fff', fontWeight: '800', fontSize: FontSize.md },
  activeSub: { color: '#D1FAE5', fontSize: FontSize.xs, marginTop: 2 },
  activeStatus: {
    color: '#fff', fontWeight: '700', fontSize: FontSize.xs,
    backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.full,
  },
  activeActions: { marginTop: Spacing.md },
  activeBtn: { backgroundColor: '#fff', borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  activeBtnText: { color: Colors.primary, fontWeight: '800', fontSize: FontSize.sm },
  noActive: {
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.xl, alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md,
  },
  noActiveText: { fontSize: FontSize.sm, color: Colors.textSecondary },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  sectionHeaderRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm, marginTop: Spacing.sm,
  },
  seeAll: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  offerCard: {
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.lg, marginBottom: Spacing.sm,
  },
  offerTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  offerTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  offerSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  offerFee: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: '700', marginTop: 2 },
  timerBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: Colors.warningBg, borderRadius: Radius.full,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  timerText: { fontSize: 10, fontWeight: '800', color: '#B45309' },
  offerActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  acceptBtn: {
    flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center',
  },
  acceptText: { color: '#fff', fontWeight: '800', fontSize: FontSize.sm },
  rejectBtn: {
    flex: 1, borderWidth: 1, borderColor: Colors.danger, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center',
  },
  rejectText: { color: Colors.danger, fontWeight: '800', fontSize: FontSize.sm },
  activityCard: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm, gap: Spacing.md },
  activityIcon: {
    width: 36, height: 36, borderRadius: Radius.full,
    backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center',
  },
  activityTitle: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  activitySub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 1 },
  activityFee: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary },
  activityTime: { fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  vehicleCard: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.sm },
  vehicleTitle: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.text },
  vehicleSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  availabilityRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  availabilityText: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.textMuted },
  ratingCard: { marginTop: Spacing.xs, marginBottom: Spacing.sm },
  ratingBig: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.sm },
  ratingValue: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  ratingCount: { fontSize: FontSize.xs, color: Colors.textSecondary },
  reviewRow: { paddingVertical: Spacing.xs, borderTopWidth: 1, borderTopColor: Colors.border },
  reviewText: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 4, lineHeight: 16 },
  corridorBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, marginTop: Spacing.sm,
  },
  corridorText: { color: Colors.primary, fontWeight: '700', fontSize: FontSize.sm },
});

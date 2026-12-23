import React, { useCallback, useState } from 'react';
import { Alert, FlatList, Linking, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/workerApi';
import { useDriverLocationTracker } from '../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Avatar, Card, ErrorView } from '../../components/ui';
import { DashboardSkeleton, KpiTile, VerificationBanner } from '../../components/dashboard';
import { LiveTrackingMap } from '../../components/map/LiveTrackingMap';
import { LocationStatusBadge } from '../../components/map/LocationStatusBadge';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { DeliveryJob, DeliveryOffer, Notification, WorkerDashboard, WorkerProfile } from '../../types';

interface DriverHomeData {
  dash: WorkerDashboard | null;
  profile: WorkerProfile | null;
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

const DUTY_STATES = ['ONLINE', 'BUSY', 'OFFLINE'] as const;

export default function DriverDashboardScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { onboardingSubmitted } = useLocalSearchParams<{ onboardingSubmitted?: string }>();
  const { user } = useAuth();
  const [updatingDuty, setUpdatingDuty] = useState(false);

  const fetchDriverHome = useCallback(async (): Promise<DriverHomeData> => {
    const [d, p, a, o, n] = await Promise.all([
      workerApi.dashboard().catch(() => null),
      workerApi.profile().catch(() => null),
      workerApi.activeDelivery().catch(() => null),
      workerApi.offers().catch(() => null),
      workerApi.notifications().catch(() => null),
    ]);
    const dash = unwrapResponse<WorkerDashboard>(d);
    const profEnvelope = unwrapResponse<{ profile?: WorkerProfile } & WorkerProfile>(p);
    const profile = dash?.profile ?? profEnvelope?.profile ?? profEnvelope ?? null;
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
      profile,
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
  const profile = data?.profile ?? data?.dash?.profile ?? null;
  const active = data?.active ?? null;
  const offers = data?.offers ?? [];
  const recentActivity = data?.dash?.recentActivity ?? [];
  const activeStatus = String(active?.status || '').toUpperCase();
  const availability = String(profile?.availability || 'OFFLINE').toUpperCase();
  const pendingCod = metrics?.pendingCodBalance ?? 0;

  const shouldTrackDriver = Boolean(
    availability === 'ONLINE' ||
      (active?.id && ACTIVE_STATUSES.includes(activeStatus))
  );
  const tracker = useDriverLocationTracker({
    enabled: shouldTrackDriver,
    deliveryJobId: active?.id,
  });

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const act = async (fn: () => Promise<unknown>, label: string) => {
    try {
      await fn();
      reload();
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, `${label} failed.`));
    }
  };

  const setDutyStatus = async (next: string) => {
    if (updatingDuty || availability === next) return;
    setUpdatingDuty(true);
    try {
      await workerApi.updateProfile({ availability: next });
      reload();
    } catch (e: unknown) {
      Alert.alert('Status update failed', getErrorMessage(e, 'Could not change duty status.'));
    } finally {
      setUpdatingDuty(false);
    }
  };

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top + Spacing.sm, Spacing.lg) },
      ]}
      data={[] as DeliveryOffer[]}
      renderItem={() => null}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
      ListHeaderComponent={
        <>
          <View style={styles.headerRow}>
            <TouchableOpacity
              style={styles.profileHead}
              onPress={() => router.push('/(driver)/profile')}
              activeOpacity={0.85}
            >
              <Avatar uri={user?.avatarUrl} name={user?.fullName} size={46} />
              <View style={{ marginLeft: Spacing.md, flex: 1 }}>
                <Text style={styles.greeting} numberOfLines={1}>
                  Hi, {user?.fullName?.split(' ')[0] || 'Driver'}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {profile?.vehicleType ? profile.vehicleType.replace(/_/g, ' ') : 'Delivery Fleet'}
                  {profile?.vehiclePlate ? ` · ${profile.vehiclePlate}` : ''}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/shared/notifications')}>
              <Ionicons name="notifications-outline" size={20} color={Colors.text} />
              {(data?.unreadNotifs ?? 0) > 0 ? (
                <View style={styles.notifBadge}>
                  <Text style={styles.notifBadgeText}>{data!.unreadNotifs > 9 ? '9+' : data!.unreadNotifs}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>

          <View style={styles.dutyBar}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View
                style={[
                  styles.dutyDot,
                  {
                    backgroundColor:
                      availability === 'ONLINE'
                        ? Colors.success
                        : availability === 'BUSY'
                        ? Colors.warning
                        : Colors.textMuted,
                  },
                ]}
              />
              <Text style={styles.dutyLabel}>Duty status</Text>
            </View>
            <View style={styles.dutyChips}>
              {DUTY_STATES.map((state) => {
                const isSelected = availability === state;
                return (
                  <TouchableOpacity
                    key={state}
                    disabled={updatingDuty}
                    onPress={() => void setDutyStatus(state)}
                    style={[
                      styles.dutyChip,
                      isSelected &&
                        (state === 'ONLINE'
                          ? { backgroundColor: Colors.success, borderColor: Colors.success }
                          : state === 'BUSY'
                          ? { backgroundColor: Colors.warning, borderColor: Colors.warning }
                          : { backgroundColor: Colors.text, borderColor: Colors.text }),
                    ]}
                  >
                    <Text style={[styles.dutyChipText, isSelected && { color: '#fff' }]}>{state}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <VerificationBanner
            status={profile?.verificationStatus}
            justSubmitted={onboardingSubmitted === '1'}
            onPress={() => router.push('/(onboarding)/verification-status')}
          />

          {(!tracker.lastCoords || tracker.permissionStatus === 'denied') ? (
            <View style={styles.permBanner}>
              <Ionicons
                name={tracker.permissionStatus === 'denied' ? 'warning-outline' : 'navigate-outline'}
                size={18}
                color="#92400E"
              />
              <Text style={styles.permText}>
                {tracker.permissionStatus === 'denied'
                  ? 'Location permission is turned off. Enable GPS so dispatch can match you to nearest farm pickups.'
                  : 'Checking GPS fix so dispatch knows you are the nearest courier for upcoming pickups.'}
              </Text>
              <TouchableOpacity
                style={[styles.permBtn, { backgroundColor: theme.primary }]}
                onPress={() =>
                  tracker.permissionStatus === 'denied'
                    ? void Linking.openSettings()
                    : void tracker.captureAndSendNow().catch(() => {})
                }
              >
                <Text style={[styles.permBtnText, { color: theme.primaryOnDarkText }]}>
                  {tracker.permissionStatus === 'denied' ? 'Settings' : 'Enable GPS'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.kpiGrid}>
            <KpiTile
              label="Active Job"
              value={active ? 1 : 0}
              icon="navigate"
              onPress={
                active
                  ? () => router.push({ pathname: '/shared/delivery/[id]', params: { id: active.id } })
                  : undefined
              }
            />
            <KpiTile
              label="Pending Offers"
              value={metrics?.availableOrders ?? offers.length}
              icon="time"
              tint="#FEF3C7"
              iconColor="#B45309"
            />
            <KpiTile
              label="Done Today"
              value={metrics?.completedToday ?? 0}
              icon="checkmark-done"
              tint="#DCFCE7"
              iconColor="#15803D"
              onPress={() => router.push('/(driver)/deliveries')}
            />
            <KpiTile
              label="Today Earnings"
              value={`ETB ${Number(metrics?.todayEarnings ?? 0).toLocaleString()}`}
              icon="cash"
              tint="#DBEAFE"
              iconColor="#1D4ED8"
              onPress={() => router.push('/(driver)/earnings')}
            />
          </View>

          {pendingCod > 0 ? (
            <TouchableOpacity
              style={styles.codBanner}
              activeOpacity={0.85}
              onPress={() => router.push('/(driver)/earnings')}
            >
              <Ionicons name="wallet-outline" size={18} color="#92400E" />
              <Text style={styles.codBannerText}>
                COD Reconciliation Due: ETB {Number(pendingCod).toLocaleString()}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#92400E" />
            </TouchableOpacity>
          ) : null}

          {active ? (
            <View style={{ marginBottom: Spacing.md }}>
              <View style={styles.activeCard}>
                <View style={styles.activeTop}>
                  <View style={styles.activeBadgeIcon}>
                    <Ionicons name="bicycle" size={20} color="#fff" />
                  </View>
                  <View style={{ flex: 1, marginLeft: Spacing.md }}>
                    <Text style={styles.activeTitle}>Active Delivery</Text>
                    <Text style={styles.activeSub} numberOfLines={1}>
                      {active.product || active.orderNumber || active.id} ·{' '}
                      {active.buyerName || active.recipientName || active.customerName || 'Customer'}
                    </Text>
                  </View>
                  <Text style={styles.activeStatus}>{String(active.status || '').replace(/_/g, ' ')}</Text>
                </View>

                <Text style={styles.routeLine} numberOfLines={1}>
                  Drop-off: {formatAddress(active.dropoffAddress || active.deliveryAddress || active.dropoff)}
                </Text>

                <View style={styles.activeActions}>
                  <TouchableOpacity
                    style={styles.activeBtn}
                    onPress={() => router.push({ pathname: '/shared/delivery/[id]', params: { id: active.id } })}
                  >
                    <Text style={styles.activeBtnText}>Open Delivery & Complete OTP</Text>
                    <Ionicons name="arrow-forward" size={15} color={Colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={{ marginBottom: Spacing.xs }}>
                <LocationStatusBadge
                  freshness={tracker.isOffline ? 'OFFLINE' : tracker.isStreaming ? 'LIVE' : 'REVOKED'}
                  accuracyMeters={tracker.lastAccuracy}
                  recordedAt={tracker.lastSentAt}
                  queuedCount={tracker.queuedCount}
                  backgroundActive={tracker.backgroundEnabled}
                />
              </View>
              <LiveTrackingMap deliveryId={active.id} orderId={active.orderId} height={210} />
            </View>
          ) : (
            <View style={styles.noActive}>
              <Ionicons name="bicycle-outline" size={32} color={Colors.primary} />
              <Text style={styles.noActiveTitle}>Ready for Dispatch</Text>
              <Text style={styles.noActiveText}>
                {availability === 'ONLINE'
                  ? 'You are online — nearby delivery requests will appear below.'
                  : 'Switch your duty status to ONLINE above to receive nearby delivery requests.'}
              </Text>
            </View>
          )}

          {offers.length > 0 ? (
            <>
              <Text style={styles.sectionTitle}>Incoming Requests ({offers.length})</Text>
              {offers.slice(0, 4).map((o) => (
                <View key={o.offerId || o.jobId} style={styles.offerCard}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={styles.offerTitle}>{o.product || `Job ${String(o.jobId).slice(0, 8)}`}</Text>
                    {o.deliveryFee != null ? (
                      <Text style={styles.offerPay}>ETB {Number(o.deliveryFee).toLocaleString()}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.offerSub}>
                    {o.buyerName || 'Customer'}
                    {o.distanceKm != null ? ` · ${o.distanceKm} km away` : ''}
                  </Text>
                  {o.pickupAddress || o.dropoffAddress ? (
                    <Text style={styles.offerRoute} numberOfLines={1}>
                      {o.pickupAddress || 'Farm'} → {o.dropoffAddress || 'Destination'}
                    </Text>
                  ) : null}
                  <View style={styles.offerActions}>
                    <TouchableOpacity
                      style={[styles.acceptBtn, { backgroundColor: theme.primary }]}
                      onPress={() => act(() => workerApi.acceptOffer(o.offerId), 'Accept')}
                    >
                      <Text style={[styles.acceptText, { color: theme.primaryOnDarkText }]}>Accept Job</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.rejectBtn}
                      onPress={() => act(() => workerApi.rejectOffer(o.offerId), 'Reject')}
                    >
                      <Text style={styles.rejectText}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : null}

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

          <View style={styles.quickFooter}>
            <TouchableOpacity style={styles.quickLink} onPress={() => router.push('/(driver)/deliveries')}>
              <Ionicons name="layers-outline" size={16} color={Colors.primary} />
              <Text style={styles.quickLinkText}>Deliveries & Batches</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.quickLink} onPress={() => router.push('/(driver)/earnings')}>
              <Ionicons name="cash-outline" size={16} color={Colors.primary} />
              <Text style={styles.quickLinkText}>Earnings & COD</Text>
            </TouchableOpacity>
          </View>
          <View style={{ height: Spacing.xxxl }} />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  profileHead: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  greeting: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textSecondary, marginTop: 2 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dutyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.md,
  },
  dutyDot: { width: 9, height: 9, borderRadius: 5 },
  dutyLabel: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.text },
  dutyChips: { flexDirection: 'row', gap: 6 },
  dutyChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceAlt,
  },
  dutyChipText: { fontSize: 11, fontWeight: '800', color: Colors.textSecondary },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  codBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  codBannerText: { flex: 1, fontSize: FontSize.xs, fontWeight: '800', color: '#92400E' },
  activeCard: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.xxl,
    padding: Spacing.lg,
    marginBottom: Spacing.sm,
    shadowColor: '#052E16',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  activeTop: { flexDirection: 'row', alignItems: 'center' },
  activeBadgeIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeTitle: { color: '#fff', fontWeight: '800', fontSize: FontSize.md },
  activeSub: { color: '#D1FAE5', fontSize: FontSize.xs, marginTop: 2 },
  activeStatus: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 11,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  routeLine: { color: '#E6F4ED', fontSize: FontSize.xs, marginTop: Spacing.sm },
  activeActions: { marginTop: Spacing.md },
  activeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: Radius.lg,
    paddingVertical: 11,
  },
  activeBtnText: { color: Colors.primary, fontWeight: '800', fontSize: FontSize.sm },
  noActive: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  noActiveTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, marginTop: 4 },
  noActiveText: { fontSize: FontSize.xs, color: Colors.textSecondary, textAlign: 'center', lineHeight: 18 },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  offerCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  offerTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  offerPay: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.primary },
  offerSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  offerRoute: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 4 },
  offerActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  acceptBtn: {
    flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center',
  },
  acceptText: { color: '#fff', fontWeight: '800', fontSize: FontSize.sm },
  rejectBtn: {
    flex: 1, borderWidth: 1, borderColor: Colors.danger, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center',
  },
  rejectText: { color: Colors.danger, fontWeight: '800', fontSize: FontSize.sm },
  quickFooter: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  quickLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
  },
  quickLinkText: { color: Colors.primary, fontWeight: '700', fontSize: FontSize.xs },
  notifBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  notifBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  seeAll: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary },
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  activityIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTitle: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  activitySub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 1 },
  activityFee: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.primary },
  activityTime: { fontSize: 10, color: Colors.textMuted, marginTop: 1 },
  permBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    marginBottom: Spacing.xs,
  },
  permText: { flex: 1, fontSize: FontSize.xs, color: '#92400E', fontWeight: '600' },
  permBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.full },
  permBtnText: { fontSize: 11, fontWeight: '800' },
});

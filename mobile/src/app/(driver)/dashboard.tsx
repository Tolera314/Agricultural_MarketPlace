import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { workerApi } from '../../services/workerApi';
import { useDriverLocationTracker } from '../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import {
  computeOfferSecondsLeft,
  formatOfferCountdown,
} from '../../utils/driverValidation';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Avatar, Card, ErrorView } from '../../components/ui';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { DashboardSkeleton, KpiTile, VerificationBanner } from '../../components/dashboard';
import { RatingBreakdown } from '../../components/RatingBreakdown';
import { LiveTrackingMap } from '../../components/map/LiveTrackingMap';
import { LocationStatusBadge } from '../../components/map/LocationStatusBadge';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import {
  DeliveryJob,
  DeliveryOffer,
  Notification,
  WorkerDashboard,
  WorkerProfile,
} from '../../types';

interface DriverHomeData {
  dash: WorkerDashboard | null;
  profile: WorkerProfile | null;
  active: DeliveryJob | null;
  offers: DeliveryOffer[];
  unreadNotifs: number;
}

const ACTIVE_STATUSES = ['HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE', 'ASSIGNED'];
const DUTY_STATES = ['ONLINE', 'BUSY', 'OFFLINE'] as const;

function activityTitle(status?: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'DELIVERED') return 'Delivery completed';
  return `Delivery ${s.replace(/_/g, ' ').toLowerCase() || 'update'}`;
}

export default function DriverDashboardScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { onboardingSubmitted } = useLocalSearchParams<{ onboardingSubmitted?: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [updatingDuty, setUpdatingDuty] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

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

  const rawOffers = data?.offers ?? [];
  const hasOffers = rawOffers.length > 0;

  // Run 1s countdown strictly while offers exist and app stays active
  useEffect(() => {
    if (!hasOffers) return;
    setNowMs(Date.now());
    let appState: string = AppState.currentState || 'active';

    const interval = setInterval(() => {
      if (appState === 'active') {
        setNowMs(Date.now());
      }
    }, 1000);

    const sub =
      typeof AppState?.addEventListener === 'function'
        ? AppState.addEventListener('change', (nextState) => {
            appState = nextState;
            if (nextState === 'active') setNowMs(Date.now());
          })
        : null;

    return () => {
      clearInterval(interval);
      sub?.remove();
    };
  }, [hasOffers]);

  const metrics = data?.dash?.metrics;
  const profile = data?.profile ?? data?.dash?.profile ?? null;
  const active = data?.active ?? null;
  const recentActivity = data?.dash?.recentActivity ?? [];
  const recentReviews = data?.dash?.recentReviews ?? [];
  const activeStatus = String(active?.status || '').toUpperCase();
  const availability = String(profile?.availability || 'OFFLINE').toUpperCase();
  const isVerified = String(profile?.verificationStatus || '').toUpperCase() === 'VERIFIED';
  const pendingCod = metrics?.pendingCodBalance ?? 0;

  const liveOffers = rawOffers
    .map((offer) => ({
      offer,
      secondsLeft: computeOfferSecondsLeft(offer, nowMs),
    }))
    .filter((entry) => !entry.offer.expiresAt || entry.secondsLeft > 0);

  const shouldTrackDriver = Boolean(
    availability === 'ONLINE' || (active?.id && ACTIVE_STATUSES.includes(activeStatus))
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
      showToast(`${label} completed.`, 'success');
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
      showToast(`Duty status set to ${next}.`, 'success');
      reload();
    } catch (e: unknown) {
      Alert.alert('Status update failed', getErrorMessage(e, 'Could not change duty status.'));
    } finally {
      setUpdatingDuty(false);
    }
  };

  return (
    <FlatList
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top + Spacing.sm, Spacing.lg) },
      ]}
      data={[] as DeliveryOffer[]}
      renderItem={() => null}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
      }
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
                <Text style={[styles.greeting, { color: theme.text }]} numberOfLines={1}>
                  Hi, {user?.fullName?.split(' ')[0] || 'Driver'}
                </Text>
                <Text style={[styles.sub, { color: theme.textSecondary }]} numberOfLines={1}>
                  {profile?.vehicleType ? profile.vehicleType.replace(/_/g, ' ') : 'Delivery Fleet'}
                  {profile?.vehiclePlate ? ` · ${profile.vehiclePlate}` : ''}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.iconBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => router.push('/shared/notifications')}
            >
              <Ionicons name="notifications-outline" size={20} color={theme.text} />
              {(data?.unreadNotifs ?? 0) > 0 ? (
                <View style={[styles.notifBadge, { backgroundColor: theme.danger }]}>
                  <Text style={styles.notifBadgeText}>
                    {data!.unreadNotifs > 9 ? '9+' : data!.unreadNotifs}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.dutyBar,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View
                style={[
                  styles.dutyDot,
                  {
                    backgroundColor:
                      availability === 'ONLINE'
                        ? theme.success
                        : availability === 'BUSY'
                        ? theme.warning
                        : theme.textMuted,
                  },
                ]}
              />
              <Text style={[styles.dutyLabel, { color: theme.text }]}>Duty status</Text>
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
                      {
                        borderColor: theme.border,
                        backgroundColor: theme.surfaceAlt,
                      },
                      isSelected &&
                        (state === 'ONLINE'
                          ? { backgroundColor: theme.success, borderColor: theme.success }
                          : state === 'BUSY'
                          ? { backgroundColor: theme.warning, borderColor: theme.warning }
                          : { backgroundColor: theme.text, borderColor: theme.text }),
                    ]}
                  >
                    <Text
                      style={[
                        styles.dutyChipText,
                        { color: theme.textSecondary },
                        isSelected && { color: theme.isDark && state === 'OFFLINE' ? '#042117' : '#fff' },
                      ]}
                    >
                      {state}
                    </Text>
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

          {!tracker.lastCoords || tracker.permissionStatus === 'denied' ? (
            <View
              style={[
                styles.permBanner,
                { backgroundColor: theme.warningBg, borderColor: theme.warning },
              ]}
            >
              <Ionicons
                name={tracker.permissionStatus === 'denied' ? 'warning-outline' : 'navigate-outline'}
                size={18}
                color={theme.warning}
              />
              <Text style={[styles.permText, { color: theme.warning }]}>
                {tracker.permissionStatus === 'denied'
                  ? 'Location permission is off. Enable GPS so dispatch can match nearest pickups.'
                  : 'Checking GPS fix so dispatch knows you are nearby for pickups.'}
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
              value={metrics?.availableOrders ?? liveOffers.length}
              icon="time"
              tint={theme.warningBg}
              iconColor={theme.warning}
            />
            <KpiTile
              label="Done Today"
              value={metrics?.completedToday ?? 0}
              icon="checkmark-done"
              tint={theme.successBg}
              iconColor={theme.success}
              onPress={() => router.push('/(driver)/deliveries')}
            />
            <KpiTile
              label="Today Earnings"
              value={`ETB ${Number(metrics?.todayEarnings ?? 0).toLocaleString()}`}
              icon="cash"
              tint={theme.infoBg}
              iconColor={theme.info}
              onPress={() => router.push('/(driver)/earnings')}
            />
          </View>

          <AnimatedPressable
            onPress={() => router.push('/(driver)/intercity')}
            style={[
              styles.intercityCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.intercityBadge, { backgroundColor: theme.primaryTint }]}>
              <Ionicons name="bus-outline" size={20} color={theme.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.intercityTitle, { color: theme.text }]}>
                Inter-City Bulk Freight
              </Text>
              <Text style={[styles.intercitySub, { color: theme.textSecondary }]}>
                {metrics?.activeIntercityShipments
                  ? `${metrics.activeIntercityShipments} active highway run(s)`
                  : metrics?.availableIntercityShipments
                  ? `${metrics.availableIntercityShipments} corridor load(s) open`
                  : 'Highway truck loads & farm gate pickups'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.primary} />
          </AnimatedPressable>

          {pendingCod > 0 ? (
            <TouchableOpacity
              style={[styles.codBanner, { backgroundColor: theme.warningBg }]}
              activeOpacity={0.85}
              onPress={() => router.push('/(driver)/earnings')}
            >
              <Ionicons name="wallet-outline" size={18} color={theme.warning} />
              <Text style={[styles.codBannerText, { color: theme.warning }]}>
                COD Reconciliation Due: ETB {Number(pendingCod).toLocaleString()}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={theme.warning} />
            </TouchableOpacity>
          ) : null}

          {active ? (
            <View style={{ marginBottom: Spacing.md }}>
              <View style={[styles.activeCard, { backgroundColor: theme.primary }]}>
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
                  <Text style={styles.activeStatus}>
                    {String(active.status || '').replace(/_/g, ' ')}
                  </Text>
                </View>

                <Text style={styles.routeLine} numberOfLines={1}>
                  Drop-off:{' '}
                  {formatAddress(active.dropoffAddress || active.deliveryAddress || active.dropoff)}
                </Text>

                <View style={styles.activeActions}>
                  <TouchableOpacity
                    style={styles.activeBtn}
                    onPress={() =>
                      router.push({ pathname: '/shared/delivery/[id]', params: { id: active.id } })
                    }
                  >
                    <Text style={[styles.activeBtnText, { color: theme.primary }]}>
                      Open Delivery &amp; Complete OTP
                    </Text>
                    <Ionicons name="arrow-forward" size={15} color={theme.primary} />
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
            <View
              style={[
                styles.noActive,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Ionicons name="bicycle-outline" size={32} color={theme.primary} />
              <Text style={[styles.noActiveTitle, { color: theme.text }]}>Ready for Dispatch</Text>
              <Text style={[styles.noActiveText, { color: theme.textSecondary }]}>
                {availability === 'ONLINE'
                  ? 'You are online — nearby delivery requests will appear below.'
                  : 'Switch your duty status to ONLINE above to receive nearby delivery requests.'}
              </Text>
            </View>
          )}

          {liveOffers.length > 0 ? (
            <>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Incoming Requests ({liveOffers.length})
              </Text>
              {liveOffers.slice(0, 4).map(({ offer: o, secondsLeft }) => (
                <View
                  key={o.offerId || o.jobId}
                  style={[
                    styles.offerCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.offerTop}>
                    <Text style={[styles.offerTitle, { color: theme.text }]} numberOfLines={1}>
                      {o.product || `Job ${String(o.jobId).slice(0, 8)}`}
                    </Text>
                    <View style={[styles.timerPill, { backgroundColor: theme.warningBg }]}>
                      <Ionicons name="timer-outline" size={12} color={theme.warning} />
                      <Text style={[styles.timerText, { color: theme.warning }]}>
                        {o.expiresAt || o.secondsLeft != null
                          ? formatOfferCountdown(secondsLeft)
                          : 'Open'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.offerMetaRow}>
                    <Text style={[styles.offerSub, { color: theme.textSecondary }]}>
                      {o.buyerName || 'Customer'}
                      {o.distanceKm != null ? ` · ${o.distanceKm} km away` : ''}
                    </Text>
                    {o.deliveryFee != null ? (
                      <Text style={[styles.offerPay, { color: theme.primary }]}>
                        ETB {Number(o.deliveryFee).toLocaleString()}
                      </Text>
                    ) : null}
                  </View>

                  {o.pickupAddress || o.dropoffAddress ? (
                    <Text style={[styles.offerRoute, { color: theme.textMuted }]} numberOfLines={1}>
                      {o.pickupAddress || 'Farm'} → {o.dropoffAddress || 'Destination'}
                    </Text>
                  ) : null}

                  <View style={styles.offerActions}>
                    <TouchableOpacity
                      disabled={!isVerified}
                      style={[
                        styles.acceptBtn,
                        { backgroundColor: isVerified ? theme.primary : theme.surfaceAlt },
                        !isVerified && { borderWidth: 1, borderColor: theme.border },
                      ]}
                      onPress={() =>
                        isVerified
                          ? void act(() => workerApi.acceptOffer(o.offerId), 'Accept')
                          : router.push('/(onboarding)/verification-status')
                      }
                    >
                      <Text
                        style={[
                          styles.acceptText,
                          { color: isVerified ? theme.primaryOnDarkText : theme.textMuted },
                        ]}
                      >
                        {isVerified ? 'Accept Job' : 'Verification Required'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.rejectBtn, { borderColor: theme.danger }]}
                      onPress={() => void act(() => workerApi.rejectOffer(o.offerId), 'Decline')}
                    >
                      <Text style={[styles.rejectText, { color: theme.danger }]}>Decline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : null}

          <View style={{ marginBottom: Spacing.md }}>
            <RatingBreakdown
              summary={{
                averageRating:
                  data?.dash?.ratingSummary?.averageRating ??
                  metrics?.averageRating ??
                  metrics?.rating ??
                  null,
                totalReviews:
                  data?.dash?.ratingSummary?.totalReviews ?? metrics?.ratingCount ?? 0,
                distribution:
                  data?.dash?.ratingSummary?.distribution ?? metrics?.ratingDistribution ?? {},
              }}
              label="Delivery Reputation"
            />
            {recentReviews.length > 0 ? (
              <Card style={{ marginTop: Spacing.sm }}>
                <Text style={[styles.reviewHead, { color: theme.text }]}>
                  Recent Customer Feedback
                </Text>
                {recentReviews.slice(0, 3).map((rev, idx) => (
                  <View
                    key={rev.id}
                    style={[
                      styles.reviewRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                    ]}
                  >
                    <View style={styles.reviewTop}>
                      <Text style={[styles.reviewAuthor, { color: theme.text }]}>
                        {rev.reviewerName || 'Verified Buyer'}
                      </Text>
                      <Text style={[styles.reviewStars, { color: theme.warning }]}>
                        {'★'.repeat(Math.max(1, Math.min(5, Math.round(rev.rating || 5))))}
                      </Text>
                    </View>
                    {rev.comment ? (
                      <Text style={[styles.reviewComment, { color: theme.textSecondary }]}>
                        {rev.comment}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </Card>
            ) : null}
          </View>

          {recentActivity.length > 0 && (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent Activity</Text>
                <TouchableOpacity onPress={() => router.push('/(driver)/deliveries')}>
                  <Text style={[styles.seeAll, { color: theme.primary }]}>View all</Text>
                </TouchableOpacity>
              </View>
              {recentActivity.map((a) => (
                <Card key={a.id} style={styles.activityCard}>
                  <View style={[styles.activityIcon, { backgroundColor: theme.primaryTint }]}>
                    <Ionicons
                      name={a.status === 'DELIVERED' ? 'checkmark-circle' : 'bicycle'}
                      size={18}
                      color={a.status === 'DELIVERED' ? theme.success : theme.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.activityTitle, { color: theme.text }]}>
                      {activityTitle(a.status)}
                    </Text>
                    <Text style={[styles.activitySub, { color: theme.textSecondary }]} numberOfLines={1}>
                      {a.product || 'Produce'}
                      {a.dropoffAddress ? ` · ${a.dropoffAddress}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {a.deliveryFee != null ? (
                      <Text style={[styles.activityFee, { color: theme.primary }]}>
                        ETB {Number(a.deliveryFee).toLocaleString()}
                      </Text>
                    ) : null}
                    <Text style={[styles.activityTime, { color: theme.textMuted }]}>
                      {a.occurredAt
                        ? new Date(a.occurredAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Today'}
                    </Text>
                  </View>
                </Card>
              ))}
            </>
          )}

          <View style={styles.quickFooter}>
            <TouchableOpacity
              style={[
                styles.quickLink,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => router.push('/(driver)/deliveries')}
            >
              <Ionicons name="layers-outline" size={16} color={theme.primary} />
              <Text style={[styles.quickLinkText, { color: theme.primary }]}>Deliveries</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.quickLink,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => router.push('/(driver)/incidents')}
            >
              <Ionicons name="shield-outline" size={16} color={theme.primary} />
              <Text style={[styles.quickLinkText, { color: theme.primary }]}>Incidents</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.quickLink,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => router.push('/(driver)/earnings')}
            >
              <Ionicons name="cash-outline" size={16} color={theme.primary} />
              <Text style={[styles.quickLinkText, { color: theme.primary }]}>Earnings</Text>
            </TouchableOpacity>
          </View>
          <View style={{ height: Spacing.xxxl }} />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  profileHead: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  greeting: { fontSize: FontSize.xl, fontWeight: '800' },
  sub: { fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dutyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.md,
  },
  dutyDot: { width: 9, height: 9, borderRadius: 5 },
  dutyLabel: { fontSize: FontSize.xs, fontWeight: '800' },
  dutyChips: { flexDirection: 'row', gap: 6 },
  dutyChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  dutyChipText: { fontSize: 11, fontWeight: '800' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  intercityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  intercityBadge: {
    width: 40,
    height: 40,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intercityTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  intercitySub: { fontSize: FontSize.xs, marginTop: 1 },
  codBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  codBannerText: { flex: 1, fontSize: FontSize.xs, fontWeight: '800' },
  activeCard: {
    borderRadius: Radius.xxl,
    padding: Spacing.lg,
    marginBottom: Spacing.sm,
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
  activeBtnText: { fontWeight: '800', fontSize: FontSize.sm },
  noActive: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  noActiveTitle: { fontSize: FontSize.md, fontWeight: '800', marginTop: 4 },
  noActiveText: { fontSize: FontSize.xs, textAlign: 'center', lineHeight: 18 },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', marginBottom: Spacing.sm },
  offerCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  offerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  offerTitle: { flex: 1, fontSize: FontSize.md, fontWeight: '800' },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  timerText: { fontSize: 11, fontWeight: '800' },
  offerMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  offerPay: { fontSize: FontSize.sm, fontWeight: '800' },
  offerSub: { fontSize: FontSize.xs },
  offerRoute: { fontSize: FontSize.xs, marginTop: 4 },
  offerActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  acceptBtn: { flex: 1, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  acceptText: { fontWeight: '800', fontSize: FontSize.sm },
  rejectBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingVertical: 10,
    alignItems: 'center',
  },
  rejectText: { fontWeight: '800', fontSize: FontSize.sm },
  reviewHead: { fontSize: FontSize.sm, fontWeight: '800', marginBottom: Spacing.xs },
  reviewRow: { paddingVertical: Spacing.xs },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewAuthor: { fontSize: FontSize.xs, fontWeight: '700' },
  reviewStars: { fontSize: FontSize.xs, fontWeight: '800' },
  reviewComment: { fontSize: FontSize.xs, marginTop: 2, lineHeight: 17 },
  quickFooter: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  quickLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: Radius.lg,
    borderWidth: 1,
    paddingVertical: 12,
  },
  quickLinkText: { fontWeight: '700', fontSize: FontSize.xs },
  notifBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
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
  seeAll: { fontSize: FontSize.xs, fontWeight: '800' },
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTitle: { fontSize: FontSize.sm, fontWeight: '700' },
  activitySub: { fontSize: FontSize.xs, marginTop: 1 },
  activityFee: { fontSize: FontSize.xs, fontWeight: '800' },
  activityTime: { fontSize: 10, marginTop: 1 },
  permBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    marginBottom: Spacing.xs,
  },
  permText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600' },
  permBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.full },
  permBtnText: { fontSize: 11, fontWeight: '800' },
});

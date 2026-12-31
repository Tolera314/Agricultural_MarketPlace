import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  RefreshControl,
  ScrollView,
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
import { ErrorView } from '../../components/ui';
import { DashboardSkeleton, VerificationBanner } from '../../components/dashboard';
import {
  DashboardActivityRow,
  DashboardHeader,
  DashboardQuickMenuModal,
  DashboardSearchPill,
  HeroStatusCard,
  QuickActionGrid,
  getTimeGreeting,
  type QuickActionTileConfig,
  type QuickMenuItem,
} from '../../components/DashboardDesign';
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

function deliveryProgress(status?: string): number {
  const s = String(status || '').toUpperCase();
  if (s === 'DELIVERED') return 1;
  if (s === 'EN_ROUTE') return 0.85;
  if (s === 'PICKED_UP') return 0.65;
  if (s === 'HEADING_TO_PICKUP') return 0.42;
  if (s === 'ASSIGNED') return 0.24;
  return 0.14;
}

function deliveryHeadline(status?: string): string {
  const s = String(status || '').toUpperCase();
  if (s === 'EN_ROUTE') return 'En route to buyer';
  if (s === 'PICKED_UP') return 'Picked up harvest';
  if (s === 'HEADING_TO_PICKUP') return 'Heading to pickup';
  if (s === 'ASSIGNED') return 'Delivery assigned';
  if (s === 'DELIVERED') return 'Delivery completed';
  return 'Active delivery';
}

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
  const [menuOpen, setMenuOpen] = useState(false);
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
  const activeStatus = String(active?.status || '').toUpperCase();
  const availability = String(profile?.availability || 'OFFLINE').toUpperCase();
  const isVerified = String(profile?.verificationStatus || '').toUpperCase() === 'VERIFIED';
  const pendingCod = metrics?.pendingCodBalance ?? 0;
  const todayEarnings = Number(metrics?.todayEarnings ?? 0);
  const completedToday = metrics?.completedToday ?? 0;
  const freightCount =
    (metrics?.activeIntercityShipments ?? 0) + (metrics?.availableIntercityShipments ?? 0);

  const liveOffers = useMemo(
    () =>
      rawOffers
        .map((offer) => ({
          offer,
          secondsLeft: computeOfferSecondsLeft(offer, nowMs),
        }))
        .filter((entry) => !entry.offer.expiresAt || entry.secondsLeft > 0),
    [nowMs, rawOffers]
  );

  const shouldTrackDriver = Boolean(
    availability === 'ONLINE' || (active?.id && ACTIVE_STATUSES.includes(activeStatus))
  );
  const tracker = useDriverLocationTracker({
    enabled: shouldTrackDriver,
    deliveryJobId: active?.id,
  });

  const act = useCallback(
    async (fn: () => Promise<unknown>, label: string) => {
      try {
        await fn();
        showToast(`${label} completed.`, 'success');
        reload();
      } catch (e: unknown) {
        Alert.alert('Error', getErrorMessage(e, `${label} failed.`));
      }
    },
    [reload, showToast]
  );

  const setDutyStatus = useCallback(
    async (next: string) => {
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
    },
    [availability, reload, showToast, updatingDuty]
  );

  const quickActions = useMemo<readonly QuickActionTileConfig[]>(
    () => [
      {
        id: 'requests',
        label: 'Requests',
        icon: 'compass-outline',
        badgeCount: liveOffers.length,
        onPress: () => router.push('/(driver)/deliveries'),
      },
      {
        id: 'freight',
        label: 'Freight',
        icon: 'bus-outline',
        badgeCount: freightCount,
        onPress: () => router.push('/(driver)/intercity'),
      },
      {
        id: 'earnings',
        label: 'Earnings',
        icon: 'wallet-outline',
        badgeCount: pendingCod > 0 ? 1 : 0,
        onPress: () => router.push('/(driver)/earnings'),
      },
      {
        id: 'incidents',
        label: 'Incidents',
        icon: 'shield-outline',
        badgeCount: metrics?.activeIncidents ?? 0,
        onPress: () => router.push('/(driver)/incidents'),
      },
    ],
    [freightCount, liveOffers.length, metrics?.activeIncidents, pendingCod, router]
  );

  const menuItems = useMemo<readonly QuickMenuItem[]>(
    () => [
      {
        id: 'deliveries',
        label: 'Deliveries & Requests',
        subtitle: `${liveOffers.length} incoming · ${completedToday} done today`,
        icon: 'bicycle-outline',
        badgeCount: liveOffers.length,
        onPress: () => router.push('/(driver)/deliveries'),
      },
      {
        id: 'intercity',
        label: 'Inter-City Freight',
        subtitle: `${freightCount} highway load(s)`,
        icon: 'bus-outline',
        onPress: () => router.push('/(driver)/intercity'),
      },
      {
        id: 'earnings',
        label: 'Earnings & COD',
        subtitle:
          pendingCod > 0
            ? `COD due: ETB ${Number(pendingCod).toLocaleString()}`
            : `Today: ETB ${todayEarnings.toLocaleString()}`,
        icon: 'cash-outline',
        onPress: () => router.push('/(driver)/earnings'),
      },
      {
        id: 'incidents',
        label: 'Incidents',
        subtitle: 'Report or track delivery issues',
        icon: 'shield-outline',
        onPress: () => router.push('/(driver)/incidents'),
      },
      {
        id: 'verification',
        label: 'Verification Status',
        subtitle: profile?.verificationStatus
          ? profile.verificationStatus.replace(/_/g, ' ')
          : 'Check KYC status',
        icon: 'shield-checkmark-outline',
        onPress: () => router.push('/(onboarding)/verification-status'),
      },
      {
        id: 'profile',
        label: 'Vehicle & Profile',
        subtitle: profile?.vehiclePlate || 'Manage driver account',
        icon: 'person-outline',
        onPress: () => router.push('/(driver)/profile'),
      },
      {
        id: 'support',
        label: 'Ask AI & Support',
        subtitle: 'Get help with routes or payouts',
        icon: 'sparkles-outline',
        onPress: () => router.push('/shared/support'),
      },
    ],
    [completedToday, freightCount, liveOffers.length, pendingCod, profile, router, todayEarnings]
  );

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const firstName = user?.fullName?.split(' ')[0] || 'Driver';
  const vehicleLabel = profile?.vehicleType
    ? profile.vehicleType.replace(/_/g, ' ')
    : 'Delivery Fleet';

  const heroLabel = active
    ? `${active.orderNumber || `Trip #${String(active.id).slice(0, 6)}`} · ${availability}`
    : `${vehicleLabel} · ${availability}`;

  const heroHeadline = active
    ? deliveryHeadline(active.status)
    : todayEarnings > 0
    ? `ETB ${todayEarnings.toLocaleString()} today`
    : availability === 'ONLINE'
    ? 'Ready for dispatch'
    : 'Currently offline';

  const heroProgress = active
    ? deliveryProgress(active.status)
    : completedToday + liveOffers.length > 0
    ? Math.max(0.18, completedToday / Math.max(completedToday + liveOffers.length, 1))
    : availability === 'ONLINE'
    ? 0.45
    : 0.12;

  const dutyChips = (
    <View style={styles.heroDutyRow}>
      {DUTY_STATES.map((state) => {
        const selected = availability === state;
        return (
          <TouchableOpacity
            key={state}
            disabled={updatingDuty}
            onPress={() => void setDutyStatus(state)}
            activeOpacity={0.8}
            style={[
              styles.heroDutyChip,
              selected ? styles.heroDutyChipActive : styles.heroDutyChipInactive,
            ]}
          >
            <Text
              style={[
                styles.heroDutyText,
                { color: selected ? '#043C24' : 'rgba(255,255,255,0.86)' },
              ]}
            >
              {state}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  return (
    <>
      <ScrollView
        style={[styles.screen, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top + Spacing.sm, Spacing.lg) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
        }
      >
        <DashboardHeader
          title={`${getTimeGreeting()}, ${firstName}`}
          onMenuPress={() => setMenuOpen(true)}
          onNotificationPress={() => router.push('/(driver)/notifications')}
          unreadCount={data?.unreadNotifs ?? 0}
        />

        <VerificationBanner
          status={profile?.verificationStatus}
          justSubmitted={onboardingSubmitted === '1'}
          onPress={() => router.push('/(onboarding)/verification-status')}
        />

        <HeroStatusCard
          label={heroLabel}
          headline={heroHeadline}
          progress={heroProgress}
          rightBadge={
            active ? (
              <View style={styles.heroDotPill}>
                <Ionicons name="navigate" size={11} color="#FFFFFF" />
                <Text style={styles.heroDotText}>Open</Text>
              </View>
            ) : (
              <TouchableOpacity
                disabled={updatingDuty}
                onPress={() =>
                  void setDutyStatus(availability === 'ONLINE' ? 'OFFLINE' : 'ONLINE')
                }
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={`Switch duty status from ${availability}`}
                style={styles.heroDotPill}
              >
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        availability === 'ONLINE'
                          ? '#4ADE80'
                          : availability === 'BUSY'
                          ? '#FBBF24'
                          : '#CBD5E1',
                    },
                  ]}
                />
                <Text style={styles.heroDotText}>{availability}</Text>
              </TouchableOpacity>
            )
          }
          onPress={() => {
            if (active) {
              router.push({ pathname: '/shared/delivery/[id]', params: { id: active.id } });
            } else {
              router.push('/(driver)/deliveries');
            }
          }}
        />

        {tracker.permissionStatus === 'denied' ? (
          <TouchableOpacity
            onPress={() => void Linking.openSettings()}
            activeOpacity={0.85}
            style={[
              styles.alertStrip,
              { backgroundColor: theme.warningBg, borderColor: theme.warning + '55' },
            ]}
          >
            <Ionicons name="warning-outline" size={17} color={theme.warning} />
            <Text style={[styles.alertStripText, { color: theme.warning }]}>
              Location permission is off — tap to enable GPS for dispatch.
            </Text>
            <Ionicons name="chevron-forward" size={15} color={theme.warning} />
          </TouchableOpacity>
        ) : pendingCod > 0 ? (
          <TouchableOpacity
            onPress={() => router.push('/(driver)/earnings')}
            activeOpacity={0.85}
            style={[
              styles.alertStrip,
              { backgroundColor: theme.warningBg, borderColor: theme.warning + '55' },
            ]}
          >
            <Ionicons name="wallet-outline" size={17} color={theme.warning} />
            <Text style={[styles.alertStripText, { color: theme.warning }]}>
              COD reconciliation due: ETB {Number(pendingCod).toLocaleString()}
            </Text>
            <Ionicons name="chevron-forward" size={15} color={theme.warning} />
          </TouchableOpacity>
        ) : null}

        <DashboardSearchPill
          placeholder="Search deliveries and freight"
          onPress={() => router.push('/(driver)/deliveries')}
        />

        <QuickActionGrid items={quickActions} />

        {liveOffers.length > 0 ? (
          <>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Incoming requests ({liveOffers.length})
              </Text>
              <TouchableOpacity onPress={() => router.push('/(driver)/deliveries')}>
                <Text style={[styles.seeAll, { color: theme.primary }]}>See all</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.listStack, { marginBottom: Spacing.xl }]}>
              {liveOffers.slice(0, 3).map(({ offer: o, secondsLeft }) => {
                const sub = [
                  o.buyerName || 'Customer',
                  o.distanceKm != null ? `${o.distanceKm} km` : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const timer =
                  o.expiresAt || o.secondsLeft != null
                    ? formatOfferCountdown(secondsLeft)
                    : 'Open';
                return (
                  <DashboardActivityRow
                    key={o.offerId || o.jobId}
                    icon="bicycle-outline"
                    title={o.product || `Job ${String(o.jobId).slice(0, 8)}`}
                    subtitle={sub}
                    rightText={
                      o.deliveryFee != null
                        ? `ETB ${Number(o.deliveryFee).toLocaleString()}`
                        : undefined
                    }
                    rightSubtext={timer}
                    rightColor={theme.primary}
                    footer={
                      <View style={styles.offerBtnRow}>
                        <TouchableOpacity
                          disabled={!isVerified}
                          onPress={() =>
                            isVerified
                              ? void act(() => workerApi.acceptOffer(o.offerId), 'Accept')
                              : router.push('/(onboarding)/verification-status')
                          }
                          style={[
                            styles.offerAcceptBtn,
                            { backgroundColor: isVerified ? theme.primary : theme.surfaceAlt },
                          ]}
                        >
                          <Text
                            style={[
                              styles.offerAcceptText,
                              { color: isVerified ? theme.primaryOnDarkText : theme.textMuted },
                            ]}
                          >
                            {isVerified ? 'Accept Job' : 'Verify First'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => void act(() => workerApi.rejectOffer(o.offerId), 'Decline')}
                          style={[styles.offerDeclineBtn, { borderColor: theme.danger }]}
                        >
                          <Text style={[styles.offerDeclineText, { color: theme.danger }]}>
                            Decline
                          </Text>
                        </TouchableOpacity>
                      </View>
                    }
                  />
                );
              })}
            </View>
          </>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent deliveries</Text>
          <TouchableOpacity onPress={() => router.push('/(driver)/deliveries')}>
            <Text style={[styles.seeAll, { color: theme.primary }]}>See all</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.listStack}>
          {active ? (
            <DashboardActivityRow
              icon="navigate-outline"
              title={active.product || active.orderNumber || `Trip ${String(active.id).slice(0, 8)}`}
              subtitle={formatAddress(
                active.dropoffAddress || active.deliveryAddress || active.dropoff
              )}
              rightText={active.status ? active.status.replace(/_/g, ' ') : 'Active'}
              rightColor={theme.primary}
              onPress={() =>
                router.push({ pathname: '/shared/delivery/[id]', params: { id: active.id } })
              }
            />
          ) : null}

          {recentActivity.length > 0 ? (
            recentActivity.slice(0, 3).map((a) => (
              <DashboardActivityRow
                key={a.id}
                icon={a.status === 'DELIVERED' ? 'checkmark-circle-outline' : 'cube-outline'}
                title={a.product || activityTitle(a.status)}
                subtitle={[
                  activityTitle(a.status),
                  a.occurredAt
                    ? new Date(a.occurredAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Today',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                rightText={
                  a.deliveryFee != null
                    ? `ETB ${Number(a.deliveryFee).toLocaleString()}`
                    : undefined
                }
              />
            ))
          ) : !active ? (
            <DashboardActivityRow
              icon="bicycle-outline"
              title={availability === 'ONLINE' ? 'Waiting for nearby jobs' : 'Switch to ONLINE'}
              subtitle={
                availability === 'ONLINE'
                  ? 'Nearby pickups and freight loads will appear here'
                  : 'Open the menu to change your duty status'
              }
              onPress={() => setMenuOpen(true)}
            />
          ) : null}
        </View>

        <View style={{ height: Spacing.xxl }} />
      </ScrollView>

      <DashboardQuickMenuModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        userName={user?.fullName || 'Delivery Partner'}
        userRoleLabel={profile?.vehiclePlate || vehicleLabel}
        avatarUrl={user?.avatarUrl}
        items={menuItems}
        headerSlot={
          <View style={[styles.menuDutyBox, { backgroundColor: '#043C24' }]}>
            <Text style={styles.menuDutyTitle}>Duty Status</Text>
            {dutyChips}
          </View>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  heroDotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  heroDotText: {
    color: '#FFFFFF',
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  alertStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    marginBottom: Spacing.md,
  },
  alertStripText: {
    flex: 1,
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: FontSize.lg + 1,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  seeAll: {
    fontSize: FontSize.xs + 1,
    fontWeight: '700',
  },
  listStack: {
    gap: Spacing.md,
  },
  offerBtnRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  offerAcceptBtn: {
    flex: 1,
    borderRadius: Radius.md,
    paddingVertical: 9,
    alignItems: 'center',
  },
  offerAcceptText: {
    fontSize: FontSize.xs + 1,
    fontWeight: '800',
  },
  offerDeclineBtn: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: 9,
    alignItems: 'center',
  },
  offerDeclineText: {
    fontSize: FontSize.xs + 1,
    fontWeight: '800',
  },
  menuDutyBox: {
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  menuDutyTitle: {
    color: 'rgba(236, 253, 245, 0.85)',
    fontSize: FontSize.xs,
    fontWeight: '700',
    marginBottom: Spacing.sm,
  },
  heroDutyRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  heroDutyChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  heroDutyChipActive: {
    backgroundColor: '#FFFFFF',
  },
  heroDutyChipInactive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  heroDutyText: {
    fontSize: 11,
    fontWeight: '800',
  },
});

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDriverLocationTracker } from '../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { logisticsApi } from '../../services/logisticsApi';
import { workerApi } from '../../services/workerApi';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import {
  INTERCITY_ACTIVE_STATUSES,
  NEXT_SHIPMENT_MILESTONE,
} from '../../utils/driverValidation';
import { executeOrQueueOffline } from '../../utils/offlineDispatch';
import { BottomSheetModal } from '../../components/BottomSheetModal';
import { ChipSelector } from '../../components/ChipSelector';
import { StatCard } from '../../components/cards';
import { OfflineQueueBanner } from '../../components/driver/OfflineQueueBanner';
import { LocationStatusBadge } from '../../components/map/LocationStatusBadge';
import { Button, Card, EmptyState, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import {
  IntercityShipment,
  IntercityShipmentPickup,
  WorkerFreightEarnings,
  WorkerProfile,
} from '../../types';

type IntercityTab = 'available' | 'shipments' | 'earnings';

const INCIDENT_TYPES = [
  { value: 'DELAY', label: 'Traffic / Road Delay' },
  { value: 'MECHANICAL', label: 'Mechanical Issue' },
  { value: 'WEATHER', label: 'Weather Disruption' },
  { value: 'CHECKPOINT', label: 'Checkpoint Hold' },
] as const;

const INCIDENT_SEVERITIES = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
] as const;

interface IntercityPayload {
  profile: WorkerProfile | null;
  available: IntercityShipment[];
  workerVerified: boolean;
  metaMessage: string | null;
  myShipments: IntercityShipment[];
  earnings: WorkerFreightEarnings | null;
}

export default function DriverIntercityScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { tab } = useLocalSearchParams<{ tab?: IntercityTab }>();

  const [subTab, setSubTab] = useState<IntercityTab>(
    tab === 'shipments' || tab === 'earnings' ? tab : 'available'
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const [releaseTarget, setReleaseTarget] = useState<IntercityShipment | null>(null);
  const [releaseReason, setReleaseReason] = useState('');

  const [incidentTarget, setIncidentTarget] = useState<IntercityShipment | null>(null);
  const [incType, setIncType] = useState<string>('DELAY');
  const [incSeverity, setIncSeverity] = useState<string>('MEDIUM');
  const [incTitle, setIncTitle] = useState('');
  const [incDesc, setIncDesc] = useState('');
  const [incDelayHours, setIncDelayHours] = useState('2');

  useEffect(() => {
    if (tab === 'available' || tab === 'shipments' || tab === 'earnings') {
      setSubTab(tab);
    }
  }, [tab]);

  const fetchFreightData = useCallback(async (): Promise<IntercityPayload> => {
    const [profRes, availRes, shipRes, earnRes] = await Promise.all([
      workerApi.profile().catch(() => null),
      logisticsApi.getAvailableShipments().catch(() => null),
      logisticsApi.getWorkerShipments().catch(() => null),
      logisticsApi.getWorkerEarnings().catch(() => null),
    ]);

    const profEnvelope = unwrapResponse<{ profile?: WorkerProfile } & WorkerProfile>(profRes);
    const profile = profEnvelope?.profile ?? profEnvelope ?? null;

    const meta = (availRes as { meta?: Record<string, unknown> } | null)?.meta;
    const workerVerified =
      typeof meta?.workerVerified === 'boolean'
        ? meta.workerVerified
        : String(profile?.verificationStatus || '').toUpperCase() === 'VERIFIED';

    return {
      profile,
      available: extractList<IntercityShipment>(availRes, 'shipments'),
      workerVerified,
      metaMessage: typeof meta?.message === 'string' ? meta.message : null,
      myShipments: extractList<IntercityShipment>(shipRes, 'shipments'),
      earnings: unwrapResponse<WorkerFreightEarnings>(earnRes),
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchFreightData,
    'Failed to load inter-city freight.'
  );

  const myShipments = data?.myShipments ?? [];
  const activeRun = myShipments.find((s) =>
    (INTERCITY_ACTIVE_STATUSES as readonly string[]).includes(String(s.status || '').toUpperCase())
  );
  const tracker = useDriverLocationTracker({
    enabled: Boolean(activeRun?.id),
    shipmentId: activeRun?.id,
  });

  if (loading && !data) return <LoadingView label="Loading inter-city freight…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const profile = data?.profile;
  const available = data?.available ?? [];
  const earnings = data?.earnings;
  const settlements = earnings?.settlements ?? [];
  const summary = earnings?.summary;

  const isTruckType = profile
    ? ['PICKUP_TRUCK', 'TRUCK'].includes(String(profile.vehicleType || '').toUpperCase())
    : false;
  const isVerified =
    data?.workerVerified ||
    String(profile?.verificationStatus || '').toUpperCase() === 'VERIFIED';

  const captureCoords = async (): Promise<{ latitude?: number; longitude?: number }> => {
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted') return {};
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
    } catch {
      return {};
    }
  };

  const handleClaim = (shipment: IntercityShipment) => {
    Alert.alert(
      `Claim #${shipment.trackingNumber}?`,
      `${shipment.originCityName || 'Origin'} → ${shipment.destinationCityName || 'Destination'} · ETB ${Number(shipment.totalTransportCost || 0).toLocaleString()}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Claim Load',
          onPress: async () => {
            setBusyId(shipment.id);
            try {
              await logisticsApi.acceptShipment(shipment.id);
              showToast(`Claimed #${shipment.trackingNumber}! Proceed to pickup gate.`, 'success');
              setSubTab('shipments');
              reload();
            } catch (e) {
              Alert.alert('Could not claim shipment', getErrorMessage(e, 'Try refreshing loads.'));
              reload();
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  const handleConfirmGatePickup = async (
    shipment: IntercityShipment,
    pickup: IntercityShipmentPickup
  ) => {
    const qty = Number(pickup.collectedQuantityKg || shipment.totalCargoWeightKg || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      Alert.alert(
        'Weight missing',
        'Ask the farmer to confirm gate scale weight before marking this stop loaded.'
      );
      return;
    }

    setBusyId(pickup.id);
    try {
      const payload = {
        collectedQuantityKg: qty,
        cargoCondition: pickup.cargoCondition || 'GOOD',
        notes: 'Weight and cargo quality verified at farm gate by carrier.',
      };
      const outcome = await executeOrQueueOffline({
        userId: user?.id,
        actionType: 'GATE_HANDOVER',
        endpoint: `/api/logistics/shipments/${encodeURIComponent(shipment.id)}/pickups/${encodeURIComponent(pickup.id)}/confirm`,
        method: 'POST',
        payload,
        label: `Gate pickup #${pickup.pickupSequence} (${shipment.trackingNumber})`,
        execute: () => logisticsApi.confirmPickup(shipment.id, pickup.id, payload),
      });
      if (outcome.mode === 'queued') {
        showToast('Offline — farm gate confirmation queued.', 'warning');
      } else {
        showToast(`Farm Stop #${pickup.pickupSequence} confirmed loaded.`, 'success');
        reload();
      }
    } catch (e) {
      Alert.alert('Pickup error', getErrorMessage(e, 'Could not confirm gate handover.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvanceMilestone = async (shipment: IntercityShipment, nextStatus: string, label: string) => {
    setBusyId(shipment.id);
    try {
      const coords = await captureCoords();
      const payload = { status: nextStatus, ...coords };
      const outcome = await executeOrQueueOffline({
        userId: user?.id,
        actionType: 'INTERCITY_MILESTONE',
        endpoint: `/api/logistics/shipments/${encodeURIComponent(shipment.id)}/milestone`,
        method: 'POST',
        payload,
        label: `${label} (#${shipment.trackingNumber})`,
        execute: () => logisticsApi.updateMilestone(shipment.id, payload),
      });
      if (outcome.mode === 'queued') {
        showToast(`Offline — "${label}" queued for sync.`, 'warning');
      } else {
        showToast(`Shipment updated to ${nextStatus.replace(/_/g, ' ')}.`, 'success');
        reload();
      }
    } catch (e) {
      Alert.alert('Milestone update failed', getErrorMessage(e, 'Could not update milestone.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleReleaseSubmit = async () => {
    if (!releaseTarget) return;
    if (releaseReason.trim().length < 4) {
      Alert.alert('Reason required', 'Briefly explain why you are releasing this load.');
      return;
    }
    setBusyId(releaseTarget.id);
    try {
      await logisticsApi.rejectShipment(releaseTarget.id, releaseReason.trim());
      showToast(`Load #${releaseTarget.trackingNumber} released to marketplace.`, 'info');
      setReleaseTarget(null);
      setReleaseReason('');
      reload();
    } catch (e) {
      Alert.alert('Release failed', getErrorMessage(e, 'Could not release load.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleIncidentSubmit = async () => {
    if (!incidentTarget) return;
    if (incTitle.trim().length < 3) {
      Alert.alert('Title required', 'Enter a short headline for the highway incident.');
      return;
    }
    setBusyId(incidentTarget.id);
    try {
      const coords = await captureCoords();
      const delayNum = Number(incDelayHours);
      const payload = {
        type: incType,
        severity: incSeverity,
        title: incTitle.trim(),
        description: incDesc.trim() || undefined,
        ...(Number.isFinite(delayNum) && delayNum >= 0 ? { estimatedDelayHours: delayNum } : {}),
        ...coords,
      };
      const outcome = await executeOrQueueOffline({
        userId: user?.id,
        actionType: 'INCIDENT_REPORT',
        endpoint: `/api/logistics/shipments/${encodeURIComponent(incidentTarget.id)}/incidents`,
        method: 'POST',
        payload,
        label: `Highway incident (#${incidentTarget.trackingNumber})`,
        execute: () => logisticsApi.reportIncident(incidentTarget.id, payload),
      });
      setIncidentTarget(null);
      setIncTitle('');
      setIncDesc('');
      if (outcome.mode === 'queued') {
        showToast('Offline — highway incident queued for sync.', 'warning');
      } else {
        showToast('Highway incident reported to logistics control.', 'success');
        reload();
      }
    } catch (e) {
      Alert.alert('Report failed', getErrorMessage(e, 'Could not submit highway incident.'));
    } finally {
      setBusyId(null);
    }
  };

  const capKg = Number(profile?.vehicleCapacityKg || 0);
  const volM3 =
    profile?.usableCargoVolumeM3 ?? Math.max(1, Number((capKg / 180).toFixed(1)));

  const tabs: readonly { value: IntercityTab; label: string }[] = [
    { value: 'available', label: `Open Loads (${available.length})` },
    { value: 'shipments', label: `My Runs (${myShipments.length})` },
    { value: 'earnings', label: 'Settlements' },
  ];

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm),
          paddingBottom: insets.bottom + 80,
        },
      ]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
      }
    >
      <ScreenHeader
        title="Inter-City Freight"
        subtitle="Bulk agricultural corridors & multi-stop highway runs"
        right={
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </TouchableOpacity>
        }
      />

      <Card style={{ marginBottom: Spacing.md }}>
        <View style={styles.capGrid}>
          <View style={[styles.capTile, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Text style={[styles.capLabel, { color: theme.textMuted }]}>Vehicle</Text>
            <Text style={[styles.capValue, { color: theme.text }]} numberOfLines={1}>
              {profile?.vehicleType ? profile.vehicleType.replace(/_/g, ' ') : 'Unset'}
            </Text>
          </View>
          <View style={[styles.capTile, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Text style={[styles.capLabel, { color: theme.textMuted }]}>Capacity</Text>
            <Text style={[styles.capValue, { color: theme.text }]}>
              {capKg} kg ({volM3} m³)
            </Text>
          </View>
          <View style={[styles.capTile, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Text style={[styles.capLabel, { color: theme.textMuted }]}>Cold Chain</Text>
            <Text style={[styles.capValue, { color: profile?.hasRefrigeration ? theme.info : theme.text }]}>
              {profile?.hasRefrigeration ? 'Reefer Ready' : 'Dry Cargo'}
            </Text>
          </View>
          <View style={[styles.capTile, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Text style={[styles.capLabel, { color: theme.textMuted }]}>Clearance</Text>
            <Text
              style={[
                styles.capValue,
                { color: isVerified && isTruckType ? theme.success : theme.warning },
              ]}
            >
              {isVerified && isTruckType
                ? 'Eligible'
                : !isVerified
                ? 'Unverified'
                : 'Truck Needed'}
            </Text>
          </View>
        </View>

        {!isTruckType ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: theme.warningBg, borderColor: theme.warning },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={16} color={theme.warning} />
            <Text style={[styles.noticeText, { color: theme.text }]}>
              Only accounts registered with a Pickup Truck or Heavy Truck can haul inter-city bulk corridors.
            </Text>
          </View>
        ) : null}
      </Card>

      {activeRun ? (
        <View style={{ marginBottom: Spacing.sm }}>
          <LocationStatusBadge
            freshness={tracker.isOffline ? 'OFFLINE' : tracker.isStreaming ? 'LIVE' : 'REVOKED'}
            accuracyMeters={tracker.lastAccuracy}
            recordedAt={tracker.lastSentAt}
            queuedCount={tracker.queuedCount}
            backgroundActive={tracker.backgroundEnabled}
          />
        </View>
      ) : null}

      <OfflineQueueBanner onFlushed={reload} />

      <View style={{ marginBottom: Spacing.md }}>
        <ChipSelector options={tabs} value={subTab} onChange={setSubTab} horizontal />
      </View>

      {subTab === 'available' && (
        <View style={styles.sectionGap}>
          {!isVerified ? (
            <Card>
              <Text style={[styles.warnTitle, { color: theme.warning }]}>
                Account Verification Required
              </Text>
              <Text style={[styles.muted, { color: theme.textSecondary }]}>
                {data?.metaMessage ||
                  'Complete courier verification before claiming inter-city bulk freight shipments.'}
              </Text>
              <Button
                title="View Verification Status"
                onPress={() => router.push('/(onboarding)/verification-status')}
                style={{ marginTop: Spacing.md }}
              />
            </Card>
          ) : available.length === 0 ? (
            <EmptyState
              icon="cube-outline"
              title="No open corridor loads"
              subtitle="Confirmed inter-city bulk shipments with fixed guaranteed payout appear here."
            />
          ) : (
            available.map((s) => (
              <Card key={s.id} style={styles.runCard}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.trackingNum, { color: theme.text }]}>
                      #{s.trackingNumber}
                    </Text>
                    <Text style={[styles.corridorText, { color: theme.primary }]}>
                      {s.originCityName || 'Origin'} → {s.destinationCityName || 'Destination'}
                    </Text>
                  </View>
                  <View style={[styles.pricePill, { backgroundColor: theme.primaryTint }]}>
                    <Text style={[styles.priceText, { color: theme.primary }]}>
                      ETB {Number(s.totalTransportCost || 0).toLocaleString()}
                    </Text>
                  </View>
                </View>

                <View style={[styles.specStrip, { backgroundColor: theme.surfaceAlt }]}>
                  <Text style={[styles.specItem, { color: theme.textSecondary }]}>
                    {s.totalCargoWeightKg ?? 0} kg
                  </Text>
                  <Text style={[styles.specItem, { color: theme.textSecondary }]}>
                    {s.totalCargoVolumeM3 ?? 0} m³
                  </Text>
                  <Text style={[styles.specItem, { color: theme.textSecondary }]}>
                    {s.pickups?.length || 1} farm stop(s)
                  </Text>
                </View>

                {s.requiresColdChain ? (
                  <View style={[styles.tagRow, { backgroundColor: theme.infoBg }]}>
                    <Ionicons name="snow-outline" size={14} color={theme.info} />
                    <Text style={[styles.tagText, { color: theme.info }]}>
                      Cold-Chain Refrigeration Required
                    </Text>
                  </View>
                ) : null}

                {s.vehicleCompatibilityHint ? (
                  <View
                    style={[
                      styles.noticeBox,
                      { backgroundColor: theme.dangerBg, borderColor: theme.danger },
                    ]}
                  >
                    <Ionicons name="warning-outline" size={15} color={theme.danger} />
                    <Text style={[styles.noticeText, { color: theme.danger }]}>
                      {s.vehicleCompatibilityHint}
                    </Text>
                  </View>
                ) : null}

                <Button
                  title={
                    s.isCompatibleWithVehicle
                      ? 'Claim Inter-City Freight Load'
                      : 'Vehicle Specs Incompatible'
                  }
                  disabled={!s.isCompatibleWithVehicle || busyId === s.id}
                  loading={busyId === s.id}
                  onPress={() => handleClaim(s)}
                  style={{ marginTop: Spacing.sm }}
                />
              </Card>
            ))
          )}
        </View>
      )}

      {subTab === 'shipments' && (
        <View style={styles.sectionGap}>
          {myShipments.length === 0 ? (
            <EmptyState
              icon="bus-outline"
              title="No claimed freight runs"
              subtitle="Claim a shipment from Open Loads to start highway hauling."
            />
          ) : (
            myShipments.map((s) => {
              const upper = String(s.status || '').toUpperCase();
              const next = NEXT_SHIPMENT_MILESTONE[upper] || null;
              const canRelease = ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'FAILED'].includes(upper);
              const canIncident = !['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED'].includes(upper);

              return (
                <Card key={s.id} style={styles.runCard}>
                  <View style={styles.cardHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.trackingNum, { color: theme.text }]}>
                        #{s.trackingNumber}
                      </Text>
                      <Text style={[styles.corridorText, { color: theme.primary }]}>
                        {s.originCityName || 'Origin'} → {s.destinationCityName || 'Destination'}
                      </Text>
                      <Text style={[styles.muted, { color: theme.textSecondary }]}>
                        {s.totalCargoWeightKg ?? 0} kg · ETB{' '}
                        {Number(s.totalTransportCost || 0).toLocaleString()}
                      </Text>
                    </View>
                    <StatusBadge status={s.status} />
                  </View>

                  {Array.isArray(s.pickups) && s.pickups.length > 0 ? (
                    <View
                      style={[
                        styles.pickupsBox,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                      ]}
                    >
                      <Text style={[styles.pickupHeading, { color: theme.text }]}>
                        Farm Gate Pickups ({s.pickups.length})
                      </Text>
                      {s.pickups.map((p) => {
                        const loaded =
                          p.driverConfirmed || String(p.status || '').toUpperCase() === 'LOADED';
                        return (
                          <View
                            key={p.id}
                            style={[styles.pickupRow, { borderTopColor: theme.border }]}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.pickupAddr, { color: theme.text }]}>
                                Stop #{p.pickupSequence}: {p.pickupAddress}
                              </Text>
                              <Text style={[styles.pickupMeta, { color: theme.textSecondary }]}>
                                {p.collectedQuantityKg ?? s.totalCargoWeightKg ?? 0} kg
                              </Text>
                            </View>
                            {loaded ? (
                              <View style={[styles.loadedBadge, { backgroundColor: theme.successBg }]}>
                                <Text style={[styles.loadedText, { color: theme.success }]}>
                                  Loaded
                                </Text>
                              </View>
                            ) : (
                              <TouchableOpacity
                                disabled={busyId === p.id}
                                onPress={() => void handleConfirmGatePickup(s, p)}
                                style={[styles.gateBtn, { backgroundColor: theme.primary }]}
                              >
                                <Text style={[styles.gateBtnText, { color: theme.primaryOnDarkText }]}>
                                  {busyId === p.id ? 'Saving…' : 'Confirm Gate'}
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  ) : null}

                  {upper === 'UNLOADING' ? (
                    <View
                      style={[
                        styles.noticeBox,
                        { backgroundColor: theme.infoBg, borderColor: theme.info },
                      ]}
                    >
                      <Ionicons name="key-outline" size={16} color={theme.info} />
                      <Text style={[styles.noticeText, { color: theme.info }]}>
                        Buyer must enter their 6-digit Delivery OTP &amp; scale weight to unlock settlement.
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.actionsWrap}>
                    {next ? (
                      <Button
                        title={busyId === s.id ? 'Updating…' : next.label}
                        loading={busyId === s.id}
                        disabled={busyId === s.id}
                        onPress={() => void handleAdvanceMilestone(s, next.status, next.label)}
                      />
                    ) : null}
                    <View style={styles.secondaryRow}>
                      {canIncident ? (
                        <Button
                          title="Report Highway Incident"
                          variant="outline"
                          onPress={() => setIncidentTarget(s)}
                          style={{ flex: 1 }}
                        />
                      ) : null}
                      {canRelease ? (
                        <Button
                          title="Release Load"
                          variant="danger"
                          onPress={() => setReleaseTarget(s)}
                          style={{ flex: 1 }}
                        />
                      ) : null}
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </View>
      )}

      {subTab === 'earnings' && (
        <View style={styles.sectionGap}>
          <View style={styles.kpiRow}>
            <StatCard
              label="Settled"
              value={`ETB ${Number(summary?.totalEarned ?? 0).toLocaleString()}`}
              icon="checkmark-circle"
            />
            <StatCard
              label="Eligible"
              value={`ETB ${Number(summary?.eligibleForPayout ?? 0).toLocaleString()}`}
              icon="cash"
            />
          </View>
          <View style={styles.kpiRow}>
            <StatCard
              label="In Escrow"
              value={`ETB ${Number(summary?.pendingSettlement ?? 0).toLocaleString()}`}
              icon="time"
              tint={theme.warningBg}
            />
            <StatCard
              label="Disputed"
              value={`ETB ${Number(summary?.heldDisputed ?? 0).toLocaleString()}`}
              icon="alert-circle"
              tint={theme.dangerBg}
            />
          </View>

          <Card>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Freight Settlements</Text>
            {settlements.length === 0 ? (
              <Text style={[styles.muted, { color: theme.textMuted }]}>
                No inter-city freight settlements recorded yet.
              </Text>
            ) : (
              settlements.map((st) => (
                <View key={st.id} style={[styles.settleRow, { borderTopColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.trackingNum, { color: theme.text }]}>
                      #{st.shipment?.trackingNumber || 'N/A'}
                    </Text>
                    <Text style={[styles.muted, { color: theme.textSecondary }]}>
                      {st.shipment?.originCityName || 'Origin'} →{' '}
                      {st.shipment?.destinationCityName || 'Destination'}
                    </Text>
                    <Text style={[styles.settlePay, { color: theme.primary }]}>
                      Net: ETB {Number(st.netCarrierPayout ?? 0).toLocaleString()} (Gross{' '}
                      {Number(st.transportAmount ?? 0).toLocaleString()})
                    </Text>
                  </View>
                  <StatusBadge status={st.status} />
                </View>
              ))
            )}
          </Card>
        </View>
      )}

      <BottomSheetModal
        visible={Boolean(releaseTarget)}
        title={`Release #${releaseTarget?.trackingNumber || ''}`}
        subtitle="Return shipment to dispatch pool before farm pickup"
        onClose={() => setReleaseTarget(null)}
        footer={
          <Button
            title="Confirm Release"
            variant="danger"
            loading={Boolean(releaseTarget && busyId === releaseTarget.id)}
            onPress={() => void handleReleaseSubmit()}
          />
        }
      >
        <Input
          label="Reason *"
          value={releaseReason}
          onChangeText={setReleaseReason}
          placeholder="Explain why you need to release this shipment…"
          multiline
          numberOfLines={3}
          style={{ minHeight: 80, textAlignVertical: 'top' }}
        />
      </BottomSheetModal>

      <BottomSheetModal
        visible={Boolean(incidentTarget)}
        title={`Highway Incident (#${incidentTarget?.trackingNumber || ''})`}
        subtitle="Alert logistics control and buyer immediately"
        onClose={() => setIncidentTarget(null)}
        footer={
          <Button
            title="Submit Highway Alert"
            loading={Boolean(incidentTarget && busyId === incidentTarget.id)}
            onPress={() => void handleIncidentSubmit()}
          />
        }
      >
        <View style={{ gap: Spacing.xs }}>
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Incident Type</Text>
          <ChipSelector options={INCIDENT_TYPES} value={incType} onChange={setIncType} />
        </View>
        <View style={{ gap: Spacing.xs }}>
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Severity</Text>
          <ChipSelector
            options={INCIDENT_SEVERITIES}
            value={incSeverity}
            onChange={setIncSeverity}
            horizontal
          />
        </View>
        <Input
          label="Title *"
          value={incTitle}
          onChangeText={setIncTitle}
          placeholder="e.g. Modjo highway traffic closure"
        />
        <Input
          label="Estimated Delay (hours)"
          value={incDelayHours}
          onChangeText={setIncDelayHours}
          keyboardType="numeric"
        />
        <Input
          label="Details (Optional)"
          value={incDesc}
          onChangeText={setIncDesc}
          placeholder="Additional context for dispatch & buyer…"
          multiline
          numberOfLines={3}
          style={{ minHeight: 72, textAlignVertical: 'top' }}
        />
      </BottomSheetModal>

      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  capTile: {
    width: '48%',
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  capLabel: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  capValue: { fontSize: FontSize.xs, fontWeight: '800', marginTop: 2 },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    marginTop: Spacing.sm,
  },
  noticeText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600', lineHeight: 17 },
  sectionGap: { gap: Spacing.md },
  runCard: { gap: Spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm },
  trackingNum: { fontSize: FontSize.sm, fontWeight: '900' },
  corridorText: { fontSize: FontSize.sm, fontWeight: '800', marginTop: 2 },
  pricePill: { borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  priceText: { fontSize: FontSize.xs, fontWeight: '900' },
  specStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  specItem: { fontSize: FontSize.xs, fontWeight: '700' },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    alignSelf: 'flex-start',
  },
  tagText: { fontSize: 11, fontWeight: '800' },
  pickupsBox: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.xs },
  pickupHeading: { fontSize: FontSize.xs, fontWeight: '800' },
  pickupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
  },
  pickupAddr: { fontSize: FontSize.xs, fontWeight: '700' },
  pickupMeta: { fontSize: 11 },
  loadedBadge: { borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  loadedText: { fontSize: 10, fontWeight: '800' },
  gateBtn: { borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 7 },
  gateBtnText: { fontSize: 11, fontWeight: '800' },
  actionsWrap: { gap: Spacing.sm, marginTop: Spacing.xs },
  secondaryRow: { flexDirection: 'row', gap: Spacing.sm },
  kpiRow: { flexDirection: 'row', gap: Spacing.sm },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', marginBottom: Spacing.sm },
  warnTitle: { fontSize: FontSize.md, fontWeight: '800', marginBottom: 4 },
  muted: { fontSize: FontSize.xs },
  settleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
  },
  settlePay: { fontSize: FontSize.xs, fontWeight: '800', marginTop: 2 },
  fieldLabel: { fontSize: FontSize.sm, fontWeight: '600' },
});

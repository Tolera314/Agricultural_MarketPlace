import React, { useCallback, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { DeliveryStatusUpdateExtra, workerApi } from '../../../services/workerApi';
import { locationApi } from '../../../services/locationApi';
import { useDriverLocationTracker } from '../../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../../utils/format';
import { executeOrQueueOffline } from '../../../utils/offlineDispatch';
import { Button, Card, Divider, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../../components/ui';
import { LiveTrackingMap } from '../../../components/map/LiveTrackingMap';
import { LocationStatusBadge } from '../../../components/map/LocationStatusBadge';
import { OfflineQueueBanner } from '../../../components/driver/OfflineQueueBanner';
import { PickupChecklistModal } from '../../../components/driver/PickupChecklistModal';
import { ProofOfDeliveryModal } from '../../../components/driver/ProofOfDeliveryModal';
import { ReportIncidentModal } from '../../../components/driver/ReportIncidentModal';
import { FontSize, Radius, Spacing, useThemeColors } from '../../../constants/theme';
import { DeliveryJob } from '../../../types';

const NEXT: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: 'HEADING_TO_PICKUP', label: 'Head to Pickup' }],
  HEADING_TO_PICKUP: [{ status: 'PICKED_UP', label: 'Confirm Pickup Handover' }],
  PICKED_UP: [{ status: 'EN_ROUTE', label: 'Depart for Buyer' }],
  EN_ROUTE: [{ status: 'DELIVERED', label: 'Verify Recipient & Complete' }],
};

export default function DeliveryDetailScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [busy, setBusy] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [podOpen, setPodOpen] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);

  const fetchJob = useCallback(async (): Promise<DeliveryJob | null> => {
    const res = await workerApi.deliveries();
    const list = extractList<DeliveryJob>(res, 'deliveries', 'jobs');
    const exact = list.find((j) => j.id === id);
    if (exact) return exact;

    const activeRes = await workerApi.activeDelivery().catch(() => null);
    const activePayload = unwrapResponse<DeliveryJob | { delivery?: DeliveryJob; job?: DeliveryJob } | null>(activeRes);
    if (activePayload) {
      if ('delivery' in activePayload && activePayload.delivery?.id === id) return activePayload.delivery;
      if ('job' in activePayload && activePayload.job?.id === id) return activePayload.job;
      if ('id' in activePayload && activePayload.id === id) return activePayload as DeliveryJob;
    }
    return null;
  }, [id]);

  const { data: job, loading, error, reload } = useAsyncResource(
    fetchJob,
    'Failed to load delivery.'
  );

  const upperStatus = String(job?.status || '').toUpperCase();
  const isTrackingStage = ['HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'].includes(upperStatus);
  const tracker = useDriverLocationTracker({
    enabled: Boolean(job?.id && isTrackingStage),
    deliveryJobId: job?.id,
  });

  if (loading && !job) return <LoadingView label="Loading delivery…" />;
  if (error || !job) return <ErrorView message={error || 'Delivery not found.'} onRetry={reload} />;

  const status = upperStatus;
  const next = NEXT[status] || [];
  const buyerPhone = job.buyerPhone || job.customerPhone || job.recipientPhone || '';
  const items = job.items || job.orderItems || [];
  const events = job.events ?? [];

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

  const runTransition = async (nextStatus: string, label: string, notes?: string) => {
    setBusy(true);
    try {
      const coords = await captureCoords();
      const extra: DeliveryStatusUpdateExtra = {
        ...coords,
        ...(notes ? { notes } : {}),
      };
      const outcome = await executeOrQueueOffline({
        userId: user?.id,
        actionType: 'DELIVERY_STATUS',
        endpoint: `/api/worker/deliveries/${encodeURIComponent(job.id)}/status`,
        method: 'PATCH',
        payload: { status: nextStatus, ...extra },
        label: `${label} (${job.product || String(job.id).slice(0, 8)})`,
        execute: () => workerApi.updateDeliveryStatus(job.id, nextStatus, extra),
      });
      setChecklistOpen(false);
      if (outcome.mode === 'queued') {
        showToast(`Offline — "${label}" queued for automatic sync.`, 'warning');
      } else {
        showToast(`Delivery updated to ${nextStatus.replace(/_/g, ' ')}.`, 'success');
        reload();
      }
    } catch (e: unknown) {
      Alert.alert('Update failed', getErrorMessage(e, 'Could not update delivery status.'));
    } finally {
      setBusy(false);
    }
  };

  const handleActionPress = (nextStatus: string, label: string) => {
    if (nextStatus === 'DELIVERED') {
      setPodOpen(true);
      return;
    }
    if (nextStatus === 'PICKED_UP') {
      setChecklistOpen(true);
      return;
    }
    Alert.alert(label, `Update delivery to ${nextStatus.replace(/_/g, ' ')}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: label, onPress: () => void runTransition(nextStatus, label) },
    ]);
  };

  const toggleLiveTracking = async () => {
    setBusy(true);
    try {
      const loc = await tracker.captureAndSendNow().catch(() => null);
      const coords = loc
        ? { latitude: loc.coords.latitude, longitude: loc.coords.longitude, accuracy: loc.coords.accuracy ?? undefined }
        : undefined;
      if (tracker.isStreaming) {
        await locationApi.stopDeliveryTracking(job.id, coords).catch(() => {});
        await tracker.stopStreaming();
      } else {
        await locationApi.startDeliveryTracking(job.id, coords);
        await tracker.startStreaming();
      }
      reload();
    } catch (e: unknown) {
      Alert.alert('Tracking error', getErrorMessage(e, 'Could not update live tracking.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm), paddingBottom: insets.bottom + 40 },
      ]}
    >
      <ScreenHeader
        title={job.product || job.orderNumber || `Delivery ${String(job.id).slice(0, 8)}`}
        subtitle={job.createdAt ? new Date(job.createdAt).toLocaleString() : undefined}
        right={<StatusBadge status={job.status} />}
      />

      <OfflineQueueBanner onFlushed={reload} />

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Recipient</Text>
        <Divider />
        <Info
          icon="person-outline"
          label="Name"
          value={job.recipientName || job.buyerName || job.customerName || '—'}
        />
        <Info icon="call-outline" label="Phone" value={buyerPhone || '—'} />
        {buyerPhone ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => void Linking.openURL(`tel:${buyerPhone}`)}
            style={[styles.callBtn, { backgroundColor: theme.primaryTint, borderColor: theme.primary }]}
          >
            <Ionicons name="call" size={14} color={theme.primary} />
            <Text style={[styles.callBtnText, { color: theme.primary }]}>Call Buyer ({buyerPhone})</Text>
          </TouchableOpacity>
        ) : null}
      </Card>

      <Card style={{ marginVertical: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Route</Text>
        <Divider />
        <View style={styles.addrRow}>
          <Ionicons name="cube-outline" size={16} color={theme.textMuted} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={[styles.addrLabel, { color: theme.textMuted }]}>Pickup</Text>
            <Text style={[styles.addrValue, { color: theme.text }]}>
              {formatAddress(job.pickupAddress || job.pickup)}
            </Text>
          </View>
        </View>
        <View style={styles.addrRow}>
          <Ionicons name="flag-outline" size={16} color={theme.primary} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={[styles.addrLabel, { color: theme.textMuted }]}>Drop-off</Text>
            <Text style={[styles.addrValue, { color: theme.text }]}>
              {formatAddress(job.dropoffAddress || job.deliveryAddress || job.dropoff)}
            </Text>
          </View>
        </View>
        {job.distanceKm != null || job.estimatedDistanceKm != null ? (
          <Info
            icon="navigate-outline"
            label="Distance"
            value={`${job.distanceKm ?? job.estimatedDistanceKm} km`}
          />
        ) : null}
      </Card>

      <LiveTrackingMap deliveryId={job.id} orderId={job.orderId} height={220} />

      {!['DELIVERED', 'CANCELLED', 'FAILED'].includes(status) && (
        <Card style={{ marginBottom: Spacing.md }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>GPS Broadcast Telemetry</Text>
          <View style={{ marginVertical: Spacing.sm }}>
            <LocationStatusBadge
              freshness={
                tracker.isOffline
                  ? 'OFFLINE'
                  : tracker.isStreaming
                  ? 'LIVE'
                  : 'REVOKED'
              }
              accuracyMeters={tracker.lastAccuracy}
              recordedAt={tracker.lastSentAt}
              queuedCount={tracker.queuedCount}
              backgroundActive={tracker.backgroundEnabled}
            />
          </View>
          {tracker.error ? (
            <Text style={{ color: theme.danger, fontSize: FontSize.xs, marginBottom: Spacing.sm }}>
              {tracker.error}
            </Text>
          ) : null}
          {tracker.permissionStatus === 'denied' && (
            <View style={[styles.permBanner, { backgroundColor: theme.warningBg, borderColor: theme.warning }]}>
              <Text style={[styles.permText, { color: theme.warning }]}>
                GPS access denied. Enable location permission in system settings to share live tracking.
              </Text>
              <TouchableOpacity
                style={[styles.permBtn, { backgroundColor: theme.primary }]}
                onPress={() => void Linking.openSettings()}
              >
                <Text style={[styles.permBtnText, { color: theme.primaryOnDarkText }]}>Open Settings</Text>
              </TouchableOpacity>
            </View>
          )}
          <Button
            title={tracker.isStreaming ? 'Pause GPS Broadcast' : 'Start Live GPS Tracking'}
            variant={tracker.isStreaming ? 'outline' : 'secondary'}
            loading={busy}
            onPress={() => void toggleLiveTracking()}
          />
        </Card>
      )}

      {items.length > 0 && (
        <Card style={{ marginBottom: Spacing.md }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Items</Text>
          <Divider />
          {items.map((it, i) => (
            <View key={it.id || `item-${i}`} style={styles.itemRow}>
              <Text style={[styles.itemName, { color: theme.text }]}>
                {it.productName || it.name || 'Item'} ×{it.quantity ?? 1}
              </Text>
            </View>
          ))}
        </Card>
      )}

      {(job.codAmount != null || job.totalAmount != null || job.deliveryFee != null) && (
        <Card style={{ marginBottom: Spacing.md }}>
          <View style={styles.codRow}>
            <Text style={[styles.codLabel, { color: theme.text }]}>
              {job.paymentMethod === 'CASH_ON_DELIVERY'
                ? 'Cash to Collect (COD)'
                : job.codAmount != null
                ? 'Cash on Delivery'
                : 'Delivery Compensation'}
            </Text>
            <Text style={[styles.codValue, { color: theme.primary }]}>
              ETB{' '}
              {Number(
                job.paymentMethod === 'CASH_ON_DELIVERY'
                  ? job.totalAmount ?? job.codAmount ?? 0
                  : job.codAmount ?? job.deliveryFee ?? job.totalAmount ?? 0
              ).toLocaleString()}
            </Text>
          </View>
          {job.paymentMethod ? (
            <Text style={[styles.payMethod, { color: theme.textSecondary }]}>
              Payment method: {job.paymentMethod.replace(/_/g, ' ')}
              {job.deliveryFee != null && job.paymentMethod === 'CASH_ON_DELIVERY'
                ? ` · Your delivery fee: ETB ${Number(job.deliveryFee).toLocaleString()}`
                : ''}
            </Text>
          ) : null}
        </Card>
      )}

      {next.length > 0 && (
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          {next.map((a) => (
            <Button
              key={a.status}
              title={busy ? 'Updating…' : a.label}
              loading={busy}
              onPress={() => handleActionPress(a.status, a.label)}
            />
          ))}
        </View>
      )}

      {!['DELIVERED', 'CANCELLED', 'FAILED'].includes(status) && (
        <Button
          title="Report Delivery Issue / Incident"
          variant="outline"
          icon="warning-outline"
          onPress={() => setIncidentOpen(true)}
          style={{ marginTop: Spacing.md }}
        />
      )}

      {events.length > 0 && (
        <Card style={{ marginTop: Spacing.md }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Delivery Timeline</Text>
          <Divider />
          {events.map((ev) => (
            <View key={ev.id} style={[styles.eventRow, { borderTopColor: theme.border }]}>
              <View style={styles.eventHead}>
                <Text style={[styles.eventStatus, { color: theme.primary }]}>
                  {ev.status.replace(/_/g, ' ')}
                </Text>
                <Text style={[styles.eventTime, { color: theme.textMuted }]}>
                  {new Date(ev.occurredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
              {ev.notes ? (
                <Text style={[styles.eventNote, { color: theme.textSecondary }]}>{ev.notes}</Text>
              ) : null}
            </View>
          ))}
        </Card>
      )}

      <PickupChecklistModal
        visible={checklistOpen}
        job={job}
        busy={busy}
        onClose={() => setChecklistOpen(false)}
        onConfirm={() =>
          void runTransition(
            'PICKED_UP',
            'Pickup Handover',
            'Handover verified with farmer. Produce, weight, and packaging confirmed.'
          )
        }
      />

      <ProofOfDeliveryModal
        visible={podOpen}
        job={job}
        onClose={() => setPodOpen(false)}
        onCompleted={() => {
          void tracker.stopStreaming();
          reload();
        }}
      />

      <ReportIncidentModal
        visible={incidentOpen}
        jobId={job.id}
        orderId={job.orderId}
        onClose={() => setIncidentOpen(false)}
        onReported={reload}
      />

      <View style={{ height: 48 }} />
    </ScrollView>
  );
}

function Info({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  const theme = useThemeColors();
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={15} color={theme.primary} />
      <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
  infoLabel: { flex: 1, fontSize: FontSize.sm },
  infoValue: { fontSize: FontSize.sm, fontWeight: '700' },
  callBtn: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingVertical: 10,
    minHeight: 42,
  },
  callBtnText: { fontSize: FontSize.xs, fontWeight: '800' },
  addrRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: Spacing.sm },
  addrLabel: { fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase' },
  addrValue: { fontSize: FontSize.sm, marginTop: 2 },
  itemRow: { paddingVertical: 6 },
  itemName: { fontSize: FontSize.sm, fontWeight: '600' },
  codRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codLabel: { fontSize: FontSize.sm, fontWeight: '700' },
  codValue: { fontSize: FontSize.lg, fontWeight: '800' },
  payMethod: { fontSize: FontSize.xs, marginTop: 4 },
  permBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  permText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600' },
  permBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full },
  permBtnText: { fontSize: 11, fontWeight: '800' },
  eventRow: { paddingVertical: Spacing.sm, borderTopWidth: 1 },
  eventHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eventStatus: { fontSize: FontSize.xs, fontWeight: '800' },
  eventTime: { fontSize: 10 },
  eventNote: { fontSize: FontSize.xs, marginTop: 2 },
});

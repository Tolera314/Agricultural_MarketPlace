import React, { useCallback, useState } from 'react';
import { Alert, Image, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { DeliveryStatusUpdateExtra, workerApi } from '../../../services/workerApi';
import { locationApi } from '../../../services/locationApi';
import { useDriverLocationTracker } from '../../../hooks/useDriverLocationTracker';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Button, Card, Divider, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../../components/ui';
import { LiveTrackingMap } from '../../../components/map/LiveTrackingMap';
import { LocationStatusBadge } from '../../../components/map/LocationStatusBadge';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../../constants/theme';
import { DeliveryJob } from '../../../types';

const NEXT: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: 'HEADING_TO_PICKUP', label: 'Head to Pickup' }],
  HEADING_TO_PICKUP: [{ status: 'PICKED_UP', label: 'Picked Up' }],
  PICKED_UP: [{ status: 'EN_ROUTE', label: 'Start Delivery' }],
  EN_ROUTE: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
};

const INCIDENT_REASONS = [
  { code: 'FARMER_UNAVAILABLE', label: 'Farmer unavailable at pickup' },
  { code: 'BUYER_UNAVAILABLE', label: 'Buyer unreachable' },
  { code: 'ADDRESS_INACCESSIBLE', label: 'Address inaccessible' },
  { code: 'QUANTITY_MISMATCH', label: 'Quantity mismatch' },
  { code: 'DAMAGED_GOODS', label: 'Produce damaged' },
  { code: 'VEHICLE_BREAKDOWN', label: 'Vehicle breakdown' },
  { code: 'BUYER_REFUSED', label: 'Buyer refused delivery' },
  { code: 'OTHER', label: 'Other' },
];

export default function DeliveryDetailScreen() {
  const theme = useThemeColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [busy, setBusy] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [proofPhoto, setProofPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [proofBusy, setProofBusy] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentReason, setIncidentReason] = useState(INCIDENT_REASONS[0].code);
  const [incidentDesc, setIncidentDesc] = useState('');
  const [incidentPhoto, setIncidentPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [incidentTerminate, setIncidentTerminate] = useState(false);
  const [incidentBusy, setIncidentBusy] = useState(false);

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

  const pickImage = async (setter: (v: { uri: string; name: string; type: string } | null) => void) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to attach evidence.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
      aspect: [4, 3],
    });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setter({ uri: a.uri, name: a.fileName || 'proof.jpg', type: a.mimeType || 'image/jpeg' });
    }
  };

  const uploadProof = async (photo: { uri: string; name: string; type: string }, otp?: string) => {
    const up = await workerApi.uploadProof(job.id, photo.uri, photo.name, photo.type, otp);
    const d = unwrapResponse<{ secureUrl?: string; url?: string }>(up);
    return d?.secureUrl || d?.url || null;
  };

  const submitIncident = async () => {
    if (!incidentDesc.trim()) {
      Alert.alert('Description required', 'Describe what happened during this delivery.');
      return;
    }
    setIncidentBusy(true);
    try {
      const coords = await captureCoords();
      let evidenceUrl: string | undefined;
      if (incidentPhoto) {
        evidenceUrl = (await uploadProof(incidentPhoto)) || undefined;
      }
      await workerApi.reportIncident(job.id, {
        reasonCode: incidentReason,
        description: incidentDesc.trim(),
        ...(evidenceUrl ? { evidenceUrl } : {}),
        ...(coords.latitude != null ? { latitude: coords.latitude, longitude: coords.longitude } : {}),
        terminateJob: incidentTerminate,
      });
      setIncidentOpen(false);
      setIncidentDesc('');
      setIncidentPhoto(null);
      setIncidentTerminate(false);
      Alert.alert('Incident reported', 'Your report has been logged for operations review.');
      reload();
    } catch (e: unknown) {
      Alert.alert('Report failed', getErrorMessage(e, 'Could not submit incident report.'));
    } finally {
      setIncidentBusy(false);
    }
  };

  const setStatus = (s: string, label: string) => {
    if (s === 'DELIVERED' && !otpCode.trim()) {
      Alert.alert('Delivery code required', 'Enter the delivery verification code provided by the buyer.');
      return;
    }
    Alert.alert(label, `Update to ${s.replace(/_/g, ' ')}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: label,
        onPress: async () => {
          setBusy(true);
          try {
            const coords = await captureCoords();
            let proofUrl: string | undefined;
            if (s === 'DELIVERED' && proofPhoto) {
              setProofBusy(true);
              proofUrl = (await uploadProof(proofPhoto, otpCode.trim())) || undefined;
              setProofBusy(false);
            }
            const extra: DeliveryStatusUpdateExtra = {
              ...coords,
              ...(s === 'DELIVERED' ? { proofOfDeliveryCode: otpCode.trim() } : {}),
              ...(proofUrl ? { proofOfDeliveryUrl: proofUrl } : {}),
            };
            await workerApi.updateDeliveryStatus(job.id, s, extra);
            if (s === 'DELIVERED') {
              await locationApi.stopDeliveryTracking(job.id, coords as { latitude: number; longitude: number }).catch(() => {});
              await tracker.stopStreaming();
              setProofPhoto(null);
            }
            setOtpCode('');
            reload();
          } catch (e: unknown) {
            Alert.alert('Error', getErrorMessage(e, 'Update failed.'));
          } finally {
            setBusy(false);
            setProofBusy(false);
          }
        },
      },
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

  const items = job.items || job.orderItems || [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={job.product || job.orderNumber || `Delivery ${String(job.id).slice(0, 8)}`}
        subtitle={job.createdAt ? new Date(job.createdAt).toLocaleString() : undefined}
        right={<StatusBadge status={job.status} />}
      />

      <Card>
        <Text style={styles.sectionTitle}>Recipient</Text>
        <Divider />
        <Info icon="person-outline" label="Name" value={job.recipientName || job.buyerName || job.customerName || '—'} />
        <Info icon="call-outline" label="Phone" value={job.buyerPhone || job.customerPhone || job.recipientPhone || '—'} />
      </Card>

      <Card style={{ marginVertical: Spacing.md }}>
        <Text style={styles.sectionTitle}>Route</Text>
        <Divider />
        <View style={styles.addrRow}>
          <Ionicons name="cube-outline" size={16} color={Colors.textMuted} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.addrLabel}>Pickup</Text>
            <Text style={styles.addrValue}>{formatAddress(job.pickupAddress || job.pickup)}</Text>
          </View>
        </View>
        <View style={styles.addrRow}>
          <Ionicons name="flag-outline" size={16} color={Colors.primary} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.addrLabel}>Drop-off</Text>
            <Text style={styles.addrValue}>{formatAddress(job.dropoffAddress || job.deliveryAddress || job.dropoff)}</Text>
          </View>
        </View>
        {job.distanceKm != null || job.estimatedDistanceKm != null ? (
          <Info icon="navigate-outline" label="Distance" value={`${job.distanceKm ?? job.estimatedDistanceKm} km`} />
        ) : null}
      </Card>

      <LiveTrackingMap deliveryId={job.id} orderId={job.orderId} height={220} />

      {!['DELIVERED', 'CANCELLED', 'FAILED'].includes(status) && (
        <Card style={{ marginBottom: Spacing.md }}>
          <Text style={styles.sectionTitle}>GPS Broadcast Telemetry</Text>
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
          {tracker.error ? <Text style={{ color: Colors.danger, fontSize: FontSize.xs, marginBottom: Spacing.sm }}>{tracker.error}</Text> : null}
          {tracker.permissionStatus === 'denied' && (
            <View style={styles.permBanner}>
              <Text style={styles.permText}>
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
            onPress={toggleLiveTracking}
          />
        </Card>
      )}

      {items.length > 0 && (
        <Card style={{ marginBottom: Spacing.md }}>
          <Text style={styles.sectionTitle}>Items</Text>
          <Divider />
          {items.map((it, i) => (
            <View key={it.id || `item-${i}`} style={styles.itemRow}>
              <Text style={styles.itemName}>{it.productName || it.name || 'Item'} ×{it.quantity ?? 1}</Text>
            </View>
          ))}
        </Card>
      )}

      {(job.codAmount != null || job.totalAmount != null || job.deliveryFee != null) && (
        <Card style={{ marginBottom: Spacing.md }}>
          <View style={styles.codRow}>
            <Text style={styles.codLabel}>{job.codAmount != null ? 'Cash on Delivery' : 'Delivery Fee'}</Text>
            <Text style={styles.codValue}>
              ETB {Number(job.codAmount ?? job.deliveryFee ?? job.totalAmount ?? 0).toLocaleString()}
            </Text>
          </View>
        </Card>
      )}

      {next.length > 0 && (
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          {status === 'EN_ROUTE' && (
            <>
              <Input
                label="Delivery verification OTP *"
                value={otpCode}
                onChangeText={setOtpCode}
                placeholder="Enter buyer OTP code"
                keyboardType="number-pad"
              />
              <Text style={styles.photoLabel}>Proof of delivery photo (optional)</Text>
              {proofPhoto ? (
                <View style={styles.photoWrap}>
                  <Image source={{ uri: proofPhoto.uri }} style={styles.photoPreview} />
                  <TouchableOpacity style={styles.photoRemove} onPress={() => setProofPhoto(null)}>
                    <Ionicons name="close-circle" size={22} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={styles.photoBtn} onPress={() => pickImage(setProofPhoto)}>
                  <Ionicons name="camera-outline" size={16} color={Colors.primary} />
                  <Text style={styles.photoBtnText}>Attach delivery photo</Text>
                </TouchableOpacity>
              )}
            </>
          )}
          {next.map((a) => (
            <Button
              key={a.status}
              title={busy || proofBusy ? 'Updating…' : a.label}
              loading={busy || proofBusy}
              onPress={() => setStatus(a.status, a.label)}
            />
          ))}
        </View>
      )}

      <Button
        title={incidentOpen ? 'Close Incident Form' : 'Report Incident'}
        variant={incidentOpen ? 'secondary' : 'outline'}
        icon={incidentOpen ? 'close-outline' : 'warning-outline'}
        onPress={() => setIncidentOpen((v) => !v)}
        style={{ marginTop: Spacing.lg }}
      />

      {incidentOpen ? (
        <Card style={{ marginTop: Spacing.sm }}>
          <Text style={styles.sectionTitle}>Report Delivery Incident</Text>
          <Text style={styles.incidentHint}>
            Perishables must not be left unattended. File an incident if the buyer is unreachable or goods are damaged.
          </Text>
          <Text style={styles.photoLabel}>Reason</Text>
          <View style={styles.reasonWrap}>
            {INCIDENT_REASONS.map((r) => (
              <TouchableOpacity
                key={r.code}
                style={[styles.reasonChip, incidentReason === r.code && styles.reasonChipActive]}
                onPress={() => setIncidentReason(r.code)}
              >
                <Text style={[styles.reasonText, incidentReason === r.code && styles.reasonTextActive]}>{r.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={styles.incidentInput}
            placeholder="Describe the incident in detail…"
            placeholderTextColor={Colors.textMuted}
            value={incidentDesc}
            onChangeText={setIncidentDesc}
            multiline
          />
          {incidentPhoto ? (
            <View style={styles.photoWrap}>
              <Image source={{ uri: incidentPhoto.uri }} style={styles.photoPreview} />
              <TouchableOpacity style={styles.photoRemove} onPress={() => setIncidentPhoto(null)}>
                <Ionicons name="close-circle" size={22} color={Colors.danger} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.photoBtn} onPress={() => pickImage(setIncidentPhoto)}>
              <Ionicons name="camera-outline" size={16} color={Colors.primary} />
              <Text style={styles.photoBtnText}>Attach photo evidence (optional)</Text>
            </TouchableOpacity>
          )}
          <View style={styles.terminateRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.terminateLabel}>Terminate this delivery job</Text>
              <Text style={styles.incidentHint}>Mark the job as failed if it cannot be completed.</Text>
            </View>
            <Switch value={incidentTerminate} onValueChange={setIncidentTerminate} trackColor={{ true: Colors.danger }} />
          </View>
          <Button
            title="Submit Incident Report"
            variant="danger"
            icon="flag-outline"
            loading={incidentBusy}
            onPress={submitIncident}
          />
        </Card>
      ) : null}
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function Info({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={15} color={Colors.primary} />
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
  infoLabel: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary },
  infoValue: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  addrRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: Spacing.sm },
  addrLabel: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textMuted, textTransform: 'uppercase' },
  addrValue: { fontSize: FontSize.sm, color: Colors.text, marginTop: 2 },
  itemRow: { paddingVertical: 6 },
  itemName: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text },
  codRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codLabel: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  codValue: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.primary },
  permBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  permText: { flex: 1, fontSize: FontSize.xs, color: '#92400E', fontWeight: '600' },
  permBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full },
  permBtnText: { fontSize: 11, fontWeight: '800' },
  photoLabel: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.text, marginBottom: 6 },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    marginBottom: Spacing.sm,
  },
  photoBtnText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  photoWrap: { position: 'relative', alignSelf: 'flex-start', marginBottom: Spacing.sm },
  photoPreview: { width: 140, height: 100, borderRadius: Radius.sm },
  photoRemove: { position: 'absolute', top: -8, right: -8, backgroundColor: Colors.surface, borderRadius: 12 },
  incidentHint: { fontSize: FontSize.xs, color: Colors.textMuted, marginBottom: Spacing.sm, lineHeight: 16 },
  reasonWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: Spacing.sm },
  reasonChip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
  },
  reasonChipActive: { backgroundColor: Colors.dangerBg, borderColor: Colors.danger },
  reasonText: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '600' },
  reasonTextActive: { color: Colors.danger },
  incidentInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    fontSize: FontSize.sm,
    color: Colors.text,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: Spacing.sm,
  },
  terminateRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  terminateLabel: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
});

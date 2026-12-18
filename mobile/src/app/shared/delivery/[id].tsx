import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { workerApi } from '../../../services/workerApi';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../../utils/format';
import { Button, Card, Divider, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../../components/ui';
import { Colors, FontSize, Spacing } from '../../../constants/theme';
import { DeliveryJob } from '../../../types';

const NEXT: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: 'HEADING_TO_PICKUP', label: 'Head to Pickup' }],
  HEADING_TO_PICKUP: [{ status: 'PICKED_UP', label: 'Picked Up' }],
  PICKED_UP: [{ status: 'EN_ROUTE', label: 'Start Delivery' }],
  EN_ROUTE: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
};

export default function DeliveryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [busy, setBusy] = useState(false);
  const [otpCode, setOtpCode] = useState('');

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

  if (loading && !job) return <LoadingView label="Loading delivery…" />;
  if (error || !job) return <ErrorView message={error || 'Delivery not found.'} onRetry={reload} />;

  const status = String(job.status || '').toUpperCase();
  const next = NEXT[status] || [];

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
            await workerApi.updateDeliveryStatus(
              job.id,
              s,
              s === 'DELIVERED' ? { proofOfDeliveryCode: otpCode.trim() } : {}
            );
            setOtpCode('');
            reload();
          } catch (e: unknown) {
            Alert.alert('Error', getErrorMessage(e, 'Update failed.'));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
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
            <Input
              label="Delivery verification OTP *"
              value={otpCode}
              onChangeText={setOtpCode}
              placeholder="Enter buyer OTP code"
              keyboardType="number-pad"
            />
          )}
          {next.map((a) => (
            <Button key={a.status} title={busy ? 'Updating…' : a.label} loading={busy} onPress={() => setStatus(a.status, a.label)} />
          ))}
        </View>
      )}

      <Button
        title="Report Incident"
        variant="outline"
        onPress={() => Alert.alert('Report incident', 'Contact operations support if there is a delivery issue.')}
        style={{ marginTop: Spacing.lg }}
      />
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
});

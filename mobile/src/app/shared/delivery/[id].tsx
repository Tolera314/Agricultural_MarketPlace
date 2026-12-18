import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { workerApi } from '../../../services/workerApi';
import { Button, Card, Divider, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../../components/ui';
import { Colors, FontSize, Spacing } from '../../../constants/theme';

function unwrap(res: any): any { return res?.data ?? res; }
function addr(a: any): string {
  if (!a) return '—';
  if (typeof a === 'string') return a;
  return [a.name, a.street, a.city, a.kebele, a.woreda, a.region].filter(Boolean).join(', ') || a.address || '—';
}

const NEXT: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: 'PICKED_UP', label: 'Picked Up' }],
  PICKED_UP: [{ status: 'IN_TRANSIT', label: 'In Transit' }],
  IN_TRANSIT: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
  OUT_FOR_DELIVERY: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
};

export default function DeliveryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await workerApi.deliveries();
      const d = unwrap(res);
      const list = Array.isArray(d) ? d : d?.deliveries || d?.jobs || [];
      const found = list.find((j: any) => j.id === id) || (unwrap(await workerApi.activeDelivery().catch(() => null))?.delivery || null);
      setJob(found?.id === id ? found : list.find((j: any) => j.id === id) || found || null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load delivery.');
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading delivery…" />;
  if (error || !job) return <ErrorView message={error || 'Delivery not found.'} onRetry={load} />;

  const status = String(job.status || '').toUpperCase();
  const next = NEXT[status] || [];

  const setStatus = (s: string, label: string) => {
    Alert.alert(label, `Update to ${s.replace(/_/g, ' ')}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: label,
        onPress: async () => {
          setBusy(true);
          try {
            await workerApi.updateDeliveryStatus(job.id, s, {});
            load();
          } catch (e: any) { Alert.alert('Error', e?.message || 'Update failed.'); }
          finally { setBusy(false); }
        },
      },
    ]);
  };

  const items: any[] = job.items || job.orderItems || [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={job.orderNumber || `Delivery ${String(job.id).slice(0, 8)}`}
        subtitle={job.createdAt ? new Date(job.createdAt).toLocaleString() : undefined}
        right={<StatusBadge status={job.status} />}
      />

      <Card>
        <Text style={styles.sectionTitle}>Recipient</Text>
        <Divider />
        <Info icon="person-outline" label="Name" value={job.recipientName || job.customerName || '—'} />
        <Info icon="call-outline" label="Phone" value={job.customerPhone || job.recipientPhone || '—'} />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Route</Text>
        <Divider />
        <View style={styles.addrRow}>
          <Ionicons name="cube-outline" size={16} color={Colors.textMuted} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.addrLabel}>Pickup</Text>
            <Text style={styles.addrValue}>{addr(job.pickupAddress || job.pickup)}</Text>
          </View>
        </View>
        <View style={styles.addrRow}>
          <Ionicons name="flag-outline" size={16} color={Colors.primary} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.addrLabel}>Drop-off</Text>
            <Text style={styles.addrValue}>{addr(job.dropoffAddress || job.deliveryAddress || job.dropoff)}</Text>
          </View>
        </View>
        {job.distanceKm != null ? <Info icon="navigate-outline" label="Distance" value={`${job.distanceKm} km`} /> : null}
      </Card>

      {items.length > 0 && (
        <Card>
          <Text style={styles.sectionTitle}>Items</Text>
          <Divider />
          {items.map((it: any, i: number) => (
            <View key={it.id || i} style={styles.itemRow}>
              <Text style={styles.itemName}>{it.productName || it.name || 'Item'} ×{it.quantity ?? 1}</Text>
            </View>
          ))}
        </Card>
      )}

      {(job.codAmount != null || job.totalAmount != null) && (
        <Card>
          <View style={styles.codRow}>
            <Text style={styles.codLabel}>Cash on Delivery</Text>
            <Text style={styles.codValue}>ETB {Number(job.codAmount ?? job.totalAmount ?? 0).toLocaleString()}</Text>
          </View>
        </Card>
      )}

      {next.length > 0 && (
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          {next.map((a) => (
            <Button key={a.status} title={busy ? 'Updating…' : a.label} loading={busy} onPress={() => setStatus(a.status, a.label)} />
          ))}
        </View>
      )}

      <Button
        title="Report Incident"
        variant="outline"
        onPress={() => Alert.alert('Report incident', 'Use the deliveries list to report delivery issues, or contact support from your profile.')}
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

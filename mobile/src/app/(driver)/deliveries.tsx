import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { workerApi } from '../../services/workerApi';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { DeliveryJob } from '../../types';

function unwrap(res: any): any { return res?.data ?? res; }
function addr(a: any): string {
  if (!a) return '—';
  if (typeof a === 'string') return a;
  return [a.name, a.street, a.city, a.kebele, a.woreda, a.region].filter(Boolean).join(', ') || a.address || '—';
}

const NEXT_STATUS: Record<string, { status: string; label: string }[]> = {
  ASSIGNED: [{ status: 'PICKED_UP', label: 'Picked Up' }],
  PICKED_UP: [{ status: 'IN_TRANSIT', label: 'In Transit' }],
  IN_TRANSIT: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
  OUT_FOR_DELIVERY: [{ status: 'DELIVERED', label: 'Mark Delivered' }],
};

export default function DriverDeliveriesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<DeliveryJob[]>([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [batches, setBatches] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [d, b] = await Promise.all([
        workerApi.deliveries().catch(() => null),
        workerApi.corridorBatches().catch(() => null),
      ]);
      const dd = unwrap(d);
      setItems(Array.isArray(dd) ? dd : dd?.deliveries || dd?.jobs || []);
      const bd = unwrap(b);
      setBatches(Array.isArray(bd) ? bd : bd?.batches || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load deliveries.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading deliveries…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  const filtered = filter === 'ALL' ? items : items.filter((d) => String(d.status).toUpperCase() === filter);

  const shareLocation = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Location permission', 'Location permission is needed to share your position with dispatch.');
      return;
    }
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    Alert.alert('Location', `Position captured: ${loc.coords.latitude.toFixed(5)}, ${loc.coords.longitude.toFixed(5)}. Location sharing happens automatically during active deliveries.`);
  };

  const setStatus = (job: DeliveryJob, status: string, label: string) => {
    Alert.alert(label, `Update delivery ${job.orderNumber || job.id} to ${status.replace(/_/g, ' ')}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: label,
        onPress: async () => {
          setActing(job.id);
          try {
            // Attach GPS when transitioning to transit/delivered if permitted
            let extra: any = {};
            if (['IN_TRANSIT', 'DELIVERED'].includes(status)) {
              const { status: perm } = await Location.getForegroundPermissionsAsync();
              if (perm === 'granted') {
                try {
                  const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
                  extra = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
                } catch {}
              }
            }
            await workerApi.updateDeliveryStatus(job.id, status, extra);
            load();
          } catch (e: any) {
            Alert.alert('Update failed', e?.message || 'Could not update status.');
          } finally { setActing(null); }
        },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title="Deliveries"
          right={
            <TouchableOpacity style={styles.locBtn} onPress={shareLocation}>
              <Ionicons name="navigate" size={16} color={Colors.primary} />
              <Text style={styles.locText}>Share GPS</Text>
            </TouchableOpacity>
          }
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {['ALL', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'].map((f) => (
            <TouchableOpacity key={f} style={[styles.chip, filter === f && styles.chipActive]} onPress={() => setFilter(f)}>
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f.replace(/_/g, ' ')}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        ListHeaderComponent={
          batches.length > 0 ? (
            <View style={styles.batchBox} key="batches">
              <Text style={styles.batchTitle}>Corridor Batches ({batches.length})</Text>
              <Text style={styles.batchSub}>Grouped nearby deliveries — accept to claim the whole batch.</Text>
              {batches.slice(0, 2).map((b: any, i: number) => (
                <View key={b.id || i} style={styles.batchRow}>
                  <Text style={styles.batchName}>{b.name || `Batch ${i + 1}`} · {b.jobIds?.length ?? b.stops ?? '?'} stops</Text>
                  <Button
                    title="Accept"
                    variant="secondary"
                    onPress={async () => {
                      try { await workerApi.acceptCorridorBatch(b.jobIds || []); load(); }
                      catch (e: any) { Alert.alert('Error', e?.message || 'Accept failed.'); }
                    }}
                    style={{ paddingVertical: 6, paddingHorizontal: Spacing.md }}
                  />
                </View>
              ))}
            </View>
          ) : undefined
        }
        ListEmptyComponent={<EmptyState icon="bicycle-outline" title="No deliveries" subtitle="Assigned jobs will appear here." />}
        renderItem={({ item }) => {
          const drop = item.dropoffAddress || item.deliveryAddress || item.dropoff;
          const pick = item.pickupAddress || item.pickup;
          return (
            <TouchableOpacity style={styles.card} onPress={() => router.push(`/shared/delivery/${item.id}` as any)} activeOpacity={0.85}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.orderNumber || `Delivery ${String(item.id).slice(0, 8)}`}</Text>
                  <Text style={styles.cardSub}>{item.recipientName || item.customerName || 'Recipient'}</Text>
                </View>
                <StatusBadge status={item.status} />
              </View>
              <View style={styles.addrRow}>
                <Ionicons name="cube-outline" size={13} color={Colors.textMuted} />
                <Text style={styles.addrText} numberOfLines={1}>{addr(pick)}</Text>
              </View>
              <View style={styles.addrRow}>
                <Ionicons name="flag-outline" size={13} color={Colors.primary} />
                <Text style={[styles.addrText, { color: Colors.text }]} numberOfLines={1}>{addr(drop)}</Text>
              </View>
              <View style={styles.metaRow}>
                {item.codAmount != null || item.totalAmount != null ? (
                  <Text style={styles.cod}>COD ETB {Number(item.codAmount ?? item.totalAmount ?? 0).toLocaleString()}</Text>
                ) : null}
                {item.distanceKm != null ? <Text style={styles.dist}>{item.distanceKm} km</Text> : null}
              </View>
              {(NEXT_STATUS[String(item.status).toUpperCase()] || []).length > 0 && (
                <View style={styles.actionsRow}>
                  {(NEXT_STATUS[String(item.status).toUpperCase()] || []).map((a) => (
                    <Button
                      key={a.status}
                      title={acting === item.id ? 'Updating…' : a.label}
                      variant={a.status === 'DELIVERED' ? 'primary' : 'secondary'}
                      loading={acting === item.id}
                      onPress={() => setStatus(item, a.status, a.label)}
                      style={styles.actionBtn}
                    />
                  ))}
                  <Button title="Details" variant="outline" onPress={() => router.push(`/shared/delivery/${item.id}` as any)} style={styles.actionBtn} />
                </View>
              )}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  locBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.md, paddingVertical: 8, borderRadius: Radius.full, backgroundColor: Colors.primaryLight },
  locText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  chips: { gap: Spacing.sm, paddingBottom: Spacing.md },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  chipTextActive: { color: '#fff' },
  batchBox: { backgroundColor: Colors.infoBg, borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md },
  batchTitle: { fontSize: FontSize.md, fontWeight: '800', color: '#1E40AF' },
  batchSub: { fontSize: FontSize.xs, color: '#1E40AF', opacity: 0.8, marginTop: 2, marginBottom: Spacing.sm },
  batchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  batchName: { fontSize: FontSize.sm, fontWeight: '700', color: '#1E40AF', flex: 1 },
  card: { backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.lg, marginBottom: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start' },
  cardTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  cardSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  addrRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.xs },
  addrText: { fontSize: FontSize.xs, color: Colors.textSecondary, flex: 1 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm },
  cod: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  dist: { fontSize: FontSize.xs, color: Colors.textMuted },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  actionBtn: { flex: 1, paddingVertical: 8 },
});

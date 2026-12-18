import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View , TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/workerApi';
import { ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { StatCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { DeliveryJob } from '../../types';


function unwrap(res: any): any { return res?.data ?? res; }

export default function DriverDashboardScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [dash, setDash] = useState<any>(null);
  const [active, setActive] = useState<DeliveryJob | null>(null);
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [d, a, o] = await Promise.all([
        workerApi.dashboard().catch(() => null),
        workerApi.activeDelivery().catch(() => null),
        workerApi.offers().catch(() => null),
      ]);
      setDash(unwrap(d));
      const ad = unwrap(a);
      setActive(ad?.delivery || ad?.job || ad || null);
      const od = unwrap(o);
      setOffers(Array.isArray(od) ? od : od?.offers || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading deliveries…" />;
  if (error && !dash) return <ErrorView message={error} onRetry={load} />;

  const stats = dash?.stats || dash || {};

  const act = async (fn: () => Promise<any>, label: string) => {
    try { await fn(); load(); } catch (e: any) { Alert.alert('Error', e?.message || `${label} failed.`); }
  };

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={[] as any[]}
      renderItem={() => null}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
      ListHeaderComponent={
        <>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.greeting}>Hi, {user?.fullName?.split(' ')[0] || 'Driver'}</Text>
              <Text style={styles.sub}>Delivery operations</Text>
            </View>
            <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/shared/notifications' as any)}>
              <Ionicons name="notifications-outline" size={20} color={Colors.text} />
            </TouchableOpacity>
          </View>

          <ScreenHeader title="Today's Work" />
          <View style={styles.statsGrid}>
            <StatCard label="Active" value={stats.activeCount ?? (active ? 1 : 0)} icon="navigate" />
            <StatCard label="Pending" value={stats.pendingCount ?? offers.length} icon="time" tint="#FEF3C7" />
            <StatCard label="Completed" value={stats.completedCount ?? stats.todayCompleted ?? 0} icon="checkmark-done" tint="#DCFCE7" />
            <StatCard label="Earnings" value={`ETB ${Number(stats.todayEarnings ?? stats.totalEarnings ?? 0).toLocaleString()}`} icon="cash" tint="#DBEAFE" />
          </View>

          {active ? (
            <View style={styles.activeCard}>
              <View style={styles.activeTop}>
                <Ionicons name="bicycle" size={22} color="#fff" />
                <View style={{ flex: 1, marginLeft: Spacing.md }}>
                  <Text style={styles.activeTitle}>Active Delivery</Text>
                  <Text style={styles.activeSub}>{active.orderNumber || active.id} · {active.recipientName || active.customerName || 'Customer'}</Text>
                </View>
                <Text style={styles.activeStatus}>{String(active.status || '').replace(/_/g, ' ')}</Text>
              </View>
              <View style={styles.activeActions}>
                <TouchableOpacity style={styles.activeBtn} onPress={() => router.push('/(driver)/deliveries' as any)}>
                  <Text style={styles.activeBtnText}>View Details</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.noActive}>
              <Ionicons name="bicycle-outline" size={30} color={Colors.textMuted} />
              <Text style={styles.noActiveText}>No active delivery right now.</Text>
            </View>
          )}

          {offers.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>New Offers ({offers.length})</Text>
              {offers.slice(0, 3).map((o: any) => {
                const job = o.job || o.delivery || o;
                const offerId = o.id || o.offerId;
                return (
                  <View key={offerId || job.id} style={styles.offerCard}>
                    <Text style={styles.offerTitle}>{job.orderNumber || job.id}</Text>
                    <Text style={styles.offerSub}>{job.recipientName || job.customerName || ''} · {job.distanceKm ? `${job.distanceKm} km` : ''}</Text>
                    <View style={styles.offerActions}>
                      <TouchableOpacity style={styles.acceptBtn} onPress={() => act(() => workerApi.acceptOffer(offerId), 'Accept')}>
                        <Text style={styles.acceptText}>Accept</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.rejectBtn} onPress={() => act(() => workerApi.rejectOffer(offerId), 'Reject')}>
                        <Text style={styles.rejectText}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </>
          )}

          <TouchableOpacity style={styles.corridorBtn} onPress={() => router.push('/(driver)/deliveries' as any)}>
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
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  greeting: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary },
  iconBtn: { width: 40, height: 40, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  activeCard: { backgroundColor: Colors.primary, borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md },
  activeTop: { flexDirection: 'row', alignItems: 'center' },
  activeTitle: { color: '#fff', fontWeight: '800', fontSize: FontSize.md },
  activeSub: { color: '#D1FAE5', fontSize: FontSize.xs, marginTop: 2 },
  activeStatus: { color: '#fff', fontWeight: '700', fontSize: FontSize.xs, backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.full },
  activeActions: { marginTop: Spacing.md },
  activeBtn: { backgroundColor: '#fff', borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  activeBtnText: { color: Colors.primary, fontWeight: '800', fontSize: FontSize.sm },
  noActive: { backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.xl, alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md },
  noActiveText: { fontSize: FontSize.sm, color: Colors.textSecondary },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  offerCard: { backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.lg, marginBottom: Spacing.sm },
  offerTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  offerSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  offerActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  acceptBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  acceptText: { color: '#fff', fontWeight: '800', fontSize: FontSize.sm },
  rejectBtn: { flex: 1, borderWidth: 1, borderColor: Colors.danger, borderRadius: Radius.lg, paddingVertical: 10, alignItems: 'center' },
  rejectText: { color: Colors.danger, fontWeight: '800', fontSize: FontSize.sm },
  corridorBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, marginTop: Spacing.sm },
  corridorText: { color: Colors.primary, fontWeight: '700', fontSize: FontSize.sm },
});

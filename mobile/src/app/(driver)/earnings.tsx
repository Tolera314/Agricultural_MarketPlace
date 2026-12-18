import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { workerApi } from '../../services/workerApi';
import { Card, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { StatCard } from '../../components/cards';
import { Colors, FontSize, Spacing } from '../../constants/theme';

function unwrap(res: any): any { return res?.data ?? res; }

export default function DriverEarningsScreen() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [e, r] = await Promise.all([workerApi.earnings('30d').catch(() => null), workerApi.reconciliations().catch(() => null)]);
      setData({ earnings: unwrap(e), reconciliations: unwrap(r) });
    } catch (err: any) {
      setError(err?.message || 'Failed to load earnings.');
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading earnings…" />;
  if (error && !data) return <ErrorView message={error} onRetry={load} />;

  const e = data?.earnings || {};
  const recs: any[] = Array.isArray(data?.reconciliations) ? data.reconciliations : data?.reconciliations?.reconciliations || [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
    >
      <ScreenHeader title="Earnings" subtitle="Last 30 days" />
      <View style={styles.statsRow}>
        <StatCard label="Total" value={`ETB ${Number(e.total ?? e.totalEarnings ?? 0).toLocaleString()}`} icon="cash" />
        <StatCard label="This Month" value={`ETB ${Number(e.thisMonth ?? e.monthly ?? 0).toLocaleString()}`} icon="calendar" tint="#DCFCE7" />
        <StatCard label="Deliveries" value={e.deliveriesCount ?? e.count ?? '—'} icon="bicycle" tint="#DBEAFE" />
      </View>

      <Card>
        <Text style={styles.sectionTitle}>Cash Reconciliations</Text>
        {recs.length === 0 ? (
          <Text style={styles.muted}>No reconciliation records yet.</Text>
        ) : (
          recs.slice(0, 10).map((r: any) => (
            <View key={r.id} style={styles.recRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.recDate}>{r.period || r.createdAt ? new Date(r.createdAt || r.period).toLocaleDateString() : '—'}</Text>
                <Text style={styles.recAmount}>ETB {Number(r.amount ?? r.total ?? r.codCollected ?? 0).toLocaleString()}</Text>
              </View>
              <StatusBadge status={r.status || 'SUBMITTED'} />
            </View>
          ))
        )}
      </Card>
      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted },
  recRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border },
  recDate: { fontSize: FontSize.xs, color: Colors.textSecondary },
  recAmount: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
});

import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { workerApi, WorkerEarningsPeriod } from '../../services/workerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { Card, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { StatCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { CashReconciliation, CashReconciliationsPayload, WorkerEarningsReport } from '../../types';

const PERIODS: { key: WorkerEarningsPeriod; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
];

interface EarningsPayload {
  earnings: WorkerEarningsReport | null;
  reconciliations: CashReconciliation[];
  pendingTotal: number | null;
}

export default function DriverEarningsScreen() {
  const [period, setPeriod] = useState<WorkerEarningsPeriod>('month');

  const fetchEarnings = useCallback(async (): Promise<EarningsPayload> => {
    const [e, r] = await Promise.all([
      workerApi.earnings(period),
      workerApi.reconciliations().catch(() => null),
    ]);
    const recPayload = unwrapResponse<CashReconciliationsPayload | CashReconciliation[]>(r);
    const pendingTotal =
      recPayload && !Array.isArray(recPayload) && typeof recPayload.pendingTotal === 'number'
        ? recPayload.pendingTotal
        : null;
    return {
      earnings: unwrapResponse<WorkerEarningsReport>(e),
      reconciliations: extractList<CashReconciliation>(r, 'records', 'reconciliations'),
      pendingTotal,
    };
  }, [period]);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchEarnings,
    'Failed to load earnings.'
  );

  if (loading && !data) return <LoadingView label="Loading earnings…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const e = data?.earnings;
  const recs = data?.reconciliations ?? [];
  const pendingCod = e?.pendingCodBalance ?? data?.pendingTotal ?? 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
    >
      <ScreenHeader
        title="Earnings"
        subtitle={period === 'today' ? 'Today' : period === 'week' ? 'Last 7 days' : 'This month'}
      />

      <View style={styles.periodRow}>
        {PERIODS.map((p) => (
          <TouchableOpacity
            key={p.key}
            style={[styles.chip, period === p.key && styles.chipActive]}
            onPress={() => setPeriod(p.key)}
          >
            <Text style={[styles.chipText, period === p.key && styles.chipTextActive]}>{p.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.statsRow}>
        <StatCard label="Earnings" value={`ETB ${Number(e?.totalEarnings ?? 0).toLocaleString()}`} icon="cash" />
        <StatCard label="Pending COD" value={`ETB ${Number(pendingCod).toLocaleString()}`} icon="wallet" tint="#FEF3C7" />
        <StatCard label="Deliveries" value={e?.deliveryCount ?? 0} icon="bicycle" tint="#DBEAFE" />
      </View>

      <Card>
        <Text style={styles.sectionTitle}>Cash Reconciliations</Text>
        {recs.length === 0 ? (
          <Text style={styles.muted}>No reconciliation records yet.</Text>
        ) : (
          recs.slice(0, 10).map((r) => (
            <View key={r.id} style={styles.recRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.recDate}>
                  {r.createdAt || r.period ? new Date(r.createdAt || r.period || '').toLocaleDateString() : '—'}
                </Text>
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
  periodRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  chipTextActive: { color: '#fff' },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted },
  recRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border },
  recDate: { fontSize: FontSize.xs, color: Colors.textSecondary },
  recAmount: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
});

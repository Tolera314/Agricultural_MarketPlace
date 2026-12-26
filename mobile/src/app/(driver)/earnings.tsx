import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { workerApi, WorkerEarningsPeriod } from '../../services/workerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { Button, Card, ErrorView, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { ChipSelector } from '../../components/ChipSelector';
import { StatCard } from '../../components/cards';
import { CodReconciliationModal } from '../../components/driver/CodReconciliationModal';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { CashReconciliation, CashReconciliationsPayload, WorkerEarningsReport } from '../../types';

const PERIODS: readonly { value: WorkerEarningsPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' },
];

interface EarningsPayload {
  earnings: WorkerEarningsReport | null;
  reconciliations: CashReconciliation[];
  pendingTotal: number | null;
}

export default function DriverEarningsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [period, setPeriod] = useState<WorkerEarningsPeriod>('month');
  const [codModalOpen, setCodModalOpen] = useState(false);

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
  const pendingRecords = recs.filter(
    (r) => String(r.status || 'PENDING').toUpperCase() === 'PENDING'
  );
  const pendingCod = e?.pendingCodBalance ?? data?.pendingTotal ?? 0;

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
        title="Earnings & COD"
        subtitle={period === 'today' ? 'Today' : period === 'week' ? 'Last 7 days' : 'This month'}
      />

      <View style={{ marginBottom: Spacing.md }}>
        <ChipSelector options={PERIODS} value={period} onChange={setPeriod} horizontal />
      </View>

      <View style={styles.statsRow}>
        <StatCard
          label="Earnings"
          value={`ETB ${Number(e?.totalEarnings ?? 0).toLocaleString()}`}
          icon="cash"
        />
        <StatCard
          label="Pending COD"
          value={`ETB ${Number(pendingCod).toLocaleString()}`}
          icon="wallet"
          tint={theme.warningBg}
        />
        <StatCard
          label="Deliveries"
          value={e?.deliveryCount ?? 0}
          icon="bicycle"
          tint={theme.infoBg}
        />
      </View>

      {pendingRecords.length > 0 ? (
        <View
          style={[
            styles.codActionCard,
            { backgroundColor: theme.warningBg, borderColor: theme.warning },
          ]}
        >
          <View style={styles.codActionHead}>
            <Ionicons name="wallet-outline" size={18} color={theme.warning} />
            <Text style={[styles.codActionTitle, { color: theme.warning }]}>
              {pendingRecords.length} COD collection(s) awaiting remittance
            </Text>
          </View>
          <Text style={[styles.codActionSub, { color: theme.textSecondary }]}>
            Deposit cash via Telebirr, CBE Birr, or bank transfer and submit your transaction reference.
          </Text>
          <Button
            title={`Remit Pending COD (ETB ${Number(pendingCod).toLocaleString()})`}
            icon="send-outline"
            onPress={() => setCodModalOpen(true)}
            style={{ marginTop: Spacing.sm }}
          />
        </View>
      ) : null}

      <Card style={{ marginBottom: Spacing.md }}>
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Cash Reconciliations</Text>
          <Text style={[styles.countHint, { color: theme.textMuted }]}>{recs.length} total</Text>
        </View>
        {recs.length === 0 ? (
          <Text style={[styles.muted, { color: theme.textMuted }]}>
            No COD reconciliation records yet.
          </Text>
        ) : (
          recs.map((r) => (
            <View key={r.id} style={[styles.recRow, { borderTopColor: theme.border }]}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={[styles.recDate, { color: theme.textSecondary }]}>
                  {r.createdAt || r.period
                    ? new Date(r.createdAt || r.period || '').toLocaleDateString()
                    : '—'}
                </Text>
                <Text style={[styles.recAmount, { color: theme.text }]}>
                  ETB {Number(r.amount ?? r.total ?? r.codCollected ?? 0).toLocaleString()}
                </Text>
                {r.notes ? (
                  <Text style={[styles.recNotes, { color: theme.textMuted }]} numberOfLines={2}>
                    {r.notes}
                  </Text>
                ) : null}
              </View>
              <StatusBadge status={r.status || 'SUBMITTED'} />
            </View>
          ))
        )}
      </Card>

      <AnimatedPressable
        onPress={() => router.push('/(driver)/intercity?tab=earnings')}
        style={[
          styles.freightLink,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={[styles.freightIcon, { backgroundColor: theme.primaryTint }]}>
          <Ionicons name="bus-outline" size={18} color={theme.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.freightTitle, { color: theme.text }]}>
            Inter-City Freight Settlements
          </Text>
          <Text style={[styles.freightSub, { color: theme.textSecondary }]}>
            View settled truck payouts, escrow, and eligible transfers
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
      </AnimatedPressable>

      <CodReconciliationModal
        visible={codModalOpen}
        records={recs}
        onClose={() => setCodModalOpen(false)}
        onRemitted={reload}
      />

      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  codActionCard: {
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  codActionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  codActionTitle: { fontSize: FontSize.sm, fontWeight: '800', flex: 1 },
  codActionSub: { fontSize: FontSize.xs, marginTop: 4, lineHeight: 17 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  countHint: { fontSize: FontSize.xs, fontWeight: '600' },
  muted: { fontSize: FontSize.sm },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
  },
  recDate: { fontSize: FontSize.xs },
  recAmount: { fontSize: FontSize.sm, fontWeight: '800', marginTop: 2 },
  recNotes: { fontSize: 11, marginTop: 2 },
  freightLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
  },
  freightIcon: {
    width: 38,
    height: 38,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  freightTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  freightSub: { fontSize: FontSize.xs, marginTop: 2 },
});

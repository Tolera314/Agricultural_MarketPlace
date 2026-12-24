import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { workerApi, WorkerEarningsPeriod } from '../../services/workerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { StatCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { CashReconciliation, WorkerEarningsReport } from '../../types';

const PERIODS: { key: WorkerEarningsPeriod; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
];

const PAYMENT_SERVICES = ['Telebirr', 'CBE Birr', 'Bank Deposit', 'Awash Bank'];

interface EarningsPayload {
  earnings: WorkerEarningsReport | null;
  reconciliations: CashReconciliation[];
  pendingCodTotal: number;
}

export default function DriverEarningsScreen() {
  const [period, setPeriod] = useState<WorkerEarningsPeriod>('month');
  const [remitOpen, setRemitOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [paymentService, setPaymentService] = useState('Telebirr');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchEarnings = useCallback(async (): Promise<EarningsPayload> => {
    const [e, r] = await Promise.all([
      workerApi.earnings(period),
      workerApi.reconciliations().catch(() => null),
    ]);
    const recPayload = unwrapResponse<{ records?: CashReconciliation[]; pendingTotal?: number } | CashReconciliation[]>(r);
    const pendingTotal =
      recPayload && !Array.isArray(recPayload) ? Number(recPayload.pendingTotal ?? 0) : 0;
    return {
      earnings: unwrapResponse<WorkerEarningsReport>(e),
      reconciliations: extractList<CashReconciliation>(r, 'records', 'reconciliations'),
      pendingCodTotal: pendingTotal,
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
  const pendingRecs = recs.filter((r) => String(r.status || '').toUpperCase() === 'PENDING');
  const pendingTotal = data?.pendingCodTotal ?? pendingRecs.reduce((s, r) => s + Number(r.amount ?? r.total ?? r.codCollected ?? 0), 0);
  const selectedTotal = pendingRecs
    .filter((r) => selectedIds.includes(r.id))
    .reduce((s, r) => s + Number(r.amount ?? r.total ?? r.codCollected ?? 0), 0);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openRemit = () => {
    setSelectedIds(pendingRecs.map((r) => r.id));
    setReferenceNumber('');
    setNotes('');
    setPaymentService('Telebirr');
    setRemitOpen(true);
  };

  const submitRemit = async () => {
    if (selectedIds.length === 0) {
      Alert.alert('Select records', 'Select at least one pending COD record to remit.');
      return;
    }
    if (!referenceNumber.trim()) {
      Alert.alert('Reference required', 'Enter the transaction reference or deposit slip number.');
      return;
    }
    setSubmitting(true);
    try {
      await workerApi.submitReconciliation({
        reconciliationIds: selectedIds,
        paymentService,
        referenceNumber: referenceNumber.trim(),
        notes: notes.trim() || undefined,
      });
      Alert.alert('Remittance submitted', 'Your COD remittance has been recorded for review.');
      setRemitOpen(false);
      reload();
    } catch (err: unknown) {
      Alert.alert('Submission failed', getErrorMessage(err, 'Could not submit cash remittance.'));
    } finally {
      setSubmitting(false);
    }
  };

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
        <StatCard label="Pending COD" value={`ETB ${Number(e?.pendingCodBalance ?? 0).toLocaleString()}`} icon="wallet" tint="#FEF3C7" />
        <StatCard label="Deliveries" value={e?.deliveryCount ?? 0} icon="bicycle" tint="#DBEAFE" />
      </View>

      <Card>
        <View style={styles.recHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Cash Reconciliations</Text>
            <Text style={styles.muted}>
              Pending COD: ETB {Number(pendingTotal).toLocaleString()}
            </Text>
          </View>
          {pendingRecs.length > 0 ? (
            <Button title="Remit COD" variant="secondary" onPress={openRemit} style={styles.remitBtn} />
          ) : null}
        </View>
        {recs.length === 0 ? (
          <Text style={styles.muted}>No reconciliation records yet.</Text>
        ) : (
          recs.slice(0, 15).map((r) => (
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

      {remitOpen ? (
        <Card style={{ marginTop: Spacing.md }}>
          <Text style={styles.sectionTitle}>Remit Cash on Delivery</Text>
          <Text style={styles.muted}>Select pending COD records to deposit. Total selected: ETB {selectedTotal.toLocaleString()}</Text>
          <View style={styles.selectList}>
            {pendingRecs.map((r) => {
              const amt = Number(r.amount ?? r.total ?? r.codCollected ?? 0);
              const checked = selectedIds.includes(r.id);
              return (
                <TouchableOpacity key={r.id} style={styles.selectRow} onPress={() => toggleSelect(r.id)}>
                  <Ionicons
                    name={checked ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={checked ? Colors.primary : Colors.textMuted}
                  />
                  <View style={{ flex: 1, marginLeft: Spacing.sm }}>
                    <Text style={styles.recAmount}>ETB {amt.toLocaleString()}</Text>
                    <Text style={styles.recDate}>
                      {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : r.id.slice(0, 8)}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.fieldLabel}>Payment service</Text>
          <View style={styles.chipRow}>
            {PAYMENT_SERVICES.map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.chip, paymentService === s && styles.chipActive]}
                onPress={() => setPaymentService(s)}
              >
                <Text style={[styles.chipText, paymentService === s && styles.chipTextActive]}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Input
            label="Reference / deposit slip number *"
            value={referenceNumber}
            onChangeText={setReferenceNumber}
            placeholder="e.g. TRX-123456"
          />
          <Input label="Notes (optional)" value={notes} onChangeText={setNotes} multiline placeholder="Bank slip details…" />
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <Button title="Cancel" variant="outline" onPress={() => setRemitOpen(false)} style={{ flex: 1 }} />
            <Button title="Submit Remittance" onPress={submitRemit} loading={submitting} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : null}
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
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, marginBottom: Spacing.xs },
  muted: { fontSize: FontSize.sm, color: Colors.textMuted },
  recHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  remitBtn: { paddingHorizontal: Spacing.md, paddingVertical: 6 },
  selectList: { marginVertical: Spacing.sm },
  selectRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  fieldLabel: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  recRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border },
  recDate: { fontSize: FontSize.xs, color: Colors.textSecondary },
  recAmount: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
});

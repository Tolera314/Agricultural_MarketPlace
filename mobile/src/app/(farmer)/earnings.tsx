import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { Colors, FontSize, Spacing } from '../../constants/theme';
import { FarmerEarnings } from '../../types';

export default function FarmerEarningsScreen() {
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawDest, setWithdrawDest] = useState('');
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  const fetchEarnings = useCallback(async () => {
    const res = await farmerApi.earnings();
    return unwrapResponse<FarmerEarnings>(res);
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchEarnings,
    'Failed to load earnings.'
  );

  const openWithdraw = () => {
    setWithdrawAmount('');
    setWithdrawDest(data?.payoutDestination?.account || data?.payoutDestination?.phone || '');
    setWithdrawing(true);
  };

  const submitWithdraw = async () => {
    const amt = Number(withdrawAmount);
    if (!amt || amt <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid withdrawal amount.');
      return;
    }
    const balance = Number(data?.availableBalance ?? 0);
    if (amt > balance) {
      Alert.alert('Insufficient balance', `Available balance is ETB ${balance.toLocaleString()}.`);
      return;
    }
    setWithdrawBusy(true);
    try {
      await farmerApi.requestWithdrawal(amt, withdrawDest.trim() || 'Telebirr');
      Alert.alert('Withdrawal initiated', `ETB ${amt.toLocaleString()} payout request submitted.`);
      setWithdrawing(false);
      reload();
    } catch (e: unknown) {
      Alert.alert('Withdrawal failed', getErrorMessage(e, 'Could not process withdrawal.'));
    } finally {
      setWithdrawBusy(false);
    }
  };

  if (loading && !data) return <LoadingView label="Loading earnings…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const transactions = data?.transactions ?? [];
  const payout = data?.payoutDestination;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
    >
      <ScreenHeader title="Earnings" subtitle="Sales revenue, settlements and payouts" />

      <View style={styles.statsGrid}>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Available Balance</Text>
          <Text style={styles.statValue}>
            ETB {Number(data?.availableBalance ?? 0).toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Pending Settlement</Text>
          <Text style={[styles.statValue, { color: '#B45309' }]}>
            ETB {Number(data?.pendingSettlement ?? 0).toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Lifetime Revenue</Text>
          <Text style={styles.statValue}>
            ETB {Number(data?.lifetimeRevenue ?? 0).toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statLabel}>Total Withdrawn</Text>
          <Text style={styles.statValue}>
            ETB {Number(data?.totalWithdrawn ?? 0).toLocaleString()}
          </Text>
        </Card>
      </View>

      {payout ? (
        <Card style={styles.payoutCard}>
          <Ionicons name="wallet" size={18} color={Colors.primary} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={styles.payoutLabel}>Payout Destination</Text>
            <Text style={styles.payoutValue}>
              {payout.type || 'TELEBIRR'} · {payout.account || payout.phone || '—'}
            </Text>
          </View>
        </Card>
      ) : null}

      {withdrawing ? (
        <Card>
          <Text style={styles.sectionTitle}>Withdraw Funds</Text>
          <Input
            label="Amount (ETB)"
            value={withdrawAmount}
            onChangeText={setWithdrawAmount}
            keyboardType="numeric"
            placeholder="e.g. 5000"
          />
          <Input
            label="Destination (phone / account)"
            value={withdrawDest}
            onChangeText={setWithdrawDest}
            keyboardType="phone-pad"
            placeholder="Telebirr or bank account"
          />
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <Button title="Cancel" variant="outline" onPress={() => setWithdrawing(false)} style={{ flex: 1 }} />
            <Button title="Withdraw" onPress={submitWithdraw} loading={withdrawBusy} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <Button
          title="Withdraw Funds"
          variant="secondary"
          icon="arrow-up-circle-outline"
          onPress={openWithdraw}
          style={{ marginBottom: Spacing.md }}
        />
      )}

      <Text style={styles.sectionTitle}>Transactions</Text>
      {transactions.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="receipt-outline" size={30} color={Colors.textMuted} />
          <Text style={styles.emptyText}>No transactions yet.</Text>
        </Card>
      ) : (
        transactions.map((t) => {
          const isNegative = typeof t.rawAmount === 'number' && t.rawAmount < 0;
          return (
            <Card key={t.id} style={styles.txCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.txType}>{t.type || 'Transaction'}</Text>
                <Text style={styles.txMeta} numberOfLines={1}>
                  {t.orderId || ''}
                  {t.date ? ` · ${t.date}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={[styles.txAmount, isNegative && { color: Colors.danger }]}>
                  {t.amount || `ETB ${Number(t.rawAmount ?? 0).toLocaleString()}`}
                </Text>
                {t.status ? <StatusBadge status={t.status} /> : null}
              </View>
            </Card>
          );
        })
      )}
      <View style={{ height: 60 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  statCard: { flexBasis: '48%', flexGrow: 1 },
  statLabel: { fontSize: FontSize.xs, color: Colors.textSecondary },
  statValue: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, marginTop: 4 },
  payoutCard: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  payoutLabel: { fontSize: FontSize.xs, color: Colors.textSecondary },
  payoutValue: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text, marginTop: 1 },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  emptyCard: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
  emptyText: { fontSize: FontSize.sm, color: Colors.textSecondary },
  txCard: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  txType: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  txMeta: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  txAmount: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.success },
});

import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../../contexts/ToastContext';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import {
  formatEarningsCsvStatement,
  PAYOUT_DESTINATIONS,
  validateWithdrawal,
} from '../../utils/farmerValidation';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { BottomSheetModal } from '../../components/BottomSheetModal';
import { ChipSelector } from '../../components/ChipSelector';
import { Button, Card, ErrorView, Input, LoadingView, ScreenHeader, StatusBadge } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerDashboard, FarmerEarnings } from '../../types';

interface EarningsScreenData {
  earnings: FarmerEarnings | null;
  verificationStatus?: string | null;
}

export default function FarmerEarningsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();

  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [destination, setDestination] = useState<string>('Telebirr');
  const [accountNumber, setAccountNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const fetchEarnings = useCallback(async (): Promise<EarningsScreenData> => {
    const [earnRes, dashRes] = await Promise.all([
      farmerApi.earnings(),
      farmerApi.dashboard().catch(() => null),
    ]);
    const dash = unwrapResponse<FarmerDashboard>(dashRes);
    return {
      earnings: unwrapResponse<FarmerEarnings>(earnRes),
      verificationStatus: dash?.profile?.verificationStatus ?? null,
    };
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchEarnings,
    'Failed to load earnings.'
  );

  if (loading && !data) return <LoadingView label="Loading earnings…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const earnings = data?.earnings;
  const availableBalance = Number(earnings?.availableBalance ?? 0);
  const netRevenue = Number(earnings?.netRevenue ?? earnings?.lifetimeRevenue ?? 0);
  const refundDeductions = Number(earnings?.refundDeductions ?? 0);
  const pendingWithdrawals = Number(earnings?.pendingWithdrawals ?? 0);
  const completedWithdrawals = Number(earnings?.completedWithdrawals ?? earnings?.totalWithdrawn ?? 0);
  const transactions = earnings?.transactions ?? [];
  const payout = earnings?.payoutDestination;
  const isVerified = String(data?.verificationStatus || '').toUpperCase() === 'VERIFIED';

  const openWithdraw = () => {
    const rawDest = String(payout?.type || payout?.method || 'TELEBIRR').toUpperCase();
    setDestination(rawDest === 'CBE' ? 'CBE' : rawDest === 'BANK_TRANSFER' ? 'Bank Transfer' : 'Telebirr');
    setAccountNumber(payout?.account || payout?.phone || '');
    setAmount(availableBalance > 0 ? String(availableBalance) : '');
    setWithdrawError(null);
    setWithdrawOpen(true);
  };

  const handleWithdraw = async () => {
    const err = validateWithdrawal({
      amount,
      availableBalance,
      destination,
      accountNumber,
    });
    if (err) {
      setWithdrawError(err);
      return;
    }

    setSubmitting(true);
    setWithdrawError(null);
    try {
      const res = await farmerApi.requestWithdrawal({
        amount: Number(amount),
        destination,
        payoutMethod: destination.toUpperCase().replace(/\s+/g, '_'),
        accountNumber: accountNumber.trim(),
      });
      const result = unwrapResponse<{ reference?: string; amount?: number }>(res);
      showToast(
        `Withdrawal ${result?.reference || ''} submitted for admin verification (ETB ${Number(amount).toLocaleString()}).`,
        'success'
      );
      setWithdrawOpen(false);
      reload();
    } catch (e) {
      setWithdrawError(getErrorMessage(e, 'Withdrawal request failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async () => {
    const csv = formatEarningsCsvStatement(transactions, {
      availableBalance: earnings?.availableBalance,
      pendingSettlement: earnings?.pendingSettlement,
      lifetimeRevenue: earnings?.lifetimeRevenue,
    });
    await Share.share({
      title: 'AgriMarket Farmer Earnings Statement',
      message: csv,
    }).catch(() => {});
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Spacing.lg) + 72 }]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />
      }
    >
      <ScreenHeader
        title="Earnings & Payouts"
        subtitle="Sales revenue, admin-verified payouts & ledger history"
        right={
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </TouchableOpacity>
        }
      />

      <View style={styles.statsGrid}>
        <Card style={styles.statCard}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Available Balance</Text>
          <Text style={[styles.statValue, { color: theme.primary }]}>
            ETB {availableBalance.toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Pending Settlement</Text>
          <Text style={[styles.statValue, { color: theme.warning }]}>
            ETB {Number(earnings?.pendingSettlement ?? 0).toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Net Earned Revenue</Text>
          <Text style={[styles.statValue, { color: theme.text }]}>
            ETB {netRevenue.toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Pending Withdrawals</Text>
          <Text style={[styles.statValue, { color: theme.warning }]}>
            ETB {pendingWithdrawals.toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Completed Payouts</Text>
          <Text style={[styles.statValue, { color: theme.success }]}>
            ETB {completedWithdrawals.toLocaleString()}
          </Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Refund Deductions</Text>
          <Text style={[styles.statValue, { color: refundDeductions > 0 ? theme.danger : theme.text }]}>
            {refundDeductions > 0 ? `-ETB ${refundDeductions.toLocaleString()}` : 'ETB 0'}
          </Text>
        </Card>
      </View>

      <View style={styles.actionRow}>
        <Button
          title="Request Withdrawal"
          icon="arrow-up-circle-outline"
          disabled={availableBalance <= 0 || !isVerified}
          onPress={openWithdraw}
          style={{ flex: 1.4 }}
        />
        <Button
          title="Export CSV"
          variant="outline"
          icon="share-outline"
          onPress={() => void handleExport()}
          style={{ flex: 1 }}
        />
      </View>

      {!isVerified ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => router.push('/(onboarding)/verification-status')}
          style={[
            styles.verifyCard,
            { backgroundColor: theme.warningBg, borderColor: theme.warning },
          ]}
        >
          <Ionicons name="lock-closed-outline" size={16} color={theme.warning} />
          <Text style={[styles.verifyText, { color: theme.text }]}>
            Withdrawals unlock once your farm verification is approved. Tap to check status.
          </Text>
        </TouchableOpacity>
      ) : null}

      {payout ? (
        <Card style={styles.payoutCard}>
          <Ionicons name="wallet" size={18} color={theme.primary} />
          <View style={{ flex: 1, marginLeft: Spacing.sm }}>
            <Text style={[styles.payoutLabel, { color: theme.textSecondary }]}>
              Default Payout Destination
            </Text>
            <Text style={[styles.payoutValue, { color: theme.text }]}>
              {payout.type || 'TELEBIRR'} · {payout.account || payout.phone || '—'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(farmer)/settings')}>
            <Text style={[styles.editLink, { color: theme.primary }]}>Edit</Text>
          </TouchableOpacity>
        </Card>
      ) : null}

      <Text style={[styles.sectionTitle, { color: theme.text }]}>Transactions</Text>
      {transactions.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="receipt-outline" size={30} color={theme.textMuted} />
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No transactions yet.
          </Text>
        </Card>
      ) : (
        transactions.map((t, idx) => {
          const isNegative =
            (typeof t.rawAmount === 'number' && t.rawAmount < 0) ||
            String(t.amount || '').startsWith('-');
          return (
            <Card key={t.id || `tx-${idx}`} style={styles.txCard}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.txType, { color: theme.text }]}>
                  {t.type || 'Transaction'}
                </Text>
                <Text style={[styles.txMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                  {t.orderId || ''}
                  {t.date ? ` · ${t.date}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text
                  style={[
                    styles.txAmount,
                    { color: isNegative ? theme.danger : theme.success },
                  ]}
                >
                  {t.amount || `ETB ${Number(t.rawAmount ?? 0).toLocaleString()}`}
                </Text>
                {t.status ? <StatusBadge status={t.status} /> : null}
              </View>
            </Card>
          );
        })
      )}

      <BottomSheetModal
        visible={withdrawOpen}
        title="Request Withdrawal"
        subtitle={`Available: ETB ${availableBalance.toLocaleString()} · Verified manually by admin`}
        onClose={() => setWithdrawOpen(false)}
        footer={
          <View style={styles.modalFooter}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={() => setWithdrawOpen(false)}
              style={{ flex: 1 }}
            />
            <Button
              title={submitting ? 'Submitting…' : 'Submit Request'}
              loading={submitting}
              disabled={submitting}
              onPress={() => void handleWithdraw()}
              style={{ flex: 1.5 }}
            />
          </View>
        }
      >
        {withdrawError ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: theme.dangerBg, borderColor: theme.danger },
            ]}
          >
            <Ionicons name="alert-circle" size={16} color={theme.danger} />
            <Text style={[styles.errorText, { color: theme.danger }]}>{withdrawError}</Text>
          </View>
        ) : null}

        <View style={{ gap: Spacing.xs }}>
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Payout Channel</Text>
          <ChipSelector
            options={PAYOUT_DESTINATIONS}
            value={destination}
            onChange={setDestination}
            horizontal
          />
        </View>

        <Input
          label="Account / Wallet Number *"
          value={accountNumber}
          onChangeText={setAccountNumber}
          placeholder="e.g. +251 9XX XXX XXX or CBE account"
          icon="card-outline"
        />

        <View>
          <Input
            label="Amount (ETB) *"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            icon="cash-outline"
            style={{ marginBottom: 4 }}
          />
          <TouchableOpacity
            onPress={() => setAmount(String(availableBalance))}
            style={{ alignSelf: 'flex-end' }}
          >
            <Text style={[styles.maxLink, { color: theme.primary }]}>
              Use Max (ETB {availableBalance.toLocaleString()})
            </Text>
          </TouchableOpacity>
        </View>
      </BottomSheetModal>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  statCard: { flexBasis: '48%', flexGrow: 1 },
  statLabel: { fontSize: FontSize.xs },
  statValue: { fontSize: FontSize.lg, fontWeight: '800', marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  verifyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  verifyText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600', lineHeight: 17 },
  payoutCard: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  payoutLabel: { fontSize: FontSize.xs },
  payoutValue: { fontSize: FontSize.sm, fontWeight: '700', marginTop: 1 },
  editLink: { fontSize: FontSize.xs, fontWeight: '800' },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', marginBottom: Spacing.sm },
  emptyCard: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
  emptyText: { fontSize: FontSize.sm },
  txCard: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  txType: { fontSize: FontSize.sm, fontWeight: '700' },
  txMeta: { fontSize: FontSize.xs, marginTop: 2 },
  txAmount: { fontSize: FontSize.sm, fontWeight: '800' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  errorText: { flex: 1, fontSize: FontSize.xs, fontWeight: '700' },
  fieldLabel: { fontSize: FontSize.sm, fontWeight: '600' },
  maxLink: { fontSize: FontSize.xs, fontWeight: '800' },
  modalFooter: { flexDirection: 'row', gap: Spacing.sm },
});

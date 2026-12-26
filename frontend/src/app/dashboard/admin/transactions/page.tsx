'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  RefreshCw,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  XCircle,
} from 'lucide-react';
import { adminApi } from '@/lib/adminApi';

interface WithdrawalDecisionDraft {
  id: string;
  reference: string;
  farmerName: string;
  amountFormatted: string;
  destination: string;
  decision: 'APPROVE' | 'REJECT';
  externalTransferRef: string;
  notes: string;
}

export default function AdminTransactionsPage() {
  const [data, setData] = useState<{
    transactions: any[];
    reconciliations: any[];
    withdrawals: any[];
  }>({
    transactions: [],
    reconciliations: [],
    withdrawals: [],
  });
  const [withdrawalFilter, setWithdrawalFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'REJECTED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyReconId, setBusyReconId] = useState<string | null>(null);
  const [reconFeedback, setReconFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [withdrawalDraft, setWithdrawalDraft] = useState<WithdrawalDecisionDraft | null>(null);
  const [busyWithdrawal, setBusyWithdrawal] = useState(false);
  const [withdrawalFeedback, setWithdrawalFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await adminApi.getTransactions({ withdrawalStatus: withdrawalFilter });
      setData({
        transactions: Array.isArray(res?.transactions) ? res.transactions : [],
        reconciliations: Array.isArray(res?.reconciliations) ? res.reconciliations : [],
        withdrawals: Array.isArray(res?.withdrawals) ? res.withdrawals : [],
      });
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load financial transactions, withdrawals, and reconciliations.');
    } finally {
      setLoading(false);
    }
  }, [withdrawalFilter]);

  const handleDecideReconciliation = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusyReconId(id);
    setReconFeedback(null);
    try {
      await adminApi.decideReconciliation(
        id,
        decision,
        decision === 'APPROVED' ? 'Verified and cleared by administrator.' : 'Rejected during COD settlement audit.'
      );
      setReconFeedback({
        text: `COD reconciliation ${decision === 'APPROVED' ? 'approved' : 'rejected'} and worker notified.`,
        type: 'success',
      });
      await fetchData();
    } catch (err: any) {
      setReconFeedback({
        text: err?.message || 'Failed to update reconciliation decision.',
        type: 'error',
      });
    } finally {
      setBusyReconId(null);
    }
  };

  const handleSubmitWithdrawalDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawalDraft) return;
    setWithdrawalFeedback(null);

    const ref = withdrawalDraft.externalTransferRef.trim();
    const notes = withdrawalDraft.notes.trim();
    if (withdrawalDraft.decision === 'APPROVE' && ref.length < 3) {
      setWithdrawalFeedback({
        text: 'Please enter a verified external bank/Telebirr transfer reference (minimum 3 characters).',
        type: 'error',
      });
      return;
    }
    if (withdrawalDraft.decision === 'REJECT' && notes.length < 3) {
      setWithdrawalFeedback({
        text: 'Please provide a clear rejection reason (minimum 3 characters) so the farmer knows why funds were returned.',
        type: 'error',
      });
      return;
    }

    setBusyWithdrawal(true);
    try {
      const updated = await adminApi.decideWithdrawal(withdrawalDraft.id, withdrawalDraft.decision, {
        ...(withdrawalDraft.decision === 'APPROVE' ? { externalTransferRef: ref } : {}),
        ...(notes ? { notes } : {}),
      });
      setWithdrawalFeedback({
        text:
          withdrawalDraft.decision === 'APPROVE'
            ? `Withdrawal ${withdrawalDraft.reference} marked COMPLETED (Ref: ${updated?.externalTransferRef || ref}).`
            : `Withdrawal ${withdrawalDraft.reference} rejected and funds released to ${withdrawalDraft.farmerName}.`,
        type: 'success',
      });
      setWithdrawalDraft(null);
      await fetchData();
    } catch (err: any) {
      setWithdrawalFeedback({
        text: err?.message || 'Failed to process farmer withdrawal decision.',
        type: 'error',
      });
    } finally {
      setBusyWithdrawal(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Financial Ledger, Payouts & Reconciliation
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Verify manual farmer payouts, audit buyer payment refunds, and settle COD remittances.
          </p>
        </div>

        <button
          onClick={fetchData}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] transition-all cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* SECTION 1: Manual Farmer Withdrawals Verification Queue */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-emerald-600" />
              <span>Farmer Withdrawal Requests (Manual Transfer Verification)</span>
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              V1 payouts stay PENDING until an administrator completes the external bank or Telebirr transfer and records the transfer reference.
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['ALL', 'PENDING', 'COMPLETED', 'REJECTED'] as const).map((statusKey) => (
              <button
                key={statusKey}
                onClick={() => setWithdrawalFilter(statusKey)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  withdrawalFilter === statusKey
                    ? 'bg-emerald-600 text-white'
                    : 'bg-gray-100 dark:bg-[#0C2A1E] text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-[#143D2C]'
                }`}
              >
                {statusKey}
              </button>
            ))}
          </div>
        </div>

        {withdrawalFeedback && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              withdrawalFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-300'
            }`}
          >
            {withdrawalFeedback.text}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/75 dark:bg-[#0C2A1E]/60 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider border-b border-[#E3EAE5] dark:border-[#163D2F]">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Farmer & Farm</th>
                <th className="px-4 py-3">Destination / Account</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Verification Details</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                    Loading farmer withdrawal requests...
                  </td>
                </tr>
              ) : data.withdrawals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                    No farmer withdrawal requests match this filter.
                  </td>
                </tr>
              ) : (
                data.withdrawals.map((w) => (
                  <tr key={w.id} className="hover:bg-gray-50/50 dark:hover:bg-[#0E2F22]/30 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-gray-800 dark:text-gray-200">
                      {w.reference}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-gray-800 dark:text-gray-200">{w.farmerName}</div>
                      <div className="text-[11px] text-gray-500">
                        {w.farmName || w.farmerPhone || 'Registered Farm'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">
                      <div className="font-semibold">{w.destination}</div>
                      {w.accountNumber && (
                        <div className="text-[11px] font-mono text-gray-500">{w.accountNumber}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-black text-emerald-700 dark:text-emerald-400">
                      {w.amountFormatted}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          w.status === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : w.status === 'REJECTED' || w.status === 'FAILED'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {w.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-gray-600 dark:text-gray-400">
                      {w.status === 'COMPLETED' ? (
                        <div>
                          <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            Transfer Ref: {w.externalTransferRef || 'Recorded'}
                          </div>
                          {w.reviewedBy && <div>Verified by {w.reviewedBy}</div>}
                        </div>
                      ) : w.status === 'REJECTED' ? (
                        <div className="text-rose-600 dark:text-rose-400">
                          {w.rejectionReason || w.notes || 'Rejected by admin'}
                        </div>
                      ) : (
                        <span className="text-gray-400">
                          Requested {new Date(w.requestedAt).toLocaleDateString()}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {w.status === 'PENDING' || w.status === 'PROCESSING' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              setWithdrawalDraft({
                                id: w.id,
                                reference: w.reference,
                                farmerName: w.farmerName,
                                amountFormatted: w.amountFormatted,
                                destination: w.destination,
                                decision: 'APPROVE',
                                externalTransferRef: '',
                                notes: '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Record Transfer</span>
                          </button>
                          <button
                            onClick={() =>
                              setWithdrawalDraft({
                                id: w.id,
                                reference: w.reference,
                                farmerName: w.farmerName,
                                amountFormatted: w.amountFormatted,
                                destination: w.destination,
                                decision: 'REJECT',
                                externalTransferRef: '',
                                notes: '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-400 font-semibold">Closed</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: Transactions Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-emerald-600" />
          <span>Payment Transactions</span>
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/75 dark:bg-[#0C2A1E]/60 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider border-b border-[#E3EAE5] dark:border-[#163D2F]">
              <tr>
                <th className="px-4 py-3">Transaction Reference</th>
                <th className="px-4 py-3">Buyer Name</th>
                <th className="px-4 py-3">Gross Amount</th>
                <th className="px-4 py-3">Refunded</th>
                <th className="px-4 py-3">Platform Commission</th>
                <th className="px-4 py-3">Delivery Fee</th>
                <th className="px-4 py-3">Payment Method</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Date & Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                    Loading financial ledger...
                  </td>
                </tr>
              ) : data.transactions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                    No transactions recorded.
                  </td>
                </tr>
              ) : (
                data.transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-gray-50/50 dark:hover:bg-[#0E2F22]/30 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-gray-800 dark:text-gray-200">
                      #{tx.id.slice(0, 10)}
                    </td>

                    <td className="px-4 py-3 font-medium text-gray-800 dark:text-gray-200">
                      {tx.buyerName}
                    </td>

                    <td className="px-4 py-3 font-bold text-[#142E24] dark:text-[#E2EAE5]">
                      {tx.amountFormatted}
                    </td>

                    <td className="px-4 py-3 font-semibold text-rose-600 dark:text-rose-400">
                      {Number(tx.refundAmount || 0) > 0
                        ? `ETB ${Number(tx.refundAmount).toLocaleString()}`
                        : '—'}
                    </td>

                    <td className="px-4 py-3 font-semibold text-emerald-600 dark:text-emerald-400">
                      ETB {tx.commission.toLocaleString()}
                    </td>

                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      ETB {tx.deliveryFee.toLocaleString()}
                    </td>

                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300 font-medium">
                      {tx.paymentMethod.replace('_', ' ')}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          tx.paymentStatus === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : tx.paymentStatus === 'FAILED'
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                            : tx.paymentStatus === 'PARTIALLY_REFUNDED' || tx.paymentStatus === 'REFUNDED'
                            ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {tx.paymentStatus}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-right text-gray-400 text-[11px]">
                      {new Date(tx.date).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 3: Cash Reconciliation */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
            <span>COD Cash-on-Delivery Reconciliations</span>
          </h2>
          {loadError && (
            <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">{loadError}</span>
          )}
        </div>

        {reconFeedback && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              reconFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-300'
            }`}
          >
            {reconFeedback.text}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/75 dark:bg-[#0C2A1E]/60 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider border-b border-[#E3EAE5] dark:border-[#163D2F]">
              <tr>
                <th className="px-4 py-3">Worker Name</th>
                <th className="px-4 py-3">Worker Phone</th>
                <th className="px-4 py-3">Collected Cash Amount</th>
                <th className="px-4 py-3">Reconciliation State</th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427]">
              {data.reconciliations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                    No pending cash reconciliations. All worker balances in good standing.
                  </td>
                </tr>
              ) : (
                data.reconciliations.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/50 dark:hover:bg-[#0E2F22]/30 transition-colors">
                    <td className="px-4 py-3 font-bold text-gray-800 dark:text-gray-200">
                      {r.workerName}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {r.workerPhone}
                    </td>
                    <td className="px-4 py-3 font-bold text-emerald-600 dark:text-emerald-400">
                      {r.amountFormatted}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          r.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : r.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : r.status === 'SUBMITTED'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-[11px]">
                      {r.notes || 'Routine settlement'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {['PENDING', 'SUBMITTED'].includes(r.status) ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => handleDecideReconciliation(r.id, 'APPROVED')}
                            disabled={busyReconId === r.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Approve</span>
                          </button>
                          <button
                            onClick={() => handleDecideReconciliation(r.id, 'REJECTED')}
                            disabled={busyReconId === r.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-400 font-semibold">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Withdrawal Decision Modal */}
      {withdrawalDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSubmitWithdrawalDecision}
            className="w-full max-w-md bg-white dark:bg-[#0D2118] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-[#142E24] dark:text-white">
                {withdrawalDraft.decision === 'APPROVE'
                  ? `Confirm Transfer — ${withdrawalDraft.reference}`
                  : `Reject Withdrawal — ${withdrawalDraft.reference}`}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {withdrawalDraft.farmerName} · {withdrawalDraft.amountFormatted} · {withdrawalDraft.destination}
              </p>
            </div>

            {withdrawalDraft.decision === 'APPROVE' && (
              <div>
                <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">
                  External Bank / Telebirr Transfer Reference *
                </label>
                <input
                  type="text"
                  required
                  value={withdrawalDraft.externalTransferRef}
                  onChange={(e) =>
                    setWithdrawalDraft((prev) =>
                      prev ? { ...prev, externalTransferRef: e.target.value } : prev
                    )
                  }
                  placeholder="e.g. TXN-TLB-20261226-9910"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-xs font-mono text-gray-800 dark:text-white"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">
                {withdrawalDraft.decision === 'REJECT' ? 'Rejection Reason *' : 'Verification Notes (Optional)'}
              </label>
              <textarea
                rows={3}
                required={withdrawalDraft.decision === 'REJECT'}
                value={withdrawalDraft.notes}
                onChange={(e) =>
                  setWithdrawalDraft((prev) => (prev ? { ...prev, notes: e.target.value } : prev))
                }
                placeholder={
                  withdrawalDraft.decision === 'REJECT'
                    ? 'Explain why this payout cannot proceed (funds return immediately to the farmer balance)...'
                    : 'Bank confirmation note or teller code...'
                }
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-xs text-gray-800 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWithdrawalDraft(null)}
                disabled={busyWithdrawal}
                className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-white/10 text-xs font-bold text-gray-700 dark:text-gray-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyWithdrawal}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50 ${
                  withdrawalDraft.decision === 'APPROVE'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {busyWithdrawal
                  ? 'Saving...'
                  : withdrawalDraft.decision === 'APPROVE'
                  ? 'Mark COMPLETED'
                  : 'Reject & Release Funds'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

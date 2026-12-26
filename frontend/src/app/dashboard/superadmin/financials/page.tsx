'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Landmark,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Sliders,
  History,
  X,
} from 'lucide-react';
import { superadminApi } from '@/lib/superadminApi';
import { useT } from '@/context/LanguageContext';

export default function SuperadminFinancialOversightPage() {
  const t = useT();
  const [period, setPeriod] = useState('30d');
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'withdrawals' | 'settlements' | 'ledger'>('withdrawals');

  // Withdrawal decision modal
  const [withdrawalModal, setWithdrawalModal] = useState<{ item: any; status: string } | null>(null);
  const [withdrawalReason, setWithdrawalReason] = useState('');

  // Settlement adjustment modal
  const [settlementModal, setSettlementModal] = useState<any | null>(null);
  const [adjTarget, setAdjTarget] = useState<'CARRIER' | 'FARMER'>('CARRIER');
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superadminApi.getFinancialOverview(period);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load financial oversight data.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawalModal) return;
    setSubmitting(true);
    setError(null);
    try {
      await superadminApi.decideWithdrawal(
        withdrawalModal.item.id,
        withdrawalModal.status,
        withdrawalReason.trim()
      );
      setFeedback(
        `Withdrawal ${withdrawalModal.item.reference} marked ${withdrawalModal.status} with audit record.`
      );
      setWithdrawalModal(null);
      setWithdrawalReason('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update withdrawal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlementModal) return;
    const delta = Number(adjDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      setError('Adjustment amount must be a non-zero ETB value.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await superadminApi.adjustSettlement(settlementModal.id, delta, adjTarget, adjReason.trim());
      setFeedback(`Audited settlement adjustment (${delta > 0 ? `+${delta}` : delta} ETB) applied.`);
      setSettlementModal(null);
      setAdjDelta('');
      setAdjReason('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to record financial adjustment.');
    } finally {
      setSubmitting(false);
    }
  };

  const summary = data?.summary;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2.5">
            <Landmark className="w-7 h-7 text-[#059669]" />
            <span>{t('superadmin.financials.title')}</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            {t('superadmin.financials.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="365d">Last 365 Days</option>
          </select>

          <button
            onClick={() => loadData()}
            disabled={loading}
            className="flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Financial Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F]">
            <p className="text-[11px] font-bold uppercase text-gray-400">Net Revenue</p>
            <p className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1">
              ETB {summary.netRevenue.toLocaleString()}
            </p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              GMV ETB {summary.grossRevenue.toLocaleString()} · Refunded ETB {summary.refundedVolume.toLocaleString()}
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F]">
            <p className="text-[11px] font-bold uppercase text-gray-400">Platform Commission</p>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              ETB {summary.platformCommission.toLocaleString()}
            </p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Delivery Fees ETB {summary.deliveryFees.toLocaleString()}
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F]">
            <p className="text-[11px] font-bold uppercase text-gray-400">Pending Farmer Withdrawals</p>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
              ETB {summary.pendingWithdrawalsAmount.toLocaleString()}
            </p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {summary.pendingWithdrawalsCount} pending · Completed ETB {summary.completedPayoutsAmount.toLocaleString()}
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F]">
            <p className="text-[11px] font-bold uppercase text-gray-400">Risk & Exceptions</p>
            <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
              {summary.disputedOrdersCount} Disputed
            </p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {summary.refundedCount} refunded · {summary.failedPaymentsCount} failed payment(s)
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E3EAE5] dark:border-[#163D2F] pb-3">
        <button
          onClick={() => setActiveTab('withdrawals')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'withdrawals'
              ? 'bg-[#027A5B] text-white'
              : 'bg-white dark:bg-[#0A2218] text-gray-600 dark:text-gray-300 border border-[#E3EAE5] dark:border-[#163D2F]'
          }`}
        >
          Farmer Withdrawals ({(data?.withdrawals || []).length})
        </button>
        <button
          onClick={() => setActiveTab('settlements')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'settlements'
              ? 'bg-[#027A5B] text-white'
              : 'bg-white dark:bg-[#0A2218] text-gray-600 dark:text-gray-300 border border-[#E3EAE5] dark:border-[#163D2F]'
          }`}
        >
          Transport & Order Settlements ({(data?.settlements || []).length})
        </button>
        <button
          onClick={() => setActiveTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'ledger'
              ? 'bg-[#027A5B] text-white'
              : 'bg-white dark:bg-[#0A2218] text-gray-600 dark:text-gray-300 border border-[#E3EAE5] dark:border-[#163D2F]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Financial Audit Trail ({(data?.financialAuditLogs || []).length})
        </button>
      </div>

      {/* TAB 1: Withdrawals */}
      {activeTab === 'withdrawals' && (
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF9] dark:bg-[#0D261B] border-b border-[#E3EAE5] dark:border-[#163D2F] text-[11px] uppercase text-gray-500">
                <tr>
                  <th className="py-3.5 px-4">Reference</th>
                  <th className="py-3.5 px-4">Farmer</th>
                  <th className="py-3.5 px-4">Destination</th>
                  <th className="py-3.5 px-4">Amount</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Requested</th>
                  <th className="py-3.5 px-4 text-right">Governance Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-[#163D2F]">
                {(data?.withdrawals || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-gray-500">
                      No farmer withdrawals recorded yet.
                    </td>
                  </tr>
                ) : (
                  (data?.withdrawals || []).map((w: any) => (
                    <tr key={w.id}>
                      <td className="py-3 px-4 font-mono font-bold">{w.reference}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold">{w.farmerName}</div>
                        <div className="text-[11px] text-gray-400">{w.farmerPhone || '—'}</div>
                      </td>
                      <td className="py-3 px-4">
                        {w.destination} {w.accountNumber ? `(${w.accountNumber})` : ''}
                      </td>
                      <td className="py-3 px-4 font-bold text-emerald-700 dark:text-emerald-400">
                        ETB {w.amount.toLocaleString()}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            w.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : w.status === 'REJECTED' || w.status === 'FAILED'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {w.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-gray-500">
                        {new Date(w.requestedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {w.status === 'PENDING' || w.status === 'PROCESSING' ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              onClick={() => {
                                setWithdrawalModal({ item: w, status: 'COMPLETED' });
                                setWithdrawalReason('Verified farmer payout settled');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Complete
                            </button>
                            <button
                              onClick={() => {
                                setWithdrawalModal({ item: w, status: 'REJECTED' });
                                setWithdrawalReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-gray-400">{w.notes || 'Processed'}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Settlements */}
      {activeTab === 'settlements' && (
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF9] dark:bg-[#0D261B] border-b border-[#E3EAE5] dark:border-[#163D2F] text-[11px] uppercase text-gray-500">
                <tr>
                  <th className="py-3.5 px-4">Order / Shipment</th>
                  <th className="py-3.5 px-4">Carrier</th>
                  <th className="py-3.5 px-4">Net Carrier</th>
                  <th className="py-3.5 px-4">Net Farmer</th>
                  <th className="py-3.5 px-4">Adjustment</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Audited Adjustment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-[#163D2F]">
                {(data?.settlements || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-gray-500">
                      No intercity or transport settlements found.
                    </td>
                  </tr>
                ) : (
                  (data?.settlements || []).map((s: any) => (
                    <tr key={s.id}>
                      <td className="py-3 px-4 font-mono">
                        <div>Order #{(s.orderId || s.shipmentId).slice(0, 8)}</div>
                      </td>
                      <td className="py-3 px-4">{s.workerName}</td>
                      <td className="py-3 px-4 font-bold">ETB {s.netCarrierPayout.toLocaleString()}</td>
                      <td className="py-3 px-4 font-bold">ETB {s.netFarmerPayout.toLocaleString()}</td>
                      <td className="py-3 px-4 font-mono text-amber-600">
                        {s.adjustmentAmount >= 0 ? `+${s.adjustmentAmount}` : s.adjustmentAmount} ETB
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-[#0E261D]">
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => {
                            setSettlementModal(s);
                            setAdjTarget('CARRIER');
                            setAdjDelta('');
                            setAdjReason('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-emerald-300 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                        >
                          <Sliders className="w-3 h-3" /> Adjust
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Financial Audit Trail */}
      {activeTab === 'ledger' && (
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-5 space-y-3 text-xs">
          {(data?.financialAuditLogs || []).length === 0 ? (
            <p className="text-center text-gray-500 py-8">No financial adjustments or payment override logs yet.</p>
          ) : (
            (data?.financialAuditLogs || []).map((log: any) => (
              <div
                key={log.id}
                className="p-3.5 rounded-xl border border-gray-100 dark:border-[#163D2F] bg-gray-50/70 dark:bg-[#0E261D]/40 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#142E24] dark:text-[#E6F0EB]">
                    {log.action} · {log.entityType} ({log.entityId.slice(0, 10)})
                  </span>
                  <span className="text-[11px] text-gray-400">
                    {new Date(log.occurredAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-gray-600 dark:text-gray-300">
                  Actor: <strong>{log.actor?.fullName || 'System'}</strong> ({log.actor?.role || 'SYSTEM'}) —{' '}
                  {log.reason}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-[10px]">
                  <div className="p-2 rounded bg-white dark:bg-[#071912] border border-gray-100 dark:border-[#163D2F] overflow-auto">
                    Before: {JSON.stringify(log.previousValue)}
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-[#071912] border border-gray-100 dark:border-[#163D2F] overflow-auto">
                    After: {JSON.stringify(log.newValue)}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Withdrawal Modal */}
      {withdrawalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {withdrawalModal.status === 'COMPLETED' ? 'Approve' : 'Reject'} Withdrawal
              </h3>
              <button onClick={() => setWithdrawalModal(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-gray-500">
              Reference {withdrawalModal.item.reference} · ETB {withdrawalModal.item.amount.toLocaleString()}
            </p>
            <form onSubmit={handleWithdrawalSubmit} className="space-y-4">
              <textarea
                required
                minLength={5}
                rows={3}
                value={withdrawalReason}
                onChange={(e) => setWithdrawalReason(e.target.value)}
                placeholder="Document bank/payment reference or rejection justification..."
                className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F]"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setWithdrawalModal(null)} className="px-4 py-2 cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#027A5B] text-white font-bold cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Confirm Decision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settlement Adjustment Modal */}
      {settlementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Audited Settlement Adjustment</h3>
              <button onClick={() => setSettlementModal(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-gray-500">
              Every financial adjustment writes before/after values, actor ID, timestamp, and reason to the audit log.
            </p>
            <form onSubmit={handleAdjustmentSubmit} className="space-y-3">
              <div>
                <label className="block font-bold mb-1">Payout Balance Target</label>
                <select
                  value={adjTarget}
                  onChange={(e) => setAdjTarget(e.target.value as 'CARRIER' | 'FARMER')}
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D]"
                >
                  <option value="CARRIER">Carrier Net Payout</option>
                  <option value="FARMER">Farmer Net Payout</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Adjustment Delta (ETB, positive or negative)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(e.target.value)}
                  placeholder="e.g. 250 or -100"
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D]"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Mandatory Audit Reason</label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Explain the verified reconciliation adjustment..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSettlementModal(null)} className="px-4 py-2 cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#027A5B] text-white font-bold cursor-pointer"
                >
                  {submitting ? 'Applying...' : 'Apply Audited Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowUpRight,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Landmark,
  Eye,
  AlertCircle,
} from 'lucide-react';
import { adminApi, PaginationMeta } from '@/lib/adminApi';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';

interface WithdrawalRecord {
  id: string;
  reference: string;
  farmerId: string;
  farmerName: string;
  farmerPhone?: string;
  farmName?: string | null;
  amount: number;
  amountFormatted: string;
  destination: string;
  payoutMethod?: string;
  accountNumber?: string | null;
  status: string;
  externalTransferRef?: string | null;
  rejectionReason?: string | null;
  notes?: string | null;
  reviewedBy?: string | null;
  requestedAt: string;
  reviewedAt?: string | null;
  processedAt?: string | null;
}

export default function AdminWithdrawalsPage() {
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    pendingAmount: 0,
    completedCount: 0,
    completedAmount: 0,
    rejectedCount: 0,
  });
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const [withdrawalDraft, setWithdrawalDraft] = useState<{
    row: WithdrawalRecord;
    decision: 'APPROVE' | 'REJECT';
    externalTransferRef: string;
    notes: string;
  } | null>(null);
  const [inspectRow, setInspectRow] = useState<WithdrawalRecord | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchWithdrawals = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await adminApi.getWithdrawals({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        search: debouncedSearch || undefined,
        page,
        limit,
      });
      setWithdrawals(res?.withdrawals || []);
      if (res?.meta) setMeta(res.meta);
      if (res?.summary) setSummary(res.summary);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load farmer withdrawal requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, page, limit]);

  useEffect(() => {
    fetchWithdrawals();
  }, [fetchWithdrawals]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const handleSubmitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawalDraft) return;
    const { row, decision, externalTransferRef, notes } = withdrawalDraft;
    if (decision === 'APPROVE' && !externalTransferRef.trim()) {
      showToast('error', 'External Telebirr/CBE/Bank transfer reference is required.');
      return;
    }

    setSubmittingId(row.id);
    try {
      await adminApi.decideWithdrawal(row.id, decision, {
        ...(externalTransferRef.trim() ? { externalTransferRef: externalTransferRef.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      setWithdrawalDraft(null);
      showToast(
        'success',
        decision === 'APPROVE'
          ? `Manual payout ${row.reference} confirmed and recorded as completed.`
          : `Withdrawal ${row.reference} rejected and ETB ${row.amount.toLocaleString()} released to farmer balance.`
      );
      await fetchWithdrawals();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to process withdrawal decision.');
    } finally {
      setSubmittingId(null);
    }
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F8F0] text-[#0A7A53] dark:bg-[#0C3322] dark:text-[#34D399] border border-[#BDE7D3] dark:border-[#144730]">
          <CheckCircle2 className="w-3 h-3" /> Completed
        </span>
      );
    }
    if (status === 'REJECTED' || status === 'FAILED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-200 dark:border-rose-900">
          <XCircle className="w-3 h-3" /> {status === 'REJECTED' ? 'Rejected' : 'Failed'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
        <Clock className="w-3 h-3" /> Pending Manual Verification
      </span>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2.5">
            <ArrowUpRight className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>Farmer Withdrawal Requests (Manual Transfer Verification)</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Verify off-platform Telebirr/CBE bank transfers before marking payouts completed or release rejected holds back to farmer balances.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchWithdrawals}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" />{loadError}</span>
          <button type="button" onClick={fetchWithdrawals} className="underline font-bold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Pending Verification
          </span>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-display">
            ETB {summary.pendingAmount.toLocaleString()}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">{summary.pendingCount} request(s) awaiting transfer ref</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Verified & Completed
          </span>
          <div className="text-2xl font-bold text-[#059669] dark:text-[#34D399] mt-1 font-display">
            ETB {summary.completedAmount.toLocaleString()}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">{summary.completedCount} transfer(s) disbursed</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Rejected & Refunded
          </span>
          <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1 font-display">
            {summary.rejectedCount}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">Funds returned to farmer wallets</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Matching Requests
          </span>
          <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1 font-display">
            {meta.total}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">Across filtered status & query</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by reference, farmer name, phone, Telebirr/bank account..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-[#0A2218] text-[#142E24] dark:text-[#E6F0EB] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl focus:outline-none focus:border-emerald-500 shadow-2xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', 'PENDING', 'COMPLETED', 'REJECTED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(st);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#059669] text-white shadow-2xs'
                  : 'bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] text-gray-600 dark:text-gray-300 hover:bg-emerald-50 dark:hover:bg-[#0E2E20]'
              }`}
            >
              {st === 'ALL' ? 'All Requests' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Withdrawals Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100 dark:border-[#163D2F] text-[11px] font-bold uppercase tracking-wider text-gray-400 bg-[#FAFBF9] dark:bg-[#071912]">
                <th className="px-4 py-3.5">Reference & Farmer</th>
                <th className="px-4 py-3.5">Destination Account</th>
                <th className="px-4 py-3.5">Amount</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Transfer Ref</th>
                <th className="px-4 py-3.5">Requested</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427] text-xs font-medium">
              {loading && withdrawals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-gray-400">
                    Loading farmer withdrawal requests...
                  </td>
                </tr>
              ) : withdrawals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-gray-400">
                    No farmer withdrawal requests matched your criteria.
                  </td>
                </tr>
              ) : (
                withdrawals.map((w) => (
                  <tr key={w.id} className="hover:bg-gray-50/70 dark:hover:bg-[#0E261D]/40 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-mono font-bold text-[#142E24] dark:text-[#E6F0EB]">
                        {w.reference}
                      </div>
                      <div className="font-semibold text-gray-700 dark:text-gray-300 mt-0.5">
                        {w.farmerName} {w.farmName ? `(${w.farmName})` : ''}
                      </div>
                      {w.farmerPhone && (
                        <div className="text-[11px] text-gray-400">{w.farmerPhone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#142E24] dark:text-[#E6F0EB] flex items-center gap-1.5">
                        <Landmark className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{w.payoutMethod || w.destination}</span>
                      </div>
                      {w.accountNumber && (
                        <div className="text-[11px] font-mono text-gray-500 mt-0.5">
                          Acct: {w.accountNumber}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#059669] dark:text-[#34D399]">
                      {w.amountFormatted}
                    </td>
                    <td className="px-4 py-3.5">{renderStatusBadge(w.status)}</td>
                    <td className="px-4 py-3.5 text-[11px] font-mono text-gray-600 dark:text-gray-300">
                      {w.externalTransferRef || (w.rejectionReason ? `Reason: ${w.rejectionReason}` : '—')}
                    </td>
                    <td className="px-4 py-3.5 text-gray-500 dark:text-gray-400 text-[11px]">
                      {new Date(w.requestedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {w.status === 'PENDING' ? (
                          <>
                            <button
                              type="button"
                              disabled={submittingId === w.id}
                              onClick={() =>
                                setWithdrawalDraft({
                                  row: w,
                                  decision: 'APPROVE',
                                  externalTransferRef: '',
                                  notes: '',
                                })
                              }
                              title="Record Transfer"
                              aria-label="Record Transfer"
                              className="p-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={submittingId === w.id}
                              onClick={() =>
                                setWithdrawalDraft({
                                  row: w,
                                  decision: 'REJECT',
                                  externalTransferRef: '',
                                  notes: '',
                                })
                              }
                              title="Reject & Release Funds"
                              aria-label="Reject & Release Funds"
                              className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 dark:text-rose-400 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setInspectRow(w)}
                            title="Inspect Withdrawal Details"
                            aria-label="Inspect Withdrawal Details"
                            className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 dark:bg-[#0E2E20] dark:hover:bg-[#14432E] dark:text-gray-300 transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={meta.page}
          totalPages={meta.totalPages}
          totalItems={meta.total}
          pageSize={meta.limit}
          loading={loading}
          itemLabel="withdrawal requests"
          onPageChange={(next) => setPage(next)}
          onPageSizeChange={(nextSize) => {
            setPage(1);
            setLimit(nextSize);
          }}
        />
      </div>

      {/* Right Slide-Over Drawer: Manual Transfer Decision */}
      <SlideOverDrawer
        open={Boolean(withdrawalDraft)}
        onClose={() => setWithdrawalDraft(null)}
        maxWidthClass="max-w-md"
        icon={
          withdrawalDraft?.decision === 'APPROVE' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          ) : (
            <XCircle className="w-5 h-5 text-rose-600" />
          )
        }
        title={
          withdrawalDraft?.decision === 'APPROVE'
            ? 'Confirm Manual Bank / Telebirr Transfer'
            : 'Reject Withdrawal & Release Funds'
        }
        subtitle={
          withdrawalDraft
            ? `${withdrawalDraft.row.reference} · ${withdrawalDraft.row.farmerName} · ${withdrawalDraft.row.amountFormatted}`
            : undefined
        }
      >
        {withdrawalDraft && (
          <form onSubmit={handleSubmitDecision} className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0E1C17] border border-[#E5EDE4] dark:border-[#1E3A2F] space-y-1.5">
              <div className="font-bold text-[#142E24] dark:text-white">
                {withdrawalDraft.row.farmerName}
                {withdrawalDraft.row.farmName ? ` (${withdrawalDraft.row.farmName})` : ''}
              </div>
              <div className="text-gray-500">
                Method: <strong>{withdrawalDraft.row.payoutMethod || withdrawalDraft.row.destination}</strong>
              </div>
              {withdrawalDraft.row.accountNumber && (
                <div className="text-gray-500 font-mono">
                  Account: <strong>{withdrawalDraft.row.accountNumber}</strong>
                </div>
              )}
              <div className="text-emerald-700 dark:text-emerald-300 font-extrabold text-sm pt-1">
                Amount: {withdrawalDraft.row.amountFormatted}
              </div>
            </div>

            {withdrawalDraft.decision === 'APPROVE' && (
              <div>
                <label className="block font-bold mb-1.5 text-[#142E24] dark:text-[#E6F0EB]">
                  External Telebirr / CBE / Bank Transfer Reference *
                </label>
                <input
                  type="text"
                  required
                  value={withdrawalDraft.externalTransferRef}
                  onChange={(e) =>
                    setWithdrawalDraft((prev) =>
                      prev ? { ...prev, externalTransferRef: e.target.value } : null
                    )
                  }
                  placeholder="e.g., TELEBIRR-TXN-984210 or FT260829..."
                  className="w-full p-2.5 rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] bg-white dark:bg-[#071912] text-[#142E24] dark:text-[#E6F0EB] font-mono text-xs focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Enter the verified off-platform transfer receipt or reference code before marking completed.
                </p>
              </div>
            )}

            <div>
              <label className="block font-bold mb-1.5 text-[#142E24] dark:text-[#E6F0EB]">
                {withdrawalDraft.decision === 'APPROVE'
                  ? 'Audit / Settlement Notes (Optional)'
                  : 'Rejection Reason (Shown to Farmer)'}
              </label>
              <textarea
                rows={3}
                required={withdrawalDraft.decision === 'REJECT'}
                value={withdrawalDraft.notes}
                onChange={(e) =>
                  setWithdrawalDraft((prev) => (prev ? { ...prev, notes: e.target.value } : null))
                }
                placeholder={
                  withdrawalDraft.decision === 'APPROVE'
                    ? 'Optional bank branch or transfer verification notes...'
                    : 'Explain why this request was rejected so the farmer can update payout details...'
                }
                className="w-full p-2.5 rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] bg-white dark:bg-[#071912] text-[#142E24] dark:text-[#E6F0EB] text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5EDE4] dark:border-[#1E3A2F]">
              <button
                type="button"
                onClick={() => setWithdrawalDraft(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-[#122D23] font-bold text-gray-700 dark:text-gray-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingId === withdrawalDraft.row.id}
                className={`px-4 py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50 ${
                  withdrawalDraft.decision === 'APPROVE'
                    ? 'bg-[#059669] hover:bg-[#047857]'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {submittingId === withdrawalDraft.row.id
                  ? 'Saving...'
                  : withdrawalDraft.decision === 'APPROVE'
                  ? 'Record Transfer'
                  : 'Reject & Release Funds'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Right Slide-Over Drawer: Completed / Rejected Withdrawal Detail */}
      <SlideOverDrawer
        open={Boolean(inspectRow)}
        onClose={() => setInspectRow(null)}
        maxWidthClass="max-w-md"
        icon={<Landmark className="w-5 h-5 text-emerald-600" />}
        title={inspectRow ? `Withdrawal ${inspectRow.reference}` : 'Withdrawal Details'}
        subtitle={inspectRow?.farmerName}
      >
        {inspectRow && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-white dark:bg-[#0E1C17] border border-[#E5EDE4] dark:border-[#1E3A2F] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Status</span>
                {renderStatusBadge(inspectRow.status)}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Amount</span>
                <span className="font-bold text-sm text-[#059669] dark:text-[#34D399]">
                  {inspectRow.amountFormatted}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Destination</span>
                <span className="font-semibold">{inspectRow.payoutMethod || inspectRow.destination}</span>
              </div>
              {inspectRow.accountNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Account</span>
                  <span className="font-mono">{inspectRow.accountNumber}</span>
                </div>
              )}
              {inspectRow.externalTransferRef && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Transfer Reference</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    {inspectRow.externalTransferRef}
                  </span>
                </div>
              )}
              {inspectRow.reviewedBy && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Reviewed By</span>
                  <span className="font-semibold">{inspectRow.reviewedBy}</span>
                </div>
              )}
              {inspectRow.processedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Processed At</span>
                  <span>{new Date(inspectRow.processedAt).toLocaleString()}</span>
                </div>
              )}
              {(inspectRow.rejectionReason || inspectRow.notes) && (
                <div className="pt-2 border-t border-gray-100 dark:border-[#1E3A2F]">
                  <div className="text-gray-400 uppercase text-[10px] font-bold mb-1">Admin Notes</div>
                  <p className="text-gray-700 dark:text-gray-300">
                    {inspectRow.rejectionReason || inspectRow.notes}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Banknote,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { adminApi, PaginationMeta } from '@/lib/adminApi';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';

interface CodReconciliationItem {
  id: string;
  workerName: string;
  workerPhone?: string;
  amount: number;
  amountFormatted: string;
  status: string;
  submittedAt: string;
  reviewedAt?: string | null;
  notes?: string | null;
}

export default function AdminCodReconciliationsPage() {
  const [items, setItems] = useState<CodReconciliationItem[]>([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    pendingAmount: 0,
    approvedCount: 0,
    approvedAmount: 0,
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
  const [decisionModal, setDecisionModal] = useState<{
    row: CodReconciliationItem;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchReconciliations = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await adminApi.getCashReconciliations({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        search: debouncedSearch || undefined,
        page,
        limit,
      });
      setItems(res.items || []);
      setMeta(res.meta);
      if (res.summary) setSummary(res.summary);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load COD reconciliations.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, page, limit]);

  useEffect(() => {
    fetchReconciliations();
  }, [fetchReconciliations]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const handleConfirmDecision = async (notesVal: string) => {
    if (!decisionModal) return;
    const { row, decision } = decisionModal;
    const cleanNote = notesVal.trim();
    if (decision === 'REJECTED' && !cleanNote) {
      showToast('error', 'Please enter a rejection reason so the courier can reconcile.');
      return;
    }
    setSubmittingId(row.id);
    try {
      await adminApi.decideReconciliation(row.id, decision, cleanNote || undefined);
      setDecisionModal(null);
      showToast(
        'success',
        `COD cash remittance of ${row.amountFormatted} from ${row.workerName} marked ${decision.toLowerCase()}.`
      );
      await fetchReconciliations();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to record COD reconciliation decision.');
    } finally {
      setSubmittingId(null);
    }
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'APPROVED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F8F0] text-[#0A7A53] dark:bg-[#0C3322] dark:text-[#34D399] border border-[#BDE7D3] dark:border-[#144730]">
          <CheckCircle2 className="w-3 h-3" /> Approved
        </span>
      );
    }
    if (status === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-200 dark:border-rose-900">
          <XCircle className="w-3 h-3" /> Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
        <Clock className="w-3 h-3" /> Pending Review
      </span>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2.5">
            <Banknote className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>COD Cash-on-Delivery Reconciliations</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Review and verify cash collected on delivery remitted by couriers before settling pending balances.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchReconciliations}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Ledger</span>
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
          <button type="button" onClick={fetchReconciliations} className="underline font-bold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Pending Cash Remittances
          </span>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-display">
            ETB {summary.pendingAmount.toLocaleString()}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">{summary.pendingCount} submission(s) pending</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Verified COD Remitted
          </span>
          <div className="text-2xl font-bold text-[#059669] dark:text-[#34D399] mt-1 font-display">
            ETB {summary.approvedAmount.toLocaleString()}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">{summary.approvedCount} remittance(s) cleared</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Rejected Submissions
          </span>
          <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1 font-display">
            {summary.rejectedCount}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">Returned for courier correction</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Matching Submissions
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
            placeholder="Search by courier name, phone, or reconciliation notes..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-[#0A2218] text-[#142E24] dark:text-[#E6F0EB] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl focus:outline-none focus:border-emerald-500 shadow-2xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((st) => (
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
              {st === 'ALL' ? 'All Records' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100 dark:border-[#163D2F] text-[11px] font-bold uppercase tracking-wider text-gray-400 bg-[#FAFBF9] dark:bg-[#071912]">
                <th className="px-4 py-3.5">Courier</th>
                <th className="px-4 py-3.5">Remitted Cash</th>
                <th className="px-4 py-3.5">Notes / Receipt</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Submitted</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427] text-xs font-medium">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-gray-400">
                    Loading COD cash reconciliations...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-gray-400">
                    No COD cash reconciliations found.
                  </td>
                </tr>
              ) : (
                items.map((rec) => (
                  <tr key={rec.id} className="hover:bg-gray-50/70 dark:hover:bg-[#0E261D]/40 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-[#142E24] dark:text-[#E6F0EB]">{rec.workerName}</div>
                      {rec.workerPhone && <div className="text-[11px] text-gray-400">{rec.workerPhone}</div>}
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#059669] dark:text-[#34D399]">
                      {rec.amountFormatted}
                    </td>
                    <td className="px-4 py-3.5 text-gray-600 dark:text-gray-300 max-w-xs truncate">
                      {rec.notes || '—'}
                    </td>
                    <td className="px-4 py-3.5">{renderStatusBadge(rec.status)}</td>
                    <td className="px-4 py-3.5 text-gray-500 dark:text-gray-400 text-[11px]">
                      {new Date(rec.submittedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {rec.status === 'PENDING' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={submittingId === rec.id}
                            onClick={() => setDecisionModal({ row: rec, decision: 'APPROVED' })}
                            title="Approve COD Remittance"
                            aria-label="Approve COD Remittance"
                            className="p-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={submittingId === rec.id}
                            onClick={() => setDecisionModal({ row: rec, decision: 'REJECTED' })}
                            title="Reject COD Remittance"
                            aria-label="Reject COD Remittance"
                            className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 dark:text-rose-400 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-400">
                          {rec.reviewedAt ? new Date(rec.reviewedAt).toLocaleDateString() : 'Reviewed'}
                        </span>
                      )}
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
          itemLabel="COD reconciliations"
          onPageChange={(next) => setPage(next)}
          onPageSizeChange={(nextSize) => {
            setPage(1);
            setLimit(nextSize);
          }}
        />
      </div>

      {/* Confirmation Dialog for COD Reconciliation Approval / Rejection */}
      <ActionDialogModal
        open={Boolean(decisionModal)}
        mode="prompt"
        danger={decisionModal?.decision === 'REJECTED'}
        title={
          decisionModal?.decision === 'APPROVED'
            ? `Approve COD Remittance (${decisionModal.row.amountFormatted})`
            : `Reject COD Remittance (${decisionModal?.row.amountFormatted})`
        }
        description={
          decisionModal
            ? decisionModal.decision === 'APPROVED'
              ? `Confirm cash received from courier ${decisionModal.row.workerName} and settle pending COD balance.`
              : `Reject submission from ${decisionModal.row.workerName}. Enter the reason so the courier can reconcile.`
            : undefined
        }
        defaultValue={
          decisionModal?.decision === 'APPROVED' ? 'Cash remittance verified' : ''
        }
        placeholder={
          decisionModal?.decision === 'APPROVED'
            ? 'Cash deposit slip / office verification reference...'
            : 'Specify discrepancy or missing deposit reference...'
        }
        confirmLabel={
          decisionModal?.decision === 'APPROVED' ? 'Approve Remittance' : 'Reject Remittance'
        }
        loading={Boolean(submittingId)}
        onConfirm={handleConfirmDecision}
        onClose={() => setDecisionModal(null)}
      />
    </div>
  );
}

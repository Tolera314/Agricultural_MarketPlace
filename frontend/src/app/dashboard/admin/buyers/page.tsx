'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  CheckCircle2,
  RefreshCw,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { adminApi, type PaginationMeta } from '@/lib/adminApi';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { UrlSearchParamSync } from '@/components/ui/UrlSearchParamSync';

export default function AdminBuyersPage() {
  const [buyers, setBuyers] = useState<any[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [statusDialog, setStatusDialog] = useState<{ userId: string; nextActive: boolean } | null>(null);
  const [buyerDetail, setBuyerDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchBuyers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.getBuyersPaged({
        search: search || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        page,
        limit: 25,
      });
      setBuyers(res.items || []);
      setMeta(res.meta);
    } catch (err: any) {
      console.error('Failed to load buyers:', err);
      setErrorMessage(err?.message || 'Unable to load buyer accounts.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page]);

  useEffect(() => {
    fetchBuyers();
  }, [fetchBuyers]);

  const handleInspectBuyer = async (userId: string) => {
    setDetailLoading(true);
    setBuyerDetail(null);
    setErrorMessage(null);
    try {
      const res = await adminApi.getBuyerById(userId);
      setBuyerDetail(res);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to load buyer profile details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusToggle = (userId: string, currentActive: boolean) => {
    setErrorMessage(null);
    setStatusDialog({ userId, nextActive: !currentActive });
  };

  const confirmStatusToggle = async (reason: string) => {
    if (!statusDialog) return;
    const { userId, nextActive } = statusDialog;
    setUpdatingId(userId);
    setErrorMessage(null);
    try {
      await adminApi.updateBuyerStatus(userId, nextActive, reason);
      setBuyers((prev) =>
        prev.map((b) => (b.id === userId ? { ...b, isActive: nextActive } : b))
      );
      setStatusDialog(null);
      setActionMessage(`Buyer account successfully ${nextActive ? 'reactivated' : 'restricted'}.`);
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update buyer status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Buyer Accounts
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Oversee consumer profiles, lifetime order history, and account restrictions.
          </p>
        </div>

        <button
          onClick={fetchBuyers}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {actionMessage && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{actionMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 rounded-xl flex items-center justify-between gap-2">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className="underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by buyer name, phone, or email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-10 pr-4 py-2 text-xs bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5]"
        >
          <option value="ALL">All Account States</option>
          <option value="ACTIVE">Active Buyers</option>
          <option value="SUSPENDED">Restricted / Suspended</option>
        </select>
      </div>

      {/* Buyers Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/75 dark:bg-[#0C2A1E]/60 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider border-b border-[#E3EAE5] dark:border-[#163D2F]">
              <tr>
                <th className="px-5 py-3.5">Buyer Name</th>
                <th className="px-4 py-3.5">Phone Number</th>
                <th className="px-4 py-3.5">Email Address</th>
                <th className="px-4 py-3.5">Preferred Delivery Address</th>
                <th className="px-4 py-3.5">Total Orders</th>
                <th className="px-4 py-3.5">Total Spend</th>
                <th className="px-4 py-3.5">Account State</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-gray-500">
                    Loading buyer accounts...
                  </td>
                </tr>
              ) : buyers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-gray-500">
                    No buyers found matching your search.
                  </td>
                </tr>
              ) : (
                buyers.map((b) => (
                  <tr key={b.id} className="hover:bg-gray-50/50 dark:hover:bg-[#0E2F22]/30 transition-colors">
                    <td className="px-5 py-3.5 font-bold text-[#142E24] dark:text-[#E2EAE5]">
                      {b.fullName}
                    </td>

                    <td className="px-4 py-3.5 font-medium text-gray-700 dark:text-gray-300">
                      {b.phone}
                    </td>

                    <td className="px-4 py-3.5 text-gray-500 dark:text-gray-400">
                      {b.email || '—'}
                    </td>

                    <td className="px-4 py-3.5 text-gray-600 dark:text-gray-400 max-w-xs truncate">
                      {b.address}
                    </td>

                    <td className="px-4 py-3.5 font-bold text-gray-800 dark:text-gray-200">
                      {b.orderCount} Orders
                    </td>

                    <td className="px-4 py-3.5 font-bold text-[#0A7A53] dark:text-[#34D399]">
                      {b.totalSpendFormatted}
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          b.isActive
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        {b.isActive ? 'Active' : 'Restricted'}
                      </span>
                    </td>

                    <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => handleInspectBuyer(b.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#0E2F22] border border-gray-200 dark:border-[#174A33] text-gray-700 dark:text-gray-200 hover:border-emerald-500 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Details
                      </button>
                      <button
                        disabled={updatingId === b.id}
                        onClick={() => handleStatusToggle(b.id, b.isActive)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                          b.isActive
                            ? 'border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300'
                            : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-900/60 dark:text-emerald-300'
                        }`}
                      >
                        {b.isActive ? 'Restrict' : 'Restore'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-[#E3EAE5] dark:border-[#163D2F] flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} buyers)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded-lg border border-gray-200 dark:border-[#163D2F] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-gray-200 dark:border-[#163D2F] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Buyer Detail Modal */}
      {(buyerDetail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-gray-100 dark:border-[#163D2F] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB]">
                  {buyerDetail?.buyer?.fullName || 'Loading buyer...'}
                </h2>
                {buyerDetail?.buyer && (
                  <p className="text-gray-500 dark:text-gray-400">
                    {buyerDetail.buyer.phone || '—'} · {buyerDetail.buyer.email || '—'}
                  </p>
                )}
              </div>
              <button onClick={() => setBuyerDetail(null)} className="text-gray-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {detailLoading ? (
              <p className="text-center py-8 text-gray-500">Loading buyer history...</p>
            ) : (
              buyerDetail && (
                <div className="space-y-4">
                  <div>
                    <h3 className="font-bold text-sm mb-2">Recent Orders ({(buyerDetail.recentOrders || []).length})</h3>
                    {(buyerDetail.recentOrders || []).length === 0 ? (
                      <p className="text-gray-500">No orders placed yet.</p>
                    ) : (
                      <div className="divide-y divide-gray-100 dark:divide-[#143427] border border-gray-100 dark:border-[#163D2F] rounded-xl">
                        {buyerDetail.recentOrders.slice(0, 8).map((ord: any) => (
                          <div key={ord.id} className="p-2.5 flex justify-between">
                            <div>
                              <span className="font-mono font-bold">#{ord.id.slice(0, 8)}</span> · {ord.status} ({ord.paymentStatus})
                              <p className="text-[11px] text-gray-400">{ord.deliveryAddress}</p>
                            </div>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              ETB {Number(ord.totalAmount).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400 font-semibold">Disputes Raised</p>
                      <p className="font-bold text-base mt-0.5">{(buyerDetail.disputesRaised || []).length}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400 font-semibold">Reports Against Account</p>
                      <p className="font-bold text-base mt-0.5">{(buyerDetail.reportsAgainst || []).length}</p>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      <UrlSearchParamSync onSync={setSearch} />

      <ActionDialogModal
        open={Boolean(statusDialog)}
        mode="prompt"
        danger={statusDialog ? !statusDialog.nextActive : false}
        title={statusDialog?.nextActive ? 'Reactivate Buyer Account' : 'Restrict Buyer Account'}
        description={`Provide an administrative audit reason to ${statusDialog?.nextActive ? 'reactivate' : 'restrict'} this buyer account.`}
        defaultValue="Account compliance review"
        confirmLabel={statusDialog?.nextActive ? 'Reactivate Account' : 'Restrict Account'}
        loading={Boolean(updatingId)}
        onConfirm={confirmStatusToggle}
        onClose={() => setStatusDialog(null)}
      />
    </div>
  );
}

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  RotateCcw,
  Eye,
  AlertCircle,
} from 'lucide-react';
import { adminApi, PaginationMeta } from '@/lib/adminApi';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';

interface PaymentTransactionItem {
  id: string;
  orderId: string;
  buyerName: string;
  buyerPhone?: string | null;
  amount: number;
  amountFormatted: string;
  refundAmount: number;
  commission: number;
  deliveryFee: number;
  paymentMethod: string;
  paymentStatus: string;
  date: string;
}

function formatPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'CASH_ON_DELIVERY':
    case 'COD':
      return 'Cash on Delivery';
    case 'CHAPA':
      return 'Chapa Digital';
    case 'TELEBIRR':
      return 'Telebirr';
    case 'CBEBIRR':
      return 'CBE Birr';
    case 'BANK_TRANSFER':
      return 'Bank Transfer';
    case 'OTHER_DIGITAL':
      return 'Other Digital';
    default:
      return method.replace(/_/g, ' ');
  }
}

export default function AdminPaymentTransactionsPage() {
  const [items, setItems] = useState<PaymentTransactionItem[]>([]);
  const [summary, setSummary] = useState({
    completedCount: 0,
    grossVolume: 0,
    platformCommission: 0,
    pendingCount: 0,
    totalRefunded: 0,
  });
  const [meta, setMeta] = useState<PaginationMeta>({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTxn, setSelectedTxn] = useState<PaymentTransactionItem | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await adminApi.getPaymentTransactions({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        method: methodFilter !== 'ALL' ? methodFilter : undefined,
        search: debouncedSearch || undefined,
        page,
        limit,
      });
      setItems(res.items || []);
      setMeta(res.meta);
      if (res.summary) setSummary(res.summary);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load payment transactions.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, methodFilter, debouncedSearch, page, limit]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F8F0] text-[#0A7A53] dark:bg-[#0C3322] dark:text-[#34D399] border border-[#BDE7D3] dark:border-[#144730]">
            <CheckCircle2 className="w-3 h-3" /> Completed
          </span>
        );
      case 'REFUNDED':
      case 'PARTIALLY_REFUNDED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900">
            <RotateCcw className="w-3 h-3" /> {status.replace(/_/g, ' ')}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <Clock className="w-3 h-3" /> {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2.5">
            <CreditCard className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            <span>Payment Transactions</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Audit Chapa digital payments, Cash-on-Delivery settlements, platform commissions, and buyer refunds.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchTransactions}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Ledger</span>
        </button>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" />{loadError}</span>
          <button type="button" onClick={fetchTransactions} className="underline font-bold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Completed Payment Volume
          </span>
          <div className="text-2xl font-bold text-[#059669] dark:text-[#34D399] mt-1 font-display">
            ETB {summary.grossVolume.toLocaleString()}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">{summary.completedCount} settled transaction(s)</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Platform Commissions
          </span>
          <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1 font-display">
            ETB {summary.platformCommission.toLocaleString()}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">Net marketplace service fee revenue</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Pending Settlement
          </span>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 font-display">
            {summary.pendingCount}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">Orders awaiting Chapa or COD settlement</p>
        </div>
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Total Refunded
          </span>
          <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 mt-1 font-display">
            ETB {summary.totalRefunded.toLocaleString()}
          </div>
          <p className="text-[11px] text-gray-500 mt-0.5">Buyer dispute & cancellation refunds</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by order ID, buyer name, or phone..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-[#0A2218] text-[#142E24] dark:text-[#E6F0EB] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl focus:outline-none focus:border-emerald-500 shadow-2xs"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => {
            setPage(1);
            setMethodFilter(e.target.value);
          }}
          aria-label="Filter by payment method"
          className="px-3.5 py-2.5 text-xs font-bold bg-white dark:bg-[#0A2218] text-[#142E24] dark:text-[#E6F0EB] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl focus:outline-none focus:border-emerald-500 cursor-pointer"
        >
          <option value="ALL">All Payment Methods</option>
          <option value="CHAPA">Chapa Digital</option>
          <option value="CASH_ON_DELIVERY">Cash on Delivery</option>
          <option value="TELEBIRR">Telebirr</option>
          <option value="CBEBIRR">CBE Birr</option>
          <option value="BANK_TRANSFER">Bank Transfer</option>
          <option value="OTHER_DIGITAL">Other Digital</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          aria-label="Filter by payment status"
          className="px-3.5 py-2.5 text-xs font-bold bg-white dark:bg-[#0A2218] text-[#142E24] dark:text-[#E6F0EB] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl focus:outline-none focus:border-emerald-500 cursor-pointer"
        >
          <option value="ALL">All Statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="PENDING">Pending</option>
          <option value="PARTIALLY_REFUNDED">Partially Refunded</option>
          <option value="REFUNDED">Refunded</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100 dark:border-[#163D2F] text-[11px] font-bold uppercase tracking-wider text-gray-400 bg-[#FAFBF9] dark:bg-[#071912]">
                <th className="px-4 py-3.5">Order ID</th>
                <th className="px-4 py-3.5">Buyer</th>
                <th className="px-4 py-3.5">Method</th>
                <th className="px-4 py-3.5">Gross Amount</th>
                <th className="px-4 py-3.5">Commission</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-[#143427] text-xs font-medium">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    Loading payment transactions...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    No payment transactions found.
                  </td>
                </tr>
              ) : (
                items.map((txn) => (
                  <tr key={txn.id} className="hover:bg-gray-50/70 dark:hover:bg-[#0E261D]/40 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-bold text-[#142E24] dark:text-[#E6F0EB]">
                      #{txn.orderId.slice(-6).toUpperCase()}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#142E24] dark:text-[#E6F0EB]">{txn.buyerName}</div>
                      {txn.buyerPhone && <div className="text-[11px] text-gray-400">{txn.buyerPhone}</div>}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="px-2 py-0.5 rounded-lg bg-gray-100 dark:bg-[#0E2E20] text-[10px] font-bold">
                        {formatPaymentMethodLabel(txn.paymentMethod)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#059669] dark:text-[#34D399]">
                      {txn.amountFormatted}
                      {txn.refundAmount > 0 && (
                        <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          Refunded: ETB {txn.refundAmount.toLocaleString()}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-gray-600 dark:text-gray-300 font-semibold">
                      ETB {txn.commission.toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5">{renderStatusBadge(txn.paymentStatus)}</td>
                    <td className="px-4 py-3.5 text-gray-500 dark:text-gray-400 text-[11px]">
                      {new Date(txn.date).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedTxn(txn)}
                        title="Inspect Payment Breakdown"
                        aria-label="Inspect Payment Breakdown"
                        className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 dark:bg-[#0E2E20] dark:hover:bg-[#14432E] dark:text-gray-300 transition-colors cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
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
          itemLabel="transactions"
          onPageChange={(next) => setPage(next)}
          onPageSizeChange={(nextSize) => {
            setPage(1);
            setLimit(nextSize);
          }}
        />
      </div>

      {/* Right Slide-Over Drawer: Payment Breakdown */}
      <SlideOverDrawer
        open={Boolean(selectedTxn)}
        onClose={() => setSelectedTxn(null)}
        maxWidthClass="max-w-md"
        icon={<CreditCard className="w-5 h-5 text-emerald-600" />}
        title={selectedTxn ? `Payment #${selectedTxn.orderId.slice(-6).toUpperCase()}` : 'Payment Details'}
        subtitle={selectedTxn?.buyerName}
      >
        {selectedTxn && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-white dark:bg-[#0E1C17] border border-[#E5EDE4] dark:border-[#1E3A2F] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Order Reference</span>
                <span className="font-mono font-bold">{selectedTxn.orderId}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Payment Method</span>
                <span className="font-bold">{formatPaymentMethodLabel(selectedTxn.paymentMethod)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Status</span>
                {renderStatusBadge(selectedTxn.paymentStatus)}
              </div>
              <div className="pt-2 border-t border-gray-100 dark:border-[#1E3A2F] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Gross Total Paid</span>
                  <span className="font-bold text-[#059669] dark:text-[#34D399]">{selectedTxn.amountFormatted}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Delivery Fee</span>
                  <span className="font-semibold">ETB {selectedTxn.deliveryFee.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Platform Commission</span>
                  <span className="font-semibold">ETB {selectedTxn.commission.toLocaleString()}</span>
                </div>
                {selectedTxn.refundAmount > 0 && (
                  <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400">
                    <span>Refunded Amount</span>
                    <span className="font-bold">- ETB {selectedTxn.refundAmount.toLocaleString()}</span>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-[#1E3A2F]">
                <span className="text-gray-500">Recorded Date</span>
                <span>{new Date(selectedTxn.date).toLocaleString()}</span>
              </div>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

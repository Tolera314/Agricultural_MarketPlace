'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { farmerApi } from '@/lib/farmerApi';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { FarmerHeaderControls } from '@/components/farmer/FarmerHeaderControls';
import {
  DollarSign,
  TrendingUp,
  Download,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  Menu,
  Building,
  Smartphone,
  RefreshCw,
} from 'lucide-react';

export default function FarmerEarningsPage(props: any) {
  const { openSidebar } = useDashboardSidebar();
  const onOpenSidebar = props?.onOpenSidebar || openSidebar;
  const { user } = useAuth();
  const [withdrawModal, setWithdrawModal] = useState(false);
  const [withdrawSuccess, setWithdrawSuccess] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [destination, setDestination] = useState('Telebirr Wallet');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [txPage, setTxPage] = useState(1);
  const TX_PER_PAGE = 12;
  const [earningsData, setEarningsData] = useState<{
    availableBalance: number;
    pendingSettlement: number;
    lifetimeRevenue: number;
    netRevenue: number;
    refundDeductions: number;
    pendingWithdrawals: number;
    completedWithdrawals: number;
    transactions: any[];
    payoutDestination: {
      type?: string;
      method?: string;
      account?: string | null;
    } | null;
  }>({
    availableBalance: 0,
    pendingSettlement: 0,
    lifetimeRevenue: 0,
    netRevenue: 0,
    refundDeductions: 0,
    pendingWithdrawals: 0,
    completedWithdrawals: 0,
    transactions: [],
    payoutDestination: null,
  });

  const loadEarnings = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await farmerApi.getEarnings();
      if (res && res.data) {
        setEarningsData({
          availableBalance: res.data.availableBalance ?? 0,
          pendingSettlement: res.data.pendingSettlement ?? 0,
          lifetimeRevenue: res.data.lifetimeRevenue ?? 0,
          netRevenue: res.data.netRevenue ?? res.data.lifetimeRevenue ?? 0,
          refundDeductions: res.data.refundDeductions ?? 0,
          pendingWithdrawals: res.data.pendingWithdrawals ?? 0,
          completedWithdrawals: res.data.completedWithdrawals ?? 0,
          transactions: Array.isArray(res.data.transactions) ? res.data.transactions : [],
          payoutDestination: res.data.payoutDestination || null,
        });
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load earnings and payout ledger from database.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEarnings();
  }, [loadEarnings]);

  const handleWithdraw = async () => {
    setWithdrawError(null);
    const amt = parseFloat(withdrawAmount);
    if (!amt || amt <= 0) {
      setWithdrawError('Please enter a valid transfer amount.');
      return;
    }
    if (amt > earningsData.availableBalance) {
      setWithdrawError(`Transfer amount exceeds available balance (ETB ${earningsData.availableBalance.toLocaleString()}).`);
      return;
    }

    setIsSubmitting(true);
    try {
      const isTelebirr = destination.toLowerCase().includes('telebirr');
      await farmerApi.requestWithdrawal(amt, destination, {
        payoutMethod: isTelebirr ? 'TELEBIRR' : 'CBE',
        accountNumber: earningsData.payoutDestination?.account || user?.phone || null,
      });
      setWithdrawSuccess(true);
      await loadEarnings();
    } catch (err: any) {
      setWithdrawError(err?.message || 'Failed to process withdrawal request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportStatement = () => {
    const csvRows = [
      ['Transaction ID', 'Type', 'Reference / Order', 'Date', 'Amount', 'Status'],
      ...earningsData.transactions.map((tx) => [
        `"${tx.id}"`,
        `"${tx.type}"`,
        `"${tx.orderId}"`,
        `"${tx.date}"`,
        `"${tx.amount}"`,
        `"${tx.status}"`,
      ]),
    ];
    const csvContent = 'data:text/csv;charset=utf-8,' + csvRows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `farmer_statement_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#F4F6F5] dark:bg-[#0B1512]">
      {/* Header */}
      <header className="shrink-0 bg-white dark:bg-[#0D2118] border-b border-gray-100 dark:border-white/5 px-4 sm:px-6 h-16 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenSidebar}
            className="lg:hidden p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg font-extrabold text-[#173F35] dark:text-white flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              Earnings & Direct Payouts
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:block">
              Track farm revenues, pending clearances, and Telebirr / Bank payouts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadEarnings}
            disabled={isLoading}
            className="p-2 rounded-xl border border-gray-200 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/5 text-gray-600 dark:text-gray-300 transition-colors cursor-pointer"
            title="Refresh Ledger"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => {
              setWithdrawSuccess(false);
              setWithdrawModal(true);
            }}
            className="px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm flex items-center gap-1.5"
          >
            <ArrowUpRight className="w-4 h-4" />
            <span className="hidden sm:inline">Withdraw Funds</span>
            <span className="sm:hidden">Withdraw</span>
          </button>
          <FarmerHeaderControls />
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {loadError && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
            <span className="font-semibold">{loadError}</span>
            <button onClick={loadEarnings} className="underline font-bold cursor-pointer shrink-0">
              Retry
            </button>
          </div>
        )}
        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#0D2118] p-5 rounded-2xl border border-gray-100 dark:border-white/5 shadow-xs">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Available Balance</span>
            <div className="text-2xl font-black text-emerald-600 mt-1">
              ETB {Number(earningsData.availableBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              {earningsData.pendingWithdrawals > 0
                ? `ETB ${Number(earningsData.pendingWithdrawals).toLocaleString()} reserved pending admin verification`
                : 'Ready to request payout'}
            </p>
          </div>
          <div className="bg-white dark:bg-[#0D2118] p-5 rounded-2xl border border-gray-100 dark:border-white/5 shadow-xs">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Pending Settlement</span>
            <div className="text-2xl font-black text-amber-600 mt-1">
              ETB {Number(earningsData.pendingSettlement).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              Clearing upon delivery proof
            </p>
          </div>
          <div className="bg-white dark:bg-[#0D2118] p-5 rounded-2xl border border-gray-100 dark:border-white/5 shadow-xs">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Net Earned Revenue</span>
            <div className="text-2xl font-black text-[#173F35] dark:text-white mt-1">
              ETB {Number(earningsData.netRevenue).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              {earningsData.refundDeductions > 0
                ? `Gross ETB ${Number(earningsData.lifetimeRevenue).toLocaleString()} minus ETB ${Number(earningsData.refundDeductions).toLocaleString()} refund adjustments`
                : 'Verified farm sales ledger'}
            </p>
          </div>
        </div>

        {/* Transactions list */}
        <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/5 shadow-xs p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-extrabold text-sm text-gray-800 dark:text-white">Recent Transactions</h2>
            <button
              onClick={handleExportStatement}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Statement (CSV)
            </button>
          </div>

          <div className="divide-y divide-gray-100 dark:divide-white/5">
            {earningsData.transactions.slice((txPage - 1) * TX_PER_PAGE, txPage * TX_PER_PAGE).map((tx) => {
              const isDebit =
                typeof tx.amount === 'number'
                  ? tx.amount < 0
                  : String(tx.amount ?? '').trim().startsWith('-');
              const displayAmount =
                typeof tx.amount === 'number'
                  ? `${tx.amount < 0 ? '-' : '+'} ETB ${Math.abs(tx.amount).toLocaleString()}`
                  : String(tx.amount ?? 'ETB 0');
              return (
                <div key={tx.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-gray-800 dark:text-white">{tx.type}</div>
                    <div className="text-[11px] text-gray-400">{tx.orderId} · {tx.date}</div>
                  </div>
                  <div className="text-right">
                    <div className={`font-black ${isDebit ? 'text-gray-700 dark:text-gray-300' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {displayAmount}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        tx.status === 'Completed'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : tx.status === 'Rejected' || tx.status === 'Deducted'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          : tx.status === 'Pending Admin Approval'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {tx.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <PaginationBar
            page={txPage}
            totalPages={Math.max(1, Math.ceil(earningsData.transactions.length / TX_PER_PAGE))}
            totalItems={earningsData.transactions.length}
            pageSize={TX_PER_PAGE}
            loading={isLoading}
            itemLabel="transactions"
            onPageChange={setTxPage}
          />
        </div>
      </div>

      {/* Withdrawal Slide-Over Drawer */}
      {withdrawModal && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setWithdrawModal(false)}
        >
          <div
            className="w-full max-w-md h-full bg-white dark:bg-[#0D2118] p-6 shadow-2xl border-l border-gray-100 dark:border-white/10 overflow-y-auto animate-in slide-in-from-right duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-extrabold text-base text-gray-800 dark:text-white mb-2">
              Request Payout Withdrawal
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              Submit a payout request to your verified Telebirr or bank account. Funds are reserved immediately and transferred after admin verification.
            </p>

            {withdrawSuccess ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
                  <Clock className="w-6 h-6" />
                </div>
                <h4 className="font-bold text-sm text-gray-800 dark:text-white">
                  Withdrawal Request Submitted (Pending Admin Verification)
                </h4>
                <p className="text-xs text-gray-500">
                  ETB {parseFloat(withdrawAmount || '0').toLocaleString()} payout request to {destination} is awaiting admin transfer approval.
                </p>
                <button
                  onClick={() => setWithdrawModal(false)}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase">Amount (ETB)</label>
                  <input
                    type="number"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    className="w-full mt-1 p-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-sm font-bold bg-gray-50 dark:bg-white/5"
                  />
                  <div className="text-[10px] text-gray-400 mt-1">
                    Available: ETB {earningsData.availableBalance.toLocaleString()}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-gray-400 uppercase">Select Destination</label>
                  <div
                    onClick={() => setDestination('Telebirr Wallet')}
                    className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors ${
                      destination === 'Telebirr Wallet'
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-gray-200 dark:border-white/10'
                    }`}
                  >
                    <Smartphone className="w-5 h-5 text-emerald-600" />
                    <div className="text-xs">
                      <div className="font-bold text-emerald-900 dark:text-emerald-200">Telebirr Wallet</div>
                      <div className="text-gray-500">
                        {earningsData.payoutDestination?.account || user?.phone || 'Configure Telebirr wallet in Settings'} ({user?.fullName || 'Account holder'})
                      </div>
                    </div>
                  </div>
                  <div
                    onClick={() => setDestination('Commercial Bank of Ethiopia (CBE)')}
                    className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors ${
                      destination === 'Commercial Bank of Ethiopia (CBE)'
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-gray-200 dark:border-white/10 opacity-70'
                    }`}
                  >
                    <Building className="w-5 h-5 text-gray-500" />
                    <div className="text-xs">
                      <div className="font-bold text-gray-800 dark:text-white">Commercial Bank of Ethiopia (CBE)</div>
                      <div className="text-gray-500">
                        {(earningsData.payoutDestination?.method === 'CBE' || earningsData.payoutDestination?.type === 'CBE') &&
                        earningsData.payoutDestination?.account
                          ? `Account: ${earningsData.payoutDestination.account}`
                          : 'Configure CBE payout account in Farmer Settings before requesting'}
                      </div>
                    </div>
                  </div>
                </div>

                {withdrawError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                    {withdrawError}
                  </div>
                )}

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    onClick={() => setWithdrawModal(false)}
                    className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-white/10 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleWithdraw}
                    disabled={isSubmitting}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSubmitting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Submit Withdrawal Request</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

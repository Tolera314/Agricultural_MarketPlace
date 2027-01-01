'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Download,
  RefreshCw,
  CreditCard,
  ShieldCheck,
  Package,
  AlertCircle,
} from 'lucide-react';
import { adminApi } from '@/lib/adminApi';

function csvSafeCell(val: unknown): string {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export default function AdminReportsPage() {
  const [report, setReport] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<string>('7d');

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getReports(period as any);
      setReport(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load operational and financial reports.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void fetchReports();
  }, [fetchReports]);

  const handleExportCSV = () => {
    if (!report?.summary) return;
    const rows: Array<[string, unknown]> = [
      ['Period', report.period || period],
      ['Total Orders', report.summary.totalOrders],
      ['Active / Completed Orders', report.summary.activeOrders ?? report.summary.totalOrders],
      ['Cancelled Orders', report.summary.cancelledOrders ?? 0],
      ['Refunded Orders', report.summary.refundedOrders ?? 0],
      ['Gross Merchandise Value (ETB)', report.summary.grossVolume],
      ['Platform Commission Revenue (ETB)', report.summary.platformCommission],
      ['Delivery Logistics Fees (ETB)', report.summary.deliveryFees],
      ['Local Orders', report.summary.localOrders],
      ['Intercity Orders', report.summary.intercityOrders],
      ['Registered Buyers', report.summary.registeredBuyers],
    ];
    for (const [method, count] of Object.entries(report.paymentMethodBreakdown || {})) {
      rows.push([`Payment Method: ${method}`, count]);
    }
    for (const [status, count] of Object.entries(report.statusBreakdown || {})) {
      rows.push([`Order Status: ${status}`, count]);
    }

    const csvBody =
      'Metric,Value\n' +
      rows.map(([k, v]) => `${csvSafeCell(k)},${csvSafeCell(v)}`).join('\n');
    const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `agrimarket_report_${period}_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Operational &amp; Financial Reports
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Aggregated marketplace metrics, revenue attribution, and CSV data export.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EAE5] focus:outline-none focus:border-[#10B981]"
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
          </select>

          <button
            type="button"
            onClick={() => void fetchReports()}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!report || loading}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition-all shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => void fetchReports()} className="underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {loading && !report ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-28 rounded-2xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] animate-pulse"
            />
          ))}
        </div>
      ) : null}

      {/* Summary KPI Cards */}
      {report && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Gross Merchandise Value (GMV)
            </span>
            <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB]">
              {report.summary.grossVolumeFormatted}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Across {report.summary.activeOrders ?? report.summary.totalOrders} active/completed orders (excludes cancelled &amp; refunded)
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Platform Commission (Net Revenue)
            </span>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {report.summary.platformCommissionFormatted}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">Collected marketplace service fee</p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Delivery Logistics Fees
            </span>
            <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
              ETB {Number(report.summary.deliveryFees || 0).toLocaleString()}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">Carrier dispatch fees collected</p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Total Period Orders
            </span>
            <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB]">
              {Number(report.summary.totalOrders || 0).toLocaleString()}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {report.summary.cancelledOrders ?? 0} cancelled · {report.summary.refundedOrders ?? 0} refunded
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Local vs Intercity Trade
            </span>
            <div className="text-lg font-bold text-gray-800 dark:text-gray-200 mt-1">
              {report.summary.localOrders} Local · {report.summary.intercityOrders} Intercity
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">Across verified municipal corridors</p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Registered Buyers
            </span>
            <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB]">
              {Number(report.summary.registeredBuyers || 0).toLocaleString()}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">Verified buyer accounts on platform</p>
          </div>
        </div>
      )}

      {/* Payment Channels Breakdown */}
      {report && (
        <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-600" />
            <span>Payment Method Distribution</span>
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {Object.entries(report.paymentMethodBreakdown || {}).map(([method, count]: [string, any]) => (
              <div
                key={method}
                className="p-4 rounded-xl border border-gray-100 dark:border-[#163D2F] bg-gray-50/50 dark:bg-[#0E2F22]/30 text-center"
              >
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-300">
                  {count} Orders
                </div>
                <div className="text-xs font-semibold text-gray-600 dark:text-gray-400 mt-0.5">
                  {method.replace(/_/g, ' ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Order Status & KYC Verification Breakdowns */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-600" />
              <span>Order Status Breakdown</span>
            </h2>
            {Object.keys(report.statusBreakdown || {}).length === 0 ? (
              <p className="text-xs text-gray-400">No orders recorded in the selected period.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {Object.entries(report.statusBreakdown || {}).map(([status, count]: [string, any]) => (
                  <div
                    key={status}
                    className="p-3 rounded-xl border border-gray-100 dark:border-[#163D2F] bg-gray-50/50 dark:bg-[#0E2F22]/30"
                  >
                    <div className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB]">{count}</div>
                    <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 truncate">
                      {status.replace(/_/g, ' ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Farmer &amp; Worker Verification Totals</span>
            </h2>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <div className="font-bold text-gray-500 uppercase tracking-wide text-[10px]">Farmers</div>
                {(report.farmerStatusCounts || []).map((row: any) => (
                  <div
                    key={row.verificationStatus}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/70 dark:bg-[#0E2F22]/30 border border-gray-100 dark:border-[#163D2F]"
                  >
                    <span className="font-medium text-gray-700 dark:text-gray-300">
                      {row.verificationStatus}
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">{row._count}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <div className="font-bold text-gray-500 uppercase tracking-wide text-[10px]">Delivery Workers</div>
                {(report.workerStatusCounts || []).map((row: any) => (
                  <div
                    key={row.verificationStatus}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/70 dark:bg-[#0E2F22]/30 border border-gray-100 dark:border-[#163D2F]"
                  >
                    <span className="font-medium text-gray-700 dark:text-gray-300">
                      {row.verificationStatus}
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">{row._count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

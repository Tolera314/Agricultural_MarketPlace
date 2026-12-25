'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Download,
  RefreshCw,
  CreditCard,
  Truck,
  Users,
  ShieldCheck,
  Package,
  AlertCircle,
} from 'lucide-react';
import { adminApi } from '@/lib/adminApi';

export default function AdminReportsPage() {
  const [report, setReport] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<string>('30d');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const fetchReports = useCallback(async () => {
    if (period === 'custom' && (!startDate || !endDate)) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getReports(
        period === 'custom' ? { period: 'custom', startDate, endDate } : period
      );
      setReport(res);
    } catch (err: any) {
      console.error('Failed to load reports:', err);
      setError(err?.message || 'Unable to load operational reports.');
    } finally {
      setLoading(false);
    }
  }, [period, startDate, endDate]);

  useEffect(() => {
    void fetchReports();
  }, [fetchReports]);

  const handleExportCSV = () => {
    if (!report) return;
    const rows: string[] = [
      'Section,Metric,Value',
      `Summary,Total Orders,${report.summary?.totalOrders ?? 0}`,
      `Summary,Active Non-Cancelled Orders,${report.summary?.activeNonCancelledOrders ?? 0}`,
      `Summary,Refunded Orders,${report.summary?.refundedOrders ?? 0}`,
      `Summary,Gross Volume (ETB),${report.summary?.grossVolume ?? 0}`,
      `Summary,Refunded Volume (ETB),${report.summary?.refundedVolume ?? 0}`,
      `Summary,Net Revenue (ETB),${report.summary?.netRevenue ?? 0}`,
      `Summary,Platform Commission (ETB),${report.summary?.platformCommission ?? 0}`,
      `Summary,Delivery Fees (ETB),${report.summary?.deliveryFees ?? 0}`,
      `Summary,Average Order Value (ETB),${report.summary?.avgOrderValue ?? 0}`,
      `Summary,Local Orders,${report.summary?.localOrders ?? 0}`,
      `Summary,Intercity Orders,${report.summary?.intercityOrders ?? 0}`,
      `Summary,Registered Buyers,${report.summary?.registeredBuyers ?? 0}`,
      `Summary,New Users In Period,${report.summary?.newUsersInPeriod ?? 0}`,
      `Summary,Delivery Completion Rate (%),${report.summary?.deliveryCompletionRate ?? 'N/A'}`,
      ...(report.categoryStats || []).map(
        (c: any) => `Category Revenue,"${String(c.name).replace(/"/g, '""')}",${c.revenue}`
      ),
      ...(report.deliveryStats || []).map((d: any) => `Delivery Status,${d.status},${d.count}`),
      ...(report.userGrowthByRole || []).map((u: any) => `User Growth,${u.role},${u.count}`),
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(rows.join('\n'));
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    link.setAttribute(
      'download',
      `agrimarket_report_${period}_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            Operational & Financial Reports
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Aggregated marketplace metrics, category revenue, delivery performance, and CSV exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {period === 'custom' && (
            <div className="flex items-center gap-1.5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl px-2.5 py-1.5 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-xs text-[#142E24] dark:text-[#E2EBE5] focus:outline-none"
              />
              <span className="text-gray-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent text-xs text-[#142E24] dark:text-[#E2EBE5] focus:outline-none"
              />
            </div>
          )}

          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3.5 py-2 text-xs font-semibold bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-[#142E24] dark:text-[#E2EBE5] focus:outline-none focus:border-[#10B981]"
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
            <option value="custom">Custom Range</option>
          </select>

          <button
            onClick={() => fetchReports()}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EBE5] hover:border-[#10B981] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={handleExportCSV}
            disabled={!report}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-all shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      {report && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Net Revenue (After Refunds)
            </span>
            <div className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB]">
              {report.summary?.netRevenueFormatted || report.summary?.grossVolumeFormatted}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              GMV ETB {(report.summary?.grossVolume ?? 0).toLocaleString()} · Refunded ETB{' '}
              {(report.summary?.refundedVolume ?? 0).toLocaleString()}
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Platform Commission
            </span>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {report.summary?.platformCommissionFormatted}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Avg order ETB {(report.summary?.avgOrderValue ?? 0).toLocaleString()}
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Delivery Completion & Fees
            </span>
            <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
              ETB {(report.summary?.deliveryFees ?? 0).toLocaleString()}
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Completion rate:{' '}
              {report.summary?.deliveryCompletionRate !== null && report.summary?.deliveryCompletionRate !== undefined
                ? `${report.summary.deliveryCompletionRate}%`
                : 'N/A'}
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xs">
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
              Order Mix & User Growth
            </span>
            <div className="text-lg font-bold text-gray-800 dark:text-gray-200 mt-1">
              {report.summary?.localOrders ?? 0} Local · {report.summary?.intercityOrders ?? 0} Intercity
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              +{report.summary?.newUsersInPeriod ?? 0} new user(s) in period
            </p>
          </div>
        </div>
      )}

      {/* Breakdowns Grid */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Category Statistics */}
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-600" />
              <span>Category Sales & Volume</span>
            </h2>
            {(report.categoryStats || []).length === 0 ? (
              <p className="text-xs text-gray-500">No category order volume recorded in this window.</p>
            ) : (
              <div className="space-y-2.5">
                {report.categoryStats.slice(0, 8).map((cat: any) => (
                  <div
                    key={cat.name}
                    className="flex items-center justify-between p-3 rounded-xl bg-gray-50/70 dark:bg-[#0E2F22]/40 border border-gray-100 dark:border-[#163D2F] text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#142E24] dark:text-[#E6F0EB]">{cat.name}</p>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {Number(cat.quantity).toLocaleString()} units across {cat.itemCount} line(s)
                      </p>
                    </div>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      ETB {Number(cat.revenue).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Delivery Performance & Verifications */}
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2 mb-3">
                <Truck className="w-4 h-4 text-emerald-600" />
                <span>Delivery Status Breakdown</span>
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(report.deliveryStats || []).map((d: any) => (
                  <div
                    key={d.status}
                    className="p-3 rounded-xl bg-gray-50/70 dark:bg-[#0E2F22]/40 border border-gray-100 dark:border-[#163D2F] text-center"
                  >
                    <p className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB]">{d.count}</p>
                    <p className="text-[10px] font-semibold text-gray-500 uppercase">{d.status}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-gray-100 dark:border-[#163D2F]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5 mb-2.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Verification & Compliance Queues
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E2F22]/30">
                  <p className="font-bold text-gray-700 dark:text-gray-300 mb-1">Farmers</p>
                  {(report.farmerStatusCounts || []).map((f: any) => (
                    <div key={f.verificationStatus} className="flex justify-between text-[11px] py-0.5">
                      <span className="text-gray-500">{f.verificationStatus}</span>
                      <span className="font-bold">{f._count}</span>
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E2F22]/30">
                  <p className="font-bold text-gray-700 dark:text-gray-300 mb-1">Delivery Drivers</p>
                  {(report.workerStatusCounts || []).map((w: any) => (
                    <div key={w.verificationStatus} className="flex justify-between text-[11px] py-0.5">
                      <span className="text-gray-500">{w.verificationStatus}</span>
                      <span className="font-bold">{w._count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User Growth & Payment Channels */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              <span>User Growth by Role (Period)</span>
            </h2>
            <div className="grid grid-cols-3 gap-3">
              {(report.userGrowthByRole || []).map((u: any) => (
                <div
                  key={u.role}
                  className="p-4 rounded-xl border border-gray-100 dark:border-[#163D2F] bg-gray-50/50 dark:bg-[#0E2F22]/30 text-center"
                >
                  <div className="text-xl font-bold text-emerald-700 dark:text-emerald-300">{u.count}</div>
                  <div className="text-[11px] font-semibold text-gray-600 dark:text-gray-400 mt-0.5">
                    {u.role.replace('_', ' ')}
                  </div>
                </div>
              ))}
            </div>
          </div>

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
                    {method.replace('_', ' ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

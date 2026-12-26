'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Users,
  ShoppingBag,
  Package,
  Banknote,
  Calendar,
  ChevronDown,
  RefreshCw,
  AlertCircle,
  Truck,
  ShieldAlert,
  Clock,
  Activity,
} from 'lucide-react';
import { StatCard } from '@/components/admin/StatCard';
import { OrderOverviewChart } from '@/components/admin/OrderOverviewChart';
import { TopProductsCard } from '@/components/admin/TopProductsCard';
import { RecentOrdersCard } from '@/components/admin/RecentOrdersCard';
import { SystemAlertsCard } from '@/components/admin/SystemAlertsCard';
import { adminApi, DashboardData } from '@/lib/adminApi';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/context/LanguageContext';

const PERIOD_OPTIONS = [
  { label: 'Today', value: 'today' },
  { label: 'Last 7 days', value: '7d' },
  { label: 'Last 30 days', value: '30d' },
  { label: 'This Month', value: 'month' },
  { label: 'All Time', value: 'all' },
  { label: 'Custom Range', value: 'custom' },
];

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const t = useT();
  const [period, setPeriod] = useState<string>('7d');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [showPeriodDropdown, setShowPeriodDropdown] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const adminFirstName = user?.fullName ? user.fullName.split(' ')[0] : 'Administrator';

  const loadDashboard = useCallback(async (selectedPeriod: string, customStart?: string, customEnd?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getDashboard(
        selectedPeriod === 'custom' && customStart && customEnd
          ? { period: 'custom', startDate: customStart, endDate: customEnd }
          : selectedPeriod
      );
      setData(res);
    } catch (err: any) {
      console.error('Failed to load dashboard:', err);
      setError(err?.message || 'Unable to connect to dashboard service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (period === 'custom') {
      if (startDate && endDate) {
        void loadDashboard('custom', startDate, endDate);
      }
      return;
    }
    void loadDashboard(period);
  }, [period, startDate, endDate, loadDashboard]);

  const activePeriodLabel =
    PERIOD_OPTIONS.find((p) => p.value === period)?.label || 'Last 7 days';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Page Header & Date Filter Dropdown */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display">
            {t('admin.dashboard.welcome', { name: adminFirstName })}
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            {t('admin.dashboard.subtitle')}
          </p>
        </div>

        {/* Date Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {period === 'custom' && (
            <div className="flex items-center gap-1.5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl px-2.5 py-1.5 text-xs">
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-xs text-[#142E24] dark:text-[#E2EBE5] focus:outline-none"
              />
              <span className="text-gray-400">to</span>
              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent text-xs text-[#142E24] dark:text-[#E2EBE5] focus:outline-none"
              />
            </div>
          )}
          <div className="relative">
            <button
              onClick={() => setShowPeriodDropdown(!showPeriodDropdown)}
              className="flex items-center gap-2.5 px-4 py-2.5 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] shadow-xs hover:border-[#10B981] transition-all cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-gray-500 dark:text-gray-400" />
              <span>{activePeriodLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />
            </button>

            {showPeriodDropdown && (
              <div className="absolute right-0 mt-2 w-40 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-xl py-1.5 z-30 animate-in fade-in zoom-in-95 duration-150">
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => {
                      setPeriod(opt.value);
                      setShowPeriodDropdown(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      period === opt.value
                        ? 'bg-[#E8F5EE] text-[#0A7A53] dark:bg-[#0E3524] dark:text-[#34D399] font-bold'
                        : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#0C2A1E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Error Notice if any */}
      {error && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => loadDashboard(period, startDate, endDate)}
            className="flex items-center gap-1.5 text-[#0A7A53] font-bold hover:underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 4 Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <StatCard
          label={t('admin.dashboard.totalFarmers')}
          value={loading ? '...' : data ? data.metrics.totalFarmers : '—'}
          trend={
            loading
              ? 'Loading...'
              : data?.metrics?.totalFarmersTrend ??
                `${data?.metrics?.verifiedFarmers ?? 0} verified · ${data?.metrics?.pendingFarmers ?? 0} pending`
          }
          icon={Users}
        />
        <StatCard
          label={t('admin.dashboard.totalBuyers')}
          value={loading ? '...' : data ? data.metrics.totalBuyers.toLocaleString() : '—'}
          trend={
            loading
              ? 'Loading...'
              : data?.metrics?.totalBuyersTrend ??
                `${data?.metrics?.activeUsers ?? 0} active · ${data?.metrics?.suspendedUsers ?? 0} suspended`
          }
          icon={ShoppingBag}
        />
        <StatCard
          label={t('admin.dashboard.totalOrders')}
          value={loading ? '...' : data ? data.metrics.totalOrders.toLocaleString() : '—'}
          trend={
            loading
              ? 'Loading...'
              : data?.metrics?.totalOrdersTrend ??
                `${data?.metrics?.completedOrders ?? 0} delivered · ${data?.metrics?.pendingOrders ?? 0} pending`
          }
          icon={Package}
        />
        <StatCard
          label={t('admin.dashboard.totalRevenue')}
          value={loading ? '...' : data?.metrics?.totalRevenueFormatted ?? '—'}
          trend={
            loading
              ? 'Loading...'
              : data?.metrics?.totalRevenueTrend ??
                `Commission ETB ${(data?.metrics?.platformCommission ?? 0).toLocaleString()}`
          }
          icon={Banknote}
        />
      </div>

      {/* Operational Health Bar (Users, Drivers, Listings, Deliveries & Queues) */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            href="/dashboard/admin/users"
            className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 hover:border-[#10B981] transition-colors"
          >
            <p className="text-[11px] font-bold uppercase text-gray-400">Marketplace Accounts</p>
            <p className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1">
              {(data.metrics.totalUsers ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
              {data.metrics.activeUsers ?? 0} active · {data.metrics.suspendedUsers ?? 0} suspended
            </p>
          </Link>

          <Link
            href="/dashboard/admin/workers"
            className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 hover:border-[#10B981] transition-colors"
          >
            <p className="text-[11px] font-bold uppercase text-gray-400 flex items-center gap-1">
              <Truck className="w-3.5 h-3.5" /> Delivery Fleet
            </p>
            <p className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1">
              {data.metrics.verifiedWorkers ?? 0} Verified / {data.metrics.totalWorkers ?? 0}
            </p>
            <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5">
              {data.metrics.activeDeliveries ?? 0} in transit · {data.metrics.availableWorkers ?? 0} online
            </p>
          </Link>

          <Link
            href="/dashboard/admin/products"
            className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 hover:border-[#10B981] transition-colors"
          >
            <p className="text-[11px] font-bold uppercase text-gray-400">Produce Listings</p>
            <p className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1">
              {data.metrics.activeProducts ?? 0} Active / {data.metrics.totalProducts ?? 0}
            </p>
            <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
              {data.metrics.lowStockProducts ?? 0} low stock alert(s)
            </p>
          </Link>

          <Link
            href="/dashboard/admin/support"
            className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 hover:border-[#10B981] transition-colors"
          >
            <p className="text-[11px] font-bold uppercase text-gray-400 flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" /> Pending Admin Queue
            </p>
            <p className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB] mt-1">
              {(data.metrics.openDisputes ?? 0) +
                (data.metrics.openReportsCount ?? 0) +
                (data.metrics.openSupportTicketsCount ?? 0)}
            </p>
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
              {data.metrics.openDisputes ?? 0} disputes · {data.metrics.openReportsCount ?? 0} reports ·{' '}
              {data.metrics.openSupportTicketsCount ?? 0} tickets
            </p>
          </Link>
        </div>
      )}

      {/* Main Grid: Left Column (~60%) and Right Column (~40%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Order Overview Line Chart + Top Products Card */}
        <div className="lg:col-span-7 space-y-6">
          <OrderOverviewChart data={data?.chartData} />
          <TopProductsCard products={data?.topProducts} />
        </div>

        {/* Right Column: Recent Orders Card + System Alerts Card + Recent Activity */}
        <div className="lg:col-span-5 space-y-6">
          <RecentOrdersCard orders={data?.recentOrders} />
          <SystemAlertsCard alerts={data?.systemAlerts} />

          <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#142E24] dark:text-[#E6F0EB] flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-600" />
                {t('admin.dashboard.recentActivity')}
              </h2>
            </div>
            <div className="space-y-2.5">
              {(data?.recentActivity || []).length === 0 ? (
                <p className="text-xs text-gray-500 dark:text-gray-400">No recent administrative events recorded.</p>
              ) : (
                (data?.recentActivity || []).map((act) => (
                  <div
                    key={act.id}
                    className="flex items-start justify-between gap-2 text-xs pb-2.5 border-b border-gray-100 dark:border-[#143427] last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#142E24] dark:text-[#E6F0EB] truncate">
                        {act.actorName} <span className="text-emerald-600">({act.action})</span> · {act.entityType}
                      </p>
                      {act.reason && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">
                          {act.reason}
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] text-gray-400 shrink-0 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {act.occurredAt ? new Date(act.occurredAt).toLocaleDateString() : ''}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

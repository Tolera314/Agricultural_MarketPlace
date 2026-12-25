'use client';

import { useState, useEffect, useCallback } from 'react';
import { superadminApi, AuditLogItem } from '@/lib/superadminApi';

// ─── Action badge colours ─────────────────────────────────────────────────────
const ACTION_COLORS: Record<string, string> = {
  CREATE:               'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  UPDATE:               'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  DELETE:               'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  APPROVE:              'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300',
  REJECT:               'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  CANCEL:               'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  PRICE_CHANGE:         'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  STATUS_CHANGE:        'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  PAYMENT_EVENT:        'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  ADMIN_OVERRIDE:       'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300',
  MODERATE:             'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300',
  VIEW:                 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  LOGIN:                'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300',
  SECURITY_EVENT:       'bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200',
  FINANCIAL_ADJUSTMENT: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
};

const ENTITY_TYPE_OPTIONS = [
  '', 'User', 'UserPermissions', 'UserSession', 'AuthSession', 'RefreshToken',
  'FarmerProfile', 'DeliveryWorkerProfile', 'ProductListing', 'Report', 'Dispute', 'SupportTicket',
  'Market', 'City', 'IntercityRoute', 'PricingRule', 'FarmerWithdrawal', 'TransportSettlement',
  'SystemSettings', 'LogisticsPolicy', 'DatabaseBackup', 'Order', 'DeliveryJob', 'Shipment',
];

const ACTION_OPTIONS = [
  '', 'CREATE', 'UPDATE', 'DELETE', 'APPROVE', 'REJECT', 'CANCEL',
  'PRICE_CHANGE', 'STATUS_CHANGE', 'PAYMENT_EVENT', 'ADMIN_OVERRIDE',
  'MODERATE', 'VIEW', 'LOGIN', 'SECURITY_EVENT', 'FINANCIAL_ADJUSTMENT',
];

function formatTs(ts: string) {
  const d = new Date(ts);
  return d.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

function JsonDiff({ label, value }: { label: string; value: any }) {
  if (value == null) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase mb-1">{label}</p>
      <pre className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs text-gray-700 overflow-auto max-h-40 whitespace-pre-wrap break-all">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────
function DetailModal({ log, onClose }: { log: AuditLogItem; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Audit Log Detail</h2>
            <p className="text-sm text-gray-500 mt-0.5">ID: <span className="font-mono text-xs">{log.id}</span></p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-500 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase mb-1">Action</p>
              <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold ${ACTION_COLORS[log.action] ?? 'bg-gray-100 text-gray-700'}`}>
                {log.action}
              </span>
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase mb-1">Entity Type</p>
              <p className="font-medium text-gray-800">{log.entityType}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase mb-1">Entity ID</p>
              <p className="font-mono text-xs text-gray-700 break-all">{log.entityId}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase mb-1">Actor ID</p>
              <p className="font-mono text-xs text-gray-700 break-all">{log.actorId ?? '—'}</p>
            </div>
            <div className="col-span-2">
              <p className="text-xs font-semibold text-gray-400 uppercase mb-1">Timestamp</p>
              <p className="text-gray-800">{formatTs(log.occurredAt)}</p>
            </div>
            {log.reason && (
              <div className="col-span-2">
                <p className="text-xs font-semibold text-gray-400 uppercase mb-1">Reason</p>
                <p className="text-gray-700 bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm">
                  {log.reason}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <JsonDiff label="Previous Value" value={log.previousValue} />
            <JsonDiff label="New Value" value={log.newValue} />
          </div>
        </div>

        <div className="px-6 pb-6 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#059669] text-white text-sm font-medium hover:bg-[#047857] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superadminApi.getAuditLogs({
        page,
        limit: 25,
        action: actionFilter || undefined,
        entityType: entityTypeFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search: search || undefined,
      });
      setLogs(res?.logs ?? []);
      setPagination(res?.pagination ?? { total: 0, page: 1, limit: 25, totalPages: 1 });
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, entityTypeFilter, startDate, endDate, search]);

  const handleExportCsv = () => {
    if (!logs.length) return;
    const rows = [
      'Timestamp,Actor,Actor Role,Action,Entity Type,Entity ID,IP Address,Reason',
      ...logs.map((l) =>
        [
          l.occurredAt,
          `"${String(l.actor?.fullName || l.actorId || 'System').replace(/"/g, '""')}"`,
          l.actor?.role || 'SYSTEM',
          l.action,
          l.entityType,
          l.entityId,
          l.ipAddress || '',
          `"${String(l.reason || '').replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const link = document.createElement('a');
    link.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(rows.join('\n'));
    link.download = `agrimarket_audit_logs_p${pagination.page}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchLogs();
  };

  const handleFilterChange = () => {
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#142E24] dark:text-[#E6F0EB]">Audit Logs</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            Immutable record of all authentication, security, financial, and administrative actions
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!logs.length}
            className="px-3.5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            Export Page CSV
          </button>
          <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
            <span>🔒 Read-only immutable ledger</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0A2218] rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] p-4">
        <form onSubmit={handleSearch} className="flex flex-wrap gap-3">
          <div className="flex-1 min-w-[200px]">
            <input
              type="text"
              placeholder="Search actor name, entity ID, or reason…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 dark:border-[#163D2F] bg-white dark:bg-[#0E261D] text-gray-900 dark:text-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669]"
            />
          </div>
          <select
            value={actionFilter}
            onChange={e => { setActionFilter(e.target.value); handleFilterChange(); }}
            className="px-3 py-2 border border-gray-200 dark:border-[#163D2F] rounded-lg text-sm bg-white dark:bg-[#0E261D] text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669]"
          >
            <option value="">All Actions</option>
            {ACTION_OPTIONS.filter(Boolean).map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select
            value={entityTypeFilter}
            onChange={e => { setEntityTypeFilter(e.target.value); handleFilterChange(); }}
            className="px-3 py-2 border border-gray-200 dark:border-[#163D2F] rounded-lg text-sm bg-white dark:bg-[#0E261D] text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669]"
          >
            <option value="">All Entity Types</option>
            {ENTITY_TYPE_OPTIONS.filter(Boolean).map(et => (
              <option key={et} value={et}>{et}</option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Start date"
            value={startDate}
            onChange={e => { setStartDate(e.target.value); handleFilterChange(); }}
            className="px-3 py-2 border border-gray-200 dark:border-[#163D2F] rounded-lg text-sm bg-white dark:bg-[#0E261D] text-gray-900 dark:text-gray-100"
          />
          <input
            type="date"
            aria-label="End date"
            value={endDate}
            onChange={e => { setEndDate(e.target.value); handleFilterChange(); }}
            className="px-3 py-2 border border-gray-200 dark:border-[#163D2F] rounded-lg text-sm bg-white dark:bg-[#0E261D] text-gray-900 dark:text-gray-100"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-[#059669] text-white rounded-lg text-sm font-medium hover:bg-[#047857] transition-colors cursor-pointer"
          >
            Search
          </button>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setActionFilter('');
              setEntityTypeFilter('');
              setStartDate('');
              setEndDate('');
              setPage(1);
            }}
            className="px-4 py-2 border border-gray-200 dark:border-[#163D2F] text-gray-600 dark:text-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-[#0E261D] transition-colors cursor-pointer"
          >
            Clear
          </button>
        </form>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0A2218] rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] overflow-hidden">
        {/* Table Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-800 text-sm">
            {loading ? 'Loading…' : `${pagination.total.toLocaleString()} records`}
          </h2>
          <span className="text-xs text-gray-400">Page {pagination.page} of {pagination.totalPages}</span>
        </div>

        {/* Error */}
        {error && (
          <div className="p-6 text-center text-red-600 text-sm">
            <span className="text-2xl block mb-2">⚠️</span>
            {error}
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && !error && (
          <div className="p-6 space-y-3">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-10 bg-gray-100 animate-pulse rounded-lg" />
            ))}
          </div>
        )}

        {/* Table Body */}
        {!loading && !error && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs text-gray-500 font-semibold uppercase">
                  <th className="px-4 py-3 text-left">Timestamp</th>
                  <th className="px-4 py-3 text-left">Actor</th>
                  <th className="px-4 py-3 text-left">Action</th>
                  <th className="px-4 py-3 text-left">Entity Type</th>
                  <th className="px-4 py-3 text-left">Entity ID</th>
                  <th className="px-4 py-3 text-left">Reason</th>
                  <th className="px-4 py-3 text-left">Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-gray-400">
                      <div className="text-3xl mb-2">📋</div>
                      <p>No audit log entries found</p>
                    </td>
                  </tr>
                ) : (
                  logs.map((log, idx) => (
                    <tr
                      key={log.id}
                      className={`border-t border-gray-50 hover:bg-gray-50/50 transition-colors ${idx % 2 === 0 ? '' : 'bg-gray-50/30'}`}
                    >
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap font-mono">
                        {formatTs(log.occurredAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate max-w-[140px]">
                          {(log as any).actor?.fullName || (log.actorId ? log.actorId.slice(0, 8) : <span className="text-gray-400 italic">System</span>)}
                        </div>
                        {(log as any).actor?.role && (
                          <div className="text-[10px] text-gray-400 mt-0.5">{(log as any).actor.role}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${ACTION_COLORS[log.action] ?? 'bg-gray-100 text-gray-700'}`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-700 font-medium text-xs">{log.entityType}</td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] text-gray-500 truncate block max-w-[120px]">
                          {log.entityId}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-500 text-xs max-w-[150px]">
                        <span className="line-clamp-2">{log.reason ?? '—'}</span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => setSelectedLog(log)}
                          className="text-[#059669] hover:text-[#047857] text-xs font-medium hover:underline whitespace-nowrap"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && !error && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-4 border-t border-gray-100">
            <p className="text-xs text-gray-500">
              Showing {((pagination.page - 1) * pagination.limit) + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                ← Previous
              </button>
              <span className="text-xs text-gray-500">{page} / {pagination.totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
                disabled={page >= pagination.totalPages}
                className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selectedLog && (
        <DetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />
      )}
    </div>
  );
}

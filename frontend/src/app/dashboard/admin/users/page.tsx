'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  Eye,
  Ban,
  CheckCircle2,
  X,
  AlertCircle,
  ShieldCheck,
  Clock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { adminApi, type PaginationMeta } from '@/lib/adminApi';

export default function AdminUsersDirectoryPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [role, setRole] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [verified, setVerified] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);

  const [statusModal, setStatusModal] = useState<{
    id: string;
    fullName: string;
    nextIsActive: boolean;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getUsers({
        role,
        status,
        verified,
        search: search || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page,
        limit: 25,
      });
      setUsers(res.items);
      setMeta(res.meta);
    } catch (err: any) {
      setError(err?.message || 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [role, status, verified, search, startDate, endDate, page]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await adminApi.getUserById(id);
      setDetail(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load user details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModal) return;
    setActionBusy(true);
    setError(null);
    try {
      await adminApi.updateUserStatus(statusModal.id, statusModal.nextIsActive, reasonInput.trim());
      setFeedback(
        `${statusModal.fullName} has been ${statusModal.nextIsActive ? 'reactivated' : 'suspended'}.`
      );
      setStatusModal(null);
      setReasonInput('');
      await fetchUsers();
      if (detail?.user?.id === statusModal.id) {
        await openDetail(statusModal.id);
      }
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      setError(err?.message || 'Failed to update account status.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#142E24] dark:text-[#E6F0EB] font-display flex items-center gap-2">
            <Users className="w-6 h-6 text-[#059669]" />
            <span>User Directory & Access Governance</span>
          </h1>
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-0.5">
            Search farmers, buyers, and delivery drivers, inspect verification history, and enforce recorded account actions.
          </p>
        </div>

        <button
          onClick={() => fetchUsers()}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-xl text-xs font-semibold text-[#142E24] dark:text-[#E2EAE5] hover:border-[#10B981] cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search name, phone, or email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl text-[#142E24] dark:text-[#E2EBE5] border border-transparent focus:border-[#10B981] focus:outline-none"
          />
        </div>

        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs font-semibold bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
        >
          <option value="ALL">All Roles</option>
          <option value="FARMER">Farmers</option>
          <option value="BUYER">Buyers</option>
          <option value="DELIVERY_WORKER">Delivery Drivers</option>
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs font-semibold bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Accounts</option>
          <option value="SUSPENDED">Suspended Accounts</option>
        </select>

        <select
          value={verified}
          onChange={(e) => {
            setVerified(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs font-semibold bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
        >
          <option value="ALL">Any Verification</option>
          <option value="VERIFIED">Verified</option>
          <option value="UNVERIFIED">Unverified</option>
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="Registered from"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="w-full px-2 py-2 text-[11px] bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
          />
          <input
            type="date"
            aria-label="Registered to"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="w-full px-2 py-2 text-[11px] bg-[#F4F7F5] dark:bg-[#0E261D] rounded-xl text-[#142E24] dark:text-[#E2EBE5]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAF9] dark:bg-[#081C14] border-b border-[#E3EAE5] dark:border-[#163D2F] text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="py-3.5 px-4 font-bold">User</th>
                <th className="py-3.5 px-4 font-bold">Role & Profile</th>
                <th className="py-3.5 px-4 font-bold">Verification</th>
                <th className="py-3.5 px-4 font-bold">Account Status</th>
                <th className="py-3.5 px-4 font-bold">Joined</th>
                <th className="py-3.5 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#133226]">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-500">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-500">
                    No accounts match your current filters.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F8FAF9] dark:hover:bg-[#0E261D]/60 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-[#142E24] dark:text-[#E6F0EB]">{u.fullName}</p>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {u.phone || 'No phone'} {u.email ? `· ${u.email}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                        {u.role.replace('_', ' ')}
                      </span>
                      {u.summaryLabel && (
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate max-w-[180px]">
                          {u.summaryLabel}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.verificationStatus === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : u.verificationStatus === 'REJECTED' || u.verificationStatus === 'SUSPENDED'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {u.verificationStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                        }`}
                      >
                        {u.isActive ? 'ACTIVE' : 'SUSPENDED'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-gray-500 dark:text-gray-400">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => openDetail(u.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F4F7F5] dark:bg-[#0E261D] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[#142E24] dark:text-[#E2EBE5] font-semibold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect
                      </button>
                      {u.role !== 'ADMIN' && u.role !== 'SUPERADMIN' && (
                        <button
                          onClick={() => {
                            setReasonInput('');
                            setStatusModal({
                              id: u.id,
                              fullName: u.fullName,
                              nextIsActive: !u.isActive,
                            });
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                            u.isActive
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-300'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {u.isActive ? <Ban className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          {u.isActive ? 'Suspend' : 'Reactivate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#E3EAE5] dark:border-[#163D2F] flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
          <span>
            Showing page {meta.page} of {meta.totalPages} ({meta.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-[#E3EAE5] dark:border-[#163D2F] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-[#E3EAE5] dark:border-[#163D2F] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* User Detail Dossier Modal */}
      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-gray-100 dark:border-[#163D2F] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#142E24] dark:text-[#E6F0EB]">
                  {detail?.user?.fullName || 'Loading profile...'}
                </h2>
                {detail?.user && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {detail.user.role} · {detail.user.phone || 'No phone'} · {detail.user.email || 'No email'}
                  </p>
                )}
              </div>
              <button
                onClick={() => setDetail(null)}
                className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading ? (
              <p className="text-xs text-gray-500 py-8 text-center">Loading user dossier...</p>
            ) : (
              detail && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400">Account State</p>
                      <p className="font-bold mt-0.5">
                        {detail.user.isActive ? 'ACTIVE' : 'SUSPENDED'} ({detail.user.isVerified ? 'Verified' : 'Unverified'})
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400">Orders Count</p>
                      <p className="font-bold mt-0.5">{detail.stats?.ordersCount ?? 0}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#0E261D]">
                      <p className="text-gray-400">Reports Against / Filed</p>
                      <p className="font-bold mt-0.5">
                        {(detail.reportsReceived || []).length} / {(detail.reportsSubmitted || []).length}
                      </p>
                    </div>
                  </div>

                  {detail.user.farmerProfile && (
                    <div className="p-4 rounded-xl border border-gray-100 dark:border-[#163D2F]">
                      <p className="font-bold text-emerald-700 dark:text-emerald-400 mb-1">Farmer Profile</p>
                      <p>Farm: {detail.user.farmerProfile.farmName}</p>
                      <p>Status: {detail.user.farmerProfile.verificationStatus}</p>
                      <p>Market: {detail.user.farmerProfile.market?.name || 'Local Hub'}</p>
                      <p>Listings: {detail.user.farmerProfile._count?.productListings ?? 0}</p>
                    </div>
                  )}

                  {detail.user.deliveryProfile && (
                    <div className="p-4 rounded-xl border border-gray-100 dark:border-[#163D2F]">
                      <p className="font-bold text-emerald-700 dark:text-emerald-400 mb-1">Driver Profile</p>
                      <p>
                        Vehicle: {detail.user.deliveryProfile.vehicleType} ({detail.user.deliveryProfile.vehiclePlate || 'Unplated'})
                      </p>
                      <p>Availability: {detail.user.deliveryProfile.availability}</p>
                      <p>Verification: {detail.user.deliveryProfile.verificationStatus}</p>
                    </div>
                  )}

                  <div>
                    <h3 className="font-bold text-sm text-[#142E24] dark:text-[#E6F0EB] mb-2 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-emerald-600" />
                      Account Activity & Administrative History
                    </h3>
                    {(detail.activityHistory || []).length === 0 ? (
                      <p className="text-gray-500">No audit trail events found for this user.</p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {detail.activityHistory.map((log: any) => (
                          <div
                            key={log.id}
                            className="p-2.5 rounded-xl bg-gray-50 dark:bg-[#0E261D] flex justify-between gap-2"
                          >
                            <div>
                              <p className="font-semibold">
                                {log.action} · {log.entityType}
                              </p>
                              <p className="text-gray-500 dark:text-gray-400">
                                By {log.actor?.fullName || 'System'} — {log.reason || 'Recorded event'}
                              </p>
                            </div>
                            <span className="text-[10px] text-gray-400 shrink-0">
                              {new Date(log.occurredAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Suspend / Reactivate Confirmation Modal */}
      {statusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB]">
              {statusModal.nextIsActive ? 'Reactivate Account' : 'Suspend Account'}: {statusModal.fullName}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              This action is logged in the immutable audit trail and notifies the user. A clear administrative reason is required.
            </p>
            <form onSubmit={handleConfirmStatusChange} className="space-y-4">
              <textarea
                required
                minLength={3}
                rows={3}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Enter reason for suspension or reactivation..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#F4F7F5] dark:bg-[#0E261D] border border-[#D4DFD9] dark:border-[#173D2F] text-[#142E24] dark:text-[#E2EBE6]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStatusModal(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#0E261D] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer ${
                    statusModal.nextIsActive
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {actionBusy ? 'Saving...' : statusModal.nextIsActive ? 'Confirm Reactivation' : 'Confirm Suspension'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

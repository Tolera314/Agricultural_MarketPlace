'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  Search,
  Eye,
  X,
  CheckCircle2,
  Ban,
  EyeOff,
  RotateCcw,
  Loader2,
  ExternalLink,
  History,
} from 'lucide-react';
import Link from 'next/link';
import { adminApi } from '@/lib/adminApi';
import { useAuth } from '@/context/AuthContext';
import { REPORT_REASON_OPTIONS } from '@/lib/reportApi';
import { resolveBackendMediaUrl } from '@/lib/socialApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';

const STATUS_BADGES: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  UNDER_REVIEW: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  RESOLVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  DISMISSED: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
};

export function AdminReportManagement() {
  const { user } = useAuth();
  const [reports, setReports] = useState<any[]>([]);
  const [counts, setCounts] = useState({ pending: 0, underReview: 0 });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [targetFilter, setTargetFilter] = useState('ALL');
  const [reasonFilter, setReasonFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Detail & Moderation Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{ report: any; auditHistory: any[] } | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [investigationNotes, setInvestigationNotes] = useState('');
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getModerationReports({
        status: statusFilter,
        targetType: targetFilter,
        reasonCategory: reasonFilter,
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
        page,
        limit: 15,
      });
      setReports(data.items || []);
      setCounts(data.counts || { pending: 0, underReview: 0 });
      setTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, 'Unable to load moderation queue.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, targetFilter, reasonFilter, fromDate, toDate, page]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  async function openDetail(reportId: string) {
    setSelectedId(reportId);
    setDetailLoading(true);
    setActionError(null);
    setActionSuccess(null);
    setResolutionNote('');
    setInvestigationNotes('');
    try {
      const data = await adminApi.getModerationReportDetail(reportId);
      setDetailData(data);
      setResolutionNote(data.report?.resolution || '');
      setInvestigationNotes(data.report?.investigationNotes || '');
    } catch (err: any) {
      setActionError(getHumanReadableErrorMessage(err, 'Unable to load report details.'));
    } finally {
      setDetailLoading(false);
    }
  }

  async function executeModeration(payload: {
    status?: 'PENDING' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
    action?: any;
    assignedToId?: string | null;
  }) {
    if (!selectedId || acting) return;
    setActing(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      await adminApi.moderateReport(selectedId, {
        ...payload,
        resolution: resolutionNote.trim() || undefined,
        investigationNotes: investigationNotes.trim() || undefined,
      });
      setActionSuccess('Moderation decision saved and audit-logged.');
      const refreshed = await adminApi.getModerationReportDetail(selectedId);
      setDetailData(refreshed);
      await loadReports();
    } catch (err: any) {
      setActionError(getHumanReadableErrorMessage(err, 'Moderation action failed.'));
    } finally {
      setActing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Pending Review</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{counts.pending}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Under Investigation</div>
          <div className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">{counts.underReview}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex items-center gap-3">
          <ShieldAlert className="h-7 w-7 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <div className="text-xs text-zinc-600 dark:text-zinc-300">
            All safety reports remain strictly confidential and never reduce ratings automatically.
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">Target Type</label>
          <select
            value={targetFilter}
            onChange={(e) => {
              setTargetFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All Targets</option>
            <option value="FARMER">Farmer Accounts</option>
            <option value="BUYER">Buyer Accounts</option>
            <option value="DELIVERY_WORKER">Delivery Workers</option>
            <option value="LISTING">Product Listings</option>
            <option value="POST">Farmer Posts</option>
            <option value="COMMENT">Comments</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">Reason</label>
          <select
            value={reasonFilter}
            onChange={(e) => {
              setReasonFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All Reasons</option>
            {REPORT_REASON_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
          />
        </div>
      </div>

      {/* Queue Table */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-zinc-500">Loading moderation reports...</div>
        ) : error ? (
          <div className="p-6 text-center text-sm text-rose-600">{error}</div>
        ) : reports.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <Search className="h-8 w-8 mx-auto text-zinc-300 dark:text-zinc-600" />
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No reports match these filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Reported Party</th>
                  <th className="py-3 px-4">Reporter</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                {reports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40">
                    <td className="py-3 px-4 font-medium text-zinc-800 dark:text-zinc-200">
                      {rep.targetType}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{rep.reason}</div>
                      {rep.description && (
                        <p className="text-xs text-zinc-500 truncate max-w-xs">{rep.description}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-700 dark:text-zinc-300">
                      {rep.reportedUser?.fullName || '—'}
                      {rep.reportedListing && <div className="text-zinc-500 truncate max-w-[160px]">Listing: {rep.reportedListing.name}</div>}
                      {rep.reportedPost && <div className="text-zinc-500 truncate max-w-[160px]">Post: {rep.reportedPost.textContent || 'Image post'}</div>}
                      {rep.reportedComment && <div className="text-zinc-500 truncate max-w-[160px]">Comment: {rep.reportedComment.content}</div>}
                      {rep.assignedTo && <div className="text-[11px] text-emerald-600 mt-0.5">Assigned: {rep.assignedTo.fullName}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-600 dark:text-zinc-400">
                      {rep.reporter?.fullName || 'User'} ({rep.reporter?.role})
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGES[rep.status] || ''}`}>
                        {rep.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-500">
                      {new Date(rep.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(rep.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-zinc-500">Page {page} of {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Inspection & Enforcement Drawer/Modal */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-amber-600" />
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Report Investigation & Moderation
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setDetailData(null);
                }}
                aria-label="Close investigation dialog"
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailLoading || !detailData?.report ? (
              <div className="p-8 text-center text-sm text-zinc-500">Loading report details...</div>
            ) : (
              <div className="p-5 space-y-5">
                {(() => {
                  const rep = detailData.report;
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${STATUS_BADGES[rep.status] || ''}`}>
                          {rep.status}
                        </span>
                        <span className="text-xs text-zinc-500">
                          Submitted {new Date(rep.createdAt).toLocaleString()}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 space-y-1">
                          <div className="font-semibold text-zinc-500 uppercase">Reporter (Confidential)</div>
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">{rep.reporter?.fullName}</div>
                          <div className="text-zinc-500">{rep.reporter?.role} • {rep.reporter?.email || rep.reporter?.phone}</div>
                        </div>

                        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 space-y-1">
                          <div className="font-semibold text-zinc-500 uppercase">Reported Subject ({rep.targetType})</div>
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">{rep.reportedUser?.fullName || 'Content Target'}</div>
                          {rep.reportedUser?.farmerProfile && (
                            <div className="flex items-center gap-2 text-zinc-500">
                              <span>{rep.reportedUser.farmerProfile.farmName} ({rep.reportedUser.farmerProfile.verificationStatus})</span>
                              <Link href={`/farmers/${rep.reportedUser.id}`} target="_blank" className="text-emerald-700 hover:underline inline-flex items-center gap-0.5">
                                View <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                          )}
                          {rep.reportedUser?.deliveryProfile && (
                            <div className="flex items-center gap-2 text-zinc-500">
                              <span>{rep.reportedUser.deliveryProfile.vehicleType} ({rep.reportedUser.deliveryProfile.verificationStatus})</span>
                              <Link href={`/workers/${rep.reportedUser.id}`} target="_blank" className="text-emerald-700 hover:underline inline-flex items-center gap-0.5">
                                View <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 p-3.5 space-y-1">
                        <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                          Reason: {rep.reason}
                        </div>
                        <p className="text-sm text-zinc-700 dark:text-zinc-200 whitespace-pre-line">
                          {rep.description || 'No additional explanation provided.'}
                        </p>
                      </div>

                      {rep.reportedPost && (
                        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2">
                          <div className="flex items-center justify-between text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                            <span>Reported Farmer Post</span>
                            <span>Status: {rep.reportedPost.status}</span>
                          </div>
                          {rep.reportedPost.textContent && (
                            <p className="text-sm text-zinc-800 dark:text-zinc-200">{rep.reportedPost.textContent}</p>
                          )}
                          {rep.reportedPost.imageUrl && (
                            <img
                              src={resolveBackendMediaUrl(rep.reportedPost.imageUrl) || ''}
                              alt="Reported post content"
                              className="max-h-56 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700"
                            />
                          )}
                        </div>
                      )}

                      {rep.reportedComment && (
                        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1">
                          <div className="flex items-center justify-between text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                            <span>Reported Comment</span>
                            <span>Status: {rep.reportedComment.status}</span>
                          </div>
                          <p className="text-sm text-zinc-800 dark:text-zinc-200">{rep.reportedComment.content}</p>
                        </div>
                      )}

                      {rep.reportedListing && (
                        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 text-xs space-y-1">
                          <div className="flex items-center justify-between font-semibold">
                            <span>Reported Product Listing: {rep.reportedListing.name}</span>
                            <span>Status: {rep.reportedListing.status}</span>
                          </div>
                          <div className="text-zinc-600 dark:text-zinc-300">
                            Price: ETB {Number(rep.reportedListing.pricePerUnit).toLocaleString()} / {rep.reportedListing.unit}
                          </div>
                        </div>
                      )}

                      {rep.relatedOrder && (
                        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 text-xs space-y-1">
                          <div className="font-semibold text-zinc-600 dark:text-zinc-400">
                            Linked Order #{rep.relatedOrder.id.slice(0, 8)} • {rep.relatedOrder.status}
                          </div>
                          <div className="text-zinc-500">
                            Total: ETB {Number(rep.relatedOrder.totalAmount).toLocaleString()} • {rep.relatedOrder.deliveryAddress}
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                          Internal Investigation Notes
                        </label>
                        <textarea
                          rows={2}
                          value={investigationNotes}
                          onChange={(e) => setInvestigationNotes(e.target.value)}
                          placeholder="Internal review notes, verification steps, or investigator context..."
                          className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                          Moderation Decision Note (recorded in audit log)
                        </label>
                        <textarea
                          rows={2}
                          value={resolutionNote}
                          onChange={(e) => setResolutionNote(e.target.value)}
                          placeholder="Document findings, evidence, and reason for decision..."
                          className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                        />
                      </div>

                      {actionError && (
                        <div role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                          {actionError}
                        </div>
                      )}
                      {actionSuccess && (
                        <div role="status" className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                          {actionSuccess}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                        {user?.id && rep.assignedToId !== user.id && (
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => executeModeration({ status: 'UNDER_REVIEW', action: 'NONE', assignedToId: user.id })}
                            className="px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-medium hover:bg-emerald-100"
                          >
                            Assign to Me & Review
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => executeModeration({ status: 'UNDER_REVIEW', action: 'NONE' })}
                          className="px-3 py-2 rounded-xl border border-sky-300 bg-sky-50 text-sky-800 text-xs font-medium hover:bg-sky-100"
                        >
                          Mark Under Review
                        </button>

                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => executeModeration({ status: 'DISMISSED', action: 'DISMISS' })}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-zinc-300 bg-zinc-50 text-zinc-700 text-xs font-medium hover:bg-zinc-100"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Dismiss Invalid Report
                        </button>

                        {rep.reportedListingId && (
                          rep.reportedListing?.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => executeModeration({ action: 'HIDE_LISTING', status: 'RESOLVED' })}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-medium hover:bg-amber-700"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                              Hide Listing
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => executeModeration({ action: 'RESTORE_LISTING', status: 'RESOLVED' })}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore Listing
                            </button>
                          )
                        )}

                        {rep.reportedPostId && (
                          rep.reportedPost?.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => executeModeration({ action: 'HIDE_POST', status: 'RESOLVED' })}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-medium hover:bg-amber-700"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                              Hide Post
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => executeModeration({ action: 'RESTORE_POST', status: 'RESOLVED' })}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore Post
                            </button>
                          )
                        )}

                        {rep.reportedCommentId && (
                          rep.reportedComment?.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => executeModeration({ action: 'HIDE_COMMENT', status: 'RESOLVED' })}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-medium hover:bg-amber-700"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                              Hide Comment
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => executeModeration({ action: 'RESTORE_COMMENT', status: 'RESOLVED' })}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore Comment
                            </button>
                          )
                        )}

                        {rep.reportedUser?.role === 'FARMER' && (
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => executeModeration({ action: 'SUSPEND_FARMER', status: 'RESOLVED' })}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Suspend Farmer
                          </button>
                        )}

                        {rep.reportedUser?.role === 'BUYER' && (
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => executeModeration({ action: 'DEACTIVATE_BUYER', status: 'RESOLVED' })}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Restrict Buyer
                          </button>
                        )}

                        {rep.reportedUser?.role === 'DELIVERY_WORKER' && (
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => executeModeration({ action: 'SUSPEND_WORKER', status: 'RESOLVED' })}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Suspend Worker
                          </button>
                        )}

                        {acting && <Loader2 className="h-5 w-5 animate-spin text-emerald-700 self-center" />}
                      </div>

                      {detailData.auditHistory && detailData.auditHistory.length > 0 && (
                        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                            <History className="h-3.5 w-3.5" />
                            Moderation Audit History
                          </div>
                          <div className="space-y-1.5">
                            {detailData.auditHistory.map((log: any) => (
                              <div key={log.id} className="text-xs rounded-lg bg-zinc-50 dark:bg-zinc-800/50 px-3 py-2 flex items-start justify-between gap-2">
                                <div>
                                  <span className="font-medium text-zinc-800 dark:text-zinc-200">{log.actor?.fullName || 'Admin'}</span>{' '}
                                  <span className="text-zinc-500">— {log.reason}</span>
                                </div>
                                <span className="text-[11px] text-zinc-400 shrink-0">
                                  {new Date(log.occurredAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

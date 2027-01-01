'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EyeOff, RefreshCw, RotateCcw, Search, Star } from 'lucide-react';
import { adminApi } from '@/lib/adminApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { ActionDialogModal } from '@/components/ui/ActionDialogModal';
import { PaginationBar } from '@/components/ui/PaginationBar';

const REVIEW_STATUS_BADGE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  HIDDEN: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  MODERATED: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

export function AdminReviewModeration() {
  const [reviews, setReviews] = useState<any[]>([]);
  const [counts, setCounts] = useState({ published: 0, hidden: 0, moderated: 0 });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<{
    review: any;
    targetStatus: 'PUBLISHED' | 'HIDDEN' | 'MODERATED';
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getModerationReviews({
        status: statusFilter,
        targetRole: roleFilter,
        ...(search.trim() ? { search: search.trim() } : {}),
        page,
        limit: 15,
      });
      setReviews(res.items || []);
      setCounts(res.counts || { published: 0, hidden: 0, moderated: 0 });
      setTotalItems(res.total ?? (res.items || []).length);
      setTotalPages(res.totalPages || 1);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, 'Unable to load customer reviews queue.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, roleFilter, search, page]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const confirmReviewDecision = async (reason: string) => {
    if (!pendingAction) return;
    setSaving(true);
    setError(null);
    try {
      await adminApi.moderateReview(pendingAction.review.id, {
        status: pendingAction.targetStatus,
        reason: reason.trim() || undefined,
      });
      setPendingAction(null);
      setActionBanner(`Review status updated to ${pendingAction.targetStatus} and rating cache refreshed.`);
      setTimeout(() => setActionBanner(null), 3500);
      await loadReviews();
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, 'Failed to moderate review.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Published Reviews</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{counts.published}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Hidden Reviews</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{counts.hidden}</div>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Moderated</div>
            <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">{counts.moderated}</div>
          </div>
          <button
            type="button"
            onClick={() => void loadReviews()}
            disabled={loading}
            title="Refresh Reviews"
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:border-emerald-500 text-zinc-600 dark:text-zinc-300 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {actionBanner && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          {actionBanner}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search reviewer, target, product, or text..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
        >
          <option value="ALL">All Statuses</option>
          <option value="PUBLISHED">Published</option>
          <option value="HIDDEN">Hidden</option>
          <option value="MODERATED">Moderated</option>
        </select>

        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
        >
          <option value="ALL">All Targets</option>
          <option value="FARMER">Farmers</option>
          <option value="DELIVERY_WORKER">Delivery Workers</option>
        </select>
      </div>

      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-zinc-500">Loading reviews...</div>
        ) : reviews.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">No reviews found matching your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-3 px-4">Rating</th>
                  <th className="py-3 px-4">Reviewer</th>
                  <th className="py-3 px-4">Recipient & Product</th>
                  <th className="py-3 px-4">Review Comment</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                {reviews.map((rev) => (
                  <tr key={rev.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40">
                    <td className="py-3 px-4 font-bold text-amber-600 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                        {rev.rating}/5
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">{rev.reviewer?.fullName}</div>
                      <div className="text-[11px] text-zinc-400">
                        {new Date(rev.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">{rev.targetUser?.fullName}</div>
                      <div className="text-[11px] text-zinc-500">
                        {rev.targetRole} {rev.listing?.name ? `· ${rev.listing.name}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <p className="text-zinc-700 dark:text-zinc-200 line-clamp-2">
                        {rev.comment || 'No written comment'}
                      </p>
                      {rev.moderationReason && (
                        <p className="text-[10px] text-rose-500 mt-0.5">Note: {rev.moderationReason}</p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          REVIEW_STATUS_BADGE[rev.status] || ''
                        }`}
                      >
                        {rev.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {rev.status === 'PUBLISHED' ? (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ review: rev, targetStatus: 'MODERATED' })}
                            title="Hide / Moderate Review"
                            className="p-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ review: rev, targetStatus: 'PUBLISHED' })}
                            title="Restore Published Review"
                            className="p-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={15}
          loading={loading}
          itemLabel="reviews"
          onPageChange={setPage}
        />
      </div>

      <ActionDialogModal
        open={Boolean(pendingAction)}
        mode="prompt"
        danger={pendingAction?.targetStatus !== 'PUBLISHED'}
        title={
          pendingAction?.targetStatus === 'PUBLISHED'
            ? 'Restore Published Review'
            : 'Moderate Review Visibility'
        }
        description="Provide an audit-logged moderation note for this rating visibility change."
        defaultValue={
          pendingAction?.targetStatus === 'PUBLISHED'
            ? 'Review verified compliant with marketplace guidelines'
            : 'Removed for policy / abusive language violation'
        }
        confirmLabel={pendingAction?.targetStatus === 'PUBLISHED' ? 'Restore Review' : 'Hide Review'}
        loading={saving}
        onConfirm={confirmReviewDecision}
        onClose={() => setPendingAction(null)}
      />
    </div>
  );
}

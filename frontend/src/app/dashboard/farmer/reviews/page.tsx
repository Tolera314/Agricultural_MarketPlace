'use client';

import React, { useState, useEffect } from 'react';
import {
  Star,
  MessageSquare,
  CornerDownRight,
  Menu,
  Loader2,
  Send,
} from 'lucide-react';
import { farmerApi } from '@/lib/farmerApi';
import { useDashboardSidebar } from '@/context/SidebarContext';

interface ReviewItem {
  id: string;
  buyer: string;
  product: string;
  rating: number;
  date: string;
  comment: string;
  reply: string | null;
}

export default function ReviewsPage(props: any) {
  const { openSidebar } = useDashboardSidebar();
  const onOpenSidebar = props?.onOpenSidebar || openSidebar;
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [distribution, setDistribution] = useState<Record<number, number>>({ 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 });
  const [summaryAverage, setSummaryAverage] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [replyInput, setReplyInput] = useState<{ [key: string]: string }>({});
  const [replyError, setReplyError] = useState<{ [key: string]: string }>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  useEffect(() => {
    async function loadReviews() {
      try {
        setLoading(true);
        setLoadError(null);
        const res = await farmerApi.getReviews();
        const reviewsList = Array.isArray(res?.data) ? res.data : res?.reviews;
        if (Array.isArray(reviewsList)) {
          setReviews(reviewsList);
        }
        if (res?.summary) {
          setSummaryAverage(typeof res.summary.averageRating === 'number' ? res.summary.averageRating : null);
          if (res.summary.distribution) setDistribution(res.summary.distribution);
        }
      } catch (err: any) {
        setLoadError(err?.message || 'Unable to load customer reviews.');
      } finally {
        setLoading(false);
      }
    }
    loadReviews();
  }, []);

  const handleReply = async (id: string) => {
    const text = replyInput[id]?.trim();
    if (!text || submittingId === id) return;
    const existing = reviews.find((r) => r.id === id);
    if (existing?.reply) {
      setReplyError((prev) => ({ ...prev, [id]: 'Only one reply is permitted per review.' }));
      return;
    }
    setReplyError((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      setSubmittingId(id);
      const res = await farmerApi.replyReview(id, text);
      if (res.success) {
        setReviews((prev) =>
          prev.map((r) => (r.id === id ? { ...r, reply: text } : r))
        );
        setReplyInput((prev) => ({ ...prev, [id]: '' }));
      } else {
        setReplyError((prev) => ({ ...prev, [id]: res?.error?.message || 'Unable to submit reply.' }));
      }
    } catch (err: any) {
      setReplyError((prev) => ({
        ...prev,
        [id]: err?.message || 'Failed to submit reply. You may only reply once per review.',
      }));
    } finally {
      setSubmittingId(null);
    }
  };

  const computedDistribution = reviews.reduce<Record<number, number>>(
    (acc, r) => {
      const s = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 0)));
      if (s >= 1 && s <= 5) acc[s] = (acc[s] || 0) + 1;
      return acc;
    },
    { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
  );
  const activeDistribution = reviews.length > 0 ? computedDistribution : distribution;
  const avgRating =
    reviews.length > 0
      ? (summaryAverage !== null
          ? summaryAverage
          : reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length
        ).toFixed(1)
      : '0.0';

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
              <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
              Customer Reviews & Feedback
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:block">
              Verified feedback from wholesale and retail produce buyers
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-300 font-extrabold text-xs">
          <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
          <span>{avgRating} / 5.0 ({reviews.length} reviews)</span>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 max-w-4xl">
        {loadError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            {loadError}
          </div>
        )}

        {/* Summary & Rating Distribution Card */}
        {!loading && (
          <div className="bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/5 p-5 shadow-xs grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-5 items-center">
            <div className="text-center sm:border-r border-gray-100 dark:border-white/10 sm:pr-5">
              <div className="text-3xl font-black text-[#173F35] dark:text-white">{avgRating}</div>
              <div className="flex items-center justify-center gap-0.5 my-1 text-amber-500">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star key={s} className={`w-3.5 h-3.5 ${Number(avgRating) >= s - 0.3 ? 'fill-amber-500' : 'text-gray-300 dark:text-gray-600'}`} />
                ))}
              </div>
              <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {reviews.length} total rating{reviews.length !== 1 ? 's' : ''}
              </p>
            </div>
            <div className="space-y-1.5">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = activeDistribution[star] || 0;
                const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-2 text-[11px]">
                    <span className="w-8 font-bold text-gray-600 dark:text-gray-300">{star}★</span>
                    <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-white/10 overflow-hidden">
                      <div className="h-full bg-amber-400 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-8 text-right text-gray-500 dark:text-gray-400 font-semibold">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center text-gray-400 gap-2">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            <p className="text-xs font-medium">Loading buyer feedback...</p>
          </div>
        ) : reviews.length === 0 ? (
          <div className="py-16 bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/5 flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center">
              <MessageSquare className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-gray-800 dark:text-white">No reviews yet</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md">
              When buyers receive and complete their produce orders, their ratings and honest reviews will be shown here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="bg-white dark:bg-[#0D2118] rounded-2xl border border-gray-100 dark:border-white/5 p-5 shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-extrabold text-sm text-gray-800 dark:text-white">
                      {rev.buyer}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {rev.product} · {rev.date}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-amber-500 font-black text-xs">
                    <Star className="w-4 h-4 fill-amber-500" />
                    <span>{rev.rating.toFixed(1)}</span>
                  </div>
                </div>

                <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed bg-gray-50 dark:bg-white/5 p-3 rounded-xl">
                  &ldquo;{rev.comment}&rdquo;
                </p>

                {rev.reply ? (
                  <div className="ml-4 pl-3 border-l-2 border-emerald-500 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                    <div className="font-bold flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1">
                        <CornerDownRight className="w-3.5 h-3.5" />
                        <span>Your Response:</span>
                      </span>
                      <span className="text-[10px] font-semibold text-gray-400">One reply per review</span>
                    </div>
                    <p className="text-gray-600 dark:text-gray-400">{rev.reply}</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Write a single public reply to this buyer..."
                        value={replyInput[rev.id] || ''}
                        onChange={(e) =>
                          setReplyInput({ ...replyInput, [rev.id]: e.target.value })
                        }
                        className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        onClick={() => handleReply(rev.id)}
                        disabled={submittingId === rev.id || !replyInput[rev.id]?.trim()}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {submittingId === rev.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Reply</span>
                      </button>
                    </div>
                    {replyError[rev.id] && (
                      <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {replyError[rev.id]}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

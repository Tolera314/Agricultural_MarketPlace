'use client';

import React from 'react';
import { Star, BadgeCheck, MessageSquareQuote, ChevronLeft, ChevronRight } from 'lucide-react';
import { resolveBackendMediaUrl } from '@/lib/socialApi';
import type { ReviewItemData } from '@/lib/ratingApi';
import { useLanguage } from '@/context/LanguageContext';

interface RatingReviewListProps {
  reviews: ReviewItemData[];
  page?: number;
  totalPages?: number;
  onPageChange?: (nextPage: number) => void;
  loading?: boolean;
  emptyMessage?: string;
}

export function RatingReviewList({
  reviews,
  page = 1,
  totalPages = 1,
  onPageChange,
  loading = false,
  emptyMessage,
}: RatingReviewListProps) {
  const { t } = useLanguage();
  const resolvedEmpty = emptyMessage ?? t('rating.empty');
  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 animate-pulse space-y-2"
          >
            <div className="h-4 w-40 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-3.5 w-full rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
        ))}
      </div>
    );
  }

  if (reviews.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 p-6 text-center">
        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {resolvedEmpty}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {reviews.map((item) => {
        const avatarSrc = resolveBackendMediaUrl(item.reviewer?.avatarUrl);
        const initials = (item.reviewer?.fullName || 'B')
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase())
          .join('');

        return (
          <div
            key={item.id}
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={item.reviewer.fullName}
                    className="h-9 w-9 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                  />
                ) : (
                  <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 flex items-center justify-center text-xs font-semibold shrink-0">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {item.reviewer?.fullName || t('rating.verifiedCustomer')}
                    </span>
                    {item.isVerified && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                        <BadgeCheck className="h-3 w-3" />
                        {t('rating.verifiedOrder')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {new Date(item.createdAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                    {item.productName && ` • ${item.productName}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0" aria-label={t('rating.starsLabel', { rating: String(item.rating) })}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`h-4 w-4 ${
                      item.rating >= s
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-zinc-300 dark:text-zinc-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            {item.review && (
              <p className="text-sm text-zinc-700 dark:text-zinc-200 whitespace-pre-line break-words leading-relaxed">
                {item.review}
              </p>
            )}

            {item.reply && (
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 p-3 flex items-start gap-2">
                <MessageSquareQuote className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                    {t('rating.farmerResponse')}
                  </div>
                  <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 mt-0.5">
                    {item.reply}
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {totalPages > 1 && onPageChange && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            {t('common.previous')}
          </button>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('rating.pageOf', { page: String(page), total: String(totalPages) })}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-40"
          >
            {t('common.next')}
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

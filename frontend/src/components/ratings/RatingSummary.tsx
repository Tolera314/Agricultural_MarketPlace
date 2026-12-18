'use client';

import React from 'react';
import { Star } from 'lucide-react';
import type { RatingSummaryData } from '@/lib/ratingApi';

interface RatingSummaryProps {
  summary?: RatingSummaryData | null;
  averageRating?: number | null;
  totalReviews?: number;
  compact?: boolean;
  label?: string;
}

export function RatingSummary({
  summary,
  averageRating,
  totalReviews,
  compact = false,
  label,
}: RatingSummaryProps) {
  const count = summary?.totalReviews ?? totalReviews ?? 0;
  const avg = count > 0 ? (summary?.averageRating ?? averageRating ?? null) : null;

  if (compact) {
    if (count === 0 || avg === null) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
          <Star className="h-3.5 w-3.5 text-zinc-300 dark:text-zinc-600" />
          <span>No ratings yet</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-800 dark:text-zinc-200">
        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
        <span className="font-semibold">{avg.toFixed(1)}</span>
        <span className="text-zinc-500 dark:text-zinc-400">({count})</span>
      </span>
    );
  }

  return (
    <div className="flex flex-col justify-center">
      {label && (
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1">
          {label}
        </span>
      )}
      {count === 0 || avg === null ? (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star key={s} className="h-5 w-5 text-zinc-300 dark:text-zinc-700" />
            ))}
          </div>
          <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
            No ratings yet
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Ratings appear after verified buyers complete orders.
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-zinc-900 dark:text-zinc-100">
              {avg.toFixed(1)}
            </span>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">/ 5</span>
          </div>
          <div className="flex items-center gap-1" aria-label={`${avg.toFixed(1)} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map((s) => {
              const filled = avg >= s - 0.25;
              return (
                <Star
                  key={s}
                  className={`h-4 w-4 ${
                    filled
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-zinc-300 dark:text-zinc-700'
                  }`}
                />
              );
            })}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Based on {count} {count === 1 ? 'verified review' : 'verified reviews'}
          </p>
        </div>
      )}
    </div>
  );
}

'use client';

import React from 'react';
import { Star } from 'lucide-react';
import type { RatingDistribution as DistributionType } from '@/lib/ratingApi';
import { useLanguage } from '@/context/LanguageContext';

interface RatingDistributionProps {
  distribution: DistributionType;
  totalReviews: number;
}

const STAR_LEVELS: Array<keyof DistributionType> = [5, 4, 3, 2, 1];

export function RatingDistribution({
  distribution,
  totalReviews,
}: RatingDistributionProps) {
  const { t } = useLanguage();
  return (
    <div className="space-y-2 w-full">
      {STAR_LEVELS.map((star) => {
        const count = distribution?.[star] ?? 0;
        const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;

        return (
          <div key={star} className="flex items-center gap-2.5 text-xs">
            <div className="flex items-center gap-1 w-12 shrink-0 font-medium text-zinc-700 dark:text-zinc-300">
              <span>{star}</span>
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            </div>
            <div className="flex-1 h-2.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-amber-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
                aria-label={t('rating.starsLabel', { rating: String(star) }) + `: ${count} (${pct}%)`}
              />
            </div>
            <span className="w-10 text-right text-zinc-500 dark:text-zinc-400 tabular-nums">
              {count}
            </span>
          </div>
        );
      })}
    </div>
  );
}

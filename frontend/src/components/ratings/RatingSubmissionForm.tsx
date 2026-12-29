'use client';

import React, { useState, useEffect } from 'react';
import { Star, Loader2, CheckCircle2, X } from 'lucide-react';
import { ratingApi, type ExistingOrderRating } from '@/lib/ratingApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { useT } from '@/context/LanguageContext';

export interface RatingModalTarget {
  orderId: string;
  targetUserId: string;
  targetRole: 'FARMER' | 'DELIVERY_WORKER';
  targetName: string;
  listingId?: string | null;
  existingRating?: ExistingOrderRating | null;
}

interface RatingSubmissionFormProps {
  open: boolean;
  target: RatingModalTarget | null;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function RatingSubmissionForm({
  open,
  target,
  onClose,
  onSubmitted,
}: RatingSubmissionFormProps) {
  const t = useT();
  const [stars, setStars] = useState(5);
  const [hoverStars, setHoverStars] = useState<number | null>(null);
  const [reviewText, setReviewText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open && target) {
      setStars(target.existingRating?.rating ?? 5);
      setHoverStars(null);
      setReviewText(target.existingRating?.comment ?? '');
      setError(null);
      setSuccessMsg(null);
    }
  }, [open, target?.orderId, target?.targetUserId, target?.targetRole]);

  if (!open || !target) return null;

  const isEdit = Boolean(target.existingRating);
  const displayStars = hoverStars ?? stars;
  const roleKey = target.targetRole === 'DELIVERY_WORKER' ? 'driver' : 'farmer';
  const roleLabel = t(`rating.role.${roleKey}`);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target || submitting) return;
    if (stars < 1 || stars > 5) {
      setError(t('rating.starsRequired'));
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (isEdit && target.existingRating) {
        await ratingApi.updateRating(target.existingRating.id, {
          rating: stars,
          review: reviewText.trim() || null,
        });
        setSuccessMsg(t('rating.updated', { role: roleLabel }));
      } else if (target.targetRole === 'FARMER') {
        await ratingApi.submitFarmerRating({
          orderId: target.orderId,
          farmerId: target.targetUserId,
          rating: stars,
          review: reviewText.trim() || null,
          listingId: target.listingId ?? null,
        });
        setSuccessMsg(t('rating.farmerSubmitted'));
      } else {
        await ratingApi.submitDeliveryWorkerRating({
          orderId: target.orderId,
          workerId: target.targetUserId,
          rating: stars,
          review: reviewText.trim() || null,
        });
        setSuccessMsg(t('rating.driverSubmitted'));
      }
      onSubmitted?.();
    } catch (err: any) {
      setError(
        getHumanReadableErrorMessage(
          err,
          t('rating.submitError', { role: roleLabel })
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rating-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full border-l border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-y-auto animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h2 id="rating-modal-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {isEdit ? t('rating.editTitle', { role: roleLabel }) : t('rating.rateTitle', { role: roleLabel })}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {target.targetName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('rating.closeAria')}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {successMsg ? (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {successMsg}
              </h3>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {t('rating.thanks')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium"
            >
              {t('common.done')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div>
              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                {target.targetRole === 'DELIVERY_WORKER'
                  ? t('rating.prompt.driver')
                  : t('rating.prompt.farmer')}
              </p>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onMouseEnter={() => setHoverStars(value)}
                    onMouseLeave={() => setHoverStars(null)}
                    onClick={() => setStars(value)}
                    aria-label={t('rating.starAria', { value: String(value) })}
                    className="p-1 rounded-lg transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <Star
                      className={`h-8 w-8 ${
                        displayStars >= value
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-zinc-300 dark:text-zinc-700'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                  {displayStars} / 5
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="rating-review-text"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
              >
                {t('rating.reviewLabel')} <span className="font-normal text-zinc-500">{t('common.optional')}</span>
              </label>
              <textarea
                id="rating-review-text"
                rows={3}
                maxLength={1500}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                disabled={submitting}
                placeholder={
                  target.targetRole === 'DELIVERY_WORKER'
                    ? t('rating.ph.driver')
                    : t('rating.ph.farmer')
                }
                className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-600 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none"
              />
              <div className="mt-1 text-right text-[11px] text-zinc-400">
                {reviewText.length}/1500
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEdit ? t('rating.saveChanges') : t('rating.submit')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

'use client';

import React, { useState, useEffect } from 'react';
import { ShieldAlert, X, CheckCircle2, Loader2 } from 'lucide-react';
import { reportApi, type ReportReasonCategory, type ReportTargetType } from '@/lib/reportApi';
import { getHumanReadableErrorMessage } from '@/lib/errorHandler';
import { ReportReasonSelector } from './ReportReasonSelector';
import { useT } from '@/context/LanguageContext';

export interface ReportTargetPayload {
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
  relatedOrderId?: string;
}

interface ReportDialogProps {
  open: boolean;
  target: ReportTargetPayload | null;
  onClose: () => void;
  onSubmitted?: (report: any) => void;
}

export function ReportDialog({ open, target, onClose, onSubmitted }: ReportDialogProps) {
  const t = useT();
  const [reasonCategory, setReasonCategory] = useState<ReportReasonCategory | ''>('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (open) {
      setReasonCategory('');
      setDescription('');
      setError(null);
      setSubmitted(false);
    }
  }, [open, target?.targetId, target?.targetType]);

  if (!open || !target) return null;

  const targetTypeTitle =
    target.targetType === 'FARMER'
      ? t('report.title.farmer')
      : target.targetType === 'DELIVERY_WORKER'
      ? t('report.title.driver')
      : target.targetType === 'POST'
      ? t('report.title.post')
      : t('report.title.comment');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    if (!reasonCategory) {
      setError(t('report.reasonRequired'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const payload: Parameters<typeof reportApi.submitReport>[0] = {
        targetType: target.targetType,
        targetId: target.targetId,
        reasonCategory,
        description: description.trim() || null,
        ...(target.relatedOrderId ? { relatedOrderId: target.relatedOrderId } : {}),
      };
      const res = await reportApi.submitReport(payload);
      setSubmitted(true);
      onSubmitted?.(res);
    } catch (err: any) {
      setError(getHumanReadableErrorMessage(err, t('report.submitError')));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-dialog-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full border-l border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-y-auto animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 id="report-dialog-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {targetTypeTitle}
              </h2>
              {target.targetLabel && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-xs">
                  {target.targetLabel}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('report.closeAria')}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {t('report.successTitle')}
              </h3>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                {t('report.successBody')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium transition-colors"
            >
              {t('report.done')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 px-3.5 py-2.5 text-xs text-zinc-600 dark:text-zinc-400">
              {t('report.confidential')}
            </div>

            <ReportReasonSelector
              value={reasonCategory}
              onChange={setReasonCategory}
              disabled={submitting}
            />

            <div>
              <label
                htmlFor="report-description"
                className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5"
              >
                {t('report.detailsLabel')} <span className="font-normal text-zinc-500">{t('report.optional')}</span>
              </label>
              <textarea
                id="report-description"
                rows={3}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={submitting}
                placeholder={t('report.detailsPlaceholder')}
                className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
              <div className="mt-1 text-right text-[11px] text-zinc-400">
                {description.length}/1000
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting || !reasonCategory}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('report.submit')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { REPORT_REASON_OPTIONS, type ReportReasonCategory } from '@/lib/reportApi';
import { useLanguage } from '@/context/LanguageContext';

const REASON_KEY_MAP: Record<ReportReasonCategory, string> = {
  FRAUD_OR_SUSPICIOUS: 'fraud_or_suspicious',
  FAKE_PRODUCE: 'fake_produce',
  DELIVERY_MISCONDUCT: 'delivery_misconduct',
  MISLEADING_INFO: 'misleading_info',
  UNPROFESSIONAL_BEHAVIOR: 'unprofessional_behavior',
  HARASSMENT_OR_ABUSE: 'harassment_or_abuse',
  INAPPROPRIATE_CONTENT: 'inappropriate_content',
  OTHER: 'other',
};

interface ReportReasonSelectorProps {
  value: ReportReasonCategory | '';
  onChange: (reason: ReportReasonCategory) => void;
  disabled?: boolean;
}

export function ReportReasonSelector({
  value,
  onChange,
  disabled = false,
}: ReportReasonSelectorProps) {
  const { t } = useLanguage();
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1.5">
        {t('report.reasonLegend')} <span className="text-rose-600">*</span>
      </legend>
      <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
        {REPORT_REASON_OPTIONS.map((opt) => {
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              className={`flex items-start gap-3 p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                checked
                  ? 'border-emerald-600 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/40'
                  : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/70'
              } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <input
                type="radio"
                name="reportReason"
                value={opt.value}
                checked={checked}
                onChange={() => onChange(opt.value)}
                disabled={disabled}
                className="mt-0.5 h-4 w-4 text-emerald-700 focus:ring-emerald-600"
              />
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t(`report.reason.${REASON_KEY_MAP[opt.value]}.label`)}
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t(`report.reason.${REASON_KEY_MAP[opt.value]}.desc`)}
                </p>
              </div>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

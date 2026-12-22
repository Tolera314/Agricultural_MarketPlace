'use client';

import React from 'react';
import type { SupportedLanguage } from '@/lib/i18n';
import { t as translate } from '@/lib/i18n';

export function TypingIndicator({
  label,
  language = 'en',
}: {
  label?: string;
  language?: SupportedLanguage;
}) {
  const resolvedLabel = label ?? translate(language, 'chatbot.thinking');
  return (
    <div className="flex items-start gap-2" role="status" aria-live="polite" aria-label={resolvedLabel}>
      <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-[#10291E] border border-slate-200 dark:border-[#1E4130] px-3.5 py-2.5 shadow-xs">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce [animation-delay:-0.2s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce [animation-delay:-0.1s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce" />
          <span className="text-[11px] font-medium text-slate-500 dark:text-emerald-200/70 ml-1">
            {resolvedLabel}
          </span>
        </div>
      </div>
    </div>
  );
}

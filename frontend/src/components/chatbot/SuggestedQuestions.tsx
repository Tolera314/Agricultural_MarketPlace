'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import type { SupportedLanguage } from '@/lib/i18n';
import { t as translate } from '@/lib/i18n';

export function SuggestedQuestions({
  suggestions,
  disabled,
  language = 'en',
  onSelect,
}: {
  suggestions: string[];
  disabled?: boolean;
  language?: SupportedLanguage;
  onSelect: (question: string) => void;
}) {
  if (suggestions.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-emerald-300/70">
        <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
        <span>{translate(language, 'chatbot.suggestedQuestions')}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {suggestions.map((q) => (
          <button
            key={q}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(q)}
            className="text-left text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-emerald-50/90 hover:bg-emerald-100 text-emerald-900 border border-emerald-200/80 dark:bg-[#122D21] dark:hover:bg-[#193B2C] dark:text-emerald-100 dark:border-[#1E4A36] transition-colors cursor-pointer disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { BookOpen } from 'lucide-react';
import type { ChatSourceReference } from '@/lib/chatbotApi';
import type { SupportedLanguage } from '@/lib/i18n';
import { t as translate } from '@/lib/i18n';

function formatCleanSourceLabel(ref: ChatSourceReference): string {
  const cleanTitle = (ref.title || 'AgriMarket Help Guide')
    .replace(/\bdocs\/[^\s#]+#?/gi, '')
    .trim();
  const cleanSection = (ref.sectionHeading || '').replace(/[*`]/g, '').trim();
  if (cleanSection && cleanSection !== cleanTitle) {
    return `${cleanTitle} · ${cleanSection}`;
  }
  return cleanTitle;
}

export function SourceReferences({
  references,
  language = 'en',
}: {
  references?: ChatSourceReference[] | null;
  language?: SupportedLanguage;
}) {
  if (!references || references.length === 0) return null;

  return (
    <div className="mt-2 pt-2 border-t border-emerald-900/10 dark:border-emerald-400/15">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-emerald-300/70 mb-1 flex items-center gap-1">
        <BookOpen className="w-3 h-3" />
        <span>{translate(language, 'chatbot.sources')}</span>
      </p>
      <div className="flex flex-wrap gap-1">
        {references.slice(0, 3).map((ref, idx) => {
          const displayLabel = formatCleanSourceLabel(ref);
          return (
            <span
              key={`${displayLabel}-${idx}`}
              title={displayLabel}
              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-[#075C3B] border border-emerald-200 dark:bg-emerald-950/60 dark:text-[#10B981] dark:border-emerald-700/50 max-w-full truncate"
            >
              {displayLabel}
            </span>
          );
        })}
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { BookOpen } from 'lucide-react';
import type { ChatSourceReference } from '@/lib/chatbotApi';

export function SourceReferences({ references }: { references?: ChatSourceReference[] | null }) {
  if (!references || references.length === 0) return null;

  return (
    <div className="mt-2 pt-2 border-t border-emerald-900/10 dark:border-emerald-400/15">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-emerald-300/70 mb-1 flex items-center gap-1">
        <BookOpen className="w-3 h-3" />
        <span>Sources</span>
      </p>
      <div className="flex flex-wrap gap-1">
        {references.slice(0, 3).map((ref) => (
          <span
            key={ref.sourceReference}
            title={ref.sourceReference}
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700/50 max-w-full truncate"
          >
            {ref.sectionHeading ? `${ref.title} · ${ref.sectionHeading}` : ref.title}
          </span>
        ))}
      </div>
    </div>
  );
}

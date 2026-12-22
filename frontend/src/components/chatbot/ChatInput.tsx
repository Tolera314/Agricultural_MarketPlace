'use client';

import React from 'react';
import { Send, Square } from 'lucide-react';
import type { SupportedLanguage } from '@/lib/i18n';
import { t as translate } from '@/lib/i18n';

export function ChatInput({
  value,
  isStreaming,
  placeholder,
  language = 'en',
  onChange,
  onSend,
  onStop,
}: {
  value: string;
  isStreaming: boolean;
  placeholder: string;
  language?: SupportedLanguage;
  onChange: (next: string) => void;
  onSend: () => void;
  onStop?: () => void;
}) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className="p-3 bg-white dark:bg-[#0D2118] border-t border-slate-200 dark:border-[#1E4130] rounded-b-2xl shrink-0">
      <div className="flex items-end gap-2">
        <textarea
          rows={1}
          maxLength={2000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={translate(language, 'chatbot.inputAria')}
          className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-[#1E4130] bg-slate-50 dark:bg-[#081711] px-3 py-2 text-xs sm:text-[13px] text-slate-900 dark:text-emerald-50 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 max-h-28"
        />

        {isStreaming && onStop ? (
          <button
            type="button"
            onClick={onStop}
            aria-label={translate(language, 'chatbot.stopResponse')}
            className="h-9 w-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSend}
            disabled={!value.trim() || isStreaming}
            aria-label={translate(language, 'chatbot.sendMessage')}
            className="h-9 w-9 rounded-xl bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        )}
      </div>

      {value.length > 1600 && (
        <p className="text-[10px] text-slate-400 mt-1 text-right">{value.length}/2000</p>
      )}
    </div>
  );
}

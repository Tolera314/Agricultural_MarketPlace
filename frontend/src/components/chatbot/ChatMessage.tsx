'use client';

import React from 'react';
import { Database, RefreshCw, AlertTriangle } from 'lucide-react';
import type { ChatMessageItem } from '@/lib/chatbotApi';
import type { SupportedLanguage } from '@/lib/i18n';
import { t as translate } from '@/lib/i18n';
import { SourceReferences } from './SourceReferences';

function formatMessageTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function ChatMessage({
  message,
  language = 'en',
  onRetry,
}: {
  message: ChatMessageItem;
  language?: SupportedLanguage;
  onRetry?: (prompt: string) => void;
}) {
  const isUser = message.role === 'USER';

  return (
    <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-xs ${
          isUser
            ? 'bg-[#075C3B] text-white rounded-br-sm'
            : message.isError
            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-700/50 rounded-bl-sm'
            : 'bg-white dark:bg-[#10291E] text-slate-800 dark:text-emerald-50 border border-slate-200 dark:border-[#1E4130] rounded-bl-sm'
        }`}
      >
        {message.isError && (
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300 mb-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{translate(language, 'chatbot.assistantUnavailable')}</span>
          </div>
        )}

        <div className="whitespace-pre-wrap break-words">{message.content}</div>

        {!isUser && message.toolsUsed && message.toolsUsed.length > 0 && (
          <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-[#081912] text-[10px] font-semibold text-slate-600 dark:text-emerald-300/80">
            <Database className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>
              {translate(language, 'chatbot.liveDataChecked')}
              {message.metadata?.retrievedAt ? ` · ${formatMessageTime(message.metadata.retrievedAt)}` : ''}
            </span>
          </div>
        )}

        {!isUser && <SourceReferences references={message.sourceReferences} language={language} />}

        {message.isError && message.retryPrompt && onRetry && (
          <button
            type="button"
            onClick={() => onRetry(message.retryPrompt!)}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{translate(language, 'chatbot.retry')}</span>
          </button>
        )}
      </div>

      <span className="text-[10px] text-slate-400 dark:text-emerald-300/50 mt-1 px-1">
        {formatMessageTime(message.createdAt)}
      </span>
    </div>
  );
}

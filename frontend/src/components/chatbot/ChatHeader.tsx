'use client';

import React from 'react';
import { Bot, History, Plus, X, Globe } from 'lucide-react';
import type { SupportedLanguage } from '@/lib/i18n';
import { t as translate } from '@/lib/i18n';

const LANG_OPTIONS: Array<{ code: SupportedLanguage; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'am', label: 'አማ' },
  { code: 'om', label: 'OM' },
];

export function ChatHeader({
  roleLabel,
  aiAvailable,
  language,
  showHistory,
  canUseHistory,
  onChangeLanguage,
  onToggleHistory,
  onNewConversation,
  onClose,
}: {
  roleLabel: string;
  aiAvailable: boolean;
  language: SupportedLanguage;
  showHistory: boolean;
  canUseHistory: boolean;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onToggleHistory: () => void;
  onNewConversation: () => void;
  onClose: () => void;
}) {
  return (
    <header className="px-4 py-3 bg-[#173F35] text-white flex items-center justify-between gap-2 shrink-0 rounded-t-2xl">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0">
          <Bot className="w-4 h-4 text-emerald-200" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs sm:text-sm font-black tracking-tight truncate">
              AgriMarket Assistant
            </h2>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                aiAvailable ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              title={translate(language, aiAvailable ? 'chatbot.aiOnline' : 'chatbot.aiLimited')}
            />
          </div>
          <p className="text-[10px] text-emerald-200/80 font-medium truncate">
            {roleLabel} · {translate(language, 'chatbot.subtitle')}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <div
          className="inline-flex items-center bg-[#0F2C24] rounded-lg p-0.5 border border-emerald-400/20"
          role="group"
          aria-label={translate(language, 'chatbot.langAria')}
        >
          <Globe className="w-3 h-3 text-emerald-300 ml-1 mr-0.5 hidden sm:block" />
          {LANG_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              onClick={() => onChangeLanguage(opt.code)}
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                language === opt.code
                  ? 'bg-[#075C3B] dark:bg-[#10B981] text-white'
                  : 'text-emerald-100/75 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {canUseHistory && (
          <button
            type="button"
            onClick={onToggleHistory}
            aria-label={translate(language, 'chatbot.historyToggle')}
            title={translate(language, 'chatbot.conversations')}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showHistory ? 'bg-[#075C3B] dark:bg-[#10B981] text-white' : 'text-emerald-100 hover:bg-white/10'
            }`}
          >
            <History className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onNewConversation}
          aria-label={translate(language, 'chatbot.newConversationAria')}
          title={translate(language, 'chatbot.newConversationTitle')}
          className="p-1.5 rounded-lg text-emerald-100 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label={translate(language, 'chatbot.closeAria')}
          className="p-1.5 rounded-lg text-emerald-100 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}

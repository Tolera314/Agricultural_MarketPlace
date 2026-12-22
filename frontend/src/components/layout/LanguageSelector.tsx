'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useLanguage, type LanguageChangeResult } from '@/context/LanguageContext';
import { normalizeLanguage, type SupportedLanguage } from '@/lib/i18n';

export interface LanguageSelectorProps {
  variant?: 'compact' | 'select' | 'pills';
  className?: string;
  align?: 'left' | 'right';
  ariaLabel?: string;
  disabled?: boolean;
  onResult?: (result: LanguageChangeResult) => void;
}

const COMPACT_CODES: Record<SupportedLanguage, string> = {
  en: 'EN',
  om: 'OM',
  am: 'አማ',
};

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  variant = 'compact',
  className = '',
  align = 'right',
  ariaLabel = 'Select language',
  disabled = false,
  onResult,
}) => {
  const { language, setLanguage, orderedLanguages, isSavingLanguage, currentLanguageMeta } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || variant !== 'compact') return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, variant]);

  const handleSelect = async (nextLang: SupportedLanguage) => {
    setOpen(false);
    const result = await setLanguage(nextLang);
    onResult?.(result);
  };

  if (variant === 'select') {
    return (
      <select
        aria-label={ariaLabel}
        value={language}
        disabled={disabled || isSavingLanguage}
        onChange={(e) => {
          void handleSelect(normalizeLanguage(e.target.value));
        }}
        className={`p-2 rounded-lg border border-[#E5EDE7] dark:border-[#132A20] bg-white dark:bg-[#07130D] text-xs font-semibold text-[#1E2923] dark:text-white shrink-0 cursor-pointer disabled:opacity-60 ${className}`}
      >
        {orderedLanguages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeLabel}
          </option>
        ))}
      </select>
    );
  }

  if (variant === 'pills') {
    return (
      <div
        role="group"
        aria-label={ariaLabel}
        className={`flex flex-wrap items-center gap-1.5 ${className}`}
      >
        {orderedLanguages.map((lang) => {
          const active = language === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              disabled={disabled || isSavingLanguage}
              onClick={() => void handleSelect(lang.code)}
              aria-pressed={active}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-60 ${
                active
                  ? 'bg-[#075C3B] border-[#075C3B] text-white dark:bg-[#10B981] dark:border-[#10B981] dark:text-[#042419]'
                  : 'bg-[#F4F7F5] dark:bg-[#0E261D] border-[#E3EAE5] dark:border-[#163D2F] text-[#142E24] dark:text-[#D5E8DC] hover:border-[#10B981]'
              }`}
            >
              {lang.nativeLabel}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled || isSavingLanguage}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
        className="h-9 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer disabled:opacity-60 bg-[#F0F7F3] text-[#075C3B] hover:bg-[#E5F2EB] border border-[#D5E5DC] dark:bg-[#183127] dark:text-[#6EE7B7] dark:hover:bg-[#204235] dark:border-[#234A3B]"
      >
        <Globe className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{currentLanguageMeta.nativeLabel}</span>
        <span className="sm:hidden">{COMPACT_CODES[language]}</span>
        <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-2 w-44 rounded-2xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] shadow-xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150`}
        >
          {orderedLanguages.map((lang) => {
            const active = language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => void handleSelect(lang.code)}
                className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#E8F5EE] text-[#075C3B] dark:bg-[#0E3524] dark:text-[#34D399] font-bold'
                    : 'text-gray-700 dark:text-gray-200 hover:bg-[#F4F7F5] dark:hover:bg-[#0E261D] font-medium'
                }`}
              >
                <span>{lang.nativeLabel}</span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

'use client';

import React, { useState, useEffect } from 'react';
import { AlertTriangle, X, Loader2 } from 'lucide-react';
import { useT } from '@/context/LanguageContext';

interface ActionDialogModalProps {
  open: boolean;
  mode: 'confirm' | 'prompt';
  title: string;
  description?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: (value: string) => void | Promise<void>;
  onClose: () => void;
}

export function ActionDialogModal({
  open,
  mode,
  title,
  description,
  defaultValue = '',
  placeholder,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
  onConfirm,
  onClose,
}: ActionDialogModalProps) {
  const t = useT();
  const [value, setValue] = useState(defaultValue);

  useEffect(() => {
    if (open) {
      setValue(defaultValue);
    }
  }, [open, defaultValue]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'prompt' && !value.trim()) return;
    await onConfirm(value.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-[#0A2218] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-[#E3EAE5] dark:border-[#163D2F] text-[#142E24] dark:text-[#E6F0EB]">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-[#163D2F] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {danger && <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />}
            <h3 className="text-sm font-bold">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {description && (
            <p className="text-gray-600 dark:text-gray-300 leading-relaxed">{description}</p>
          )}

          {mode === 'prompt' && (
            <textarea
              required
              rows={3}
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={placeholder ?? t('common.enterDetails')}
              className="w-full p-3 rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] bg-[#F4F7F5] dark:bg-[#071912] focus:outline-none focus:border-[#10B981]"
            />
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 rounded-xl border border-[#E3EAE5] dark:border-[#163D2F] font-semibold hover:bg-gray-50 dark:hover:bg-[#0E261D] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || (mode === 'prompt' && !value.trim())}
              className={`px-4 py-2 rounded-xl text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                danger
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-[#075C3B] hover:bg-[#05462D]'
              }`}
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

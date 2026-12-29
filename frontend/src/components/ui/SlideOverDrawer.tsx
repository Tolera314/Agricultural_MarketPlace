'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
  closeOnBackdrop?: boolean;
  headerClassName?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

/**
 * Shared right-aligned slide-over drawer matching CartDrawer motion and framing.
 * Used for all non-confirmation detail, inspect, edit, and workflow panels.
 */
export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  icon,
  footer,
  maxWidthClass = 'max-w-lg',
  zIndexClass = 'z-50',
  closeOnBackdrop = true,
  headerClassName,
  bodyClassName,
  children,
}: SlideOverDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex justify-end bg-black/60 backdrop-blur-xs`}
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full ${maxWidthClass} bg-[#FAF8F5] dark:bg-[#0B1512] h-full shadow-2xl flex flex-col justify-between border-l border-[#E5EDE4] dark:border-[#1E3A2F] animate-in slide-in-from-right duration-200 text-[#252B26] dark:text-[#E8F7EE]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={
            headerClassName ||
            'px-5 py-4 bg-white dark:bg-[#0E1C17] border-b border-[#E5EDE4] dark:border-[#1E3A2F] flex items-center justify-between gap-3 shrink-0'
          }
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              <div className="font-display font-bold text-base text-[#173F35] dark:text-[#EDF7F1] truncate">
                {title}
              </div>
              {subtitle && (
                <div className="text-[11px] text-[#68766C] dark:text-[#88A89A] truncate mt-0.5">
                  {subtitle}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#68766C] dark:text-[#88A89A] hover:text-[#173F35] dark:hover:text-[#34D399] hover:bg-[#FAF8F5] dark:hover:bg-[#18352A] transition-colors cursor-pointer shrink-0"
            aria-label="Close panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className={bodyClassName || 'flex-1 overflow-y-auto p-5 space-y-4'}>
          {children}
        </div>

        {footer && (
          <div className="px-5 py-4 bg-white dark:bg-[#0E1C17] border-t border-[#E5EDE4] dark:border-[#1E3A2F] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

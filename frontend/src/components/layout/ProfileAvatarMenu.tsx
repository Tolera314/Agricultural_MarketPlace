'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { UserAvatar } from '@/components/ui/UserAvatar';

export interface ProfileMenuAction {
  label: string;
  icon: React.ElementType;
  href?: string;
  onClick?: () => void;
  danger?: boolean;
}

export interface ProfileAvatarMenuProps {
  name?: string | null;
  subtitle?: string | null;
  badge?: string | null;
  avatarUrl?: string | null;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  actions: ProfileMenuAction[];
  onSignOut?: () => void | Promise<void>;
  signOutLabel?: string;
}

export function ProfileAvatarMenu({
  name,
  subtitle,
  badge,
  avatarUrl,
  size = 'sm',
  ariaLabel = 'Open account menu',
  actions,
  onSignOut,
  signOutLabel = 'Sign Out',
}: ProfileAvatarMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        className="rounded-full flex items-center justify-center p-0.5 transition-all hover:ring-2 hover:ring-emerald-500/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] cursor-pointer"
      >
        <UserAvatar name={name} src={avatarUrl} size={size} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#173D2F] shadow-xl py-2 z-50 text-left animate-in fade-in zoom-in-95 duration-150"
        >
          {(name || subtitle || badge) && (
            <div className="px-4 py-2 border-b border-gray-100 dark:border-[#173D2F]">
              {name && (
                <p className="text-xs font-bold text-gray-900 dark:text-white truncate">{name}</p>
              )}
              {subtitle && (
                <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">{subtitle}</p>
              )}
              {badge && (
                <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {badge}
                </span>
              )}
            </div>
          )}

          <div className="py-1">
            {actions.map((action) => {
              const Icon = action.icon;
              const cls = `w-full text-left px-4 py-2 text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                action.danger
                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                  : 'text-gray-700 dark:text-gray-200 hover:bg-[#F3F9F5] dark:hover:bg-[#163025]'
              }`;

              if (action.href) {
                return (
                  <Link
                    key={action.label}
                    href={action.href}
                    prefetch={false}
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      action.onClick?.();
                    }}
                    className={cls}
                  >
                    <Icon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{action.label}</span>
                  </Link>
                );
              }

              return (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    action.onClick?.();
                  }}
                  className={cls}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      action.danger ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span className="truncate">{action.label}</span>
                </button>
              );
            })}
          </div>

          {onSignOut && (
            <div className="border-t border-gray-100 dark:border-[#173D2F] pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  void onSignOut();
                }}
                className="w-full text-left px-4 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>{signOutLabel}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

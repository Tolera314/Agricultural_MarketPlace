'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ChevronRight, CheckCheck, X } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

interface SystemAlertItem {
  id: string;
  type?: string;
  message: string;
  time: string;
  link: string;
}

interface SystemAlertsCardProps {
  alerts?: SystemAlertItem[];
}

const DISMISS_KEY = 'agrimarket-admin-dismissed-alerts';

function alertKey(a: SystemAlertItem): string {
  return `${a.id}:${a.message}`;
}

function loadDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function SystemAlertsCard({ alerts = [] }: SystemAlertsCardProps) {
  const { t } = useLanguage();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  useEffect(() => {
    setDismissed(loadDismissed());
  }, []);

  const persist = (next: Set<string>) => {
    setDismissed(next);
    try {
      // Keep the store bounded
      localStorage.setItem(DISMISS_KEY, JSON.stringify(Array.from(next).slice(-200)));
    } catch {
      // ignore storage errors
    }
  };

  const visibleAlerts = useMemo(
    () => alerts.filter((a) => !dismissed.has(alertKey(a))),
    [alerts, dismissed]
  );

  const dismissOne = (a: SystemAlertItem) => {
    const next = new Set(dismissed);
    next.add(alertKey(a));
    persist(next);
  };

  const markAllRead = () => {
    const next = new Set(dismissed);
    alerts.forEach((a) => next.add(alertKey(a)));
    persist(next);
  };

  return (
    <div className="bg-white dark:bg-[#0A2218] border border-[#E3EAE5] dark:border-[#163D2F] rounded-2xl p-6 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-bold text-[#142E24] dark:text-[#E6F0EB] font-display">
          {t('admin.dashboard.systemAlerts', 'System Alerts')}
        </h3>
        {visibleAlerts.length > 0 && (
          <button
            onClick={markAllRead}
            className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{t('admin.header.markAllRead', 'Mark all read')}</span>
          </button>
        )}
      </div>

      {/* Alert list */}
      {visibleAlerts.length === 0 ? (
        <div className="py-8 text-center text-xs text-gray-400 dark:text-gray-500">
          <p className="font-semibold text-emerald-700 dark:text-emerald-400">
            {t('admin.dashboard.allNormal', 'All systems normal')}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            {t('admin.dashboard.noCritical', 'No critical issues or pending verification exceptions requiring attention.')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleAlerts.map((alert) => (
            <div
              key={alertKey(alert)}
              className="flex items-center justify-between p-3 rounded-xl border border-red-100 dark:border-red-950/40 bg-red-50/40 dark:bg-red-950/10 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all duration-150 group"
            >
              <Link href={alert.link} className="flex items-center gap-3 min-w-0 flex-1">
                {/* Red Circular Warning Icon Badge */}
                <div className="w-8 h-8 rounded-full bg-red-100 dark:bg-red-900/40 text-red-500 dark:text-red-400 flex items-center justify-center shrink-0 border border-red-200/60 dark:border-red-800/40 shadow-xs">
                  <AlertCircle className="w-4 h-4" />
                </div>

                <div className="min-w-0">
                  <span className="text-xs font-semibold text-[#1C2C24] dark:text-[#E6EBE8] group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors line-clamp-1">
                    {alert.message}
                  </span>
                </div>
              </Link>

              <div className="flex items-center gap-2 shrink-0 ml-2">
                <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 whitespace-nowrap">
                  {alert.time}
                </span>
                <Link
                  href={alert.link}
                  className="p-1 rounded-lg text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                  title={t('common.actions', 'Actions')}
                >
                  <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                </Link>
                <button
                  onClick={() => dismissOne(alert)}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors cursor-pointer"
                  title={t('admin.dashboard.markRead', 'Mark read')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

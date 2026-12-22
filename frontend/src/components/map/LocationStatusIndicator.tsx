'use client';

import React from 'react';
import { Wifi, WifiOff, Clock, CheckCircle2, AlertTriangle, CloudOff } from 'lucide-react';
import type { FreshnessLevel, SocketConnectionState } from '@/hooks/useLiveTracking';
import { useT } from '@/context/LanguageContext';
import { t as translateLang } from '@/lib/i18n';

export interface LocationStatusIndicatorProps {
  freshness: FreshnessLevel;
  ageSeconds?: number | null;
  accuracyMeters?: number | null;
  socketState?: SocketConnectionState;
  queuedFixesCount?: number;
  trackingStopped?: boolean;
  showBackgroundCaveat?: boolean;
  className?: string;
}

function formatAgeLabel(seconds: number | null | undefined, t: (k: string, v?: Record<string,string>) => string): string {
  if (seconds === null || seconds === undefined) return t('map.ageUnknown');
  if (seconds < 10) return t('social.justNow');
  if (seconds < 60) return t('map.ageSeconds', { n: String(seconds) });
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return t('map.ageMinutes', { n: String(mins) });
  return t('map.ageHours', { n: String(Math.floor(mins / 60)) });
}

export function LocationStatusIndicator({
  freshness,
  ageSeconds,
  accuracyMeters,
  socketState,
  queuedFixesCount = 0,
  trackingStopped = false,
  showBackgroundCaveat = false,
  className = '',
}: LocationStatusIndicatorProps) {
  const t = useT();
  const isSocketDisconnected =
    socketState === 'disconnected' || socketState === 'reconnecting' || socketState === 'error';

  const effectiveFreshness: FreshnessLevel = trackingStopped
    ? 'UNAVAILABLE'
    : isSocketDisconnected && freshness === 'LIVE'
      ? 'RECENT'
      : freshness;

  const badgeStyle =
    effectiveFreshness === 'LIVE'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
      : effectiveFreshness === 'RECENT'
        ? 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800'
        : effectiveFreshness === 'STALE'
          ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  const label = trackingStopped
    ? t('map.trackingStopped')
    : effectiveFreshness === 'LIVE'
      ? t('map.liveGps')
      : effectiveFreshness === 'RECENT'
        ? t('map.recentSignal')
        : effectiveFreshness === 'STALE'
          ? t('map.staleLocation')
          : t('map.locationUnavailable');

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold border ${badgeStyle}`}>
          {effectiveFreshness === 'LIVE' ? (
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          ) : effectiveFreshness === 'RECENT' ? (
            <CheckCircle2 className="w-3.5 h-3.5" />
          ) : effectiveFreshness === 'STALE' ? (
            <AlertTriangle className="w-3.5 h-3.5" />
          ) : (
            <Clock className="w-3.5 h-3.5" />
          )}
          <span>{label}</span>
        </span>

        {ageSeconds !== null && ageSeconds !== undefined && !trackingStopped && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#517663] dark:text-[#88B8A0]">
            <Clock className="w-3 h-3" />
            {t('map.updated', { age: formatAgeLabel(ageSeconds, t as never) })}
          </span>
        )}

        {accuracyMeters !== null && accuracyMeters !== undefined && accuracyMeters > 0 && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F2F7F4] dark:bg-[#12281E] text-[11px] font-mono font-semibold text-[#0B3322] dark:text-[#EEFAF3] border border-[#DCEAE0] dark:border-[#1E4130]">
            {t('map.accuracyGps', { m: String(Math.round(accuracyMeters)) })}
          </span>
        )}

        {socketState && socketState !== 'idle' && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
              socketState === 'connected'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800'
            }`}
          >
            {socketState === 'connected' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {socketState === 'connected'
              ? t('map.socketConnected')
              : socketState === 'reconnecting'
                ? t('map.socketReconnecting')
                : socketState === 'connecting'
                  ? t('map.socketConnecting')
                  : t('map.socketOffline')}
          </span>
        )}

        {queuedFixesCount > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-bold">
            <CloudOff className="w-3 h-3" />
            {t('map.offlineQueued', { n: String(queuedFixesCount), plural: queuedFixesCount === 1 ? '' : t('map.offlineQueuedPlural') })}
          </span>
        )}
      </div>

      {showBackgroundCaveat && (
        <p className="text-[11px] text-[#6B8B7B] dark:text-[#88B8A0]">
          {t('map.backgroundCaveat')}
        </p>
      )}
    </div>
  );
}

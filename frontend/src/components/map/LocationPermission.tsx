'use client';

import React from 'react';
import {
  MapPin,
  AlertTriangle,
  Crosshair,
  Loader2,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import type {
  BrowserPermissionState,
  GeolocationErrorState,
  GeolocationStatus,
} from '@/hooks/useGeolocation';

export interface LocationPermissionProps {
  status: GeolocationStatus;
  permissionState?: BrowserPermissionState;
  error?: GeolocationErrorState | null;
  accuracy?: number | null;
  onRequestLocation: () => void;
  title?: string;
  description?: string;
  compact?: boolean;
  className?: string;
}

export function LocationPermission({
  status,
  permissionState,
  error,
  accuracy,
  onRequestLocation,
  title = 'Location Permission',
  description = 'Allow GPS access to center discovery, set accurate coordinates, or broadcast active delivery routes.',
  compact = false,
  className = '',
}: LocationPermissionProps) {
  const isDenied = status === 'denied' || permissionState === 'denied';
  const isUnavailable = status === 'unavailable' || status === 'timeout' || status === 'error';
  const isLoading = status === 'requesting';
  const isGranted = status === 'success' || status === 'watching' || permissionState === 'granted';

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${
        isDenied
          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
          : isUnavailable
            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70'
            : isGranted
              ? 'bg-[#EBF7F0] dark:bg-[#122E21] border-[#CCE8D7] dark:border-[#1E4130]'
              : 'bg-white dark:bg-[#0D2118] border-[#DEEBE1] dark:border-[#1E4130]'
      } ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/80 dark:bg-[#163828] flex items-center justify-center shrink-0 mt-0.5">
            {isDenied ? (
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            ) : isUnavailable ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            ) : isGranted ? (
              <CheckCircle2 className="w-4 h-4 text-[#075C3B] dark:text-[#34D399]" />
            ) : (
              <MapPin className="w-4 h-4 text-[#075C3B] dark:text-[#34D399]" />
            )}
          </div>
          <div className="text-xs">
            <p className="font-bold text-[#0B3322] dark:text-[#EEFAF3] flex items-center gap-2">
              <span>{title}</span>
              {accuracy !== undefined && accuracy !== null && accuracy > 0 && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/80 dark:bg-[#0D2118] border border-[#D5E6DC] dark:border-[#1E4130] text-[#075C3B] dark:text-[#34D399]">
                  ±{Math.round(accuracy)}m
                </span>
              )}
            </p>
            <p className="text-[#4F7360] dark:text-[#88B8A0] mt-0.5 leading-relaxed">
              {isDenied || isUnavailable
                ? error?.userFriendlyMessage ||
                  'Location access is blocked or unavailable. Allow Location in your browser site settings and retry.'
                : !compact
                  ? description
                  : isGranted
                    ? 'GPS permission active.'
                    : 'Tap Detect GPS to share coordinates.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRequestLocation}
          disabled={isLoading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#075C3B] hover:bg-[#05462D] dark:bg-[#10B981] dark:hover:bg-[#059669] text-white text-xs font-bold transition-colors shrink-0 cursor-pointer disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Locating...</span>
            </>
          ) : (
            <>
              <Crosshair className="w-3.5 h-3.5" />
              <span>{isDenied || isUnavailable ? 'Retry GPS' : isGranted ? 'Refresh GPS' : 'Use Current Location'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

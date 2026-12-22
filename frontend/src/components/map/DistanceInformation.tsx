'use client';

import React from 'react';
import { Route, Clock, Ruler, AlertCircle } from 'lucide-react';
import type { RouteResultPayload } from '@/lib/locationApi';
import { useT } from '@/context/LanguageContext';

export interface DistanceInformationProps {
  route?: RouteResultPayload | null;
  farmerToCustomerKm?: number | null;
  workerToPickupKm?: number | null;
  workerToCustomerKm?: number | null;
  compact?: boolean;
  className?: string;
}

export function DistanceInformation({
  route,
  farmerToCustomerKm,
  workerToPickupKm,
  workerToCustomerKm,
  compact = false,
  className = '',
}: DistanceInformationProps) {
  const t = useT();
  const straightKm =
    route?.straightLineDistanceKm ?? farmerToCustomerKm ?? null;
  const hasRoadEta = Boolean(route?.etaAvailable && route?.roadDistanceKm !== null);

  return (
    <div
      className={`rounded-2xl border border-[#DCEAE0] dark:border-[#1E4130] bg-[#F8FAF9] dark:bg-[#12281E] p-3.5 ${className}`}
    >
      <div className={`grid gap-2.5 ${compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'}`}>
        {/* Actual Road Distance */}
        <div className="rounded-xl bg-white dark:bg-[#0D2118] p-2.5 border border-[#E5EFE8] dark:border-[#1E4130]">
          <p className="text-[10px] uppercase tracking-wider font-bold text-[#6B8B7B] dark:text-[#88B8A0] flex items-center gap-1">
            <Route className="w-3 h-3 text-[#075C3B] dark:text-[#34D399]" />
            {t('map.roadDistance')}
          </p>
          {hasRoadEta ? (
            <p className="text-sm font-black text-[#0B3322] dark:text-[#EEFAF3] mt-1">
              {route!.roadDistanceKm} km
            </p>
          ) : (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mt-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {t('map.unavailable')}
            </p>
          )}
        </div>

        {/* Driving ETA */}
        <div className="rounded-xl bg-white dark:bg-[#0D2118] p-2.5 border border-[#E5EFE8] dark:border-[#1E4130]">
          <p className="text-[10px] uppercase tracking-wider font-bold text-[#6B8B7B] dark:text-[#88B8A0] flex items-center gap-1">
            <Clock className="w-3 h-3 text-[#075C3B] dark:text-[#34D399]" />
            {t('map.eta')}
          </p>
          {hasRoadEta && route?.estimatedDurationMinutes !== null ? (
            <p className="text-sm font-black text-[#0B3322] dark:text-[#EEFAF3] mt-1">
              {t('map.mins', { n: String(route!.estimatedDurationMinutes) })}
            </p>
          ) : (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mt-1">
              {t('map.etaUnavailable')}
            </p>
          )}
        </div>

        {/* Straight-line Distance (Explicitly labeled as NOT road driving distance) */}
        <div className={`rounded-xl bg-white dark:bg-[#0D2118] p-2.5 border border-[#E5EFE8] dark:border-[#1E4130] ${compact ? 'col-span-2' : ''}`}>
          <p className="text-[10px] uppercase tracking-wider font-bold text-[#6B8B7B] dark:text-[#88B8A0] flex items-center gap-1">
            <Ruler className="w-3 h-3 text-sky-600 dark:text-sky-400" />
            {t('map.straightLine')}
          </p>
          <p className="text-sm font-black text-[#0B3322] dark:text-[#EEFAF3] mt-1">
            {straightKm !== null ? `${straightKm} km` : 'N/A'}
          </p>
          <p className="text-[10px] text-[#6B8B7B] dark:text-[#88B8A0]">
            {t('map.airLineNote')}
          </p>
        </div>
      </div>

      {(workerToPickupKm !== null && workerToPickupKm !== undefined) ||
      (workerToCustomerKm !== null && workerToCustomerKm !== undefined) ? (
        <div className="flex flex-wrap items-center gap-4 mt-2.5 pt-2.5 border-t border-[#E5EFE8] dark:border-[#1E4130] text-[11px] text-[#4F7360] dark:text-[#88B8A0]">
          {workerToPickupKm !== null && workerToPickupKm !== undefined && (
            <span>
              {t('map.courierPickup')} <strong className="text-[#0B3322] dark:text-[#EEFAF3]">{workerToPickupKm} km</strong>
            </span>
          )}
          {workerToCustomerKm !== null && workerToCustomerKm !== undefined && (
            <span>
              {t('map.courierDest')} <strong className="text-[#0B3322] dark:text-[#EEFAF3]">{workerToCustomerKm} km</strong>
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}

'use client';

import dynamic from 'next/dynamic';
import type { LocationMapProps } from './LocationMapInner';
import type { PlaceSearchResult } from '@/lib/locationApi';

export type { LocationMapProps, PlaceSearchResult };

/**
 * SSR-safe dynamic wrapper around MapLibre GL JS container.
 */
export const LocationMap = dynamic<LocationMapProps>(
  () => import('./LocationMapInner').then((mod) => mod.LocationMapInner),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-72 sm:h-80 rounded-2xl border border-[#DCEAE0] dark:border-[#1E4130] bg-[#EBF4EE] dark:bg-[#0D2118] animate-pulse flex items-center justify-center text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">
        Initializing interactive map...
      </div>
    ),
  }
);

export default LocationMap;

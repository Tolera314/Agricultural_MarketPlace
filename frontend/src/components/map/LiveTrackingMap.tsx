'use client';

import React, { useMemo } from 'react';
import { RefreshCw, ShieldCheck, ExternalLink } from 'lucide-react';
import { useLiveTracking } from '@/hooks/useLiveTracking';
import { LocationMap } from './LocationMap';
import { FarmerMapMarker } from './FarmerMapMarker';
import { CustomerLocationMarker } from './CustomerLocationMarker';
import { DeliveryWorkerMarker } from './DeliveryWorkerMarker';
import { DeliveryRoute } from './DeliveryRoute';
import { LocationStatusIndicator } from './LocationStatusIndicator';
import { DistanceInformation } from './DistanceInformation';
import type { LatLngPoint } from './mapConfig';
import { useT } from '@/context/LanguageContext';

export interface LiveTrackingMapProps {
  targetId: string;
  heightClassName?: string;
  title?: string;
  showDistances?: boolean;
  className?: string;
}

export function LiveTrackingMap({
  targetId,
  heightClassName = 'h-72 sm:h-80',
  title,
  showDistances = true,
  className = '',
}: LiveTrackingMapProps) {
  const t = useT();
  const {
    tracking,
    loading,
    error,
    socketState,
    trackingStoppedReason,
    freshness,
    refresh,
  } = useLiveTracking({ targetId, enabled: Boolean(targetId) });

  const boundsPoints = useMemo(() => {
    const pts: LatLngPoint[] = [];
    if (tracking?.pickup) pts.push(tracking.pickup);
    if (tracking?.dropoff) pts.push(tracking.dropoff);
    if (tracking?.workerLocation && tracking.trackingActive) {
      pts.push({
        latitude: tracking.workerLocation.latitude,
        longitude: tracking.workerLocation.longitude,
      });
    }
    return pts;
  }, [tracking]);

  const routeCoords = tracking?.route?.geometry?.coordinates || [];

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[#0B3322] dark:text-[#EEFAF3]">{title ?? t('map.liveTrackingTitle')}</h4>
          {tracking?.deliveryStatus && (
            <p className="text-[11px] text-[#517663] dark:text-[#88B8A0]">
              Status: <strong className="uppercase">{tracking.deliveryStatus.replace(/_/g, ' ')}</strong>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#DCEAE0] dark:border-[#1E4130] bg-white dark:bg-[#12281E] text-xs font-semibold text-[#0B3322] dark:text-[#EEFAF3] hover:bg-[#F2F7F4] dark:hover:bg-[#163828] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <LocationStatusIndicator
        freshness={tracking?.trackingActive ? freshness.freshness : 'UNAVAILABLE'}
        ageSeconds={freshness.ageSeconds}
        accuracyMeters={tracking?.workerLocation?.accuracy ?? null}
        socketState={tracking?.trackingActive ? socketState : undefined}
        trackingStopped={Boolean(tracking?.trackingStopped || trackingStoppedReason)}
      />

      {tracking?.trackingStopped && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            Live location sharing stopped automatically ({trackingStoppedReason || tracking.deliveryStatus}) to protect courier privacy.
          </span>
        </div>
      )}

      <LocationMap
        center={tracking?.workerLocation || tracking?.pickup || tracking?.dropoff || null}
        boundsPoints={boundsPoints}
        heightClassName={heightClassName}
        loading={loading && !tracking}
        error={error}
        caption={
          tracking?.courier
            ? `${tracking.courier.name} (${tracking.courier.vehicleType})`
            : undefined
        }
      >
        {tracking?.pickup && (
          <FarmerMapMarker
            latitude={tracking.pickup.latitude}
            longitude={tracking.pickup.longitude}
            farmName="Farm / Pickup Origin"
            farmerName={tracking.pickup.address}
          />
        )}

        {tracking?.dropoff && (
          <CustomerLocationMarker
            latitude={tracking.dropoff.latitude}
            longitude={tracking.dropoff.longitude}
            addressLabel={tracking.dropoff.address}
          />
        )}

        {tracking?.workerLocation && tracking.trackingActive && (
          <DeliveryWorkerMarker
            latitude={tracking.workerLocation.latitude}
            longitude={tracking.workerLocation.longitude}
            workerName={tracking.courier?.name || 'Courier'}
            vehicleType={tracking.courier?.vehicleType}
            heading={tracking.workerLocation.heading}
            isStale={freshness.isStale}
            freshnessLabel={
              freshness.ageSeconds !== null ? `${freshness.ageSeconds}s ago` : undefined
            }
          />
        )}

        {routeCoords.length >= 2 && (
          <DeliveryRoute
            coordinates={routeCoords}
            isRoadRoute={Boolean(tracking?.route && !tracking.route.isStraightLineFallbackGeometry)}
          />
        )}
      </LocationMap>

      {(tracking?.pickup || tracking?.dropoff) && (
        <div className="flex flex-wrap items-center gap-2">
          {tracking.pickup && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${tracking.pickup.latitude},${tracking.pickup.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCEAE0] dark:border-[#1E4130] bg-white dark:bg-[#12281E] text-xs font-bold text-[#075C3B] dark:text-[#10B981] hover:bg-[#F2F7F4] dark:hover:bg-[#163828] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Directions to Pickup</span>
            </a>
          )}
          {tracking.dropoff && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${tracking.dropoff.latitude},${tracking.dropoff.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCEAE0] dark:border-[#1E4130] bg-white dark:bg-[#12281E] text-xs font-bold text-[#075C3B] dark:text-[#10B981] hover:bg-[#F2F7F4] dark:hover:bg-[#163828] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Directions to Drop-off</span>
            </a>
          )}
        </div>
      )}

      {showDistances && tracking && (
        <DistanceInformation
          route={tracking.route}
          farmerToCustomerKm={tracking.distances?.farmerToCustomer?.distanceKm ?? null}
          workerToPickupKm={tracking.distances?.workerToPickup?.distanceKm ?? null}
          workerToCustomerKm={tracking.distances?.workerToCustomer?.distanceKm ?? null}
        />
      )}
    </div>
  );
}

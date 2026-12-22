'use client';

import React from 'react';
import { BaseMapMarker } from './BaseMapMarker';
import { useT } from '@/context/LanguageContext';

const WORKER_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l6 17-6-4-6 4 6-17z"/></svg>`;

export interface DeliveryWorkerMarkerProps {
  latitude: number;
  longitude: number;
  workerName?: string | null;
  vehicleType?: string | null;
  heading?: number | null;
  isStale?: boolean;
  freshnessLabel?: string;
  onClick?: () => void;
}

export function DeliveryWorkerMarker({
  latitude,
  longitude,
  workerName,
  vehicleType,
  heading,
  isStale = false,
  freshnessLabel,
  onClick,
}: DeliveryWorkerMarkerProps) {
  const t = useT();
  const subtitleParts: string[] = [];
  if (vehicleType) subtitleParts.push(vehicleType);
  subtitleParts.push(freshnessLabel || (isStale ? t('map.staleSignal') : t('map.liveGps')));

  return (
    <BaseMapMarker
      latitude={latitude}
      longitude={longitude}
      title={workerName || t('map.assignedCourier')}
      subtitle={subtitleParts.join(' · ')}
      badgeText={isStale ? 'STALE' : 'LIVE'}
      colorHex={isStale ? '#D97706' : '#059669'}
      ringColorHex={isStale ? 'rgba(217, 119, 6, 0.25)' : 'rgba(5, 150, 105, 0.30)'}
      pulse={!isStale}
      rotationDeg={heading ?? null}
      iconSvg={WORKER_SVG}
      zIndex={5}
      onClick={onClick}
    />
  );
}

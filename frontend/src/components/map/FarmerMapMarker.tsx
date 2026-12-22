'use client';

import React from 'react';
import { BaseMapMarker } from './BaseMapMarker';
import { useT } from '@/context/LanguageContext';

const FARMER_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/></svg>`;

export interface FarmerMapMarkerProps {
  latitude: number;
  longitude: number;
  farmName?: string | null;
  farmerName?: string | null;
  distanceKm?: number | null;
  productCount?: number | null;
  onClick?: () => void;
}

export function FarmerMapMarker({
  latitude,
  longitude,
  farmName,
  farmerName,
  distanceKm,
  productCount,
  onClick,
}: FarmerMapMarkerProps) {
  const t = useT();
  const title = farmName || farmerName || 'Registered Farm';
  const details: string[] = [];
  if (distanceKm !== undefined && distanceKm !== null) {
    details.push(t('map.kmAway', { km: String(distanceKm) }));
  }
  if (productCount !== undefined && productCount !== null) {
    details.push(t('map.activeCrops', { n: String(productCount), plural: productCount === 1 ? '' : t('map.cropPlural') }));
  }

  return (
    <BaseMapMarker
      latitude={latitude}
      longitude={longitude}
      title={title}
      subtitle={details.join(' · ') || t('map.pickupPoint')}
      badgeText={distanceKm !== undefined && distanceKm !== null ? `${distanceKm}km` : undefined}
      colorHex="#075C3B"
      iconSvg={FARMER_SVG}
      zIndex={3}
      onClick={onClick}
    />
  );
}

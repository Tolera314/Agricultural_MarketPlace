'use client';

import React from 'react';
import { BaseMapMarker } from './BaseMapMarker';
import { useT } from '@/context/LanguageContext';

const CUSTOMER_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;

export interface CustomerLocationMarkerProps {
  latitude: number;
  longitude: number;
  addressLabel?: string | null;
  title?: string;
  onClick?: () => void;
}

export function CustomerLocationMarker({
  latitude,
  longitude,
  addressLabel,
  title,
  onClick,
}: CustomerLocationMarkerProps) {
  const t = useT();
  return (
    <BaseMapMarker
      latitude={latitude}
      longitude={longitude}
      title={title ?? t('map.destTitle')}
      subtitle={addressLabel || t('map.dropoff')}
      colorHex="#E11D48"
      iconSvg={CUSTOMER_SVG}
      zIndex={3}
      onClick={onClick}
    />
  );
}

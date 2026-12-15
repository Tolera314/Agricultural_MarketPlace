'use client';

import React from 'react';
import { BaseMapMarker } from './BaseMapMarker';

const USER_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3"/><path d="M12 19v3"/><path d="M2 12h3"/><path d="M19 12h3"/></svg>`;

export interface UserLocationMarkerProps {
  latitude: number;
  longitude: number;
  label?: string;
  accuracyMeters?: number | null;
  onClick?: () => void;
}

export function UserLocationMarker({
  latitude,
  longitude,
  label = 'Your Current Location',
  accuracyMeters,
  onClick,
}: UserLocationMarkerProps) {
  const subtitle =
    accuracyMeters && accuracyMeters > 0
      ? `Accuracy: ±${Math.round(accuracyMeters)}m`
      : 'Browser / Device GPS';

  return (
    <BaseMapMarker
      latitude={latitude}
      longitude={longitude}
      title={label}
      subtitle={subtitle}
      colorHex="#0284C7"
      ringColorHex="rgba(2, 132, 199, 0.28)"
      pulse
      iconSvg={USER_SVG}
      zIndex={4}
      onClick={onClick}
    />
  );
}

'use client';

import { useEffect, useRef } from 'react';
import { Marker, Popup } from 'maplibre-gl';
import { useMapInstance } from './MapContext';

export interface BaseMarkerProps {
  latitude: number;
  longitude: number;
  title?: string;
  subtitle?: string;
  badgeText?: string;
  colorHex: string;
  ringColorHex?: string;
  rotationDeg?: number | null;
  pulse?: boolean;
  iconSvg: string;
  zIndex?: number;
  onClick?: () => void;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Shared MapLibre DOM Marker lifecycle helper avoiding marker boilerplate duplication
 * across User, Farmer, DeliveryWorker, and Customer marker components.
 */
export function BaseMapMarker({
  latitude,
  longitude,
  title,
  subtitle,
  badgeText,
  colorHex,
  ringColorHex,
  rotationDeg,
  pulse = false,
  iconSvg,
  zIndex = 2,
  onClick,
}: BaseMarkerProps) {
  const { map, mapReady } = useMapInstance();
  const markerRef = useRef<Marker | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    if (!map || !mapReady || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    const el = document.createElement('div');
    el.style.position = 'relative';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.cursor = onClickRef.current ? 'pointer' : 'default';
    el.style.zIndex = String(zIndex);

    if (pulse) {
      const pulseRing = document.createElement('span');
      pulseRing.style.position = 'absolute';
      pulseRing.style.width = '42px';
      pulseRing.style.height = '42px';
      pulseRing.style.borderRadius = '9999px';
      pulseRing.style.background = ringColorHex || 'rgba(16, 185, 129, 0.25)';
      pulseRing.style.animation = 'ping 2s cubic-bezier(0, 0, 0.2, 1) infinite';
      el.appendChild(pulseRing);
    }

    const pin = document.createElement('div');
    pin.style.width = '34px';
    pin.style.height = '34px';
    pin.style.borderRadius = '9999px';
    pin.style.backgroundColor = colorHex;
    pin.style.border = '2.5px solid #ffffff';
    pin.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.28)';
    pin.style.display = 'flex';
    pin.style.alignItems = 'center';
    pin.style.justifyContent = 'center';
    pin.style.color = '#ffffff';
    pin.style.position = 'relative';
    if (typeof rotationDeg === 'number' && Number.isFinite(rotationDeg)) {
      pin.style.transform = `rotate(${rotationDeg}deg)`;
    }
    pin.innerHTML = iconSvg;
    el.appendChild(pin);

    if (badgeText) {
      const badge = document.createElement('span');
      badge.textContent = badgeText;
      badge.style.position = 'absolute';
      badge.style.top = '-8px';
      badge.style.right = '-8px';
      badge.style.fontSize = '9px';
      badge.style.fontWeight = '800';
      badge.style.padding = '1px 5px';
      badge.style.borderRadius = '9999px';
      badge.style.backgroundColor = '#0B3322';
      badge.style.color = '#ffffff';
      badge.style.border = '1.5px solid #ffffff';
      badge.style.whiteSpace = 'nowrap';
      el.appendChild(badge);
    }

    const handleClick = (e: Event) => {
      e.stopPropagation();
      onClickRef.current?.();
    };
    el.addEventListener('click', handleClick);

    const marker = new Marker({ element: el, anchor: 'center' })
      .setLngLat([longitude, latitude])
      .addTo(map);

    if (title || subtitle) {
      const popup = new Popup({ offset: 22, closeButton: false }).setHTML(
        `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.35;color:#111827;max-width:210px;">
          ${title ? `<div style="font-weight:700;">${escapeHtml(title)}</div>` : ''}
          ${subtitle ? `<div style="color:#4B5563;font-size:11px;margin-top:2px;">${escapeHtml(subtitle)}</div>` : ''}
        </div>`
      );
      marker.setPopup(popup);
      popupRef.current = popup;
    }

    markerRef.current = marker;

    return () => {
      el.removeEventListener('click', handleClick);
      popupRef.current?.remove();
      marker.remove();
      markerRef.current = null;
      popupRef.current = null;
    };
  }, [map, mapReady, colorHex, ringColorHex, pulse, badgeText, title, subtitle, zIndex, iconSvg]);

  // Fast coordinate & heading updates without tearing down DOM marker
  useEffect(() => {
    if (!markerRef.current || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    markerRef.current.setLngLat([longitude, latitude]);
    if (typeof rotationDeg === 'number' && Number.isFinite(rotationDeg)) {
      const pin = markerRef.current.getElement()?.children?.[pulse ? 1 : 0] as HTMLElement | undefined;
      if (pin) pin.style.transform = `rotate(${rotationDeg}deg)`;
    }
  }, [latitude, longitude, rotationDeg, pulse]);

  return null;
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  NavigationControl,
  LngLatBounds,
  type MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Loader2, AlertTriangle, Map as MapIcon } from 'lucide-react';
import { MapContext } from './MapContext';
import {
  ETHIOPIA_DEFAULT_CENTER,
  createOfflineCanvasStyle,
  isProductionTileWarningVisible,
  resolveMapStyle,
  type LatLngPoint,
} from './mapConfig';

export interface LocationMapProps {
  center?: LatLngPoint | null;
  zoom?: number;
  boundsPoints?: LatLngPoint[];
  interactive?: boolean;
  onMapClick?: (coords: LatLngPoint) => void;
  className?: string;
  heightClassName?: string;
  showNavigationControls?: boolean;
  loading?: boolean;
  error?: string | null;
  caption?: string;
  children?: React.ReactNode;
}

export function LocationMapInner({
  center,
  zoom = 12,
  boundsPoints,
  interactive = true,
  onMapClick,
  className = '',
  heightClassName = 'h-72 sm:h-80',
  showNavigationControls = true,
  loading = false,
  error = null,
  caption,
  children,
}: LocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  const [mapReady, setMapReady] = useState(false);
  const [tileWarning, setTileWarning] = useState<string | null>(() =>
    isProductionTileWarningVisible()
      ? 'Production map tiles not configured (NEXT_PUBLIC_MAP_STYLE_URL). Showing geometric map view.'
      : null
  );
  const fallbackAppliedRef = useRef(false);

  const initialCenter = center || ETHIOPIA_DEFAULT_CENTER;

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: resolveMapStyle(),
      center: [initialCenter.longitude, initialCenter.latitude],
      zoom,
      interactive,
      attributionControl: { compact: true },
    });

    if (showNavigationControls && interactive) {
      map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
    }

    map.on('load', () => {
      setMapReady(true);
    });

    map.on('error', () => {
      // Never crash map UI if tile host is rate-limited or offline; switch gracefully to vector canvas
      if (!fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        const isDark =
          typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
        setTileWarning('Map tiles temporarily unavailable — spatial pins & routes remain active.');
        try {
          map.setStyle(createOfflineCanvasStyle(isDark));
          setMapReady(true);
        } catch {
          setMapReady(true);
        }
      }
    });

    map.on('click', (e: MapMouseEvent) => {
      onMapClickRef.current?.({
        latitude: Number(e.lngLat.lat.toFixed(6)),
        longitude: Number(e.lngLat.lng.toFixed(6)),
      });
    });

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(containerRef.current);

    mapRef.current = map;

    return () => {
      resizeObserver.disconnect();
      setMapReady(false);
      map.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Smooth pan when center prop changes explicitly without bounds
  useEffect(() => {
    if (!mapRef.current || !mapReady || !center) return;
    if (boundsPoints && boundsPoints.length >= 2) return;
    mapRef.current.easeTo({
      center: [center.longitude, center.latitude],
      duration: 500,
    });
  }, [center?.latitude, center?.longitude, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fit bounds smoothly when multiple spatial actors/stops exist
  const boundsKey = (boundsPoints || [])
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
    .map((p) => `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`)
    .join('|');

  useEffect(() => {
    if (!mapRef.current || !mapReady || !boundsPoints || boundsPoints.length < 2) return;
    const valid = boundsPoints.filter(
      (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
    );
    if (valid.length < 2) return;

    const bounds = new LngLatBounds();
    valid.forEach((p) => bounds.extend([p.longitude, p.latitude]));
    try {
      mapRef.current.fitBounds(bounds, {
        padding: 56,
        maxZoom: 15,
        duration: 600,
      });
    } catch {
      // Ignore degenerate identical bounds
    }
  }, [boundsKey, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-[#DCEAE0] dark:border-[#1E4130] bg-[#EBF4EE] dark:bg-[#0D2118] shadow-inner ${className}`}
    >
      <div
        ref={containerRef}
        className={`w-full h-full ${onMapClick ? 'cursor-crosshair' : ''}`}
      />

      <MapContext.Provider value={{ map: mapRef.current, mapReady }}>
        {children}
      </MapContext.Provider>

      {loading && (
        <div className="absolute inset-0 z-10 bg-white/70 dark:bg-[#081510]/70 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-xs font-semibold text-[#0B3322] dark:text-[#EEFAF3]">
          <Loader2 className="w-5 h-5 animate-spin text-[#075C3B] dark:text-[#34D399]" />
          <span>Loading geospatial view...</span>
        </div>
      )}

      {error && (
        <div className="absolute top-3 left-3 right-12 z-20 px-3 py-2 rounded-xl bg-rose-50/95 dark:bg-rose-950/90 border border-rose-200 dark:border-rose-800 text-[11px] font-medium text-rose-800 dark:text-rose-200 flex items-center gap-2 shadow-md">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!error && tileWarning && (
        <div className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#0D2118]/90 border border-[#D5E6DC] dark:border-[#1E4130] text-[10px] font-medium text-[#517663] dark:text-[#88B8A0] flex items-center gap-1.5 shadow-sm max-w-[260px]">
          <MapIcon className="w-3 h-3 shrink-0 text-[#075C3B] dark:text-[#34D399]" />
          <span className="truncate">{tileWarning}</span>
        </div>
      )}

      {caption && (
        <div className="absolute bottom-2.5 left-2.5 z-10 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#0D2118]/90 border border-[#D5E6DC] dark:border-[#1E4130] text-[11px] font-semibold text-[#0B3322] dark:text-[#EEFAF3] shadow-sm">
          {caption}
        </div>
      )}
    </div>
  );
}

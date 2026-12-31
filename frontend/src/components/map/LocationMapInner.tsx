'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  NavigationControl,
  LngLatBounds,
  setWorkerUrl,
  getWorkerUrl,
  type MapMouseEvent,
} from 'maplibre-gl';
import { useT } from '@/context/LanguageContext';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Loader2, AlertTriangle, Map as MapIcon, Search, MapPin, X, Crosshair, Satellite } from 'lucide-react';
import { MapContext } from './MapContext';
import { locationApi, type PlaceSearchResult } from '@/lib/locationApi';
import {
  ETHIOPIA_DEFAULT_CENTER,
  createOfflineCanvasStyle,
  isProductionTileWarningVisible,
  resolveMapLibreWorkerUrl,
  resolveMapStyle,
  type LatLngPoint,
  type MapLayerMode,
} from './mapConfig';

const TRANSPARENT_STYLE_IMAGE = {
  width: 1,
  height: 1,
  data: new Uint8Array([0, 0, 0, 0]),
};

function registerTransparentStyleImage(map: MapLibreMap, id: unknown) {
  if (typeof id !== 'string' || id.length === 0) return;
  try {
    if (!map.hasImage(id)) {
      map.addImage(id, TRANSPARENT_STYLE_IMAGE);
    }
  } catch {
    // Ignore transient sprite-registration errors during unmount or style swaps
  }
}

export interface LocationMapProps {
  center?: LatLngPoint | null;
  zoom?: number;
  boundsPoints?: LatLngPoint[];
  interactive?: boolean;
  onMapClick?: (coords: LatLngPoint) => void;
  enableSearch?: boolean;
  searchPlaceholder?: string;
  onSearchPlaceSelect?: (place: PlaceSearchResult) => void;
  className?: string;
  heightClassName?: string;
  showNavigationControls?: boolean;
  loading?: boolean;
  error?: string | null;
  caption?: string;
  showLegend?: boolean;
  defaultMapLayer?: MapLayerMode;
  showLayerToggle?: boolean;
  children?: React.ReactNode;
}

export function LocationMapInner({
  center,
  zoom = 12,
  boundsPoints,
  interactive = true,
  onMapClick,
  enableSearch,
  searchPlaceholder,
  onSearchPlaceSelect,
  className = '',
  heightClassName = 'h-72 sm:h-80',
  showNavigationControls = true,
  loading = false,
  error = null,
  caption,
  showLegend,
  defaultMapLayer = 'streets',
  showLayerToggle = true,
  children,
}: LocationMapProps) {
  const t = useT();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;
  const searchReqIdRef = useRef(0);

  const showPlaceSearch = enableSearch ?? Boolean(onMapClick);

  const [mapReady, setMapReady] = useState(false);
  const [mapLayer, setMapLayer] = useState<MapLayerMode>(defaultMapLayer);
  const mapLayerRef = useRef<MapLayerMode>(defaultMapLayer);
  const styleLoadedOnceRef = useRef(false);
  const [tileWarning, setTileWarning] = useState<string | null>(() =>
    isProductionTileWarningVisible(defaultMapLayer)
      ? t('map.tilesNotConfigured')
      : null
  );
  const fallbackAppliedRef = useRef(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const initialCenter = center || ETHIOPIA_DEFAULT_CENTER;

  useEffect(() => {
    if (!containerRef.current) return;

    // Ensure MapLibre always resolves its worker from our same-origin public/workers asset
    // instead of relative chunk import.meta.url (which returns text/html 404 in bundled Next.js).
    const workerUrl = resolveMapLibreWorkerUrl();
    if (getWorkerUrl() !== workerUrl) {
      setWorkerUrl(workerUrl);
    }

    const map = new MapLibreMap({
      container: containerRef.current,
      style: resolveMapStyle(mapLayerRef.current),
      center: [initialCenter.longitude, initialCenter.latitude],
      zoom,
      interactive,
      attributionControl: { compact: true },
    });

    // Resolve missing OpenFreeMap/vector sprite tokens (e.g. "transportation:road_", " ")
    // silently with a 1x1 transparent image before MapLibre logs sprite warnings.
    if (typeof map.setMissingStyleImageResolver === 'function') {
      map.setMissingStyleImageResolver((id: string) => {
        registerTransparentStyleImage(map, id);
      });
    }
    map.on('styleimagemissing', (ev: { id?: string }) => {
      registerTransparentStyleImage(map, ev?.id);
    });

    if (showNavigationControls && interactive) {
      map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
    }

    const markStyleReady = () => {
      styleLoadedOnceRef.current = true;
      setMapReady(true);
    };
    map.on('load', markStyleReady);
    map.on('style.load', markStyleReady);

    map.on('error', (ev: { error?: { message?: string; status?: number }; sourceId?: string }) => {
      const msg = ev?.error?.message || '';
      if (msg.includes('AbortError') || msg.includes('could not be loaded')) return;

      // Ignore individual tile misses once the base style has already initialized;
      // only fall back when root style loading or worker execution fails cleanly.
      const isRootStyleOrFatal = !ev?.sourceId || !styleLoadedOnceRef.current;
      if (!fallbackAppliedRef.current && isRootStyleOrFatal) {
        fallbackAppliedRef.current = true;
        const isDark =
          typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
        setTileWarning(t('map.tilesUnavailable'));
        try {
          map.setStyle(createOfflineCanvasStyle(isDark), { diff: false });
          setMapReady(true);
        } catch {
          setMapReady(true);
        }
      }
    });

    const themeObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            if (!fallbackAppliedRef.current) return;
            const darkNow = document.documentElement.classList.contains('dark');
            try {
              map.setStyle(createOfflineCanvasStyle(darkNow), { diff: false });
            } catch {
              // Ignore style swap errors if map is unmounting
            }
          })
        : null;
    if (themeObserver && typeof document !== 'undefined') {
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }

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

    const handleLayerChange = (nextLayer: MapLayerMode) => {
    if (nextLayer === mapLayerRef.current) return;
    mapLayerRef.current = nextLayer;
    setMapLayer(nextLayer);
    fallbackAppliedRef.current = false;
    styleLoadedOnceRef.current = false;
    setTileWarning(
      isProductionTileWarningVisible(nextLayer) ? t('map.tilesNotConfigured') : null
    );
    if (mapRef.current) {
      try {
        mapRef.current.setStyle(resolveMapStyle(nextLayer), { diff: false });
      } catch {
        // Fallback error listener handles unreachable tile hosts
      }
    }
  };

  return () => {
      themeObserver?.disconnect();
      resizeObserver.disconnect();
      setMapReady(false);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Smooth pan when center prop changes explicitly without bounds
  useEffect(() => {
    if (!mapRef.current || !mapReady || !center) return;
    if (boundsPoints && boundsPoints.length >= 2) return;
    mapRef.current.easeTo({
      center: [center.longitude, center.latitude],
      duration: 500,
    });
  }, [center?.latitude, center?.longitude, mapReady]);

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
  }, [boundsKey, mapReady]);

  const executePlaceSearch = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setDropdownOpen(false);
      return;
    }

    const reqId = ++searchReqIdRef.current;
    setIsSearching(true);
    setSearchError(null);
    try {
      const res = await locationApi.searchPlaces(trimmed, 5);
      if (reqId !== searchReqIdRef.current) return;
      setSearchResults(res.results || []);
      setDropdownOpen(true);
      if ((res.results || []).length === 0) {
        setSearchError(
          res.providerAvailable
            ? t('map.noPlaceFound')
            : t('map.searchOffline')
        );
      }
    } catch (err: any) {
      if (reqId !== searchReqIdRef.current) return;
      setSearchResults([]);
      setSearchError(err?.message || t('map.searchError'));
      setDropdownOpen(true);
    } finally {
      if (reqId === searchReqIdRef.current) {
        setIsSearching(false);
      }
    }
  };

  useEffect(() => {
    if (!showPlaceSearch) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setDropdownOpen(false);
      return;
    }
    const timer = setTimeout(() => {
      executePlaceSearch(trimmed);
    }, 350);
    const handleLayerChange = (nextLayer: MapLayerMode) => {
    if (nextLayer === mapLayerRef.current) return;
    mapLayerRef.current = nextLayer;
    setMapLayer(nextLayer);
    fallbackAppliedRef.current = false;
    styleLoadedOnceRef.current = false;
    setTileWarning(
      isProductionTileWarningVisible(nextLayer) ? t('map.tilesNotConfigured') : null
    );
    if (mapRef.current) {
      try {
        mapRef.current.setStyle(resolveMapStyle(nextLayer), { diff: false });
      } catch {
        // Fallback error listener handles unreachable tile hosts
      }
    }
  };

  return () => clearTimeout(timer);
  }, [searchQuery, showPlaceSearch]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(ev.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    const handleLayerChange = (nextLayer: MapLayerMode) => {
    if (nextLayer === mapLayerRef.current) return;
    mapLayerRef.current = nextLayer;
    setMapLayer(nextLayer);
    fallbackAppliedRef.current = false;
    styleLoadedOnceRef.current = false;
    setTileWarning(
      isProductionTileWarningVisible(nextLayer) ? t('map.tilesNotConfigured') : null
    );
    if (mapRef.current) {
      try {
        mapRef.current.setStyle(resolveMapStyle(nextLayer), { diff: false });
      } catch {
        // Fallback error listener handles unreachable tile hosts
      }
    }
  };

  return () => document.removeEventListener('mousedown', handleOutside);
  }, [dropdownOpen]);

  const handleSelectPlace = (place: PlaceSearchResult) => {
    setSearchQuery(place.label);
    setDropdownOpen(false);
    setSearchError(null);
    if (mapRef.current && mapReady) {
      mapRef.current.flyTo({
        center: [place.longitude, place.latitude],
        zoom: Math.max(zoom, 13),
        duration: 550,
      });
    }
    onMapClickRef.current?.({
      latitude: place.latitude,
      longitude: place.longitude,
    });
    onSearchPlaceSelect?.(place);
  };

  const handleLayerChange = (nextLayer: MapLayerMode) => {
    if (nextLayer === mapLayerRef.current) return;
    mapLayerRef.current = nextLayer;
    setMapLayer(nextLayer);
    fallbackAppliedRef.current = false;
    styleLoadedOnceRef.current = false;
    setTileWarning(
      isProductionTileWarningVisible(nextLayer) ? t('map.tilesNotConfigured') : null
    );
    if (mapRef.current) {
      try {
        mapRef.current.setStyle(resolveMapStyle(nextLayer), { diff: false });
      } catch {
        // Fallback error listener handles unreachable tile hosts
      }
    }
  };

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

      {showPlaceSearch && (
        <div
          ref={searchBoxRef}
          role="search"
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2.5 left-2.5 right-12 z-20 max-w-xs"
        >
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#0A2016]/95 backdrop-blur-sm border border-[#D5E6DC] dark:border-[#1E4130] shadow-md">
            <Search className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => {
                if (searchResults.length > 0 || searchError) setDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  executePlaceSearch(searchQuery);
                } else if (e.key === 'Escape') {
                  setDropdownOpen(false);
                }
              }}
              placeholder={searchPlaceholder ?? t('map.searchPlaceholder')}
              aria-label="Search place on map"
              className="flex-1 min-w-0 bg-transparent text-[11px] font-medium text-[#0B3322] dark:text-[#EEFAF3] placeholder:text-[#6B8B7B] focus:outline-none"
            />
            {isSearching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#075C3B] dark:text-[#34D399] shrink-0" />
            ) : searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setSearchError(null);
                  setDropdownOpen(false);
                }}
                aria-label="Clear place search"
                className="p-0.5 text-[#6B8B7B] hover:text-[#0B3322] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            ) : null}
          </div>

          {dropdownOpen && (searchResults.length > 0 || searchError) && (
            <div className="mt-1 rounded-xl bg-white/98 dark:bg-[#0D2118]/98 backdrop-blur-md border border-[#D5E6DC] dark:border-[#1E4130] shadow-xl max-h-44 overflow-y-auto divide-y divide-[#EDF4EF] dark:divide-[#173627]">
              {searchResults.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => handleSelectPlace(place)}
                  className="w-full px-3 py-2 text-left hover:bg-[#EBF6EE] dark:hover:bg-[#163828] transition-colors flex items-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#075C3B] dark:text-[#34D399] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold text-[#0B3322] dark:text-[#EEFAF3] truncate">
                      {place.label}
                    </div>
                    <div className="text-[10px] text-[#517663] dark:text-[#88B8A0] flex items-center justify-between gap-2">
                      <span className="truncate">{place.region || 'Ethiopia'}</span>
                      <span className="uppercase text-[9px] font-semibold opacity-75 shrink-0">
                        {place.source === 'database' ? 'Hub' : 'Map'}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
              {searchError && (
                <div className="px-3 py-2 text-[10px] font-medium text-[#517663] dark:text-[#88B8A0]">
                  {searchError}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {loading && (
        <div className="absolute inset-0 z-10 bg-white/70 dark:bg-[#081510]/70 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-xs font-semibold text-[#0B3322] dark:text-[#EEFAF3]">
          <Loader2 className="w-5 h-5 animate-spin text-[#075C3B] dark:text-[#34D399]" />
          <span>{t('map.loadingView')}</span>
        </div>
      )}

      {error && (
        <div className={`absolute ${showPlaceSearch ? 'top-14' : 'top-3'} left-3 right-12 z-20 px-3 py-2 rounded-xl bg-rose-50/95 dark:bg-rose-950/90 border border-rose-200 dark:border-rose-800 text-[11px] font-medium text-rose-800 dark:text-rose-200 flex items-center gap-2 shadow-md`}>
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!error && tileWarning && (
        <div className={`absolute ${showPlaceSearch ? 'top-14' : 'top-2.5'} left-2.5 z-10 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#0D2118]/90 border border-[#D5E6DC] dark:border-[#1E4130] text-[10px] font-medium text-[#517663] dark:text-[#88B8A0] flex items-center gap-1.5 shadow-sm max-w-[260px]`}>
          <MapIcon className="w-3 h-3 shrink-0 text-[#075C3B] dark:text-[#34D399]" />
          <span className="truncate">{tileWarning}</span>
        </div>
      )}

      {(caption || showLayerToggle) && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 left-2.5 z-10 flex flex-col items-start gap-1.5 max-w-[70%] pointer-events-none"
        >
          {caption && (
            <div className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#0D2118]/90 border border-[#D5E6DC] dark:border-[#1E4130] text-[11px] font-semibold text-[#0B3322] dark:text-[#EEFAF3] shadow-sm max-w-full truncate pointer-events-auto">
              {caption}
            </div>
          )}

          {showLayerToggle && (
            <div
              role="group"
              aria-label="Map layer switcher"
              className="inline-flex items-center p-0.5 rounded-xl bg-white/95 dark:bg-[#0D2118]/95 backdrop-blur-sm border border-[#D5E6DC] dark:border-[#1E4130] shadow-md pointer-events-auto"
            >
              <button
                type="button"
                onClick={() => handleLayerChange('streets')}
                aria-pressed={mapLayer === 'streets'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                  mapLayer === 'streets'
                    ? 'bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042417]'
                    : 'text-[#517663] dark:text-[#88B8A0] hover:text-[#0B3322] dark:hover:text-white'
                }`}
              >
                <MapIcon className="w-3 h-3" />
                <span>{t('map.layerStreets')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleLayerChange('satellite')}
                aria-pressed={mapLayer === 'satellite'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                  mapLayer === 'satellite'
                    ? 'bg-[#075C3B] text-white dark:bg-[#10B981] dark:text-[#042417]'
                    : 'text-[#517663] dark:text-[#88B8A0] hover:text-[#0B3322] dark:hover:text-white'
                }`}
              >
                <Satellite className="w-3 h-3" />
                <span>{t('map.layerSatellite')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {(showLegend ?? React.Children.count(children) > 0) && (
        <div className="hidden sm:flex items-center gap-2.5 absolute bottom-2.5 right-2.5 z-10 px-2.5 py-1 rounded-lg bg-white/92 dark:bg-[#0D2118]/92 backdrop-blur-xs border border-[#D5E6DC] dark:border-[#1E4130] text-[10px] font-bold text-[#0B3322] dark:text-[#EEFAF3] shadow-sm">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#15803D]" /> Farm/Pickup
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#2563EB]" /> Customer
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#075C3B] dark:bg-[#10B981]" /> Courier
          </span>
        </div>
      )}

      {interactive && center && mapReady && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            mapRef.current?.flyTo({
              center: [center.longitude, center.latitude],
              zoom: Math.max(zoom, 13),
              duration: 500,
            });
          }}
          title="Recenter map view"
          aria-label="Recenter map view"
          className={`absolute right-2.5 ${showNavigationControls ? 'top-24' : 'top-2.5'} z-10 w-8 h-8 rounded-lg bg-white/95 dark:bg-[#0D2118]/95 border border-[#D5E6DC] dark:border-[#1E4130] text-[#075C3B] dark:text-[#10B981] hover:bg-[#F2F7F4] dark:hover:bg-[#163828] shadow-sm flex items-center justify-center cursor-pointer transition-colors`}
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

'use client';

import type { StyleSpecification } from 'maplibre-gl';

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

export const ETHIOPIA_DEFAULT_CENTER: LatLngPoint = {
  latitude: 9.0192,
  longitude: 38.7525,
};

export type MapLayerMode = 'streets' | 'satellite';

export const MAPLIBRE_WORKER_PATH = '/workers/maplibre-gl-worker.js';

export function resolveMapLibreWorkerUrl(origin?: string): string {
  const baseOrigin =
    origin ??
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return baseOrigin ? `${baseOrigin}${MAPLIBRE_WORKER_PATH}` : MAPLIBRE_WORKER_PATH;
}

/**
 * High-resolution satellite + place-labels hybrid style powered by ArcGIS World Imagery.
 * Uses an inline raster StyleSpecification so satellite view works reliably without
 * requiring a separate third-party vector style key tier.
 */
export function createSatelliteStyle(): StyleSpecification {
  return {
    version: 8,
    name: 'AgriMarket Satellite View',
    sources: {
      'esri-world-imagery': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Imagery © Esri',
      },
      'esri-reference-labels': {
        type: 'raster',
        tiles: [
          'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
      },
    },
    layers: [
      {
        id: 'esri-world-imagery-layer',
        type: 'raster',
        source: 'esri-world-imagery',
        paint: { 'raster-opacity': 1 },
      },
      {
        id: 'esri-reference-labels-layer',
        type: 'raster',
        source: 'esri-reference-labels',
        paint: { 'raster-opacity': 0.92 },
      },
    ],
  };
}

/**
 * Resolves configurable map style URL from NEXT_PUBLIC_MAP_STYLE_URL / satellite config.
 * Falls back cleanly in non-production environments and always provides
 * a local blank canvas vector style fallback so offline/restricted browsers
 * still render markers, routes, and radius overlays without crashing.
 */
export function resolveMapStyle(layerMode: MapLayerMode = 'streets'): string | StyleSpecification {
  if (layerMode === 'satellite') {
    const configuredSatellite = process.env.NEXT_PUBLIC_MAP_SATELLITE_STYLE_URL?.trim();
    if (configuredSatellite) return configuredSatellite;
    return createSatelliteStyle();
  }

  const configured = process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV !== 'production') {
    return 'https://tiles.openfreemap.org/styles/liberty';
  }

  return createOfflineCanvasStyle();
}

export function isProductionTileWarningVisible(layerMode: MapLayerMode = 'streets'): boolean {
  if (layerMode === 'satellite') return false;
  return (
    process.env.NODE_ENV === 'production' &&
    !process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim()
  );
}

export function createOfflineCanvasStyle(dark = false): StyleSpecification {
  return {
    version: 8,
    name: 'AgriMarket Offline Base',
    sources: {},
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': dark ? '#0D2118' : '#EBF4EE',
        },
      },
    ],
  };
}

/**
 * Generates an accurate WGS84 spherical geodesic polygon around (lat, lng)
 * with given radiusKm for MapLibre GeoJSON fill/line rendering.
 */
export function createGeoJsonCircle(
  longitude: number,
  latitude: number,
  radiusKm: number,
  steps = 64
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: Array<[number, number]> = [];
  const distanceX = radiusKm / (111.32 * Math.cos((latitude * Math.PI) / 180) || 1);
  const distanceY = radiusKm / 110.574;

  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * (2 * Math.PI);
    const x = distanceX * Math.cos(theta);
    const y = distanceY * Math.sin(theta);
    coords.push([longitude + x, latitude + y]);
  }
  coords.push(coords[0]!);

  return {
    type: 'Feature',
    properties: { radiusKm },
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

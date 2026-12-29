'use client';

import { useEffect, useId } from 'react';
import { useMapInstance } from './MapContext';

export interface DeliveryRouteProps {
  coordinates: Array<[number, number]>; // [longitude, latitude]
  isRoadRoute?: boolean;
  colorHex?: string;
}

export function DeliveryRoute({
  coordinates,
  isRoadRoute = true,
  colorHex,
}: DeliveryRouteProps) {
  const { map, mapReady } = useMapInstance();
  const uid = useId().replace(/[:]/g, '_');
  const sourceId = `route-src-${uid}`;
  const layerId = `route-layer-${uid}`;

  useEffect(() => {
    if (!map || !mapReady || coordinates.length < 2) return;

    const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates,
      },
    };

    const stroke = colorHex || (isRoadRoute ? '#075C3B' : '#0284C7');

    const applyLayer = () => {
      try {
        if (!map.getStyle()) return;
        const existing = map.getSource(sourceId) as any;
        if (existing) {
          existing.setData(geojson);
          return;
        }

        map.addSource(sourceId, { type: 'geojson', data: geojson });
        map.addLayer({
          id: layerId,
          type: 'line',
          source: sourceId,
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': stroke,
            'line-width': isRoadRoute ? 4.5 : 3,
            'line-opacity': isRoadRoute ? 0.9 : 0.72,
            ...(isRoadRoute ? {} : { 'line-dasharray': [2, 2] }),
          },
        });
      } catch {
        // Style may still be transitioning during layer switches; style.load retries cleanly
      }
    };

    applyLayer();
    map.on('style.load', applyLayer);
    map.on('styledata', applyLayer);

    return () => {
      map.off('style.load', applyLayer);
      map.off('styledata', applyLayer);
      try {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        // Ignore if map already unmounted
      }
    };
  }, [map, mapReady, coordinates, isRoadRoute, colorHex, sourceId, layerId]);

  return null;
}

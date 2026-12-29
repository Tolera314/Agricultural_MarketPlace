'use client';

import { useEffect, useId } from 'react';
import { useMapInstance } from './MapContext';
import { createGeoJsonCircle } from './mapConfig';

export interface RadiusCircleProps {
  latitude: number;
  longitude: number;
  radiusKm: number;
  fillColor?: string;
  strokeColor?: string;
}

export function RadiusCircle({
  latitude,
  longitude,
  radiusKm,
  fillColor = 'rgba(7, 92, 59, 0.09)',
  strokeColor = '#075C3B',
}: RadiusCircleProps) {
  const { map, mapReady } = useMapInstance();
  const uid = useId().replace(/[:]/g, '_');
  const sourceId = `radius-src-${uid}`;
  const fillLayerId = `radius-fill-${uid}`;
  const lineLayerId = `radius-line-${uid}`;

  useEffect(() => {
    if (
      !map ||
      !mapReady ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(radiusKm) ||
      radiusKm <= 0
    ) {
      return;
    }

    const polygon = createGeoJsonCircle(longitude, latitude, radiusKm);

    const applyCircle = () => {
      try {
        if (!map.getStyle()) return;
        const existing = map.getSource(sourceId) as any;
        if (existing) {
          existing.setData(polygon);
          return;
        }

        map.addSource(sourceId, { type: 'geojson', data: polygon });
        map.addLayer({
          id: fillLayerId,
          type: 'fill',
          source: sourceId,
          paint: {
            'fill-color': fillColor,
            'fill-opacity': 1,
          },
        });
        map.addLayer({
          id: lineLayerId,
          type: 'line',
          source: sourceId,
          paint: {
            'line-color': strokeColor,
            'line-width': 2,
            'line-dasharray': [3, 2],
            'line-opacity': 0.75,
          },
        });
      } catch {
        // Style may still be transitioning during layer switches; style.load retries cleanly
      }
    };

    applyCircle();
    map.on('style.load', applyCircle);
    map.on('styledata', applyCircle);

    return () => {
      map.off('style.load', applyCircle);
      map.off('styledata', applyCircle);
      try {
        if (map.getLayer(lineLayerId)) map.removeLayer(lineLayerId);
        if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        // Ignore on unmount
      }
    };
  }, [map, mapReady, latitude, longitude, radiusKm, fillColor, strokeColor, sourceId, fillLayerId, lineLayerId]);

  return null;
}

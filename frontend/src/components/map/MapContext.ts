'use client';

import React, { createContext, useContext } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';

export interface MapContextValue {
  map: MapLibreMap | null;
  mapReady: boolean;
}

export const MapContext = createContext<MapContextValue>({
  map: null,
  mapReady: false,
});

export function useMapInstance(): MapContextValue {
  return useContext(MapContext);
}

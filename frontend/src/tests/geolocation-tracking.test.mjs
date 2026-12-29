import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Minimal DOM globals needed for safe client-hook/component module evaluation in Node tests
const memoryStorage = new Map();
if (!globalThis.window) {
  globalThis.window = {
    location: { hostname: 'localhost' },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}
if (!globalThis.sessionStorage) {
  const sess = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (sess.has(k) ? sess.get(k) : null),
    setItem: (k, v) => {
      sess.set(k, String(v));
    },
    removeItem: (k) => {
      sess.delete(k);
    },
    clear: () => {
      sess.clear();
    },
  };
}
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (memoryStorage.has(k) ? memoryStorage.get(k) : null),
    setItem: (k, v) => {
      memoryStorage.set(k, String(v));
    },
    removeItem: (k) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
  };
}
if (!globalThis.CustomEvent) {
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
}

import {
  createGeoJsonCircle,
  createOfflineCanvasStyle,
  createSatelliteStyle,
  ETHIOPIA_DEFAULT_CENTER,
  isProductionTileWarningVisible,
  MAPLIBRE_WORKER_PATH,
  resolveMapLibreWorkerUrl,
  resolveMapStyle,
} from '../components/map/mapConfig.ts';
import { calculateHaversineMeters } from '../hooks/useGeolocation.ts';
import { computeClientFreshness } from '../hooks/useLiveTracking.ts';
import { LocationPermission } from '../components/map/LocationPermission.tsx';
import { LocationStatusIndicator } from '../components/map/LocationStatusIndicator.tsx';
import { DistanceInformation } from '../components/map/DistanceInformation.tsx';
import {
  clearGpsQueue,
  enqueueGpsFix,
  flushGpsQueue,
  getGpsQueue,
} from '../lib/offlineQueue.ts';

test('Map configuration & geodetic circle overlay', () => {
  const originalStyle = process.env.NEXT_PUBLIC_MAP_STYLE_URL;
  process.env.NEXT_PUBLIC_MAP_STYLE_URL = 'https://tiles.example.et/style.json';
  assert.equal(resolveMapStyle(), 'https://tiles.example.et/style.json');
  if (originalStyle === undefined) delete process.env.NEXT_PUBLIC_MAP_STYLE_URL;
  else process.env.NEXT_PUBLIC_MAP_STYLE_URL = originalStyle;

  const offlineSpec = createOfflineCanvasStyle(true);
  assert.equal(offlineSpec.version, 8);
  assert.equal(offlineSpec.layers[0].type, 'background');

  const circle = createGeoJsonCircle(
    ETHIOPIA_DEFAULT_CENTER.longitude,
    ETHIOPIA_DEFAULT_CENTER.latitude,
    5
  );
  assert.equal(circle.type, 'Feature');
  assert.equal(circle.geometry.type, 'Polygon');
  assert.equal(circle.geometry.coordinates[0].length, 65);
  assert.deepEqual(circle.geometry.coordinates[0][0], circle.geometry.coordinates[0][64]);
});

test('Haversine movement delta calculation aligns with metric distance', () => {
  const meters = calculateHaversineMeters(9.012, 38.755, 9.021, 38.755);
  assert.ok(meters > 950 && meters < 1050, `Expected ~1000m, got ${meters}`);
});

test('LocationPermission renders granted, denied, unavailable, and responsive states cleanly', () => {
  const grantedHtml = renderToStaticMarkup(
    React.createElement(LocationPermission, {
      status: 'success',
      permissionState: 'granted',
      accuracy: 14,
      onRequestLocation: () => {},
    })
  );
  assert.match(grantedHtml, /Refresh GPS/);
  assert.match(grantedHtml, /±14m/);
  assert.match(grantedHtml, /flex-col sm:flex-row/);

  const deniedHtml = renderToStaticMarkup(
    React.createElement(LocationPermission, {
      status: 'denied',
      permissionState: 'denied',
      onRequestLocation: () => {},
    })
  );
  assert.match(deniedHtml, /Retry GPS/);
  assert.match(deniedHtml, /blocked or unavailable/i);

  const unavailableHtml = renderToStaticMarkup(
    React.createElement(LocationPermission, {
      status: 'unavailable',
      error: {
        code: 'UNAVAILABLE',
        message: 'GPS off',
        userFriendlyMessage: 'GPS location information is currently unavailable.',
      },
      onRequestLocation: () => {},
    })
  );
  assert.match(unavailableHtml, /GPS location information is currently unavailable/);
});

test('LocationStatusIndicator accurately distinguishes live, stale, disconnected, queued, and stopped states', () => {
  const liveFresh = computeClientFreshness(new Date(Date.now() - 4000).toISOString(), 60);
  assert.equal(liveFresh.freshness, 'LIVE');
  assert.equal(liveFresh.isStale, false);

  const staleFresh = computeClientFreshness(new Date(Date.now() - 120000).toISOString(), 60);
  assert.equal(staleFresh.freshness, 'STALE');
  assert.equal(staleFresh.isStale, true);

  const disconnectedHtml = renderToStaticMarkup(
    React.createElement(LocationStatusIndicator, {
      freshness: 'LIVE',
      ageSeconds: 8,
      socketState: 'disconnected',
      queuedFixesCount: 3,
      showBackgroundCaveat: true,
    })
  );
  assert.match(disconnectedHtml, /Offline \/ Polling fallback/);
  assert.match(disconnectedHtml, /3 offline fixes queued/);
  assert.match(disconnectedHtml, /foreground/);
  assert.doesNotMatch(disconnectedHtml, />Live GPS</);

  const staleHtml = renderToStaticMarkup(
    React.createElement(LocationStatusIndicator, {
      freshness: 'STALE',
      ageSeconds: 95,
    })
  );
  assert.match(staleHtml, /Stale Location/);

  const stoppedHtml = renderToStaticMarkup(
    React.createElement(LocationStatusIndicator, {
      freshness: 'UNAVAILABLE',
      trackingStopped: true,
    })
  );
  assert.match(stoppedHtml, /Tracking Stopped/);
});

test('DistanceInformation strictly separates straight-line proximity from road ETA & honors unavailable routing', () => {
  const fallbackHtml = renderToStaticMarkup(
    React.createElement(DistanceInformation, {
      route: {
        available: false,
        etaAvailable: false,
        provider: 'none',
        roadDistanceKm: null,
        roadDistanceMeters: null,
        estimatedDurationMinutes: null,
        estimatedDurationSeconds: null,
        straightLineDistanceKm: 6.4,
        geometry: { type: 'LineString', coordinates: [[38.75, 9.01], [38.76, 9.06]] },
        isStraightLineFallbackGeometry: true,
        cached: false,
        unavailableReason: 'ROUTING_PROVIDER_UNCONFIGURED',
      },
    })
  );
  assert.match(fallbackHtml, /ETA unavailable/);
  assert.match(fallbackHtml, /6\.4 km/);
  assert.match(fallbackHtml, /Direct air-line \(not road distance\)/);

  const routedHtml = renderToStaticMarkup(
    React.createElement(DistanceInformation, {
      route: {
        available: true,
        etaAvailable: true,
        provider: 'osrm',
        roadDistanceKm: 9.2,
        roadDistanceMeters: 9200,
        estimatedDurationMinutes: 21,
        estimatedDurationSeconds: 1260,
        straightLineDistanceKm: 6.4,
        geometry: { type: 'LineString', coordinates: [[38.75, 9.01], [38.76, 9.06]] },
        isStraightLineFallbackGeometry: false,
        cached: false,
        unavailableReason: null,
      },
      workerToPickupKm: 2.1,
    })
  );
  assert.match(routedHtml, /9\.2 km/);
  assert.match(routedHtml, /~21 mins/);
  assert.match(routedHtml, /2\.1 km/);
});

test('Offline GPS queue buffers fixes and flushes chronologically to /api/locations/batch', async () => {
  clearGpsQueue();
  enqueueGpsFix({
    latitude: 9.011,
    longitude: 38.751,
    accuracy: 15,
    recordedAt: '2026-12-15T10:00:00.000Z',
  });
  enqueueGpsFix({
    latitude: 9.014,
    longitude: 38.754,
    accuracy: 12,
    recordedAt: '2026-12-15T10:00:10.000Z',
  });
  assert.equal(getGpsQueue().length, 2);

  const originalFetch = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(String(init.body));
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { accepted: 2 } }),
    };
  };

  try {
    const res = await flushGpsQueue();
    assert.equal(res.synced, 2);
    assert.equal(res.remaining, 0);
    assert.equal(getGpsQueue().length, 0);
    assert.equal(capturedBody.updates.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearGpsQueue();
  }
});

test('Map markers and live map components import & render cleanly under SSR without throwing window errors', async () => {
  const mod = await import('../components/map/index.ts');
  assert.equal(typeof mod.LocationMap, 'object'); // next/dynamic wrapped component
  assert.equal(typeof mod.UserLocationMarker, 'function');
  assert.equal(typeof mod.FarmerMapMarker, 'function');
  assert.equal(typeof mod.DeliveryWorkerMarker, 'function');
  assert.equal(typeof mod.CustomerLocationMarker, 'function');
  assert.equal(typeof mod.DeliveryRoute, 'function');
  assert.equal(typeof mod.RadiusCircle, 'function');
  assert.equal(typeof mod.LiveTrackingMap, 'function');
  assert.equal(typeof mod.LocationPermission, 'function');
  assert.equal(typeof mod.LocationStatusIndicator, 'function');
  assert.equal(typeof mod.DistanceInformation, 'function');
});

test('locationApi.searchPlaces short-circuits short queries and calls /api/locations/search for place names', async () => {
  const { locationApi } = await import('../lib/locationApi.ts');

  const shortResult = await locationApi.searchPlaces('a');
  assert.equal(shortResult.results.length, 0);

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  globalThis.fetch = async (url) => {
    capturedUrl = String(url);
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          success: true,
          data: {
            query: 'Bishoftu',
            providerAvailable: true,
            results: [
              {
                id: 'city:bishoftu',
                label: 'Bishoftu',
                region: 'Oromia',
                latitude: 8.7523,
                longitude: 38.9785,
                source: 'database',
              },
            ],
          },
        }),
    };
  };

  try {
    const res = await locationApi.searchPlaces('Bishoftu', 4);
    assert.match(capturedUrl, /\/api\/locations\/search\?q=Bishoftu&limit=4$/);
    assert.equal(res.results.length, 1);
    assert.equal(res.results[0].label, 'Bishoftu');
    assert.equal(res.results[0].latitude, 8.7523);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('MapLibre worker URL resolves to synced public asset and satellite style supports raster imagery', () => {
  assert.equal(MAPLIBRE_WORKER_PATH, '/workers/maplibre-gl-worker.js');
  assert.equal(
    resolveMapLibreWorkerUrl('https://agricultural-market-place.vercel.app'),
    'https://agricultural-market-place.vercel.app/workers/maplibre-gl-worker.js'
  );

  const satStyle = createSatelliteStyle();
  assert.equal(satStyle.version, 8);
  assert.ok(satStyle.sources['esri-world-imagery']);
  assert.ok(satStyle.sources['esri-reference-labels']);
  assert.equal(satStyle.layers.length, 2);

  const resolvedSat = resolveMapStyle('satellite');
  assert.equal(typeof resolvedSat, 'object');
  assert.equal(isProductionTileWarningVisible('satellite'), false);

  const testsDir = path.dirname(fileURLToPath(import.meta.url));
  const frontendRoot = path.resolve(testsDir, '..', '..');
  const publicWorker = path.join(frontendRoot, 'public', 'workers', 'maplibre-gl-worker.js');
  const nodeWorker = path.join(
    frontendRoot,
    'node_modules',
    'maplibre-gl',
    'dist',
    'maplibre-gl-worker.mjs'
  );
  assert.ok(fs.existsSync(publicWorker), 'public/workers/maplibre-gl-worker.js must exist');
  assert.equal(
    fs.readFileSync(publicWorker).equals(fs.readFileSync(nodeWorker)),
    true,
    'public MapLibre worker must match installed maplibre-gl dist worker'
  );

  const mapInnerSrc = fs.readFileSync(
    path.join(frontendRoot, 'src', 'components', 'map', 'LocationMapInner.tsx'),
    'utf8'
  );
  assert.match(mapInnerSrc, /setWorkerUrl\(workerUrl\)/);
  assert.match(mapInnerSrc, /\{ diff: false \}/);
});

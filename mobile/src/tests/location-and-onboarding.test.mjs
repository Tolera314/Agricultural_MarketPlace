import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  computeMapRegion,
  extractDistanceKm,
  geoJsonToMapCoordinates,
  haversineMeters,
  isValidCoordinate,
  shouldAcceptGpsFix,
} from '../utils/location.ts';
import {
  clearOfflineLocations,
  enqueueOfflineLocation,
  flushOfflineLocations,
  getQueuedLocationCount,
  MAX_OFFLINE_QUEUE_SIZE,
  setLocationQueueStorage,
} from '../services/locationQueue.ts';
import { ApiClientError, setAccessToken, setRefreshToken } from '../services/api.ts';
import { authApi } from '../services/authApi.ts';
import { locationApi } from '../services/locationApi.ts';
import { onboardingApi } from '../services/onboardingApi.ts';
import {
  disconnectSocket,
  getJoinedRoomCount,
  joinTrackingRoom,
  leaveTrackingRoom,
} from '../services/socketClient.ts';
import { __getLastMockSocket } from 'socket.io-client';
import { homeRouteForRole } from '../app/index.tsx';
import {
  buildGoogleAuthUrl,
  consumePendingGoogleAuth,
  consumePendingGoogleLink,
  describeGoogleAuthError,
  resolvePostGoogleRoute,
  stashPendingGoogleLink,
} from '../services/googleRedirect.ts';
import { MAX_AVATAR_BYTES, validateAvatarAsset } from '../app/shared/account-settings.tsx';
import { KpiTile, VerificationBanner } from '../components/dashboard.tsx';
import { LocationStatusBadge } from '../components/map/LocationStatusBadge.tsx';
import { LiveTrackingMap } from '../components/map/LiveTrackingMap.tsx';
import { LocationMap } from '../components/map/LocationMap.tsx';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('Geospatial coordinate checks, Haversine distance, and GPS accuracy/jitter filtering', () => {
  assert.equal(isValidCoordinate(9.032, 38.746), true);
  assert.equal(isValidCoordinate(0, 0), false);
  assert.equal(isValidCoordinate(95, 38.746), false);
  assert.equal(isValidCoordinate(Number.NaN, 38.746), false);

  const dist = haversineMeters({ latitude: 9.0, longitude: 38.74 }, { latitude: 9.01, longitude: 38.74 });
  assert.ok(dist > 1000 && dist < 1200, `Expected ~1.1km, got ${dist}`);

  const baseFix = { latitude: 9.032, longitude: 38.746, recordedAtMs: 100_000 };

  assert.deepEqual(
    shouldAcceptGpsFix({ latitude: 9.032, longitude: 38.746 }, { lastFix: baseFix, nowMs: 101_000, accuracyMeters: 150, maxAccuracyMeters: 50 }),
    { accepted: false, reason: 'LOW_ACCURACY' }
  );

  // Within min interval -> throttled
  assert.deepEqual(
    shouldAcceptGpsFix({ latitude: 9.035, longitude: 38.746 }, { lastFix: baseFix, nowMs: 102_000, accuracyMeters: 10, minIntervalMs: 5000 }),
    { accepted: false, reason: 'THROTTLED' }
  );

  // Elapsed > minIntervalMs but stationary movement < minMovementMeters and < 3x interval -> throttled
  assert.deepEqual(
    shouldAcceptGpsFix({ latitude: 9.03201, longitude: 38.746 }, { lastFix: baseFix, nowMs: 106_000, accuracyMeters: 10, minIntervalMs: 5000, minMovementMeters: 15 }),
    { accepted: false, reason: 'THROTTLED' }
  );

  // Significant movement after minIntervalMs -> accepted
  assert.deepEqual(
    shouldAcceptGpsFix({ latitude: 9.033, longitude: 38.746 }, { lastFix: baseFix, nowMs: 106_000, accuracyMeters: 10, minIntervalMs: 5000, minMovementMeters: 15 }),
    { accepted: true }
  );

  // Stationary heartbeat after >= 3x minIntervalMs -> accepted
  assert.deepEqual(
    shouldAcceptGpsFix({ latitude: 9.032, longitude: 38.746 }, { lastFix: baseFix, nowMs: 116_000, accuracyMeters: 10, minIntervalMs: 5000, minMovementMeters: 15 }),
    { accepted: true }
  );
});

test('extractDistanceKm, geoJsonToMapCoordinates, and computeMapRegion handle PostGIS shapes', () => {
  assert.equal(extractDistanceKm(4.25), 4.25);
  assert.equal(extractDistanceKm({ distanceKm: 12.7, distanceMeters: 12700 }), 12.7);
  assert.equal(extractDistanceKm(null), null);

  const pts = geoJsonToMapCoordinates({
    type: 'LineString',
    coordinates: [
      [38.74, 9.01],
      [38.76, 9.05],
      [0, 0],
    ],
  });
  assert.deepEqual(pts, [
    { latitude: 9.01, longitude: 38.74 },
    { latitude: 9.05, longitude: 38.76 },
  ]);

  const region = computeMapRegion(pts);
  assert.ok(Math.abs(region.latitude - 9.03) < 0.001);
  assert.ok(region.latitudeDelta >= 0.025);
});

test('Offline GPS queue bounds storage at MAX_OFFLINE_QUEUE_SIZE and flushes chronologically', async () => {
  const mem = new Map();
  setLocationQueueStorage({
    getItem: async (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: async (k, v) => {
      mem.set(k, v);
    },
    removeItem: async (k) => {
      mem.delete(k);
    },
  });

  await clearOfflineLocations();
  // Reject invalid GPS coordinates from queueing
  const invalidCount = await enqueueOfflineLocation({
    latitude: 0,
    longitude: 0,
    recordedAt: '2026-12-18T10:00:00.000Z',
  });
  assert.equal(invalidCount, 0);

  // Enqueue out-of-order fixes
  await enqueueOfflineLocation({ latitude: 9.03, longitude: 38.75, recordedAt: '2026-12-18T10:02:00.000Z' });
  await enqueueOfflineLocation({ latitude: 9.01, longitude: 38.74, recordedAt: '2026-12-18T10:00:00.000Z' });

  const uploaded = [];
  const res = await flushOfflineLocations(async (chunk) => {
    uploaded.push(...chunk);
    return chunk.length;
  });
  assert.equal(res.synced, 2);
  assert.equal(res.remaining, 0);
  assert.equal(uploaded[0].latitude, 9.01);
  assert.equal(uploaded[1].latitude, 9.03);
  assert.equal(await getQueuedLocationCount(), 0);

  // Verify queue upper cap
  for (let i = 0; i < MAX_OFFLINE_QUEUE_SIZE + 5; i += 1) {
    await enqueueOfflineLocation({
      latitude: 9.0 + i * 0.0001,
      longitude: 38.74,
      recordedAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
    });
  }
  assert.equal(await getQueuedLocationCount(), MAX_OFFLINE_QUEUE_SIZE);
  await clearOfflineLocations();
});

test('Shared backend contracts: locationApi, onboardingApi, and authApi send expected headers and payloads', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];

  setAccessToken('jwt-token');
  globalThis.fetch = async (url, init) => {
    requests.push({
      url: String(url),
      method: init?.method || 'GET',
      headers: init?.headers || {},
      body: init?.body,
    });
    if (String(url).endsWith('/api/auth/google')) {
      return jsonResponse(409, {
        success: false,
        requiresLinkVerification: true,
        email: 'user@agrimarket.et',
        message: 'Enter password to link Google account.',
      });
    }
    return jsonResponse(200, { success: true, data: {} });
  };

  try {
    await locationApi.nearbyFarmers({ latitude: 9.03, longitude: 38.74, radiusKm: 10 });
    await locationApi.calculateRoute(9.01, 38.72, 9.05, 38.76);
    await onboardingApi.selectRole('FARMER');
    await authApi.updateProfile({ fullName: 'Abebe Farmer' });
    await authApi.changePassword({ currentPassword: 'OldPass1!', newPassword: 'NewPass2!' });

    assert.equal(requests[0].headers['X-Client-Platform'], 'mobile');
    assert.match(requests[0].url, /\/api\/locations\/farmers\/nearby\?lat=9\.03&lng=38\.74&radiusKm=10$/);
    assert.match(requests[1].url, /\/api\/locations\/route\?originLat=9\.01&originLng=38\.72&destLat=9\.05&destLng=38\.76$/);
    assert.equal(requests[2].method, 'POST');
    assert.equal(requests[3].method, 'PUT');
    assert.match(requests[3].url, /\/api\/auth\/profile$/);
    assert.equal(requests[4].method, 'PUT');
    assert.match(requests[4].url, /\/api\/auth\/password$/);

    await assert.rejects(
      () => authApi.googleAuth('google-id-token'),
      (err) =>
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.code === 'REQUIRES_LINK_VERIFICATION' &&
        err.email === 'user@agrimarket.et'
    );
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
  }
});

test('homeRouteForRole enforces onboarding guard and routes submitted/completed users directly to dashboards', () => {
  assert.equal(homeRouteForRole('BUYER', 'PENDING_ROLE'), '/(onboarding)/select-role');
  assert.equal(homeRouteForRole('FARMER', 'IN_PROGRESS'), '/(onboarding)/farmer-kyc');
  assert.equal(homeRouteForRole('DELIVERY_WORKER', 'IN_PROGRESS'), '/(onboarding)/worker-kyc');
  assert.equal(homeRouteForRole('BUYER', 'IN_PROGRESS'), '/(buyer)/home');
  assert.equal(homeRouteForRole('FARMER', 'PENDING_VERIFICATION'), '/(farmer)/dashboard');
  assert.equal(homeRouteForRole('DELIVERY_WORKER', 'PENDING_VERIFICATION'), '/(driver)/dashboard');
  assert.equal(homeRouteForRole('FARMER', 'REJECTED'), '/(farmer)/dashboard');
  assert.equal(homeRouteForRole('FARMER', 'COMPLETED'), '/(farmer)/dashboard');
  assert.equal(homeRouteForRole('BUYER', 'COMPLETED'), '/(buyer)/home');
  assert.equal(homeRouteForRole('DELIVERY_WORKER', 'COMPLETED'), '/(driver)/dashboard');
});

test('VerificationBanner and KpiTile render role dashboard verification alerts and metrics cleanly', () => {
  const pendingHtml = renderToStaticMarkup(
    React.createElement(VerificationBanner, {
      status: 'PENDING',
      justSubmitted: true,
      onPress: () => {},
    })
  );
  assert.match(pendingHtml, /KYC Submitted — Pending Review/);

  const verifiedHtml = renderToStaticMarkup(
    React.createElement(VerificationBanner, {
      status: 'VERIFIED',
      justSubmitted: false,
      onPress: () => {},
    })
  );
  assert.equal(verifiedHtml, '');

  const tileHtml = renderToStaticMarkup(
    React.createElement(KpiTile, {
      label: 'Today Earnings',
      value: 'ETB 2,400',
      icon: 'cash',
    })
  );
  assert.match(tileHtml, /Today Earnings/);
  assert.match(tileHtml, /2,400/);
});

test('LocationStatusBadge and LiveTrackingMap render live telemetry and honest ETA states', () => {
  const badgeHtml = renderToStaticMarkup(
    React.createElement(LocationStatusBadge, {
      freshness: 'LIVE',
      accuracyMeters: 14,
      queuedCount: 2,
      backgroundActive: false,
    })
  );
  assert.match(badgeHtml, /Live GPS/);
  assert.match(badgeHtml, /±14m/);
  assert.match(badgeHtml, /2 queued/);

  const noEtaHtml = renderToStaticMarkup(
    React.createElement(LiveTrackingMap, {
      initialSnapshot: {
        orderId: 'ord-1',
        orderStatus: 'IN_TRANSIT',
        deliveryStatus: 'EN_ROUTE',
        trackingActive: true,
        courier: { name: 'Haile Driver', vehicleType: 'MOTORCYCLE', vehiclePlate: '3-9821 AA' },
        pickup: { latitude: 9.01, longitude: 38.73 },
        dropoff: { latitude: 9.05, longitude: 38.77 },
        workerLocation: { latitude: 9.03, longitude: 38.75, accuracy: 12, freshnessStatus: 'LIVE' },
        distances: { workerToCustomer: { distanceKm: 3.4 } },
        route: { etaAvailable: false },
      },
    })
  );
  assert.match(noEtaHtml, /ETA unavailable/);
  assert.match(noEtaHtml, /3\.4 km straight-line/);
  assert.match(noEtaHtml, /Haile Driver/);

  const withEtaHtml = renderToStaticMarkup(
    React.createElement(LiveTrackingMap, {
      initialSnapshot: {
        orderId: 'ord-2',
        orderStatus: 'IN_TRANSIT',
        deliveryStatus: 'EN_ROUTE',
        trackingActive: true,
        distances: { workerToCustomer: 4.0 },
        route: { etaAvailable: true, roadDistanceKm: 5.2, estimatedDurationMinutes: 16 },
      },
    })
  );
  assert.match(withEtaHtml, /16 min \(5\.2 km road\)/);
  assert.match(withEtaHtml, /4\.0 km straight-line/);
});

test('socketClient authenticates JWT, auto-rejoins tracking rooms on reconnect, and refreshes expired tokens', async () => {
  const originalFetch = globalThis.fetch;
  let refreshCalled = 0;

  setAccessToken('jwt-initial');
  setRefreshToken('refresh-initial');

  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/api/auth/refresh')) {
      refreshCalled += 1;
      return jsonResponse(200, {
        success: true,
        data: { accessToken: 'jwt-refreshed', refreshToken: 'refresh-rotated' },
      });
    }
    return jsonResponse(200, { success: true });
  };

  try {
    const ack = await joinTrackingRoom({ deliveryId: 'del-99' });
    assert.equal(ack.ok, true);
    assert.equal(getJoinedRoomCount(), 1);

    const sock = __getLastMockSocket();
    assert.ok(sock);
    assert.equal(sock.auth.token, 'jwt-initial');
    assert.ok(sock.emitted.some((e) => e.ev === 'tracking:join' && e.payload.deliveryId === 'del-99'));

    // Simulate reconnect -> socketClient automatically re-joins active room(s)
    sock.emitted.length = 0;
    await sock.trigger('connect');
    assert.ok(sock.emitted.some((e) => e.ev === 'tracking:join' && e.payload.deliveryId === 'del-99'));

    // Simulate TOKEN_EXPIRED handshake error -> socketClient refreshes JWT and updates socket.auth.token
    await sock.trigger('connect_error', new Error('TOKEN_EXPIRED'));
    assert.equal(refreshCalled, 1);
    assert.equal(sock.auth.token, 'jwt-refreshed');

    leaveTrackingRoom({ deliveryId: 'del-99' });
    assert.equal(getJoinedRoomCount(), 0);
    assert.ok(sock.emitted.some((e) => e.ev === 'tracking:leave' && e.payload.deliveryId === 'del-99'));
  } finally {
    disconnectSocket();
    globalThis.fetch = originalFetch;
    setAccessToken(null);
    setRefreshToken(null);
  }
});

test('validateAvatarAsset rejects oversized/invalid images and authApi.uploadAvatar sends "avatar" FormData field', async () => {
  assert.match(String(validateAvatarAsset({ fileSize: MAX_AVATAR_BYTES + 1, mimeType: 'image/jpeg' })), /3 MB/);
  assert.match(String(validateAvatarAsset({ fileSize: 500_000, mimeType: 'application/pdf' })), /JPEG, PNG, or WebP/);
  assert.equal(validateAvatarAsset({ fileSize: 500_000, mimeType: 'image/webp' }), null);

  const originalFetch = globalThis.fetch;
  let uploadedBody = null;
  let uploadedUrl = '';

  setAccessToken('jwt-user');
  globalThis.fetch = async (url, init) => {
    uploadedUrl = String(url);
    uploadedBody = init?.body;
    return jsonResponse(200, { success: true, data: { avatarUrl: 'https://cdn.example/avatar.jpg' } });
  };

  try {
    await authApi.uploadAvatar({ uri: 'file:///tmp/photo.jpg', name: 'photo.jpg', type: 'image/jpeg' });
    assert.match(uploadedUrl, /\/api\/auth\/profile\/avatar$/);
    assert.ok(uploadedBody instanceof FormData);
    assert.ok(uploadedBody.has('avatar'));
  } finally {
    globalThis.fetch = originalFetch;
    setAccessToken(null);
  }
});

test('Google OAuth native redirect state, single-use link stash, and safe BUYER redirect routing preserve onboarding guards', async () => {
  const authUrl = await buildGoogleAuthUrl('signin', '/(buyer)/checkout');
  const parsed = new URL(authUrl);
  assert.equal(parsed.origin + parsed.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(parsed.searchParams.get('response_type'), 'code');
  assert.equal(parsed.searchParams.get('prompt'), 'select_account');

  const pending = consumePendingGoogleAuth();
  assert.ok(pending);
  assert.equal(pending.mode, 'signin');
  assert.equal(pending.redirect, '/(buyer)/checkout');
  assert.equal(consumePendingGoogleAuth(), null);

  const statePayload = JSON.parse(pending.state);
  assert.ok(typeof statePayload.n === 'string' && statePayload.n.length > 0);
  assert.equal(statePayload.r, 'agrimarket:///auth/google');

  stashPendingGoogleLink({
    credential: 'mock-id-token',
    redirectUri: 'https://api.agrimarket.et/api/auth/google/mobile-callback',
    email: 'buyer@agrimarket.et',
    message: 'Enter password to link account.',
  });
  const link = consumePendingGoogleLink();
  assert.equal(link?.credential, 'mock-id-token');
  assert.equal(link?.email, 'buyer@agrimarket.et');
  assert.equal(consumePendingGoogleLink(), null);

  assert.equal(
    resolvePostGoogleRoute({ role: 'BUYER', onboardingStatus: 'COMPLETED' }, '/(buyer)/checkout'),
    '/(buyer)/checkout'
  );
  assert.equal(
    resolvePostGoogleRoute({ role: 'BUYER', onboardingStatus: 'PENDING_ROLE' }, '/(buyer)/checkout'),
    '/(onboarding)/select-role'
  );
  assert.equal(
    resolvePostGoogleRoute({ role: 'BUYER', onboardingStatus: 'COMPLETED' }, '//evil.example'),
    '/(buyer)/home'
  );
  assert.equal(
    resolvePostGoogleRoute({ role: 'BUYER', onboardingStatus: 'COMPLETED' }, 'https://evil.example'),
    '/(buyer)/home'
  );
  assert.equal(
    resolvePostGoogleRoute({ role: 'FARMER', onboardingStatus: 'COMPLETED' }, '/(buyer)/checkout'),
    '/(farmer)/dashboard'
  );
  assert.match(describeGoogleAuthError('redirect_uri_mismatch'), /EXPO_PUBLIC_GOOGLE_REDIRECT_URI/);
});

test('Mobile LocationMap supports Street and Satellite (hybrid) layer views', async () => {
  const streetHtml = renderToStaticMarkup(
    React.createElement(LocationMap, {
      markers: [{ id: 'm1', latitude: 9.032, longitude: 38.746, title: 'Farm', role: 'FARMER' }],
    })
  );
  assert.match(streetHtml, /Street/);
  assert.match(streetHtml, /Satellite/);
  assert.match(streetHtml, /data-map-type="standard"/);

  const satelliteHtml = renderToStaticMarkup(
    React.createElement(LocationMap, {
      defaultMapMode: 'satellite',
      markers: [{ id: 'm1', latitude: 9.032, longitude: 38.746, title: 'Farm', role: 'FARMER' }],
    })
  );
  assert.match(satelliteHtml, /data-map-type="hybrid"/);

  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const mapDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'components', 'map');
  const locationMapSrc = fs.readFileSync(path.join(mapDir, 'LocationMap.tsx'), 'utf8');
  const webMapsShimSrc = fs.readFileSync(path.join(mapDir, 'NativeMapsModule.web.ts'), 'utf8');
  assert.equal(locationMapSrc.includes("from 'react-native-maps'"), false);
  assert.match(locationMapSrc, /from '\.\/NativeMapsModule'/);
  assert.equal(webMapsShimSrc.includes('react-native-maps'), false);
});

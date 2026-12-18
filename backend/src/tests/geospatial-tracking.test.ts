import '../config/env.js';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import app from '../app.js';
import prisma from '../config/prisma.js';
import { initSocketServer, shutdownSocketServer } from '../socket.js';
import { dispatchOrder } from '../services/dispatch.service.js';
import { locationService } from '../services/location.service.js';
import { resolveOrsEndpoint } from '../services/routing.service.js';
import { cacheService } from '../config/redis.js';
import { getJwtSecret } from '../middleware/requireAuth.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}${detail ? `\n     Detail: ${detail}` : ''}`);
    failed++;
  }
}

function makeToken(userId: string, role: string, tokenVersion = 1): string {
  return jwt.sign({ sub: userId, role, tokenVersion }, getJwtSecret(), { expiresIn: '2h' });
}

async function makeRequest(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: any
): Promise<{ status: number; body: any }> {
  const addr = server.address() as any;
  const url = `http://127.0.0.1:${addr.port}${path}`;
  const reqHeaders: Record<string, string> = { ...headers };
  let rawBody: string | undefined;
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    rawBody = JSON.stringify(body);
  }
  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    ...(rawBody !== undefined ? { body: rawBody } : {}),
  });
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}

function connectSocket(
  port: number,
  token?: string
): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ioClient(`http://127.0.0.1:${port}`, {
      ...(token ? { auth: { token } } : {}),
      transports: ['websocket'],
      reconnection: false,
      timeout: 5000,
    });
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('SOCKET_CONNECT_TIMEOUT'));
    }, 5500);
    client.on('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.on('connect_error', (err) => {
      clearTimeout(timer);
      client.disconnect();
      reject(err);
    });
  });
}

async function cleanupSyntheticGeoUsers() {
  const oldUsers = await prisma.user.findMany({
    where: { email: { startsWith: 'geo.', endsWith: '@agrimarket.test' } },
    select: { id: true },
  });
  const ids = oldUsers.map((u) => u.id);
  if (ids.length === 0) return;

  await prisma.cashReconciliation.deleteMany({ where: { workerId: { in: ids } } }).catch(() => undefined);
  await prisma.deliveryOffer.deleteMany({ where: { workerId: { in: ids } } }).catch(() => undefined);
  await prisma.deliveryJob.deleteMany({ where: { assignedWorker: { in: ids } } }).catch(() => undefined);
  await prisma.order.deleteMany({ where: { buyerId: { in: ids } } }).catch(() => undefined);
  await prisma.productListing.deleteMany({ where: { farmerId: { in: ids } } }).catch(() => undefined);
  await prisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => undefined);
}

async function runTests() {
  console.log('\n🌍 Starting Enterprise Geolocation, PostGIS, Routing & Socket.IO E2E Tests...\n');
  await cleanupSyntheticGeoUsers();

  const suffix = crypto.randomBytes(3).toString('hex');
  const passHash = '$2a$12$e8YjT3O/tZ8lM5B1T5x8g.8m9PzW6f9g3VqM5v1K.9q';

  // Ensure a category exists for test listings
  const category = await prisma.category.upsert({
    where: { slug: 'vegetables' },
    update: {},
    create: { name: 'Vegetables', slug: 'vegetables' },
  });

  // Hermetically isolated Ethiopian geospatial test zone (away from Addis Ababa & seeded regional hubs)
  const FARM_NEAR = { lat: 10.600, lng: 40.600 };         // Test collection center (~0.73 km from buyer)
  const FARM_MID = { lat: 10.493, lng: 40.600 };          // ~12.16 km south of buyer (outside 5km, inside 15km)
  const BUYER_LOC = { lat: 10.603, lng: 40.606 };         // Buyer destination
  const WORKER_ACTIVE_LOC = { lat: 10.668, lng: 40.600 }; // ~7.52 km north of FARM_NEAR (triggers 5km -> 10km expansion)
  const WORKER_STALE_LOC = { lat: 10.601, lng: 40.601 };  // ~0.16 km away BUT 35 min stale!

  // 1. Setup Farmer 1 (Near: Test Hub 10.600, 40.600)
  const farmerNear = await prisma.user.create({
    data: {
      fullName: `Geo Near Farmer ${suffix}`,
      phone: `+251901${suffix}`,
      email: `geo.farmer.near.${suffix}@agrimarket.test`,
      passwordHash: passHash,
      role: 'FARMER',
      isVerified: true,
      isActive: true,
      farmerProfile: {
        create: {
          farmName: `Bole Organic Hydro Farm ${suffix}`,
          verificationStatus: 'VERIFIED',
          farmLatitude: FARM_NEAR.lat,
          farmLongitude: FARM_NEAR.lng,
          region: 'Amhara',
          woreda: 'Kemise Test Zone',
        },
      },
    },
    include: { farmerProfile: true },
  });

  const listingNear = await prisma.productListing.create({
    data: {
      farmerId: farmerNear.id,
      farmerProfileId: farmerNear.farmerProfile!.id,
      categoryId: category.id,
      name: `Geo Test Tomatoes ${suffix}`,
      pricePerUnit: 45,
      unit: 'kg',
      stockQuantity: 100,
      status: 'ACTIVE',
      pickupLatitude: FARM_NEAR.lat,
      pickupLongitude: FARM_NEAR.lng,
    },
  });

  // 2. Setup Farmer 2 (Farther: ~12.2 km south at 10.493, 40.600)
  const farmerMid = await prisma.user.create({
    data: {
      fullName: `Geo Mid Farmer ${suffix}`,
      phone: `+251902${suffix}`,
      email: `geo.farmer.mid.${suffix}@agrimarket.test`,
      passwordHash: passHash,
      role: 'FARMER',
      isVerified: true,
      isActive: true,
      farmerProfile: {
        create: {
          farmName: `Akaki Kalim Farm ${suffix}`,
          verificationStatus: 'VERIFIED',
          farmLatitude: FARM_MID.lat,
          farmLongitude: FARM_MID.lng,
          region: 'Amhara',
          woreda: 'South Test Sector',
        },
      },
    },
  });

  // 3. Setup Buyers (authorized & unauthorized)
  const buyerUser = await prisma.user.create({
    data: {
      fullName: `Geo Buyer A ${suffix}`,
      phone: `+251903${suffix}`,
      email: `geo.buyer.a.${suffix}@agrimarket.test`,
      passwordHash: passHash,
      role: 'BUYER',
      isVerified: true,
      isActive: true,
      buyerProfile: {
        create: {
          preferredDeliveryAddress: 'Kemise Hub, Ethiopia',
          preferredLatitude: BUYER_LOC.lat,
          preferredLongitude: BUYER_LOC.lng,
        },
      },
    },
  });

  const buyerOther = await prisma.user.create({
    data: {
      fullName: `Geo Buyer B ${suffix}`,
      phone: `+251904${suffix}`,
      email: `geo.buyer.b.${suffix}@agrimarket.test`,
      passwordHash: passHash,
      role: 'BUYER',
      isVerified: true,
      isActive: true,
    },
  });

  // 4. Setup Workers:
  //   - workerActive: ~7.52 km away (triggers radius expansion from 5km -> 10km in test)
  //   - workerStale: ~0.16 km away BUT stale timestamp (35 mins ago -> MUST be excluded!)
  const workerActive = await prisma.user.create({
    data: {
      fullName: `Geo Courier Active ${suffix}`,
      phone: `+251905${suffix}`,
      email: `geo.worker.active.${suffix}@agrimarket.test`,
      passwordHash: passHash,
      role: 'DELIVERY_WORKER',
      isVerified: true,
      isActive: true,
      deliveryProfile: {
        create: {
          verificationStatus: 'VERIFIED',
          availability: 'ONLINE',
          activeJobCount: 0,
          vehicleType: 'PICKUP_TRUCK',
          vehicleCapacityKg: 350,
          locationConsentGranted: true,
          lastLatitude: WORKER_ACTIVE_LOC.lat,
          lastLongitude: WORKER_ACTIVE_LOC.lng,
          lastAccuracy: 12,
          lastLocationAt: new Date(),
        },
      },
    },
  });

  const workerStale = await prisma.user.create({
    data: {
      fullName: `Geo Courier Stale ${suffix}`,
      phone: `+251906${suffix}`,
      email: `geo.worker.stale.${suffix}@agrimarket.test`,
      passwordHash: passHash,
      role: 'DELIVERY_WORKER',
      isVerified: true,
      isActive: true,
      deliveryProfile: {
        create: {
          verificationStatus: 'VERIFIED',
          availability: 'ONLINE',
          activeJobCount: 0,
          vehicleType: 'MOTORCYCLE',
          vehicleCapacityKg: 100,
          locationConsentGranted: true,
          lastLatitude: WORKER_STALE_LOC.lat,
          lastLongitude: WORKER_STALE_LOC.lng,
          lastAccuracy: 15,
          lastLocationAt: new Date(Date.now() - 35 * 60 * 1000), // 35 minutes old (stale!)
        },
      },
    },
  });

  // 5. Setup Admin
  const adminUser = await prisma.user.create({
    data: {
      fullName: `Geo Ops Admin ${suffix}`,
      phone: `+251907${suffix}`,
      email: `geo.admin.${suffix}@agrimarket.test`,
      passwordHash: passHash,
      role: 'ADMIN',
      isVerified: true,
      isActive: true,
    },
  });

  const buyerToken = makeToken(buyerUser.id, 'BUYER');
  const buyerOtherToken = makeToken(buyerOther.id, 'BUYER');
  const farmerToken = makeToken(farmerNear.id, 'FARMER');
  const workerToken = makeToken(workerActive.id, 'DELIVERY_WORKER');
  const staleWorkerToken = makeToken(workerStale.id, 'DELIVERY_WORKER');
  const adminToken = makeToken(adminUser.id, 'ADMIN');

  // Create HTTP + Socket.IO test server
  const server = http.createServer(app);
  await initSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port as number;

  // Mock OSRM & OpenRouteService HTTP server for deterministic routing adapter verification
  const mockOsrmServer = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url?.startsWith('/openrouteservice/v2/directions/driving-car/geojson')) {
      res.end(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'LineString',
                coordinates: [
                  [WORKER_ACTIVE_LOC.lng, WORKER_ACTIVE_LOC.lat],
                  [40.603, 10.635],
                  [BUYER_LOC.lng, BUYER_LOC.lat],
                ],
              },
              properties: {
                summary: { distance: 10200, duration: 1500 },
              },
            },
          ],
        })
      );
      return;
    }

    if (req.url?.startsWith('/route/v1/driving/')) {
      res.end(
        JSON.stringify({
          code: 'Ok',
          routes: [
            {
              distance: 9450,
              duration: 1320,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [WORKER_ACTIVE_LOC.lng, WORKER_ACTIVE_LOC.lat],
                  [FARM_NEAR.lng, FARM_NEAR.lat],
                  [BUYER_LOC.lng, BUYER_LOC.lat],
                ],
              },
            },
          ],
        })
      );
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: `Unexpected mock route path: ${req.url}` }));
  });
  await new Promise<void>((resolve) => mockOsrmServer.listen(0, '127.0.0.1', resolve));
  const mockOsrmPort = (mockOsrmServer.address() as any).port as number;

  // Evict deterministic test cache keys so rapid back-to-back runs against Upstash stay fresh
  await Promise.all([
    cacheService.del(`geo:farmers:${BUYER_LOC.lat.toFixed(3)}:${BUYER_LOC.lng.toFixed(3)}:5:30:false`),
    cacheService.del(`geo:farmers:${BUYER_LOC.lat.toFixed(3)}:${BUYER_LOC.lng.toFixed(3)}:15:30:false`),
    cacheService.del(`geo:route:osrm:${WORKER_ACTIVE_LOC.lat.toFixed(4)},${WORKER_ACTIVE_LOC.lng.toFixed(4)}->${BUYER_LOC.lat.toFixed(4)},${BUYER_LOC.lng.toFixed(4)}`),
    cacheService.del(`geo:route:openrouteservice:${WORKER_ACTIVE_LOC.lat.toFixed(4)},${WORKER_ACTIVE_LOC.lng.toFixed(4)}->${BUYER_LOC.lat.toFixed(4)},${BUYER_LOC.lng.toFixed(4)}`),
  ]);

  const createdOrderIds: string[] = [];
  let createdJobId = '';

  try {
    // ── A. Coordinate & Accuracy Validation ─────────────────────────
    {
      const unauth = await makeRequest(server, 'POST', '/api/locations/update', {}, { latitude: FARM_NEAR.lat, longitude: FARM_NEAR.lng });
      assert(unauth.status === 401, 'A1. Unauthenticated /api/locations/update rejected with 401');

      const missing = await makeRequest(server, 'POST', '/api/locations/update', { Authorization: `Bearer ${workerToken}` }, {});
      assert(missing.status === 400 && missing.body?.error?.code === 'INVALID_COORDINATES', 'A2. Rejects missing coordinates');

      const outOfRange = await makeRequest(
        server,
        'POST',
        '/api/locations/update',
        { Authorization: `Bearer ${workerToken}` },
        { latitude: 95, longitude: FARM_NEAR.lng }
      );
      assert(outOfRange.status === 400 && outOfRange.body?.error?.code === 'LATITUDE_OUT_OF_RANGE', 'A3. Rejects invalid latitude > 90');

      const badAccuracy = await makeRequest(
        server,
        'POST',
        '/api/locations/update',
        { Authorization: `Bearer ${workerToken}` },
        { latitude: WORKER_ACTIVE_LOC.lat, longitude: WORKER_ACTIVE_LOC.lng, accuracy: 850, strictAccuracy: true }
      );
      assert(badAccuracy.status === 400 && badAccuracy.body?.error?.code === 'ACCURACY_TOO_LOW', 'A4. Rejects worker fix exceeding LOCATION_MAX_ACCURACY_METERS');

      const valid = await makeRequest(
        server,
        'POST',
        '/api/locations/update',
        { Authorization: `Bearer ${workerToken}` },
        { latitude: WORKER_ACTIVE_LOC.lat, longitude: WORKER_ACTIVE_LOC.lng, accuracy: 14, heading: 180, speed: 6.5 }
      );
      assert(valid.status === 200 && valid.body?.data?.freshness === 'LIVE', 'A5. Accepts valid worker GPS telemetry & marks LIVE freshness');
    }

    // ── B. Registered vs Live Location Separation ────────────────────
    {
      // Farmer shares live browser location far away (e.g. visiting Bahir Dar 11.59, 37.39)
      const res = await makeRequest(
        server,
        'POST',
        '/api/locations/update',
        { Authorization: `Bearer ${farmerToken}` },
        { latitude: 11.59, longitude: 37.39, accuracy: 25 }
      );
      assert(res.status === 200, 'B1. Farmer updates live device GPS successfully');

      const meRes = await makeRequest(server, 'GET', '/api/locations/me', { Authorization: `Bearer ${farmerToken}` });
      const regFarmLat = meRes.body?.data?.registered?.farmer?.farmLatitude;
      const liveLat = meRes.body?.data?.liveDevice?.latestLocation?.latitude;
      assert(
        meRes.status === 200 && Math.abs(regFarmLat - FARM_NEAR.lat) < 0.001 && Math.abs(liveLat - 11.59) < 0.001,
        `B2. Permanent farm coordinates (${FARM_NEAR.lat}) stay preserved separately from live device GPS (11.59)`,
        JSON.stringify({ regFarmLat, liveLat })
      );
    }

    // ── C. PostGIS Radius Searches & Radius Boundary ─────────────────
    {
      const unauthNearby = await makeRequest(server, 'GET', `/api/locations/farmers/nearby?lat=${BUYER_LOC.lat}&lng=${BUYER_LOC.lng}&radiusKm=5`);
      assert(unauthNearby.status === 401, 'C1. Unauthenticated /farmers/nearby rejected with 401');

      const r5 = await makeRequest(
        server,
        'GET',
        `/api/locations/farmers/nearby?lat=${BUYER_LOC.lat}&lng=${BUYER_LOC.lng}&radiusKm=5`,
        { Authorization: `Bearer ${buyerToken}` }
      );
      const ids5 = (r5.body?.data?.farmers || []).map((f: any) => f.farmerId);
      assert(
        r5.status === 200 && ids5.includes(farmerNear.id) && !ids5.includes(farmerMid.id),
        'C2. PostGIS ST_DWithin 5km finds near farmer & excludes 12km farmer',
        JSON.stringify(ids5)
      );

      const r15 = await makeRequest(
        server,
        'GET',
        `/api/locations/farmers/nearby?lat=${BUYER_LOC.lat}&lng=${BUYER_LOC.lng}&radiusKm=15`,
        { Authorization: `Bearer ${buyerToken}` }
      );
      const list15 = r15.body?.data?.farmers || [];
      const nearIdx = list15.findIndex((f: any) => f.farmerId === farmerNear.id);
      const midIdx = list15.findIndex((f: any) => f.farmerId === farmerMid.id);
      assert(
        r15.status === 200 && nearIdx !== -1 && midIdx !== -1 && nearIdx < midIdx,
        'C3. Expanded 15km query returns both farmers sorted by straight-line proximity ASC',
        JSON.stringify({ nearIdx, midIdx })
      );
    }

    // ── D. Worker Proximity, Expanding Radius, Stale Exclusion & Admin RBAC ─
    {
      const buyerAttempt = await makeRequest(
        server,
        'GET',
        `/api/locations/workers/nearby?lat=${FARM_NEAR.lat}&lng=${FARM_NEAR.lng}`,
        { Authorization: `Bearer ${buyerToken}` }
      );
      assert(buyerAttempt.status === 403, 'D1. Rejects BUYER from admin worker proximity search (403)');

      const expandRes = await makeRequest(
        server,
        'GET',
        `/api/locations/workers/nearby?lat=${FARM_NEAR.lat}&lng=${FARM_NEAR.lng}&radiusKm=5&expand=true`,
        { Authorization: `Bearer ${adminToken}` }
      );
      const foundWorkerIds = (expandRes.body?.data?.workers || []).map((w: any) => w.userId);
      assert(
        expandRes.status === 200 &&
          expandRes.body?.data?.expanded === true &&
          foundWorkerIds.includes(workerActive.id) &&
          !foundWorkerIds.includes(workerStale.id),
        'D2. Expanding radius (5km->10km) locates ~7.5km active worker & excludes 35min stale worker',
        JSON.stringify({ expanded: expandRes.body?.data?.expanded, foundWorkerIds })
      );

      const fleetRes = await makeRequest(server, 'GET', '/api/locations/admin/fleet', { Authorization: `Bearer ${adminToken}` });
      assert(
        fleetRes.status === 200 && Array.isArray(fleetRes.body?.data?.workers),
        'D3. Admin retrieves operational fleet monitoring overview'
      );
    }

    // ── E. Distance Calculation & Routing Fallback vs Active OSRM ────
    {
      const distRes = await makeRequest(
        server,
        'GET',
        `/api/locations/distance?farmerId=${farmerNear.id}&workerId=${workerActive.id}&customerLat=${BUYER_LOC.lat}&customerLng=${BUYER_LOC.lng}`,
        { Authorization: `Bearer ${buyerToken}` }
      );
      assert(
        distRes.status === 200 &&
          distRes.body?.data?.farmerToCustomer?.distanceType === 'STRAIGHT_LINE' &&
          distRes.body?.data?.workerToFarmer?.distanceKm > 5,
        'E1. Calculates farmer->customer & worker->farmer straight-line PostGIS distances'
      );

      const prevProvider = process.env.ROUTING_PROVIDER;
      const prevUrl = process.env.ROUTING_API_URL;
      const prevApiKey = process.env.ROUTING_API_KEY;
      process.env.ROUTING_PROVIDER = 'none';
      process.env.ROUTING_API_URL = '';

      const fallbackRoute = await makeRequest(
        server,
        'GET',
        `/api/locations/route?originLat=${FARM_NEAR.lat}&originLng=${FARM_NEAR.lng}&destLat=${BUYER_LOC.lat}&destLng=${BUYER_LOC.lng}`,
        { Authorization: `Bearer ${buyerToken}` }
      );
      assert(
        fallbackRoute.status === 200 &&
          fallbackRoute.body?.data?.etaAvailable === false &&
          fallbackRoute.body?.data?.roadDistanceKm === null &&
          fallbackRoute.body?.data?.straightLineDistanceKm > 0,
        'E2. Routing outage/unconfigured returns etaAvailable: false without inventing fake ETA'
      );

      process.env.ROUTING_PROVIDER = 'osrm';
      process.env.ROUTING_API_URL = `http://127.0.0.1:${mockOsrmPort}`;

      const liveRoute = await makeRequest(
        server,
        'GET',
        `/api/locations/route?originLat=${WORKER_ACTIVE_LOC.lat}&originLng=${WORKER_ACTIVE_LOC.lng}&destLat=${BUYER_LOC.lat}&destLng=${BUYER_LOC.lng}`,
        { Authorization: `Bearer ${buyerToken}` }
      );
      assert(
        liveRoute.status === 200 &&
          liveRoute.body?.data?.etaAvailable === true &&
          liveRoute.body?.data?.roadDistanceKm === 9.45 &&
          liveRoute.body?.data?.estimatedDurationMinutes === 22 &&
          liveRoute.body?.data?.geometry?.coordinates?.length === 3,
        'E3. OSRM routing adapter returns road distance, duration ETA, and GeoJSON geometry',
        JSON.stringify(liveRoute.body?.data)
      );

      assert(
        resolveOrsEndpoint('https://api.openrouteservice.org') ===
          'https://api.openrouteservice.org/v2/directions/driving-car/geojson' &&
          resolveOrsEndpoint('https://api.heigit.org/openrouteservice/v2/directions') ===
            'https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson',
        'E4a. ORS endpoint resolver handles both root hosts and /v2/directions URLs without duplication'
      );

      process.env.ROUTING_PROVIDER = 'openrouteservice';
      process.env.ROUTING_API_URL = `http://127.0.0.1:${mockOsrmPort}/openrouteservice/v2/directions`;
      process.env.ROUTING_API_KEY = 'test-ors-key';

      const orsRoute = await makeRequest(
        server,
        'GET',
        `/api/locations/route?originLat=${WORKER_ACTIVE_LOC.lat}&originLng=${WORKER_ACTIVE_LOC.lng}&destLat=${BUYER_LOC.lat}&destLng=${BUYER_LOC.lng}`,
        { Authorization: `Bearer ${buyerToken}` }
      );
      assert(
        orsRoute.status === 200 &&
          orsRoute.body?.data?.etaAvailable === true &&
          orsRoute.body?.data?.provider === 'openrouteservice' &&
          orsRoute.body?.data?.roadDistanceKm === 10.2 &&
          orsRoute.body?.data?.estimatedDurationMinutes === 25,
        'E4b. OpenRouteService adapter routes via /v2/directions base URL cleanly',
        JSON.stringify(orsRoute.body?.data)
      );

      process.env.ROUTING_PROVIDER = prevProvider ?? 'osrm';
      process.env.ROUTING_API_URL = prevUrl ?? '';
      if (prevApiKey !== undefined) process.env.ROUTING_API_KEY = prevApiKey;
      else delete process.env.ROUTING_API_KEY;
    }

    // ── E5. Forward Place-Name Search (/api/locations/search) ───────
    {
      const unauthSearch = await makeRequest(server, 'GET', '/api/locations/search?q=Kemise');
      assert(unauthSearch.status === 401, 'E5a. Rejects unauthenticated place search with 401');

      const shortSearch = await makeRequest(server, 'GET', '/api/locations/search?q=a', {
        Authorization: `Bearer ${buyerToken}`,
      });
      assert(shortSearch.status === 400, 'E5b. Rejects query shorter than 2 characters with 400');

      const tempCity = await prisma.city.create({
        data: {
          name: `Kemise GeoHub ${suffix}`,
          regionName: 'Amhara',
          latitude: 10.7167,
          longitude: 39.8667,
          isActive: true,
        },
      });
      const prevGeocoding = process.env.GEOCODING_PROVIDER;
      process.env.GEOCODING_PROVIDER = 'none';
      try {
        const searchRes = await makeRequest(
          server,
          'GET',
          `/api/locations/search?q=${encodeURIComponent(`Kemise GeoHub ${suffix}`)}&limit=5`,
          { Authorization: `Bearer ${buyerToken}` }
        );
        const hits = searchRes.body?.data?.results || [];
        assert(
          searchRes.status === 200 &&
            hits.some(
              (h: any) =>
                h.source === 'database' &&
                Math.abs(h.latitude - 10.7167) < 0.001 &&
                Math.abs(h.longitude - 39.8667) < 0.001
            ),
          'E5c. Place search resolves registered Ethiopian hubs into coordinates without manual lat/lng typing',
          JSON.stringify(hits)
        );
      } finally {
        if (prevGeocoding !== undefined) process.env.GEOCODING_PROVIDER = prevGeocoding;
        else delete process.env.GEOCODING_PROVIDER;
        await cacheService.del(`geo:place-search:et:kemise geohub ${suffix}:5`).catch(() => undefined);
        await prisma.city.delete({ where: { id: tempCity.id } }).catch(() => undefined);
      }
    }

    // ── F. Full E2E: Order -> Dispatch -> Accept -> Socket Live Track -> Complete ─
    {
      const order = await prisma.order.create({
        data: {
          buyerId: buyerUser.id,
          tradeType: 'LOCAL',
          status: 'CONFIRMED',
          deliveryAddress: 'Kemise Hub, Ethiopia',
          deliveryLatitude: BUYER_LOC.lat,
          deliveryLongitude: BUYER_LOC.lng,
          productSubtotal: 450,
          deliveryFee: 85,
          totalAmount: 535,
          paymentMethod: 'CASH_ON_DELIVERY',
          paymentStatus: 'PENDING',
          deliveryOtp: '123456',
          items: {
            create: {
              listingId: listingNear.id,
              listingSnapshot: { name: listingNear.name, unit: 'kg', price: 45 },
              quantity: 10,
              agreedUnitPrice: 45,
              subtotal: 450,
            },
          },
        },
      });
      createdOrderIds.push(order.id);

      const dispatchRes = await dispatchOrder(order.id, { broadcastRadiusKm: 5 });
      createdJobId = dispatchRes.jobId;
      assert(
        dispatchRes.candidates.some((c) => c.workerId === workerActive.id) &&
          !dispatchRes.candidates.some((c) => c.workerId === workerStale.id),
        'F1. Dispatch automatically expands PostGIS radius & excludes stale worker',
        JSON.stringify(dispatchRes.candidates.map((c) => c.workerId))
      );

      // Worker accepts offer
      const offer = await prisma.deliveryOffer.findFirst({
        where: { jobId: createdJobId, workerId: workerActive.id },
      });
      assert(Boolean(offer), 'F1b. DeliveryOffer created for active courier after radius expansion');
      if (!offer) {
        throw new Error('Aborting F2-F12: expected DeliveryOffer was not created.');
      }
      const acceptRes = await makeRequest(
        server,
        'POST',
        `/api/worker/offers/${offer.id}/accept`,
        { Authorization: `Bearer ${workerToken}` }
      );
      assert(acceptRes.status === 200, 'F2. Eligible courier accepts broadcasted delivery offer');

      // Socket.IO auth & room isolation tests
      let unauthFailed = false;
      try {
        await connectSocket(port);
      } catch {
        unauthFailed = true;
      }
      assert(unauthFailed, 'F3. Socket.IO rejects unauthenticated handshake connection');

      const buyerSock = await connectSocket(port, buyerToken);
      const otherSock = await connectSocket(port, buyerOtherToken);
      const workerSock = await connectSocket(port, workerToken);
      const staleSock = await connectSocket(port, staleWorkerToken);

      try {
        // Other buyer attempts unauthorized join -> must be denied!
        const deniedJoin = await new Promise<any>((resolve) =>
          otherSock.emit('tracking:join', { deliveryId: createdJobId }, resolve)
        );
        assert(
          deniedJoin?.ok === false && deniedJoin?.code === 'TRACKING_FORBIDDEN',
          'F4. Socket.IO blocks unauthorized buyer from joining another user’s tracking room'
        );

        // Authorized buyer joins room
        const allowedJoin = await new Promise<any>((resolve) =>
          buyerSock.emit('tracking:join', { deliveryId: createdJobId }, resolve)
        );
        assert(
          allowedJoin?.ok === true && allowedJoin?.trackingActive === true,
          'F5. Authorized buyer joins delivery tracking room and receives snapshot'
        );

        // Unauthorized worker tries emitting location for createdJobId
        const spoofAck = await new Promise<any>((resolve) =>
          staleSock.emit(
            'worker:location',
            { deliveryJobId: createdJobId, latitude: 10.602, longitude: 40.604, accuracy: 10 },
            resolve
          )
        );
        assert(
          spoofAck?.ok === false && spoofAck?.code === 'DELIVERY_NOT_ASSIGNED',
          'F6. Prevents another worker from updating location on an unassigned job'
        );

        // Assigned worker streams live movement -> buyer receives it, otherSock does NOT
        let receivedByBuyer: any = null;
        let leakedToOther = false;

        const locationPromise = new Promise<void>((resolve) => {
          buyerSock.on('tracking:location', (loc) => {
            receivedByBuyer = loc;
            resolve();
          });
          setTimeout(resolve, 2500);
        });
        otherSock.on('tracking:location', () => {
          leakedToOther = true;
        });

        // Two sequential worker positions (moved > 30m to guarantee breadcrumb write)
        await new Promise<any>((resolve) =>
          workerSock.emit(
            'worker:location',
            { deliveryJobId: createdJobId, latitude: 10.613, longitude: 40.600, accuracy: 12, heading: 175, speed: 9 },
            resolve
          )
        );
        await locationPromise;

        assert(
          Boolean(receivedByBuyer) && Math.abs(receivedByBuyer.latitude - 10.613) < 0.001 && !leakedToOther,
          'F7. Authorized buyer receives real-time Socket.IO location update with zero room leakage',
          JSON.stringify({ receivedByBuyer, leakedToOther })
        );

        // Unauthorized REST check on delivery tracking & history
        const otherRest = await makeRequest(
          server,
          'GET',
          `/api/deliveries/${createdJobId}/tracking`,
          { Authorization: `Bearer ${buyerOtherToken}` }
        );
        assert(otherRest.status === 403, 'F8. REST /api/deliveries/:id/tracking rejects non-participant with 403');

        // Authorized breadcrumb history check
        const historyRes = await makeRequest(
          server,
          'GET',
          `/api/deliveries/${createdJobId}/tracking/history`,
          { Authorization: `Bearer ${buyerToken}` }
        );
        assert(
          historyRes.status === 200 && Array.isArray(historyRes.body?.data?.history) && historyRes.body.data.history.length >= 1,
          'F9. Authorized buyer inspects delivery-scoped GPS breadcrumb history'
        );

        // Offline batch replay verification
        const batchRes = await makeRequest(
          server,
          'POST',
          '/api/locations/batch',
          { Authorization: `Bearer ${workerToken}` },
          {
            updates: [
              {
                latitude: 10.609,
                longitude: 40.601,
                accuracy: 15,
                recordedAt: new Date(Date.now() - 45_000).toISOString(),
                deliveryJobId: createdJobId,
              },
              {
                latitude: 10.605,
                longitude: 40.603,
                accuracy: 12,
                recordedAt: new Date(Date.now() - 15_000).toISOString(),
                deliveryJobId: createdJobId,
              },
            ],
          }
        );
        assert(
          batchRes.status === 200 && batchRes.body?.data?.accepted === 2,
          'F10. Offline batch recovery ingests queued GPS fixes chronologically'
        );

        await makeRequest(server, 'PATCH', `/api/worker/deliveries/${createdJobId}/status`, { Authorization: `Bearer ${workerToken}` }, { status: 'HEADING_TO_PICKUP' });
        await makeRequest(server, 'PATCH', `/api/worker/deliveries/${createdJobId}/status`, { Authorization: `Bearer ${workerToken}` }, { status: 'PICKED_UP' });
        await makeRequest(server, 'PATCH', `/api/worker/deliveries/${createdJobId}/status`, { Authorization: `Bearer ${workerToken}` }, { status: 'EN_ROUTE' });

        // Complete delivery lifecycle -> must emit tracking:stopped and stop exposing live GPS
        const stoppedPromise = new Promise<any>((resolve) => {
          buyerSock.once('tracking:stopped', resolve);
          setTimeout(() => resolve(null), 6000);
        });

        const deliverRes = await makeRequest(
          server,
          'PATCH',
          `/api/worker/deliveries/${createdJobId}/status`,
          { Authorization: `Bearer ${workerToken}` },
          { status: 'DELIVERED', proofOfDeliveryCode: '123456' }
        );
        const stoppedEvent = await stoppedPromise;

        assert(
          deliverRes.status === 200 && Boolean(stoppedEvent) && stoppedEvent.trackingActive === false,
          'F11. Completing delivery triggers tracking:stopped room cleanup event',
          JSON.stringify({ status: deliverRes.status, stoppedEvent })
        );

        const afterComplete = await makeRequest(
          server,
          'GET',
          `/api/deliveries/${createdJobId}/tracking`,
          { Authorization: `Bearer ${buyerToken}` }
        );
        assert(
          afterComplete.status === 200 &&
            afterComplete.body?.data?.trackingStopped === true &&
            afterComplete.body?.data?.workerLocation === null,
          'F12. Completed delivery disables active tracking & stops exposing courier live GPS to customer'
        );
      } finally {
        buyerSock.disconnect();
        otherSock.disconnect();
        workerSock.disconnect();
        staleSock.disconnect();
      }
    }

    // ── G. Breadcrumb Retention Purge Check ──────────────────────────
    {
      await prisma.deliveryLocationHistory.create({
        data: {
          deliveryJobId: createdJobId,
          deliveryWorkerId: workerActive.id,
          latitude: FARM_NEAR.lat,
          longitude: FARM_NEAR.lng,
          recordedAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000), // 45 days old
        },
      });
      const purged = await locationService.purgeExpiredHistory(30);
      assert(purged.deletedCount >= 1, 'G1. Retention policy prunes delivery breadcrumbs older than 30 days');
    }
  } finally {
    await shutdownSocketServer();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => mockOsrmServer.close(() => resolve()));

    // Clean synthetic test data neatly without leaving orphaned rows in Neon DB
    const testUserIds = [
      farmerNear.id,
      farmerMid.id,
      buyerUser.id,
      buyerOther.id,
      workerActive.id,
      workerStale.id,
      adminUser.id,
    ];
    if (createdOrderIds.length > 0) {
      await prisma.cashReconciliation.deleteMany({ where: { workerId: { in: testUserIds } } }).catch(() => undefined);
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } }).catch(() => undefined);
    }
    await prisma.productListing.deleteMany({ where: { id: listingNear.id } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: testUserIds } } }).catch(() => undefined);
    await cleanupSyntheticGeoUsers();
  }

  console.log(`\n📋 Geospatial & Live Tracking Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error('Geospatial E2E suite crashed:', err);
  process.exit(1);
});

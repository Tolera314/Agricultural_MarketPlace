# Enterprise Geolocation, PostGIS Spatial Intelligence & Real-Time Delivery Tracking

**Project:** AgriMarket Ethiopia — Agricultural Marketplace, Smart Delivery & Inter-City Logistics Platform  
**Subsystem:** Centralized Geolocation, PostGIS Proximity Search, Road Routing, and Socket.IO Live Tracking  

---

## 1. Architecture Overview

The geospatial and live-tracking subsystem integrates directly into the existing modular Express + Prisma + Next.js platform rather than running as a separate service:

```mermaid
flowchart LR
  subgraph Client["Next.js Web Client (React 19 + MapLibre GL JS)"]
    GPS["useGeolocation / watchPosition"]
    OQ["offlineQueue.ts (GPS Batch Buffer)"]
    SOCKC["useLiveTracking / Socket.IO Client"]
    MAPS["components/map/* (LocationMap, LiveTrackingMap, Markers)"]
  end

  subgraph Backend["Node.js + Express v5 + HTTP Server"]
    REST["REST APIs (/api/location, /api/locations, /api/deliveries)"]
    SOCKS["Socket.IO Server (socket.ts + JWT Auth + Private Rooms)"]
    LOCSVC["LocationService (Throttling, Validation, Breadcrumbs)"]
    GEOSVC["GeospatialService (PostGIS ST_DWithin / ST_Distance)"]
    ROUTESVC["RoutingService (OSRM / OpenRouteService Adapter)"]
  end

  subgraph Data["PostgreSQL 18 + PostGIS 3.6 + Redis"]
    REDIS["Hybrid Redis Cache (Upstash REST + In-Memory Fallback + Optional TCP Redis Adapter)"]
    PG["PostgreSQL + PostGIS (geography(Point, 4326) + GiST Indexes + Trigger Sync)"]
  end

  GPS --> SOCKC
  GPS --> OQ
  OQ -->|"POST /api/locations/batch"| REST
  SOCKC <-->|"WSS JWT + delivery:job / delivery:shipment Rooms"| SOCKS
  MAPS --> REST
  MAPS --> SOCKC
  REST --> LOCSVC
  REST --> GEOSVC
  REST --> ROUTESVC
  SOCKS --> LOCSVC
  LOCSVC <--> REDIS
  LOCSVC --> PG
  GEOSVC <--> REDIS
  GEOSVC --> PG
  ROUTESVC <--> REDIS
```

### Core Separation Principles
1. **Permanent Registered Addresses vs. Live Device GPS:**  
   - Registered locations live in `farmer_profiles` (`farmLatitude`, `farmLongitude`, `farmLocation`), `buyer_profiles` (`preferredLatitude`, `preferredLongitude`, `preferredLocation`), and `buyer_addresses`.  
   - Ephemeral live device GPS is stored in `user_locations` (one latest row per user) and hot-cached in Redis (`geo:user:latest:<userId>`), never overwriting a farmer's registered pickup hub just because they opened the app away from the farm.
2. **Straight-Line Proximity vs. Road Distance & ETA:**  
   - `GeospatialService` computes WGS84 spheroidal distances via PostGIS `ST_DWithin` / `ST_Distance` on `geography(Point, 4326)` strictly for radius filtering and proximity ranking. Responses explicitly carry `distanceType: 'STRAIGHT_LINE'`.  
   - `RoutingService` queries configured `OSRM` or `OpenRouteService` endpoints for actual road driving distance (`roadDistanceKm`), route GeoJSON geometry, and ETA (`estimatedDurationMinutes`). If unconfigured or unreachable, it returns `etaAvailable: false, roadDistanceKm: null` — never fabricating ETAs from straight-line distances.
3. **Database & Cache Tiering:**  
   - Incoming live GPS fixes update Redis immediately, while PostgreSQL `user_locations` writes are throttled by movement delta (`LOCATION_MIN_MOVEMENT_METERS`, default 15m) and interval (`LOCATION_DB_PERSIST_MIN_INTERVAL_MS`, default 10s).  
   - `delivery_location_history` breadcrumbs are persisted **only** when a delivery worker has an active assigned `DeliveryJob` or `Shipment` and has moved `>= LOCATION_HISTORY_MIN_MOVEMENT_METERS` (default 25m), keeping historical tracking strictly scoped to deliveries.

---

## 2. Database Schema & PostGIS Spatial Indexing

Migration: `backend/prisma/migrations/20261215_enable_postgis_geospatial/migration.sql`  
Rollback reference: `backend/prisma/migrations/20261215_enable_postgis_geospatial/rollback.sql`

### Key Capabilities
- **PostGIS Extension:** `CREATE EXTENSION IF NOT EXISTS postgis;`
- **New Models:**
  - `UserLocation` (`user_locations`): `userId` (`@unique`), `latitude`, `longitude`, `location` (`geography(Point, 4326)`), `accuracy`, `altitude`, `heading`, `speed`, `source`, `consentGranted`, `isSharing`, `recordedAt`.
  - `DeliveryLocationHistory` (`delivery_location_history`): `deliveryJobId?`, `shipmentId?`, `deliveryWorkerId`, `latitude`, `longitude`, `location` (`geography(Point, 4326)`), `accuracy`, `heading`, `speed`, `recordedAt`.
- **Geography Columns & GiST Spatial Indexes (14 geography columns):**
  Added and backfilled on `user_locations`, `delivery_location_history`, `farmer_profiles`, `buyer_profiles`, `buyer_addresses`, `delivery_worker_profiles`, `cities`, `markets`, `delivery_zones`, `product_listings`, `orders`, `delivery_jobs` (`pickupLocation`, `dropoffLocation`), `user_location_records`, and `shipment_pickups`.
- **Automatic Database Trigger Sync:**  
  PostgreSQL `BEFORE INSERT OR UPDATE OF <lat, lng>` triggers using `safe_geog_point(lat, lng)` automatically synchronize Prisma `Float` writes into `geography(Point, 4326)` columns without application-layer drift.

---

## 3. REST & Socket.IO API Reference

### Location & Geospatial REST Endpoints (`/api/location` & `/api/locations`)
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/location/share` | Authenticated | Consent-explicit GPS share (`consentGranted: true`), writes audit log + `UserLocation`. |
| `POST` | `/api/locations/update` | Authenticated | Live GPS telemetry update with accuracy, timestamp, speed jump, and delivery checks. |
| `POST` | `/api/locations/batch` | Authenticated | Chronological replay of offline queued GPS fixes (`updates[]`, max 100). |
| `GET` | `/api/location/my-latest` | Authenticated | Returns latest live GPS + freshness (`LIVE`/`RECENT`/`STALE`/`UNAVAILABLE`). |
| `GET` | `/api/locations/me` | Authenticated | Returns separated `registered` addresses + `liveDevice` GPS + client telemetry config. |
| `PUT` | `/api/locations/registered` | `FARMER`, `BUYER` | Updates permanent registered farm or buyer preferred coordinates. |
| `DELETE` | `/api/location/my-history` | Authenticated | Revokes location consent, clears worker live GPS, and evicts Redis cache. |
| `GET` | `/api/locations/farmers/nearby` | Authenticated | PostGIS `ST_DWithin` farmer discovery within `radiusKm`, sorted nearest-first. |
| `GET` | `/api/locations/workers/nearby` | `ADMIN`, `SUPERADMIN` | PostGIS nearby available workers with optional radius expansion (`expand=true`). |
| `GET` | `/api/locations/users/nearby` | `ADMIN`, `SUPERADMIN` | Operational PostGIS proximity search over actively sharing users. |
| `GET` | `/api/locations/distance` | Authenticated | Straight-line `ST_Distance` between coordinate pairs or Farmer/Worker/Buyer. |
| `GET` | `/api/locations/route` | Authenticated | Road route distance, GeoJSON `LineString`, and ETA (or `etaAvailable: false`). |
| `GET` | `/api/locations/admin/fleet` | `ADMIN`, `SUPERADMIN` | Live operational fleet health, stale-GPS alerts, active jobs & shipments. |
| `GET` | `/api/location/admin/records` | `ADMIN`, `SUPERADMIN` | Paginated consent audit log (`UserLocationRecord`). |
| `DELETE` | `/api/location/admin/records/:id` | `ADMIN`, `SUPERADMIN` | Audited permanent deletion of a consent record. |

### Delivery Tracking Endpoints (`/api/deliveries`)
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/deliveries/:deliveryId/tracking` | Participant / Admin | Authorized live snapshot (pickup, dropoff, active courier GPS, route, distances, events). Hides courier live GPS after completion. |
| `GET` | `/api/deliveries/:deliveryId/tracking/history` | Participant / Admin | Paginated `DeliveryLocationHistory` breadcrumb trail scoped to that delivery. |
| `POST` | `/api/deliveries/:deliveryId/tracking/start` | `DELIVERY_WORKER`, Admin | Starts live tracking for assigned delivery and notifies Socket.IO rooms. |
| `POST` | `/api/deliveries/:deliveryId/tracking/stop` | `DELIVERY_WORKER`, Admin | Stops active tracking, emits `tracking:stopped`, and clears room subscribers. |

### Socket.IO Events & Room Security (`backend/src/socket.ts`)
- **Handshake Auth:** Verifies JWT from `auth.token`, `Authorization: Bearer ...`, or HttpOnly cookies (`accessToken`/`token`) against `User.isActive` and `User.tokenVersion`.
- **Client → Server:**
  - `tracking:join` (`{ deliveryId | orderId | shipmentId }`, ack) — DB verification of buyer, farmer product involvement, assigned worker, or admin; joins `delivery:job:<id>` / `delivery:shipment:<id>` and emits `tracking:snapshot`.
  - `tracking:leave` — leaves room cleanly.
  - `worker:location` (`{ latitude, longitude, accuracy, heading, speed, deliveryJobId?, shipmentId? }`, ack) — strictly binds `userId` to verified JWT identity, validates assignment, throttles DB writes, and broadcasts `tracking:location` **only** to authorized delivery rooms + `admin:fleet`.
  - `tracking:batch` — replays offline GPS fixes over WebSocket.
  - `admin:fleet:join` / `admin:fleet:leave` — restricted to `ADMIN` / `SUPERADMIN`.
- **Server → Client:**
  - `tracking:snapshot`, `tracking:location`, `tracking:status`, `tracking:stopped` (automatically emitted on `DELIVERED`, `FAILED`, `CANCELLED`, or explicit `/stop`, leaving room sockets cleanly).

---

## 4. Environment Configuration & Deployment Instructions

See root [`.env.example`](file:///d:/Final_Project/Agriculture_marketplace/.env.example) for the complete annotated template. Key runtime flags:
- **Database / PostGIS:** `POSTGIS_ENABLED=true`, `LOCATION_SRID=4326`. Run `cd backend && npx prisma migrate deploy` against PostgreSQL 18 + PostGIS 3.x.
- **Validation & Freshness:** `LOCATION_UPDATE_INTERVAL_MS=5000`, `LOCATION_MIN_MOVEMENT_METERS=15`, `LOCATION_MAX_ACCURACY_METERS=100`, `LOCATION_STALE_THRESHOLD_SECONDS=60`, `LOCATION_MAX_AGE_SECONDS=60`, `WORKER_LOCATION_MAX_AGE_SECONDS=300`, `LOCATION_HISTORY_RETENTION_DAYS=30`.
- **Search Radii:** `LOCATION_DEFAULT_SEARCH_RADIUS_KM=5`, `LOCATION_MAX_SEARCH_RADIUS_KM=20`, `WORKER_SEARCH_RADII_KM=5,10,20,35`.
- **Caching & Scaling:** `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` for serverless REST hot cache; optional `REDIS_URL` enables `@socket.io/redis-adapter` pub/sub across multiple backend instances.
- **Map Tiles & Road Routing:**
  - Frontend: set `NEXT_PUBLIC_MAP_STYLE_URL` in production to your configured vector tile provider (e.g., MapTiler, Protomaps, Stadia). Without it in production, `LocationMap` falls back safely to a local offline vector canvas without broken tile dependencies.
  - Backend: set `ROUTING_PROVIDER` (`osrm` | `openrouteservice` | `none`), `ROUTING_API_URL`, and `ROUTING_API_KEY` (for ORS). Leave `ROUTING_API_URL` unset if no hosted router is provisioned; endpoints will cleanly return `etaAvailable: false`.

### Retention Maintenance
Schedule `locationService.purgeExpiredHistory()` (e.g. daily cron or job invoking retention purge) to clean `delivery_location_history` records older than `LOCATION_HISTORY_RETENTION_DAYS`.

### Known Browser Limitation & Mobile Extensibility
Continuous GPS updates on the web client operate via `navigator.geolocation.watchPosition` while the browser tab remains open in the foreground (`LocationStatusIndicator` surfaces this explicitly). Native background tracking across locked screens requires a dedicated mobile background task wrapper (e.g., React Native `expo-location` task manager) feeding into the exact same `POST /api/locations/update`, `POST /api/locations/batch`, and Socket.IO `worker:location` contracts.

---

## 5. Final Implementation Report & Verification Matrix

### Deliverables Inventory

#### Documentation & Environment
- [docs/GEOLOCATION_AUDIT_REPORT.md](file:///d:/Final_Project/Agriculture_marketplace/docs/GEOLOCATION_AUDIT_REPORT.md) — Phase 0 repository audit, conflict analysis, security/performance findings, and architecture plan.
- [docs/GEOLOCATION_AND_TRACKING.md](file:///d:/Final_Project/Agriculture_marketplace/docs/GEOLOCATION_AND_TRACKING.md) — Subsystem architecture, schema/PostGIS reference, REST & Socket.IO API docs, deployment configuration, and verification matrix.
- [.env.example](file:///d:/Final_Project/Agriculture_marketplace/.env.example) — Annotated environment variables covering PostGIS, location validation/throttling, search radii, Redis pub/sub, MapLibre style URL, and OSRM/OpenRouteService routing.

#### Database & Migrations
- [backend/prisma/schema.prisma](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/schema.prisma) — Added `UserLocation`, `DeliveryLocationHistory`, PostGIS `geography(Point, 4326)` columns, and spatial/composite relations.
- [backend/prisma/migrations/20261215_enable_postgis_geospatial/migration.sql](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/migrations/20261215_enable_postgis_geospatial/migration.sql) — PostGIS 3.6 activation, `safe_geog_point`, `geography(Point, 4326)` columns, 14 trigger sync functions, data backfill, 15 GiST indexes, and 4 B-tree indexes.
- [backend/prisma/migrations/20261215_enable_postgis_geospatial/rollback.sql](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/migrations/20261215_enable_postgis_geospatial/rollback.sql) — Clean rollback SQL procedure.

#### Backend Services, Socket.IO & Controllers
- [backend/src/config/location.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/location.ts) & [backend/src/config/redis.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/redis.ts) — Environment-driven location/routing configuration and hybrid Upstash REST + in-memory cache service.
- [backend/src/services/location.service.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/location.service.ts) — Coordinate/accuracy/age/heading/speed validation, teleport anomaly audit logging, Redis hot cache, throttled DB persistence, offline batch replay, consent revocation, 30-day retention purge, and admin fleet health aggregation.
- [backend/src/services/geospatial.service.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/geospatial.service.ts) — Parameterized PostGIS `ST_DWithin` / `ST_Distance` proximity search, expanding worker radius allocation, and `POSTGIS_ENABLED=false` Haversine fallback.
- [backend/src/services/routing.service.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/routing.service.ts) — Independent `IRoutingProvider` adapter supporting `OSRM`, `OpenRouteService`, and `none` with Redis caching and honest `etaAvailable: false` fallback.
- [backend/src/socket.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/socket.ts) & [backend/src/index.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/index.ts) — Authenticated Socket.IO server (JWT + `tokenVersion` + `isActive`), optional `@socket.io/redis-adapter`, DB-verified room authorization, live broadcast, and completion cleanup (`tracking:stopped` + `socketsLeave`).
- [backend/src/controllers/delivery.controller.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/delivery.controller.ts), [backend/src/routes/delivery.routes.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/delivery.routes.ts), and [backend/src/app.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts) — Delivery tracking snapshot, paginated breadcrumb history, start/stop endpoints.
- [backend/src/controllers/location.controller.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/location.controller.ts) & [backend/src/routes/location.routes.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/location.routes.ts) — Centralized `/api/location/*` and `/api/locations/*` endpoints.
- Workflow integrations: [backend/src/services/dispatch.service.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/dispatch.service.ts), [backend/src/services/buyer.service.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts), [backend/src/services/logistics/policy.service.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/policy.service.ts), [backend/src/services/logistics/shipment.service.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/shipment.service.ts), [backend/src/controllers/buyer.controller.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/buyer.controller.ts), [backend/src/controllers/farmer.controller.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/farmer.controller.ts), [backend/src/controllers/worker.controller.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/worker.controller.ts), [backend/src/controllers/logistics.controller.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/logistics.controller.ts).
- Backend tests & deps: [backend/src/tests/geospatial-tracking.test.ts](file:///d:/Final_Project/Agriculture_marketplace/backend/src/tests/geospatial-tracking.test.ts), [backend/package.json](file:///d:/Final_Project/Agriculture_marketplace/backend/package.json), [backend/package-lock.json](file:///d:/Final_Project/Agriculture_marketplace/backend/package-lock.json).

#### Frontend GPS, MapLibre Components & Dashboards
- GPS & Socket hooks/API/config: [frontend/next.config.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/next.config.ts), [frontend/src/hooks/useGeolocation.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/hooks/useGeolocation.ts), [frontend/src/hooks/useLiveTracking.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/hooks/useLiveTracking.ts), [frontend/src/lib/locationApi.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/locationApi.ts), [frontend/src/lib/offlineQueue.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/offlineQueue.ts), [frontend/src/lib/farmerApi.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/farmerApi.ts).
- Reusable SSR-safe MapLibre library (`frontend/src/components/map/`): [mapConfig.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/mapConfig.ts), [MapContext.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/MapContext.ts), [BaseMapMarker.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/BaseMapMarker.tsx), [LocationMapInner.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/LocationMapInner.tsx), [LocationMap.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/LocationMap.tsx), [UserLocationMarker.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/UserLocationMarker.tsx), [FarmerMapMarker.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/FarmerMapMarker.tsx), [DeliveryWorkerMarker.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/DeliveryWorkerMarker.tsx), [CustomerLocationMarker.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/CustomerLocationMarker.tsx), [DeliveryRoute.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/DeliveryRoute.tsx), [RadiusCircle.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/RadiusCircle.tsx), [LiveTrackingMap.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/LiveTrackingMap.tsx), [LocationPermission.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/LocationPermission.tsx), [LocationStatusIndicator.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/LocationStatusIndicator.tsx), [DistanceInformation.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/DistanceInformation.tsx), [index.ts](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/index.ts).
- Fixed consent/admin modals & dashboards: [LocationShareWidget.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/location/LocationShareWidget.tsx), [LocationConsentModal.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/location/LocationConsentModal.tsx), [AdminLocationViewModal.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/location/AdminLocationViewModal.tsx), [FarmerOnboardingForm.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/onboarding/FarmerOnboardingForm.tsx), [ActiveDeliverySection.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/worker/ActiveDeliverySection.tsx), [dashboard/buyer/page.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/buyer/page.tsx), [dashboard/farmer/profile/page.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/farmer/profile/page.tsx), [dashboard/farmer/deliveries/page.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/farmer/deliveries/page.tsx), [dashboard/worker/page.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/worker/page.tsx), [dashboard/admin/locations/page.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/admin/locations/page.tsx), [dashboard/superadmin/markets/page.tsx](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/superadmin/markets/page.tsx).
- Frontend tests & config: [frontend/src/tests/geolocation-tracking.test.mjs](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/tests/geolocation-tracking.test.mjs), [tsx-register.mjs](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/tests/tsx-register.mjs), [tsx-hooks.mjs](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/tests/tsx-hooks.mjs), [frontend/package.json](file:///d:/Final_Project/Agriculture_marketplace/frontend/package.json), [frontend/package-lock.json](file:///d:/Final_Project/Agriculture_marketplace/frontend/package-lock.json), [frontend/tsconfig.json](file:///d:/Final_Project/Agriculture_marketplace/frontend/tsconfig.json) (`"jsx": "preserve"` set by `next build`).

### Executed Verification Summary

| Suite / Command | Outcome | Notes |
| :--- | :--- | :--- |
| `backend` `npx prisma migrate deploy` | Passed (`0`) | Applied `20261215_enable_postgis_geospatial` against Neon PostgreSQL 18 + PostGIS 3.6 (`BypassSandbox: true`). |
| `backend` `npm run build` | Passed (`0`) | `prisma generate && tsc` clean with zero errors. |
| `backend` `npm run test:geospatial` | **32 passed, 0 failed** | Live PostGIS queries, coordinate validation, admin RBAC, mock OSRM & OpenRouteService `/v2/directions` adapters, routing unavailable fallback, Socket.IO auth/room isolation/live broadcast/completion cleanup, offline batch replay, and 30-day retention purge (`BypassSandbox: true`). |
| `backend` `npm run test:delivery` | **18 passed, 0 failed** | Delivery dispatch, acceptance, status lifecycle, OTP, and completion tests (`BypassSandbox: true`). |
| `backend` `npm run test:location` | **8 passed, 0 failed** | Location consent share, revocation, and admin consent inspection (`BypassSandbox: true`). |
| `backend` `npm run test:buyer` | **14 passed, 0 failed** | PostGIS `getNearbyFarmers`, buyer live/preferred location fallback, product ranking, manual fallback, checkout, order lifecycle, and RBAC (`BypassSandbox: true`). |
| `backend` `npm run test:routes` | **40 passed, 0 failed** | Route protection, RBAC, JWT tampering/revocation, and session security (`BypassSandbox: true`). |
| `backend` `npm run test:corridor` | **11 passed, 0 failed** | Ran in offline sandbox; unified Haversine/corridor unit assertions passed while DB lookups fell back cleanly on unreachable host. |
| `backend` `npm run test:logistics` | **34 passed, 0 failed** | Ran in offline sandbox; unified Haversine/logistics unit assertions passed while DB policy queries logged unreachable host fallback. |
| Live `.env` integration check | Passed (`0`) | Verified live PostGIS `3.6 USE_GEOS=1 USE_PROJ=1 USE_STATS=1`, live Upstash Redis `upstash_rest` `PING`, and live OpenRouteService `driving-car/geojson` route geometry (`38` points, `1.85 km` road vs `0.74 km` straight-line, `3 min` ETA) (`BypassSandbox: true`). |
| `frontend` `npx tsc --noEmit` | Passed (`0`) | Full strict TypeScript compilation clean. |
| `frontend` `npm test` | **7 passed, 0 failed** | MapLibre SSR safety, geodetic circle geometry, Haversine delta, UI permission/status/distance components, and offline GPS batch queue replay. |
| `frontend` `npm run build` | Passed (`0`) | Next.js production build compiled `58/58` routes and inlined `NEXT_PUBLIC_MAP_STYLE_URL`; `eslint` binary is not installed in `frontend/package.json` so Next skipped built-in lint step. |

### Implementation Status Classification
- **Fully Implemented:** PostGIS schema/triggers/GiST indexes; single canonical backend Haversine math + centralized `LocationService`, `GeospatialService`, and `RoutingService` (with OSRM/OpenRouteService endpoint normalization & honest unavailable-ETA fallback); Socket.IO server & client live tracking hooks with JWT + DB room guards + automatic stop cleanup; offline GPS batch buffering; SSR-safe MapLibre component suite + `useGeolocation()` consolidation across dashboards/forms; Farmer/Buyer/Worker/Admin dashboard integrations; backend & frontend automated tests; live `.env` Upstash Redis, PostGIS, OpenRouteService, and MapTiler integration.
- **Optional Scaling Setting:** Multi-instance Socket.IO horizontal pub/sub via `@socket.io/redis-adapter` activates automatically when TCP `REDIS_URL` is configured across multiple backend instances (Upstash REST cache already handles shared hot-cache state out of the box).
- **Known Limitations & Design Notes:**
  1. **Web Background GPS Tracking:** Browsers pause `watchPosition` when tabs are backgrounded or locked (`LocationStatusIndicator` surfaces this notice); continuous background tracking requires a mobile client wrapper (e.g., React Native).
  2. **Automated Retention Execution:** `locationService.purgeExpiredHistory()` is implemented and tested, and requires an external scheduler/cron invocation in production.
  3. **Public Unauthenticated Product Browse:** Unauthenticated product search (`buyer.service.ts` `searchProducts`) retains JS distance annotation over filtered active listings, while `/api/locations/farmers/nearby` and `buyer.service.ts` `getNearbyFarmers` execute spatial `ST_DWithin` / `ST_Distance` directly in PostGIS.
  4. **Pre-existing Uninstalled ESLint:** `frontend/package.json` does not include `eslint`, so `next build` skipped lint checks during production bundling.

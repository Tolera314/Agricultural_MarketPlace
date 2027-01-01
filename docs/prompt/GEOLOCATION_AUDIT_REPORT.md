# Phase 0 Repository Audit Report: Geolocation, Geospatial Intelligence & Real-Time Delivery Tracking

**Date:** 2026-12-15  
**Workspace:** `d:\Final_Project\Agriculture_marketplace`  
**Audit Coverage:** Database schema & migrations, live PostgreSQL & Redis capabilities, backend modules, order-to-delivery workflows, frontend dashboards & components, security/privacy, and automated tests.

---

## 1. Current Architecture Summary

- **Backend:** Express v5 (`express@5.2.1`) + TypeScript (`Node ESM`) running from `backend/src/index.ts` (directly calling `app.listen(PORT)` without an exported `http.Server`). ORM is Prisma v7 (`@prisma/adapter-pg` + `pg` pool) connected to Neon PostgreSQL `18.7`.
- **Frontend:** Next.js `16.2.4` + React `19` + Tailwind CSS v4 (`@tailwindcss/postcss`) in `frontend/`. Authentication uses an in-memory 15-minute Access JWT (`memoryAccessToken`) paired with an HttpOnly `agrimarket_refresh` cookie and `agrimarket_session` SSR hint.
- **Authoritative Platform Roles (`Role` enum in `schema.prisma`):**
  `FARMER`, `BUYER`, `DELIVERY_WORKER`, `ADMIN`, `SUPERADMIN` (`TRANSPORT_PROVIDER` was previously consolidated into `DELIVERY_WORKER` via migration `20261204_remove_transport_provider_role`).
- **Cache Infrastructure:** Zero Redis imports exist in application code today; `.env` already provides live **`UPSTASH_REDIS_REST_URL`** and **`UPSTASH_REDIS_REST_TOKEN`** (verified returning `200 {"result":"PONG"}`). No TCP `REDIS_URL` is set yet for distributed pub/sub.
- **Real-Time & Mapping Packages:** Neither `socket.io` / `socket.io-client` nor `maplibre-gl` is installed yet.
- **Testing Framework:** Custom TypeScript ESM integration scripts under `backend/src/tests/*.test.ts` executed via `node --loader ts-node/esm`. Zero automated frontend tests exist.

---

## 2. Existing Location-Related Implementation

### Database & Spatial Readiness
- Live PostgreSQL `18.7` has **`postgis` `3.6.4` available** (`installed_version: null` prior to Phase 1).
- Currently **0 migrations enable PostGIS**, **0 `geography(Point, 4326)` / `geometry` columns exist**, and **0 GiST indexes exist**. All coordinates are plain `Float` pairs with standard B-tree indexes.
- Existing spatial/location tables & columns:
  - `FarmerProfile`: `farmLatitude`, `farmLongitude`, `marketId`, `region`, `woreda`
  - `BuyerProfile`: `preferredDeliveryAddress`, `preferredLatitude`, `preferredLongitude`
  - `BuyerAddress`: `streetAddress`, `city`, `subcity`, `latitude`, `longitude`, `isDefault`, `deliveryNotes`
  - `DeliveryWorkerProfile`: `lastLatitude`, `lastLongitude`, `lastAccuracy`, `lastLocationAt`, `locationConsentGranted`, `locationConsentAt`, `deliveryZoneId`, `operatingCities`, `availability`
  - `ProductListing`: `pickupLatitude`, `pickupLongitude`, `intercityEligible`
  - `City`, `Market`, `DeliveryZone`: `latitude`, `longitude`, `serviceRadiusKm`/`radiusKm`, `boundaryGeoJson`
  - `Order`, `DeliveryJob`, `DeliveryEvent`, `Shipment`, `ShipmentPickup`, `ShipmentEvent`: pickup/dropoff/event `latitude` & `longitude`
  - `UserLocationRecord`: explicit consent audit history (`consentGranted`, `consentPurpose`, `consentVersion`, `ipAddress`, `userAgent`, `capturedAt`, `isRevoked`, `revokedAt`)

### Backend Location Endpoints (`backend/src/routes/location.routes.ts` & `controllers/location.controller.ts`)
- `POST /api/location/share`: Validates `consentGranted === true`, lat/lng range, optional accuracy/altitude/heading/speed; inserts `UserLocationRecord` and (only when `DELIVERY_WORKER`) updates `DeliveryWorkerProfile`.
- `GET /api/location/my-latest`: Computes staleness against `WORKER_LOCATION_MAX_AGE_SECONDS` (default `300s`).
- `DELETE /api/location/my-history`: Revokes active `UserLocationRecord` rows and clears `DeliveryWorkerProfile` GPS fields.
- `GET /api/location/admin/records` & `DELETE /api/location/admin/records/:id`: RBAC `ADMIN | SUPERADMIN` audit log retrieval and hard purge with `AuditLog`.

### Frontend Location Modules
- `hooks/useGeolocation.ts`: Single-shot `getCurrentPosition` only (no `watchPosition` or offline telemetry queuing).
- `components/location/LocationShareWidget.tsx` + `LocationConsentModal.tsx`: Explicit consent capture UI mounted **only** in `/dashboard/worker` (`header` pill + Vehicle section).
- `components/location/AdminLocationViewModal.tsx` & `app/dashboard/admin/locations/page.tsx`: Table-only coordinate audit logs (no maps).
- Farmer onboarding, Buyer address modal, and SuperAdmin market form call `navigator.geolocation.getCurrentPosition` and/or public Nominatim directly with hardcoded coordinate fallbacks.

---

## 3. Existing Order-to-Delivery Workflow

1. **Discovery & Quote (`buyer.service.ts`):** `getNearbyFarmers` fetches all verified `FarmerProfile` rows and filters in JS via `haversineKm`; `searchProducts` fetches all active listings and computes distance in JS. `calculateCheckout` classifies orders into `LOCAL_DELIVERY`, `INTERCITY_BULK`, or `UNFULFILLABLE` (`fulfillment.service.ts`) using arterial highway lookup (`VERIFIED_HIGHWAY_DISTANCES`) or straight-line winding multipliers (`1.15x` / `1.25x`), and computes V1 fixed transport pricing (`pricing.service.ts`).
2. **Order Confirmation (`createBuyerOrder` & `payment.service.ts`):** Reserving stock atomically (`inventoryService`), COD orders enter `CONFIRMED` immediately; digital orders (`CHAPA`) confirm via webhook/return verify; high-value/heavy inter-city orders pass through `PENDING_APPROVAL` -> `AdminService.decideIntercityApproval`.
3. **Local Dispatch & Worker Lifecycle (`dispatch.service.ts` & `worker.controller.ts`):**
   - `dispatchOrder` sets `DeliveryJob` to `BROADCASTING`, queries `ONLINE` verified workers (`activeJobCount < 3`, capacity check), filters in JS within `25 km` radius and location age `<= 300s`, and creates `DeliveryOffer` rows (`300s` TTL). Multi-stop **Corridor Batching** (`getAvailableCorridorBatches` / `acceptCorridorBatch`) clusters nearby jobs in JS.
   - Worker accepts offer (`ASSIGNED`) -> transitions through `HEADING_TO_PICKUP -> PICKED_UP -> EN_ROUTE -> DELIVERED` (via 6-digit OTP verification + COD reconciliation) or `FAILED`/`CANCELLED`.
4. **Inter-City Freight Lifecycle (`shipment.service.ts`):** Claims shipment (`SCHEDULED -> PICKUP_IN_PROGRESS -> LOADING -> READY_FOR_DISPATCH -> IN_TRANSIT -> ARRIVED -> UNLOADING -> DELIVERED`), sequences pickups with nearest-neighbor Haversine TSP, verifies delivery via Buyer OTP + scale weight check.

---

## 4. Database Entities to Reuse (No Duplication)

- **`User` / `Role`**: Reuse existing identities and RBAC without creating duplicate user models.
- **`FarmerProfile` / `BuyerProfile` / `BuyerAddress` / `ProductListing`**: Retain permanent farm coordinates, buyer destinations, and produce pickup points; enrich with PostGIS `geography(Point, 4326)` + trigger sync + GiST indexes.
- **`City` / `Market` / `DeliveryZone`**: Retain hubs and service radii; add PostGIS `Point` columns/GiST indexes and reuse `serviceRadiusKm`/`radiusKm`.
- **`DeliveryWorkerProfile`**: Keep fleet capacity, availability, and live worker status synchronized with new centralized `UserLocation`.
- **`UserLocationRecord`**: Reuse exclusively as the **consent audit log** table rather than duplicating consent fields elsewhere.
- **`Order`, `DeliveryJob`, `DeliveryOffer`, `DeliveryEvent`, `Shipment`, `ShipmentPickup`, `ShipmentOrder`, `ShipmentEvent`**: Keep all existing enums and state machines intact; associate new `DeliveryLocationHistory` directly with `DeliveryJob` / `Shipment`.
- **`Notification` (`NotificationService`) & `AuditLog`**: Reuse for tracking notifications and privacy/admin audit trails.

---

## 5. Missing Functionality, Conflicts & Bugs Identified

### Architectural Gaps
1. **No PostGIS / Spatial Indexing:** All radius queries (`getNearbyFarmers`, `searchProducts`, `dispatchOrder`, `getAvailableCorridorBatches`, `resolveCityByCoordinatesOrName`) load full tables into Node memory and run Haversine loops.
2. **No Permanent-vs-Live Separation for All Roles (`UserLocation`):** Farmers and Buyers lack a normalized `UserLocation` table storing temporary device coordinates separately from permanent farm/delivery addresses; only `DeliveryWorkerProfile` has `lastLatitude/lastLongitude`.
3. **No Delivery-Scoped Route History (`DeliveryLocationHistory`):** Only discrete milestone snapshots exist on `DeliveryEvent` / `ShipmentEvent`; no continuous delivery breadcrumb history or retention policy exists.
4. **No Real-Time Socket.IO Infrastructure:** Customer & farmer tracking require manual reloads; worker apps do not stream GPS updates or receive real-time job offers/status pushes.
5. **No Redis Hot Caching:** `UPSTASH_REDIS_REST_URL` is configured in `.env` yet unused; high-frequency GPS updates would hit PostgreSQL directly if uncached.
6. **No Road Routing / ETA Provider:** `DeliveryJob` tracking and `farmer.controller.ts` return hardcoded static strings (e.g., `'30 mins'`, `'In transit'`) or fallback straight-line distance multipliers without configurable OSRM/OpenRouteService route geometry or graceful `"ETA unavailable"` handling.
7. **No Interactive Maps:** Zero MapLibre components exist across dashboards; worker `RouteCardVisual` renders a static fake SVG grid; external links send users out to `google.com/maps`.

### Existing Bugs & Conflicts Discovered
1. **Worker Location Split-Brain:** `POST /api/location/share` writes `UserLocationRecord` + `DeliveryWorkerProfile`, whereas `PATCH /api/worker/profile` and `shipmentService.updateMilestone` update `DeliveryWorkerProfile` without writing `UserLocation`, and `PATCH /api/worker/deliveries/:jobId/status` ignores `latitude/longitude` on worker profile sync.
2. **Local Buyer Tracking Blind Spot:** `GET /api/buyer/orders/:orderId/tracking` omits `DeliveryEvent` breadcrumbs, pickup/dropoff coordinates, road route/ETA, and active worker live GPS.
3. **Farmer Coordinate Updates Locked Out:** `PATCH /api/farmer/profile` and `PUT /api/farmer/products/:id` cannot update farm or pickup coordinates after onboarding.
4. **`LocationConsentModal` Bugs:** `Retry` button invokes `retry` directly without saving to server; `isDone` renders success even if server sync fails.
5. **Envelope Mismatch Bug (`AdminLocationViewModal.tsx:66`, `admin/locations/page.tsx:44`):** `locationApi.ts` already unwraps `parsed.data`, yet callers check `res?.data?.records` instead of supporting `res?.records ?? res?.data?.records`.
6. **Controller Field Typos:** `logistics.controller.ts:53-54,85` queries `City.region` instead of `regionName`; `farmer.controller.ts:1103` reads `deliveryProfile.capacityKg` instead of `vehicleCapacityKg`.
7. **Public Discovery Ignores User Geolocation:** Public landing/products/farmers pages hardcode Addis Ababa fallback coords instead of optional user GPS or destination selection.

---

## 6. Security & Performance Concerns

- **Privacy & PII Leakage:** Worker GPS must ONLY be visible to:
  - the worker themselves,
  - the purchasing buyer or participating farmer strictly while their `DeliveryJob` or `Shipment` is in an active delivery state (`ASSIGNED`, `HEADING_TO_PICKUP`, `PICKED_UP`, `EN_ROUTE`, or intercity `PICKUP_IN_PROGRESS`..`UNLOADING`), stopped immediately upon `DELIVERED` / `FAILED` / `CANCELLED`,
  - `ADMIN` / `SUPERADMIN` via RBAC-protected operational views.
- **Identity & Timestamp Spoofing:** GPS updates must derive identity strictly from verified JWT (`req.auth.sub` / `socket.data.user.sub`), validate ranges (`lat ∈ [-90, 90]`, `lng ∈ [-180, 180]`), accuracy bounds (`LOCATION_MAX_ACCURACY_METERS`), monotonic timestamps (`LOCATION_MAX_AGE_SECONDS`), impossible speed/teleport anomalies, and room membership in DB before joining `job:<id>` or `shipment:<id>` Socket.IO rooms.
- **Write Amplification:** Throttling GPS updates (5–10s interval, `10–20m` movement floor unless staleness threshold triggers refresh), writing transient coordinates to Upstash Redis hot cache first, and syncing DB `UserLocation` / sampled `DeliveryLocationHistory` protects PostgreSQL pools (`pg.Pool max: 4` on Neon).
- **Browser Lifecycle:** Web Geolocation (`watchPosition`) does not run reliably when browser tabs are minimized/suspended on mobile OSes; UI and docs must communicate this clearly and structure the telemetry payload identically for future React Native background location clients.

---

## 7. Required Changes & Phased Implementation Sequence

1. **Phase 1 — Database Foundation:** Enable `postgis`, add `UserLocation` & `DeliveryLocationHistory` models, add `geography(Point, 4326)` columns synced via `BEFORE INSERT OR UPDATE` triggers + GiST indexes across all coordinate tables, add missing relational indexes, create reversible Prisma + SQL migration.
2. **Phase 2 — Backend Location Module:** Centralized config (`env.ts` / `config/location.ts`), Redis cache client (`config/redis.ts` using Upstash REST with in-memory fallback + optional TCP `REDIS_URL`), unified `location.service.ts` (validation, accuracy/age/movement/speed sanity filtering, Redis hot store + PostgreSQL persistence, delivery history sampling & retention purge, offline batch upload endpoint, unified `/api/locations/*` + backward-compatible `/api/location/*` endpoints).
3. **Phase 3 — Geospatial Intelligence & Routing:** PostGIS `$queryRaw` `geospatial.service.ts` (`ST_DWithin`, `ST_Distance` on `geography(Point, 4326)` for nearby farmers/products/workers, expanding search radius helper, three-way distances) + independent `routing.service.ts` (configurable OSRM / OpenRouteService adapter with Redis caching and strict `etaAvailable: false` fallback).
4. **Phase 4 — Socket.IO Real-Time Tracking:** Convert `src/index.ts` cleanly to `http.createServer(app)`, initialize `socket.ts` with JWT + `tokenVersion` + `isActive` middleware, optional `@socket.io/redis-adapter` (when `REDIS_URL` is configured), authorized delivery rooms (`job:<id>`, `shipment:<id>`, `admin:fleet`), throttled `worker:location` ingestion, room leave/stop events on terminal delivery status.
5. **Phase 5 — Delivery Workflow & Actor Integration:** Wire `geospatial.service.ts` into `buyer.service.ts`, `dispatch.service.ts`, `logistics/policy.service.ts`; enhance `GET /api/buyer/orders/:orderId/tracking`, `farmer.controller.ts` farm/product coordinate updates & delivery tracking, `worker.controller.ts` tracking start/stop + batch route telemetry, `admin` live operational fleet tracking API, plus fix identified controller bugs.
6. **Phase 6 — Frontend GPS & Live Socket Client:** Upgrade `useGeolocation.ts` (watch mode, permissions API, stale timers, offline queue + movement filter), fix `LocationConsentModal.tsx` & `AdminLocationViewModal.tsx`, create Socket.IO tracking hook (`hooks/useLiveTracking.ts`) & updated API clients.
7. **Phase 7 — MapLibre GL JS Map Library:** Install `maplibre-gl` + `socket.io-client`; build reusable SSR-safe components (`LocationMap`, `UserLocationMarker`, `FarmerMapMarker`, `DeliveryWorkerMarker`, `CustomerLocationMarker`, `DeliveryRoute`, `RadiusCircle`, `LiveTrackingMap`, `LocationPermission`, `LocationStatusIndicator`, `DistanceInformation`) with configurable `NEXT_PUBLIC_MAP_STYLE_URL` & graceful theme/offline fallback.
8. **Phase 8 — Role Dashboard Integration:** Integrate interactive maps, pickers, live tracking, radius filters, road vs straight-line distance display, and worker tracking status across **Buyer**, **Farmer**, **Delivery Worker**, and **Admin/SuperAdmin** dashboards while preserving existing layouts.
9. **Phase 9 — Testing, Hardening & Documentation:** Build automated backend unit + integration + Socket.IO tests (`backend/src/tests/geospatial-tracking.test.ts`), frontend component/hook test harness & verified smoke tests, execute all suites + `tsc` + `next build`, update `.env.example`, `render.yaml`, and write full API, deployment, architecture, and final report documentation.

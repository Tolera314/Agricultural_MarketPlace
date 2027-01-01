# IMPLEMENTATION TASK: Enterprise-Grade Geolocation, Geospatial Intelligence & Real-Time Delivery Tracking

## 1. ROLE AND OBJECTIVE

Act as a Senior Software Architect, Backend Engineer, Geospatial Systems Engineer, and Full-Stack Developer.

You are working on an existing production-oriented project:

**Project:** Location-Based Agricultural Marketplace, Smart Delivery, and Intercity Trade Platform.

**Technology stack:**
- Backend: Node.js + Express.js
- ORM: Prisma
- Database: PostgreSQL
- Frontend: Next.js + React
- Authentication: Existing JWT-based authentication
- Cache: Redis (inspect existing implementation)
- Real-time communication: Socket.IO (introduce if not already available)
- Mapping: MapLibre GL JS
- Geospatial database: PostgreSQL + PostGIS
- Routing: Configurable OSRM / OpenRouteService adapter

Your task is to implement a complete, secure, scalable, and maintainable location management and real-time delivery tracking system within the existing project.

This is an implementation task, not merely a research or code-generation task.

**Primary objective:** Enable the platform to understand the geographical relationships between farmers, customers, and delivery workers, calculate proximity and distances, discover nearby users, and provide real-time delivery tracking.

Do not build a separate application. Integrate everything into the existing architecture.

---

## 2. MANDATORY RULE: AUDIT THE EXISTING PROJECT FIRST

Before changing any code, thoroughly inspect the repository.

Understand:

1. Backend folder structure and module organization.
2. Existing Prisma schema, migrations, and database configuration.
3. Existing User model and role enum.
4. Existing authentication and JWT middleware.
5. Role-based authorization and permission handling.
6. Existing farmer, buyer, and delivery-worker services.
7. Existing order, checkout, and delivery assignment workflows.
8. Existing notification infrastructure.
9. Redis configuration and caching conventions.
10. Existing frontend structure, layouts, dashboards, and API clients.
11. Existing environment variables and deployment configuration.
12. Existing testing framework and coding conventions.

Existing platform roles include FARMER, BUYER, DELIVERY_WORKER, ADMIN, and SUPERADMIN. Verify the actual implementation and preserve all existing role definitions and additional actors.

### Audit deliverables

Create a technical audit report containing:

- Current architecture.
- Existing location-related implementation.
- Existing order-to-delivery workflow.
- Database entities that can be reused.
- Missing functionality.
- Potential architectural conflicts.
- Security and performance concerns.
- Required changes.
- Recommended implementation sequence.

Do not assume that functionality is missing until you inspect the actual implementation.

Do not create duplicate models, services, APIs, or utilities.

After the audit, proceed with implementation in phases. Do not stop after producing the report.

---

## 3. SYSTEM REQUIREMENTS

### A. Centralized Location Management

Create a dedicated location module responsible for managing the geographical positions of all authorized users.

Requirements:

- Obtain coordinates using the browser Geolocation API.
- Support GPS permissions and permission-denied states.
- Capture latitude and longitude.
- Capture GPS accuracy.
- Capture heading and speed when available.
- Capture location timestamps.
- Validate all coordinates on the backend.
- Store the latest known location.
- Support location updates.
- Handle stale and unavailable locations.
- Support offline recovery.
- Allow users to update their registered locations.

Keep permanent registered addresses separate from temporary live GPS coordinates.

Create reusable services rather than duplicating location logic across different actors.

### B. Geospatial Database

Implement PostgreSQL PostGIS integration.

Requirements:

- Enable the PostGIS extension.
- Use geography(Point, 4326) for spatial calculations.
- Create appropriate GiST spatial indexes.
- Use Prisma migrations and SQL migrations where required.
- Use Prisma-supported fields for normal relational data.
- Use safely parameterized Prisma $queryRaw queries for PostGIS operations.
- Never use unsafe raw SQL with user-provided input.
- Keep database changes compatible with existing records.
- Provide appropriate rollback and migration procedures.

Avoid storing duplicate location representations unless there is a documented synchronization strategy.

### C. User Location Management

Implement location management for:

**Farmers**
- Save farm coordinates.
- Support farm location updates.
- Distinguish permanent farm location from current device location.
- Allow authorized buyers to discover nearby farmers.

**Customers / Buyers**
- Detect current coordinates.
- Select and confirm delivery destinations.
- Support saved delivery locations if compatible with the existing user model.
- Find farmers within a selected search radius.
- View assigned delivery-worker locations during active deliveries.

**Delivery Workers**
- Update current coordinates.
- Support availability and active-delivery states.
- Share location only according to authorization and tracking rules.
- Stop active tracking after delivery completion or cancellation.

**Administrators and Superadmins**
- Provide authorized operational monitoring.
- Display relevant delivery and worker statuses.
- Never expose unrestricted private user coordinates without a legitimate administrative permission.

---

## 4. PROXIMITY AND DISTANCE INTELLIGENCE

Create a dedicated Geospatial Service.

It must support:

1. Find farmers within a specified radius.
2. Find available delivery workers within a specified radius.
3. Calculate farmer-to-customer distance.
4. Calculate delivery-worker-to-farmer distance.
5. Calculate delivery-worker-to-customer distance.
6. Sort nearby farmers by proximity.
7. Sort eligible workers by proximity to pickup.
8. Expand search radius when no eligible worker is found.
9. Exclude unavailable or stale locations where appropriate.

Use PostGIS ST_DWithin for radius queries and ST_Distance for distance calculations.

Return consistent distance units, preferably kilometers for user-facing responses.

### Important distinction

Implement two separate distance concepts:

- Straight-line distance for proximity searches.
- Actual road distance for delivery planning.

Never present straight-line distance as actual driving distance.

Use a routing provider for road distance and ETA.

All radius values must be configurable. Do not hardcode business rules throughout the codebase.

---

## 5. REAL-TIME DELIVERY TRACKING

Implement real-time location tracking using Socket.IO.

### Tracking lifecycle

Integrate tracking with the existing order and delivery state machine.

Expected behavior:

1. Customer places an order.
2. Order is confirmed according to existing business rules.
3. Delivery assignment is initiated.
4. Eligible delivery workers are identified.
5. A worker accepts or receives an assignment according to existing assignment rules.
6. Active delivery tracking begins.
7. Worker travels to the farmer.
8. Pickup is confirmed.
9. Worker travels to the customer.
10. Customer receives real-time location updates.
11. Delivery is completed or cancelled.
12. Active tracking stops.

Do not introduce new order statuses without first checking existing business rules.

### Socket.IO requirements

Implement:

- Authenticated socket connections.
- JWT validation.
- Role-based access.
- Order-specific tracking rooms.
- Authorized room joining.
- Location broadcasting.
- Connection and disconnection handling.
- Reconnection support.
- Redis adapter when multiple backend instances require distributed Socket.IO broadcasting.
- Cleanup after delivery completion or cancellation.

Only authorized participants should receive the relevant tracking information.

Never broadcast every user's coordinates globally.

### Location update strategy

Start with configurable values:

- GPS update interval: 5–10 seconds.
- Minimum movement threshold: 10–20 meters.
- Maximum acceptable GPS accuracy: configurable.
- Stale location threshold: configurable.
- Maximum acceptable location age: configurable.

Do not blindly accept every GPS update.

Validate movement, accuracy, timestamp, ownership, and assignment status.

Avoid unnecessary database writes and socket broadcasts.

### Offline handling

Support:

- Temporary network disconnection.
- Location update queueing.
- Reconnection.
- Latest valid location recovery.
- Stale-location indicators.
- Last-updated timestamps.

Never pretend a disconnected worker is being tracked live.

Important: The initial web implementation must clearly communicate that background tracking is not guaranteed when the browser is suspended or closed. Keep the location provider architecture extensible for a future React Native background-tracking client.

---

## 6. MAP INTEGRATION

Integrate MapLibre GL JS into the existing Next.js frontend.

Use dynamic imports and client components where necessary to avoid server-side rendering problems.

Create reusable map components instead of implementing maps independently on every dashboard.

### Required reusable components

- LocationMap
- UserLocationMarker
- FarmerMapMarker
- DeliveryWorkerMarker
- CustomerLocationMarker
- DeliveryRoute
- RadiusCircle
- LiveTrackingMap
- LocationPermission
- LocationStatusIndicator
- DistanceInformation

### Map functionality

Support:

- Current user location.
- Farmer locations.
- Customer destination.
- Delivery-worker position.
- Pickup and delivery markers.
- Delivery routes.
- Search radius visualization.
- Zoom and map navigation.
- Marker selection.
- Location freshness.
- GPS accuracy indication.
- Loading and error states.

Use distinct visual representations for different user roles.

Use a configurable map tile provider. Do not depend on unrestricted use of public OpenStreetMap tile servers in production.

Make maps responsive and consistent with the existing design system.

Do not redesign existing dashboards unnecessarily.

---

## 7. ROUTING AND ETA

Create an independent routing provider interface.

Example responsibilities:

- Calculate road distance.
- Obtain route geometry.
- Calculate estimated travel time.
- Return route information.
- Handle unavailable routing providers.

Implement a configurable OSRM or OpenRouteService adapter.

Keep routing logic separate from the geospatial proximity service.

Do not assume a public routing server provides production-level availability.

Provide environment-based configuration and graceful fallback behavior.

If road routing is unavailable, show that the ETA is unavailable rather than inventing an estimated arrival time.

---

## 8. DATABASE AND API DESIGN

Inspect existing models before defining new ones.

Reuse existing User, Order, Delivery, and related entities.

Implement only the additional data structures needed.

Recommended logical entities:

### UserLocation
- userId
- location (PostGIS geography)
- latitude/longitude only if required by the selected storage design
- accuracy
- heading
- speed
- recordedAt
- updatedAt

### DeliveryLocationHistory
- deliveryId
- deliveryWorkerId
- location
- accuracy
- recordedAt

Use appropriate relations, uniqueness constraints, indexes, and retention policies.

Historical tracking should be associated with the delivery rather than exposing an unrestricted history of every user's movements.

### API endpoints

Adapt endpoint names to existing API conventions.

Potential endpoints:

POST /api/locations/update

GET /api/locations/me

GET /api/locations/users/nearby

GET /api/locations/farmers/nearby

GET /api/locations/workers/nearby

GET /api/deliveries/:deliveryId/tracking

GET /api/deliveries/:deliveryId/tracking/history

POST /api/deliveries/:deliveryId/tracking/start

POST /api/deliveries/:deliveryId/tracking/stop

These are proposed API contracts, not permission to duplicate existing endpoints.

Every endpoint must have appropriate authentication, authorization, validation, and error handling.

---

## 9. SECURITY REQUIREMENTS

Treat precise location as sensitive personal information.

Implement:

- JWT authentication.
- Role-based authorization.
- Delivery assignment verification.
- Order ownership verification.
- Input validation and sanitization.
- Coordinate range validation.
- GPS accuracy validation.
- Timestamp validation.
- Suspicious movement detection.
- Rate limiting.
- WebSocket authorization.
- Private tracking rooms.
- Secure location storage.
- Appropriate retention and deletion policies.
- HTTPS in production.

Never trust user-supplied userId, deliveryWorkerId, or order ownership without verifying them against the authenticated session and database.

A worker must not be able to update another worker's location.

A customer must not access another customer's delivery tracking.

A farmer must not access unrelated deliveries.

An administrator must only access location information permitted by the existing administrative authorization model.

Implement clear location consent and tracking indicators.

---

## 10. FRONTEND INTEGRATION

Integrate the location functionality into existing dashboards.

### Farmer dashboard

- Registered farm location.
- Current location status.
- Location update functionality.
- Nearby customer/delivery information where relevant.
- Pickup worker location during assigned deliveries.

### Buyer dashboard

- Current location.
- Delivery destination selection.
- Nearby farmers.
- Distance to farmers.
- Live delivery tracking.
- Worker location and last-update status.
- Delivery route and ETA when available.

### Delivery worker dashboard

- Location permission status.
- Availability controls.
- Current location.
- Assigned pickup location.
- Customer destination.
- Distance to pickup and destination.
- Navigation route.
- Active delivery tracking status.

### Admin dashboard

- Authorized operational delivery overview.
- Active delivery status.
- Relevant worker availability.
- Tracking health and stale-location monitoring.

Preserve the existing dashboard structure, responsive behavior, design system, and navigation.

Do not create fake locations or mock live delivery data in production.

---

## 11. PERFORMANCE AND SCALABILITY

Design for multiple concurrent delivery workers.

Requirements:

- Spatial indexes.
- Efficient nearby-user queries.
- Redis caching where appropriate.
- Controlled update frequency.
- Socket.IO room-based broadcasting.
- Pagination for tracking history.
- Database connection management.
- Rate limiting.
- Configurable history retention.
- Efficient frontend marker updates.
- Cleanup of completed tracking sessions.

Avoid querying the entire user table for every location update.

Do not write every temporary GPS update to PostgreSQL without considering write volume and retention.

Define which information belongs in Redis and which information must be persisted in PostgreSQL.

Maintain correct behavior when Redis is unavailable, according to the chosen availability strategy.

---

## 12. TESTING REQUIREMENTS

Implement actual automated tests using the testing framework already present in the repository.

### Backend tests

Test:

- Valid GPS coordinates.
- Invalid coordinates.
- Missing coordinates.
- GPS accuracy handling.
- Authentication failures.
- Unauthorized location updates.
- Nearby farmer searches.
- Nearby worker searches.
- Radius boundary conditions.
- Distance calculation.
- Stale locations.
- Delivery assignment verification.
- Delivery tracking authorization.
- Completed delivery tracking cleanup.
- Socket.IO authorization.

### Frontend tests

Test:

- Location permission granted.
- Location permission denied.
- GPS unavailable.
- Map loading.
- Marker rendering.
- Live marker updates.
- Network disconnection.
- Reconnection.
- Stale location indicators.
- Responsive behavior.

### Integration tests

Verify the complete workflow:

Farmer location → Customer location → Nearby farmer discovery → Order placement → Delivery worker assignment → Worker location updates → Pickup → Live customer tracking → Delivery completion.

Test that existing authentication, order management, checkout, pricing, delivery assignment, and other dashboards continue working.

Do not claim a feature is tested unless the corresponding test has actually executed successfully.

---

## 13. IMPLEMENTATION EXECUTION STRATEGY

Work in the following phases.

**Phase 0: Repository audit**

Inspect and document the current implementation.

**Phase 1: Database foundation**

PostGIS setup, Prisma integration, migrations, and spatial indexes.

**Phase 2: Backend location module**

Location APIs, validation, persistence, and services.

**Phase 3: Geospatial intelligence**

Nearby searches, radius calculations, and distance services.

**Phase 4: Real-time infrastructure**

Socket.IO, authentication, authorized rooms, and location broadcasting.

**Phase 5: Delivery integration**

Connect tracking to existing order and delivery workflows.

**Phase 6: Frontend GPS integration**

Permissions, location updates, and user location controls.

**Phase 7: Map integration**

MapLibre components, markers, radius visualization, and routes.

**Phase 8: Routing and ETA**

Routing provider integration.

**Phase 9: Testing and hardening**

Automated testing, authorization testing, performance validation, and regression testing.

At the end of each phase:

1. Summarize implemented functionality.
2. List modified and created files.
3. Explain important architectural decisions.
4. Run relevant tests.
5. Fix errors before proceeding.
6. Update technical documentation.

Do not leave unfinished placeholder functionality while reporting a phase as complete.

Do not rewrite unrelated modules.

Do not remove existing working functionality.

Do not overwrite existing environment variables or production configuration.

---

## 14. ENVIRONMENT CONFIGURATION

Inspect existing environment variables and extend them without overwriting existing values.

Potential configuration:

POSTGIS_ENABLED=true

LOCATION_UPDATE_INTERVAL_MS=5000

LOCATION_STALE_THRESHOLD_SECONDS=60

LOCATION_MAX_ACCURACY_METERS=50

LOCATION_MAX_AGE_SECONDS=60

LOCATION_HISTORY_RETENTION_DAYS=30

LOCATION_DEFAULT_SEARCH_RADIUS_KM=5

LOCATION_MAX_SEARCH_RADIUS_KM=20

REDIS_URL=

MAP_STYLE_URL=

ROUTING_PROVIDER=osrm

ROUTING_API_URL=

ROUTING_API_KEY=

These are proposed starting configurations. Validate them against actual infrastructure, business requirements, and privacy policies.

Never commit secrets or API keys.

---

## 15. ACCEPTANCE CRITERIA

The implementation is complete only when:

1. Farmers, buyers, and delivery workers can provide their GPS locations with appropriate permissions.
2. Location information is validated and securely stored.
3. PostGIS radius searches work correctly.
4. Nearby farmers can be discovered using geographical proximity.
5. Nearby eligible delivery workers can be discovered.
6. Distances between farmer, buyer, and worker can be calculated.
7. The delivery worker's position updates in real time during an active delivery.
8. Authorized customers can see the assigned worker on a live map.
9. Pickup and destination routes are displayed when routing is available.
10. Road distance and ETA are distinguishable from straight-line distance.
11. Offline and stale-location states are clearly handled.
12. Tracking stops when the delivery ends.
13. Unauthorized users cannot access private location information.
14. The solution works with existing order and delivery workflows.
15. Existing project functionality remains intact.
16. Automated tests and production build checks pass.
17. Technical documentation is updated.

---

## 16. FINAL DELIVERABLES

Produce:

1. Repository audit report.
2. Updated architecture documentation.
3. Database schema and migrations.
4. PostGIS configuration and indexes.
5. Backend location module.
6. Geospatial services.
7. Socket.IO tracking implementation.
8. Delivery workflow integration.
9. MapLibre frontend components.
10. Updated role dashboards.
11. Routing integration.
12. Automated tests.
13. Environment variable documentation.
14. API documentation.
15. Deployment instructions.
16. Final implementation report.

The final report must clearly distinguish:

- Fully implemented functionality.
- Partially implemented functionality.
- Known limitations.
- Tests actually executed and their results.
- Remaining production configuration.

## FINAL ENGINEERING INSTRUCTION

Think like a senior engineer maintaining an existing real-world agricultural marketplace.

Prioritize correctness, security, maintainability, backward compatibility, and real functionality over the amount of code generated.

Inspect before modifying. Reuse before creating. Validate before persisting. Authorize before broadcasting. Test before declaring completion.

Implement this as a cohesive, production-oriented geolocation and real-time delivery tracking subsystem, not as a standalone map demonstration.
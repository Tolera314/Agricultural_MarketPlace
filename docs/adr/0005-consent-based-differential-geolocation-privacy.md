# ADR-005: Consent-Based Differential Geolocation Privacy Model with Obfuscated Public Coordinates

- **ADR Identification Number:** ADR-005
- **Title:** Differential Geolocation Privacy Model with Obfuscated Public Coordinates and Haversine Distance Metric
- **Status:** Accepted (Implemented)
- **Date:** 2026-10-24
- **Implementation Status:** Fully Implemented and Verified in Production Baseline

## 1. Context
Agricultural marketplaces rely heavily on geospatial data to compute transit costs, prioritize fresh produce from nearby farms, and guide delivery drivers. However, agricultural producers and residential buyers in Ethiopia face physical security and privacy risks if their exact coordinates (latitude and longitude) are publicly exposed on open catalog endpoints.

## 2. Problem
How can the platform calculate accurate delivery distances, enable proximity filtering, and guide logistics workers without exposing the private GPS coordinates of farmers and buyers to anonymous public visitors or unauthorized competitors?

## 3. Decision Drivers
- User privacy and physical security: Exact farm and home locations must not be scraped or publicly accessible.
- Logistics accuracy: Dispatch algorithms and delivery fees require accurate geographic distance measurements.
- Regulatory and consent compliance: User coordinates must only be captured with explicit browser consent.
- Driver navigation: Delivery workers actively executing a job must receive precise navigation coordinates.

## 4. Quality Attributes
- **Security & Privacy (ISO/IEC 25010):** Confidentiality of personal location data; least privilege access.
- **Functional Suitability:** Accurate proximity-based search and distance calculations.
- **Usability:** Transparent consent workflow for location capture.

## 5. Alternatives Considered
1. **Unrestricted Public Coordinates:** Returning raw `latitude` and `longitude` fields in all public REST API catalog responses (`GET /api/buyer/products`, `GET /api/buyer/farmers`).
2. **Text-Only Regional Strings:** Storing only town/woreda names (e.g., "Sebeta", "Hawassa") and eliminating numeric coordinates entirely.
3. **Differential Geolocation Privacy Model (Selected):** Capturing coordinates only via explicit user consent modal; storing exact coordinates in secured database tables; calculating proximity server-side using the Haversine spherical trigonometric formula; sanitizing public API responses by stripping raw coordinates and returning only fuzzy regional labels and computed distance strings (e.g., "3.4 km away"); selectively unmasking exact coordinates exclusively to the assigned delivery worker during an active delivery window.

## 6. Advantages and Disadvantages of Alternatives
- **Unrestricted Public Coordinates:**
  - *Pros:* Simple client-side mapping implementation.
  - *Cons:* Severe privacy violation, location harvesting risk, vulnerability to competitor exploitation and theft.
- **Text-Only Regional Strings:**
  - *Pros:* Absolute location anonymity.
  - *Cons:* Impossibility of automated delivery fee calculation, inability to sort by physical proximity, drivers cannot navigate.
- **Differential Geolocation Privacy Model:**
  - *Pros:* Complete privacy protection for producers and buyers; accurate server-side distance calculations; exact coordinates revealed only on a strict need-to-know basis during active fulfillment.
  - *Cons:* Requires server-side trigonometric processing; requires location consent modal and permission state management in frontend.

## 7. Selected Decision
We selected the **Differential Geolocation Privacy Model**. Public API endpoints sanitize all coordinate fields, replacing them with formatted distance representations and regional designations. Exact coordinates are persisted in `farmer_profiles` and `product_listings` and made accessible solely to authorized workers via `GET /api/worker/deliveries/active` once a delivery job has transitioned to `ACCEPTED` or `IN_TRANSIT`.

## 8. Decision Justification
This model rigorously enforces the principle of least privilege while delivering 100% of the functional requirements for agricultural trade and logistics optimization.

## 9. Positive Consequences
- Prevents scraping and unauthorized physical profiling of smallholder farmers.
- Retains high-precision proximity filtering and algorithmic delivery fee determination.
- Complies with data protection best practices and user consent expectations.

## 10. Negative Consequences and Trade-offs
- Public catalog listings cannot render precise interactive pinpoints on client-side maps.
- Slight computational overhead on backend server when filtering large product sets by distance using Haversine equations.

## 11. Implementation Status
Fully implemented.
- Database Migration: `backend/prisma/migrations/20261024_add_consent_based_geolocation/`
- Backend Controller: `backend/src/controllers/location.controller.ts`
- Frontend Hook & UI: `frontend/src/hooks/useGeolocation.ts`, `frontend/src/components/location/LocationConsentModal.tsx`

## 12. Supporting Evidence
- `backend/src/controllers/buyer.controller.ts`: Explicit exclusion of raw coordinates from JSON serialization.
- `backend/src/tests/location.test.ts`: Integration test verifying that unassigned users cannot access private coordinates.

## 13. Related Components and Requirements
- Components: LocationConsentModal, LocationShareWidget, LocationController, WorkerDashboard.
- Requirements: Section 6.2 of `AgriMarket Software Requirements Specification (SRS)` (Location Privacy & Distance Calculation).

## 14. Related ADRs
- ADR-001: Modular Monolithic Architecture Pattern
- ADR-008: Role-Based Access Control

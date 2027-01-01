# AgriMarket Business Logic & Feature Completeness Audit Report

**Audit Date:** 2027-01-01  
**Domain:** Direct Farmer-to-Customer Agricultural Marketplace (Ethiopia — `ETB`, English / አማርኛ / Afaan Oromoo, Local + >=100 km Intercity Fixed-Price Freight, Chapa & COD)

---

## 1. User Roles & Permission Boundaries

| Intended Role | Implementation Status | Authorization Verification & Gaps |
|---|---|---|
| **Farmer (`FARMER`)** | **Implemented** | Onboarding KYC + admin approval (`FarmerProfile.verificationStatus`). Policy enforces strict or quota-limited listing creation (`maxListingsPerUnverifiedFarmer`, default 2 when `requireFarmerVerification=false`; currently blocked if `requireFarmerVerification=true` in [`farmer.controller.ts:438`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/farmer.controller.ts#L438)). Role immutable except via SuperAdmin. |
| **Buyer (`BUYER`)** | **Implemented** | Guest discovery allowed; checkout/orders/cart/favorites/ratings strictly require `BUYER` (or Admin). Can select delivery or farm self-pickup. |
| **Delivery Worker (`DELIVERY_WORKER`)** | **Implemented** | Onboarding KYC + vehicle/license capture (`vehicleType`, `vehicleCapacityKg`, `vehiclePlate`). Post-verification vehicle edits locked ([`onboarding.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/onboarding.controller.ts)). Self-dispatch blocked (`POST /api/worker/dispatch/:orderId` requires Admin). |
| **Administrator (`ADMIN`)** | **Implemented (Web)** | Dedicated portal + 37 endpoints; blocked on Mobile (`admin-blocked.tsx`). Cannot access SuperAdmin user role promotion or platform commission/settings endpoints (`403` enforced). |
| **Super Administrator (`SUPERADMIN`)** | **Implemented (Web)** | Strict separation in [`superadmin.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/superadmin.routes.ts#L48); protects last active SuperAdmin from demotion/deactivation. |
| **Agricultural Input Company** | **NOT IMPLEMENTED (Explicit V1 Scope Boundary)** | Absent from Prisma `Role` enum (`schema.prisma`), `select-role` whitelist, web UI, and mobile UI. Must **not** be advertised as implemented. |

**Privilege Escalation Check:** Public registration creates `role: 'BUYER'` (`onboardingStatus: 'PENDING_ROLE'`). `POST /api/onboarding/select-role` strictly restricts selection to `['BUYER', 'FARMER', 'DELIVERY_WORKER']` while `onboardingStatus === 'PENDING_ROLE'`. **`P0`/`P1` Caveats**: Unverified users still obtain active JWTs on registration/login (`AUD-P0-002`), and unauthenticated `POST /api/auth/google/link` skips password checks if `passwordHash === null` (`AUD-P1-002`).

---

## 2. Feature Completeness Matrix

### 2.1 Farmer Features
| Requirement | Status | Observed Evidence & Defects |
|---|---|---|
| Registration, KYC & Profile | **Implemented** | Web [`FarmerOnboardingForm.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/onboarding/FarmerOnboardingForm.tsx) & Mobile [`farmer-kyc.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(onboarding)/farmer-kyc.tsx) wired to Cloudinary/OnboardingDocument. **`P1` Defect**: Email OTP verify/resend throws `Invalid Ethiopian phone` error (`AUD-P1-001`). **`P2`**: Hardcoded phone fallback `+251 911 234 567` in [`farmer.controller.ts:1838`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/farmer.controller.ts#L1838). |
| Product Listings, Images, Units, Stock Updates | **Implemented** | CRUD + `deactivate`/pause + Cloudinary 5MB magic-byte upload; stock decrements atomically via `reserveStock`/`commitReservation`. |
| Order Management & Self-Pickup Handover | **Partially Broken (`P1`)** | Farmer status transitions work (`CONFIRMED -> PREPARING -> READY_FOR_PICKUP -> DELIVERED` for self-pickup), **except** omitting `otpCode` bypasses self-pickup OTP (`AUD-P1-006`). |
| Earnings, Ledger & Withdrawals | **Implemented (V1 Manual)** | Real PostgreSQL `FinancialLedgerService` + admin manual transfer verification (`externalTransferRef`). No fake instant payout claims remain (verified in `phase6-parity-and-withdrawals.test.mjs`). **`P2`**: Intercity `adminSettlePayout` omits ledger sync. |
| Daily Posts, Images, Likes & Comments | **Implemented** | Verified real PostgreSQL `FarmerPost`/`PostLike`/`PostComment` with farmer verification check and flat moderation. |
| Ratings, Reports, Messaging, Notifications | **Implemented** | Real ratings breakdown (`No ratings yet` when 0), reply support, Socket.IO + REST chat (`MessageService`), email/SMS/in-app alerts. Push missing (`expo-notifications` absent). |

### 2.2 Buyer Features
| Requirement | Status | Observed Evidence & Defects |
|---|---|---|
| Guest Browsing, Search & Nearby Farmers | **Implemented** | PostGIS distance calculations, category filters, distance range labels masking farm GPS. **`P2` Defect**: `searchProducts` truncates non-price sorting at 250 items (`buyer.service.ts:380`). |
| Cart Management & Multi-Device Sync | **Implemented** | Guest `localStorage`/`AsyncStorage` syncs & merges into `BuyerCartItem` upon login. |
| Checkout & Pricing Integrity | **Partially Broken (`P1`)** | Prices, fees, and signed transport quotes calculated server-side (buyers cannot tamper amounts). **Gaps (`AUD-P1-004`, `AUD-P1-005`)**: Checkout ignores `minOrderQty`, skips farmer `VERIFIED`/active checks, uses only the first item's farm for origin classification on mixed multi-farmer carts, misses lat/lng bounds on custom dropoffs, and Web `CartDrawer.tsx:102` shows raw quantity sum instead of metric kg weights. |
| Chapa Payment & Verification | **Partially Broken (`P0`/`P1`)** | Hosted Chapa initialize + HMAC webhook + server-to-server verify + mobile deep-link verify exist. **Critical Bugs**: Late webhook reactivates expired/cancelled orders & oversells stock (`AUD-P0-003`); parent-order payment retry leaves child orders `CANCELLED` (`AUD-P1-004b`); webhook behind 40/15m rate limiter (`AUD-P1-008`). |
| Order History & Cancellation | **Partially Broken (`P1`)** | Split parent/child order display works cleanly. **`AUD-P1-003`**: Cancelling a paid Chapa order triggers **no refund** (`paymentStatus` stays `COMPLETED`) and resets `ProductListing.status = 'ACTIVE'` even if admin-paused. |
| Ratings, Reports, Messaging, AI Assistant | **Implemented** | Eligibility requires `DELIVERED` order; confidential reporting works; Groq + RAG assistant (`en`/`am`/`om`) respects role-filtered tools & docs. |

### 2.3 Delivery Worker & Intercity Logistics Features
| Requirement | Status | Observed Evidence & Defects |
|---|---|---|
| Delivery Onboarding, Availability & COD Limits | **Implemented** | KYC + plate uniqueness (`P2002`) + daily COD limit (`dailyCodLimitPerWorker`, default 15,000 ETB) enforced at offer acceptance + max `activeJobCount < 3`. |
| Nearby Dispatch Broadcast, Accept & Reject | **Partially Broken (`P2`)** | PostGIS expanding-radius broadcast (`dispatchOrder`) works; however, **zero retry scheduler** re-broadcasts `BROADCASTING` jobs when 0 online drivers initially match (`AUD-P2-003`). |
| Live GPS Tracking & Consent | **Implemented** | Socket.IO + REST `/update` + offline batch sync + `locationConsentGranted` check. `purgeExpiredHistory()` is unscheduled (`AUD-P2-003`). |
| Local POD, Cash Reconciliation & Incidents | **Partially Broken (`P2`)** | OTP lockout (`>=5` failures) & COD reconciliation submissions work; **Gaps**: COD completion fails to mark `Payment.status = 'COMPLETED'` (`worker.controller.ts:1020`); `proofOfDeliveryUrl` unvalidated; `terminateJob=true` leaves `Order` un-updated. |
| Intercity Freight (>=100 km, V1 Fixed Price) | **Partially Broken (`P1`)** | Fixed-price `TransportRate`/`PricingRule` engine + corridor consolidation + gate pickup handover + scale shortage dispute + escrow hold are built, **and V2 competitive bidding is NOT exposed (correctly excluded)**. **Bugs**: `createShipmentFromOrder` & `consolidation.service.ts` sum raw item counts instead of `estimateItemWeightKg()` (`AUD-P1-005`), and `verifyBuyerDelivery` doesn't check `shipment.status` before completion (`AUD-P1-006`). |

### 2.4 Administration, Observability & Compliance Features
| Requirement | Status | Observed Evidence & Defects |
|---|---|---|
| KYC Approval, Order Triage, Refunds | **Partially Implemented** | KYC, withdrawals, disputes, support tickets, moderation queues work. **Gap (`AUD-P1-003`)**: Refunds update PostgreSQL ledger/status only (zero Chapa refund API call), and fail to release/cancel confirmed shipments. |
| Security & Backup Oversight | **Broken / Misleading (`P1`)** | [`superadmin.service.ts:1217-1318`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1217-L1318) hardcodes `csrfProtected: true` and `triggerBackupSnapshot` performs **no DB dump** while reporting `ACTIVE`. |
| Multilingual Localization (`en`/`am`/`om`) | **Partially Complete** | Exact 946-key parity verified across `en`/`am`/`om`; however Oromo landing testimonials/CTA and Amharic/Oromo `/privacy` & `/terms` prose fall back to English (with visible localization notice). |
| Account Deletion & Data Export | **Missing** | **No** self-service account deletion or personal data export endpoint exists (requests routed manually to `privacy@agrimarket.et`). |

---

## 3. Classification of Unimplemented, Mock & Broken Items
1. **Working with Real Data (No Fake Mocks)**: Landing overview/stats, market prices, testimonials, Buyer/Farmer/Worker/Admin dashboards, earnings, charts (`OrderOverviewChart`), system alerts, and ratings all pull live PostgreSQL data and display honest empty/loading/error states. `simulate-chapa` and dev admin bypass are strictly blocked in production.
2. **Remaining Mock / Misleading Artifacts to Fix**:
   - [`superadmin.service.ts:1298-1318`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1298-L1318): `triggerBackupSnapshot()` creates a synthetic audit snapshot ID (`bkp-...`) without dumping data and sets `backupStatus: 'ACTIVE'`.
   - [`superadmin.service.ts:1222`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1222) & [`superadmin/security/page.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/superadmin/security/page.tsx#L65-L140): Static `true` security posture claims (`csrfProtected: true`).
   - [`farmer.controller.ts:1838`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/farmer.controller.ts#L1838): Hardcoded fallback phone `'+251 911 234 567'` when `user.phone` is missing.
3. **Intentionally Deferred / Missing in V1**:
   - Self-service account deletion (`DELETE /api/auth/me`) & data export.
   - Mobile remote push notifications (`expo-notifications` package omitted).
   - Scheduled `purgeExpiredHistory()` and unaccepted local dispatch retry cron.
   - Automatic Chapa disbursement/refund APIs (V1 uses manual verified transfers & admin refund logs).
   - "Agricultural Input Company" role & V2 competitive freight bidding (excluded cleanly).

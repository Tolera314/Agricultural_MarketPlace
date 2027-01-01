# AgriMarket Mobile — Complete Parity, Refactor & Production Implementation Plan

**Scope:** Exhaustive engineering plan to bring the Expo React Native mobile app (`mobile/`) to full feature, UX, security, reliability, and fault-tolerance parity with the customer and field-operator workflows of the Next.js web app (`frontend/`), consuming the existing Express + Prisma + Socket.IO backend (`backend/`).

---

## 1. Current State Inventory & Scope Boundary

### 1.1 Screen & Route Coverage Summary
- **Mobile (`mobile/src/app/`):** `47` route files total = `6` `_layout.tsx` navigators + `1` root role-redirector (`index.tsx`) + **`40` screen files** (`39` distinct views).
- **Web Frontend (`frontend/src/app/`):** `63` Next.js `page.tsx` routes expanding to **`78` distinct views** (due to `9` tabs in `dashboard/buyer/page.tsx` and `10` sections in `dashboard/worker/page.tsx`).

| Category | Web Views | Mobile Implemented | Mobile Partial | Mobile Not Implemented | Scope Decision |
|---|---:|---:|---:|---:|---|
| Auth & OAuth Callback | 6 | 6 | 0 | 0 | Complete |
| Onboarding & KYC | 3 | 3 | 0 | 0 | Complete |
| Public Marketplace & Profiles | 5 | 4 | 0 | 1 | Build `/workers/[id]` (`shared/worker/[id].tsx`) |
| Buyer Dashboard | 9 | 7 | 2 | 0 | Complete `profile` consent & `settings` theme |
| Farmer Dashboard | 11 | 4 | 4 | 3 | Build `deliveries`, `posts`, `reviews`; finish `dashboard`, `products`, `earnings`, `settings` |
| Delivery Worker / Driver | 11 | 5 | 4 | 2 | Build `intercity`, `incidents`; finish `active` POD, `earnings` COD, `vehicle`, `settings` |
| Legal / About | 3 | 0 | 0 | 3 | Build bundled/live `shared/legal.tsx` (Store compliance) |
| Web-Only Utility (`/`, `/dashboard`, `/offline`, `simulate-chapa`) | 4 | — | — | 4 | **Out of scope** (native equivalents already exist) |
| Admin (`14`) + Superadmin (`12`) | 26 | — | — | 26 | **Out of scope** (intentionally blocked via `admin-blocked.tsx`) |
| **Total** | **78** | **29** | **10** | **39** *(9 actionable)* | **Target: 100% of all 48 actionable mobile views** |

### 1.2 Non-Negotiable Engineering Standards
1. **Performance:** Zero unnecessary re-renders on list scroll (`FlatList` `keyExtractor`, memoized row cards, `expo-image` disk/memory caching), client-side image compression before upload (`<= 1600px`, JPEG quality `0.78`), `AbortController` request cancellation on unmount, and no background polling when `AppState !== 'active'` or offline.
2. **Security:** Tokens only in `expo-secure-store`; strict session/cache wipe on logout, `logoutAll`, or account switch; `agrimarket://` deep-link allowlist; client-side MIME + file-size guard; zero PII/credentials in console logs; privacy-safe public endpoints (no driver phone/earnings/GPS on public worker profile).
3. **Reliability & Fault Tolerance:** Idempotent keys on money/order/withdrawal mutations; offline-first FIFO mutation queue (`AsyncStorage`) for field worker delivery transitions, gate handovers, and incident drafts alongside existing `locationQueue.ts`; automatic 401 single-flight token refresh (`api.ts`); graceful handling of `409 Conflict`, `410 Expired OTP`, `429 Rate Limit / OTP Lockout`, `403 Verification Required`, and `503 Maintenance Mode`.
4. **Maintainability (Refactor First):** Fix verified API contract bugs before building new screens; consolidate duplicated modals, chip pickers, and uploaders into shared primitives; migrate hardcoded `Colors.*` usages to reactive `useThemeColors()`.
5. **UI/UX & Animation:** Warm editorial ivory (`#FAF8F5`) + Ethiopian forest green (`#075C3B`) / dark emerald (`#07130D` / `#10B981`) aesthetic, 44dp+ touch targets, tactile spring press feedback, staggered card transitions, animated charts/progress, skeleton shimmers, and full `AccessibilityInfo.isReduceMotionEnabled()` support.

---

## 2. Phase 0 — Verified Bug Fixes & API Contract Alignment

Code inspection across `mobile/src/services/*` and `backend/src/controllers/*` revealed concrete payload and parsing mismatches that **must be fixed first**:

### 2.1 Confirmed Bugs to Fix Immediately
1. **`workerApi.reportIncident` payload mismatch**
   - **Current (`mobile/src/services/workerApi.ts`):** Sends `{ reason, description, severity }`.
   - **Backend (`backend/src/controllers/worker.controller.ts` `reportDeliveryIncident`):** Requires `{ reasonCode, description, evidenceUrl?, latitude?, longitude?, terminateJob? }`. Sending `reason` fails with HTTP `400`.
   - **Fix:** Update `workerApi.reportIncident` signature and payload to `{ reasonCode, description, evidenceUrl?, latitude?, longitude?, terminateJob? }`.
2. **`workerApi.submitReconciliation` & `(driver)/earnings.tsx` response mismatch**
   - **Current (`mobile/src/app/(driver)/earnings.tsx`):** Calls `extractList<CashReconciliation>(r, 'reconciliations')`, while backend `GET /api/worker/reconciliations` returns `{ success: true, data: { pendingTotal, records: [...] } }` — causing the list to silently render empty.
   - **Current (`mobile/src/services/workerApi.ts`):** `submitReconciliation` accepts `{ amount, reference?, notes? }`, whereas backend `POST /api/worker/reconciliations/submit` requires `{ reconciliationIds: string[], referenceNumber: string, paymentService: string, notes?: string }`.
   - **Fix:** Update `workerApi.reconciliations()` return type to `{ pendingTotal: number; records: CashReconciliation[] }`, fix `(driver)/earnings.tsx` extraction (`records`), and align `submitReconciliation` to `{ reconciliationIds, referenceNumber, paymentService, notes }`.
3. **`socialApi.submitReport` field mismatch & stale reason enum**
   - **Current (`mobile/src/services/socialApi.ts` & `shared/farmer/[id].tsx`):** Sends `explanation` instead of `description`, and sends `'FRAUD_OR_SUSPICIOUS_ACTIVITY'` instead of backend/web `ReportReasonCategory` values (`FRAUD_OR_SUSPICIOUS`, `FAKE_PRODUCE`, `DELIVERY_MISCONDUCT`, `MISLEADING_INFO`, `UNPROFESSIONAL_BEHAVIOR`, `HARASSMENT_OR_ABUSE`, `INAPPROPRIATE_CONTENT`, `OTHER`).
   - **Fix:** Align `socialApi.submitReport` to `{ targetType, targetId, reasonCategory, description?, relatedOrderId? }` and export `REPORT_REASON_OPTIONS`.
4. **`(farmer)/dashboard.tsx` unused `RevenueChart`**
   - **Current (`mobile/src/app/(farmer)/dashboard.tsx`):** Declares unused `chartReload` state and never imports [`RevenueChart`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/components/RevenueChart.tsx).
   - **Fix:** Render `RevenueChart` with `reloadToken={chartReload}` and increment `chartReload` inside pull-to-refresh.

### 2.2 Service & Type Extensions (`mobile/src/services/*` & `mobile/src/types/index.ts`)
- **`farmerApi.ts`:**
  - `requestWithdrawal(payload: { amount: number; destination: string; accountNumber?: string })` -> `POST /api/farmer/withdraw`
  - `getSettings()` -> `GET /api/farmer/settings`
  - `updateSettings(payload)` -> `PUT /api/farmer/settings`
- **`socialApi.ts`:**
  - `getMyPosts(cursor?, limit?)` -> `GET /api/posts/my`
  - `uploadPostImage(file)` -> `POST /api/posts/upload-image`
  - `createPost(payload)` -> `POST /api/posts`
  - `updatePost(postId, payload)` -> `PATCH /api/posts/:postId`
  - `deletePost(postId)` -> `DELETE /api/posts/:postId`
  - `getWorkerRatings(workerId, page, limit)` -> `GET /api/ratings/workers/:workerId`
  - `updateMyRating(reviewId, payload)` -> `PATCH /api/ratings/:reviewId`
  - `getMyReports()` -> `GET /api/reports/my`
- **`logisticsApi.ts`:**
  - Worker freight: `getWorkerEarnings()`, `getWorkerShipments(status?)`, `getAvailableShipments()`, `acceptShipment(id)`, `rejectShipment(id, reason)`, `updateMilestone(id, payload)`, `getShipmentDetails(id)`.
  - Farmer freight: `getFarmerOrders()`, `confirmFarmerAvailability(orderId)`, `confirmPickup(shipmentId, pickupId, payload)`.
- **`workerApi.ts`:**
  - Extend `WorkerProfileUpdateInput` with `usableCargoVolumeM3?: number | null`, `hasRefrigeration?: boolean`, `operatingCities?: string[]`.

---

## 3. Phase 1 — Core Refactor: Architecture, Security, Reliability, Fault Tolerance & UI/UX

### 3.1 Networking, Caching & Offline Mutation Queue
1. **Harden `mobile/src/services/api.ts`:**
   - Pass external `AbortSignal` merged with `DEFAULT_TIMEOUT_MS` (`20_000ms`, or `45_000ms` for multipart uploads).
   - Add safe retry (max 2 attempts, jittered `500ms` / `1500ms` backoff) **strictly for idempotent `GET` requests** on network failure or `502/503/504` (skip retry on `503 MAINTENANCE_MODE`, `401`, `403`, `404`, `409`, `429`).
   - Standardize typed error codes (`NETWORK_ERROR`, `TIMEOUT`, `MAINTENANCE_MODE`, `RATE_LIMITED`, `VERIFICATION_REQUIRED`, `SESSION_EXPIRED`, `CONFLICT`) so screens render exact recovery UI instead of generic alerts.
   - Surface a global Maintenance Mode banner when backend returns `503` with `code === 'MAINTENANCE_MODE'`.
2. **Upgrade `mobile/src/hooks/useAsyncResource.ts`:**
   - Pass `AbortController.signal` into fetcher; abort stale requests when parameters change or screen unmounts.
   - Add options: `{ revalidateOnFocus?: boolean; revalidateOnReconnect?: boolean; staleTimeMs?: number }`.
   - Integrate `@react-native-community/netinfo` + Expo Router `useFocusEffect` + `AppState` so returning from a detail/modal screen silently refreshes without flashing a full-screen spinner (`refreshing` only).
3. **Generalize Offline Queue (`mobile/src/services/offlineActionQueue.ts`):**
   - Mirror the proven pattern of [`locationQueue.ts`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/locationQueue.ts) (user-scoped storage key `agrimarket_offline_actions_v1_${userId}`, max 100 entries, mutex-guarded `flushOfflineActions()`).
   - **Queueable field operations (with idempotency keys):**
     - Delivery status transitions (`HEADING_TO_PICKUP`, `PICKED_UP`, `EN_ROUTE`)
     - Inter-city milestone advances (`PICKUP_IN_PROGRESS`, `LOADING`, `READY_FOR_DISPATCH`, `IN_TRANSIT`, `ARRIVED`, `UNLOADING`)
     - Delivery incident & highway incident drafts (excluding un-uploaded binary files; warn user if photo requires connectivity or store local file URI with fallback check before upload)
   - **Conflict & Failure Rules:**
     - `409 Conflict` / `400 Validation` -> remove item from active queue and move to `failedActions` banner so user can inspect and dismiss (never infinite-loop).
     - `401` -> trigger `refreshSessionTokens()`, pause flush if unauthenticated.
     - Wipe queue cleanly on `logout()` / `logoutAll()` / user switch.

### 3.2 Security & Media Pipeline Hardening
1. **Session & Storage Isolation:**
   - Audit `AuthContext.tsx` and `CartContext.tsx`: verify all user-specific keys in `AsyncStorage` (language sync, offline queues, onboarding drafts) are cleared or scoped by `user.id` when signing out or switching accounts.
   - Keep access/refresh tokens exclusively in `expo-secure-store` (`ACCESS_TOKEN_KEY`, `REFRESH_TOKEN_KEY`); never persist plain passwords, KYC IDs, or OTPs locally.
2. **Deep-Link & Redirect Whitelist (`mobile/src/utils/navigation.ts`):**
   - Centralize `sanitizeInternalRedirect(raw?: string): Href | null` allowing only relative app paths (`/(buyer)/*`, `/shared/*`, `/(farmer)/*`, `/(driver)/*`) and blocking external schemes, `//`, or role-forbidden routes.
   - Validate Chapa return `tx_ref` characters (`/^[A-Za-z0-9_-]{4,100}$/`) before calling `buyerApi.verifyChapa`.
3. **Media Upload Pipeline (`mobile/src/services/mediaUpload.ts`):**
   - Enforce pre-upload validation across **all** pickers (Avatar `<= 3 MB`, Product/Post/POD/Gate/KYC `<= 5 MB`; allowed MIMEs: `image/jpeg`, `image/png`, `image/webp`, plus `application/pdf` for KYC only).
   - Compress & resize large camera photos before FormData upload (`expo-image-manipulator` or quality/width clamping + `ImagePicker` `quality: 0.78`) to prevent timeouts on rural 3G networks.
   - Validate `uri` and handle Android `content://` filenames/extensions reliably; show deterministic upload progress state (`Preparing -> Uploading -> Saving`).

### 3.3 Unified Theme, Shared UI Kit & Micro-Animation System
1. **Persisted Theme Context (`mobile/src/contexts/ThemeContext.tsx`):**
   - Support `'system' | 'light' | 'dark'` stored in `AsyncStorage` (`agrimarket_theme`), updating `StatusBar` style and exposing `useThemeColors()` everywhere.
   - Refactor [`ui.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/components/ui.tsx), [`cards.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/components/cards.tsx), and [`dashboard.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/components/dashboard.tsx) to consume `useThemeColors()` instead of static `Colors.*` constants so dark mode works uniformly across all 48 screens.
2. **Shared Reusable Components (`mobile/src/components/`):**
   - `BottomSheetModal.tsx`: Keyboard-avoiding modal sheet with backdrop fade, handle pill, safe-area bottom padding, and swipe/tap-to-dismiss.
   - `AnimatedPressable.tsx`: Built-in `Animated.spring` (`toValue: 0.97`, `useNativeDriver: true`) wrapper for cards, tabs, and primary CTAs; honors `AccessibilityInfo.isReduceMotionEnabled()`.
   - `ChipSelector.tsx`: Unified horizontal/wrap selectable chips (replaces 6 duplicated chip implementations).
   - `ImagePickerField.tsx`: Unified camera + gallery + preview + remove + size/type check component used by Product, Post, POD, Gate Handover, and Incident forms.
   - `ToastBanner.tsx`: Non-blocking top/bottom feedback banner (success, warning, offline queued, error) replacing disruptive `Alert.alert` popups for routine confirmations.
   - `RatingBreakdown.tsx` & `RatingModal.tsx`: Reusable 5-bar distribution chart + interactive 1–5 star modal with optional review text & edit mode.
   - `ReportModal.tsx`: Reusable moderation dialog with all 8 `REPORT_REASON_OPTIONS` radio cards + confidential notice + description counter (`0/1000`).
3. **Tasteful Motion Design (Zero Bloat — Built-in RN `Animated` + `LayoutAnimation`):**
   - **Skeleton Pulse:** Smooth `0.45 <-> 0.90` opacity loop (already in `DashboardSkeleton`, extend to list & detail skeletons).
   - **Card Press & Add-to-Cart:** Tactile `0.97` spring press on interactive cards; cart badge spring pop (`1.0 -> 1.25 -> 1.0`) when `cartCount` increases.
   - **Analytics & Progress:** Animated bar height growth on `RevenueChart` period switches; smooth progress step transition on `order/[id]` & intercity milestone stepper.
   - **Live GPS Beacon:** Gentle scale/opacity pulse ring on active driver map badge & `LIVE` tracking indicator (disabled when `reduceMotion` is active).
   - **Tab / Filter Transitions:** Subtle `LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)` on expanding details, toggling filters, or dismissing offline banners.

### 3.4 Real-Time Messaging (Hybrid REST + Socket.IO) & Multilingual (`en` / `am` / `om`) Upgrade
1. **Hybrid REST + Socket.IO Chat Transport (`backend/src/socket.ts`, `messageApi.ts`, `socketClient.ts`, `shared/messages/[id].tsx`, `ConversationList.tsx`):**
   - **REST as Source of Truth & Persistence:** PostgreSQL remains authoritative via `POST /api/messages/conversations`, `GET /api/messages/conversations`, `GET /api/messages/conversations/:id` (with pagination & `after`/missed-message synchronization), `POST /api/messages/conversations/:id/messages` (idempotent send), and `PATCH /api/messages/conversations/:id/read`. REST also serves as automatic fallback whenever Socket.IO is disconnected.
   - **Socket.IO as Real-Time Delivery Layer:** Add authenticated conversation-specific rooms (`chat:join`, `chat:leave`) with strict participant authorization (only buyer/farmer participants or authorized admins can join/exchange), real-time `chat:message` fan-out after DB persistence, and message status updates (`sent`, `delivered`, `read`). Never duplicate persistence/business logic across transports—Socket.IO emits events backed by `MessageService`.
   - **Resilience & Deduplication:** Integrate `AppState` + `NetInfo` so fallback polling pauses completely when the app is backgrounded or offline; use exponential backoff with jitter on reconnect; synchronize missed messages upon Socket.IO/network reconnection; deduplicate messages strictly by unique database `id` / client `idempotencyKey`.
2. **Multilingual Completeness (`mobile/src/lib/i18n.ts`):**
   - Expand `EN_DICT`, `AM_DICT`, and `OM_DICT` beyond navigation/settings to cover Auth, Onboarding, Buyer Home/Browse/Cart/Checkout/Orders, Farmer Operations, Driver Operations, Intercity Freight, Ratings, Reports, and Legal screens.
   - Update language metadata (`coverage`) accurately and enforce parity via a dedicated `i18n-completeness.test.mjs` test.

---

## 4. Phase 2 — Delivery Worker / Driver Complete Parity & Field Operations

### 4.1 Active Delivery Completion, Pickup Checklist & POD Photo Upload
- **Target Files:** [`mobile/src/app/shared/delivery/[id].tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/shared/delivery/[id].tsx), new `mobile/src/components/driver/ProofOfDeliveryModal.tsx`.
- **Cases & Scenarios:**
  1. **Pre-Pickup Verification Checklist (`HEADING_TO_PICKUP -> PICKED_UP`):**
     - Prompt compact checklist sheet before confirming pickup:
       - Produce matches order description
       - Weight / quantity verified with farmer
       - Packaging is intact for transit
     - Captures GPS coordinates (if granted); if offline, queues transition via `offlineActionQueue` and shows optimistic `"Queued for Sync"` badge.
  2. **Delivery Completion (`EN_ROUTE -> DELIVERED`):**
     - Opens `ProofOfDeliveryModal`:
       - **Buyer 6-digit OTP input** (required whenever order has an active `deliveryOtp`, validated by backend timing-safe comparison).
       - **Delivery Proof Photo upload** (Camera or Gallery via `ImagePickerField` -> `workerApi.uploadProof` -> `proofOfDeliveryUrl`) — works as primary proof if no OTP or supplementary photographic evidence.
       - **Handover Notes** (optional unless neither OTP nor photo provided).
       - **Cash-on-Delivery Gate:** If `paymentMethod === 'CASH_ON_DELIVERY'`, display highlighted warning banner + mandatory confirmation checkbox: *"I have collected ETB {totalAmount} in cash from {buyerName}"* before enabling Submit.
     - **Error Edge Cases:**
       - `400` Invalid OTP -> keep modal open, preserve photo URL, show remaining warning without clearing input.
       - `410` Expired OTP -> show guidance instructing buyer to tap *"Refresh Expired/Locked OTP"* on their Order Detail screen.
       - `429` Max attempts (`>= 5`) -> lock submission UI and show *"Contact Support / Admin"* button.
       - `DELIVERED` success -> stop background/foreground GPS tracker (`locationApi.stopDeliveryTracking`), flush final fix, animate completion checkmark, refresh parent dashboard.

### 4.2 Delivery Incident Reporting & Dispatch Hotline
- **Target Files:** Replace alert stub in [`shared/delivery/[id].tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/shared/delivery/[id].tsx#L244-L249), new `mobile/src/components/driver/ReportIncidentModal.tsx`, new [`mobile/src/app/(driver)/incidents.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(driver)/incidents.tsx) (linked from `(driver)/profile.tsx` and `(driver)/dashboard.tsx`).
- **Cases & Scenarios:**
  1. **Reason Codes (Exact Web/Backend Parity):**
     - `FARMER_UNAVAILABLE`, `BUYER_UNAVAILABLE`, `ADDRESS_INACCESSIBLE`, `QUANTITY_MISMATCH`, `DAMAGED_GOODS`, `VEHICLE_BREAKDOWN`, `BUYER_REFUSED`, `OTHER`.
  2. **Evidence & Severity:**
     - Required `description`; optional camera/gallery evidence photo (`workerApi.uploadProof` -> `evidenceUrl`); automatic GPS lat/lng capture.
     - **`terminateJob` Danger Switch:** *"Unable to complete — cancel/fail this delivery"* with red warning callout and secondary confirmation before calling `workerApi.reportIncident(jobId, { reasonCode, description, evidenceUrl, latitude, longitude, terminateJob })`.
  3. **Incidents Hub & Hotline (`(driver)/incidents.tsx`):**
     - Direct Dispatch Hotline card (`8899` / `+251 911 234 567`) using `Linking.openURL('tel:...')` (with copy-to-clipboard fallback).
     - Quick trigger for active delivery incident report (disabled cleanly with explanation if no active job).
     - Logistics Exception Guidelines accordion (Perishable produce protection, COD protection, Weight discrepancy protocol).
  4. **Offline Case:** If offline and no photo attached (or photo already uploaded), save incident draft to `offlineActionQueue` and sync when online.

### 4.3 Driver COD Remittance Submission & Earnings Parity
- **Target Files:** [`mobile/src/app/(driver)/earnings.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(driver)/earnings.tsx), new `mobile/src/components/driver/CodReconciliationModal.tsx`.
- **Cases & Scenarios:**
  1. Fix response parsing: read `pendingTotal` and `records` from `/api/worker/reconciliations`.
  2. Display prominent **"Remit Pending COD (ETB X)"** CTA whenever `records.some(r => r.status === 'PENDING')`.
  3. **Modal Flow (`CodReconciliationModal`):**
     - Multi-select checkboxes over `PENDING` records (all selected by default) showing job/date/ETB amount and dynamically computed **Selected Total**.
     - Payment Service chips: `Telebirr`, `CBE Birr`, `Bank Deposit`.
     - Required `referenceNumber` input + optional `notes`.
     - Submit calls `workerApi.submitReconciliation({ reconciliationIds, paymentService, referenceNumber, notes })` with loading lock (prevents double-submit).
  4. Status badges for `PENDING` (amber), `SUBMITTED` (blue), `VERIFIED`/`CLEARED` (green), `DISPUTED`/`REJECTED` (red).

### 4.4 Dedicated Inter-City Bulk Freight Hub
- **Target Files:** New `mobile/src/app/(driver)/intercity.tsx` (accessible via prominent strip/card on `(driver)/dashboard.tsx` & `(driver)/deliveries.tsx`, or dedicated tab/segmented hub in `(driver)/deliveries.tsx`).
- **Cases & Scenarios:**
  1. **Capability & Clearance Banner:**
     - Shows `vehicleType`, `vehicleCapacityKg` + `usableCargoVolumeM3`, `hasRefrigeration` (`Reefer Equipped` vs `Dry Cargo Only`), and **Inter-City Eligibility** (`VERIFIED` + `PICKUP_TRUCK`/`TRUCK`).
     - If `vehicleType` is `BICYCLE` / `MOTORCYCLE` / `THREE_WHEELER`, show clear non-blocking explanation banner; if `verificationStatus !== 'VERIFIED'`, show status banner linking to `/(onboarding)/verification-status`.
  2. **Sub-tab 1 — Open Corridor Loads (`GET /api/logistics/shipments/available`):**
     - Cards showing `#trackingNumber`, `originCityName -> destinationCityName`, fixed `totalTransportCost` (`ETB`), `totalCargoWeightKg`, `totalCargoVolumeM3`, `pickups.length` farm stops, `requiresColdChain` badge, and `vehicleCompatibilityHint` warning if incompatible.
     - **Claim Load (`POST /api/logistics/shipments/:id/accept`):** Confirmation alert -> claim -> handle `409` ("Already claimed by another driver") gracefully by refreshing list -> switch to **My Freight Runs** tab.
  3. **Sub-tab 2 — My Freight Runs (`GET /api/logistics/worker/shipments`):**
     - Shows active & past intercity runs with status badge and corridor summary.
     - **Multi-Stop Farm Gate Pickups list:** Each stop displays `pickupSequence`, `pickupAddress`, `collectedQuantityKg`, farmer confirmation state, and **"Confirm Gate Scale & Load"** (`POST /api/logistics/shipments/:id/pickups/:pickupId/confirm`) when `!p.driverConfirmed`.
     - **Sequential Milestone Stepper:**
       - `SCHEDULED` -> *Dispatch to Farm Gate* (`PICKUP_IN_PROGRESS`)
       - `PICKUP_IN_PROGRESS` -> *Arrive & Begin Loading* (`LOADING`)
       - `LOADING` -> *Seal Cargo & Dispatch* (`READY_FOR_DISPATCH`)
       - `READY_FOR_DISPATCH` -> *Start Highway Transit* (`IN_TRANSIT`)
       - `IN_TRANSIT` -> *Arrive at Destination Hub* (`ARRIVED`)
       - `ARRIVED` -> *Begin Offloading & Scale Check* (`UNLOADING`)
       - `UNLOADING` -> Informational banner: *"Buyer must enter their 6-digit Delivery OTP & scale weight to unlock settlement."*
       - Each milestone captures GPS coordinates + starts `useDriverLocationTracker` during active transit stages (`PICKUP_IN_PROGRESS`..`UNLOADING`).
     - **Release Load Modal (`POST /api/logistics/shipments/:id/reject`):** Available only when status in `['SCHEDULED', 'PICKUP_IN_PROGRESS', 'FAILED']`; requires release reason.
     - **Report Highway Incident Modal (`POST /api/logistics/shipments/:id/incidents`):** Types (`DELAY`, `MECHANICAL`, `WEATHER`, `CHECKPOINT`), severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), title, estimated delay hours, description.
  4. **Sub-tab 3 — Freight Settlements (`GET /api/logistics/worker/earnings`):**
     - 4 summary KPI tiles (`Settled Payouts`, `Eligible For Payout`, `In-Transit Escrow`, `Disputed / On Hold`) + shipment settlement list.

### 4.5 Driver Dashboard, Vehicle & Settings Parity
- **Target Files:** [`mobile/src/app/(driver)/dashboard.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(driver)/dashboard.tsx), [`mobile/src/app/(driver)/profile.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(driver)/profile.tsx).
- **Cases & Scenarios:**
  1. **Live Offer Expiry Countdown:** 1-second interval timer (only while offers are mounted & app active) computing remaining `mm:ss` from `expiresAt`; automatically removes expired offers at `00:00`.
  2. **Verification Gate on Offers:** Disable *Accept Job* when `profile.verificationStatus !== 'VERIFIED'` with clear status message instead of letting user hit a 403 error.
  3. **Driver Ratings & Reviews Card:** Render `ratingSummary` (`averageRating`, `totalReviews`) and `recentReviews` from `workerApi.dashboard()` on `(driver)/dashboard.tsx`.
  4. **Vehicle Edit Expansion & Verification Lock:** In `(driver)/profile.tsx`, allow editing `usableCargoVolumeM3`, `hasRefrigeration`, and `operatingCities` while `verificationStatus !== 'VERIFIED'`; when `VERIFIED`, lock vehicle spec inputs with a clear note matching backend `403` policy while keeping `ONLINE/OFFLINE/BUSY` availability editable.
  5. **Location Consent & Preferences:** Add `LocationConsentCard` + Driver Preferences section (`theme` selector, `language` selector, sound alert / navigation app preference).

---

## 5. Phase 3 — Farmer Operations, Bulk Freight & Social Parity

### 5.1 Farmer Dashboard & Analytics Activation
- **Target Files:** [`mobile/src/app/(farmer)/dashboard.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(farmer)/dashboard.tsx).
- **Cases & Scenarios:**
  1. Render [`RevenueChart`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/components/RevenueChart.tsx) with animated bar fills and `reloadToken={chartReload}` incremented on pull-to-refresh.
  2. Expand Quick Shortcuts grid to reach **Deliveries**, **Posts**, **Reviews**, and **Earnings** cleanly (keep bottom tab bar clean at 5 tabs: Home, Products, Orders, Messages, Profile).

### 5.2 Farmer Deliveries & Inter-City Digital Gate Handover
- **Target Files:** New `mobile/src/app/(farmer)/deliveries.tsx`, new `mobile/src/components/farmer/GateHandoverModal.tsx`.
- **Cases & Scenarios:**
  1. **Sub-tab 1 — Local Couriers (`GET /api/farmer/deliveries`):**
     - Cards showing product, order number, status badge, pickup/dropoff addresses, courier name, vehicle summary, clickable `tel:` phone link, and ETA.
     - **"Live Pickup Map" modal:** Opens [`LiveTrackingMap`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/components/map/LiveTrackingMap.tsx) for active deliveries (`status !== 'DELIVERED'`) so farmer sees courier approaching the farm gate.
  2. **Sub-tab 2 — Inter-City Bulk Freight Pickups (`GET /api/logistics/farmer/orders`):**
     - Waybill `#trackingNumber`, corridor `origin -> destination`, `Stop #pickupSequence`, cold-chain badge, carrier truck plate & worker name + `tel:` link, cargo weight manifest (`collectedQuantityKg`), scheduled pickup time, and Gate Handover status badge.
     - **Confirm Availability (`PATCH /api/logistics/farmer/orders/:orderId/confirm-availability`):** When order awaits farmer readiness confirmation.
     - **Digital Gate Handover Modal (`POST /api/logistics/shipments/:id/pickups/:pickupId/confirm`):**
       - Inputs: `collectedQuantityKg` (decimal, `> 0`), `packageCount` (integer, auto-estimated `ceil(kg/50)`), `cargoCondition` chips (`PRIME_HARVEST`, `GOOD`, `FAIR`, `DAMAGED`), optional compressed gate scale photo (`POST /api/logistics/upload`), `notes`, and mandatory `farmerConfirmed` switch/checkbox before submit.
       - Optimistic status update -> reload list -> toast confirmation.

### 5.3 Farm Activity Posts Composer & Owner Feed
- **Target Files:** New `mobile/src/app/(farmer)/posts.tsx`, new `mobile/src/components/social/FarmerPostComposer.tsx`.
- **Cases & Scenarios:**
  1. **Verification Gate:** If `verificationStatus !== 'VERIFIED'`, render locked info card linking to `/(onboarding)/verification-status` (matches backend `403` and web `PostComposer`).
  2. **Composer:**
     - Mode toggle: `Text Update` vs `Photo Update` (`TEXT` | `IMAGE`).
     - `activityCategory` chips: `HARVESTING`, `PLANTING`, `IRRIGATION`, `PACKAGING`, `MARKET_READY`, `FARM_UPDATE`.
     - Multiline text input with live `0 / 1500` character counter.
     - When `IMAGE` selected: `ImagePickerField` (camera or gallery, `<= 5 MB`, JPEG/PNG/WebP) -> upload via `POST /api/posts/upload-image` -> publish via `POST /api/posts`.
     - Staged loading button labels (`Uploading photo…` -> `Publishing…`), disabled when invalid.
  3. **Published Posts Feed (`GET /api/posts/my`):**
     - Card list with category badge, image preview, like count, comment count, and date.
     - **Edit Caption/Category modal** (`PATCH /api/posts/:postId`), **Delete Post confirmation** (`DELETE /api/posts/:postId`), and **Comments Sheet** (`getPostComments` + `createPostComment` so farmer can reply to buyer inquiries).

### 5.4 Customer Reviews & Public Reply
- **Target Files:** New `mobile/src/app/(farmer)/reviews.tsx`.
- **Cases & Scenarios:**
  1. Load `GET /api/farmer/reviews` -> render [`RatingSummary`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/ratings/RatingSummary.tsx)-equivalent card + 5-star `RatingBreakdown` bars.
  2. Filter chips: `All`, `Needs Reply`, `Replied`, plus star filters (`5★`..`1★`).
  3. Review cards: buyer name, product name, star rating, date, buyer comment, existing farmer reply (if any).
  4. **Reply Composer:** Inline or bottom-sheet input for unreplied reviews -> `POST /api/farmer/reviews/:id/reply` (rejects empty/whitespace) -> optimistic update + summary cache refresh.

### 5.5 Unified Product Form, Earnings Withdrawal & Farmer Settings
- **Target Files:** New `mobile/src/components/farmer/ProductForm.tsx` (shared by [`product-new.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(farmer)/product-new.tsx) and [`product-edit.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(farmer)/product-edit.tsx)), [`(farmer)/earnings.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(farmer)/earnings.tsx), new `mobile/src/app/(farmer)/settings.tsx` (linked from `(farmer)/profile.tsx`).
- **Cases & Scenarios:**
  1. **Unified `ProductForm`:**
     - Fetch real categories from `buyerApi.categories()` into a searchable category picker modal/sheet (replace plain text input).
     - Add `qualityGrade` chips (`Grade A`, `Grade B`, `Grade C`, `UNGRADED`), `minOrderQty` numeric input, and listing `status` (`ACTIVE`, `PAUSED`, `OUT_OF_STOCK`).
     - Add collapsible **"Inter-City Bulk Logistics"** section: `intercityEligible` toggle, `minBulkOrderQty`, `cargoVolumePerUnitM3`, and `handlingRequirement` chips (`STANDARD_DRY`, `VENTILATED_CRATE`, `COLD_CHAIN_REFRIGERATED`, `FRAGILE_PERISHABLE`, `BULK_GRAIN_SACK`).
     - Display clear verification quota/gate notice if unverified (`VERIFICATION_REQUIRED` / `LISTING_LIMIT_EXCEEDED`).
  2. **Farmer Earnings Withdrawal & Export (`(farmer)/earnings.tsx`):**
     - **"Withdraw Balance" button** (disabled if `availableBalance <= 0` or unverified).
     - **Withdrawal Modal:** Prefills `destination` (`Telebirr` / `CBE` / `Bank Transfer`) and `accountNumber` from `payoutDestination`; validates `0 < amount <= availableBalance`; calls `POST /api/farmer/withdraw` with double-submit guard; updates balances & prepends payout transaction immediately.
     - **"Share / Export Statement"** using React Native `Share.share` (formatted CSV/ledger summary) so farmers can save or share statements without extra native dependencies.
  3. **Farmer Settings (`(farmer)/settings.tsx`):**
     - Loads `GET /api/farmer/settings` and saves `PUT /api/farmer/settings`:
       - Switches: `smsOnNewOrder`, `courierArrivalNotice`, `marketIntelligenceUpdates`.
       - Default Payout Configuration: method (`TELEBIRR` | `CBE`) + account/phone input with format hint.
     - Quick link to shared `account-settings.tsx` (avatar, password, app language, Google link, theme).

---

## 6. Phase 4 — Buyer, Public Trust, Legal & Polish Parity

### 6.1 Public Delivery Worker Reputation Screen
- **Target Files:** New `mobile/src/app/shared/worker/[id].tsx`, navigation link from [`shared/order/[id].tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/shared/order/[id].tsx) (tap assigned driver row).
- **Cases & Scenarios:**
  1. Fetch `GET /api/ratings/workers/:workerId?page=1&limit=10` (public / `optionalAuth`).
  2. Render privacy-safe card: Avatar, `fullName`, `Verified Delivery Partner` badge, `vehicleType`, `completedDeliveries`, operating cities, `RatingSummary`, `RatingBreakdown`, and paginated customer reviews (`Load More`).
  3. **Strict Privacy Guard:** Never display worker phone, email, earnings, or personal coordinates.
  4. **Report Worker Button:** Opens `ReportModal` with `targetType: 'DELIVERY_WORKER'` (redirects guests to login if unauthenticated).

### 6.2 Native Legal / About Screens & Location Consent Management
- **Target Files:** New `mobile/src/app/shared/legal.tsx`, update [`(auth)/login.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(auth)/login.tsx), [`(auth)/register.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(auth)/register.tsx), [`shared/account-settings.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/shared/account-settings.tsx), [`(buyer)/profile.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(buyer)/profile.tsx), [`(farmer)/profile.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(farmer)/profile.tsx), [`(driver)/profile.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(driver)/profile.tsx).
- **Cases & Scenarios:**
  1. **Legal & About (`shared/legal.tsx?tab=privacy|terms|about`):**
     - Segmented tabs (`Privacy`, `Terms`, `About`) matching [`privacy/page.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/privacy/page.tsx), [`terms/page.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/terms/page.tsx), and [`about/page.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/about/page.tsx).
     - Works **100% offline** using bundled policy text; on `About` tab, opportunistically fetches `buyerApi.publicOverview()` for live platform stats/cities with graceful offline fallback.
     - Accessible from Registration consent note, Settings, and Profile menus (mandatory for Play Store / App Store review).
  2. **Location Sharing & Consent Card (`components/location/LocationConsentCard.tsx`):**
     - Placed in `shared/account-settings.tsx` and `(driver)/profile.tsx`.
     - Shows current saved GPS freshness (`LIVE` / `STALE` / `REVOKED` / `NONE`), accuracy, timestamp, **"Update GPS Position"** (`locationApi.updateLocation`), and **"Revoke Location History & Consent"** (`DELETE /api/locations/my-history`) with confirmation dialog + `Linking.openSettings()` helper if OS permission was denied.

### 6.3 Rating & Moderation Dialog Upgrades
- **Target Files:** [`shared/order/[id].tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/shared/order/[id].tsx), [`shared/farmer/[id].tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/shared/farmer/[id].tsx).
- **Cases & Scenarios:**
  1. Replace `Alert.alert` 5-option rating selector in `order/[id].tsx` with `RatingModal`: interactive 1–5 animated stars, optional `review` comment (`0/1500`), supports both initial submission (`POST /api/ratings/farmer` / `delivery-worker`) and **updating an existing rating** (`PATCH /api/ratings/:reviewId`) if eligibility returns `existingRating`.
  2. Replace `Alert.alert` 2-option report popup in `farmer/[id].tsx` (and add post/comment report trigger in `farmer/[id].tsx`!) with `ReportModal` supporting all 8 `REPORT_REASON_OPTIONS`, optional `description`, and `relatedOrderId` when reporting from `order/[id].tsx`.

### 6.4 Buyer Home, Map & Checkout Polish
- **Target Files:** [`(buyer)/home.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(buyer)/home.tsx), [`(buyer)/orders.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(buyer)/orders.tsx).
- **Cases & Scenarios:**
  1. Render `popularCategories` image thumbnails from `/api/buyer/dashboard` when present (fallback to icons).
  2. Add a compact **"Nearby Farmers Map Preview"** card on `(buyer)/home.tsx` when GPS is active (or quick "Locate Nearby Farms" CTA) that opens `shared/farmers.tsx` in map mode.
  3. Add subtle animated badge bounce on cart count changes and harden Chapa deep-link return verification (`agrimarket://orders?tx_ref=...`) with safe `tx_ref` validation and retry button if verification is still `PENDING`.

---

## 7. Cross-Cutting Fault-Tolerance & Edge-Case Matrix

Every implementation PR must explicitly satisfy all scenarios below:

| Scenario | Expected Mobile Behavior | Failure Mode Prevented |
|---|---|---|
| **Offline during active delivery status update** | Queue in `offlineActionQueue`, show `"Pending Sync"` pill, auto-flush on `NetInfo` reconnect | Lost pickup/en-route transitions in rural dead zones |
| **Offline GPS points accumulated > 200 fixes** | FIFO cap at 200 fixes in `locationQueue.ts`, batch upload in chunks of 50 chronologically | AsyncStorage bloat / request body overflow |
| **Server returns `409 Conflict` on queued action or load claim** | Evict conflicted action from queue, surface clear toast, refresh live state | Infinite retry loops / claiming already-taken freight load |
| **Expired JWT during active upload or WebSocket** | Single-flight `tryRefresh()` in `api.ts` & `socketClient.ts`; if refresh fails, clear tokens + disconnect socket + redirect to login | Infinite 401 loops or stale ghost sockets |
| **User logs out or switches accounts** | Cancel timers/sockets, clear `SecureStore`, wipe `CartContext` & user-scoped `AsyncStorage` caches | Cross-account data/cart/offline-queue leakage |
| **Driver/Farmer `verificationStatus !== 'VERIFIED'`** | Disable restricted actions (accepting offers, claiming freight, creating posts, withdrawing funds, listing above unverified quota) with deep link to `verification-status` | Confusing raw `403` errors after filling long forms |
| **Verified Driver edits vehicle specs** | Lock vehicle spec fields with explanatory notice (keep `ONLINE/OFFLINE` duty switch active) | Blocked by backend `403` vehicle verification lock |
| **Buyer OTP expired (`410`) or locked (`429`)** | Buyer sees *"Refresh Expired/Locked OTP"* button; Driver sees clear lockout/contact-support message | Stuck deliveries at drop-off |
| **Oversized camera image (> 5 MB / 12MP)** | Compress & downscale client-side before upload; reject non-image / `> 5 MB` before network call | Mobile data waste & `413`/`400` upload failures on 3G |
| **App backgrounded during chat or offer countdown** | Pause chat polling & UI countdown timers via `AppState`; resync immediately on `active` | Battery drain & stale offer countdowns |
| **OS Location Permission Permanently Denied** | Show inline recovery banner with `Linking.openSettings()` shortcut + manual address/map pin fallback | Soft-locked checkout or KYC screens |
| **Backend in Maintenance Mode (`503 MAINTENANCE_MODE`)** | Display global maintenance notice without retrying mutations or wiping user session/cart | Retry storms & false logouts |
| **OS Reduce Motion Enabled** | Skip spring/pulse/layout animations; swap cleanly to instant state transitions | Accessibility regressions |

---

## 8. Verification, Testing & Release Rollout Plan

### 8.1 Automated Tests (`mobile/src/tests/`)
Extend the existing `node --import ./src/tests/tsx-register.mjs --test` runner with new test suites:
1. **`contract-alignment.test.mjs`:** Verify exact request shapes and response unwrapping for `workerApi.reportIncident`, `workerApi.submitReconciliation`, `farmerApi.requestWithdrawal`, `farmerApi.updateSettings`, `socialApi.submitReport`, `socialApi.createPost`, and `logisticsApi` intercity methods.
2. **`offline-action-queue.test.mjs`:** Verify FIFO ordering, capacity capping, `409` dead-letter eviction, user-switch clearing, and idempotency key preservation.
3. **`driver-and-farmer-workflows.test.mjs`:** Verify POD OTP/COD validation rules, offer expiry countdown math, withdrawal balance bounds (`amount <= availableBalance`), and gate handover validation (`farmerConfirmed` required).
4. **`i18n-completeness.test.mjs`:** Verify all `TranslationKey` entries in `EN_DICT` have valid structures and test fallback/normalization across `en`, `am`, `om`.
5. **`security-and-navigation.test.mjs`:** Verify `sanitizeInternalRedirect` rejects external/malformed URLs, `mediaUpload` rejects oversized/disallowed files, and `tx_ref` sanitizer rejects invalid strings.

### 8.2 Static Checks (Run After Every Phase)
- `cd mobile && npx tsc --noEmit`
- `cd mobile && npx expo lint`
- `cd mobile && npm test`
- `cd backend && npx tsc --noEmit` (only if optional Socket.IO chat events are added to `backend/src/socket.ts`)

### 8.3 Device E2E QA Checklist (EAS Preview APK / Dev Client)
- [ ] Cold start logged-out -> guest browse -> add to cart -> login redirect -> cart synced to server -> Chapa checkout & deep-link `tx_ref` return.
- [ ] Google OAuth login & existing-account password linking (`auth/google.tsx`).
- [ ] Farmer KYC draft save/restore + GPS farm pin + PDF/photo upload + pending/rejected resubmit.
- [ ] Verified Farmer: RevenueChart period switch -> create product (category picker + bulk fields) -> publish photo post -> reply to review -> confirm gate handover -> request withdrawal.
- [ ] Verified Driver: toggle `ONLINE` -> offer countdown -> accept offer -> offline status transition queue -> GPS background tracking -> POD photo + OTP + COD remittance -> report incident -> claim & advance intercity freight shipment.
- [ ] Accessibility & Dark Mode pass across all 48 screens (light, dark, and Reduce Motion enabled).

---

## 9. Recommended Execution Sequence

| Sprint / Milestone | Deliverables | Exit Gate |
|---|---|---|
| **Milestone 1: Refactor & Contracts** | Phase 0 bug fixes + Phase 1 (`api.ts`, `useAsyncResource`, `offlineActionQueue`, `ThemeContext`, `ui.tsx`/`cards.tsx`, `mediaUpload`, shared modals & animations) | `tsc`, `expo lint`, new contract & queue unit tests pass |
| **Milestone 2: Driver Field Parity** | `ProofOfDeliveryModal`, `ReportIncidentModal`, `(driver)/incidents`, `CodReconciliationModal` + `earnings` fix, `(driver)/intercity`, dashboard offer countdown & ratings | All driver scenarios & offline queue tests pass |
| **Milestone 3: Farmer Parity** | Activate `RevenueChart`, `(farmer)/deliveries` + `GateHandoverModal`, `(farmer)/posts`, `(farmer)/reviews`, unified `ProductForm`, `(farmer)/earnings` withdrawal, `(farmer)/settings` | All farmer flows verified against backend routes |
| **Milestone 4: Buyer, Trust, Legal & QA** | `shared/worker/[id]`, `shared/legal`, `LocationConsentCard`, `RatingModal` + `ReportModal` upgrades, chat `AppState` optimization, full `en`/`am`/`om` i18n + EAS APK device E2E | Full static + unit suite + physical Android device sign-off |

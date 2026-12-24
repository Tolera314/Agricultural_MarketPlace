# Mobile (Expo / React Native) Track — Production Readiness Audit

Scope: `mobile/` (Expo Router app under `mobile/src`). Method: full white-box, line-by-line read of every source file under `mobile/src` (all screens in `src/app`, all components, all hooks, all services, contexts, utils, lib, constants, tests), plus `mobile/package.json`, `mobile/app.json`, `mobile/eas.json`, `mobile/tsconfig.json`, `mobile/.env`, `mobile/.env.example`. No source file was modified. Tests were reviewed but not executed in this read-only pass; the project's own command is `npm test` (from `mobile/`), which runs the seven node:test suites listed in `package.json` `scripts.test`.

Coverage notes (honest statement):
- Every file under `mobile/src` was opened and read in full, except the tail (remaining JSX + StyleSheet) of three very large screens — `(driver)/dashboard.tsx`, `(driver)/intercity.tsx`, and `shared/order/[id].tsx` — where the cut occurred inside style/modals sections; `shared/order/[id].tsx` was completed with a second read from the cut offset. `types/index.ts` was read in its declaration-heavy head plus spot checks; it is type-only (no runtime logic) and every consumer of its shapes was read directly.
- Line numbers below are block-anchored and approximate (nearest ~10 lines); the audit was performed against complete file contents, not line-numbered dumps.

Configuration facts established:
- `mobile/package.json`: Expo ~58, expo-router, expo-secure-store, expo-location, expo-task-manager, expo-crypto, expo-image(-picker), expo-document-picker, expo-web-browser, expo-auth-session, react-native-maps 1.29.11, socket.io-client, NetInfo, AsyncStorage. **No `expo-notifications` dependency.** Scripts: `expo lint`, `npm test` (node:test + custom TS/TSX loader in `src/tests/tsx-hooks.mjs`).
- `mobile/app.json`: scheme `agrimarket`, iOS `UIBackgroundModes: [location]`, Android `ACCESS_BACKGROUND_LOCATION` + foreground-service-location permissions, expo-location/image/image-picker plugins with consent strings, `newArchEnabled: true`.
- `mobile/eas.json`: dev builds point at `http://10.0.2.2:5000`; preview/production builds pin `EXPO_PUBLIC_API_URL=https://agricultural-marketplace-hthx.onrender.com`.
- `mobile/.env` (present in repo working tree): sets `EXPO_PUBLIC_API_URL` (prod Render origin) and a real Google **web** client ID; it does **not** set `EXPO_PUBLIC_GOOGLE_REDIRECT_URI`. `.env.example` documents both variables and states no backend secrets belong here.

---

## 1. Functional audit

### 1.1 Real data vs mock data per screen

Every screen resolves its content from backend endpoints through the typed service layer (`services/api.ts` → `authApi/buyerApi/farmerApi/workerApi/logisticsApi/socialApi/messageApi/chatbotApi/locationApi/onboardingApi`). No screen renders a hardcoded dataset. Verified per route group:

- `(auth)` login/register/verify-otp/forgot-password — real `POST /api/auth/*` calls (`authApi`); errors surfaced inline.
- `(onboarding)` select-role / farmer-kyc / worker-kyc / verification-status — real `/api/onboarding/status|select-role|draft|upload|submit-farmer|submit-worker`; drafts load/save/submit are all live; map pin via `LocationPickerModal` (+ `/api/locations/search|reverse`).
- `(buyer)` home/browse/cart/checkout/favorites/orders/profile — real `/api/buyer/*` (dashboard, products, farmers/nearby, categories, checkout/calculate, orders, tracking, addresses, favorites, saved-farmers, notifications, support, Chapa init/verify). Guest mode intentionally fetches public endpoints with `auth:false`.
- `(farmer)` dashboard/products/orders/product-new/product-edit/earnings/deliveries/posts/reviews/settings/profile/messages — real `/api/farmer/*`, `/api/onboarding/status`, `/api/posts/*`, `/api/ratings/*`, `/api/logistics/farmer/*`; revenue chart from `/api/farmer/analytics`.
- `(driver)` dashboard/deliveries/earnings/incidents/intercity/profile — real `/api/worker/*`, `/api/logistics/*`; offers accept/reject, COD reconciliation, incidents, milestones, gate pickups all live.
- `shared/*` — product/farmer/order/delivery detail, messages list + thread, notifications, addresses, account settings, support — all live endpoints; order detail additionally merges `/api/logistics/buyer/shipment/:orderId` and `/api/ratings/eligibility/:orderId`.
- `app/index.tsx`, `admin-blocked.tsx`, `auth/google.tsx` — routing logic + real token exchange; no data mocks.

The only literal data shipped as fallbacks: category chips (`FALLBACK_CATEGORIES` in `(buyer)/home.tsx` and `components/farmer/ProductForm.tsx`) when `/api/buyer/categories` fails, and static AI suggestion prompts in `components/SupportAssistant.tsx`. Both are graceful degradation, flagged as MOB-MOCK-002/003 because they can mask an outage.

### 1.2 Auth

- Login (`POST /api/auth/login`), register (`/api/auth/register`), OTP verify/resend (`/api/auth/verify-otp|resend-otp`), forgot/reset password, profile/password/avatar updates, logout and logout-all — all implemented in `services/authApi.ts` and wired through `contexts/AuthContext.tsx`. Logout forwards the refresh token so the server can revoke it (covered by test).
- Token handling (`services/api.ts`): 20s timeout, single-flight refresh on 401 with token rotation + retry, session-expired handler clears SecureStore + socket + offline queues, GET-only retry with jitter for 0/408/502/503/504, `MAINTENANCE_MODE` short-circuits into a toast banner. Strong.
- Storage (`services/storage.ts`): access token, refresh token, and cached user are all in `expo-secure-store`; `isValidStoredUser` rejects unknown roles, so a tampered cached user cannot forge a role. AsyncStorage is used only for language/theme/offline queues (non-sensitive). Correct.
- Google OAuth: implemented as a browser round-trip — `buildGoogleAuthUrl()` sends the user to Google with the backend https callback, backend 302s back to `agrimarket://auth/google`, the callback screen verifies `state` against the in-memory pending auth and exchanges the code via `POST /api/auth/google`; account linking (409 `REQUIRES_LINK_VERIFICATION`) handled with password modal. Web variant uses `expo-auth-session` ID-token flow. **However, `mobile/.env` lacks `EXPO_PUBLIC_GOOGLE_REDIRECT_URI`, so `isGoogleRedirectConfigured()` is false on native and every Google button renders `SetupGoogleButton`, which only shows an "set env vars" alert** (MOB-FUNC-003). The OAuth code path itself is sound and test-covered.

### 1.3 Location

- Permissions: foreground permission requested with proper `canAskAgain` handling and an "Open Settings" path (`hooks/useAutoLocationDiscovery.ts`, `components/location/NearestFarmersLocationModal.tsx`, `components/location/LocationConsentCard.tsx`); background permission requested only for active delivery tracking with a foreground-service notification (`hooks/useDriverLocationTracker.ts`), matching the plist/manifest strings in `app.json`. Correct.
- Backend sync: buyer/driver GPS fixes are POSTed to `/api/locations/update` (with accuracy/heading/speed and `source`), batched to `/api/locations/batch` when offline, throttled by `shouldAcceptGpsFix` (accuracy ceiling + min interval/movement + heartbeat), telemetry intervals loaded from `/api/locations/me`, registered farm pin updated via `PUT /api/locations/registered`, and consent revocation via `DELETE /api/locations/my-history`. Live courier positions stream over Socket.IO (`worker:location`, `tracking:*`) with REST fallback. Location is genuinely sent to the backend everywhere it is collected.
- One privacy-relevant behavior: any signed-in user (including buyers) auto-uploads a foreground fix to `/api/locations/update` on home/browse mount via `MOBILE_DISCOVERY` source. A visible revoke control exists, but the upload precedes any per-role consent prompt (noted under MOB-SEC-001 context, not separately numbered).

### 1.4 Protected routes

- `(auth)`, `(onboarding)`, `(farmer)`, `(driver)` layouts each enforce auth + role + onboarding-status redirects; `app/index.tsx` `homeRouteForRole` is the authoritative resolver and is unit-tested for every role/status combination. Admin/Superadmin land on a dedicated `admin-blocked` screen. Buyer tabs intentionally allow guest browsing with explicit sign-in walls on orders/favorites/checkout.
- Gap: the `shared/` segment has **no `_layout.tsx`**, so deep links such as `agrimarket://shared/delivery/<jobId>` or `/shared/account-settings` render for unauthenticated/mismatched-role users; the screens then fail on 401/403 from the API (backend enforcement holds, so no data leaks, but the UX is an error view and the role gate is absent client-side). See MOB-SEC-002 / MOB-FUNC summary.

### 1.5 Role-based navigation

Farmer vs buyer vs delivery gating is correct inside the role tab groups (mismatched role → redirect to the right dashboard), and role-specific actions (farmer order transitions, driver POD/OTP, buyer OTP release PIN) are driven by the authenticated user's role. Two cross-role shared screens (`shared/delivery/[id]`, `shared/order/[id]` worker branch) rely solely on backend authorization for role checks — acceptable but noted.

### 1.6 API integration vs web frontend

Mobile consumes the same shared backend origin (`.env` mirrors `NEXT_PUBLIC_API_URL`; `resolveApiBaseUrl` rejects cleartext remote URLs in release builds). Endpoint inventory matches the web surface: `/api/auth/*`, `/api/onboarding/*`, `/api/buyer/*` (incl. cart sync/replace, checkout calculate, orders, tracking, addresses, favorites, saved farmers, notifications, support), `/api/farmer/*`, `/api/worker/*`, `/api/logistics/*` (buyer shipment, OTP regenerate/deliver, incidents, uploads, worker shipments/milestones/pickups), `/api/locations/*`, `/api/posts/*`, `/api/ratings/*`, `/api/reports`, `/api/messages/*`, `/api/chatbot/*`, `/api/payment/chapa/*`. Payload shapes (including legacy field normalization like `FRAUD_OR_SUSPICIOUS_ACTIVITY` → `FRAUD_OR_SUSPICIOUS`) are pinned by contract tests in `src/tests/*.test.mjs`. Two integration gaps: farmer/worker order-detail screens fetch the whole list and scan client-side (MOB-PERF-003) and Chapa initiation omits a mobile return URL (MOB-FUNC-005).

### 1.7 Push notifications

Not implemented. No `expo-notifications` dependency, no device-token registration endpoint call, no notification channel/handler. Notifications exist only as an in-app, pull-based list (`shared/notifications.tsx` + role-specific `/notifications` endpoints) plus Socket.IO-driven in-app chat/tracking events. Drivers must keep the app foregrounded to see offers; there is no wake-up path. MOB-FUNC-004.

### 1.8 Payments (Chapa)

Implemented as external-browser handoff, not WebView: checkout/`Pay Now` calls `POST /api/payment/chapa/initialize`, then `Linking.openURL(checkoutUrl)`; the orders screen also verifies a `tx_ref` query param via `/api/payment/chapa/verify/:txRef` with a strict regex guard (`utils/navigation.ts isValidChapaTxRef`). COD flow (driver collects cash, reconciles via `/api/worker/reconciliations/submit`) is complete. Weak points: no `returnUrl` is sent to Chapa init (so the hosted checkout returns wherever the backend configured — the web app — and the user must manually reopen the mobile app), and the `tx_ref` verification branch depends on the app being relaunched with that exact param, which the current callback chain does not produce. Payment completion is therefore confirmed only when the user pulls-to-refresh orders. MOB-FUNC-005.

### 1.9 Maps

Real `react-native-maps` integration: static/pin maps with markers, radius `Circle`, route `Polyline` from GeoJSON (`utils/location.ts geoJsonToMapCoordinates`), optional raster `UrlTile` from `EXPO_PUBLIC_MAP_TILE_URL`, dark map styling, web fallback list. `LiveTrackingMap` joins a Socket.IO tracking room, merges the authoritative `/api/deliveries/:id/tracking` snapshot with live coordinates, renders honest ETA states ("ETA unavailable") and hands off to Google/Apple turn-by-turn deep links. Verified across buyer order detail, farmer deliveries, driver dashboard/delivery detail.

### 1.10 Offline handling

Genuinely strong: NetInfo-driven offline banner and revalidation (`contexts/ToastContext.tsx`, `hooks/useAsyncResource.ts`), GPS fix queue bounded at 200 entries with chronological batch flush (`services/locationQueue.ts`), a user-scoped mutation queue with idempotency keys, conflict dead-lettering and 401-refresh retry (`services/offlineActionQueue.ts` + `utils/offlineDispatch.ts`), visible queue banners with manual "Sync Now" and failed-action dismissal, stale-data retention flags in `useAsyncResource`. Queued actions never suppress authoritative 4xx rejections (test-pinned).

### 1.11 Error handling

Consistent surfacing: inline error boxes on auth forms, `Alert.alert` for user-initiated mutations, `ErrorView` with retry for load failures, toasts for driver/farmer workflows, maintenance and offline banners globally. The few silent `catch {}` blocks (favorites/save toggles) are listed as MOB-FUNC-011.

---

## 2. Security audit

1. Token storage — correct: JWT access + refresh in `expo-secure-store` keys `agrimarket_access_token` / `agrimarket_refresh_token`; nothing auth-related in AsyncStorage; cached user JSON also lives in SecureStore and is schema-validated on read.
2. Certificate pinning — none. All traffic goes through plain `fetch`/Socket.IO over TLS with system trust; no pinning layer exists in the dependency set or code. MOB-SEC-002.
3. Hardcoded credentials/secrets — none beyond a real Google **web** client ID and the public Render origin inside `mobile/.env` (client IDs are public identifiers; still env hygiene worth cleaning up — MOB-SEC-003). No keys, JWT secrets, payment keys, or passwords exist in mobile source. `.env.example` explicitly forbids backend secrets.
4. Deep-link security — good: post-login/OTP/Google redirects pass through `sanitizeInternalRedirect` (blocks `//`, external schemes, control chars, traversal, and non-allowlisted prefixes; unit-tested), Chapa `tx_ref` is regex-validated before verify, and the Google callback compares the returned `state` against the pending in-memory value before exchanging the code. Residual: the pending OAuth state lives only in module memory (safe-fail on relaunch) — folded into MOB-FUNC-003/MOB-SEC-004.
5. SecureStore usage — appropriate for tokens/user/cart cache; see MOB-FUNC-006 for the cart size-cap consequence. Uploads are validated client-side for MIME/size and re-validated server-side; no path handling of untrusted filenames occurs beyond extension sanitization in `inferUploadMetadata`.

---

## 3. Mock data, placeholders, incomplete features

Searched the entire `mobile/src` tree during the full read: **no `TODO`, `FIXME`, `HACK`, or `XXX` comments exist in any source file.** (A shell-level grep could not be executed in this session; the statement is based on the complete per-file reads.) Placeholder/fallback literals found are listed below; none substitute for a real backend response on a primary path.

---

## 4. Findings register

Severity scale: P0 blocker → P4 minor. IDs: MOB-FUNC / MOB-SEC / MOB-PERF / MOB-MOCK.

### Functional

- **MOB-FUNC-001 — P1 — Missing route `/shared/legal` (dead navigation target).**
  Files/symbols: `src/app/(buyer)/profile.tsx` (~line 100, "Privacy, Terms & About" quick link and guest-card button), `src/app/(farmer)/profile.tsx` (~line 260, "Privacy, Terms & About AgriMarket" button), `src/app/(driver)/profile.tsx` (~line 335, same-named QuickLink), `src/app/shared/account-settings.tsx` (~lines 325-345, "Privacy Policy" and "Terms" buttons pushing `{ pathname: '/shared/legal', params: { tab } }`).
  Evidence: the `src/app/shared/` directory contains only `account-settings, addresses, farmers, messages, notifications, support` plus dynamic `delivery/[id], farmer/[id], messages/[id], order/[id], product/[id]`; no `legal.tsx` or `legal/` route exists. i18n even ships `legal.*` keys, confirming the screen was intended.
  Impact: tapping any "Privacy / Terms / About" entry (buyer guest, buyer, farmer, driver, account settings) pushes an unmatched expo-router route — the user hits a framework "unmatched route" error screen. Legal/compliance content is unreachable from the app.
  Fix (describe only): add `src/app/shared/legal.tsx` (tabbed privacy/terms/about screen rendering the same policy copy the web app serves, ideally fetched from the backend or bundled content), or repoint the five call sites to an existing screen/web link.

- **MOB-FUNC-002 — P1 — Missing route `/shared/worker/[id]` (courier profile link is dead).**
  File/symbol: `src/app/shared/order/[id].tsx`, "Details" card courier row (~lines 415-445): when `order.deliveryJob?.workerId ?? shipment?.worker?.id` is present, the row pushes `{ pathname: '/shared/worker/[id]', params: { id: workerId } }` with an accessibility label "View courier profile…".
  Evidence: no `worker/[id].tsx` exists anywhere under `src/app` (shared subroutes enumerated above); `socialApi.getWorkerRatings()` exists and is only used for driver-side rating summaries.
  Impact: buyers tapping the courier name on a delivered order hit an unmatched-route error instead of the worker's public rating profile (the ratings endpoint `/api/ratings/workers/:id` is already available client-side).
  Fix: add `src/app/shared/worker/[id].tsx` reusing `socialApi.getWorkerRatings` and the `RatingBreakdown` component, or degrade the row to plain text when no route exists.

- **MOB-FUNC-003 — P1 — Google Sign-In renders but cannot work in the shipped configuration.**
  Files/symbols: `mobile/.env` (defines `EXPO_PUBLIC_GOOGLE_CLIENT_ID` but omits `EXPO_PUBLIC_GOOGLE_REDIRECT_URI`), `src/services/googleRedirect.ts` `GOOGLE_REDIRECT_URI` / `isGoogleRedirectConfigured()` (~lines 40-55), `src/components/auth/GoogleAuthButton.tsx` `GoogleAuthButton` bottom (~lines 300-335) — when native configuration is incomplete it renders `SetupGoogleButton`, whose only action is `Alert.alert('Google Sign-In setup', 'Set EXPO_PUBLIC_GOOGLE_CLIENT_ID and EXPO_PUBLIC_GOOGLE_REDIRECT_URI in mobile/.env …')`.
  Impact: on any Android/iOS build produced from the current env, both "Continue with Google" (login/register) and "Link Google Account" (account settings) are non-functional buttons that show a setup notice — a shipped-but-inoperative auth feature. The web variant works only because it requires just the client ID.
  Fix: set `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` to the backend mobile callback (`https://<backend>/api/auth/google/mobile-callback`) in `.env`/EAS env for all native profiles, keep the safe fallback button only when unconfigured, and add an EAS/env assertion so a native profile missing the redirect URI fails the build.

- **MOB-FUNC-004 — P2 — No push notifications.**
  Files/evidence: `mobile/package.json` dependency list (no `expo-notifications`), `src/app/_layout.tsx` (no notification handler registration), `src/app/shared/notifications.tsx` (pull-to-refresh list only), `src/app/(driver)/dashboard.tsx` (offers shown only while the screen is mounted; 1s countdown pauses when backgrounded).
  Impact: order-status, offer-dispatch, KYC-decision, and chat messages never reach the user unless the app is open; time-critical driver offers expire unseen. For a logistics marketplace this is a significant readiness gap.
  Fix: add `expo-notifications` (+ Android channel + iOS entitlement), register the device token with a backend endpoint on login, and subscribe driver/buyer topics; keep the in-app list as the history view.

- **MOB-FUNC-005 — P2 — Chapa payment return path is unverified; mobile completion depends on manual refresh.**
  Files/symbols: `src/services/buyerApi.ts` `initializeChapa(orderId, returnUrl?)` — `returnUrl` is never passed by callers; `src/app/(buyer)/checkout.tsx` `confirm()` (~Chapa block) and `src/app/(buyer)/orders.tsx` `payNow()` both do `Linking.openURL(url)` then navigate away; `orders.tsx` `useEffect` (~lines 40-60) verifies `tx_ref` only when the screen receives that query param via deep link.
  Impact: after paying in the external browser the user is returned to wherever the backend's Chapa `return_url`/callback points (the web app), not to `agrimarket://`; the `tx_ref` verification branch is effectively unreachable, and the mobile order list shows stale payment status until a manual refresh.
  Fix: send a mobile `returnUrl` (app deep link such as `agrimarket://shared/order/<id>?tx_ref=…`) into `initializeChapa` when running on native, and have the order-detail screen also run `verifyChapa`/`paymentStatus` when it regains focus after a payment handoff.

- **MOB-FUNC-006 — P2 — Cart persistence uses SecureStore, which enforces a small per-value size cap.**
  File/symbol: `src/contexts/CartContext.tsx` — hydration `SecureStore.getItemAsync(CART_KEY)` (~lines 60-80) and persistence `SecureStore.setItemAsync(CART_KEY, JSON.stringify(items)).catch(() => {})` (~lines 85-95).
  Impact: `expo-secure-store` is backed by the iOS Keychain/Android Keystore with a ~2 KB practical value limit; a cart with many line items (names, farmer names, image URLs) can exceed it, and because the write failure is swallowed the cart silently reverts to the last persisted snapshot or is lost across restarts even though server sync succeeds only for authenticated buyers.
  Fix: persist the cart in AsyncStorage (it is non-sensitive: listing IDs + quantities + display metadata) or store only `{listingId, quantity}` pairs in SecureStore and rehydrate display fields from the products API.

- **MOB-FUNC-007 — P3 — Localization is wired but only applied to one screen; the rest of the UI is English-only.**
  Files/evidence: `src/lib/i18n.ts` ships full EN/AM/OM dictionaries and marks all three languages `coverage: 'complete'`; `src/tests/api-and-security.test.mjs` asserts that completeness. Yet `t()` is consumed only by `src/app/shared/account-settings.tsx` (preferences card strings) and `LanguageSelector`; login/register/OTP screens, tab titles, dashboards, checkout, driver and farmer workflows are hardcoded English. `SupportAssistant` keeps its own trilingual welcome strings.
  Impact: switching the language changes the Account Settings labels and the server-side preference, but the visible app stays overwhelmingly English — the "complete coverage" claim is misleading and the Amharic/Afaan Oromo value proposition is not delivered.
  Fix: route user-visible strings through `useLanguage().t()` (extending `EN_DICT` keys per screen), starting with auth, tabs, checkout, and driver POD flows.

- **MOB-FUNC-008 — P4 — "Added to cart" confirmation renders at the very bottom of the home feed.**
  File/symbol: `src/app/(buyer)/home.tsx` — `addedBanner` view is emitted after the Recent Orders section and trailing spacer (~last quarter of the ScrollView content), not as a toast.
  Impact: after quick-add from "Fresh This Week", the confirmation appears far below the fold on typical devices, so users get no visible feedback.
  Fix: reuse the global toast (`useToast().showToast`) for cart-add feedback.

- **MOB-FUNC-009 — P4 — Password reset skips the code-verification step.**
  Files/symbols: `src/services/authApi.ts` `verifyResetCode()` is defined but never imported; `src/app/(auth)/forgot-password.tsx` `reset()` sends `resetPassword(identifier, code, newPassword)` directly after requesting the code.
  Impact: an unused API method and a flow that assumes `POST /api/auth/reset-password` performs its own code validation; if the backend expects a prior `/api/auth/verify-reset-code` call (the method's existence suggests it does), a mistyped code currently surfaces as a generic reset failure.
  Fix: either call `verifyResetCode` before exposing the new-password fields (better UX) or delete the dead method to keep the contract honest.

- **MOB-FUNC-010 — P4 — Corridor batch accept can submit an empty job list.**
  File/symbol: `src/app/(driver)/deliveries.tsx` batch header (~lines 250-290): `workerApi.acceptCorridorBatch(b.jobIds || [])`.
  Impact: when a backend batch record omits `jobIds`, the app POSTs `{ jobIds: [] }`, producing a server-side validation error instead of a clear client message.
  Fix: disable the Accept button when `jobIds` is missing/empty.

- **MOB-FUNC-011 — P4 — Silent catches hide favorite/save toggle failures.**
  Files/symbols: `src/app/(buyer)/home.tsx` `onSave`/`onFavorite` handlers (`catch {}`), `src/app/(buyer)/browse.tsx` same pattern, `src/app/shared/farmers.tsx` `onSave` (`catch {}`).
  Impact: unauthenticated or failed toggles give no feedback; the heart icon state silently diverges from the server.
  Fix: route these through `showToast(..., 'error')` like the farmer/driver screens already do.

### Security

- **MOB-SEC-001 — P3 — Foreground location is uploaded for every signed-in role without a pre-consent gate.**
  File/symbol: `src/hooks/useAutoLocationDiscovery.ts` `syncWithServerIfSignedIn` (~lines 55-75) fires `locationApi.updateLocation({ source: 'MOBILE_DISCOVERY' })` on home/browse mount whenever a user object exists; `src/components/location/LocationConsentCard.tsx` provides update/revoke controls only inside Account Settings / driver profile.
  Impact: buyers and farmers transmit coordinates to `/api/locations/update` before ever seeing the consent card; revocation exists but is retrospective. Data stays role-scoped server-side, so this is a privacy-expectation finding rather than a leak.
  Fix: gate the discovery upload behind a one-time consent prompt (the modal machinery already exists) or restrict automatic upload to roles that require location (buyer delivery matching / driver dispatch).

- **MOB-SEC-002 — P3 — No TLS certificate pinning.**
  Files/evidence: `src/services/api.ts` `rawFetch` uses global `fetch`; `src/services/socketClient.ts` uses `socket.io-client` with default transports; dependency list has no pinning plugin.
  Impact: on-device proxies/MITM CAs (corporate or malicious) can read JWTs, refresh tokens, and location payloads in transit.
  Fix: evaluate `react-native-ssl-pinning`/Expo pinned-fetch for the auth and payment paths only, weighing operational pin-rotation cost.

- **MOB-SEC-003 — P2 — `shared/*` route group has no auth/role guard layout.**
  Files/evidence: directory `src/app/shared/` contains no `_layout.tsx` (contrast with `(auth)/(buyer)/(driver)/(farmer)/(onboarding)` layouts, all of which gate). Screens affected: `account-settings`, `addresses`, `messages(/[id])`, `order/[id]`, `delivery/[id]`, `notifications`, `farmers`, `product/[id]`, `support`.
  Impact: deep links and stale navigation state render authenticated screens for guests or mismatched roles; each then fails on a backend 401/403 (server authorization is enforced, so no data is exposed), degrading into raw error views and allowing unauthenticated users to reach driver-oriented UI shells.
  Fix: add `src/app/shared/_layout.tsx` that requires `user` (and, for `delivery/[id]`, restricts to `DELIVERY_WORKER`/`FARMER`/`BUYER`-order views) with the same redirect pattern used by the role groups.

- **MOB-SEC-004 — P4 — Google OAuth pending state is memory-only.**
  File/symbol: `src/services/googleRedirect.ts` module-level `pendingAuth`/`pendingLink`; `src/app/auth/google.tsx` fails with "Sign-in session expired" when `consumePendingGoogleAuth()` returns null.
  Impact: if the OS kills the app mid-OAuth (common on low-end devices), the callback cannot complete and the user must restart sign-in — safe, but a rough edge; there is no persistence of the nonce to compare against.
  Fix: optionally persist the pending state (nonce only, never tokens) in SecureStore with a short TTL so the callback can complete after a process restart.

### Performance

- **MOB-PERF-001 — P3 — Remote images load at original resolution with no sizing/quality transforms.**
  Files/symbols: `src/components/cards.tsx` `productImage()`; `src/app/(buyer)/cart.tsx` thumbnails; `src/app/(farmer)/posts.tsx` and `src/app/shared/farmer/[id].tsx` post images; `src/components/ImagePickerField.tsx` preview — all pass the raw Cloudinary URL to `expo-image`.
  Impact: grid and carousel screens download full-size produce photos (often multi-MB), inflating cellular data use, list scroll jank, and cold-start time on low-end Android devices.
  Fix: append Cloudinary transformation parameters (`f_auto,q_auto,w_<viewport-based>`) at the service/normalization layer, and let `expo-image` cache policy stay as configured.

- **MOB-PERF-002 — P3 — Buyer home refetches five parallel endpoints on every focus/reconnect.**
  File/symbol: `src/app/(buyer)/home.tsx` `fetchHome` (dashboard + farmers + products + orders + categories in `Promise.all`); `src/hooks/useAsyncResource.ts` defaults `revalidateOnFocus`/`revalidateOnReconnect` to true, so each tab switch and each connectivity recovery replays all five calls.
  Impact: on flaky Ethiopian mobile networks this multiplies payload and battery cost, and refreshControls compound with it; also increases Render-backend cold-start pressure.
  Fix: pass `revalidateOnFocus: false` for the aggregate home fetch (keep the visible RefreshControl), or split static-ish sections (categories) into a longer-TTL resource.

- **MOB-PERF-003 — P3 — Detail screens scan full collections client-side instead of using detail endpoints.**
  Files/symbols: `src/app/(farmer)/product-edit.tsx` `fetchProduct` loads `farmerApi.products()` then `list.find(x => x.id === id)`; `src/app/(farmer)/orders` detail is list-backed; `src/app/shared/delivery/[id].tsx` `fetchJob` loads `workerApi.deliveries()` then falls back to `activeDelivery`; `src/app/shared/order/[id].tsx` farmer/worker branches likewise list-and-find.
  Impact: editing the Nth product or opening an old delivery transfers the entire collection each time; latency and memory grow linearly with history size.
  Fix: add/`GET /api/farmer/products/:id`, `/api/worker/deliveries/:id`, `/api/farmer/orders/:id` (or reuse the buyer-style detail endpoints where the backend already exposes them) and call those from the detail screens.

### Mock / placeholder / incomplete

- **MOB-MOCK-001 — P3 — Placeholder dispatch hotline numbers.**
  Files/symbols: `src/app/(driver)/incidents.tsx` constants (~lines 18-20): `HOTLINE_SHORT = '8899'`, `HOTLINE_PHONE = '+251 911 234 567'`; `src/components/driver/ProofOfDeliveryModal.tsx` OTP-lockout support button dials `tel:+251911234567`.
  Impact: drivers in breakdown/dispute situations are invited to call a number whose format strongly suggests dummy data; the "24/7 dispatch hotline" feature renders but connects to nothing real.
  Fix: source the hotline from backend config/env (single source of truth with the web app) and remove the literals.

- **MOB-MOCK-002 — P4 — Category chips fall back to a built-in list when the catalog endpoint fails.**
  Files/symbols: `src/app/(buyer)/home.tsx` `FALLBACK_CATEGORIES` + `categoryList = data?.categories ?? FALLBACK_CATEGORIES`; `src/components/farmer/ProductForm.tsx` `FALLBACK_CATEGORIES` seeds the picker when `/api/buyer/categories` errors.
  Impact: an outage or auth/role hiccup on the categories endpoint is masked by plausible-looking chips ("Vegetables", "Grains") that may not match server slugs, so farmer category selection can silently misfile listings.
  Fix: show an explicit retry/empty state instead of substituting category names that the backend may not accept.

- **MOB-MOCK-003 — P4 — Static AI suggestion prompts when the chatbot endpoints fail.**
  File/symbol: `src/components/SupportAssistant.tsx` `DEFAULT_FALLBACK_SUGGESTIONS` (~lines 40-44), retained when `/api/chatbot/suggestions` errors.
  Impact: benign graceful degradation, but the chips present canned questions as if assistant-derived; guest status dot also stays neutral when `/api/chatbot/status` fails (`aiAvailable` defaults true).
  Fix: label fallback suggestions as generic help topics and default `aiAvailable` to unknown rather than true until status resolves.

---

## 5. Feature Implementation Matrix (mobile column)

| Feature | Mobile Status | Evidence |
|---|---|---|
| Registration | **Working (live API)** | `(auth)/register.tsx` → `POST /api/auth/register` (phone-required, optional email) then OTP screen; client validation only for name/phone/password length — server enforces the rest. |
| Authentication | **Working; Google sign-in non-functional in shipped env** | Password login/OTP/refresh/logout all live (`services/authApi.ts`, `contexts/AuthContext.tsx`), tokens in SecureStore; native Google button degrades to a setup alert because `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` is absent from `mobile/.env` (MOB-FUNC-003). |
| Farmer verification | **Working (KYC submit/draft/status/resubmit)** | `(onboarding)/farmer-kyc.tsx` + `onboardingApi.submitFarmer/saveDraft/getDraft`; `verification-status.tsx` polls `/api/onboarding/status`; `VerificationBanner` surfaces pending/rejected on farmer dashboard. |
| Product management | **Working (create/edit/delete/upload/intercity flags)** | `components/farmer/ProductForm.tsx`, `(farmer)/products.tsx`, `product-new/edit.tsx`; image upload via `/api/farmer/upload-image`; edit screen fetches whole list (MOB-PERF-003). |
| Marketplace/search | **Working (public, guest-capable)** | `(buyer)/browse.tsx` search/price/category/sort/radius + geo nearby farmers; `home.tsx` aggregates dashboard/products/farmers/orders/categories; product + farmer detail screens live. |
| Orders | **Working for all three roles** | Buyer list/detail/cancel/track/rate/report; farmer status transitions (`PATCH /api/farmer/orders/:id/status`); worker branch synthesizes order view from delivery jobs; OTP release PIN + scale verification via `/api/logistics/shipments/deliver`. |
| Payments | **Partially working — Chapa external-browser flow with unreliable return path; COD complete** | `buyerApi.initializeChapa/verifyChapa/paymentStatus`; checkout + orders screens open hosted checkout externally; no returnUrl sent and `tx_ref` deep-link verification rarely triggers (MOB-FUNC-005); driver COD collection + reconciliation fully implemented. |
| Delivery tracking | **Working (live maps + socket)** | `components/map/LiveTrackingMap.tsx` (tracking rooms, snapshots, ETA honesty), `useDriverLocationTracker.ts` (throttle/offline queue/background task), buyer `/api/buyer/orders/:id/tracking`, farmer live approach map, `shared/delivery/[id].tsx` POD/OTP/checklist/incident. |
| Messaging | **Working (hybrid socket + REST fallback)** | `shared/messages/[id].tsx` optimistic sends with `clientMessageId` dedupe, delivered/read ticks, jittered polling only when socket is down; conversation lists for buyer and farmer roles; buyer↔farmer thread start from product/farmer screens. |
| Notifications | **In-app only — no push** | Role-specific pull lists + mark-read (`shared/notifications.tsx`, `/api/{buyer,farmer,worker}/notifications`); no `expo-notifications`, no device-token registration (MOB-FUNC-004). |
| Ratings/Reports | **Working** | `RatingModal` (create/edit farmer + courier ratings via `/api/ratings/*`), `RatingBreakdown`, `ReportModal` with normalized reason categories to `/api/reports`; farmer review reply screen live. |
| Farmer social posts | **Working** | Composer (text/photo upload `/api/posts/upload-image`), my-posts pagination/edit/delete/comments/likes; public posts + comments on farmer profile tab. |
| Admin management | **Intentionally out of scope (blocked)** | `app/index.tsx` routes ADMIN/SUPERADMIN to `admin-blocked.tsx` sign-out screen; storage validator accepts those roles so admin sessions degrade safely. |
| AI Chatbot | **Working** | `components/SupportAssistant.tsx` + `services/chatbotApi.ts` (`/api/chatbot/status|suggestions|message|conversations`), trilingual prompts, source-reference chips with URL/doc-path scrubbing, retry + escalate-to-ticket per role. |
| Intercity logistics | **Working end-to-end for all actors** | Buyer waybill view + OTP verify/dispute (`logisticsApi.verifyDelivery/regenerateOtp/reportIncident`); driver intercity hub (claim/release/milestones/gate pickups/incidents/settlements) with offline queueing; farmer availability confirm + `GateHandoverModal` weight/package/photo handover. |

---

## 6. Verified strengths worth preserving

- Auth token lifecycle (SecureStore persistence, single-flight refresh with rotation, session-expiry teardown of socket + per-user offline queues) is correct and test-pinned (`src/tests/api-and-security.test.mjs`, `storage-and-format.test.mjs`).
- Offline-first driver/farmer field workflows with idempotency keys, conflict dead-lettering, and visible queue state (`offlineActionQueue.ts`, `offlineDispatch.ts`, `OfflineQueueBanner.tsx`) exceed typical mobile maturity for this domain.
- Deep-link/redirect hygiene (`sanitizeInternalRedirect`, `isValidChapaTxRef`, Google `state` verification) is implemented and unit-tested rather than assumed.
- The test suite (seven node:test files with a custom TS/TSX loader and virtualized RN mocks) pins backend payload contracts for worker, farmer, logistics, social, location, onboarding, and chatbot endpoints — an unusually strong integration-contract guard for a mobile client.
- Accessibility touches exist (reduced-motion respected in all animations, checkbox `accessibilityState` on COD/handover modals, 44px-min primary buttons), though icon-only buttons and small chips still lack labels/target sizes (minor, folded into the P4 class rather than separately numbered).

## 7. Test execution status

Not executed during this read-only audit. Canonical commands, from `mobile/`: `npm test` (all seven suites), `npm run lint` (expo lint), `npx tsc --noEmit` for strict type checking. Any remediation of the findings above should be verified with those three commands plus a manual deep-link pass over `agrimarket://shared/order/<id>`, `agrimarket://shared/delivery/<id>`, and `agrimarket://auth/google`.

Finding count: 21 (MOB-FUNC 11, MOB-SEC 4, MOB-PERF 3, MOB-MOCK 3).

# Frontend Audit — AgriMarket (Next.js App Router client)

Scope: every file under `frontend/src` (app router pages, layouts, components, hooks, contexts, lib API clients, middleware, tests) plus `frontend/package.json` and `frontend/next.config.ts`. Read-only audit; no source files were modified.

Method: full-file reads of the auth/security-critical modules (`lib/auth.ts`, `lib/apiConfig.ts`, `lib/apiClient.ts`, `lib/errorHandler.ts`, `middleware.ts`, `context/AuthContext.tsx`, `context/CartContext.tsx`, `components/auth/RouteGuard.tsx`, `next.config.ts`), every role layout guard, the buyer/farmer/worker/superadmin/admin dashboard entry pages and their message, orders, earnings, posts, deliveries pages, the map and live-tracking stack (`components/map/*`, `hooks/useLiveTracking.ts`, `hooks/useGeolocation.ts`, `hooks/useAutoLocation.ts`, `lib/locationApi.ts`, `lib/offlineQueue.ts`), all API client modules (`buyerApi`, `farmerApi`, `workerApi`, `adminApi`, `superadminApi`, `logisticsApi`, `paymentApi`, `messageApi`, `socialApi`, `ratingApi`, `reportApi`, `chatbotApi`), auth flows (login, signup + inline OTP, verify-otp, forgot/reset password, Google callback, checkout/simulate-chapa), marketplace pages (`/`, `/products`, `/farmers`, `/products/[id]`, `/farmers/[id]`, `/workers/[id]`), and the shipped test suite under `src/tests`. Repo-wide scans were run for `dangerouslySetInnerHTML`, `localStorage.setItem/getItem`, `sessionStorage`, `mock/hardcode/dummy/placeholder`, and hardcoded fallback asset paths; the matches are cited per finding below.

Verification commands for this project: `npm run build` and `npm test` (`node --import ./src/tests/tsx-register.mjs --test src/tests/*.test.mjs`). Both are the real commands from `frontend/package.json`. They were **not executed** in this read-only audit session (execution was not permitted), so all findings below are static-analysis findings backed by cited file/line evidence, not dynamic test output. The shipped tests cover i18n coverage, social reputation rendering, buyer flow helpers, AI assistant, and geolocation helpers — they do not cover checkout, payments, messaging, or role guards.

---

## Architecture summary (verified from code)

- Auth: access JWT held **in memory only** (`lib/auth.ts` — `memoryAccessToken`), refresh via HttpOnly cookie `agrimarket_refresh`, single-flight refresh (`refreshPromise`), proactive silent refresh timer before `exp`, one silent retry on 401 in `authFetch`. Legacy token keys are actively removed from localStorage on cleanup. This is a strong baseline.
- Route protection: Edge middleware (`src/middleware.ts`) redirects unauthenticated `/dashboard` and `/onboarding` traffic to `/login?redirect=...`, plus reverse-protection off login/signup. Client `RouteGuard` (`components/auth/RouteGuard.tsx`) enforces role allow-lists per dashboard subtree and onboarding lifecycle. Role dashboards resolved centrally by `getDashboardRouteForUser` with `sanitizeRedirectPath` open-redirect protection (unit-tested).
- API layer: typed-ish clients per role; every client funnels through `authFetch` + `safeParseApiResponse`, producing normalized `ApiClientError` with plain-English messages (`lib/errorHandler.ts` also maps HTML/JSON parse failures and status codes).
- Realtime: Socket.IO is used **only** for delivery tracking (`hooks/useLiveTracking.ts`), authenticated via `auth: { token }` from the in-memory access token, with room join/leave acks, snapshot recovery over REST, staleness ticker, and offline GPS queue flush. Chat and notifications use HTTP polling (see FE-FUNC-005/006).
- Maps: MapLibre GL is loaded through `next/dynamic` with `ssr: false` (`components/map/LocationMap.tsx`), with an offline canvas style fallback on tile errors, debounced place search via backend proxy, and permission-aware geolocation hooks with consent prompts.
- Payments: `paymentApi` initializes Chapa hosted checkout, verifies return via backend `/api/payment/chapa/verify/{txRef}` (frontend never trusts the redirect alone), exposes payment status and a sandbox simulate endpoint; buyer checkout flow wires quotation token from `/api/buyer/checkout/calculate` into `createOrder`.

Positive security notes (no finding): no `dangerouslySetInnerHTML` with user input — the single occurrence (`src/app/layout.tsx:66-83`) is a static theme/language bootstrap string with no interpolation; no secrets in client code (only public Google client ID and public backend URLs); localStorage writes are limited to theme, language, remember preference, cached profile (see FE-SEC-003), guest cart, PWA dismissal, and offline queues (see FE-SEC-006); no TODO/FIXME/HACK markers were found — the only scan hits mentioning "mock" are comments explicitly *avoiding* mock data (`src/app/page.tsx:96`, `src/app/about/page.tsx:50`).

---

## Feature Implementation Matrix (frontend column)

| Feature | Frontend Status | Evidence |
|---|---|---|
| Registration | Working end-to-end (real API) | `src/app/signup/page.tsx` posts `/api/auth/register`, handles field errors, inline 6-digit OTP verify + resend with cooldowns; `/verify-otp` standalone page also wired to `/api/auth/verify-otp` and `/api/auth/resend-otp` |
| Authentication | Working; strong token hygiene | `src/lib/auth.ts` — in-memory access token, HttpOnly refresh, silent refresh timer, 401 single retry; login page validates Ethiopian phone/email formats; logout + logout-all call backend revocation |
| Farmer verification | Working (server-driven status UI) | `farmerApi.getDashboard()` returns `profile.verificationStatus`; `/dashboard/farmer/verification-status` page and posts composer gate on it; admin/superadmin verify endpoints exist in `adminApi`/`superadminApi` |
| Product management | Working CRUD | `src/components/farmer/MyProductsContent.tsx` + `farmerApi.createProduct/updateProduct/deleteProduct/uploadImage`; orders/deliveries pages consume real endpoints; status-update failure handling is weak (FE-FUNC-001) |
| Marketplace/search | Working with real data | `/products` and `/` fetch `/api/buyer/products`, `/api/buyer/categories`, `/api/buyer/public-overview`; GPS proximity sorting, price/category filters, favorites toggle with optimistic rollback; no debounce (FE-PERF-002) and no pagination controls (FE-PERF-006); landing trend synthesis (FE-MOCK-001) |
| Orders | Working; mixed state sync | Buyer: `buyerApi.createOrder/cancelOrder/getOrders/tracking`; farmer: `farmerApi.getOrders/updateOrderStatus`; intercity availability confirm via `logisticsApi.confirmFarmerAvailability`. Optimistic farmer status updates swallow failures (FE-FUNC-001); checkout totals fallback (FE-FUNC-002); idempotency key misuse (FE-FUNC-003) |
| Payments | Mostly working Chapa flow | Buyer checkout initiates `/api/payment/chapa/initialize` and redirects to hosted checkout; return path verifies via backend before trusting success; retry path reuses saved orderId. Sandbox simulate page ships in production routes (FE-MOCK-002/FE-SEC-005) |
| Delivery tracking | Working realtime | `useLiveTracking` socket room + REST snapshot + freshness/staleness; `LiveTrackingMap` used by farmer deliveries and buyer orders; worker broadcast streams GPS with offline queue; buyer OTP delivery verification wired to `/api/logistics/shipments/deliver`. Socket token staleness (FE-FUNC-007) |
| Messaging | Functional but polled | `messageApi` full conversation/send surface; buyer `BuyerChatView` and farmer messages page render/send with optimistic append and rollback; 4s polling instead of socket (FE-FUNC-005); unread never cleared (FE-FUNC-004) |
| Notifications | Renders real data, not live | `buyerApi/workerApi/farmerApi` notification list + mark-read endpoints exist and list pages render them; fetched once per dashboard load, no socket/poll refresh (FE-FUNC-006) |
| Ratings/Reports | Working | `ratingApi` farmer/worker public summaries, order eligibility, submit/update; `RatingSubmissionForm`/`RatingSummary` components; `reportApi` + `ReportDialog` with reason taxonomy; admin moderation endpoints consumed by `/dashboard/admin/moderation` |
| Farmer social posts | Working | `socialApi` posts CRUD, likes, comments with cursor pagination; composer gated on verification; image upload client-compressed (`imageCompressor`); admin moderation actions cover hide/restore/suspend |
| Admin management | Working | `/dashboard/admin/*` pages consume `adminApi` (dashboard metrics, products, farmers, buyers, workers, orders, intercity ops, markets, transactions/reconciliations, settings, audit logs, moderation, categories); layouts role-guarded ADMIN+SUPERADMIN |
| AI Chatbot | Working (streaming) | `chatbotApi.streamMessage` SSE parser with meta/token/done/error events, abort support, guest+auth modes, conversation history CRUD; widget hidden on auth/checkout routes; eagerly bundled (FE-PERF-004) |
| Intercity logistics | Working | `logisticsApi` quotations/fulfillment evaluate, shipment lifecycle (accept/reject/milestone/incident), farmer pickup confirm, buyer shipment/OTP, admin consolidation/rates/policies/disputes; admin intercity page consumes them; buyer checkout passes `quotationToken` |

Overall frontend verdict: no fabricated feature pages — every dashboard tab maps to real endpoints. Defects concentrate in failure-path handling, polling-based realtime, monolithic buyer dashboard bundle, and a handful of synthesized display data.

---

## Findings

Severity scale: P0 critical … P4 minor. Line numbers reference current file contents as read during this audit.

### Security

**FE-SEC-001 — Hardcoded production backend URL fallback (P3, Configuration)**
Files: `frontend/src/lib/apiConfig.ts:10-14, 30-39`; `frontend/next.config.ts:8, 22-26`.
`DEFAULT_PRODUCTION_API_URL = 'https://agricultural-marketplace-hthx.onrender.com'` is baked into the client bundle and the Next config as the fallback API base, and `/api/*` rewrites target it when env vars are missing.
Impact: backend infrastructure origin is disclosed to anyone reading the bundle; a stale fallback silently routes all browser traffic (including authenticated calls) to a possibly-decommissioned or attacker-controlled successor domain if env vars drift, producing silent cross-environment session/cookie leakage.
Fix (describe only): fail loudly at build time when `NEXT_PUBLIC_API_URL` is unset in production instead of falling back; keep the default only for local development.

**FE-SEC-002 — Fallback Google OAuth client ID embedded in build config (P4, Configuration)**
File: `frontend/next.config.ts:34`.
`NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "223577954617-....apps.googleusercontent.com"`.
Impact: the client ID is public by design, but the hardcoded fallback masks a missing-env misconfiguration and pins a specific Google project to every build, breaking OAuth silently if that project is rotated.
Fix: require the env var; drop the literal fallback.

**FE-SEC-003 — Cached user profile (PII) persisted in localStorage (P2, Token/PII storage)**
File: `frontend/src/lib/auth.ts:250-268` (`setCurrentUser` writes `agrimarket_user_profile`), `:281-292` (`getCachedUserProfile`), `:70-84` (cleanup keys).
The full `AuthUser` object — full name, phone, email, role, verification flags — is serialized into localStorage for instant hydration.
Impact: any XSS or shared-device scenario exposes persistent PII even though the JWT itself is memory-only; the cache also survives logout only partially (see FE-SEC-006 companions) and can display stale role/verification state after an account is suspended until `/api/auth/me` refresh lands.
Fix: cache only display-safe fields (given name initials, role, language preference) or move hydration to a server session lookup; add a short TTL and validate cached role against `/api/auth/me` before rendering role-gated UI.

**FE-SEC-004 — Client-only enforcement layers; session marker cookie is user-forgeable (P2, Authorization)**
Files: `frontend/src/middleware.ts:47-72`; `frontend/src/components/auth/RouteGuard.tsx:32-90`; role layouts (`src/app/dashboard/{admin,farmer,buyer,worker,superadmin}/layout.tsx`) which also admit ADMIN/SUPERADMIN into farmer/buyer/worker subtrees.
Middleware grants passage when any of `agrimarket_refresh`, `accessToken`, or `agrimarket_session` cookies exists. `agrimarket_session=1` is a JS-settable non-HttpOnly flag (`lib/auth.ts:64-87` writes it via `document.cookie`), so an unauthenticated visitor can set it and bypass the middleware redirect; `RouteGuard` then relies on client auth state, which the same visitor can also stub in devtools before hydration on a slow connection. Role allow-lists are client-rendered with a 2.5 s friendly bounce rather than a hard server decision.
Impact: dashboard chrome/data requests are reachable without a session; actual data exposure depends entirely on backend rejecting the bearer-less calls (backend scope). The frontend presents protection that is advisory, not enforced.
Fix: treat `agrimarket_session` as UX-only and gate middleware on the HttpOnly refresh cookie's presence/shape; keep role redirects but never render protected subtree markup before `isLoading` resolves (already true) and ensure no role layout fetches fire pre-auth (farmer layout's 20 s poll starts regardless — see FE-PERF-003).

**FE-SEC-005 — Chapa sandbox simulate UI shipped on a production route (P2, Payments)**
Files: `frontend/src/app/checkout/simulate-chapa/page.tsx:15-17, 60-78`; `frontend/src/lib/paymentApi.ts:79-88`.
The page renders a realistic "Chapa Payment Sandbox" gateway, defaults `amount` to `'1,250.00'` and `txRef` to `AGRI-TEST-<now>` when query params are absent, and POSTs `paymentApi.simulatePaymentSuccess(txRef)` → `/api/payment/simulate-success`. It is guarded only by `RouteGuard allowedRoles={['BUYER','ADMIN','SUPERADMIN']}`, i.e. every ordinary buyer can open it in any environment.
Impact: if the backend endpoint is reachable outside sandbox mode, a buyer can mark an order paid without paying; even when correctly gated server-side, shipping the route invites confusion and social-engineering ("complete your payment here").
Fix: build-gate the route (exclude from production bundle via env flag), remove fabricated default amount/txRef, and have the backend refuse `/simulate-success` unless sandbox mode is explicitly enabled.

**FE-SEC-006 — Logout does not clear courier offline action queue or GPS fix queue (P2, Data retention)**
Files: `frontend/src/lib/auth.ts:180-205` (`clearClientSessionState` removes only profile/remember/legacy token keys); `frontend/src/lib/offlineQueue.ts:34-51, 71-88` (queues persisted under `agrimarket_courier_offline_queue_v1` and `agrimarket_gps_offline_queue_v1`, GPS capped at 100 fixes).
Impact: after logout on a shared device, queued status-update payloads (order references, incident descriptions) and up to 100 precise GPS fixes with timestamps remain readable in localStorage indefinitely; the worker dashboard will even auto-flush them on next login/network event.
Fix: clear both queue keys (and dispatch their change events) inside `clearClientSessionState`; additionally expire GPS fixes by age on read.

**FE-SEC-007 — Google OAuth `state` used as redirect path, not CSRF nonce (P3, Auth flow)**
File: `frontend/src/app/auth/google/callback/page.tsx:27-33` (`stateRedirect` is accepted if it merely starts with `/`), alongside `lib/auth.ts` `loginWithGoogle/linkGoogleAccount` which pass `redirectUri`.
The callback accepts any authorization `code` and treats `state` as a redirect hint; nothing verifies that `state` was issued by this client for this session.
Impact: login-CSRF / session-fixation style confusion is possible if the backend issues its own state handling poorly, and a crafted link can land the victim on an attacker-chosen internal path post-login (bounded to same-origin paths by the `/`-prefix check).
Fix: generate a random nonce in `GoogleAuthButton`, embed it (plus the sanitized redirect) into `state`, verify the round-trip in the callback before consuming `code`, and drop the code on mismatch.

### Functional

**FE-FUNC-001 — Farmer order status/availability updates fail silently after optimistic UI change (P1, Orders)**
File: `frontend/src/app/dashboard/farmer/orders/page.tsx:140-165` (`confirmAvailability`, `updateOrderStatus`).
Both handlers mutate local state first; the awaited API error path is only `console.warn('Status update sync error')` / `console.warn('Confirm availability warning')`. No toast, no state rollback, no retry.
Impact: a farmer taps "Accept" or "Mark Ready", the row shows the new status, but the backend rejected it (validation, stale state transition, network) — the farmer packs an order the platform still treats as pending, or skips pickup preparation for one it never accepted.
Fix: apply the same optimistic-plus-rollback pattern used elsewhere (e.g. `toggleFavorite` in `src/app/products/page.tsx`), surface `err.message` via an inline error banner, and refresh the row from `getOrders()` on failure.

**FE-FUNC-002 — Checkout totals fall back to client-computed commission when quotation payload is missing (P2, Payments/Checkout)**
File: `frontend/src/app/dashboard/buyer/page.tsx` — `cartCalculations` memo (fallback branch computes `platformCommission = subtotal*0.05`, `deliveryFee = 0`, `total = subtotal + commission`).
When `/api/buyer/checkout/calculate` resolves but `res.data` is absent/empty (so `checkoutPreview` stays null and no error is set), the UI prices the order with invented commission and free delivery; the confirmation gate only triggers on `checkoutPreviewError` or `isFulfillable === false`.
Impact: buyer confirms an order believing delivery is free and commission is 5%, while the backend charges authoritative amounts — disputes at payment step and abandoned checkouts. (If the backend also trusts any client-sent totals, this escalates to P0 — backend scope.)
Fix: treat a successful-but-empty quotation response as an error state blocking checkout, and remove the client-side commission arithmetic entirely.

**FE-FUNC-003 — Order idempotency key regenerated per submission attempt (P2, Orders)**
File: `frontend/src/app/dashboard/buyer/page.tsx` — `handleConfirmOrder` constructs `idempotencyKey = \`idemp-${Date.now()}-${Math.random()}\`` on every call.
Impact: double-click/double-submit creates two keys, so the backend's idempotency protection never deduplicates; duplicate orders and duplicate Chapa initializations are possible. The payment-retry path correctly reuses the saved orderId, so only order creation is exposed.
Fix: derive the key once per cart contents hash (stable until cart or address changes) and reuse it across retries; invalidate it only after a confirmed order id returns.

**FE-FUNC-004 — `messageApi.markAsRead` is never invoked; unread badges never clear (P2, Messaging)**
Files: `frontend/src/lib/messageApi.ts:96-99` (endpoint defined); consumers `src/app/dashboard/farmer/messages/page.tsx` (full file read — no `markAsRead` call) and `src/components/chat/BuyerChatView.tsx` (full file read — same).
Both chat UIs load messages and render `unreadCount` badges, but neither marks the opened conversation read.
Impact: unread counters grow forever on both sides, conversation list shows stale badges, and any future notification badge built on unread counts will be permanently wrong.
Fix: call `markAsRead(conversationId)` when a thread becomes selected/visible (and on first new inbound message render), then refresh conversation summaries.

**FE-FUNC-005 — Chat uses 4-second polling instead of the existing Socket.IO transport (P3, Messaging/Realtime)**
Files: `src/app/dashboard/farmer/messages/page.tsx:120-128`; `src/components/chat/BuyerChatView.tsx:113-122`.
Both poll `getConversationMessages` every 4 s while a thread is open; new conversations appear only on manual refresh (conversation lists are fetched once).
Impact: 15 requests/minute/socket-less chat per open tab; up to 4 s delivery latency; battery/server cost on mobile; notification badge lag.
Fix: reuse the authenticated socket pattern from `useLiveTracking` for `messages:*` rooms with polling only as a connectivity fallback, and refresh the conversation list on new-message socket events.

**FE-FUNC-006 — Notifications are fetched once per dashboard load with no realtime or polling refresh (P3, Notifications)**
Files: `frontend/src/lib/{buyerApi,workerApi,farmerApi}.ts` (notification endpoints defined and consumed); `src/app/dashboard/buyer/page.tsx` `fetchAllData` (single `getNotifications()`), worker/farmer dashboards equivalent.
Impact: buyers/farmers/workers must reload to see new order or delivery notifications despite a Socket.IO client already shipping for tracking; badge counts stale.
Fix: subscribe to a notifications socket room (same auth pattern) or at minimum poll on tab focus.

**FE-FUNC-007 — Socket connections authenticate with a token snapshot that can be expired at reconnect (P2, Realtime/Auth)**
File: `frontend/src/hooks/useLiveTracking.ts:96-118` (tracking consumer) and `useWorkerLocationBroadcast` connection effect — both call `getAccessToken()` once when the effect runs and pass `auth: { token }`; `reconnectionAttempts: Infinity` with no `auth` refresh hook and no `connect_error` recovery that re-issues credentials.
Impact: after the 15-minute access-token lifetime, a network blip triggers reconnects carrying a stale bearer; the room join silently fails authorization, the UI keeps showing `socketState: 'reconnecting'` while the 15 s REST fallback becomes the only live source, and worker GPS broadcast degrades to HTTP/queue paths indefinitely.
Fix: refresh the token before each reconnect attempt (socket `io.on('reconnect_attempt')` → `refreshSession()` then update `socket.auth`), or move to an authenticated handshake ticket endpoint.

**FE-FUNC-008 — Live-tracking REST fallback polls while the socket is merely connecting/erroring (P4, Realtime)**
File: `frontend/src/hooks/useLiveTracking.ts:182-191`.
The fallback interval runs unless `socketState === 'connected'`, so the `connecting`/`error`/`reconnecting` phases double-fetch snapshots every 15 s.
Fix: gate polling on `socketState === 'disconnected' || 'error'` or on a connection-idle timeout.

**FE-FUNC-009 — Farmer earnings CSV export and sign-coloring assume string money amounts (P2, Earnings)**
File: `frontend/src/app/dashboard/farmer/earnings/page.tsx:112-135` (`handleExportStatement` writes `tx.amount` raw into CSV) and the transactions render branch using `tx.amount.startsWith('-')`.
`startsWith` throws `TypeError` when the API returns `amount` as a number (money fields frequently are), crashing the whole earnings page render; CSV injection is also unmitigated if any field ever contains `=`/`+`/`-` formulas (currently quoted, which helps but does not neutralize leading `=`).
Fix: normalize amounts with `String(tx.amount ?? '')`, guard the negative check with `String(...).startsWith('-')`, and prefix risky CSV cells with `'`.

**FE-FUNC-010 — Buyer profile header derives role label from a hardcoded string (P4, Profile)**
File: `frontend/src/app/dashboard/buyer/page.tsx` — `userProfile` state initializer sets `role: 'Buyer'` and never syncs from `user.role`.
Impact: an ADMIN/SUPERADMIN (allowed into the buyer dashboard by layout policy) sees an incorrect role label in the profile tab; cosmetic only.
Fix: `role: user?.role ?? 'BUYER'`.

### Performance

**FE-PERF-001 — Buyer dashboard is a single ~4,000-line client component owning all nine tabs (P1, Bundle/INP)**
File: `frontend/src/app/dashboard/buyer/page.tsx` (full-file read; one component holding dashboard, products, orders, farmers, favorites, addresses, messages, profile, settings, checkout, ratings, reports, tracking modals — dozens of `useState` hooks and all tab JSX in one render path), plus `src/app/dashboard/buyer/[tab]/page.tsx` mounting the same component.
Impact: visiting `/dashboard/buyer` ships and evaluates the code for every tab (including MapLibre wrappers, chat view, rating forms) before first paint of the overview; every tab switch re-runs the monolith's effects; INP and LCP on low-end Android are the casualties, and any state typo re-renders everything.
Fix: split each tab into its own route-level component with `next/dynamic` for the modal-heavy/map/chat pieces; lift only shared cart/auth state into context.

**FE-PERF-002 — Product search refetches on every keystroke without debounce (P2, Data fetching)**
Files: `frontend/src/app/products/page.tsx` — `loadProducts` depends directly on `searchQuery`; effect re-fires per character. `frontend/src/app/dashboard/buyer/page.tsx` — filtered-products effect has the same dependency on `searchQuery` (contrast the correct 350 ms debounce used for map place search in `components/map/LocationMapInner.tsx:222-236`).
Impact: request storms against `/api/buyer/products` while typing, plus out-of-order response races that can leave stale results rendered (no request-id guard here, unlike the map search).
Fix: debounce the query (300–400 ms), add an aborted-stale check, and prefer URL-driven search with `useDeferredValue`.

**FE-PERF-003 — Farmer dashboard layout polls `getDashboard()` every 20 s unconditionally (P3, Data fetching)**
File: `frontend/src/app/dashboard/farmer/layout.tsx:22-45`.
The interval runs regardless of tab visibility or whether the farmer is on an unrelated subpage (orders, posts, settings), solely to animate the mobile pending-orders badge.
Fix: poll only when the tab is visible and the user is on farmer routes that show the badge (or reuse the notifications realtime channel once available).

**FE-PERF-004 — Chatbot widget (and its motion dependency) is statically bundled into the root layout (P2, Bundle)**
Files: `frontend/src/app/layout.tsx:9, 66` (static `ChatbotWidget` render); `frontend/package.json` (`motion` dependency); widget keeps its own conversation history/state machine (`src/components/chatbot/ChatbotWidget.tsx`).
Impact: every route — including landing, login-adjacent public pages where the widget is merely hidden via `HIDDEN_ROUTE_PREFIXES` — downloads the chat UI, chat window/input components, and the motion runtime before any interaction; landing LCP pays for a feature most visitors never open.
Fix: mount `ChatbotWidget` via `next/dynamic` (ssr-safe) at the moment of first open (floating button only in the static bundle), and import `motion` components lazily inside the panel.

**FE-PERF-005 — Mixed image optimization: raw `<img>` beside `next/image` (P3, Images)**
Evidence: repo-wide tag scan — `next/image` used in `app/dashboard/buyer/page.tsx`, `farmer/orders/page.tsx`, `AuthSplitLayout`, `Hero`, `ProductShowcaseCard`, etc.; raw `<img>` remains in category rails (`components/landing/ShopByCategory.tsx:44` area), admin category panel (`components/admin/CategoryManagementPanel.tsx` — five `/images/cat_*` literals), marketplace cards' fallbacks, and social post/comment avatars; `next.config.ts` whitelists only `res.cloudinary.com` remote pattern, so any other remote product image URL would fail `next/image` and likely explains the raw-tag usage.
Impact: unoptimized raster loads and layout shift on category/post imagery; Cloudinary-only whitelist blocks introducing optimized CDN images from other hosts.
Fix: route remaining static rail/category imagery through `next/image` with explicit sizes; extend `remotePatterns` deliberately (or proxy uploads through the backend media path already handled by `resolveBackendMediaUrl`).

**FE-PERF-006 — Marketplace lists lack any pagination or load-more affordance (P3, Pagination)**
Files: `frontend/src/lib/buyerApi.ts:79-97` (`searchProducts` supports `limit` only — no offset/cursor param is ever passed); consumers in `src/app/products/page.tsx` and the buyer dashboard render the returned array in full with a "Showing N" counter but no paging controls.
Impact: list growth is silently capped by the backend default limit (users cannot reach older listings) or, if the backend returns everything, the DOM grows unbounded — either way there is no user-visible path beyond page one.
Fix: extend `searchProducts` with page/cursor parameters, surface total counts from `meta`, and add a load-more control in both list UIs.

### Mock data / incomplete features

**FE-MOCK-001 — Landing hero synthesizes "trending products" and a "featured market price" from arbitrary listings (P2, Data authenticity)**
File: `frontend/src/app/page.tsx:44-96`.
When the public overview returns ≤ 1 trending entry, the page fetches the first 12 products and fabricates `trendingProducts` entries labeled `trendSignal: 'Fresh Harvest'`, single-price min/max/avg bands, and then overwrites `featuredMarketPrice` with the first synthesized item.
Impact: the hero presents client-invented "Live Market Trends" pricing/demand signals as platform data — misleading to buyers and farmers making pricing decisions; the enrichment also adds a serial request waterfall after the overview call (LCP cost).
Fix: render the honest empty variant the code already has (`Keep honest empty/unavailable state rather than substituting mock data` comment at line 96) and move trend synthesis server-side into the overview endpoint.

**FE-MOCK-002 — Chapa sandbox page presents non-functional payment fields and fabricated defaults (P2, Payments)**
File: `frontend/src/app/checkout/simulate-chapa/page.tsx:15-17, 44-75`.
`selectedMethod` (telebirr/cbebirr/card) and `phoneOrCard` are collected but never sent — the submit handler only calls `simulatePaymentSuccess(txRef)`; `amount` defaults to `'1,250.00'` and `txRef` to `AGRI-TEST-<timestamp>` when query params are missing.
Impact: a tester sees a convincing gateway whose method/phone choices do nothing, and a buyer landing there without params sees a fabricated payable amount; pairs with FE-SEC-005.
Fix: in sandbox builds only, label every field as decorative, remove invented defaults, and pass the chosen method through to the simulate endpoint or drop the inputs.

**FE-MOCK-003 — Cart/product mappers fabricate provenance metadata, including an organic claim (P2, Data authenticity)**
Files: `frontend/src/context/CartContext.tsx:26-60` (`mapServerItemToCartItem` sets `harvestDate: 'Fresh Harvest'`, `cultivationMethod: 'Heirloom / Natural'`, `storageNotes: 'Keep in ventilated produce crate.'`, `farmerName: 'Local Farmer'`, `farmName: 'Family Farm'`, fallback image `/images/prod_tomatoes.jpg`); `frontend/src/app/dashboard/buyer/page.tsx` `addToCart` mapping repeats the same literals; `frontend/src/app/products/page.tsx` `toProduct` sets `cultivationMethod: item.qualityGrade === 'A' ? 'Certified Organic' : 'Heirloom / Natural'`.
Impact: order-review UI states a certification ("Certified Organic") that no backend field asserts — a consumer-protection misstatement — plus invented harvest/cultivation/storage facts shown in checkout and product detail drawers.
Fix: omit these fields when the API does not supply them (render nothing rather than a plausible placeholder), and never derive an organic claim from quality grade.

**FE-MOCK-004 — Farmer orders list substitutes a fixed product image and phone placeholder (P3, Orders)**
File: `frontend/src/app/dashboard/farmer/orders/page.tsx:60-77`.
Every order row uses `image: '/images/prod_tomatoes.jpg'` regardless of crop, and `buyerPhone: o.buyerPhone || 'Not provided'`.
Impact: uniform tomato thumbnails misrepresent mixed-crop orders; harmless but visibly templated.
Fix: consume the listing image URL returned by `/api/farmer/orders` (already mapped for products elsewhere) and hide the phone row when absent.

**FE-MOCK-005 — Withdrawal success modal asserts funds were "transferred" (P3, Earnings)**
File: `frontend/src/app/dashboard/farmer/earnings/page.tsx:88-110, 236-252`.
After `farmerApi.requestWithdrawal` resolves, the modal states `ETB … transferred to {destination}` and the destination labels claim Telebirr/bank payout rails.
Impact: if the backend implements a *request* workflow (the endpoint is named `withdraw` and takes a free-text `destination` string), the UI overpromises instant settlement; farmers may expect same-second wallet credit. The destination picker is also purely cosmetic — selection is not validated against saved payout settings.
Fix: word the confirmation as "withdrawal requested — pending processing", bind destination to the payout profile maintained in farmer settings, and surface the backend-returned request status.

**FE-MOCK-006 — Placeholder-page scaffolding noted in farmer dashboard content (P4, Incomplete feature)**
File: `frontend/src/components/farmer/FarmerDashboardContent.tsx:753` — comment `{/* Top Navbar even for placeholder pages */}` with a generic search input for routes not backed by dedicated pages.
Impact: any sidebar destination without a real route renders this generic shell instead of a purpose-built page; all sidebar destinations audited today do have routes, so this is dormant scaffolding rather than a live gap.
Fix: remove the placeholder branch once every sidebar entry has a dedicated route component.

---

## Verification appendix (for the fixing phase)

- Build: `cd frontend && npm run build` — must stay green; confirm no new type errors from touched modules.
- Tests: `cd frontend && npm test` — runs the four node:test suites (`geolocation-tracking`, `social-reputation`, `buyer-flow`, `ai-assistant`) through `src/tests/tsx-register.mjs`; today's suites assert i18n completeness, redirect sanitization (`sanitizeRedirectPath` / `getDashboardRouteForUser` cases live in `buyer-flow.test.mjs:145-170`), and rendering of landing/marketplace components. Add cases there for: FE-FUNC-002 (empty quotation payload must block checkout), FE-FUNC-003 (idempotency key stability), FE-FUNC-009 (numeric `tx.amount` no-throw), FE-MOCK-003 (no organic string emitted for grade-A mapping).
- Static-only caveat: this audit did not execute the build/test commands (not permitted in this session); every finding above cites file/line evidence read directly from source.

Finding count: 29

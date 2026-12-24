# Production Readiness Audit — AgriMarket (Agriculture Marketplace)

**Audit date:** 2026-12-23 (consolidation of five parallel white-box tracks)
**Mode:** READ-ONLY. No application source file was modified; the only artifact produced by this audit is this report.
**Inputs:** `docs/audits/track-backend-security.md` (18 findings), `docs/audits/track-backend-functional.md` (54), `docs/audits/track-frontend.md` (29), `docs/audits/track-mobile.md` (21), `docs/audits/track-devops.md` (self-reports 32; its own enumeration lists 19 DEVOPS + 5 INFRA + 9 INTEG = 33 findings — the undercount is noted here and the enumeration governs). Raw track findings: 155 (18 + 54 + 29 + 21 + 33). Consolidation: 30 findings were merged into stronger twins (each preserved via "≈"/explicit merge notes in the register), 1 devops entry (INTEG-007) was excluded because the track itself records it as a verified control with no defect, and 2 mobile findings were removed after source re-verification showed the claimed missing routes exist. That yields 122 track-derived rows plus 2 consolidated cross-track rows (OAUTH-001, REALTIME-001) = **124 unique findings: 2 P0, 12 P1, 39 P2, 54 P3, 17 P4**.

---

## 1. Executive Summary

The platform is functionally far more complete than the typical pre-launch codebase: every buyer, farmer, delivery-worker, admin and superadmin surface on web and mobile resolves from real backend endpoints against a real PostgreSQL/PostGIS schema, order placement is transactional with guarded stock reservation and idempotency keys, payments use timing-safe HMAC webhook verification plus server-side gateway re-verification, auth implements rotating refresh-token families with reuse detection, uploads are magic-byte validated and Cloudinary-signed, and the mobile client ships an unusually strong offline-action/GPS queue with contract tests pinning backend payload shapes. No fabricated feature screens were found anywhere.

Production readiness is nonetheless blocked by two P0 defects and a cluster of P1 deployment and security gaps:

- **Forged payment confirmation is possible outside `NODE_ENV=production`** (`backend/src/services/payment.service.ts:331` pushes the literal `'dev'` HMAC secret when no Chapa secret is configured). Any staging/preview/QA deployment without the env var accepts attacker-computed webhooks that mark orders COMPLETED and commit stock with zero payment.
- **Production deploys never apply database migrations or enable PostGIS** (`render.yaml:15-16` runs only `npm install && npm run build` then `npm start`). A fresh production database boots the app with every geospatial, social, cart, and AI/RAG query failing at runtime.
- **The deployed configuration cannot deliver OTPs, payments, uploads, Google sign-in, or AI answers**: `render.yaml` omits every Chapa, Cloudinary, Google, Groq, SMS, and Redis variable, and the notification service reports mock success when keys are absent — users would be locked out of verification while the platform reports delivery success.
- **The frontend service cannot serve traffic on Render** (`frontend/package.json` pins `next start --port 3000` against the injected `PORT`).
- **Admin moderation is broken at runtime**: the farmer/worker suspension and buyer deactivation branches write a `revokedAt` field that does not exist on `RefreshToken` (`backend/src/services/admin.service.ts`, three writes), so every suspension/deactivation throws a Prisma validation error and rolls back.
- **Mobile Google Sign-In ships inoperative** (`mobile/.env` lacks `EXPO_PUBLIC_GOOGLE_REDIRECT_URI`, so every native Google button renders a setup alert), and mobile has **no push notifications** at all — a material gap for a logistics marketplace.

Strengths worth preserving: JWT rotation/revocation, atomic order+inventory transactions, payment webhook idempotency design, Prisma-parameterized data access with zero raw SQL injection surface, Cloudinary server-signed uploads, offline-first mobile queues, Socket.IO tracking parity across backend/web/mobile, and 20 backend + 4 frontend + 7 mobile test suites (even though only a subset runs in the default pipeline/CI).

Weaknesses: environment/deployment configuration drift (dead and missing env knobs), non-production fallbacks in payment/notification/auth paths, polling-based realtime on web, unbounded backend list queries, missing hot-path indexes and one missing unique constraint that the duplicate-rating handler depends on, absent observability (no structured logs, error tracking, backups, or secret rotation), and no refund or support-ticket resolution path.

**Readiness verdict (one line): NOT READY — CRITICAL SECURITY OR FUNCTIONAL BLOCKERS REMAIN** (see Section 13 for the evidence-based justification).

---

## 2. Repository Inspection Coverage

| Track | Inspected |
|---|---|
| Backend security | All of `backend/src` (controllers, routes, services, middleware, config, utils), `prisma/schema.prisma`, `.env.example`, `backend/package.json`; full route-authorization matrix incl. Socket.IO handshake/room authorization; two suspected BOLA areas cleared line-by-line and recorded as verified controls. |
| Backend functional/database | `app.ts`, `index.ts`, `socket.ts`; 16 controllers; 15+ services incl. `services/logistics/inventory.service.ts`; middleware; complete `schema.prisma`; every migration SQL scanned for destructive DDL/DML; all 20 test suites read (five in full); `seed.ts` and `src/scripts/*` credential scan; `backend/package.json`. |
| Frontend | Every file under `frontend/src` (app router pages/layouts, components, hooks, contexts, lib API clients, `middleware.ts`, `src/tests`), `frontend/package.json`, `next.config.ts`; repo-wide scans for `dangerouslySetInnerHTML`, localStorage/sessionStorage, mock/dummy/placeholder markers, fallback asset paths. Static analysis only — `npm run build` / `npm test` were **not executed** in the read-only session. |
| Mobile | Full read of `mobile/src` (all screens, components, hooks, services, contexts, utils, lib, constants, tests), `package.json`, `app.json`, `eas.json`, `tsconfig.json`, `mobile/.env`, `mobile/.env.example`; endpoint inventory diffed against the web surface; tests reviewed but not executed. |
| DevOps | `render.yaml` (full), the single workflow `.github/workflows/ci.yml` (full), both `.env.example` files, all three `package.json` manifests, backend config modules, payment/cloudinary/notification/auth/AI service integration surfaces, migration destructive-statement scan, repo-wide Docker/OpenAPI sweep (zero Dockerfiles, zero API specs), `docs/` inventory, `git ls-files` hygiene sweeps, and a mechanical env-var read-vs-documentation diff. |

**Modules not inspected and why**

- No Dockerfile/compose/OpenAPI artifacts exist to inspect (DevOps sweep confirmed zero).
- No frontend or mobile end-to-end/dynamic testing was performed (read-only mandate; both tracks record their canonical commands — `frontend: npm run build && npm test`, `mobile: npm test`, `npm run lint`, `npx tsc --noEmit` — as unexecuted).
- Backend suites were read, not executed, in the functional track; the DevOps track records CI as the only place those commands run.
- The logistics router (`logistics.routes.ts`) received mount-level verification only; the backend security track explicitly flags per-route guards inside that router as "verify when next touched".

**Limitations (including the frontend/mobile session-failure caveat)**

- The frontend and mobile track agents suffered a late-session failure ('No valid token found'). Their reports were therefore re-checked for completeness before consolidation: both end with complete final sections and explicit finding counts (29 and 21), and both carry concrete file/line evidence throughout. They are treated as complete but **static-analysis-only** (no build/test execution, as stated inside each report).
- The mobile track itself declares partial reads: the JSX/StyleSheet tails of `(driver)/dashboard.tsx`, `(driver)/intercity.tsx`, and part of `shared/order/[id].tsx` (completed by a second read), plus a head-plus-spot-check read of the type-only `types/index.ts`.
- During consolidation, the highest-risk frontend/mobile claims were spot-verified against source. Confirmed: the Chapa sandbox page at `frontend/src/app/checkout/simulate-chapa/page.tsx`; the hardcoded Render origin in `frontend/src/lib/apiConfig.ts:9`; the JS-settable `agrimarket_session` cookie marker in `frontend/src/lib/auth.ts:72,86`; the absent `mobile/src/app/shared/_layout.tsx`; the missing `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` in `mobile/.env`; the absence of `expo-notifications` in `mobile/package.json`; and the placeholder hotline literals in `mobile/src/app/(driver)/incidents.tsx:14-15`.
- **Two mobile findings failed re-verification and were removed from the consolidated register rather than silently kept:** MOB-FUNC-001 (missing `/shared/legal` route) and MOB-FUNC-002 (missing `/shared/worker/[id]` route). Both `mobile/src/app/shared/legal.tsx` and `mobile/src/app/shared/worker/[id].tsx` exist in the working tree, so the "unmatched route" defect is not reproducible against current source (the files may postdate the mobile track's read). Any remediation step should still smoke-test those five navigation call sites.
- Backend spot-checks during consolidation confirmed the P0/P1 backend claims: `candidateSecrets.push('dev')` at `payment.service.ts:331`; `DEV_BYPASS_SECRET` default `'agrimarket_dev_2026'` at `requireAuth.ts:18`; three `revokedAt` writes in `admin.service.ts` against a `RefreshToken` model that has no such column (the only `revokedAt` in `schema.prisma` belongs to a location-consent model); `render.yaml` start commands with no migration step; `frontend/package.json` `"start": "next start --port 3000"`.
- The DevOps track intentionally cross-references backend-security-owned findings (webhook depth, CORS abuse vectors, seed credentials) instead of re-filing them; those merges are made explicit in the register.

---

## 3. Architecture Assessment

**Shape.** Next.js 15 App Router client (frontend, role-scoped dashboards) + Expo/React Native client (mobile) + Express/TypeScript API (backend) + PostgreSQL with PostGIS via Prisma (driver-adapter `pg.Pool`, `max: 4`) + Socket.IO for realtime + external integrations: Chapa payments (v1 REST + HMAC webhook), Cloudinary media (server-signed uploads), Redis/Upstash cache (hybrid with in-memory fallback), Google OAuth (backend token verification, web GIS popup and mobile deep-link bounce paths), Groq-backed AI assistant with pgvector RAG (knowledge documents/chunks, conversation persistence), Brevo email + Geez/Ethio Telecom SMS, and geocoding/routing providers.

**Frontend.** Access JWT in memory only, HttpOnly refresh cookie, single-flight refresh, edge middleware plus client `RouteGuard` role gates, per-role typed API clients funneling through `authFetch` with normalized errors. Architectural risks: the buyer dashboard is one ~4,000-line client component owning all nine tabs (FE-PERF-001); role/middleware protection is advisory at the edge (FE-SEC-004); chat and notifications poll instead of reusing the existing authenticated socket transport (REALTIME-001, FE-FUNC-006); a sandbox payment page ships on a production route (FE-SEC-005).

**Mobile.** Expo Router with role group layouts, SecureStore token lifecycle with rotation-aware refresh, offline action/GPS queues with idempotency keys and dead-lettering, react-native-maps + Socket.IO tracking. Risks: no push notifications (MOB-FUNC-004), the `shared/*` route group has no auth/role layout (MOB-SEC-003), Google OAuth cannot complete on native builds as configured (OAUTH-001), no TLS pinning (MOB-SEC-002), and cart persistence rides SecureStore's ~2 KB value cap (MOB-FUNC-006).

**Backend.** Layered controllers/services over Prisma with transactional order placement, guarded conditional-update inventory reservation, reservation reaper, transition-mapped delivery lifecycle with timing-safe POD OTP, Redis-cached rating summaries, and keyset-paginated social feed. Risks: non-production fallbacks in payment/notification/auth paths (SEC-001, SEC-002, SEC-006, MOCK-001/002), idempotency and assignment checks placed outside their transactions (FUNC-003/004), unbounded list queries with per-row aggregation (FUNC-009/010 + DB-013), per-request platform-settings reads (FUNC-019), and a chat namespace absent from the socket server (REALTIME-001).

**Database.** ~60 models with consistent `Decimal(14,4)` money / `Decimal(14,3)` stock and price-snapshotting order items; strong cascade/unique coverage on hot integrity paths. Gaps: one missing unique constraint the duplicate-rating handler depends on (DB-001, merged into FUNC-006), non-unique `Payment.gatewayReference` with suffix-matching resolution (DB-003), missing hot-path indexes (DB-004), free-text lifecycle statuses (DB-008), schema/code drift on `RefreshToken.revokedAt` (DB-005, merged into FUNC-001), and destructive migrations without archival tables (DB-011).

**External integrations.** All are real implementations, not mocks: Chapa initialize/verify/webhook with amount+currency re-verification; Cloudinary SDK uploads with signed private URLs; Groq chat/streaming with retry/backoff and a 503-not-configured path; Google ID-token verification with audience/issuer checks; Socket.IO event names and `auth.token` handshake verified byte-for-byte across backend/web/mobile (INTEG-007, recorded as a verified control, not a finding). The dominant architectural risk is **configuration, not code**: the deployment blueprint omits every third-party credential (DEVOPS-003 absorbing INTEG-004/005-backend/006/009), the Chapa webhook URL defaults to `http://localhost:5000` (INTEG-003), and horizontal scaling is silently single-node because Redis and the socket adapter are unprovisioned (INFRA-001 absorbing INTEG-008) while all rate limiters stay per-process (SEC-005 absorbing INFRA-003).

**Cross-client contract.** No OpenAPI/JSON-schema or shared socket-payload artifact exists; three hand-maintained type sets drift silently (INTEG-002). The mobile contract suites partially compensate today.

---

## 4. Security Audit

All 25 security-category findings from the consolidated register. Format: ID (merged twins) · severity · category · file/lines · description · exploitation · business impact · fix.

**SEC-001 (absorbs MOCK-010) · P0 · Security · `backend/src/services/payment.service.ts:~203-215` (fallback at line 331)**
When both `CHAPA_WEBHOOK_SECRET` and `CHAPA_SECRET_KEY` are unset and `NODE_ENV !== 'production'`, webhook verification pushes the literal `'dev'` as the HMAC secret; the non-production verify path also auto-returns verified without a key. Exploitation: anyone who reads this repository computes `HMAC-SHA256(body, 'dev')`, sends it as `x-chapa-signature` to `POST /api/payment/chapa/webhook` (or its `/api/v1/...` aliases), and marks any order COMPLETED with stock committed — free checkout on any staging/preview deployment. Business impact: fraudulent completed orders, committed inventory, and corrupted seller revenue accounting. Fix: delete the `'dev'` fallback and return `false` whenever no secret is configured; refuse to boot the payment module without `CHAPA_WEBHOOK_SECRET`/`CHAPA_SECRET_KEY`; gate the auto-verify path behind an explicit `PAYMENT_SANDBOX_MODE=true` flag.

**SEC-002 (absorbs MOCK-007) · P1 · Security · `backend/src/middleware/requireAuth.ts:18-21`**
`DEV_BYPASS_SECRET` defaults to the source-committed `'agrimarket_dev_2026'`; with `ENABLE_DEV_ADMIN_BYPASS=true` (accidentally copied `.env`), the header `x-dev-admin-bypass: agrimarket_dev_2026` yields `req.auth = { sub: 'dev-admin', role: 'SUPERADMIN' }`, bypassing JWT, tokenVersion, and isActive checks, and writes unattributable audit-log actors. Fix: delete the string default, require a ≥32-char random secret when the bypass is enabled (or remove the mechanism entirely and seed a dedicated test SUPERADMIN), and log every use.

**SEC-003 · P1 · Security · `backend/src/middleware/rateLimiter.ts:73-79` + `backend/src/services/auth.service.ts` (`verifyOTPUser`)**
The OTP limiter keys `ip:identifier` (6 attempts / 15 min) with no server-side per-user failure counter or lockout; IP rotation buys a fresh budget per IP. Password-reset codes additionally return `valid: true` without consuming the OTP record. Impact: OTP brute force bounded only by attacker IP supply, and replayable reset codes. Fix: add a per-user failed-attempt counter (DB column or Redis) locking verification after 5 failures; consume (`isUsed`) the OTP inside `verifyPasswordResetCode` or exchange it for a short-lived single-use token.

**SEC-004 · P1 · Security · `backend/src/controllers/auth.controller.ts` (~110-130, ~175-195, ~235-255, ~300-320, Google/link handlers)**
The 15-minute access token is returned in every auth JSON body (`accessToken` + `token`) for all clients, not only mobile, alongside the HttpOnly cookie. Exploitation: any client-side XSS that persists the body token gains session capability where a cookie-only design would not; body tokens also flow into client logs/caches. Fix: gate body tokens behind `isMobileClient(req)` exactly like the refresh token and serve web clients exclusively from the HttpOnly cookie.

**SEC-005 (absorbs INFRA-003) · P1 · Security/Scalability · `backend/src/middleware/rateLimiter.ts:12-45` (`MemoryRateLimiter`)**
All eleven limiters (auth, OTP, recovery, refresh, payment, API, engagement, AI) keep counters in a per-process `Map`; the shipped Redis/Upstash clients back nothing. Exploitation: under cluster mode, replicas, or pods, effective budgets multiply by instance count — the login ceiling becomes `20 × N` per 15 minutes. Business impact: brute-force and payment/AI abuse protection silently weakens with scale-out. Fix: back the limiter with the existing Redis/Upstash counters, keeping the in-memory map only as a logged degraded fallback.

**SEC-006 · P1 · Security · `backend/src/routes/payment.routes.ts:21` + `backend/src/controllers/payment.controller.ts` (`handleSimulatePayment`)**
`POST /api/payment/simulate-success` requires only `requireAuth`, not an admin role, and its only production defense is `NODE_ENV === 'production'`. On any internet-reachable environment whose `NODE_ENV` is `staging`/`test`/unset, a freshly self-registered BUYER confirms their own order as paid with zero payment — committing reserved stock, dispatching delivery jobs, and corrupting revenue accounting (ownership scoping limits it to the caller's own orders). Fix: add `requireRole('ADMIN','SUPERADMIN')` and drive the gate with an explicit `PAYMENT_SIMULATION_ENABLED` flag instead of inferring safety from `NODE_ENV`.

**SEC-007 (absorbs FUNC-020) · P2 · Security · `backend/src/app.ts:37-39` (CORS callback) + `backend/src/socket.ts:28-60` (`isOriginAllowedForSocket`)**
Requests lacking an `Origin` header are always accepted with `credentials: true`, on both HTTP and Socket.IO; the refresh cookie uses `sameSite: 'none'` whenever `secure` resolves true. Exploitation: scripted credential-replay tools (non-browser) attach cookie-authenticated requests with no origin validation; browser-side protection rests entirely on cookie scoping. Business impact: CSRF-adjacent exposure of authenticated surfaces. Fix: keep no-origin allowance for mobile/server-to-server but tighten the refresh cookie to `sameSite: 'lax'` where topology allows, add `Vary: Origin`, and document that CORS is not an authorization boundary here.

**SEC-008 (absorbs FUNC-007, DB-002) · P2 · Security/Database · `backend/src/services/auth.service.ts` (~198, ~355, ~430) + `backend/prisma/schema.prisma` (`User.otpCode`, `model OTPVerification`)**
Registration/resend/reset OTPs are generated with `Math.random()` (non-cryptographic), stored verbatim in plaintext in two divergent stores (`users.otpCode` vs `otp_verifications.code`), and compared non-constant-time; the delivery-OTP path already demonstrates the correct `crypto.randomInt` + `timingSafeEqual` pattern, and refresh tokens are already SHA-256 hashed. Exploitation: a database read breach exposes every pending account-verification and password-reset code, enabling immediate account takeover. Business impact: mass account takeover risk from any storage-layer compromise. Fix: generate all OTPs with `crypto.randomInt`, store only SHA-256 digests in a single `(userId, purpose)` OTP store with expiry/attempt columns, and compare with `timingSafeEqual`.

**SEC-009 · P2 · Security · `backend/src/services/auth.service.ts:~340-378` (`resendOTPUser`)**
Registration OTP resend overwrites `user.otpCode` but never marks prior `OTPVerification` rows `isUsed`, unlike the password-reset flow which invalidates explicitly. Impact: intercepted earlier SMS codes stay valid, the table accumulates live codes per account, and OTP audit trails are unreliable. Fix: inside the resend transaction, first `updateMany({ where: { userId, purpose: 'REGISTER', isUsed: false }, data: { isUsed: true } })`.

**SEC-010 (absorbs SEC-011 and DEVOPS-018) · P3 · Security · `backend/src/app.ts:82-108` (CSP/header block) + CORS suffix matching**
CSP omits `script-src`, `frame-ancestors`, and `form-action` while `default-src`/`connect-src` include blanket `https:`/`wss:` — effectively allowing scripts and connections from any secure origin, neutralizing CSP as XSS containment; `X-Content-Type-Options`, `X-Frame-Options`, HSTS, and `Referrer-Policy` are absent; CORS/Socket.IO accept any hostname where `incomingHost.endsWith('.' + configuredHost)`, so a sibling-subdomain takeover is auto-allowed. Fix: set `script-src 'self'`, `style-src 'self'`, `frame-ancestors 'none'`, `form-action 'self'`, enumerated `connect-src` origins, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, HSTS at the TLS edge, `Referrer-Policy: strict-origin-when-cross-origin`, and replace suffix matching with an explicit subdomain allow-list.

**SEC-012 · P3 · Security · `backend/src/middleware/rateLimiter.ts:126-131` + `backend/src/routes/chatbot.routes.ts:24-26`**
Both AI endpoints use `optionalAuth`, so fully anonymous clients drive Groq-backed inference/streaming with no account or cost attribution; the limiter's per-IP key preserves fairness but the unauthenticated paid-quota surface remains. Fix: require lightweight verification for `/stream`, cap anonymous prompt length/concurrency, and add a global anonymous budget with a circuit breaker on Groq failures.

**SEC-013 (absorbs MOCK-008) · P3 · Security/Code Quality · `backend/src/routes/post.routes.ts:22` + `backend/src/controllers/post.controller.ts:15-32` + `backend/src/services/post.service.ts` (`getFallbackMediaAsset`/`inMemoryAssetStore`)**
`GET /api/posts/media/:filename` is mounted before any auth or limiter and passes the raw path parameter into the asset lookup without rejecting `..`, `/`, `\`; the service currently resolves only a fixed in-memory asset map populated by prior uploads (lost on restart, inconsistent across instances). Impact: unauthenticated enumeration today; any future filesystem/Cloudinary-derived lookup turns the same unvalidated parameter into a traversal primitive. Fix: validate `filename` against `^[A-Za-z0-9._-]+$`, add 404 caching, serve media exclusively from Cloudinary, and restrict the fallback route to test builds.

**SEC-014 · P3 · Security · `backend/src/controllers/onboarding.controller.ts:~180-232` (`serveDocument`)**
Authorization for fetching a verification document is decided by `string_contains: filename` over profile JSON plus a fallback `JSON.stringify(draft).includes(filename)`; callers can plant arbitrary filenames inside their own onboarding draft. Impact: unsound authorization predicate for admin-review-dependent document access, exploitable only with a guessed `<timestamp>-<uuid>.<ext>` name but structurally wrong. Fix: store document references as first-class rows keyed by owner and authorize with an equality lookup on `(ownerId, filename)`; remove the stringified-draft fallback.

**SEC-015 · P3 · Security · `backend/src/controllers/buyer.controller.ts:46-49` (`getBuyerContext`)**
Missing auth subjects silently become the shared synthetic identity `'default-buyer'` for cart/order/address/notification/favorite handlers. Routes are wrapped in `requireAuth` today, but a refactor that drops middleware would fail open, coalescing per-user rows under one pseudo-account. Fix: throw `AuthenticationError` when `req.auth?.sub` is absent.

**SEC-016 · P3 · Security · `backend/src/controllers/worker.controller.ts:~810-820` (`updateDeliveryStatus`)**
The proof-of-delivery OTP (correctly compared with `timingSafeEqual` and capped at five attempts) is concatenated verbatim into persisted `deliveryEvent.notes`, which surface in buyer/admin job timelines. Impact: the handshake secret is disclosed to anyone viewing the timeline during its validity window, defeating the attempt counter when events are exported/logged. Fix: persist only `[Verification Code: accepted]` (or an HMAC) and keep the raw value transient.

**SEC-017 · P4 · Security · `backend/src/controllers/superadmin.controller.ts` (~90-100 and `updateUserRole`/`updateUserStatus` catch blocks)**
Three privileged handlers inline `err?.message` into 400 bodies instead of routing through the sanitizing `errorHandler`, disclosing Prisma constraint/schema details and infrastructure hints to superadmin endpoint callers. Fix: replace each inline catch payload with `return next(err)`.

**SEC-018 · P4 · Security · `backend/src/controllers/farmer.controller.ts:~540-575` (`updateProduct`)**
`description`, `unit`, and `qualityGrade` are persisted without type/length/enum validation (name/status/numerics are validated). Impact: oversized strings and out-of-vocabulary units that later break quantity arithmetic and pricing display — data-integrity, not privilege escalation, since the writer is the verified owner. Fix: bound description length and validate `unit`/`qualityGrade`/`handlingRequirement` against allowed values.

**FE-SEC-003 · P2 · Security/PII storage · `frontend/src/lib/auth.ts:250-292` (+ cleanup keys at `:70-84`)**
The full `AuthUser` object (name, phone, email, role, verification flags) is serialized into localStorage as `agrimarket_user_profile` for instant hydration, surviving partial logout cleanup and able to display stale role/verification state until `/api/auth/me` refreshes. Impact: persistent PII exposure under XSS or shared-device use even though the JWT is memory-only. Fix: cache only display-safe fields or hydrate from a server lookup; add a TTL and validate cached role before rendering role-gated UI.

**FE-SEC-004 · P2 · Security/Authorization · `frontend/src/middleware.ts:47-72`, `frontend/src/components/auth/RouteGuard.tsx:32-90`, role layouts**
Middleware grants passage when any of `agrimarket_refresh`, `accessToken`, or `agrimarket_session` cookies exists; `agrimarket_session=1` is a JS-settable non-HttpOnly flag (`lib/auth.ts:72,86` — re-verified), so an unauthenticated visitor can bypass the middleware redirect, and `RouteGuard` state can be stubbed pre-hydration. Actual data exposure still depends on backend rejection of bearer-less calls (backend scope), but the frontend presents advisory, not enforced, protection. Fix: treat the session marker as UX-only, gate middleware on the HttpOnly refresh cookie's presence/shape, and never fire pre-auth fetches from role layouts (see FE-PERF-003).

**FE-SEC-005 (absorbs FE-MOCK-002) · P2 · Security/Payments · `frontend/src/app/checkout/simulate-chapa/page.tsx:15-17, 44-78` + `frontend/src/lib/paymentApi.ts:79-88`**
A realistic "Chapa Payment Sandbox" gateway page ships on a production route, guarded only by `RouteGuard allowedRoles={['BUYER','ADMIN','SUPERADMIN']}` — every ordinary buyer can open it in any environment. It collects method/phone fields that are never sent, defaults `amount` to `'1,250.00'` and `txRef` to `AGRI-TEST-<now>` when query params are absent, and POSTs `/api/payment/simulate-success`. Impact: buyer-triggerable free checkout wherever the backend route is reachable outside sandbox mode (pairs with SEC-006), plus social-engineering exposure and fabricated payable amounts. Fix: build-gate the route out of production bundles, remove invented defaults/fields, and make the backend refuse simulation unless sandbox mode is explicitly enabled.

**FE-SEC-006 · P2 · Security/Data retention · `frontend/src/lib/auth.ts:180-205` + `frontend/src/lib/offlineQueue.ts:34-88`**
Logout (`clearClientSessionState`) removes profile/remember/legacy token keys but not `agrimarket_courier_offline_queue_v1` or `agrimarket_gps_offline_queue_v1` (up to 100 precise GPS fixes). Impact: after logout on a shared device, queued order/incident payloads and location history remain readable indefinitely and auto-flush on next login. Fix: clear both queue keys (dispatching their change events) inside `clearClientSessionState`, and expire GPS fixes by age on read.

**FE-SEC-007 (absorbs MOB-SEC-004) · P3 · Security/Auth flow · `frontend/src/app/auth/google/callback/page.tsx:27-33` + `frontend/src/lib/auth.ts`; mobile counterpart `mobile/src/services/googleRedirect.ts` (module-level `pendingAuth`)**
On web, the OAuth `state` parameter is used as a redirect hint (accepted if it starts with `/`) with no round-trip nonce verification, leaving login-CSRF/session-fixation-style confusion and same-origin-only post-login redirects to attacker-chosen paths. On mobile, the pending state comparison exists but lives only in module memory, so a process kill mid-OAuth aborts the flow safely but roughly. Fix: generate a random nonce in `GoogleAuthButton`, embed it (plus the sanitized redirect) in `state`, verify before consuming `code`, drop the code on mismatch; optionally persist the mobile nonce (never tokens) in SecureStore with a short TTL.

**MOB-SEC-001 · P3 · Security/Privacy · `mobile/src/hooks/useAutoLocationDiscovery.ts:~55-75` + `mobile/src/components/location/LocationConsentCard.tsx`**
Any signed-in role (including buyers) auto-uploads a foreground GPS fix to `/api/locations/update` on home/browse mount (`source: 'MOBILE_DISCOVERY'`) before any consent prompt; revoke controls exist only inside account settings/driver profile. Impact: privacy-expectation defect (role-scoped server-side, not a leak). Fix: gate the discovery upload behind a one-time consent prompt or restrict automatic upload to location-dependent roles.

**MOB-SEC-002 · P3 · Security · `mobile/src/services/api.ts` (`rawFetch`), `mobile/src/services/socketClient.ts`**
No TLS certificate pinning anywhere in the mobile dependency set or code. Impact: on-device proxies/MITM CAs can read JWTs, refresh tokens, and location payloads in transit. Fix: evaluate pinned fetch for the auth and payment paths only, weighing pin-rotation operational cost.

**MOB-SEC-003 · P2 · Security · `mobile/src/app/shared/` (no `_layout.tsx` — re-verified)**
The `shared/*` segment (account-settings, addresses, messages(+`[id]`), order/delivery/product/farmer/worker detail, notifications, farmers, support) has no auth/role guard layout, unlike every role group. Impact: deep links such as `agrimarket://shared/delivery/<jobId>` render authenticated screens for guests/mismatched roles, which then fail on backend 401/403 — no data exposure, but raw error views and reachable driver-oriented UI shells. Fix: add `src/app/shared/_layout.tsx` enforcing user presence plus per-route role restrictions using the role groups' redirect pattern.

**Removed after re-verification:** MOB-FUNC-001/MOB-FUNC-002 were functional (not security) findings and are covered in Section 2. No security finding was dropped.

---

## 5. Functional Audit

Broken workflows and incorrect logic, by flow. (Payments refund/eligibility defects also touch Section 6.)

**Auth and account lifecycle.** Registration, OTP verification, refresh rotation with reuse detection, and enumeration-safe password recovery are correctly implemented end-to-end on backend, web, and mobile. Residual defects: OTP entropy/storage/brute-force weaknesses (SEC-003/008/009); account enumeration through verify/resend OTP 404 responses while `forgotPassword` is deliberately generic (FUNC-008); access-token body exposure (SEC-004); web OAuth state not used as a CSRF nonce (FE-SEC-007); **mobile Google Sign-In ships non-functional** — `mobile/.env` defines the client ID but not `EXPO_PUBLIC_GOOGLE_REDIRECT_URI`, so `isGoogleRedirectConfigured()` is false and both "Continue with Google" and "Link Google Account" render a setup alert (OAUTH-001, consolidated from MOB-FUNC-003 + FE-SEC-002 + the backend-credential half of INTEG-005); mobile password reset skips the `verifyResetCode` step and keeps the dead method (MOB-FUNC-009).

**Farmer onboarding, verification, and moderation.** The verification gate is genuinely enforced across product creation/activation, order fulfillment, and post publishing. However, the admin suspension/deactivation branches write `RefreshToken.revokedAt`, a field absent from the schema (`admin.service.ts`, three writes re-verified), so SUSPEND_FARMER/SUSPEND_WORKER/DEACTIVATE_BUYER throw Prisma validation errors, roll back the whole status transaction, and return HTTP 500 — report-driven enforcement never lands (FUNC-001, absorbing DB-005). Admin verification also synthesizes missing profiles with invented farm coordinates and vehicle defaults instead of 404 (FUNC-014), and document serving authorizes by substring over JSON blobs (SEC-014).

**Product management.** Full CRUD on backend, web, and mobile with ownership checks verified line-by-line. Defects: hard delete breaks on listings referenced by order items (FK restrict surfaced as 500) and destroys report/review targets (FUNC-005); creation silently re-categorizes unknown `categoryId` to "first category found" and persists asymmetrically sourced pickup coordinates (FUNC-012); stock edits can drop below outstanding reservations and drift the ledger via clamped commits (FUNC-018); free-text fields persist unvalidated (SEC-018); mobile edit screens fetch the whole product list and client-side `find` (MOB-PERF-003).

**Marketplace/search.** Real filtered search on all clients. Backend loads the full catalog into memory before sorting/limiting and resolves city per listing (N+1) (FUNC-009); `sortBy`/price/radius query parameters are accepted with silent fallbacks instead of 400s (FUNC-011); web search refetches per keystroke with no debounce or stale-response guard (FE-PERF-002); neither web list UI exposes pagination/load-more (FE-PERF-006); backend serves placeholder tomato images for photo-less listings and dashboards (MOCK-005).

**Orders.** Placement is genuinely atomic with guarded reservation SQL, snapshot pricing, idempotency-key uniqueness, cross-account conflict checks, and a reservation reaper. Defects: farmer order status/availability updates mutate local state first and only `console.warn` on API failure — no toast, rollback, or refresh, so farmers pack orders the platform still treats as pending (FE-FUNC-001, P1); the buyer order idempotency key is regenerated per submission attempt (`idemp-${Date.now()}-${Math.random()}`), defeating backend dedupe for double-clicks (FE-FUNC-003); checkout totals fall back to client-invented 5% commission and free delivery when the quotation payload resolves but is empty, letting buyers confirm mispriced orders that the backend then charges authoritatively (FE-FUNC-002); farmer earnings CSV export and sign-coloring call `tx.amount.startsWith('-')`, which throws and crashes the page when amounts arrive numeric (FE-FUNC-009).

**Payments (Chapa).** The initialize → hosted checkout → verify → webhook pipeline is implemented with amount/currency re-verification and reservation re-commit on retry. Defects: the P0 `'dev'` webhook-secret fallback and non-production auto-verify (SEC-001); simulation reachable by any authenticated buyer outside production `NODE_ENV` (SEC-006); silent sandbox degradation of initialize/verify when the key is missing (MOCK-002); the idempotency check for payment finalization sits outside the transaction, so webhook and buyer-return verify can interleave into double inventory commits and duplicate shipment creation (FUNC-004); `gatewayReference` is non-unique and resolution falls back to six-character suffix matching that mostly misses and can collide (DB-003); **no refund endpoint exists** despite full REFUNDED/PARTIALLY_REFUNDED/dispute modeling — buyers have no money-recovery path for failed/disputed delivered orders (FUNC-002); web ships a sandbox gateway page with fabricated defaults on a buyer-reachable route (FE-SEC-005); mobile never sends a `returnUrl` to `initializeChapa` and its `tx_ref` deep-link verification branch is effectively unreachable, leaving payment status stale until manual refresh (MOB-FUNC-005); the backend Chapa webhook URL defaults to `http://localhost:5000` and `CHAPA_PUBLIC_KEY`/`CHAPA_MODE`/`CHAPA_ENCRYPTION_KEY` are documented but consumed nowhere (INTEG-003).

**Delivery and logistics.** The broadcast/offer/accept model is sound and the lifecycle enforces transition maps plus timing-safe, attempt-capped POD OTP. Defects: `acceptOffer` reads-then-writes without row locks or conditional claim updates, allowing double-assignment and concurrent over-accept past the 3-job cap (FUNC-003); dispatch fabricates "Addis Ababa Hub" pickup labels for farms in other regions and treats listing quantity (box/bunch/kg) as kilograms in capacity filtering (FUNC-013); dispatch also contains a test-environment synthetic-worker branch inside production service code (MOCK-003) and hardcodes corridor labels, incentive pricing (`120 + (n-2)*60`), and carbon coefficients (`0.192/kg`) not derived from governed `PricingRule`/`TransportRate` data (MOCK-004); the POD code leaks into persisted event notes (SEC-016); web socket clients capture a token snapshot at effect time with no reconnect-time refresh, so post-expiry reconnects carry stale bearers and degrade to REST fallback indefinitely (FE-FUNC-007).

**Messaging.** Persistence, participant/admin authorization, unread groupBy counts, and mobile optimistic sends with dedupe/read ticks are correct. Defects: the Socket.IO server implements only tracking/fleet/GPS rooms — there is no chat namespace, so web chat polls every 4 seconds per open tab and conversation lists refresh only manually (REALTIME-001, merged from FUNC-015 + FE-FUNC-005); web never invokes the defined `messageApi.markAsRead`, so unread badges never clear (FE-FUNC-004) — note the mobile client does mark threads read, a client-behavior disagreement preserved here rather than averaged away; conversation creation races on the unique pair and returns 201 even for pre-existing conversations (FUNC-016); message insert and conversation bump are not transactional (DB-014).

**Notifications.** Backend persistence and role-scoped list/mark-read endpoints are real. Defects: email/SMS providers return mock success when credentials are absent (with a personal Gmail sender fallback), so OTP/transactional messages silently never send while callers record success (MOCK-001, absorbing DEVOPS-013); web fetches notifications once per dashboard load with no socket/poll refresh (FE-FUNC-006); mobile has no push channel at all — no `expo-notifications`, no device-token registration — so time-critical driver offers expire unseen (MOB-FUNC-004).

**Admin management.** Web admin dashboards consume real metrics/governance endpoints and role layouts gate ADMIN+SUPERADMIN; mobile intentionally blocks admin roles to a sign-out screen. Backend defects: the broken suspension path (FUNC-001); no refund endpoint (FUNC-002); support tickets accumulate with no admin list/reply endpoint anywhere despite a `SupportTicket.reply` column (FUNC-017); admin/superadmin error bodies leak raw exception text (SEC-017).

**AI chatbot.** A real Groq integration (chat/stream/conversations/knowledge ingestion) consumed by web (SSE streaming) and mobile (trilingual prompts, escalation). Defects: anonymous cost-bearing surface (SEC-012); production returns 503 until `GROQ_API_KEY` is provisioned and RAG silently downgrades to local-hybrid embeddings without an embedding key (DEVOPS-003/INTEG-006); mobile ships static fallback suggestion chips when the endpoint errors (MOB-MOCK-003).

**Web-specific functional residue.** Buyer profile header hardcodes the role label (FE-FUNC-010); the tracking REST fallback double-polls while the socket is merely connecting/erroring (FE-FUNC-008); mobile "Added to cart" confirmation renders below the fold (MOB-FUNC-008); corridor batch accept can submit an empty job list (MOB-FUNC-010); favorite/save toggles swallow failures silently on mobile home/browse/farmers screens (MOB-FUNC-011); mobile cart persistence uses SecureStore's ~2 KB value cap and swallows write failures, so larger carts silently revert (MOB-FUNC-006); mobile localization ships complete EN/AM/OM dictionaries but applies `t()` to one screen, leaving the visible app English-only (MOB-FUNC-007).

---

## 6. Mock Data and Incomplete Features

### Feature Implementation Matrix

Statuses: Fully implemented and verified · Implemented but not fully verified · Partially implemented · Mock implementation · Not implemented · Broken · Not verified in this audit.

| Feature | Frontend (web) | Mobile | Backend | Database | Integration |
|---|---|---|---|---|---|
| Registration | Fully implemented and verified (`signup/page.tsx` real `/api/auth/register`, inline OTP + resend cooldowns) | Fully implemented and verified (`(auth)/register.tsx` → real endpoints) | Fully implemented and verified (register/verify/resend flows; defects SEC-003/008/009, FUNC-008) | Implemented but not fully verified (plaintext dual OTP stores — SEC-008/DB-002) | Fully implemented and verified on both clients; enumeration oracle defect FUNC-008 |
| Authentication | Fully implemented and verified (in-memory JWT, HttpOnly refresh, silent refresh; advisory-only edge gate FE-SEC-004) | Partially implemented (password/OTP/refresh/logout all live; native Google button renders a setup alert — OAUTH-001) | Fully implemented and verified (rotation, reuse detection, tokenVersion; defects SEC-002/003/004) | Implemented but not fully verified (`revokedAt` drift FUNC-001/DB-005; identifier nullability DB-010) | Partially implemented (Google OAuth code path sound; deployment credentials absent DEVOPS-003, mobile redirect URI missing OAUTH-001, web state nonce absent FE-SEC-007) |
| Farmer verification | Fully implemented and verified (`farmerApi.getDashboard` status UI, verification-status page, composer gating) | Fully implemented and verified (KYC submit/draft/status/resubmit, verification banner) | Fully implemented for approval; Broken for suspension/deactivation (FUNC-001) | Fully implemented and verified (`FarmerProfile.verificationStatus` lifecycle) | Implemented but not fully verified (document serving authorized by substring — SEC-014; uploads Cloudinary-signed but creds absent in deploy DEVOPS-003) |
| Product management | Fully implemented and verified (CRUD + image upload; weak failure surfacing FE-FUNC-001) | Fully implemented and verified (create/edit/delete/upload/intercity flags; edit fetches whole list MOB-PERF-003) | Implemented but not fully verified (CRUD verified; hard-delete FUNC-005, mis-categorization FUNC-012, stock drift FUNC-018, unvalidated fields SEC-018) | Implemented but not fully verified (listing statuses/relations real; deletion FK restriction FUNC-005) | Fully implemented and verified (shared endpoints consumed by both clients; mobile contract tests pin payload shapes) |
| Marketplace | Fully implemented and verified (real products/categories/overview, GPS proximity sort; defects FE-PERF-002/006, FE-MOCK-001) | Fully implemented and verified (guest-capable browse/search/filters/radius; fallback category chips MOB-MOCK-002) | Implemented but not fully verified (full-catalog scan + N+1 FUNC-009; param validation FUNC-011) | Partially implemented (no search/GIN or composite indexes — DB-004) | Fully implemented and verified (same public endpoints for web and mobile) |
| Orders | Fully implemented and verified across buyer/farmer views (defects FE-FUNC-001/002/003) | Fully implemented and verified for all three roles (buyer cancel/track/rate, farmer transitions, worker synthesis view) | Fully implemented and verified atomically (defects FUNC-003/004 races, FUNC-018 ledger drift) | Fully implemented and verified (unique idempotency key, snapshot pricing, guarded reservation columns) | Fully implemented and verified (quotation token flows into `createOrder` on web and mobile) |
| Payments (Chapa) | Implemented but not fully verified (real initialize/verify/status flow; sandbox page on production route FE-SEC-005, fallback pricing FE-FUNC-002) | Partially implemented (external-browser handoff works; return path unverified and status stale until refresh — MOB-FUNC-005; COD flow complete) | Partially implemented (P0 forged-webhook path SEC-001; buyer-reachable simulation SEC-006; sandbox degrade MOCK-002; finalize race FUNC-004) | Partially implemented (non-unique `gatewayReference` + suffix resolution DB-003; REFUNDED statuses/fields modeled but unreachable — FUNC-002) | Partially implemented (localhost-default webhook URL and dead config knobs INTEG-003; deployment credentials absent DEVOPS-003) |
| Delivery | Fully implemented and verified (socket + REST snapshot + staleness ticker, offline GPS queue; token staleness FE-FUNC-007) | Fully implemented and verified (live maps, driver tracker with offline queue, POD/OTP/checklist/incident) | Implemented but not fully verified (offer race FUNC-003; fabricated pickup address/unit conflation FUNC-013; POD code leak SEC-016) | Fully implemented and verified (job/offer/event/reconciliation models with unique guards; `CashReconciliation.jobId` lacks FK DB-007) | Fully implemented and verified (socket event-name and handshake parity confirmed cross-client — INTEG-007 verified control) |
| Messaging | Partially implemented (4s polling, unread never cleared FE-FUNC-004, REALTIME-001) | Fully implemented and verified (hybrid socket + REST fallback, optimistic dedupe, read ticks) | Implemented but not fully verified (no chat socket namespace REALTIME-001; create race FUNC-016) | Implemented but not fully verified (unique pair constraint real; non-atomic conversation bump DB-014) | Partially implemented (web polling contract vs mobile socket-capable client disagree — preserved, not resolved) |
| Notifications | Partially implemented (fetched once per dashboard load, no realtime/poll refresh FE-FUNC-006) | Partially implemented (in-app pull lists + mark-read only; no push MOB-FUNC-004) | Partially implemented (persistence real; mock-success email/SMS when unconfigured MOCK-001) | Fully implemented and verified (model + `(userId, status)` index; partial unread index missing DB-004) | Partially implemented (Brevo integrated, SMS tokens absent from deployment INTEG-009/DEVOPS-003) |
| Ratings/Reports | Fully implemented and verified (`ratingApi` summaries/eligibility/submit; admin moderation consumed) | Fully implemented and verified (RatingModal/Breakdown, ReportModal with normalized reasons, farmer reply screen) | Implemented but not fully verified (verified-purchase gating correct; duplicate-rating race FUNC-006) | Partially implemented (no unique constraint backing the P2002 handler DB-001; nullable `targetRole` DB-009) | Fully implemented and verified (shared endpoints across clients) |
| Farmer social posts | Fully implemented and verified (CRUD/likes/comments cursor pagination, composer gated on verification, admin moderation) | Fully implemented and verified (composer + image upload, pagination/edit/delete/comments/likes, public profile tab) | Fully implemented and verified (upload validation, duplicate guard, keyset pagination, transactional recounts, moderation tiers) | Fully implemented and verified (`PostLike(postId,userId)` unique, counter columns recomputed transactionally) | Implemented but not fully verified (public media route unvalidated with in-memory fallback — SEC-013/MOCK-008) |
| Admin management | Fully implemented and verified (`/dashboard/admin/*` metrics/products/farmers/buyers/workers/orders/intercity/transactions/settings/audit/moderation/categories) | Not implemented (by design — ADMIN/SUPERADMIN routed to `admin-blocked` sign-out screen) | Partially implemented (broad real governance; suspension branch Broken FUNC-001; refunds absent FUNC-002; support tickets unanswered FUNC-017) | Fully implemented and verified (audit log, settings, pricing/rate/policy models) | Implemented but not fully verified (error bodies leak internals SEC-017) |
| AI chatbot | Fully implemented and verified (SSE streaming, abort, guest+auth modes, history CRUD; bundle cost FE-PERF-004) | Fully implemented and verified (`SupportAssistant` + status/suggestions/message/conversations, escalate-to-ticket) | Fully implemented and verified (Groq chat/stream + knowledge ingestion; anonymous surface SEC-012) | Implemented but not fully verified (KnowledgeDocument/Chunk + vector path present; retrieval quality not dynamically verified) | Partially implemented (Groq/embedding keys absent from deployment; silent RAG downgrade INTEG-006) |
| Intercity logistics | Fully implemented and verified (quotations/fulfillment, shipment lifecycle, farmer pickup confirm, buyer OTP/dispute, admin consolidation/rates/policies/disputes) | Fully implemented and verified (driver hub claim/release/milestones/gate pickups/incidents/settlements with offline queueing; buyer waybill + OTP) | Implemented but not fully verified (flows verified; fabricated corridor labels/incentive/carbon MOCK-004; test-env synthesis MOCK-003) | Fully implemented and verified (shipment/pickup/event/incident/settlement/quotation models with unique guards) | Fully implemented and verified (quotation token accepted by checkout on both clients) |

Cells marked "Not verified in this audit" do not appear above because every required cell had track evidence; the two matrix rows the mobile track itself could not exercise (Admin management on mobile) state the intentional design decision explicitly.

### Mock/hardcoded/placeholder findings — exact evidence

**Production-path defects (affect real users/deployments):**

- **MOCK-001 (P2)** — `backend/src/services/notification.service.ts:28` (`BREVO_SENDER_EMAIL || 'tolefayiss@gmail.com'`), `:57-67` and `:116-133` — email/SMS send mock-success (`{ success: true, mocked: true }`) with no `NODE_ENV` guard. OTP verification and password recovery report success while nothing is delivered — precisely the state DEVOPS-003 creates in production.
- **MOCK-002 (P2)** — `backend/src/services/payment.service.ts` (`initializeChapaPayment` falls through to a `SIMULATED` checkout URL when the key is missing/malformed and `NODE_ENV !== 'production'`; `verifyTransactionWithChapaApi` auto-verifies) — staging/UAT sign-off can occur against simulated payments.
- **MOCK-004 (P3)** — `backend/src/services/dispatch.service.ts` `getAvailableCorridorBatches` — hardcoded `originRegion: 'Shewa / Oromia Agricultural Belt'`, `destinationZone: 'Metropolitan Commercial Core'`, `corridorIncentive = 120 + (n-2)*60`, `carbonSaved = distSaved * 0.192`. Worker-facing settlement figures are unauditable constants.
- **MOCK-005 (P3, absorbs FE-MOCK-004)** — `backend/src/services/buyer.service.ts` (dashboard/verified items `imageUrl` fallback `'/images/prod_tomatoes.jpg'`), `backend/src/services/admin.service.ts` (topProducts/recentOrders fallbacks), consumed by `frontend/src/app/dashboard/farmer/orders/page.tsx:60-77` (fixed tomato thumbnail per order row, `buyerPhone || 'Not provided'`). Photo-less listings and admin dashboards present a static tomato asset as the farmer's produce.
- **MOCK-006 (P3, absorbs DEVOPS-014)** — `backend/src/scripts/seed.ts:22-33, 1264` — `ADMIN_PASSWORD || 'Admin@AgriMarket2026!'`, `USER_PASSWORD || 'User@AgriMarket2026!'`, printed in a "Default Login Credentials" banner. The `ALLOW_PRODUCTION_SEED` guard exists, but publicly-known fallback credentials remain in source and logs.
- **MOCK-009 (P4)** — `backend/src/controllers/farmer.controller.ts` `getFarmerEarnings` reads `verificationDocuments.withdrawals` JSON and merges with `FarmerWithdrawal` — payout history partially lives in a KYC blob, complicating financial audit.
- **FE-MOCK-001 (P2)** — `frontend/src/app/page.tsx:44-96` — when the public overview returns ≤1 trending entry, the hero fetches 12 arbitrary products and fabricates `trendingProducts` (`trendSignal: 'Fresh Harvest'`) plus min/max/avg price bands, overwriting `featuredMarketPrice`; the code's own comment at line 96 says to keep an honest empty state instead.
- **FE-MOCK-003 (P2)** — `frontend/src/context/CartContext.tsx:26-60` and `frontend/src/app/dashboard/buyer/page.tsx` `addToCart`, `frontend/src/app/products/page.tsx` `toProduct` — fabricated `harvestDate: 'Fresh Harvest'`, `cultivationMethod: 'Heirloom / Natural'` / `'Certified Organic'` derived from `qualityGrade === 'A'`, `storageNotes`, `farmerName: 'Local Farmer'`, `farmName: 'Family Farm'`, fallback `/images/prod_tomatoes.jpg`. Checkout and detail UI assert an organic certification no backend field supports — a consumer-protection misstatement.
- **FE-MOCK-005 (P3)** — `frontend/src/app/dashboard/farmer/earnings/page.tsx:88-110, 236-252` — withdrawal modal asserts funds were "transferred to {destination}" with Telebirr/bank rail labels although the endpoint implements a request workflow with a free-text destination that is never validated against payout settings.
- **FE-SEC-005 (P2, absorbs FE-MOCK-002)** — `frontend/src/app/checkout/simulate-chapa/page.tsx` — non-functional method/phone inputs, fabricated `'1,250.00'` amount and `AGRI-TEST-<timestamp>` defaults on a buyer-reachable production route (full detail in Section 4).
- **MOB-MOCK-001 (P3)** — `mobile/src/app/(driver)/incidents.tsx:14-15` (`HOTLINE_SHORT='8899'`, `HOTLINE_PHONE='+251 911 234 567'` — re-verified) and `ProofOfDeliveryModal.tsx` dialing `tel:+251911234567` — the "24/7 dispatch hotline" connects to nothing real.

**Development-only / graceful-degradation artifacts (lower risk, still masking):**

- **MOCK-003 (P3)** — `backend/src/services/dispatch.service.ts` — synthetic worker candidate freshness/position branch keyed on `NODE_ENV === 'test'` inside production service code.
- **MOB-MOCK-002 (P4)** — `mobile/src/app/(buyer)/home.tsx` and `components/farmer/ProductForm.tsx` — `FALLBACK_CATEGORIES` chips mask a categories-endpoint outage and can silently misfile listings.
- **MOB-MOCK-003 (P4)** — `mobile/src/components/SupportAssistant.tsx:~40-44` — `DEFAULT_FALLBACK_SUGGESTIONS` presented as assistant-derived; `aiAvailable` defaults true.
- **FE-MOCK-006 (P4)** — `frontend/src/components/farmer/FarmerDashboardContent.tsx:753` — dormant placeholder-page scaffolding; every current sidebar destination has a real route.

No `TODO`/`FIXME`/`HACK` markers exist in `frontend/src` or `mobile/src` (both tracks scanned), and no mobile screen renders a hardcoded dataset.

---

## 7. Performance and Scalability

- **FE-PERF-001 · P1** — `frontend/src/app/dashboard/buyer/page.tsx` (+ `[tab]/page.tsx` remount) is a single ~4,000-line client component owning dashboard, products, orders, farmers, favorites, addresses, messages, profile, settings, checkout, ratings, reports, and tracking modals; dozens of `useState` hooks and all tab JSX evaluate before first paint of the overview and re-run on every tab switch. Recommendation: split per-tab route-level components with `next/dynamic` for map/chat/modal-heavy pieces.
- **SEC-005 (absorbs INFRA-003) · P1** — per-process in-memory rate limiters (`rateLimiter.ts:12-45`) multiply effective abuse budgets by instance count. Recommendation: back limiters with the provisioned Redis/Upstash counters.
- **INFRA-001 (absorbs INTEG-008) · P1** — Redis cache and the conditional Socket.IO redis adapter are unprovisioned in `render.yaml`; any second instance splits cache state and room fan-out silently. Recommendation: provision Redis, set `REDIS_URL`, and emit a startup signal distinguishing `socket_adapter=redis` from `single_node`.
- **FUNC-009 · P3** — `backend/src/services/buyer.service.ts` `searchProducts` runs an unbounded `findMany`, then `Promise.all(map → resolveCityByCoordinatesOrName)` per listing (N+1), then sorts/limits in Node. Recommendation: push ordering/limit into SQL, batch city resolution per distinct origin, cache results.
- **FUNC-010 (absorbs DB-013) · P3** — unbounded list endpoints across buyer/farmer/admin surfaces (`getBuyerOrders`, `getBuyerDashboardOverview`, `getMyProducts`, `getFarmerOrders`, `getFarmerEarnings`, `getBuyers`, `getConversationMessages` truncating at 100 with no cursor) plus per-row hydration and in-Node aggregation of totals that belong in `groupBy`/`aggregate` SQL. Recommendation: bounded `take`/cursor pagination everywhere and SQL aggregates for dashboard sums.
- **FUNC-019 · P3** — `backend/src/app.ts` maintenance middleware performs a `getPlatformSettings()` database roundtrip on every `/api` request (additional reads inside product/order/payment handlers). Recommendation: TTL-cache the settings snapshot and invalidate on superadmin updates.
- **DB-004 · P2** — missing hot-path indexes: composite `(status, categoryId)` and pg_trgm GIN for `contains` search on `product_listings`; `orders(created_at)`; partial `notifications(userId) WHERE readAt IS NULL`; `cash_reconciliations(jobId)`. Sequential scans and range-scan table scans today. Recommendation: add the indexes in a migration before launch.
- **FE-PERF-002 · P2** — product search refetches per keystroke with no debounce/stale-guard (`products/page.tsx`, buyer dashboard filtered-products effect), unlike the correct 350 ms debounce in `components/map/LocationMapInner.tsx:222-236`. Recommendation: 300–400 ms debounce + request-id guard.
- **FE-PERF-004 · P2** — `frontend/src/app/layout.tsx:9,66` statically bundles `ChatbotWidget` (and its `motion` runtime) into every route including landing/login pages where the widget is merely hidden. Recommendation: `next/dynamic` mount on first open.
- **FE-PERF-003 · P3** — farmer dashboard layout polls `getDashboard()` every 20 s unconditionally (badge animation), regardless of tab visibility or route — and fires pre-auth. Recommendation: visibility/route-gated polling or the notifications channel.
- **FE-PERF-005 · P3** — mixed image optimization: raw `<img>` beside `next/image` (category rails, admin category panel `/images/cat_*` literals, marketplace fallbacks, post/comment avatars); `next.config.ts` whitelists only `res.cloudinary.com`. Recommendation: route remaining imagery through `next/image` with explicit sizes; extend `remotePatterns` deliberately.
- **FE-PERF-006 · P3** — marketplace lists have no pagination/load-more; `buyerApi.searchProducts` supports only `limit`. Recommendation: page/cursor parameters, `meta` totals, load-more controls.
- **MOB-PERF-001 · P3** — remote images pass raw Cloudinary URLs to `expo-image` at original resolution (cards, cart thumbnails, posts, picker previews). Recommendation: append `f_auto,q_auto,w_<viewport>` transformations at the normalization layer.
- **MOB-PERF-002 · P3** — buyer home refetches five parallel endpoints on every focus/reconnect (`useAsyncResource` defaults). Recommendation: disable focus-revalidation for the aggregate fetch; longer TTL for static sections.
- **MOB-PERF-003 · P3** — detail screens fetch whole collections and client-side `find` (`product-edit`, farmer/worker order detail, `shared/delivery/[id]`). Recommendation: add/`GET` detail endpoints (`/api/farmer/products/:id`, `/api/worker/deliveries/:id`, `/api/farmer/orders/:id`).
- **INFRA-002 · P3** — `backend/src/config/prisma.ts` hardcodes pool `max:4`, 60s connect/30s idle/45s query timeouts and transaction windows. Recommendation: env-tunable (`DATABASE_POOL_MAX`, `DB_QUERY_TIMEOUT_MS`) with current values as defaults.
- **INFRA-004 · P4** — free-tier, single-region Render deployment (idle sleep, Frankfurt region) versus a 20-second mobile request timeout and socket-dependent tracking; cold starts can exceed client timeouts. Recommendation: paid always-on instance and nearer region before public launch.
- **REALTIME-001 · P3** — web chat polls every 4 s per open tab (~15 requests/minute/tab) because no chat socket namespace exists; mobile already demonstrates the hybrid pattern. Recommendation: authenticated `messages:*` rooms with polling fallback.

---

## 8. Database Audit

**Schema strengths (verified across all ~60 models):** consistent `Decimal(14,4)` money / `Decimal(14,3)` stock; order-item listing snapshots freeze agreed prices; cascading profile/payment/job relations; unique constraints on `Order.idempotencyKey`, `Payment.orderId`, `Payment.idempotencyKey`, `DeliveryJob.orderId`, `DeliveryOffer(jobId, workerId)`, `Conversation(buyerId, farmerId)`, `PostLike(postId, userId)`, favorites/cart/saved-farmer, `IntercityRoute(origin, destination)`, `LinkedIdentity(provider, providerSub)`, `FarmerWithdrawal.reference`, `Shipment.trackingNumber`, `ShipmentOrder(shipmentId, orderId)`.

**Findings (all carry through to the register):**

- **DB-001 (merged into FUNC-006) · P2** — `model Review` lacks the `@@unique([reviewerId, orderId, targetUserId, targetRole])` its P2002 duplicate handler expects; duplicate ratings under concurrency are prevented only by a racy application pre-check.
- **DB-002 (merged into SEC-008) · P2** — OTPs stored plaintext in two divergent stores (`User.otpCode` vs `OTPVerification.code`); registration verifies against the user column only, and old rows are not expired beyond the column timestamp.
- **DB-003 · P2** — `Payment.gatewayReference` has no unique constraint/index; `resolvePaymentTarget` falls back to `order.findFirst` on a six-character UUID suffix that is case-mismatched (uppercase txRef vs lowercase UUID) and collision-prone.
- **DB-004 · P2** — missing hot-path indexes enumerated in Section 7.
- **DB-005 (merged into FUNC-001) · P2** — `RefreshToken.revokedAt` referenced by three `admin.service.ts` writes but absent from the model (re-verified against `schema.prisma`).
- **DB-006 · P3** — category deletion is FK-blocked for any in-use category while `Category.isActive` already models soft deactivation; the destructive admin route contradicts the model.
- **DB-007 · P3** — `CashReconciliation.jobId` carries no relation to `DeliveryJob`; COD audit joins tolerate orphan references.
- **DB-008 · P3** — lifecycle states stored as free-text strings (`User.onboardingStatus`, `SupportTicket.status/category`, `ShipmentOrder.status`, `DeliveryConfirmation`/`ShipmentPickup` condition/status, `TransportSettlement.status`, `FarmerWithdrawal.status`); typos fall through to default branches.
- **DB-009 · P3** — nullable `Review.targetRole` forces OR-filtered farmer-rating aggregation unions with legacy listing-attributed reviews; fragile under listing removal.
- **DB-010 · P3** — `User.email`/`phone` are independently nullable; the "at least one identifier" rule is application-level only. Recommendation: CHECK constraint.
- **DB-011 · P3** — destructive migrations without archival paths: `20261204_remove_transport_provider_role` drops provider/driver/vehicle tables and assignment columns; `20261215_enable_postgis_geospatial/rollback.sql` drops location telemetry tables and geography columns.
- **DB-012 · P4** — future-dated migration folder labels (2026-04…2026-12) invite chronology misreading.
- **DB-013 (merged into FUNC-010) · P3** — heavy includes and per-row aggregation in dashboard/earnings/admin list paths (N+1-adjacent); post/like/comment and messaging unread paths verified as already batched.
- **DB-014 · P4** — `sendMessage` persists the message then bumps the conversation in two sequential awaits; a crash between them desyncs inbox ordering.

**Transactions.** Order placement, payment success/failure finalization, admin approval flips, and like/comment recounts are correctly transactional. Non-transactional or race-prone sequences: payment finalization idempotency pre-check (FUNC-004), delivery offer acceptance claim (FUNC-003), conversation creation (FUNC-016), message/conversation bump (DB-014), rating duplicate pre-check (FUNC-006), and stock updates versus outstanding reservations (FUNC-018).

**Migration/deployment risk.** Production applies no migrations at all (DEVOPS-001, P0) and no PostGIS enablement (INFRA-005, merged); CI bootstraps with `db push --accept-data-loss` plus only 4 of 10 migration folders via `db execute`, bypassing `_prisma_migrations` bookkeeping, so the production path (`prisma migrate deploy`) has never been exercised (DEVOPS-008). No backups or restore procedure exist (DEVOPS-016).

---

## 9. QA and Test Coverage

**Suites that exist:**
- Backend: 20 suites under `backend/src/tests/` (boundary, auth, location, delivery, onboarding, cloudinary, superadmin, routes-auth, buyer, admin, social-reputation, messaging-approval, guest, error, corridor, logistics, e2e-logistics, geospatial, ai, google). Five were read in full; assertion maps were verified for the rest.
- Frontend: four node:test suites (`geolocation-tracking`, `social-reputation`, `buyer-flow`, `ai-assistant`) covering i18n completeness, redirect sanitization/`getDashboardRouteForUser` cases, landing/marketplace component rendering, and helper logic.
- Mobile: seven node:test suites with a custom TS/TSX loader, pinning backend payload contracts (worker, farmer, logistics, social, location, onboarding, chatbot), auth/storage lifecycle, and offline-queue rejection semantics.

**What they actually assert:** real HTTP-level happy paths and key RBAC rejections (401/403), order/inventory reservation arithmetic, webhook failure-path HTTP codes, offer-competition 409 and cross-worker 403, rating eligibility/duplicate flows, message participant authorization, contract payload normalization for every mobile API family, and redirect/txRef sanitization on both web and mobile. These are genuine integration guards, not smoke tests.

**Coverage gaps (register rows):**
- **TEST-001 (absorbs DEVOPS-007 and TEST-008) · P2** — the backend default `npm test` runs only 8 of 20 suites; CI adds `test:geospatial` and `test:social` but never runs buyer/order/payment, admin, messaging, guest, error, corridor, logistics, e2e-logistics, ai, or google suites. A green CI check does not certify the buyer workflow, admin operations, messaging, moderation, intercity logistics, AI, or OAuth.
- **TEST-002 · P2** — suites share one real PostgreSQL database with global fixtures (fixed-phone worker upserts, seeded SuperAdmin dependency, absolute-count assertions), making outcomes order- and seed-dependent and parallel execution unsafe.
- **TEST-004 · P2** — zero Socket.IO transport coverage: handshake JWT rejection, tokenVersion revocation, `tracking:join` room authorization, GPS ingestion acks, and the Redis adapter are untested despite `socket.io-client` being a dependency.
- **TEST-005 · P2** — payment negative paths untested: duplicate success webhook (double inventory commit of FUNC-004), amount/currency mismatch rejection, invalid-signature 401, `finalizePaymentFailure` reservation restore (only HTTP 200 asserted), COD reconciliation amount correctness.
- **TEST-003 · P3** — authorization exercised with locally minted JWTs rather than real sessions; expiry, rotation-in-context, cookie flows, and revocation via HTTP are only partially covered.
- **TEST-006 · P3** — uneven object-level authorization coverage: untested BOLA surfaces include messaging for a non-participant, cross-farmer listing/order mutation, cross-buyer order cancellation, rating update on another buyer's review, and superadmin provisioning misuse (handlers verified in code, but unpinned).
- **TEST-007 · P3** — error-handling and guest suites run controllers/middleware against mock req/res shims, isolated from the Express pipeline.
- **TEST-009 · P3** — zero-coverage operational areas: admin order-status transitions, intercity approval decisions, dispute/incident resolution and settlement payouts, superadmin backup/snapshot/provisioning/revocation, category/pricing governance, the reservation-expiry reaper, and refunds (no endpoint exists).
- **TEST-010 · P4** — suite-level catch blocks collapse failures into counters; missing-fixture branches are skipped rather than failed; admin assertions tie to seed-dependent magnitudes.
- **DEVOPS-005 · P2** — CI triggers exclude the active development branch (`cards`), so recent feature history merges with zero CI evidence.
- **DEVOPS-006 · P2** — no mobile CI job at all despite `npm test` and `expo lint` existing.
- Frontend/mobile audits were static-only; their canonical commands (`frontend: npm run build && npm test`; `mobile: npm test`, `npm run lint`, `npx tsc --noEmit`) were not executed in the read-only sessions and should gate remediation.
- Frontend suites do not cover checkout, payments, messaging, or role guards; the frontend track lists concrete cases to add (empty-quotation checkout block, idempotency-key stability, numeric `tx.amount` no-throw, no organic string for grade-A mapping).
- Re-verification note: mobile findings MOB-FUNC-001/002 (missing routes) were removed after source inspection showed both routes exist; a navigation smoke test over `/shared/legal` and `/shared/worker/[id]` call sites remains worthwhile.

---

## 10. DevOps and Deployment Readiness

**Environment/config.**
- **DEVOPS-001 (absorbs INFRA-005) · P0** — `render.yaml:15-16` backend path runs install/build/start only; no `prisma migrate deploy`, no SQL migration execution, no `CREATE EXTENSION postgis`. Fresh production databases fail every geospatial, social, cart, and AI/RAG query at runtime; no database resource is declared in the blueprint at all.
- **DEVOPS-003 (absorbs INTEG-004, INTEG-005-backend, INTEG-006, INTEG-009) · P1** — the backend env block omits every third-party variable: Chapa secret/webhook key/URL, Cloudinary trio/`CLOUDINARY_URL`, Google client id/secret/redirect, Groq and embedding keys, Redis/Upstash, both SMS tokens, `BACKEND_URL`, TTL knobs. Consequences: payments rejected (`CHAPA_NOT_CONFIGURED` 500s), onboarding uploads throw `ServiceUnavailableError`, Google sign-in 500s, AI answers 503, SMS OTP guaranteed mocked (INTEG-009), RAG silently downgrades to local-hybrid embeddings (INTEG-006), and the webhook URL derives from a localhost default.
- **DEVOPS-004 · P2 / DEVOPS-019 · P3** — `JWT_EXPIRES_IN` is configured and documented but read by no code (real knobs: `ACCESS_TOKEN_EXPIRES_IN`, `REFRESH_TOKEN_DAYS`, `STANDARD_SESSION_HOURS`); the env template additionally documents dead `CHAPA_MODE`/`CHAPA_ENCRYPTION_KEY` while omitting 18 live reads (`QUOTATION_SIGNING_SECRET`, `RESERVATION_CLEANUP_INTERVAL_MS`, seed passwords, geocoding providers, `DEV_BYPASS_SECRET`, and others).
- **DEVOPS-014 (merged into MOCK-006) · P3** — seed default credentials committed and printed (see Section 6).
- **DEVOPS-015 · P3** — no secret rotation process for JWT (single secret; rotation logs everyone out with no overlap window), Chapa, Cloudinary, Brevo, or Groq.

**CI/CD gates.**
- **DEVOPS-002 · P1** — `frontend/package.json` `"start": "next start --port 3000"` ignores Render's injected `PORT`; the frontend service fails port detection/health checks and is unreachable even while running (re-verified).
- **DEVOPS-005/006/007(merged into TEST-001)/008** — active branch outside CI triggers; no mobile job; backend CI runs a suite subset; CI bootstrap (`db push --accept-data-loss` + 4 of 10 migrations, no `_prisma_migrations` baseline) diverges from the migration history production must use.
- **DEVOPS-009 · P3** — no CD pipeline, staging environment, deploy gating, or documented promotion/rollback procedure; releases rely on Render auto-deploy from the default branch.

**Hosting/scalability posture.** Two Render free-tier web services, Frankfurt region; graceful shutdown and `trust proxy` are correctly implemented; backend binds the platform `PORT` (frontend does not — DEVOPS-002); free-tier idle sleep versus 20-second mobile timeout and socket-based tracking (INFRA-004); Redis and socket pub/sub unprovisioned (INFRA-001); hardcoded Prisma pool sizing (INFRA-002).

**Monitoring/observability.**
- **DEVOPS-010 · P3** — unstructured emoji-prefixed `console.*` logging everywhere; no level control, JSON structure, request IDs, or access logging.
- **DEVOPS-011 · P3** — no Sentry/APM/OpenTelemetry in any of the three manifests; `uncaughtException`/`unhandledRejection` handlers log and keep running; no client-side error capture.
- **DEVOPS-012 · P3** — `GET /health` returns static `{status:'ok'}` without probing Postgres/Redis, and the server intentionally continues booting when Prisma cannot connect — deploys succeed during full database outages.
- **MOCK-001/DEVOPS-013 (merged) · P2** — notification mock-success is invisible to monitoring; the `mocked` flag should be a health signal.

**Backups/rollback.**
- **DEVOPS-016 · P3** — no managed backups, dump jobs, retention, or tested restore procedure anywhere, while destructive migrations exist (DB-011) and the production migration path is unexercised (DEVOPS-001/008).
- **DEVOPS-017 · P4** — build/repo hygiene: duplicated `postinstall` compile, deprecated ts-node loader flag, typescript/@types in production dependencies, frontend package named `agrilink-direct`, and `.gitignore` excludes `docs/adr` with zero tracked files there, plus untracked audit reports under `docs/audits/` — review trails live on one workstation (committing this audit addresses part of that).

---

## 11. Complete Issue Register

124 unique findings, sorted P0 → P4. "≈" marks findings merged into the primary row's twin (evidence preserved, counted once).

### P0 (2)

| ID | Severity | Category | File(s) | Summary |
|---|---|---|---|---|
| SEC-001 (≈MOCK-010) | P0 | Security | `backend/src/services/payment.service.ts:~203-215` (line 331) | Webhook HMAC accepts signatures computed with hardcoded `'dev'` secret outside production; forged payment confirmations possible |
| DEVOPS-001 (≈INFRA-005) | P0 | DevOps | `render.yaml:15-16`; `backend/package.json:8-11` | Production deploys apply no database migrations and no PostGIS bootstrap; fresh databases fail geospatial/social/cart/AI queries at runtime |

### P1 (12)

| ID | Severity | Category | File(s) | Summary |
|---|---|---|---|---|
| SEC-002 (≈MOCK-007) | P1 | Security | `backend/src/middleware/requireAuth.ts:18-21` | Dev admin-bypass header with source-committed default secret grants SUPERADMIN outside production |
| SEC-003 | P1 | Security | `backend/src/middleware/rateLimiter.ts:73-79`; `backend/src/services/auth.service.ts` | OTP verification brute-forceable via IP rotation; reset code not consumed at verification |
| SEC-004 | P1 | Security | `backend/src/controllers/auth.controller.ts` (~110-320) | Access token returned in every auth JSON body, not only mobile clients |
| SEC-005 (≈INFRA-003) | P1 | Security/Scalability | `backend/src/middleware/rateLimiter.ts:12-45` | All rate limiters are in-process maps; budgets multiply with instance count |
| SEC-006 | P1 | Security | `backend/src/routes/payment.routes.ts:21`; `backend/src/controllers/payment.controller.ts` | Payment simulate-success endpoint requires auth but no admin role outside production |
| FUNC-001 (≈DB-005) | P1 | Functional/Database | `backend/src/services/admin.service.ts`; `backend/prisma/schema.prisma` (`RefreshToken`) | Suspension/deactivation branches write nonexistent `revokedAt` column and throw — all moderation enforcement broken |
| FE-FUNC-001 | P1 | Functional | `frontend/src/app/dashboard/farmer/orders/page.tsx:140-165` | Farmer order status/availability updates fail silently after optimistic UI change (no rollback/toast/refresh) |
| FE-PERF-001 | P1 | Performance | `frontend/src/app/dashboard/buyer/page.tsx` | Buyer dashboard is one ~4,000-line client component owning all nine tabs (bundle/INP/LCP) |
| DEVOPS-002 | P1 | DevOps | `render.yaml:50`; `frontend/package.json:8` | Frontend start pins port 3000, ignoring platform-injected PORT; service unreachable on Render |
| DEVOPS-003 (≈INTEG-004, ≈INTEG-005 backend, ≈INTEG-006, ≈INTEG-009) | P1 | DevOps/Integration | `render.yaml:18-38` | Deployment env matrix omits every Chapa/Cloudinary/Google/Groq/Redis/SMS variable — payments, uploads, OAuth, AI, OTP all fail or mock in production |
| INFRA-001 (≈INTEG-008) | P1 | Scalability/DevOps | `backend/src/config/redis.ts`; `backend/src/socket.ts:299-318`; `render.yaml` | Redis cache and Socket.IO pub/sub unprovisioned; scale-out silently splits caches and room fan-out |
| OAUTH-001 (MOB-FUNC-003 + FE-SEC-002 + INTEG-005 mobile part) | P1 | Integration | `mobile/.env`; `mobile/src/services/googleRedirect.ts:~40-55`; `mobile/src/components/auth/GoogleAuthButton.tsx:~300-335`; `frontend/next.config.ts:34` | Google Sign-In inoperative on native builds (missing redirect URI env); client-ID literal fallback masks missing env on web |

### P2 (39)

| ID | Severity | Category | File(s) | Summary |
|---|---|---|---|---|
| SEC-007 (≈FUNC-020) | P2 | Security | `backend/src/app.ts:37-39`; `backend/src/socket.ts:28-60` | CORS/Socket.IO admit credential-bearing requests with no origin validation; refresh cookie SameSite=None |
| SEC-008 (≈FUNC-007, ≈DB-002) | P2 | Security/Database | `backend/src/services/auth.service.ts` (~198/~355/~430); `prisma/schema.prisma` OTP columns | OTPs generated with Math.random, stored plaintext in two divergent stores, compared non-constant-time |
| SEC-009 | P2 | Security | `backend/src/services/auth.service.ts:~340-378` | OTP resend leaves prior registration OTP records reusable |
| FUNC-002 | P2 | Functional | `backend/src/routes/payment.routes.ts`; `backend/prisma/schema.prisma` refund fields/statuses | No refund flow exists despite full refund data model; buyers have no money-recovery path |
| FUNC-003 | P2 | Functional | `backend/src/controllers/worker.controller.ts` `acceptOffer` (~466-540); `dispatch.service.ts` `acceptCorridorBatch` | Delivery assignment race (no row lock/conditional claim) and active-job cap checked outside the transaction |
| FUNC-004 | P2 | Functional | `backend/src/services/payment.service.ts` `finalizePaymentSuccess(ById)` | Payment finalization idempotency check outside the transaction; webhook+verify interleave (double commit/dispatch) |
| FUNC-005 | P2 | Functional | `backend/src/controllers/farmer.controller.ts` `deleteProduct`; `OrderItem.listing` relation | Product hard-delete breaks on order-referenced listings (FK restrict → 500) and destroys review/report targets |
| FUNC-006 (≈DB-001) | P2 | Functional/Database | `backend/src/services/rating.service.ts`; `prisma/schema.prisma` `model Review` | Duplicate ratings possible under concurrency; schema lacks the unique constraint the P2002 handler expects |
| DB-003 | P2 | Database | `backend/prisma/schema.prisma` `Payment.gatewayReference`; `backend/src/services/payment.service.ts` resolution | Non-unique gateway reference; resolution uses fragile case-mismatched six-char suffix matching |
| DB-004 | P2 | Database | `backend/prisma/schema.prisma` (listing/order/notification/ticket/reconciliation indexes) | Missing hot-path indexes: search GIN/composite, orders(createdAt), unread notifications partial, reconciliations(jobId) |
| MOCK-001 (≈DEVOPS-013) | P2 | Functional/Code Quality | `backend/src/services/notification.service.ts:28,57-67,116-133` | Email/SMS mock-success in any environment when unconfigured plus personal Gmail sender fallback; OTPs silently undelivered |
| MOCK-002 | P2 | Code Quality | `backend/src/services/payment.service.ts` initialize/verify paths | Payment gateway silently degrades to sandbox simulation outside production; sign-off can occur on simulated payments |
| TEST-001 (≈DEVOPS-007, ≈TEST-008) | P2 | Testing | `backend/package.json:12-33`; `.github/workflows/ci.yml:99-116` | Default test/CI runs only a subset of the 20 backend suites; social/moderation/buyer/admin/messaging/logistics/AI suites never gate |
| TEST-002 | P2 | Testing | `backend/src/tests/{delivery,admin,buyer}.test.ts` | Tests share one real database with global fixtures; seed/order dependence and unsafe parallelism |
| TEST-004 | P2 | Testing | `backend/src/tests/geospatial-tracking.test.ts`; `backend/src/socket.ts` | Socket.IO handshake/room authorization and Redis adapter have zero test coverage |
| TEST-005 | P2 | Testing | `backend/src/tests/buyer.test.ts` | Payment-critical negative paths untested (duplicate webhook, amount mismatch, invalid signature, reservation restore, COD amounts) |
| FE-SEC-003 | P2 | Security | `frontend/src/lib/auth.ts:250-292` | Full user profile (PII) persisted in localStorage with partial logout cleanup |
| FE-SEC-004 | P2 | Security | `frontend/src/middleware.ts:47-72`; `frontend/src/components/auth/RouteGuard.tsx` | Forgeable JS-settable session cookie bypasses middleware redirect; role gates advisory-only |
| FE-SEC-005 (≈FE-MOCK-002) | P2 | Security/Payments | `frontend/src/app/checkout/simulate-chapa/page.tsx:15-78`; `frontend/src/lib/paymentApi.ts:79-88` | Chapa sandbox gateway UI shipped on a production route, buyer-reachable, with fabricated defaults and dead inputs |
| FE-SEC-006 | P2 | Security | `frontend/src/lib/auth.ts:180-205`; `frontend/src/lib/offlineQueue.ts:34-88` | Logout leaves courier offline action queue and up to 100 GPS fixes readable in localStorage |
| FE-FUNC-002 | P2 | Functional | `frontend/src/app/dashboard/buyer/page.tsx` (`cartCalculations`) | Checkout falls back to client-invented 5% commission and free delivery on empty quotation payload |
| FE-FUNC-003 | P2 | Functional | `frontend/src/app/dashboard/buyer/page.tsx` (`handleConfirmOrder`) | Order idempotency key regenerated per submission attempt; duplicate orders/payments possible |
| FE-FUNC-004 | P2 | Functional | `frontend/src/lib/messageApi.ts:96-99`; farmer messages page; `BuyerChatView.tsx` | `markAsRead` never invoked; unread badges never clear (mobile client does mark read — disagreement preserved) |
| FE-FUNC-007 | P2 | Functional | `frontend/src/hooks/useLiveTracking.ts:96-118`; worker broadcast hook | Socket auth uses token snapshot; stale bearer after access-token expiry breaks reconnect authorization |
| FE-FUNC-009 | P2 | Functional | `frontend/src/app/dashboard/farmer/earnings/page.tsx:112-135` | Earnings CSV export/sign coloring assume string amounts; numeric amounts crash the page render |
| FE-PERF-002 | P2 | Performance | `frontend/src/app/products/page.tsx`; buyer dashboard filtered effect | Product search refetches on every keystroke without debounce or stale-response guard |
| FE-PERF-004 | P2 | Performance | `frontend/src/app/layout.tsx:9,66`; `frontend/package.json` | Chatbot widget plus motion runtime statically bundled into every route including landing |
| FE-MOCK-001 | P2 | UX/Data authenticity | `frontend/src/app/page.tsx:44-96` | Landing hero fabricates "trending products" and market-price signals from arbitrary listings |
| FE-MOCK-003 | P2 | Data authenticity | `frontend/src/context/CartContext.tsx:26-60`; `products/page.tsx` `toProduct` | Cart/product mappers fabricate provenance including a "Certified Organic" claim from quality grade |
| MOB-FUNC-004 | P2 | Functional | `mobile/package.json`; `mobile/src/app/_layout.tsx`; `shared/notifications.tsx`; `(driver)/dashboard.tsx` | No push notifications (no expo-notifications, no token registration); driver offers expire unseen |
| MOB-FUNC-005 | P2 | Functional | `mobile/src/services/buyerApi.ts` `initializeChapa`; `(buyer)/checkout.tsx`; `(buyer)/orders.tsx` | Chapa return path unverified on mobile; payment status stale until manual refresh |
| MOB-FUNC-006 | P2 | Functional | `mobile/src/contexts/CartContext.tsx:~60-95` | Cart persisted via SecureStore ~2 KB cap with swallowed write failures; larger carts silently lost |
| MOB-SEC-003 | P2 | Security | `mobile/src/app/shared/` (no `_layout.tsx`) | Shared route group lacks auth/role guard layout; deep links render authenticated screens for guests |
| DEVOPS-004 | P2 | DevOps | `render.yaml:27-28`; `.env.example:14`; `backend/src/services/auth.service.ts:10-12` | `JWT_EXPIRES_IN` configured/documented but never read; operators tune an inert TTL knob |
| DEVOPS-005 | P2 | DevOps | `.github/workflows/ci.yml:5-7` | CI triggers exclude the active development branch (`cards`); recent merges have zero CI evidence |
| DEVOPS-006 | P2 | DevOps | `.github/workflows/ci.yml`; `mobile/package.json` | No mobile CI job despite existing test/lint scripts |
| DEVOPS-008 | P2 | DevOps | `.github/workflows/ci.yml:65-85`; `backend/prisma/migrations/` | CI database bootstrap (db push + 4 of 10 migrations, no baseline) diverges from the migrate-deploy path production must use |
| INTEG-001 (≈FE-SEC-001) | P2 | Integration | `frontend/src/lib/apiConfig.ts:9-45`; `mobile/src/services/api.ts:6-36`; `backend/src/index.ts:19-31` | Backend origin hardcoded/duplicated across both clients; domain changes require source edits and new mobile binaries |
| INTEG-003 | P2 | Integration | `backend/src/services/payment.service.ts:19-30,150-310` | Dead Chapa config knobs and localhost-default webhook URL; production completion depends on buyer-return verify only |

### P3 (54)

| ID | Severity | Category | File(s) | Summary |
|---|---|---|---|---|
| SEC-010 (≈SEC-011, ≈DEVOPS-018) | P3 | Security | `backend/src/app.ts:82-108` | CSP lacks script-src/frame-ancestors/form-action with blanket https:/wss:; no nosniff/XFO/HSTS/Referrer-Policy; CORS suffix matching |
| SEC-012 | P3 | Security | `backend/src/middleware/rateLimiter.ts:126-131`; `backend/src/routes/chatbot.routes.ts:24-26` | Anonymous AI endpoints consume paid Groq quota with shared limiter key |
| SEC-013 (≈MOCK-008) | P3 | Security | `backend/src/routes/post.routes.ts:22`; `backend/src/controllers/post.controller.ts:15-32` | Public unvalidated media route backed by process-local in-memory asset store |
| SEC-014 | P3 | Security | `backend/src/controllers/onboarding.controller.ts:~180-232` | Document ownership authorized by substring match over profile/draft JSON blobs |
| SEC-015 | P3 | Security | `backend/src/controllers/buyer.controller.ts:46-49` | Missing auth subject silently becomes shared synthetic 'default-buyer' identity |
| SEC-016 | P3 | Security | `backend/src/controllers/worker.controller.ts:~810-820` | Proof-of-delivery OTP persisted verbatim into delivery event notes shown in timelines |
| FUNC-008 | P3 | Functional | `backend/src/services/auth.service.ts` verify/resend handlers | OTP verify/resend responses act as account-existence oracle (password recovery is generic) |
| FUNC-009 | P3 | Performance/Functional | `backend/src/services/buyer.service.ts` `searchProducts` | Full-catalog in-memory sort plus per-listing city-resolution N+1; API limit does not bound the read |
| FUNC-010 (≈DB-013) | P3 | Performance/Database | buyer/farmer/admin service+controller list paths | Unbounded list endpoints with heavy includes and in-Node aggregation; messages truncate at 100 with no cursor |
| FUNC-011 | P3 | Functional | `backend/src/controllers/buyer.controller.ts` search/nearby handlers | Unvalidated sortBy/price/radius parameters silently fall back instead of 400 |
| FUNC-012 | P3 | Functional | `backend/src/controllers/farmer.controller.ts` `createProduct` | Unknown categoryId silently mis-files listing; asymmetric latitude/longitude sourcing persists mismatched coordinates |
| FUNC-013 | P3 | Functional | `backend/src/services/dispatch.service.ts` `dispatchOrder` | Fabricated "Addis Ababa Hub" pickup address; listing quantity conflated with kilograms in capacity checks |
| FUNC-014 | P3 | Functional | `backend/src/services/admin.service.ts` `verifyFarmer`/`verifyWorker` | Admin verification synthesizes missing profiles with invented farm coordinates/vehicle defaults |
| FUNC-016 | P3 | Functional | `backend/src/services/message.service.ts`; `message.controller.ts` | Conversation creation race on unique pair; existing conversations returned with unconditional 201 |
| FUNC-017 | P3 | Functional | buyer/farmer/worker support routes; admin routes; `SupportTicket.reply` | Support tickets have no operator resolution path anywhere |
| FUNC-018 | P3 | Functional | `backend/src/controllers/farmer.controller.ts` `updateProduct`; `inventory.service.ts` | Stock edits below outstanding reservations drift the ledger via clamped commits |
| FUNC-019 | P3 | Performance | `backend/src/app.ts` `/api` maintenance middleware | Platform-settings database read per request before route dispatch |
| DB-006 | P3 | Database | `backend/prisma/schema.prisma` category relations; admin/superadmin DELETE routes | Category deletion FK-blocked while isActive soft-deactivation exists; destructive route contradicts model |
| DB-007 | P3 | Database | `backend/prisma/schema.prisma` `CashReconciliation.jobId` | No foreign key to DeliveryJob; COD audit joins tolerate orphan references |
| DB-008 | P3 | Database | `backend/prisma/schema.prisma` lifecycle string columns | Free-text status/category strings accept invalid states; ad hoc allow-list parsing compensates |
| DB-009 | P3 | Database | `backend/prisma/schema.prisma` `Review.targetRole`; rating aggregation paths | Nullable targetRole forces OR-filtered unions with legacy listing attribution |
| DB-010 | P3 | Database | `backend/prisma/schema.prisma` `User.email/phone` | Identifier nullability enforced only in application code |
| DB-011 | P3 | Database | `backend/prisma/migrations/20261204_remove_transport_provider_role`; `20261215_.../rollback.sql` | Destructive migrations drop tables/columns/telemetry without archive tables or data-preserving gates |
| MOCK-003 | P3 | Code Quality | `backend/src/services/dispatch.service.ts` (NODE_ENV==='test' branch) | Test-environment synthetic worker candidates inside production dispatch service |
| MOCK-004 | P3 | Code Quality | `backend/src/services/dispatch.service.ts` `getAvailableCorridorBatches` | Hardcoded corridor labels, incentive pricing, and carbon coefficients shown to workers |
| MOCK-005 (≈FE-MOCK-004) | P3 | Code Quality/UX | `backend/src/services/{buyer,admin,category}.service.ts`; `frontend/src/app/dashboard/farmer/orders/page.tsx:60-77` | Placeholder tomato images returned by APIs and rendered by clients for photo-less listings/orders |
| MOCK-006 (≈DEVOPS-014) | P3 | Code Quality/DevOps | `backend/src/scripts/seed.ts:22-33,1264` | Seeder ships default admin/user credentials and prints them to logs |
| TEST-003 | P3 | Testing | backend auth/role suites | Authorization tested with locally minted JWTs; real-session/cookie/rotation flows unpinned |
| TEST-006 | P3 | Testing | backend suites assertion maps | Uneven object-level authorization coverage across messaging/listings/orders/ratings/superadmin |
| TEST-007 | P3 | Testing | `backend/src/tests/{error-handling,guest-browsing}.test.ts` | Mock req/res shims bypass the real Express pipeline |
| TEST-009 | P3 | Testing | admin/superadmin/logistics/payment route maps vs suite list | Zero coverage for approvals, disputes/settlements, governance, reaper, provisioning, refunds |
| FE-SEC-007 (≈MOB-SEC-004) | P3 | Security | `frontend/src/app/auth/google/callback/page.tsx:27-33`; `mobile/src/services/googleRedirect.ts` | OAuth state not used as CSRF nonce on web; mobile pending state memory-only across process restarts |
| FE-FUNC-006 | P3 | Functional | buyer/worker/farmer dashboard fetch effects | Notifications fetched once per dashboard load; no realtime or focus refresh |
| FE-PERF-003 | P3 | Performance | `frontend/src/app/dashboard/farmer/layout.tsx:22-45` | Farmer layout polls dashboard every 20 s unconditionally (and pre-auth) |
| FE-PERF-005 | P3 | Performance | category rails/admin panel/marketplace fallbacks; `frontend/next.config.ts` remote patterns | Mixed image optimization: raw `<img>` beside next/image; Cloudinary-only whitelist |
| FE-PERF-006 | P3 | Performance | `frontend/src/lib/buyerApi.ts:79-97`; products/buyer list UIs | Marketplace lists lack pagination/load-more; no path beyond page one |
| FE-MOCK-005 | P3 | UX/Data authenticity | `frontend/src/app/dashboard/farmer/earnings/page.tsx:88-110,236-252` | Withdrawal modal overpromises instant fund transfer with cosmetic destination picker |
| MOB-FUNC-007 | P3 | UX | `mobile/src/lib/i18n.ts`; consumers of `t()` | Localization wired but applied to one screen; visible app stays English-only despite "complete" dictionaries |
| MOB-SEC-001 | P3 | Security/Privacy | `mobile/src/hooks/useAutoLocationDiscovery.ts:~55-75` | Foreground location auto-uploaded for every signed-in role before any consent prompt |
| MOB-SEC-002 | P3 | Security | `mobile/src/services/api.ts`; `mobile/src/services/socketClient.ts` | No TLS certificate pinning on auth/payment paths |
| MOB-PERF-001 | P3 | Performance | `mobile/src/components/cards.tsx`; cart/posts/picker image paths | Remote images load at original resolution without Cloudinary transforms |
| MOB-PERF-002 | P3 | Performance | `mobile/src/app/(buyer)/home.tsx` `fetchHome`; `useAsyncResource` defaults | Buyer home replays five parallel fetches on every focus/reconnect |
| MOB-PERF-003 | P3 | Performance | `mobile/src/app/(farmer)/product-edit.tsx`; `shared/delivery/[id].tsx`; order detail branches | Detail screens fetch entire collections and scan client-side instead of detail endpoints |
| MOB-MOCK-001 | P3 | Code Quality | `mobile/src/app/(driver)/incidents.tsx:14-15`; `ProofOfDeliveryModal.tsx` | Placeholder dispatch hotline numbers presented as 24/7 support |
| DEVOPS-009 | P3 | DevOps | `.github/workflows/ci.yml`; `render.yaml` | No CD pipeline, staging environment, deploy gating, or documented rollback procedure |
| DEVOPS-010 | P3 | DevOps | backend logging call sites; all three package.json manifests | Unstructured console logging with no levels, request IDs, or access logs |
| DEVOPS-011 | P3 | DevOps | `backend/src/index.ts:13-18`; dependency sweep | No error tracking/APM anywhere; fatal errors console-only and non-exiting |
| DEVOPS-012 | P3 | DevOps | `backend/src/app.ts:148-150`; `render.yaml:17` | Health endpoint is static liveness; deploys report healthy during full DB outages |
| DEVOPS-015 | P3 | DevOps | `render.yaml:25-26`; secret inventory | No secret rotation process; single JWT secret with no overlap strategy |
| DEVOPS-016 | P3 | DevOps | repo-wide sweep | No database backups, retention, or tested restore procedure |
| DEVOPS-019 | P3 | DevOps | `.env.example` vs code env sweep | Environment template documents dead variables and omits 18 live reads |
| INFRA-002 | P3 | Scalability | `backend/src/config/prisma.ts:7-21` | Prisma/pg pool sizing and timeouts hardcoded rather than env-tunable |
| INTEG-002 | P3 | Integration | repo-wide sweep; client type modules | No shared API/socket contract artifact; three hand-maintained type sets drift silently |
| REALTIME-001 (FUNC-015 + FE-FUNC-005) | P3 | Integration/Realtime | `backend/src/socket.ts`; `frontend/src/app/dashboard/farmer/messages/page.tsx:120-128`; `BuyerChatView.tsx:113-122` | No Socket.IO chat namespace; web chat polls every 4 s per open tab while the transport exists |

### P4 (17)

| ID | Severity | Category | File(s) | Summary |
|---|---|---|---|---|
| SEC-017 | P4 | Security | `backend/src/controllers/superadmin.controller.ts` catch blocks | Superadmin handlers return raw err.message instead of sanitized central error handler |
| SEC-018 | P4 | Security | `backend/src/controllers/farmer.controller.ts:~540-575` | Unvalidated free-text description/unit/qualityGrade persisted on product update |
| DB-012 | P4 | Database | `backend/prisma/migrations/` folder names | Future-dated migration folder labels invite chronology misreading |
| DB-014 | P4 | Database | `backend/src/services/message.service.ts` sendMessage/startOrGetConversation | Message insert and conversation bump not wrapped in one transaction |
| MOCK-009 | P4 | Code Quality | `backend/src/controllers/farmer.controller.ts` `getFarmerEarnings` | Legacy withdrawal history embedded in KYC document JSON beside the real ledger |
| TEST-010 | P4 | Testing | `backend/src/tests/{delivery,admin}.test.ts` | Suite-level error swallowing, skip branches, and seed-magnitude assertions weaken failure reporting |
| FE-FUNC-008 | P4 | Functional | `frontend/src/hooks/useLiveTracking.ts:182-191` | REST fallback polls while socket is merely connecting/erroring (double fetch) |
| FE-FUNC-010 | P4 | UX | `frontend/src/app/dashboard/buyer/page.tsx` profile header | Buyer profile role label hardcoded to 'Buyer' instead of syncing user.role |
| FE-MOCK-006 | P4 | Code Quality | `frontend/src/components/farmer/FarmerDashboardContent.tsx:753` | Dormant placeholder-page scaffolding branch in farmer dashboard content |
| MOB-FUNC-008 | P4 | UX | `mobile/src/app/(buyer)/home.tsx` addedBanner | "Added to cart" confirmation renders below the fold instead of a toast |
| MOB-FUNC-009 | P4 | Functional | `mobile/src/services/authApi.ts` `verifyResetCode`; `(auth)/forgot-password.tsx` | Password reset skips code verification step; dead API method retained |
| MOB-FUNC-010 | P4 | Functional | `mobile/src/app/(driver)/deliveries.tsx` batch header | Corridor batch accept can submit an empty jobIds list |
| MOB-FUNC-011 | P4 | Functional | mobile home/browse/farmers toggle handlers | Silent `catch {}` hides favorite/save failures; icon state diverges from server |
| MOB-MOCK-002 | P4 | Code Quality | `mobile/src/app/(buyer)/home.tsx`; `components/farmer/ProductForm.tsx` | Fallback category chips mask catalog outages and can misfile listings |
| MOB-MOCK-003 | P4 | Code Quality | `mobile/src/components/SupportAssistant.tsx:~40-44` | Static fallback AI suggestion chips; aiAvailable defaults true on status failure |
| DEVOPS-017 | P4 | DevOps | `backend/package.json`; `frontend/package.json:2`; `.gitignore:62-64` | Build duplication, typescript in prod deps, package naming mismatch, docs/audit trees untracked |
| INFRA-004 | P4 | DevOps | `render.yaml:13-48`; mobile timeout constants | Free-tier idle sleep and Frankfurt region versus 20 s mobile timeout and socket tracking |

**Register totals: 124 findings — P0: 2 · P1: 12 · P2: 39 · P3: 54 · P4: 17.** Reconciliation against raw track input (155 enumerated findings): 30 were merged into stronger twins (each preserved in its primary row via "≈"/explicit merges above), 1 devops entry (INTEG-007) was excluded as a track-recorded verified control rather than a defect, 2 mobile findings (MOB-FUNC-001, MOB-FUNC-002) were removed after source re-verification showed both routes exist (see Section 2), and 2 consolidated cross-track rows (OAUTH-001, REALTIME-001) were created where a single defect spanned three tracks. 155 − 30 − 1 − 2 + 2 = 124. No finding was downgraded or dropped silently.

---

## 12. Recommended Remediation Roadmap

### Phase 0 — Critical security/production blockers (complete before any public traffic)

| Task | Priority | Depends on | Modules | Complexity | Acceptance criteria |
|---|---|---|---|---|---|
| Remove webhook `'dev'` secret fallback and non-production auto-verify (SEC-001) | Immediate | none | `payment.service.ts`, env validation | Low | With no Chapa secret configured, webhook verification returns false in every environment; server refuses to start the payment module without `CHAPA_WEBHOOK_SECRET`/`CHAPA_SECRET_KEY`; sandbox path gated by explicit `PAYMENT_SANDBOX_MODE`; negative webhook tests pass (ties to TEST-005) |
| Add production migration/PostGIS stage (DEVOPS-001/INFRA-005) | Immediate | none | `render.yaml`, `backend/package.json` | Medium | `preDeployCommand` (or one-off job service) runs `CREATE EXTENSION postgis` + `prisma migrate deploy` before web start; fresh-DB deploy boot passes a geospatial and social/cart/AI smoke query |
| Delete dev admin-bypass secret default; hard-gate the mechanism (SEC-002) | Immediate | none | `requireAuth.ts` | Low | Bypass disabled unless `DEV_BYPASS_SECRET` ≥32 random chars; no source-committed default; every bypass use audit-logged with a real actor |
| Role-gate and flag-gate payment simulation (SEC-006, with FE-SEC-005 route removal) | Immediate | SEC-001 | `payment.routes.ts`, `payment.controller.ts`, frontend checkout route | Low | `/api/payment/simulate-success` requires ADMIN/SUPERADMIN plus `PAYMENT_SIMULATION_ENABLED`; `/checkout/simulate-chapa` excluded from production bundles |
| Fix `revokedAt` schema/code drift (FUNC-001/DB-005) | Immediate | DEVOPS-001 migration path | `admin.service.ts`, `schema.prisma`, migration | Low | Suspension/deactivation flows return 2xx and revoke sessions; integration test covers SUSPEND_FARMER/SUSPEND_WORKER/DEACTIVATE_BUYER end-to-end |
| Complete deployment env matrix (DEVOPS-003, incl. INTEG-004/006/009 credential entries) | Immediate | none | `render.yaml`, `.env.example` | Medium | All Chapa/Cloudinary/Google/Groq/SMS/Redis variables present `sync:false`; production boot yields zero NOT_CONFIGURED 500s across payment/upload/OAuth/AI endpoints; `/api/chatbot/status` reports configured providers |
| Fix frontend port binding (DEVOPS-002) | Immediate | none | `frontend/package.json`, `render.yaml` | Trivial | `next start` honors `$PORT`; Render frontend service passes health/routing |
| Fail closed on unconfigured notification providers (MOCK-001/DEVOPS-013) | Immediate | DEVOPS-003 keys present | `notification.service.ts` | Low | No `mocked:true` success in production; unconfigured channels throw/return `success:false` with `NOT_CONFIGURED`; sender address from env, not a personal Gmail |

### Phase 1 — Functional defects and incomplete features

| Task | Priority | Depends on | Modules | Complexity | Acceptance criteria |
|---|---|---|---|---|---|
| Farmer order-status failure surfacing with rollback (FE-FUNC-001) | High | none | farmer orders page | Low | Failed accept/ready updates roll back the row, show an inline error, and refresh from `getOrders()` |
| Checkout quotation fallback removal + blocking empty payloads (FE-FUNC-002) | High | none | buyer dashboard checkout | Low | Successful-but-empty quotation blocks checkout with an explicit error; client commission arithmetic deleted; unit test added |
| Stable order idempotency key (FE-FUNC-003) | High | none | buyer checkout | Low | Key derived from cart+address hash, reused across retries, invalidated only after confirmed orderId; duplicate-submit test passes |
| Mobile Google Sign-In enablement (OAUTH-001) | High | DEVOPS-003 backend creds | `mobile/.env`/EAS profiles, `googleRedirect.ts`, `next.config.ts` | Medium | Native build completes a real Google login/link round-trip; EAS env assertion fails builds missing the redirect URI; web build fails when client ID env is absent |
| OTP hygiene package (SEC-003/008/009, FUNC-007/DB-002, FUNC-008) | High | none | `auth.service.ts`, OTP storage, limiter | Medium | All OTPs from `crypto.randomInt`, hashed single-store with expiry/attempts, per-user lockout after 5 failures, reset codes consumed at verification, generic responses for missing accounts |
| Payment robustness (FUNC-004 race, DB-003 reference resolution, INTEG-003 webhook URL/dead knobs) | High | SEC-001 | `payment.service.ts`, `schema.prisma`, env | Medium | Finalization claims status conditionally inside the transaction (double webhook produces one commit/dispatch); `gatewayReference` unique with exact resolution; webhook URL computed from production-required HTTPS `BACKEND_URL`; dead knobs removed |
| Delivery assignment claim guard + capacity re-check (FUNC-003) | High | none | `worker.controller.ts`, `dispatch.service.ts` | Medium | Concurrent accepts yield exactly one assignment (409 for the loser); corridor batch acceptance guarded identically |
| Refund endpoint + dispute settlement wiring (FUNC-002) | High | FUNC-004 | payment/admin services, routes, schema statuses | High | Admin refund transitions payment/order to REFUNDED transactionally and reverses ledgers; covered by tests; dispute resolution invokes it |
| Soft-delete product listings (FUNC-005) plus stock/reservation guard (FUNC-018) and field validation (SEC-018, FUNC-012) | High | none | `farmer.controller.ts`, listing status, inventory service | Medium | Deleting an ordered listing marks REMOVED without 500; stock updates rejecting `stock - reserved < 0`; unknown categories rejected with 400; validated unit/grade/description lengths |
| Mobile push notifications (MOB-FUNC-004) | High | backend token endpoint | `mobile` deps, `app.json`, backend notifications | High | `expo-notifications` integrated, device tokens registered per login, driver/buyer topics deliver backgrounded offers/order events |
| Messaging realtime + read-state parity (REALTIME-001, FE-FUNC-004) | Medium | INFRA-001 for scale | `socket.ts`, web message UIs | Medium | Authenticated chat rooms emit `message:new/read`; web uses socket with polling fallback; opening a thread clears unread on both clients |
| Remaining frontend functional residue (FE-FUNC-007/008/009/010) and mobile residue (MOB-FUNC-005/006/008/009/010/011) | Medium | none | per-file | Low | Socket reconnect refreshes auth tokens; earnings page tolerates numeric amounts; cart persistence moved off SecureStore with surfaced write errors; Chapa mobile returnUrl + focus-time verification; toasts for cart-add and toggles; empty-batch button disabled; reset flow verifies codes |
| Mobile shared-route guard (MOB-SEC-003) | Medium | none | `mobile/src/app/shared/_layout.tsx` | Low | Deep links to `agrimarket://shared/*` redirect unauthenticated/mismatched roles before render |

### Phase 2 — Architecture, database, and integration

- **DB constraint/index package** (FUNC-006/DB-001 unique rating constraint; DB-004 hot-path indexes; DB-007 reconciliation FK; DB-010 identifier CHECK; DB-008 enum promotion; DB-009 targetRole backfill) — priority High; depends on DEVOPS-001 migration path; modules `schema.prisma` + migrations + rating/message services; complexity Medium; acceptance: duplicate concurrent rating insert hits P2002, search/notification/order-date queries use indexes in `EXPLAIN`, invalid lifecycle states rejected at the DB.
- **API list/pagination/aggregation refactor** (FUNC-009/010 with DB-013; MOB-PERF-003 detail endpoints) — priority Medium; acceptance: every list endpoint bounded/cursored, dashboard/earnings totals via SQL aggregates, mobile detail screens call detail endpoints.
- **Shared contract artifact** (INTEG-002) — priority Medium; modules: backend routes/types generator, both clients; complexity Medium; acceptance: OpenAPI + shared socket payload types consumed in CI; contract drift fails builds.
- **Origin/configuration single-source** (INTEG-001; DEVOPS-004/019 env reconciliation) — priority Medium; acceptance: production client builds fail without `NEXT_PUBLIC_API_URL`/`EXPO_PUBLIC_API_URL`; `.env.example` matches the code env sweep exactly with no dead knobs.
- **Rate limiting and cache backing on Redis** (SEC-005/INFRA-003; INFRA-001 provisioning with INTEG-008 adapter activation) — priority Medium; acceptance: two-instance deployment shares limiter counters and socket rooms; startup logs distinguish `socket_adapter=redis`.
- **Support-ticket admin path (FUNC-017), withdrawal ledger migration (MOCK-009), notification read realtime (FE-FUNC-006), i18n rollout (MOB-FUNC-007), CORS/cookie tightening (SEC-007), security-header layer (SEC-010)** — priority Medium; acceptance criteria per finding as written in Sections 4–6.
- **Moderation/report/admin integrity residue** (FUNC-013 dispatch address/units, FUNC-014 profile synthesis, MOCK-003/004 governed corridor data, SEC-013/014/015/016 authorization hygiene, SEC-017 error sanitization) — priority Medium; acceptance: pickup addresses derived from profile city/market, weight from per-unit data, corridor labels/incentives/carbon sourced from governed config, document authorization by owner-keyed rows, POD codes never persisted.

### Phase 3 — Performance and scalability

- **Frontend bundle surgery** (FE-PERF-001 tab splitting, FE-PERF-004 dynamic chatbot) — priority Medium; complexity High; acceptance: buyer dashboard initial JS and LCP measurably reduced; chatbot code loads on first open only.
- **Search/list UX hardening** (FE-PERF-002 debounce, FE-PERF-006 pagination, FE-PERF-005 image optimization, MOB-PERF-001/002) — priority Medium; acceptance: typing produces ≤1 request per 350 ms with stale-guard; load-more reaches older listings; image payloads transformed/resized; mobile home focus-refetch disabled.
- **Backend hot-path work** (FUNC-019 settings cache, INFRA-002 env-tunable pool) — priority Low; acceptance: settings read once per TTL; pool sizing configurable without rebuild.
- **Hosting posture** (INFRA-004 paid always-on instance and region evaluation) — priority Low; acceptance: cold-start p95 within client timeouts; documented region decision.

### Phase 4 — Deployment hardening and operations

- **CI completeness** (TEST-001/DEVOPS-007 full suite invocation; DEVOPS-005 branch triggers; DEVOPS-006 mobile job; DEVOPS-008 migration-owned bootstrap) — priority High; acceptance: every backend suite, mobile lint/tests/tsc, and a migrations-applied database gate the pipeline on all long-lived branches.
- **Test infrastructure quality** (TEST-002 isolated fixtures, TEST-003 real-session auth tests, TEST-004 socket suite, TEST-005 payment negative paths, TEST-006 cross-account BOLA tests, TEST-007 pipeline-level runs, TEST-009 operational-path coverage, TEST-010 fail-fast assertions) — priority Medium/High; acceptance: suites pass on an empty seeded database in any order, with the untested paths listed in Section 9 covered.
- **Observability** (DEVOPS-010 structured logging with request IDs; DEVOPS-011 error tracking across all three apps; DEVOPS-012 readiness health checks; MOCK-001 `mocked` health signal) — priority High; acceptance: JSON logs with levels/correlation, error events aggregated and alerting on 5xx/webhook failure rates, `/health` variant failing 503 on DB/cache outage.
- **Backup/DR and rotation runbooks** (DEVOPS-016 backups + tested restore before any destructive migration per DB-011; DEVOPS-015 secret rotation with JWT overlap window) — priority High; acceptance: scheduled verified restores; rotation runbook rehearsed in sandbox.
- **Release engineering** (DEVOPS-009 CD/staging gates and rollback procedure; DEVOPS-017 build/dependency/repo hygiene including committing audit docs; DEVOPS-014/MOCK-006 seed password requirements; DB-012 migration label baseline) — priority Medium; acceptance: staged promotion with rollback drill documented; install/build times reduced; docs/audit trees tracked; seeder aborts without explicit passwords.

---

## 13. Final Production Readiness Decision

**Decision: NOT READY — CRITICAL SECURITY OR FUNCTIONAL BLOCKERS REMAIN.**

**Justification with counts and blocked capabilities.** The consolidated register contains **2 P0 and 12 P1 findings** (124 total: 2/12/39/54/17 across P0–P4). The P0s alone block release:

- **SEC-001** makes payment integrity attacker-controllable in any non-production-configured environment (the `'dev'` HMAC secret at `payment.service.ts:331` plus keyless auto-verification), enabling forged COMPLETED orders, committed inventory, and corrupted revenue accounting without payment.
- **DEVOPS-001** means the production deployment path applies no migrations and no PostGIS, so a fresh production database breaks geospatial discovery, social features, carts, and the AI/RAG stack at runtime.

The P1 set independently blocks a working launch even if the P0s were fixed: broken admin suspension/deactivation (FUNC-001) leaves moderation enforcement inert; the deployment env matrix (DEVOPS-003) leaves payments, uploads, Google sign-in, AI, and OTP delivery failing or mocked; the frontend cannot serve traffic on its hosting platform (DEVOPS-002); rate-limiting and cache/pub-sub scaling are unprovisioned (SEC-005, INFRA-001); mobile Google Sign-In ships inoperative (OAUTH-001); farmers receive silent false order-state confirmations (FE-FUNC-001); and the buyer dashboard bundle is a launch-quality performance risk (FE-PERF-001).

Positive context that shapes the path forward: the core commerce, logistics, verification, messaging, ratings, social, intercity, and AI flows are genuinely implemented end-to-end on backend, web, and mobile with real data and no fabricated feature screens; the strongest controls (atomic orders, webhook idempotency design, token rotation, offline queues, socket parity) are correct as written. The blockers are concentrated in configuration, non-production fallbacks, a small set of transactional/racy code paths, and deployment/operational readiness — all addressable within the Phase 0/1 roadmap above. Re-audit after Phase 0 completion and the Phase 1 functional/payment items before any production cutover.

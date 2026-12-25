# AgriMarket Complete System Audit

**Audit snapshot:** 2026-12-25  
**Repository revision:** `c8ad4db` (`abouts`, tracking `origin/main`)  
**Mode:** Read-only application audit. No application code, tests, schemas, or deployment configuration were changed. This report is the only intended repository addition.  
**Readiness:** **NOT READY for production release**. The live Vercel site is returning 404 for marketplace API calls, and the current frontend and mobile test commands each have failing assertions.  
**Confidence note:** This report consolidates the earlier static audits, rechecks high-risk changes against the current tree, runs selected safe regression suites, and probes the public buyer API. It is not a complete device, payment, production-database, or end-to-end user-journey certification.

## 1. Executive Summary

AgriMarket is a substantial marketplace rather than a visual prototype. The repository contains a Next.js web client, an Expo/React Native client, an Express API, Prisma/PostgreSQL persistence, location and delivery workflows, payment and media integrations, realtime messaging/tracking, and an AI assistant. The current schema has 61 models and 41 enums; the backend has 16 route modules and 272 route-handler declarations; the frontend has 64 App Router page files and the mobile app has 60 route source files (including layouts and entry points).

The browser evidence identifies an active production issue: the Vercel page requests `/api/buyer/categories`, `/api/buyer/products`, and `/api/buyer/public-overview` from `agricultural-market-place.vercel.app`, where they return 404. In this audit, direct requests to the configured Render backend returned HTTP 200 for categories and products. The repository’s current client configuration has a direct Render-origin fallback intended to avoid Vercel intercepting `/api/*`; the live browser artifact therefore appears inconsistent with the current source/configuration or was built without the expected API base. The Vercel warning about `NEXT_PUBLIC_API_URL` is informational: a backend origin is public, not a secret.

Several critical findings from the 2026-12-23 readiness audit have since been addressed in the current source and are covered by passing focused checks: webhook verification no longer uses a `dev` secret, payment simulation is explicit-flagged and admin-only, OTPs use cryptographic randomness and digests, the dev-admin bypass requires an explicit strong secret, notification providers fail closed in production, `RefreshToken.revokedAt` exists, safe pre-deploy database synchronization is configured, and the frontend start command honors the injected port. Those historical findings are not carried forward as current defects.

Current verification is mixed:

| Check | Result |
|---|---|
| Backend `test:phase0` security/deployment guards | **PASS** — 7/7 |
| Backend `test:phase1` integrity guards | **PASS** — 4/4 |
| Frontend `npm test` | **FAIL** — 50/51; one API-base test conflicts with the current hardcoded production fallback |
| Mobile `npm test` | **FAIL** — 58/60; two source-contract assertions do not match the current implementations |
| Public Render buyer categories endpoint | **PASS** — HTTP 200 |
| Public Render buyer products endpoint with `limit=8` | **PASS** — HTTP 200 |
| Vercel marketplace API requests in supplied Network screenshot | **FAIL** — HTTP 404 on the Vercel origin |
| Full builds, lint, all backend suites, real payment, and device/emulator flows | **NOT RUN** |

No P0 issue was reproduced by the selected current-source checks. That is not a full security certification; broader prior findings are tracked as historical or not revalidated below.

## 2. Scope, Method, and Limits

### Inspected

- Existing system audits and tracks under `docs/`, including the 2026-12-23 readiness report and frontend, mobile, backend functional/security, and DevOps tracks.
- Current package manifests, Next.js configuration, Render blueprint, CI workflow, backend route modules, controller/service inventory, Prisma schema, migrations, and selected high-risk implementation paths.
- Current route-file inventory: 64 web page files, 60 mobile route files, 16 backend route modules, 29 backend test files, 12 frontend test files, and 12 mobile test files.
- Current mobile route definitions and feature-level regression checks, including recent source-contract tests.
- Live HTTP GET checks for the two configured backend marketplace endpoints; comparison with the user-supplied Vercel Network screenshot.
- Git snapshot: `c8ad4db`; working tree was clean before running the selected test suites.

### Not verified in this pass

- Full line-by-line enumeration of every individual JSX control, reusable UI component, field validation, modal state, and conditional branch. The prior frontend and mobile tracks contain deeper static findings; this report organizes those surfaces by workflow and route family rather than repeating every component as an independent row.
- Full frontend/backend/mobile builds, ESLint, and TypeScript checks.
- Database-backed backend suites. Prior audits report these can use shared database fixtures and external notification providers; they were intentionally not run to avoid side effects.
- Physical-device/emulator workflows, native push delivery, Google OAuth round trips, payment gateway transactions, webhook delivery by Chapa, database restore, and production migration execution.
- Runtime verification of every route, authorization boundary, and business workflow.

**Status definitions:** `PASS` means directly checked in this audit or in a named passing test; `FAIL` means directly observed failure; `PARTIAL` means some layers exist but end-to-end operation is incomplete/unverified; `NOT VERIFIED` means no current dynamic evidence; `NOT APPLICABLE` means the feature is intentionally absent for that client.

## 3. System Architecture

```mermaid
flowchart LR
  Web[Next.js web on Vercel] --> API[Express TypeScript API]
  Mobile[Expo React Native app] --> API
  API --> DB[(PostgreSQL + PostGIS via Prisma)]
  API --> Cache[Upstash / Redis or memory fallback]
  API --> Socket[Socket.IO realtime]
  API --> Payments[Chapa]
  API --> Media[Cloudinary]
  API --> Identity[Google OAuth]
  API --> Notify[Brevo / SMS provider]
  API --> AI[Groq + knowledge retrieval]
```

**Ownership and layers:** web and mobile API clients call the shared REST API; Express routes dispatch to controllers and services; Prisma owns relational persistence. Socket.IO supports live tracking and chat. External providers handle hosted payments, media, identity, notifications, routing/geocoding, and AI inference. Web/mobile contracts and UI logic are still maintained separately rather than generated from a shared API schema.

## 4. Frontend Inventory

### 4.1 Web routes

The following 64 `page.tsx` files are present. Dynamic segments are shown in brackets.

| Route group | Routes |
|---|---|
| Public marketplace and policy | `/`, `/about`, `/farmers`, `/farmers/[id]`, `/products`, `/products/[id]`, `/workers/[id]`, `/privacy`, `/terms`, `/offline` |
| Authentication | `/login`, `/signup`, `/verify-otp`, `/forgot-password`, `/reset-password`, `/auth/google/callback` |
| Onboarding | `/onboarding/select-role`, `/onboarding/farmer`, `/onboarding/worker` |
| Checkout | `/checkout/simulate-chapa` |
| Dashboard routing | `/dashboard` |
| Buyer dashboard | `/dashboard/buyer`, `/dashboard/buyer/[tab]` |
| Farmer dashboard | `/dashboard/farmer`, `/dashboard/farmer/verification-status`, `/dashboard/farmer/settings`, `/dashboard/farmer/reviews`, `/dashboard/farmer/profile`, `/dashboard/farmer/products`, `/dashboard/farmer/posts`, `/dashboard/farmer/orders`, `/dashboard/farmer/messages`, `/dashboard/farmer/earnings`, `/dashboard/farmer/deliveries` |
| Worker dashboard | `/dashboard/worker`, `/dashboard/worker/[section]`, `/dashboard/worker/verification-status` |
| Admin dashboard | `/dashboard/admin`, `/dashboard/admin/workers`, `/dashboard/admin/markets`, `/dashboard/admin/locations`, `/dashboard/admin/categories`, `/dashboard/admin/intercity`, `/dashboard/admin/buyers`, `/dashboard/admin/farmers`, `/dashboard/admin/transactions`, `/dashboard/admin/settings`, `/dashboard/admin/moderation`, `/dashboard/admin/reports`, `/dashboard/admin/orders`, `/dashboard/admin/products` |
| Superadmin dashboard | `/dashboard/superadmin`, `/dashboard/superadmin/users`, `/dashboard/superadmin/transaction-limits`, `/dashboard/superadmin/settings`, `/dashboard/superadmin/security`, `/dashboard/superadmin/routes`, `/dashboard/superadmin/reports`, `/dashboard/superadmin/markets`, `/dashboard/superadmin/commissions`, `/dashboard/superadmin/categories`, `/dashboard/superadmin/backup`, `/dashboard/superadmin/audit-logs`, `/dashboard/superadmin/about` |

### 4.2 Web feature and component inventory

| Surface | Implementation locations | Inventory/status |
|---|---|---|
| Auth, session refresh, role guards | `frontend/src/app/{login,signup,verify-otp,forgot-password,reset-password,auth}/`; `frontend/src/lib/auth.ts`; `frontend/src/middleware.ts`; `frontend/src/components/auth/` | Registration, OTP, password recovery, Google callback, cookie/session lifecycle, dashboard role gates. Regression coverage exists; OAuth production callback is not live-tested. |
| Public marketplace | `frontend/src/app/page.tsx`; `frontend/src/app/products/`; `frontend/src/app/farmers/`; `frontend/src/app/workers/`; `frontend/src/components/landing/`; `frontend/src/components/marketplace/` | Product/category discovery, search, filters, nearby sorting, farmer/worker/product details, public market overview. Current Vercel API requests fail at the origin; direct Render APIs respond. |
| Buyer dashboard and checkout | `frontend/src/app/dashboard/buyer/`; `frontend/src/context/CartContext.tsx`; `frontend/src/lib/buyerApi.ts`; `frontend/src/lib/paymentApi.ts` | Dashboard tabs, cart, address, favorites, orders, quotation calculation, checkout, payment return, tracking, reports/ratings. Source-level guards cover stable idempotency and server quotation requirements; no full payment journey executed. |
| Farmer operations | `frontend/src/app/dashboard/farmer/`; `frontend/src/components/farmer/`; `frontend/src/lib/farmerApi.ts` | Product CRUD, verification state, orders, deliveries, posts, reviews, earnings, withdrawal requests, messages, settings. Farmer order failure rollback has a passing source-contract test. |
| Worker operations | `frontend/src/app/dashboard/worker/`; `frontend/src/lib/workerApi.ts`; map/tracking components | Delivery offers/statuses, GPS, proof of delivery, earnings, incidents, verification. Runtime/device validation not performed. |
| Admin and governance | `frontend/src/app/dashboard/admin/`; `frontend/src/app/dashboard/superadmin/`; `frontend/src/components/admin/`; admin/superadmin API clients | User/product/order moderation, categories/markets, reports, intercity operations, settings, audit/security/backup surfaces. Backend suspension schema drift is fixed in current source; destructive governance actions not dynamically exercised. |
| Messaging and notifications | `frontend/src/components/chat/`; dashboard message/notification pages; `frontend/src/lib/messageApi.ts` | Conversation list/thread, realtime chat events, read/delivery status and in-app notifications. Current backend Socket.IO contains chat room/events; end-to-end multi-user behavior not tested here. |
| Maps, tracking, location | `frontend/src/components/map/`; `frontend/src/hooks/useLiveTracking.ts`; `frontend/src/hooks/useGeolocation.ts`; `frontend/src/lib/locationApi.ts`; offline queue utilities | Permission/consent flows, nearby searches, live maps, tracking snapshots, offline GPS sync. Unit-level map/geolocation tests passed as part of the frontend suite. |
| AI, policies, localization, shell | `frontend/src/components/chatbot/`; `frontend/src/app/{privacy,terms,about}/`; `frontend/src/app/layout.tsx`; shared i18n/theme/UI components | Streaming assistant, legal/policy pages, global navigation, theme and translation. Frontend suite passed the chatbot, legal, and i18n cases. |

### 4.3 Frontend interaction/state inventory

The codebase includes forms for registration/OTP/recovery, farmer/worker onboarding and verification, product editing/upload, addresses, checkout/payment, reviews/reports, settings, support, and admin governance. Interactive surfaces include dashboard tabs, menus, search/filter/sort controls, paged marketplace lists, modals/dialogs, map location selection, chat, notifications, and responsive navigation. Loading/error/empty/confirmation states exist across the shared UI and the tested slices. This is a route-and-workflow inventory, not a manual keyboard/focus/touch audit of every control.

## 5. Mobile Inventory

The 60 mobile route source files are grouped below; route layouts and the root entry are counted as source files, not user-visible screens.

| Group | Routes/screens |
|---|---|
| Root/auth entry | `_layout`, `index`, `admin-blocked`, `auth/google` |
| `(auth)` | `_layout`, `login`, `register`, `verify-otp`, `forgot-password` |
| `(onboarding)` | `_layout`, `select-role`, `farmer-kyc`, `worker-kyc`, `verification-status` |
| `(buyer)` | `_layout`, `home`, `browse`, `cart`, `checkout`, `favorites`, `orders`, `profile` |
| `(farmer)` | `_layout`, `dashboard`, `products`, `product-new`, `product-edit`, `orders`, `earnings`, `deliveries`, `posts`, `reviews`, `settings`, `profile`, `messages`, `notifications` |
| `(driver)` | `_layout`, `dashboard`, `deliveries`, `earnings`, `incidents`, `intercity`, `profile`, `notifications` |
| `shared` | `_layout`, `about`, `how-it-works`, `legal`, `account-settings`, `addresses`, `farmers`, `notifications`, `messages`, `support`, `farmer/[id]`, `worker/[id]`, `product/[id]`, `order/[id]`, `delivery/[id]`, `messages/[id]` |

**Mobile services and interaction families:** API/auth/session storage, buyer/farmer/worker/logistics/social/message/chatbot/location/onboarding clients; GPS consent and offline queues; image upload and map widgets; socket tracking/chat; cart, checkout and order flows; KYC forms; product forms; COD reconciliation, proof-of-delivery, incidents and freight; ratings, reports, support, legal pages, theme and language controls. The current tree includes the shared route guard and legal/worker profile routes that older audits incorrectly reported missing.

## 6. Backend, API, and Data Inventory

### 6.1 API route modules

There are 16 Express route modules and 272 `router.get/post/put/patch/delete` declarations. Routes are mounted under `/api`; route declarations are not a count of unique external URL patterns because aliases and parameterized routes may overlap.

| Prefix | Module | Main workflow surface |
|---|---|---|
| `/api/auth` | `auth.routes.ts` | Register/login/OTP, refresh/logout, profile/preferences/password, Google auth/link/callback |
| `/api/buyer` | `buyer.routes.ts` | Public overview/products/categories/farmers, dashboard, cart, orders, checkout quotation, addresses, favorites, notifications/support |
| `/api/farmer` | `farmer.routes.ts` | Dashboard/analytics, products/images, orders/status, earnings/withdrawals, deliveries, reviews, posts/support |
| `/api/worker` | `worker.routes.ts` | Dashboard/offers, delivery assignments/status/incidents/proof, earnings/reconciliation/profile/notifications |
| `/api/admin` | `admin.routes.ts` | Dashboard, marketplace moderation, verification, orders/refunds, intercity approvals, markets, transactions, reports |
| `/api/superadmin` | `superadmin.routes.ts` | Users/roles/sessions, settings/about, markets/cities/categories/routes/pricing/security/backup governance |
| `/api/onboarding` | `onboarding.routes.ts` | Status, role selection, drafts, KYC submission, document access |
| `/api/payment` | `payment.routes.ts` | Chapa initialization/webhooks/verification/status; admin-only explicit simulation |
| `/api/location` and `/api/locations` | `location.routes.ts` | Share/update/batch, consent, registered locations, nearby users, distance/route/place APIs |
| `/api/deliveries` | `delivery.routes.ts` | Tracking snapshot/history and delivery event surfaces |
| `/api/logistics` | `logistics.routes.ts` | Quotations, fulfillment, shipments, pickups, milestones, incidents, consolidation, settlements, admin operations |
| `/api/messages` | `message.routes.ts` | Conversations, message history/send/read operations |
| `/api/posts` | `post.routes.ts` | Public/farmer posts, media, comments, likes, moderation |
| `/api/ratings` | `rating.routes.ts` | Farmer/worker summaries, rating eligibility/submission/update |
| `/api/reports` | `report.routes.ts` | User submissions and moderation workflows |
| `/api/chatbot` | `chatbot.routes.ts` | Status/suggestions/chat streaming/history and knowledge administration |

The app also exposes `/health`, `/health/ready`, API documentation metadata, webhook aliases, and the root service descriptor. Buyer categories and products are explicitly mounted as public optional-auth GET routes and were directly observed returning HTTP 200 on the backend.

### 6.2 Backend code inventory

- **Controllers:** 17 modules covering auth, buyer, farmer, worker, admin, superadmin, onboarding, payment, logistics, delivery, location, messaging, posts, ratings, reports, categories, and chatbot.
- **Services:** 47 TypeScript files, including identity/session, buyer/farmer/admin/governance, inventory, shipment/pricing/consolidation/fulfillment, geospatial/routing, media/notifications, messaging/social, and AI/knowledge/tool orchestration.
- **Middleware and infrastructure:** JWT/session authorization, role checks, rate limits, CORS/security headers, error handling, request correlation, Prisma/pg, Redis/Upstash fallback, Socket.IO auth/rooms, upload validation, graceful shutdown and readiness probes.
- **Background/periodic work:** reservation cleanup, tracking/offline ingestion, and service-level retry/cache work are present. A full operational schedule/restart drill was not performed.

### 6.3 Prisma inventory and assessment

`backend/prisma/schema.prisma` contains 61 models and 41 enums. Models cover identity/profiles, cities/markets/zones/categories/products, orders/payments/delivery/reconciliation, onboarding documents, posts/comments/likes/reviews/reports, notifications, OTP/refresh/linked identity/audit records, addresses/favorites/cart, conversations/messages/support, intercity rates/policies/quotations/shipments/pickups/incidents/settlements, platform settings/withdrawals, location history, push tokens, and AI knowledge/conversations. There are 19 migration SQL files in the current tree.

**Strengths confirmed in the current schema/source:** decimal fields for money and stock, order-item snapshots, explicit relational keys and cascades, idempotency fields, review uniqueness, a unique gateway reference, hot-path indexes added by recent migrations, push-token/document models, and security columns for OTP lockout/token revocation. The recent pre-deploy script enables PostGIS, runs `prisma db push` without `--accept-data-loss`, then applies the configured SQL files in order.

**Residual database verification risk:** the custom pre-deploy path is not the conventional `prisma migrate deploy` history path; it relies on safe schema push plus an explicit list of idempotent SQL files. The script was statically inspected and its guard tests passed, but it was not executed against a fresh disposable PostgreSQL/PostGIS database or production data. Backups, point-in-time recovery, and a restore drill were not verified. No destructive operation was performed during this audit.

## 7. Frontend–Mobile Feature Parity

| Feature | Web | Mobile | Backend | Status / required audit action |
|---|---|---|---|---|
| Authentication, sessions, OTP | Full user flows | Full user flows; native Google callback configured in EAS profiles | Auth/refresh/OTP/Google endpoints | **PARTIAL verification** — security guard tests pass; device OAuth and complete session expiry flows not exercised |
| Guest marketplace/search/categories | Public pages and filters | Guest buyer home/browse | Public buyer endpoints | **FAIL in deployed web** — Vercel origin 404; backend direct calls pass. Fix deploy configuration and verify both clients against deployed frontend |
| Farmer profiles/posts/reviews | Public details and dashboard authoring | Shared profiles, post/review authoring | Farmer/post/rating APIs | **PARTIAL verification** — source/test coverage; no cross-platform write/read journey run |
| Farmer product CRUD/KYC | Full dashboards/forms | Product forms/edit/upload and KYC screens | Farmer/onboarding APIs | **PARTIAL verification** — flows exist; upload/KYC provider and real authorization not exercised end to end |
| Buyer cart/checkout/orders | Cart, quotation, payment, orders | Cart, quotation, hosted checkout, orders | Buyer/payment/logistics APIs | **PARTIAL** — no live payment; mobile return path is now wired in source but untested on device |
| Delivery assignment/tracking/POD | Worker dashboard, maps, live status | Driver dashboard, maps, background location, OTP/POD/offline actions | Worker/location/delivery/logistics APIs + Socket.IO | **PARTIAL verification** — unit/source coverage; no real device, multi-worker concurrency, or long-running socket test |
| Messaging | Buyer/farmer conversations and socket events | Shared message list/thread, socket + REST fallback | Message APIs and authenticated chat events | **PARTIAL verification** — event implementation exists; multi-client delivery/read authorization not run here |
| Notifications | In-app lists/mark-read | In-app lists; push registrar is optional | Notification endpoints and push-token registration | **PARTIAL / push not operational by default** — `expo-notifications` is absent from `mobile/package.json`, and registrar catches missing module and returns null |
| Ratings/reports/support | Buyer forms and admin moderation | Buyer/farmer/driver forms and shared support | Rating/report/support APIs | **PARTIAL verification** — source/test paths; operator resolution and full role matrix not exercised |
| Admin/superadmin | Full web governance | Admin roles intentionally routed to blocked screen | Admin/superadmin APIs | **NOT APPLICABLE on mobile by current design**; confirm this remains a product requirement |
| AI assistant | Streaming widget and history | Support assistant and history | Chatbot/Groq/knowledge APIs | **PARTIAL verification** — local component tests pass; deployed provider configuration and quota handling not tested |
| Legal, policy, language/theme | Web pages and global controls | Legal/about/how-it-works, language/theme settings | Mostly static plus preferences API | **PARTIAL** — UI and language tests pass; professional language coverage and accessibility review not performed |

## 8. Current Findings Register

Severity: `P1` blocks a core deployed flow or release gate; `P2` is a material operational/product risk; `P3` is quality/maintainability; `P4` is minor. Status refers to this audit snapshot.

### P1 — High

| ID | Feature / location | Finding and root cause | Recommendation | Status |
|---|---|---|---|---|
| `WEB-API-001` | Web marketplace; browser Network tab; `frontend/src/lib/apiConfig.ts`, `frontend/next.config.ts`; Vercel environment | The supplied Network screenshot shows buyer categories, products, and public overview returning 404 from the Vercel origin. Direct requests to the configured Render origin returned 200 for categories and products. The deployed browser build is not using the current direct backend origin or effective proxy configuration. | Set Vercel Production `NEXT_PUBLIC_API_URL` to the backend origin `https://agricultural-marketplace-hthx.onrender.com` (no `/api` suffix), ensure the variable is applied to the Production environment, redeploy, then verify the full Network Request URL and response. This value is public configuration, not a secret. | **FAIL — live screenshot plus direct backend probes** |
| `QA-GATE-001` | `frontend/src/tests/phase1-web-integrity.test.mjs`; `mobile/src/tests/phase2.test.mjs`; `mobile/src/tests/phase4.test.mjs`; `.github/workflows/ci.yml` | Current commands fail: frontend is 50/51 and mobile is 58/60. Frontend's failing assertion expects no Render origin although `apiConfig.ts` deliberately returns a Render fallback. Mobile's first failure expects `optimizeCloudinaryUrl` directly in the home page, while the transform helper is present in the shared cards module; its second expects a `categoriesFallback` identifier absent from current home source. CI runs these commands and the deploy job depends on those CI jobs, so a failing run can prevent the configured CI deploy job from proceeding. | Reconcile the test contracts with the intended runtime architecture; then rerun the same suites and verify CI's deploy dependency gates. Do not treat a source-pattern assertion as proof of a runtime defect without a behavior test. | **FAIL — test commands run 2026-12-25** |

### P2 — Medium

| ID | Feature / location | Finding and root cause | Recommendation | Status |
|---|---|---|---|---|
| `MOBILE-PUSH-001` | `mobile/package.json`; `mobile/src/services/pushNotifications.ts`; `mobile/src/app/_layout.tsx` | Push registration is invoked, but `expo-notifications` is not installed. The service dynamically requires it and catches failure as a no-op; therefore normal native builds cannot register a remote push token unless the module is added outside the manifest. | Decide whether push is a launch requirement. If yes, include/configure the native dependency and provider credentials, then verify permission, registration, receipt, sign-out cleanup, and foreground/background behavior on real devices. | **PARTIAL — source inspected, no device delivery test** |
| `DB-DEPLOY-001` | `backend/scripts/predeploy-db.mjs`; `render.yaml`; `backend/prisma/migrations/` | Production now has a pre-deploy database step, but it combines schema push and an explicit SQL migration allowlist instead of a conventional migration-history deployment. This can work, but the current audit has no fresh-database or production-safe rehearsal evidence. | Test the exact pre-deploy script against a disposable PostGIS database and a restored production-like snapshot; document idempotency, ordering, rollback/forward-fix, backup, and restore procedures before release. Never use a production reset or destructive schema push. | **PARTIAL — code and guard tests only** |
| `QA-COVERAGE-001` | `backend/package.json`; `.github/workflows/ci.yml` | CI coverage is materially better than in the prior report and now includes backend phase suites, logistics, frontend, and mobile checks. It still does not run every separately defined backend suite (for example buyer/admin/messaging/guest/error/AI/Google suites are not all present in the CI job command), and no native device build is performed. | Make the CI suite list an explicit release contract; add the omitted high-risk suites or document why they are excluded. Keep device/payment checks as separately required release acceptance steps. | **PARTIAL — CI config inspected; no full CI execution** |
| `PROD-VERIFY-001` | Chapa, Cloudinary, Google OAuth, SMS/email, Redis, production DB | Integration code and environment placeholders exist, but this audit did not read secret values, inspect provider dashboards, initiate a real payment, send a real notification, perform a native OAuth round trip, or run a database restore. | Run a controlled release-readiness checklist against staging with non-production credentials and test accounts; record each provider and callback result without logging secrets or personal data. | **NOT VERIFIED** |

### P3 — Low / maintainability

| ID | Feature / location | Finding and root cause | Recommendation | Status |
|---|---|---|---|---|
| `WEB-CONFIG-001` | `frontend/src/lib/apiConfig.ts`; `frontend/src/tests/phase1-web-integrity.test.mjs` | Production backend origin is hardcoded as a fallback in source, but a current test asserts that the value must not be present. The mismatch makes local regression results fail and obscures whether production is expected to use env-only or fallback configuration. | Choose one contract: required Vercel build-time env, or explicit documented fallback. Make tests verify request URL behavior under each environment rather than source-string presence. | **FAIL — contradicted config/test contract** |
| `AUDIT-TRACE-001` | `docs/audits/production-readiness-audit.md` and older track reports | The 2026-12-23 report contains 124 findings, including items that are now fixed or stale (examples: webhook `dev` fallback, missing shared mobile routes/layout, missing migrations, missing frontend port binding). Treating that list as a current open-issue ledger would overstate current risk. | Maintain this report as the current index and update prior finding statuses when fixes are verified; preserve older reports as dated historical evidence. | **PARTIAL — stale baseline reconciled selectively** |

## 9. Security Audit Snapshot

### Controls rechecked and passing

- **Webhook signature:** no hardcoded `'dev'` candidate secret; missing configured secrets fail closed. Backend phase-0 test passed this condition.
- **Payment simulation:** requires explicit non-production enablement and the route requires ADMIN/SUPERADMIN. Backend phase-0 test passed the buyer rejection and disabled-by-default path.
- **Development admin bypass:** disabled in production, requires explicit opt-in and a configured secret of at least 32 characters; no default secret remains. Backend phase-0 test passed.
- **OTP:** current service uses cryptographic six-digit generation, SHA-256 digest storage, and constant-time digest comparison; lockout columns are present. Backend phase-1 test passed generation/digest behavior.
- **Unconfigured notification providers:** production email/SMS paths fail closed rather than reporting mock success. Backend phase-0 test passed.
- **Headers:** current backend imports Helmet and sets `nosniff`, `X-Frame-Options`, `Referrer-Policy`, and production HSTS. Verified by source inspection, not an external header probe.
- **Auth and object authorization:** middleware/role controls are present across route modules; a complete endpoint-by-endpoint adversarial test was not performed in this pass.

### Security limits and follow-up

Passing focused tests do not prove absence of vulnerabilities. Re-run the prior security track against current code for cookie/CORS behavior, Google OAuth state, document ownership, anonymous AI cost controls, upload validation, log redaction, privilege boundaries, and production environment values. Test secrets only in a secure deployment console and never copy them into this report.

## 10. Database, Data Integrity, and Performance

**Database integrity:** current schema includes the review uniqueness rule, unique `Payment.gatewayReference`, status/category indexes, push-token records, onboarding-document records, and security columns. The phase-1 test verifies payment reference parsing, OTP digest behavior, a refund validation boundary, selected concurrency guards, migration presence, and removal of default seed credentials; it passed 4/4.

**Transactions and concurrency:** recent tests assert guarded delivery assignment and payment completion status, and admin refund behavior is present. No live concurrent request test was run in this audit. Inventory reservation, payment/webhook races, settlement arithmetic, and cancellation/refund consistency remain production acceptance tests.

**Performance:** web and mobile use pagination, lazy loading, Cloudinary transform helpers, polling/Socket.IO fallbacks, and offline queues in selected flows. Frontend tests cover marketplace pagination and lazy heavy views. The mobile Cloudinary test failure is specifically a source-reference expectation on the home file, not evidence that the shared helper is absent; inspect image rendering on-device before treating optimization as complete. Large-list query plans and representative production-scale data were not evaluated.

**Migration safety:** current pre-deploy script is fail-closed on missing migration files and uses `prisma db push` without `--accept-data-loss`, followed by its explicit SQL set. Guard tests pass. Neither `db:predeploy` against a fresh database nor backup/restore was executed here.

## 11. UI/UX, Accessibility, and Resilience

- Web and mobile provide responsive, role-oriented flows, loading/error/empty states, retry affordances, and map/location interactions. The current route inventory shows dedicated buyer, farmer, worker, admin, and superadmin web areas and buyer/farmer/driver mobile areas.
- The frontend test suite passed location, chatbot, legal-content, localization, and social/reputation component checks; only its API-base configuration assertion failed.
- The mobile test suite passed 58/60 checks. Native UI behavior, screen-reader labels, keyboard avoidance, touch-target dimensions, low-end device performance, and landscape/tablet layouts were not inspected dynamically.
- Web and mobile localization dictionaries exist. Translation completeness tests pass on web; full user-visible coverage and professional review across every mobile screen remain unverified.
- The production Vercel 404 is a high-impact resilience failure: public catalog screens cannot populate until the frontend’s deployed API origin/proxy is corrected.

## 12. Test and Verification Record

Commands executed on 2026-12-25:

| Command | Result |
|---|---|
| `npm --prefix frontend test` | 51 tests; 50 passed, 1 failed. Failure: `INTEG-001 / FE-SEC-001` expected `resolveApiBaseUrl()` to omit the Render hostname; current `apiConfig.ts` intentionally returns the Render fallback when no usable env value exists. |
| `npm --prefix mobile test` | 60 tests; 58 passed, 2 failed. Failures: `MOB-PERF-001` expects the URL helper to appear directly in the buyer home source; `MOB-FUNC-009/010/011 & MOB-MOCK-002/003` expects a `categoriesFallback` identifier absent in current home source. |
| `npm --prefix backend run test:phase0` | 7/7 passed. Includes webhook fail-closed, payment simulation role/flag, dev bypass, provider fail-closed, distributed limiter mock, pre-deploy/port/schema guards. |
| `npm --prefix backend run test:phase1` | 4/4 passed. Includes OTP digest, refund reason validation, payment reference parsing, selected integrity/migration/seed guards. |
| Node `fetch` to `https://agricultural-marketplace-hthx.onrender.com/api/buyer/categories` | HTTP 200 |
| Node `fetch` to `https://agricultural-marketplace-hthx.onrender.com/api/buyer/products?limit=8` | HTTP 200 |
| Node `fetch` to local `http://localhost:3000/api/buyer/*` | Connection failed; no local frontend server was running |

Warnings emitted during tests include React Native web prop warnings and Node's experimental `ts-node/esm` loader/deprecation notices. They were not counted as test failures unless the runner reported a failing assertion.

**Not run:** `npm run build`, TypeScript checks, lint, unselected backend suites, CI workflow, live Vercel/Render deployment, native EAS build, emulator/device smoke tests, real Chapa, push delivery, and database migration/restore exercises. No feature is claimed as fully end-to-end verified solely because it compiles or has a page.

## 13. Prior Audit Reconciliation

The older `docs/audits/production-readiness-audit.md` records 124 findings (2 P0, 12 P1, 39 P2, 54 P3, 17 P4) from a 2026-12-23 consolidation. That count describes its historical snapshot, not the current open backlog. Current source and focused tests show at least these historical findings are resolved:

| Historical finding | Current evidence | Current status |
|---|---|---|
| `SEC-001`: hardcoded webhook `dev` fallback | `verifyChapaWebhookSignature` returns false with no secret; phase-0 test | **RESOLVED / PASS** |
| `SEC-002`: dev bypass default secret | explicit opt-in + minimum configured secret; phase-0 test | **RESOLVED / PASS** |
| `SEC-006`: buyer-callable payment simulation | route is admin/superadmin gated and explicitly disabled unless configured; phase-0 test | **RESOLVED / PASS** |
| `SEC-008` / `DB-002`: weak/plaintext OTP | secure RNG and hashed OTP implementation; phase-1 test | **RESOLVED / PASS** |
| `FUNC-001` / `DB-005`: token revocation schema mismatch | `RefreshToken.revokedAt` now exists; migration and phase-0 guard | **RESOLVED / PASS** |
| `DEVOPS-001`: no pre-deploy DB step | Render `preDeployCommand` invokes `db:predeploy`; phase-0 guard | **IMPLEMENTED; live DB application NOT VERIFIED** |
| `DEVOPS-002`: frontend hardcoded port | frontend start script uses `process.env.PORT`; phase-0 guard | **RESOLVED / PASS** |
| `MOB-SEC-003`: missing shared layout/routes | current `shared/_layout.tsx`, `legal.tsx`, and `worker/[id].tsx` exist | **RESOLVED in source** |
| Web checkout/search/fabricated data findings | frontend phase tests cover stable idempotency, no client commission fallback, debounce, and removal of fabricated organic/trend values | **RESOLVED in source tests; broader checkout journey NOT VERIFIED** |

All other historical findings should be rechecked against the present branch before being called open or resolved. In particular, the presence of a migration or a test assertion is not evidence that the change has been deployed or applied to production.

## 14. Prioritized Release Actions

1. **Restore the deployed catalog:** configure Vercel Production `NEXT_PUBLIC_API_URL` with the backend origin, redeploy the current intended commit, and confirm the request goes to Render (or that Vercel's rewrite returns the backend response) with HTTP 200. Do not add `/api` to the variable.
2. **Make regression suites green:** reconcile the three stale/source-contract failures, rerun frontend and mobile tests, then verify the GitHub Actions jobs and deploy dependency gate.
3. **Confirm actual production configuration:** validate backend CORS allowlist for `https://agricultural-market-place.vercel.app`, provider credentials/callback URLs, database readiness, and payment webhook URL without exposing secret values.
4. **Exercise release-critical flows in staging:** buyer browse → quote → order → payment return/webhook; farmer fulfillment; driver assignment → tracking → proof of delivery; OTP/reset; Google OAuth; offline recovery; and role/ownership rejection cases.
5. **Verify database operations safely:** run the exact pre-deploy script against a disposable PostGIS database, verify the schema/migration result, and demonstrate a backup restore before production release.
6. **Complete mobile acceptance:** decide whether push is launch-critical; include and configure `expo-notifications` if required, then test EAS builds and buyer/farmer/driver workflows on physical iOS/Android devices.
7. **Refresh historical findings:** re-audit security, performance, UI accessibility, provider configuration, and the remaining 2026-12-23 findings against this revision; update statuses with evidence.

## 15. Final Verdict

**NOT READY for production release in the observed state.** The main public catalog requests fail on the deployed Vercel origin, and frontend/mobile test jobs are not green. Important high-risk defects from the prior audit are fixed in current source, and focused backend security/integrity checks pass, but the Vercel deployment must be corrected and regression gates made green before release. Full database, payment, notification, OAuth, device, and recovery verification remains outstanding.

**No implementation changes were made.** This deliverable records the audit and verification evidence only.
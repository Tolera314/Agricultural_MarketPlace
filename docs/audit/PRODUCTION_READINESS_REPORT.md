# AgriMarket Production Readiness & Architecture Audit Report

**Audit Date:** 2027-01-01  
**Repository Audited:** `d:\Final_Project\Agriculture_marketplace` (branch `fixci-3`)  
**Audit Scope:** Full-stack read-only inspection (Backend Express/Prisma/PostgreSQL, Web Next.js 15 PWA, Mobile Expo React Native, Infrastructure/CI, Dependencies, Legal & Reliability)  
**Final Release Status:** **NOT READY FOR MARKET**

---

## 1. Executive Summary

AgriMarket demonstrates strong architectural ambition and several mature engineering controls—most notably `Decimal(14,4)` financial schema columns, parameterized PostgreSQL spatial queries (`PostGIS` `ST_DWithin`/`ST_Distance`), `timingSafeEqual` verification for OTPs and Chapa webhooks, memory-only KYC document uploads with magic-byte validation (`OnboardingDocument` ownership registry), advisory-locked financial ledger calculations (`pg_advisory_xact_lock`), honest empty states across the web/mobile dashboards, and thoughtful role-scoped AI tool/RAG boundaries.

However, independent code verification and runtime checks establish that **AgriMarket is NOT ready for commercial market launch** due to **3 Critical (`P0`)** and **10 High (`P1`)** production blockers that create direct risks of **account takeover/unauthorized session creation, CSRF execution of financial and admin actions, inventory overselling on delayed Chapa webhooks, broken email-based OTP verification, unrefunded buyer cancellations, miscalculated truck cargo weights, missing restorable database backups, and free-tier hosting instability**.

### Key Release Blockers at a Glance
1. **No CSRF Protection on Cookie-Authenticated Mutations (`AUD-P0-001`)**: `requireAuth` accepts `accessToken` from `req.cookies` on every mutating route (`POST`/`PUT`/`PATCH`/`DELETE`), with `SameSite=None` cookies cross-origin (Render `render.yaml`) and `SameSite=Lax` via the Next.js proxy—contradicting `getSecurityOverview()`'s hardcoded `csrfProtected: true`.
2. **Unverified Accounts Issued Full Auth Sessions (`AUD-P0-002`)**: `registerUser` immediately mints and returns full JWT access + refresh tokens while `isVerified: false`, and `loginUser` never verifies `user.isVerified`.
3. **Late Chapa Webhook Overrides Expired/Cancelled Orders & Oversells Inventory (`AUD-P0-003`)**: `finalizePaymentSuccess` and `finalizePaymentSuccessById` match orders where `paymentStatus != 'COMPLETED'` without excluding `status === 'CANCELLED'`, reactivating expired orders after `releaseExpiredReservations()` already released stock, and calling `commitReservation` which uses `GREATEST(0, "stockQuantity" - qty)` without verifying sufficient stock.
4. **High-Impact Operational & Security Defects (`P1`)**: Email/UUID OTP verification and resend crash in `normalizeEthiopianPhone()`, unauthenticated `POST /api/auth/google/link` skips password check when `passwordHash` is null and `authenticateWithGoogle` accepts unverified Google emails, buyer cancellation of Chapa-paid orders triggers no refund and reactivates admin-paused listings, intercity shipment weight calculations ignore unit conversions (`quintal` = 100 kg counted as 1 kg), farmer self-pickup `DELIVERED` bypasses OTP verification when `otpCode` is omitted, Chapa webhook routes share a 40 req/15m IP rate limiter, `POST /api/superadmin/backup/snapshot` produces only an audit row without a database dump, Render deploys on `plan: free` without `REDIS_URL`, and `npm audit` reports **2 Critical** and **19 High** vulnerabilities across packages.

---

## 2. System Architecture Overview

```mermaid
flowchart LR
    Web["Web Frontend (Next.js 15 + React 19 PWA)"] -->|"HTTPS JSON + Bearer/Cookies"| API["Express 5 REST & Socket.IO Backend"]
    Web -->|"/api/auth/* Same-Origin Proxy"| API
    Mobile["Mobile App (Expo SDK 58 / RN 0.88)"] -->|"HTTPS JSON + Bearer + SecureStore"| API
    API -->|"Prisma v7 + pg Pool"| PG["PostgreSQL + PostGIS (Neon Serverless)"]
    API -->|"Upstash REST (Cache & Rate Limits)"| Redis["Upstash Redis / Single-Node Memory"]
    API -->|"Payments & Webhooks"| Chapa["Chapa Gateway"]
    API -->|"KYC & Produce Media"| Cloud["Cloudinary CDN"]
    API -->|"Email / SMS OTP & Alerts"| Notif["Brevo API & Geez SMS"]
    API -->|"LLM & Embeddings"| AI["Groq LLM + Jina/Local Hybrid RAG"]
    API -->|"Road Distance / Geocoding"| OSRM["OSRM / Nominatim"]
```

### Repository Inventory Summary
- **Backend ([`backend/`](file:///d:/Final_Project/Agriculture_marketplace/backend/))**: Node.js `v22.23.4`, Express `^5.2.1`, Prisma `^7.8.0` (`@prisma/adapter-pg`), Socket.IO `^4.8.4`, 17 modular route files ([`backend/src/routes/`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/)), 20 controllers, 29 domain services, 6 AI sub-modules, 9 RAG/knowledge modules, and 31 test files ([`backend/src/tests/`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/tests/)).
- **Web Frontend ([`frontend/`](file:///d:/Final_Project/Agriculture_marketplace/frontend/))**: Next.js `^15.2.0` App Router, React `^19.0.0`, Tailwind CSS v4, MapLibre GL `^6.22.0`, Socket.IO client, Service Worker PWA ([`public/sw.js`](file:///d:/Final_Project/Agriculture_marketplace/frontend/public/sw.js)), 60+ page routes across Public, Buyer, Farmer, Delivery Worker, Admin, SuperAdmin, Onboarding, and Legal portals, plus 14 `.test.mjs` test suites.
- **Mobile App ([`mobile/`](file:///d:/Final_Project/Agriculture_marketplace/mobile/))**: Expo SDK `~58.1.4` Managed CNG (no committed `android/` or `ios/` native directories), Expo Router `~58.1.1`, React Native `0.88.2`, `expo-secure-store`, `AsyncStorage`, `react-native-maps`, `expo-location` + `expo-task-manager`, `expo-image-picker` / `expo-document-picker`, screens for Auth, Onboarding, Buyer, Farmer, Driver, Shared views, Admin-blocked modal, plus 14 `.test.mjs` test suites.
- **Database ([`backend/prisma/schema.prisma`](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/schema.prisma))**: 62 Prisma models, 43 enums, 121 `Decimal` fields, 123 `@@index` declarations, 38 unique constraints, 22 migration folders ([`backend/prisma/migrations/`](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/migrations/)).

### Platform Parity Check
- **Canonical Roles**: `BUYER`, `FARMER`, `DELIVERY_WORKER`, `ADMIN`, `SUPERADMIN`. (`ADMIN`/`SUPERADMIN` are intentionally blocked on mobile via [`mobile/src/app/admin-blocked.tsx`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/admin-blocked.tsx)). "Agricultural Input Company" is not implemented on backend, web, or mobile.
- **Parity Confirmed**: Multi-farmer parent/child split orders, `requiresDelivery` farm self-pickup toggle, V1 fixed-price intercity freight (no V2 competitive offer bidding exposed), V1 manual admin-approved withdrawals, Chapa/COD payment flows, multilingual `en`/`am`/`om` dictionaries.
- **Parity Gaps Found**: Both [`frontend/src/components/cart/CartDrawer.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/cart/CartDrawer.tsx#L102) and backend intercity shipment creation ([`backend/src/services/logistics/shipment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/shipment.service.ts#L107)) share the same raw-quantity cargo weight bug instead of using [`cargoWeight.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/utils/cargoWeight.ts); mobile omits `expo-notifications` native module for push reception; and offline action `X-Idempotency-Key` headers generated by mobile ([`offlineActionQueue.ts`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/offlineActionQueue.ts#L194)) are not enforced by backend delivery/shipment mutation endpoints.

---

## 3. Verification Scope & Runtime Test Evidence

All application source code remained strictly unmodified. Non-destructive verification executed in this environment (`Node v22.23.4`, `npm 10.9.9`):

| Check | Target | Outcome | Scope / Notes |
|---|---|---|---|
| TypeScript (`npx tsc --noEmit`) | Backend, Frontend, Mobile | **PASS (0 errors each)** | Static compile only; `BE_TSC=0`, `FE_TSC=0`, `MOB_TSC=0` |
| ESLint (`npm run lint`) | Frontend | **PASS (0 errors/warnings)** | [`eslint.config.mjs`](file:///d:/Final_Project/Agriculture_marketplace/frontend/eslint.config.mjs#L17-L22) suppresses `no-explicit-any`, `no-unused-vars`, `exhaustive-deps` |
| ESLint (`npx eslint src`) | Mobile | **PASS (0 errors, 18 warnings)** | Default `npm run lint` (`expo lint`) failed (`EPERM` writing `C:\Users\user\.expo\state.json`) |
| Frontend Tests (`npm test`) | 14 `.test.mjs` files | **64 / 64 PASS** | Uses SSR render & mocked API/regex assertions; no headless browser E2E |
| Mobile Tests (`npm test`) | 14 `.test.mjs` files | **71 / 71 PASS** | Uses Node DOM mocks & file assertions; no Android/iOS emulator/device Keystore tests |
| Backend Offline Unit Suites | `cloudinary`, `error`, `logistics`, `notifications`, `phase0`–`phase6`, `security-headers` | **172 / 172 assertions PASS** | Executed with `DATABASE_URL` forced to loopback dummy so remote Neon DB was untouched |
| Backend AI & Socket Tests | `ai-assistant.test.ts`, `socket-auth.test.ts` | **Partial / FAIL on DB (`P1008`)** | `ai-assistant` passed Units 1–7 (8 checks), failed on PostgreSQL step; `socket-auth` failed on `prisma.user.create()` |
| Backend DB Integration Suites | 17 remaining `.test.ts` suites | **NOT EXECUTED** | `LOCAL_PG_OPEN=false` (no local PostgreSQL); `.env` points to Neon remote pooler |
| Dependency Security (`npm audit --json`) | Backend, Frontend, Mobile | **VULNERABILITIES FOUND** | Backend: 20 (2 Crit, 10 High, 8 Mod); Frontend: 8 (5 High, 3 Mod); Mobile: 10 (4 High, 6 Mod) |

---

## 4. Production Readiness Scorecard (26 Categories)

> [!CAUTION]
> Overall average scores do not override release gates: unresolved `P0` critical authentication, CSRF, and payment/inventory integrity flaws mandate a **NOT READY FOR MARKET** classification regardless of strong architectural modules elsewhere.

| # | Category | Score | Classification Band | Primary Evidence / Justification |
|---:|---|---:|---|---|
| 1 | Architecture | 76 | Near production-ready | Clean modular backend, shared web/mobile REST + Socket.IO contracts, clear V1 scope; minor coupling in monolithic `buyer.service.ts` (2,912 lines) & `admin.service.ts` (2,631 lines) and stale `backend/dist/` tracking. |
| 2 | Backend implementation | 72 | Significant risks | Strong error catalog and transaction patterns (`FinancialLedgerService`), but critical auth/OTP bugs, self-pickup OTP omission bypass, and unscheduled maintenance tasks remain. |
| 3 | API security | 58 | Significant risks | Strict RBAC middleware and ownership checks on most endpoints, undermined by missing CSRF on cookie auth (`P0`), unauthenticated `/api/auth/google/link`, query-string JWT support on `/documents/`, and Chapa webhook IP throttling. |
| 4 | Authentication and JWT | 54 | Significant risks | Short-lived 15m JWTs + SHA-256 refresh/OTP digests + lockouts, broken by unverified session issuance on signup/login (`P0`), crashing email OTP flow (`P1`), unverified Google email acceptance, and absent `alg`/`iss`/`aud` JWT verification. |
| 5 | Web security | 60 | Significant risks | In-memory access tokens avoid `localStorage` JWT theft, but cross-site/proxied cookies lack CSRF protection, `next.config.ts` / `middleware.ts` omit CSP and HSTS, and `middleware.ts` trusts unsigned `agrimarket_session=1` presence. |
| 6 | Android security | 68 | Significant risks | Uses `expo-secure-store` (EncryptedSharedPreferences / Keystore) cleanly; misses `android.allowBackup=false`, `autoVerify: true` App Links, PKCE, certificate pinning, and root/Play Integrity checks. |
| 7 | iOS security | 69 | Significant risks | Uses `expo-secure-store` (Keychain); lacks `associatedDomains` Universal Links, SSL pinning, explicit Keychain accessibility calibration for background GPS vs lock-screen security, and jailbreak checks. |
| 8 | Database security | 74 | Significant risks | 100% parameterized Prisma + tagged `Prisma.sql` templates (0 SQLi vectors observed), strong `CHECK` constraints, `Decimal(14,4)` currency precision; zero PostgreSQL RLS and direct owner-role DB connection. |
| 9 | RLS and authorization | 55 | Significant risks | Zero PostgreSQL `ROW LEVEL SECURITY` policies anywhere; app-layer RBAC is mostly thorough (`OnboardingDocument`, Socket tracking/chat rooms) with selective gaps in checkout verification & link endpoints. |
| 10 | Data integrity | 62 | Significant risks | Atomic `reserveStock` + `FinancialLedgerEntry` idempotency keys exist, broken by late Chapa webhook overselling cancelled orders (`P0`), unrefunded paid cancellations (`P1`), and mismatched unit cargo weights (`P1`). |
| 11 | Concurrency | 64 | Significant risks | `Serializable` withdrawal transactions & `pg_advisory_xact_lock` excel; undermined by cancelled-order webhook race (`P0`), non-atomic Upstash `INCR`+`PEXPIRE`, and zero multi-tab refresh rotation grace window. |
| 12 | Performance | 72 | Significant risks | PostGIS GiST/geography indexes, GIN FTS triggers, batched rating lookups (`RatingService.getFarmerSummariesBatch`), Next dynamic imports; 250-item truncation in `searchProducts` and JS full-scan RAG fallback need fixes. |
| 13 | Scalability | 62 | Significant risks | `REDIS_URL` absent in `.env` and Render Blueprint leaves Socket.IO single-node only; Render `plan: free` spins down; `PRISMA_POOL_MAX` defaults to `3` in [`prisma.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/prisma.ts#L22). |
| 14 | Rate limiting | 63 | Significant risks | 11 `HybridRateLimiter` policies exist including guest AI daily/global caps, but Chapa webhooks share a 40 req/15m IP limiter (`P1`), Redis rate counting is non-atomic, and `proxy-addr` has a Critical IP-spoof CVE. |
| 15 | Payment security | 52 | Significant risks | Timing-safe webhook HMAC + server-to-server Chapa verification + `sanitizeReturnUrl`; undermined by `CANCELLED` order reactivation/oversell (`P0`), paid buyer cancellation with no refund (`P1`), webhook throttling (`P1`), manual-only admin refunds, and child-order retry status mismatch. |
| 16 | Frontend quality | 78 | Near production-ready | Modern responsive UI, verified real API wiring without fabricated dashboards, Next ESLint/TSC pass; weakened by relaxed ESLint rules, `CartDrawer` weight bug, and hardcoded `true` superadmin security table. |
| 17 | Mobile quality | 77 | Near production-ready | Cohesive Expo Router portals, offline dispatch/GPS queues with `NetInfo` + `TaskManager`, SafeArea/Theme parity; 18 ESLint warnings and absent push dependency (`expo-notifications`). |
| 18 | Feature completeness | 75 | Near production-ready | Core buyer/farmer/worker/admin/intercity V1 flows built; lacks self-service account deletion/export, automated refunds, remote push notifications, local unaccepted delivery re-dispatch cron, and scheduled history purge. |
| 19 | Real data integration | 82 | Near production-ready | Public landing, analytics, earnings, orders, ratings, and posts use real PostgreSQL data; marred by fake superadmin backup snapshot (`triggerBackupSnapshot`), hardcoded security booleans, and one fallback phone (`+251 911 234 567`). |
| 20 | Dependency health | 58 | Significant risks | Current frameworks (Next 15, Express 5, Prisma 7, Expo 58), yet lockfiles carry 2 Critical (`proxy-addr`, `cross-spawn`) + 19 High CVEs, ignored in CI via `|| true`. |
| 21 | Testing coverage | 66 | Significant risks | High pass count on unit/SSR suites (300+ checks total), yet many phase tests assert via source-file regex (`fs.readFileSync`) and 17 DB integration tests + browser E2E + load/concurrency benchmarks remain unexecuted locally. |
| 22 | Infrastructure | 54 | Significant risks | Free-tier Render hosting sleeps after 15m, `db:predeploy` relies on `prisma db push` alongside partial ordered SQL scripts, `backend/dist/` is stale vs `src/`, and CI security audit is non-blocking. |
| 23 | Disaster recovery | **42** | **Not suitable** | Backup UI triggers a fake audit log without `pg_dump`, no automated backup/restore drill evidence exists in runtime infra, no automated job retries stalled local deliveries, and data retention purges are unscheduled. |
| 24 | Observability | 73 | Near production-ready | JSON structured logging with secret redaction, `X-Request-Id` correlation, `/health/ready`, and `AuditLog`; lacks external error tracking (Sentry/OTel), slow-query metrics, and alerting automation. |
| 25 | Accessibility and UX | 76 | Near production-ready | Clean mobile-first responsive flows, ETB formatting, distance privacy ranges, Amharic/Oromo switcher; Oromo landing testimonials/CTA and legal prose still fall back to English. |
| 26 | Privacy and compliance | 64 | Significant risks | Strong GPS consent gates (`isSharing`, `locationConsentGranted`), distance banding, and accurate `/privacy` + `/terms`; missing account deletion/export endpoints, unscheduled 30-day GPS purge, and unversioned T&C consent records (skipped in Google OAuth). |

---

## 5. Master Prioritized Findings Summary

Complete reproduction steps, code citations, and verification criteria for every finding below are detailed in the respective domain reports and consolidated into [`PRODUCTION_IMPLEMENTATION_ROADMAP.md`](file:///d:/Final_Project/Agriculture_marketplace/docs/audit/PRODUCTION_IMPLEMENTATION_ROADMAP.md).

### `P0` — Critical Release Blockers
| ID | Title | Classification | Platforms | Primary File Reference |
|---|---|---|---|---|
| `AUD-P0-001` | Cookie-authenticated mutations lack CSRF protection | Confirmed vulnerability | Backend, Web | [`backend/src/middleware/requireAuth.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/requireAuth.ts#L71-L78), [`backend/src/controllers/auth.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/auth.controller.ts#L53-L79), [`render.yaml`](file:///d:/Final_Project/Agriculture_marketplace/render.yaml#L32-L33) |
| `AUD-P0-002` | Unverified accounts granted full JWT sessions on registration and login | Confirmed vulnerability | Backend | [`backend/src/services/auth.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L468-L526), [`auth.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L707-L754) |
| `AUD-P0-003` | Late Chapa webhook reactivates expired/cancelled orders and oversells stock | Confirmed vulnerability / defect | Backend, DB | [`backend/src/services/payment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/payment.service.ts#L746-L778), [`inventory.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/inventory.service.ts#L79-L95) |

### `P1` — High Priority Release Blockers
| ID | Title | Classification | Platforms | Primary File Reference |
|---|---|---|---|---|
| `AUD-P1-001` | Email & UUID identifiers crash `verifyOTPUser` and `resendOTPUser` | Confirmed defect | Backend | [`backend/src/services/auth.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L533-L534), [`auth.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L635-L636) |
| `AUD-P1-002` | Unauthenticated `/google/link` skips password check when `passwordHash` null; `email_verified=false` allowed | Confirmed vulnerability | Backend | [`backend/src/routes/auth.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/auth.routes.ts#L61), [`auth.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L1497-L1648) |
| `AUD-P1-003` | Paid buyer order cancellation triggers no refund and reactivates paused listings; admin refunds omit gateway & active shipment teardown | Confirmed functional & financial defect | Backend | [`backend/src/services/buyer.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts#L1749-L1895), [`admin.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/admin.service.ts#L1340-L1355) |
| `AUD-P1-004` | Checkout omits `minOrderQty`, seller verification check, multi-farmer origin resolution, & parent retry child status sync | Confirmed functional defect | Backend | [`backend/src/services/buyer.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts#L760-L845), [`payment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/payment.service.ts#L284-L296) |
| `AUD-P1-005` | Intercity weight calculation & web CartDrawer sum raw quantity instead of unit kg weights | Confirmed functional defect | Backend, Web | [`shipment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/shipment.service.ts#L107), [`consolidation.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/consolidation.service.ts#L125), [`CartDrawer.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/cart/CartDrawer.tsx#L102) |
| `AUD-P1-006` | Self-pickup `DELIVERED` skips OTP if `otpCode` omitted; intercity buyer verification lacks shipment state gate | Confirmed vulnerability / defect | Backend | [`farmer.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/farmer.controller.ts#L1239), [`shipment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/shipment.service.ts#L895-L960) |
| `AUD-P1-007` | Superadmin backup snapshot performs no DB dump while reporting `ACTIVE`; security checks hardcoded `true` | Confirmed functional defect / misrepresentation | Backend, Web | [`superadmin.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1217-L1318), [`security/page.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/superadmin/security/page.tsx#L65-L140) |
| `AUD-P1-008` | Chapa webhook rate-limited per IP; non-atomic Upstash rate counters; Critical `proxy-addr` CVE under `trust proxy = 1` | Confirmed reliability / security defect | Backend | [`app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L48), [`rateLimiter.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/rateLimiter.ts#L213), [`redis.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/redis.ts#L173-L196) |
| `AUD-P1-009` | Production deployment on Render free tier without `REDIS_URL`, `db push` drift, mobile manifest gaps & missing push module | Architectural / Infra weakness | Infra, Mobile | [`render.yaml`](file:///d:/Final_Project/Agriculture_marketplace/render.yaml#L14), [`predeploy-db.mjs`](file:///d:/Final_Project/Agriculture_marketplace/backend/scripts/predeploy-db.mjs#L67), [`mobile/app.json`](file:///d:/Final_Project/Agriculture_marketplace/mobile/app.json#L21-L48) |
| `AUD-P1-010` | Unpatched Critical/High npm CVEs masked by non-blocking CI (`\|\| true`) | Confirmed vulnerability | Backend, Web, Mobile, CI | [`.github/workflows/ci.yml`](file:///d:/Final_Project/Agriculture_marketplace/.github/workflows/ci.yml#L204-L205) |

### `P2`–`P4` — Summary
- **10 `P2` (Medium) items**: JWT `alg`/`iss`/`aud` + `optionalAuth` `tokenVersion` + query-string tokens + refresh race; Chapa `tx_ref` URL encoding & response check + webhook secret fallback + COD `Payment` row & ledger sync gaps; unscheduled GPS history purge + missing local dispatch retry worker + ignored mobile idempotency headers + `terminateJob` leaving orders orphaned; missing frontend CSP/HSTS + backend HTTPS CORS enforcement + stale `backend/dist/` + fallback farmer phone string; `searchProducts` 250-item ceiling + non-pgvector full-table RAG load + low `PRISMA_POOL_MAX`; missing self-service account deletion/data export + unversioned consent/Google T&C gap + incomplete Oromo copy; CI omitting 10 backend suites, mobile ESLint, browser E2E, and load benchmarks.
- **3 `P3` (Low) & 1 `P4` (Informational) items**: 18 mobile ESLint warnings; `.env`/`.env.example`/`README.md` naming drift & tracked map files in `dist/`; iOS Keychain `WHEN_UNLOCKED` vs background task access & redundant `SecureStore` cart key deletion; future V2 architectural guidance (RLS with pooling & "Input Company" domain boundary).

---

## 6. High-Level Pre-Launch Action Plan (Requires Approval)
See [`PRODUCTION_IMPLEMENTATION_ROADMAP.md`](file:///d:/Final_Project/Agriculture_marketplace/docs/audit/PRODUCTION_IMPLEMENTATION_ROADMAP.md) for the complete 6-phase sequence:
1. **Phase A (Immediate Security & Payment Blockers)**: Add CSRF double-submit/Origin enforcement, block unverified logins/registrations until OTP complete, patch OTP email crash + Google link/verified check, fix cancelled-order late webhook overselling & parent-child retry sync, fix paid cancellation refunds & farmer self-pickup OTP enforcement, exempt Chapa webhooks from `paymentRateLimiter`.
2. **Phase B (Financial, Logistics & Integrity Fixes)**: Switch shipment/consolidation/CartDrawer cargo calculations to `estimateItemWeightKg()`, enforce `minOrderQty` + multi-farmer origin + seller verification in checkout, sync COD `Payment.status` and ledger/settlement reconciliation, restrict `triggerBackupSnapshot` to honest `pg_dump` / Neon backup integration & truthful security posture telemetry.
3. **Phase C (Infra, Dependencies, DB & Scalability)**: Upgrade dependencies & fail CI on Critical/High CVEs, replace `prisma db push` with versioned `migrate deploy`, provision paid always-on hosting + TCP `REDIS_URL`, atomic Upstash Lua/pipeline rate limiting, remove `searchProducts` 250-cap via SQL/PostGIS sorting, schedule location purge & unaccepted dispatch retries.
4. **Phase D (Web/Mobile Hardening, Compliance & E2E Testing)**: Add Next CSP/HSTS & verified middleware cookie check, set `android.allowBackup=false`, App Links/Universal Links + PKCE + `expo-notifications`, implement account deletion/export + persisted T&C consent versions, rebuild `dist/`, and execute live PostGIS DB, concurrency, load, and device test gates.

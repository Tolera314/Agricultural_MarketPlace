# DevOps, Infrastructure & Integration Audit — AgriMarket (Agriculture Marketplace)

- **Repo root:** `d:\Final_Project\Agriculture_marketplace`
- **Mode:** READ-ONLY audit. No source files were modified. The only file written is this report.
- **Head at audit time:** `7524d80` (branch `cards`)

## Scope inspected (line-by-line where relevant)

- `render.yaml` (whole file, 59 lines)
- `.github/` — exactly one workflow exists: `.github/workflows/ci.yml` (186 lines, read fully)
- `.env.example` (root) and `mobile/.env.example`
- `backend/package.json`, `frontend/package.json`, `mobile/package.json`
- `backend/tsconfig.json`, `backend/prisma.config.ts`
- `backend/src/app.ts`, `backend/src/index.ts`, `backend/src/socket.ts`
- `backend/src/config/` — `env.ts`, `prisma.ts`, `redis.ts`, `cloudinary.ts`, `ai.ts`, `location.ts`
- `backend/src/middleware/` — `rateLimiter.ts`, `errorHandler.ts`, `requireAuth.ts` (auth-gate portions)
- `backend/src/services/` — `payment.service.ts`, `cloudinary.service.ts`, `notification.service.ts` (email/SMS paths), `auth.service.ts` (token TTL + Google OAuth section), `ai/groq-client.ts`
- `backend/src/routes/` — route inventory plus `auth.routes.ts`, `payment.routes.ts`, `chatbot.routes.ts` (grep-level verification of mounting and rate limiting)
- `backend/prisma/migrations/` — destructive-statement scan of every `migration.sql`/`rollback.sql`
- `backend/src/scripts/seed.ts` — production guard and credential handling
- Docker/OpenAPI sweep across the repo (excluding `node_modules`): **zero** Dockerfiles, compose files, or OpenAPI/Swagger specs exist
- Frontend integration surface: `frontend/src/lib/apiConfig.ts`, `frontend/src/hooks/useLiveTracking.ts`, frontend env-var usage sweep
- Mobile integration surface: `mobile/src/services/api.ts`, `mobile/src/services/socketClient.ts`, socket/env usage sweep
- Docs: `docs/` inventory, `docs/Production_Readiness.md`, `docs/implementation/final-verification-report.md`; prior audit tracks `docs/audits/track-backend-security.md`, `docs/audits/track-backend-functional.md`
- Git hygiene: `git ls-files` sweeps for `.env*`, docs tracking, ignored-path effects

Env-var completeness was verified mechanically: every `process.env.<NAME>` read under `backend/src` was collected and diffed against the documented variables in both `.env.example` files (results in DEVOPS-003/DEVOPS-019 below).

---

## Answers to the audit questions (summary before findings)

1. **render.yaml services:** two `web` services (`agrimarket-backend`, `agrimarket-frontend`), Node runtime, `plan: free`, region `frankfurt`. Build commands are correct for each app (`npm install && npm run build`; backend build = `prisma generate && tsc`). Start commands: backend `npm start` → `node dist/index.js` (binds `process.env.PORT`, Render-compatible); frontend `npm start` → `next start --port 3000` — **hardcoded port conflicts with Render's injected `PORT`** (DEVOPS-002). **No database migration step exists before app start** (DEVOPS-001). Env vars are referenced via `sync: false` / `generateValue` — no hardcoded secrets in the blueprint — but the variable set is incomplete (DEVOPS-003). `healthCheckPath: /health` is defined for the backend and matches the real route; the frontend service has no health path.
2. **GitHub Actions:** one workflow, `ci.yml`, with three jobs: `backend-ci` (PostGIS 16 service container, prisma generate/db push, 4 hand-applied SQL migrations, seed, typecheck, three test commands, build), `frontend-ci` (typecheck, lint, tests, Next build), `security-audit` (regex scan of `.env.example`). Tests run in CI, so a CI pipeline exists. **There is no CD/deploy pipeline and no mobile job** (DEVOPS-005/006/009). Secrets are correctly sourced from `${{ secrets.* }}` (Cloudinary trio only); the only literals are throwaway CI database credentials bound to the ephemeral service container — acceptable.
3. **.env.example:** 60+ documented variables; no real secrets present (only placeholder patterns; the CI regex gate also passes). Missing-from-documentation variables actually read by backend code: `ACCESS_TOKEN_EXPIRES_IN`, `ALLOW_PRODUCTION_SEED`, `CLOUDINARY_URL`, `DEV_BYPASS_SECRET`, `ENABLE_DEV_ADMIN_BYPASS`, `GEOCODING_API_URL`, `GEOCODING_PROVIDER`, `GOOGLE_REDIRECT_URI`, `GROQ_TEMPERATURE`, `LOCATION_NEARBY_CACHE_TTL_SECONDS`, `PRISMA_LOG_QUERIES`, `QUOTATION_SIGNING_SECRET`, `REFRESH_TOKEN_DAYS`, `RESERVATION_CLEANUP_INTERVAL_MS`, `REVERSE_GEOCODING_API_URL`, `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD`, `STANDARD_SESSION_HOURS`. Documented-but-unused (backend): `CHAPA_MODE`, `CHAPA_ENCRYPTION_KEY`, `JWT_EXPIRES_IN`. See DEVOPS-004/DEVOPS-019.
4. **Backend build:** `npm run build` = `prisma generate && tsc` with a strict tsconfig (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, tests excluded from emit). `docs/implementation/final-verification-report.md` records `tsc --noEmit` at 0 errors and CI runs the same build — no known build breakage. Operational quirks: `postinstall` recompiles TypeScript on every install (duplicated work in Render's build), and `prestart` shells out to `npx tsc` as a fallback (DEVOPS-017).
5. **Migrations:** CI-only bootstrap: `prisma db push --accept-data-loss` followed by `prisma db execute` of **4 of the 10** migration folders, then seeding. Production deploys run **no migration step at all**. Destructive statements exist in `20261204_remove_transport_provider_role` (`DROP TABLE transport_drivers/transport_vehicles/transport_provider_profiles`, multiple `DROP COLUMN`) and in every `rollback.sql` — safe in CI's disposable database, unsafe if replayed against production data without a backup (DEVOPS-001/DEVOPS-008/DEVOPS-016).
6. **CORS:** origin allow-list built from `FRONTEND_URL` + `ALLOWED_ORIGINS`, exact-match comparisons, localhost permitted only outside production, `credentials: true`, Socket.IO mirrors the same policy. Production restriction to the frontend domain works, with two hygiene gaps: any subdomain of the configured host is allowed via `endsWith('.' + host)`, and missing-origin requests are allowed (correct for native/mobile clients) (DEVOPS-018).
7. **HTTPS:** no HTTP-only listener binding beyond the platform edge — backend listens on the platform-provided port behind Render TLS; mobile release builds actively reject non-HTTPS remote URLs (`mobile/src/services/api.ts` `resolveApiBaseUrl`); frontend defaults to the HTTPS Render origin. Gaps: no HSTS header, CSP `connect-src` admits `https:`/`wss:` globally (DEVOPS-018).
8. **Health checks:** `GET /health` exists (`backend/src/app.ts:148`) and is referenced by `healthCheckPath` in `render.yaml:17`. It returns a static JSON status without probing Postgres, Redis, or critical deps (DEVOPS-012).
9. **Error tracking:** no Sentry or equivalent anywhere (backend, frontend, mobile). Uncaught exceptions/rejections are caught in `backend/src/index.ts:13-18` and logged with `console.error` only (DEVOPS-011).
10. **Logging:** `console.log/warn/error` throughout; no Morgan/Winston/Pino, no level configuration, no JSON structure for production. Output goes to stdout, which is correct for Render (DEVOPS-010).
11. **Redis:** hybrid cache (`backend/src/config/redis.ts`) supports Upstash REST plus a bounded in-memory fallback with cooldown; `REDIS_URL` is an env var and the Socket.IO Redis adapter activates only when present, degrading gracefully. Production currently runs **without** Redis env vars in `render.yaml` (INFRA-001).
12. **Cloudinary:** integration complete — server-side SDK uploads with API secret, magic-byte validation, signed private download URLs, production guards that fail closed when unconfigured. No upload presets are used or needed (server-side signed flow, not unsigned client presets). Production credentials are missing from `render.yaml` (INTEG-004/DEVOPS-003).
13. **Chapa:** v1 REST endpoints (`/transaction/initialize`, `/transaction/verify/{tx_ref}`), timing-safe HMAC webhook verification with server-side re-verification, currency and under-payment checks, simulation fallback gated off in production, and `simulate-success` disabled in production (`payment.controller.ts:192`). Sandbox vs live keys are distinguished by the `CHASECK` prefix; `.env.example` ships `CHASECK_TEST-*` placeholders, i.e. sandbox keys. Unused knobs and a localhost-default webhook URL remain (INTEG-003).
14. **Socket.IO scaling:** `@socket.io/redis-adapter` is wired conditionally on `REDIS_URL` (`backend/src/socket.ts:299-318`) with graceful single-node fallback. Production is effectively single-instance (Render free plan), so nothing breaks today, but multi-instance deployment without Redis breaks room fan-out (INTEG-008/INFRA-003).
15. **Prisma pooling:** driver-adapter `pg.Pool` with `max: 4`, 60s connect / 30s idle / 45s query timeouts, keep-alive, transaction options 15s/30s. Correct for a single free-tier instance; values are hardcoded rather than env-tunable (INFRA-002).
16. **Backups:** none configured or documented (DEVOPS-016).
17. **Secret rotation:** no rotation process for JWT, Chapa, Cloudinary, Brevo, or Groq keys; `JWT_SECRET: generateValue: true` produces one immutable generated value for the service lifetime (DEVOPS-015).

Integration-audit answers are the INTEG block below (base-URL parity, contracts, Chapa, Cloudinary, Google OAuth, AI assistant, Socket.IO event-name parity).

---

## Findings

Severity scale: P0 (release blocker) / P1 (high) / P2 (medium) / P3 (low) / P4 (informational).

### DevOps

- **DEVOPS-001 — P0 — DevOps — Production deploys never apply database migrations**
  - Files: `render.yaml:15-16` (backend `buildCommand`/`startCommand`), `backend/package.json:8-11` (build/postinstall/prestart/start scripts).
  - Evidence: the backend deploy path is `npm install && npm run build` then `npm start`. `build` = `prisma generate && tsc`; `prestart` only recompiles TS when `dist/index.js` is missing. No step runs `prisma migrate deploy`, `prisma db push`, or any `prisma db execute` of `backend/prisma/migrations/**`. The migrations directory holds 10 migration folders including `20261215_enable_postgis_geospatial` (PostGIS extension, geospatial columns, GiST indexes), `20261218_add_farmer_posts_ratings_reporting`, `20261221_buyer_preferences_and_cart`, and `20261222_add_ai_assistant_and_rag` — applied only inside CI against the disposable service container (`.github/workflows/ci.yml:60-85`).
  - Impact: on a fresh production database the app boots, but every geospatial query, social/rating/report feature, cart/preferences feature, and AI/RAG feature fails at runtime with SQL "function/column does not exist" errors; schema drift accumulates silently between releases.
  - Fix (describe only): add a pre-start migration stage to the backend service — either a `preDeployCommand` that runs `npx prisma migrate deploy` plus the SQL migrations that Prisma's migrate engine does not own, or a dedicated one-off `job`/`worker` service in the blueprint that executes migrations before the web service deploys, with `DATABASE_URL` shared from the same secret source.

- **DEVOPS-002 — P1 — DevOps — Frontend start command hardcodes port 3000, ignoring the platform-injected `PORT`**
  - Files: `render.yaml:50` (`startCommand: npm start`), `frontend/package.json:8` (`"start": "next start --port 3000"`).
  - Evidence: Render injects a `PORT` env var that web services are expected to bind (default 10000). The frontend script pins `--port 3000`; the backend, by contrast, correctly uses `process.env.PORT || 5000` (`backend/src/index.ts:19`).
  - Impact: the deployed frontend listens on 3000 while Render's health check and router probe the injected port — the frontend service fails port detection/health checks and is unreachable even though the process runs.
  - Fix: run the Next server on the platform port (e.g. `next start -p ${PORT:-3000}` style start script or `next start --hostname 0.0.0.0` relying on `PORT`), and keep the backend's existing `process.env.PORT` behavior as the pattern.

- **DEVOPS-003 — P1 — DevOps — render.yaml env var matrix is missing every third-party integration variable the backend reads**
  - Files: `render.yaml:18-38` (backend envVars block) vs `.env.example` sections 4-12 and the backend env-usage sweep.
  - Evidence: the backend service defines only `NODE_VERSION`, `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `FRONTEND_URL`, `ALLOWED_ORIGINS`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`. Not defined anywhere in the blueprint: `BACKEND_URL`, `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `CHAPA_WEBHOOK_URL`, `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET` (or `CLOUDINARY_URL`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GROQ_API_KEY`, `AI_EMBEDDING_API_KEY` (+ AI embedding vars), `REDIS_URL` / `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, `GEEZ_SMS_TOKEN`, `ETHIO_TELECOM_SMS_API_KEY`, `ACCESS_TOKEN_EXPIRES_IN`, `REFRESH_TOKEN_DAYS`.
  - Impact: with the blueprint applied as-is, production rejects payments (`CHAPA_NOT_CONFIGURED`, HTTP 500 from `payment.service.ts`), throws `ServiceUnavailableError` on Cloudinary uploads during farmer/worker onboarding, returns 500 on Google sign-in (`auth.service.ts` `getGoogleClient` throws when `GOOGLE_CLIENT_ID` is absent), returns HTTP 503 `AI_NOT_CONFIGURED` for the assistant, sends mocked email/SMS reported as success, and derives the Chapa webhook URL from a `localhost` default.
  - Fix: extend the backend `envVars` block with `sync: false` entries for every secret above and sane `value` defaults for non-secrets (`CHAPA_BASE_URL`, `BACKEND_URL`, `NODE_ENV`-consistent TTLs), so operators see each required key in the Render dashboard instead of discovering absences at runtime.

- **DEVOPS-004 — P2 — DevOps — `JWT_EXPIRES_IN` is configured in render.yaml and documented, but the code never reads it**
  - Files: `render.yaml:27-28`; `.env.example:14`; `backend/src/services/auth.service.ts:10-12`.
  - Evidence: `ACCESS_TOKEN_EXPIRES_IN = process.env.ACCESS_TOKEN_EXPIRES_IN || "15m"` drives `jwt.sign` (line 76); no code reads `JWT_EXPIRES_IN`. The backend service sets `JWT_EXPIRES_IN=7d`, which is inert.
  - Impact: operators believe sessions last 7 days; access tokens actually expire after 15 minutes (with refresh-token rotation masking it until refresh fails), and attempts to tune TTLs via the documented variable do nothing.
  - Fix: either point the deployment and `.env.example` at `ACCESS_TOKEN_EXPIRES_IN` (+ document `REFRESH_TOKEN_DAYS`, `STANDARD_SESSION_HOURS`), or make the auth service read `JWT_EXPIRES_IN` as a fallback alias — one source of truth for token TTL configuration.

- **DEVOPS-005 — P2 — DevOps — CI does not run on the active development branch**
  - Files: `.github/workflows/ci.yml:5-7`.
  - Evidence: push triggers list `[ main, master, seed, fixonboarding, ci, security, deployment ]`; PR triggers target `[ main, master ]`. The audited working branch is `cards` (and recent feature history lives there), which is not in either list.
  - Impact: the largest, most recent changes (mobile Milestone 1/2 commits on `cards`) merge toward `main` with zero CI evidence — typecheck, tests, and builds regress silently until someone happens to open a `main`/`master` PR.
  - Fix: trigger CI on all pushes to protected long-lived branches plus `pull_request` targeting the real default branch, or use `branches-ignore` for experimental branches instead of an allow-list that rots.

- **DEVOPS-006 — P2 — DevOps — Mobile application has no CI coverage**
  - Files: `.github/workflows/ci.yml` (no mobile job anywhere), `mobile/package.json` (`test`, `lint` scripts exist).
  - Evidence: the workflow defines `backend-ci`, `frontend-ci`, and `security-audit` only. Mobile ships its own Node test runner (`npm test` runs six `.mjs` suites) and `expo lint`, neither executed in CI.
  - Impact: the Expo app — including driver POD, incidents, COD remittance, and freight parity code recently added — can break TypeScript compilation, lint, or behavior without any pipeline signal, while identical categories of checks gate web and backend.
  - Fix: add a `mobile-ci` job mirroring `frontend-ci` (checkout, Node 20, `npm ci` in `mobile/`, `npm run lint`, `npm test`, optionally `npx tsc --noEmit`), keeping it best-effort around Expo SDK installs.

- **DEVOPS-007 — P2 — DevOps — Backend CI executes only a subset of the available test suites**
  - Files: `.github/workflows/ci.yml:99,109,116`; `backend/package.json:12-33`.
  - Evidence: CI runs `npm test` (boundary, auth, location, delivery, onboarding, cloudinary, superadmin, routes-auth) plus `test:geospatial` and `test:social`. Never run in CI: `test:buyer`, `test:admin`, `test:messaging`, `test:guest`, `test:error`, `test:corridor`, `test:logistics`, `test:e2e:logistics`, `test:ai`, `test:google`. `docs/implementation/final-verification-report.md` claims 278 passing tests across suites that CI does not invoke.
  - Impact: a green check mark on a PR does not mean the buyer workflow, admin operations, messaging, guest browsing, error-handling, corridor batching, intercity logistics, e2e logistics, AI assistant, or Google OAuth suites passed — regressions in exactly those areas land undetected.
  - Fix: run the full script set in CI (or fold every suite into the aggregate `test` script) and delete the unused per-suite aliases, so local and pipeline definitions cannot diverge.

- **DEVOPS-008 — P2 — DevOps — CI database bootstrap diverges from the migration history it is supposed to validate**
  - Files: `.github/workflows/ci.yml:65-85`; `backend/prisma/migrations/` inventory; `backend/prisma.config.ts`.
  - Evidence: CI applies the schema with `npx prisma db push --accept-data-loss` (schema.prisma as source of truth) and then hand-applies SQL from only 4 migration folders via `prisma db execute`. The other migration folders — `20260424143605_complete_marketplace_schema`, `20261024_add_consent_based_geolocation`, `20261120_intercity_bulk_logistics`, `20261201_complete_intercity_logistics`, `20261203_governance_withdrawals_schema`, `20261204_remove_transport_provider_role` — are never executed anywhere. `prisma db push`/`db execute` also bypass the `_prisma_migrations` bookkeeping table, so `prisma migrate deploy` (the correct production path) has never been exercised.
  - Impact: migration SQL can rot (syntax drift against the live schema) without failing CI, and a later switch to `migrate deploy` can replay or skip migrations unpredictably because no baseline exists; the CI "green" signal does not certify the migration path production must use.
  - Fix: bootstrap CI from the migrations themselves (PostGIS enable, then `prisma migrate deploy` if the SQL set is made migrate-owned, or execute every migration folder in order), and reserve `db push --accept-data-loss` for scratch databases only.

- **DEVOPS-009 — P3 — DevOps — No CD pipeline, no staging environment, no deploy gating**
  - Files: `.github/workflows/ci.yml` (CI only), `render.yaml` (blueprint only).
  - Evidence: the workflow contains no deploy job, environment gates, or Render API deployment steps; there is no staging service definition in the blueprint and no documented promotion flow (checked `docs/` — production readiness doc is the master prompt copy; deployment-specific docs absent).
  - Impact: releases rely on Render auto-deploy from the default branch with no staged verification, no rollback drill, and no separation between a green merge and a customer-visible rollout.
  - Fix: add a deploy stage gated on the CI jobs (e.g. a Render deploy API trigger or Render's Git integration restricted to `main`) plus an optional staging blueprint/services, and document the promotion and rollback procedure.

- **DEVOPS-010 — P3 — DevOps — Logging is unstructured console output with no level control or request logging**
  - Files: `backend/src/index.ts` (startup/shutdown logs), `backend/src/middleware/errorHandler.ts:79-91` (`console.error`/`console.warn`), `backend/src/services/notification.service.ts` (mock email/SMS console banners), `backend/src/config/prisma.ts` (pool error warning). No Morgan/Winston/Pino dependency exists in any of the three `package.json` manifests.
  - Evidence: every log call is `console.*` with emoji-prefixed human text; there is no `LOG_LEVEL` handling, no JSON serialization for production, and no HTTP access logging.
  - Impact: stdout is the correct sink for Render, so logs are capturable, but they are not machine-parseable, cannot be filtered by severity, carry no request IDs or correlation fields, and there is no request-duration signal for latency triage.
  - Fix: introduce a small structured logger (JSON lines with level, timestamp, request id, route, status, duration), gate verbose levels behind `LOG_LEVEL`, and add request logging at the Express boundary — keeping stdout as the destination.

- **DEVOPS-011 — P3 — DevOps — No error tracking or APM; fatal errors are console-only**
  - Files: `backend/src/index.ts:13-18` (`uncaughtException`/`unhandledRejection` handlers log to `console.error` and keep running); dependency sweep shows no Sentry/OpenTelemetry in backend, frontend, or mobile manifests.
  - Evidence: the process-level handlers never exit and never report anywhere; the central error handler logs 5xx stack traces to console only; no client-side error capture exists.
  - Impact: production incidents surface only if someone reads Render's log stream; repeated silent failures (DB pool exhaustion, webhook signature failures, Groq timeouts) have no alerting, aggregation, or release-health attribution.
  - Fix: add an error-tracking SDK wired behind an env-gated DSN for backend, frontend, and mobile, capture uncaught/unhandled events through it, and alert on 5xx and payment/webhook failure rates.

- **DEVOPS-012 — P3 — DevOps — Health endpoint is a static liveness probe with no dependency checks**
  - Files: `backend/src/app.ts:148-150`; `render.yaml:17`.
  - Evidence: `GET /health` returns `{ status: 'ok', timestamp }` without touching Postgres, Redis/Upstash, or the reservation-cleanup timer; notably the server intentionally continues booting even when `prisma.$connect()` fails (`backend/src/index.ts:24-30`).
  - Impact: Render reports the service healthy during full database outages; deploys succeed and traffic routes to an instance that cannot serve any data-bearing endpoint, extending outage detection time.
  - Fix: keep `/health` cheap for liveness and add a readiness variant (or depth flag) that verifies a Prisma round-trip and cache ping within a short timeout, failing 503 when core dependencies are down, and point the blueprint health check at it.

- **DEVOPS-013 — P2 — DevOps — Email/SMS mocks report success in production when credentials are absent, and the email sender has a hardcoded personal fallback**
  - Files: `backend/src/services/notification.service.ts:28` (`BREVO_SENDER_EMAIL || 'tolefayiss@gmail.com'`), `:57-67` (missing Brevo key → mock banner + `{ success: true, mocked: true }` with no `NODE_ENV` guard), `:116-133` (identical SMS mock-success path when neither `GEEZ_SMS_TOKEN` nor `ETHIO_TELECOM_SMS_API_KEY` is set).
  - Evidence: the unconfigured branches return success-shaped results regardless of environment; the fallback sender is a personal Gmail address; callers therefore cannot distinguish delivered from undelivered notifications.
  - Impact: in production with missing Brevo/SMS env vars (the exact state DEVOPS-003 creates), OTP emails, order/payment notifications, and logistics alerts silently never send while the platform reports success — a support and trust incident (undelivered verification codes lock users out).
  - Fix: fail closed in production (throw or return `success:false` with a `NOT_CONFIGURED` code when `NODE_ENV=production` and keys are absent), surface `mocked` flags to callers/monitoring, and remove the personal-address fallback in favor of an explicit required env var.

- **DEVOPS-014 — P3 — DevOps — Seeder ships hardcoded default credentials and prints them on completion**
  - Files: `backend/src/scripts/seed.ts:22-33` (`ALLOW_PRODUCTION_SEED` guard exists — good), `:32-33` (`SEED_ADMIN_PASSWORD || 'Admin@AgriMarket2026!'`, `SEED_USER_PASSWORD || 'User@AgriMarket2026!'`), `:1264` (prints "Default Login Credentials (Change in Production)").
  - Impact: any bootstrap that forgets to set `SEED_ADMIN_PASSWORD`/`SEED_USER_PASSWORD` creates admin and user accounts with publicly-known passwords committed in the repository; the console banner also writes credentials into retained deployment logs.
  - Fix: require the seed password env vars (abort when unset in any environment targeted for retention), never echo secrets to stdout, and randomize one-time bootstrap admin passwords instead of defaulting them.

- **DEVOPS-015 — P3 — DevOps — No secret rotation process for JWT, payment, or media keys**
  - Files: `render.yaml:25-26` (`JWT_SECRET` with `generateValue: true`); `.env.example` secret placeholders; no rotation runbook anywhere in `docs/`.
  - Evidence: access and refresh tokens share one `JWT_SECRET` (`backend/src/services/auth.service.ts:73-76`, `requireAuth.getJwtSecret()`); rotation therefore invalidates every session at once; there is no dual-secret overlap window, no documented cadence or owner for JWT, Chapa (`CHASECK` live keys), Cloudinary API secret, Brevo key, or Groq key.
  - Impact: leaked or expiring keys force an all-users logout event or a rushed manual dashboard change with no procedure; payment key rotation has no sandbox-first rehearsal step.
  - Fix: document a rotation runbook (inventory of secrets, owners, cadence, sandbox validation first, and a JWT overlap strategy — e.g. accepting tokens signed by either current or previous secret during a transition window — leveraging the existing `tokenVersion` mechanism for forced revocation).

- **DEVOPS-016 — P3 — DevOps — No database backup or disaster-recovery strategy**
  - Files: repo-wide sweep — no backup jobs in `.github/workflows/ci.yml`, no backup cron/worker in `render.yaml`, no retention/restore documentation under `docs/` (production-data migrations with `DROP TABLE`/`DROP COLUMN` exist, making recovery capability material).
  - Impact: an accidental destructive migration, operator error, or provider incident loses all marketplace, order, payment, and location-history data with no restore path.
  - Fix: define and document managed Postgres backups (provider snapshots plus a scheduled logical dump job to object storage), retention windows, and a tested restore procedure; verify a restore before any destructive migration.

- **DEVOPS-017 — P4 — DevOps — Build/packaging and repository hygiene quirks**
  - Files: `backend/package.json:9` (`postinstall: prisma generate && tsc` duplicates the `build` step on every install, slowing Render builds), `:7` (`dev` uses the deprecated `--loader ts-node/esm` under Node 20), dependencies block carries `typescript` and all `@types/*` (`backend/package.json:34-52`) rather than devDependencies; `frontend/package.json:2` names the package `agrilink-direct` while every other artifact is branded AgriMarket; `.gitignore:62-64` ignores `docs/adr`, `docs/figures`, and `docs/location.md`, and `git ls-files` shows **0 tracked files** under `docs/adr` plus untracked audit reports in `docs/audits/` (including the prior `track-backend-security.md` / `track-backend-functional.md`).
  - Impact: slower, double-compiled installs; dependency bloat in production installs; a naming mismatch that confuses artifact/tooling identification; and architectural decision records plus audit evidence silently excluded from version control, so review trails and ADR history exist only on one workstation.
  - Fix: move compile-only steps out of `postinstall`, relocate typescript/@types to devDependencies, align the frontend package name, un-ignore and commit the ADR/audit doc trees (or relocate them to a tracked path), and commit audit outputs deliberately.

- **DEVOPS-018 — P3 — DevOps — Security-header hygiene gaps at the platform boundary**
  - Files: `backend/src/app.ts:91-108` (CSP construction), `:33` (`trust proxy` — correct for Render), `:36-77` (CORS origin callback); `backend/src/socket.ts:28-60` (mirrored Socket.IO origin policy).
  - Evidence: production CSP sets `connect-src ... https: wss:` and `default-src ... https:`, i.e. any secure origin is an allowed connect/default source; CORS/Socket.IO accept any hostname where `incomingHost.endsWith('.' + configuredHost)`; no `Strict-Transport-Security` header is set.
  - Impact: the CSP provides little practical restriction for an API surface, a sibling subdomain takeover under the configured frontend host would be auto-allowed by CORS, and browsers are not instructed to pin HTTPS.
  - Fix: enumerate concrete connect sources (backend origin, tile/routing providers) instead of scheme wildcards, replace suffix matching with an explicit subdomain allow-list where needed, and add HSTS with a sensible `max-age` now that TLS terminates at the platform edge. (Deep CORS/auth abuse vectors are owned by the backend security track; this finding covers the deployment-boundary header posture.)

- **DEVOPS-019 — P3 — DevOps — Environment template documents dead variables and hides live ones**
  - Files: `.env.example:14,41,45` (`JWT_EXPIRES_IN`, `CHAPA_MODE`, `CHAPA_ENCRYPTION_KEY` are read by no backend code) versus the code-sweep showing 18 process-env reads absent from any template, including operationally significant `ACCESS_TOKEN_EXPIRES_IN`, `REFRESH_TOKEN_DAYS`, `STANDARD_SESSION_HOURS`, `GOOGLE_REDIRECT_URI`, `SEED_ADMIN_PASSWORD`, `ALLOW_PRODUCTION_SEED`, `PRISMA_LOG_QUERIES`, `RESERVATION_CLEANUP_INTERVAL_MS`, `QUOTATION_SIGNING_SECRET`, `GEOCODING_PROVIDER/API_URL`, `REVERSE_GEOCODING_API_URL`, `GROQ_TEMPERATURE`, `LOCATION_NEARBY_CACHE_TTL_SECONDS`, `CLOUDINARY_URL`, `DEV_BYPASS_SECRET`/`ENABLE_DEV_ADMIN_BYPASS`.
  - Impact: operators configuring a new environment from the template set the wrong TTL knob (DEVOPS-004), leave sandbox-mode variables that do nothing, miss seed-password overrides (DEVOPS-014), and cannot discover tuning flags without reading source.
  - Fix: reconcile the template with the code sweep — remove or annotate unused variables, add every live read with its default and purpose — and keep the reconciled list as the checklist referenced by render.yaml env entries (DEVOPS-003).

### Infrastructure & Scalability

- **INFRA-001 — P1 — Scalability/DevOps — Production cache and Socket.IO pub/sub are not provisioned**
  - Files: `backend/src/config/redis.ts` (hybrid Upstash REST + memory cache, whole module), `backend/src/socket.ts:299-318` (Redis adapter activates only when `REDIS_URL` is set), `render.yaml:18-38` (no `REDIS_URL` or Upstash variables).
  - Evidence: with no Redis env vars in the deployment, all cache reads/writes (including distributed throttle-adjacent caches) resolve against the bounded in-process memory store, and Socket.IO runs the default single-node adapter; both paths degrade gracefully by design.
  - Impact: today's single free-tier instance works, but the deployment silently pins itself to single-node semantics: any later scale-out (Render horizontal scaling or a second instance) yields per-instance caches and dropped cross-instance room fan-out with no error, just missing real-time updates and stale cache entries.
  - Fix: provision a Redis (or Upstash REST pair) resource and set `REDIS_URL`/Upstash vars in the backend env block, so the already-implemented adapter and cache path become active; keep the memory fallback strictly for local development.

- **INFRA-002 — P3 — Scalability — Prisma/pg pool sizing and timeouts are hardcoded**
  - Files: `backend/src/config/prisma.ts:7-14` (`max: 4`, `connectionTimeoutMillis: 60000`, `idleTimeoutMillis: 30000`, `query_timeout: 45000`, `keepAlive`, `allowExitOnIdle`), `:16-21` (transaction `maxWait` 15s / `timeout` 30s).
  - Evidence: correct, conservative sizing for one small instance (the pool error handler logs and continues), but none of the values read environment variables, unlike every other module in `backend/src/config/`.
  - Impact: moving to a larger plan, multiple instances, or a connection-limited managed Postgres requires a code change rather than configuration; long `query_timeout` (45s) can also hold pool slots during slow geospatial queries under load.
  - Fix: derive pool size and timeouts from env vars with the current numbers as defaults (e.g. `DATABASE_POOL_MAX`, `DB_QUERY_TIMEOUT_MS`), and document them alongside `DATABASE_URL` so deployments can tune without a rebuild.

- **INFRA-003 — P3 — Scalability — Rate limiting and caches are per-process, so protection weakens with instance count**
  - Files: `backend/src/middleware/rateLimiter.ts:9-70` (in-memory `Map` limiter with periodic cleanup and key caps; all eleven exported limiters share this store), `backend/src/config/redis.ts` (memory fallback mirrors the same per-process semantics).
  - Evidence: limits are counted per process (IP-keyed for auth/payment/API limiters, user-keyed for post/rating/report/AI limiters); no limiter consults the Redis cache service that already exists.
  - Impact: at N instances an attacker's effective budget multiplies by N for brute-force, OTP, payment, and AI endpoints — precisely the abuse surfaces the limiters exist to cap — while the Socket.IO Redis adapter signals that multi-instance deployment is an intended future state.
  - Fix: back the shared limiters with the existing cache service (Upstash/Redis counter with TTL) once INFRA-001 provisions it, retaining the in-memory limiter only for local/test runs.

- **INFRA-004 — P4 — DevOps — Free-tier, single-region deployment characteristics affect real-time features**
  - Files: `render.yaml:13,47` (`plan: free` for both services), `:14,48` (`region: frankfurt`).
  - Evidence: free Render web services sleep when idle and run one instance; the region is Frankfurt while the target market is Ethiopia; mobile enforces a 20-second request timeout (`mobile/src/services/api.ts` `DEFAULT_TIMEOUT_MS`) and both clients rely on Socket.IO reconnection (`frontend/src/hooks/useLiveTracking.ts`, `mobile/src/services/socketClient.ts`).
  - Impact: cold-start latency after idle periods can exceed mobile timeouts for the first request, live delivery tracking sessions drop and must reconnect, and Frankfurt routing adds round-trip time for Ethiopian users on every API and websocket message.
  - Fix: document the free-tier sleep behavior as a launch constraint, plan an upgrade to a paid always-on instance before public launch, and evaluate a region closer to the user base where the platform offers one.

- **INFRA-005 — P3 — DevOps — Blueprint declares no database resource and no PostGIS bootstrap for production**
  - Files: `render.yaml:5-59` (services list contains only the two web services; `DATABASE_URL` at line 24 is `sync: false`), `backend/prisma/migrations/20261215_enable_postgis_geospatial/migration.sql` (extension + geometry columns + GiST indexes), `.github/workflows/ci.yml:60` (PostGIS enabled only on the CI container).
  - Evidence: the production database is expected to exist externally and be wired manually; nothing in the deployment path enables the PostGIS extension or applies the geospatial objects that location discovery and live tracking query.
  - Impact: alongside DEVOPS-001, a newly provisioned production database lacks PostGIS entirely, so proximity search and live tracking fail even if relational migrations were somehow applied; there is also no blueprint-level visibility that the data tier exists, its plan, or its backups.
  - Fix: declare the managed Postgres resource in the blueprint (with a PostGIS-capable image/plan) or document the exact provisioning steps including `CREATE EXTENSION postgis`, share its connection string into the backend service, and fold extension enablement into the pre-deploy migration stage from DEVOPS-001.

### Integration

- **INTEG-001 — P2 — Integration — Backend origin is hardcoded twice across clients instead of having one shared source of truth**
  - Files: `frontend/src/lib/apiConfig.ts:11` (`DEFAULT_PRODUCTION_API_URL = 'https://agricultural-marketplace-hthx.onrender.com'`) plus the resolver logic at `:13-45`; `mobile/src/services/api.ts:6-7,36` (same constant duplicated, `EXPO_PUBLIC_API_URL` resolution, dev default `10.0.2.2:5000`); backend counterpart `backend/src/index.ts:19-31` (serves whatever origin the platform assigns).
  - Evidence: both clients resolve their base URL from an optional env override (`NEXT_PUBLIC_API_URL` / `EXPO_PUBLIC_API_URL`) and fall back to the same hardcoded Render URL; the frontend additionally self-heals hosted runs away from stale `localhost` values. All current paths agree, so no live mismatch exists today.
  - Impact: any backend domain change (custom domain, provider migration) must be edited in two source files and re-shipped in a new mobile binary — release builds without `EXPO_PUBLIC_API_URL` baked in permanently target the old hardcoded URL; a stale env value can also silently split web and mobile traffic between two backends.
  - Fix: keep the hardcoded URL strictly as a last-resort constant defined once per platform but sourced from build-time env in release pipelines (EAS `EXPO_PUBLIC_API_URL`, Next `NEXT_PUBLIC_API_URL` mandatory in production builds), and add a startup/config check that fails loudly when a production client build lacks the override.

- **INTEG-002 — P3 — Integration — No shared API contract artifact; client and server types are maintained by hand**
  - Files: repo-wide sweep found no OpenAPI/Swagger/JSON-schema artifact; contract knowledge lives in `backend/src/routes/*.ts` handlers versus duplicated client typings such as `frontend/src/lib/*Api.ts`, `frontend/src/types.ts`, and `mobile/src/types` consumed by `mobile/src/services/*Api.ts`.
  - Evidence: each client module re-declares request/response shapes (e.g. tracking snapshot/status event interfaces in `mobile/src/services/socketClient.ts` mirror `backend/src/socket.ts` payloads), and the only "contract" documentation is narrative guides under `docs/`.
  - Impact: backend response changes surface as runtime `undefined` handling on web/mobile rather than compile-time errors; the Socket.IO payload drift risk is real even though names currently match (INTEG-007).
  - Fix: generate or author a typed contract (OpenAPI for REST, a shared event/payload type module for Socket.IO) consumed by backend and both clients in CI, so contract drift fails the pipeline instead of production.

- **INTEG-003 — P2 — Integration — Chapa integration is functionally correct but carries dead configuration and a localhost-default webhook URL**
  - Files: `backend/src/services/payment.service.ts:19-22` (`CHAPA_PUBLIC_KEY` read but never used afterward; `BACKEND_URL` defaults to `http://localhost:5000`), `:25-30` (`getChapaWebhookUrl` prefers `CHAPA_WEBHOOK_URL`, else `${BACKEND_URL}/api/payment/chapa/webhook`), `:150-260` (live initialize path gated on `CHASECK`-prefixed secret with production fail-closed behavior and sandbox simulation otherwise), `:263-310` (timing-safe HMAC webhook verification accepting webhook secret or secret key), `:349-430` (server-side verify with currency and under-payment checks), `backend/src/routes/payment.routes.ts:14-29` plus `backend/src/app.ts` webhook aliases; `backend/src/controllers/payment.controller.ts:56-94` (raw-body HMAC then gateway re-verification) and `:190-206` (simulation endpoint refuses production).
  - Evidence: API version is the documented Chapa v1 (`/transaction/initialize`, `/transaction/verify/{tx_ref}`) with bearer secret auth; error handling is complete on both the initialization and verification paths, including idempotent finalization and reservation release on failure. Remaining defects: `CHAPA_PUBLIC_KEY`, `CHAPA_MODE`, and `CHAPA_ENCRYPTION_KEY` are documented/loaded but used nowhere; the webhook URL falls back to `localhost:5000` whenever `BACKEND_URL`/`CHAPA_WEBHOOK_URL` are unset — exactly the production state DEVOPS-003 describes.
  - Impact: callbacks sent to Chapa during checkout registration point at localhost, so production payment completion depends entirely on the buyer's return-trip verify call rather than the webhook; operators also believe `CHAPA_MODE=test` toggles sandbox when the actual switch is the key prefix, and set a public key/encryption key that influence nothing.
  - Fix: compute the webhook URL from a production-required `BACKEND_URL`/`CHAPA_WEBHOOK_URL` (fail closed when neither resolves to HTTPS in production), delete or actually consume the dead `CHAPA_PUBLIC_KEY`/`CHAPA_MODE`/`CHAPA_ENCRYPTION_KEY` variables, and document that sandbox-vs-live is determined by the `CHASECK_TEST`/live key prefix.

- **INTEG-004 — P2 — Integration — Cloudinary integration is complete and correctly server-signed; production credentials are the only gap**
  - Files: `backend/src/config/cloudinary.ts` (credential resolution from discrete vars or `CLOUDINARY_URL`, `secure: true`, re-configurable at runtime), `backend/src/services/cloudinary.service.ts` (magic-byte MIME sniffing, size caps, in-memory fallback for CI/dev only, production `ServiceUnavailableError` on unconfigured or failed upload, best-effort asset replacement/deletion, signed time-limited private download URLs).
  - Evidence: uploads are performed server-side with the API secret via `uploader.upload_stream`; no unsigned upload preset or client-side signing exposure exists (client presets are therefore not a configuration surface at all, which is the safe design); signed delivery URLs are generated for sensitive onboarding documents.
  - Impact: with `render.yaml` missing every Cloudinary variable (DEVOPS-003), production farmer/worker onboarding document uploads fail with `CLOUDINARY_NOT_CONFIGURED`/upload-failed service errors — the integration is sound but unusable in the deployed environment.
  - Fix: add the Cloudinary credential trio (or `CLOUDINARY_URL`) to the backend deployment env block and keep the existing production fail-closed guards as the misconfiguration tripwire.

- **INTEG-005 — P2 — Integration — Google OAuth flow is complete on both web and mobile, but backend credentials are absent from the deployment definition and one redirect knob is undocumented**
  - Files: `backend/src/services/auth.service.ts:1166-1290` (`getGoogleClient` throws 500 without `GOOGLE_CLIENT_ID`; ID-token verification with audience, issuer allow-list, payload checks; authorization-code exchange trying `GOOGLE_REDIRECT_URI`, the `FRONTEND_URL`-derived callback, `postmessage`, and localhost candidates), `backend/src/routes/auth.routes.ts:59-62` (`POST /google`, `POST /google/link`, and the mobile `GET /google/mobile-callback` redirect hop), `.env.example` (documents `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` but not `GOOGLE_REDIRECT_URI`), `mobile/.env.example` (documents the mobile redirect contract and requires the same web client ID), frontend env usage sweep (`NEXT_PUBLIC_GOOGLE_CLIENT_ID` consumed).
  - Evidence: the flow verifies tokens server-side, supports GIS popup codes via `postmessage`, standard redirects via the frontend callback, and the backend-bounce mobile deep-link path; the mobile callback route the docs promise exists in the router.
  - Impact: as deployed per the blueprint (no backend `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`), every Google sign-in/link attempt returns HTTP 500 "not configured"; additionally the undocumented `GOOGLE_REDIRECT_URI` means redirect mismatches are debugged by reading source rather than configuration.
  - Fix: add backend Google credentials to the deployment env block, document `GOOGLE_REDIRECT_URI` in `.env.example` alongside the client ID/secret, and register the production frontend callback plus backend `mobile-callback` URL in the Google console as part of the release checklist.

- **INTEG-006 — P2 — Integration — AI assistant is a real Groq integration with graceful degradation; production simply lacks the key, and RAG quality degrades silently**
  - Files: `backend/src/services/ai/groq-client.ts:70-79` (throws `AiServiceUnavailableError` `AI_NOT_CONFIGURED` 503 without `GROQ_API_KEY`), remainder of the module (SDK-backed chat completion/streaming with retry/backoff, timeout and rate-limit normalization, test adapter override), `backend/src/config/ai.ts` (embedding provider silently downgrades to `local_hybrid` when `AI_EMBEDDING_API_KEY` is missing; bounded parsing of all GROQ_/AI_ vars), `backend/src/routes/chatbot.routes.ts:25-44` (status/suggestions/message/stream plus conversation and admin knowledge routes with dedicated AI rate limiters), `.env.example` section 12, `render.yaml` env block (no Groq or embedding keys).
  - Evidence: this is a complete integration, not a mock — mocked behavior exists only as the unconfigured 503 path and local-hybrid embeddings, both explicitly surfaced to clients; tool orchestration, conversation persistence, and knowledge ingestion modules exist under `backend/src/services/chatbot*`/`ai`/`knowledge`.
  - Impact: deployed production answers every assistant request with HTTP 503, and when a Groq key is added without an embedding key the pgvector RAG silently runs on local hybrid embeddings (lower retrieval quality) with no deployment-level signal of the downgrade.
  - Fix: set `GROQ_API_KEY` (and the chosen embedding provider key) in the backend deployment env block, and have the `/api/chatbot/status` readiness payload — already consumed by clients — report provider/embedding configuration so degradation is observable.

- **INTEG-007 — P4 — Integration — Socket.IO event names and auth transport are consistent across backend, web, and mobile (no defect)**
  - Files: `backend/src/socket.ts` (server emits/consumes `tracking:join`, `tracking:leave`, `tracking:snapshot`, `tracking:location`, `tracking:status`, `tracking:stopped`, `worker:location`, `tracking:batch`, `admin:fleet:join/leave`, emits `admin:fleet:location/status`); `frontend/src/hooks/useLiveTracking.ts:128,152,167,193,207,371`; `mobile/src/services/socketClient.ts:137,214,237,258-272`.
  - Evidence: every client-side event string matches a server handler/emitter one-to-one; both clients authenticate via the `auth.token` handshake consumed by `extractTokenFromSocket`, and the mobile client additionally performs token-refresh-driven socket reconnection.
  - Impact: none — recorded to close the audit question with evidence; payload typing drift remains a latent risk tracked by INTEG-002.
  - Fix: none required; guard the names with the shared contract artifact proposed in INTEG-002 so future renames fail CI.

- **INTEG-008 — P3 — Integration/Scalability — Socket.IO horizontal scaling depends on a Redis adapter that production does not enable**
  - Files: `backend/src/socket.ts:299-318` (conditional `@socket.io/redis-adapter` wiring with connect/error handling and single-node fallback warning), `:383-431` (room fan-out to per-job/shipment/order/admin rooms), `render.yaml` env block (no `REDIS_URL`).
  - Evidence: room-based delivery tracking and admin fleet streams route through the default in-memory adapter today; the adapter path is fully implemented and tested-looking but dormant.
  - Impact: any future second backend instance (added for capacity or zero-downtime deploys) splits rooms across processes: buyers following a delivery stop receiving `tracking:location` updates whenever the emitting worker's telemetry lands on the other instance, with no error anywhere.
  - Fix: provision Redis per INFRA-001 before any multi-instance change, and add a startup log/health signal distinguishing `socket_adapter=redis` from `single_node` so the deployment mode is explicit.

- **INTEG-009 — P3 — Integration — Transactional email and SMS providers are correctly integrated but cannot be trusted in the deployed configuration**
  - Files: `backend/src/services/notification.service.ts:52-105` (Brevo REST v3 `/smtp/email` with api-key header, sender identity, 2-attempt retry with backoff, error logging), `:107-133+` (Geez SMS / Ethio Telecom dispatch with phone normalization and mock fallback), `.env.example` section 4, `render.yaml:35-38` (Brevo trio present as `sync: false`; SMS tokens absent).
  - Evidence: the Brevo call shape matches the v3 API; the failure modes are the mock-success path and personal fallback sender already filed as DEVOPS-013, plus SMS provider variables missing from the deployment definition.
  - Impact: OTP and transactional email can work only after the operator supplies the Brevo key in the Render dashboard; SMS OTP delivery is guaranteed to be mocked in production because neither SMS token is defined anywhere in the blueprint — account verification for phone-first Ethiopian users silently never sends.
  - Fix: supply the SMS provider tokens in the backend env block, fail closed in production when notification channels are unconfigured (cross-reference DEVOPS-013), and monitor the `mocked` flag as a deployment health signal.

---

## Verified-positive controls (for the record)

- Webhook integrity: raw-body capture for HMAC (`backend/src/app.ts` JSON `verify` hook), timing-safe signature comparison, and server-side gateway re-verification before any payment state transition (`payment.service.ts`, `payment.controller.ts`).
- Production fail-closed gates exist for Chapa initialization/verification, payment simulation, Cloudinary uploads, JWT secret strength (`backend/src/middleware/requireAuth.ts:5-12` rejects weak/default secrets in production), seeding (`ALLOW_PRODUCTION_SEED` guard in `seed.ts`), and AI availability (503, never fake answers).
- Graceful shutdown is implemented (`SIGTERM`/`SIGINT` → socket close, server close, Prisma disconnect) and the reservation-release interval timer is `unref()`'d — Render deploys/restarts drain cleanly.
- Secrets hygiene: no real secrets in `.env.example` or `mobile/.env.example`; `mobile/.env` and root `.env` exist locally but are untracked; the workflow pulls Cloudinary values from GitHub Secrets.
- `app.set('trust proxy', 1)` is present, so IP-based rate limiting works behind Render's proxy.
- Backend start binds the platform-provided `PORT` and tolerates DB absence at boot without crashing (resilient, though see DEVOPS-012 on health depth).

Finding count: 32 (DEVOPS-001…019 = 19, INFRA-001…005 = 5, INTEG-001…009 = 9). Cross-track overlaps (webhook authorization depth, CORS abuse vectors, seed credentials) are intentionally referenced rather than re-filed; the backend security track owns them.

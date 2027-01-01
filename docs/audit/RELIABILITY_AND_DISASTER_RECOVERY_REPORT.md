# AgriMarket Reliability, System Failure & Disaster Recovery Audit

**Audit Date:** 2027-01-01  
**Operational Profile:** Ethiopian Direct Agricultural Marketplace (Chapa Payments, Real-Time Courier Tracking, Multi-Farmer Orders, Intercity Bulk Freight)

---

## 1. Failure Mode & Recovery Simulation Matrix

Because destructive fault injection against production/Neon was strictly prohibited, each scenario below was verified directly through code-path, transaction-boundary, shutdown-hook, and offline-queue inspection.

| # | Scenario | Observed Behavior & Code Reference | Verdict | Gap / Required Action |
|---|---|---|---|---|
| 1 | **Backend process crashes / `SIGTERM` restart** | [`index.ts:62-84`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/index.ts#L62-L84) handles `SIGTERM`/`SIGINT`, clears interval timer, closes Socket.IO (`shutdownSocketServer`), drains HTTP connections, disconnects Prisma with 10s forced exit timer (`unref()`). `uncaughtException`/`unhandledRejection` log safely without immediate exit. | **Mostly Safe** | Process stays alive on unhandled exception (could continue in corrupted memory state); prefer logging then controlled graceful exit with process supervisor restart (`Render`). |
| 2 | **Unexpected server power loss mid-checkout** | Checkout order + `reserveStock()` wrap cleanly in atomic `prisma.$transaction` ([`buyer.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts), [`inventory.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/inventory.service.ts#L40)). On power loss prior to commit, Postgres rolls back automatically; committed unpaid reservations expire cleanly via `releaseExpiredReservations()` after 30 min. | **Safe (Creation)** / **Broken on Late Webhook (`AUD-P0-003`)** | Fix `AUD-P0-003` so late webhooks cannot resurrect expired/cancelled orders into oversold states. |
| 3 | **Database connection drop / restart** | `pg.Pool` (`connectionTimeoutMillis: 25000`, `statement_timeout: 25000`) handles errors without crashing process (`prisma.ts:29`); `translateDatabaseError` maps `P1001`/`P1008`/`P2024` to user-safe `503 DATABASE_UNAVAILABLE`; `/health/ready` (`app.ts:223`) reports `503 degraded`. | **Strong** | Increase `PRISMA_POOL_MAX` default (`3` -> `8+`); ensure startup DB warning doesn't suppress alerts if DB stays disconnected on initial boot (`dbConnected` stays `false` permanently for `reservationTimer` in [`index.ts:23-42`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/index.ts#L23-L42)!!). **Found Bug:** if DB fails initial boot check (`dbConnected = false`) and recovers 10s later, `reservationTimer` (`if (!dbConnected) return;`) **never runs for the lifetime of the process**! |
| 4 | **Redis / Upstash outage** | [`redis.ts:38-115`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/redis.ts#L38-L115) enforces 1500ms timeout + 30s failure cooldown and gracefully falls back to bounded in-memory TTL store (`MAX_MEMORY_ENTRIES = 5000`). Rate limiter catches errors and fails open to local counters. | **Resilient (Single Node)** | Multi-node rate limit accuracy degrades during Redis blip; replace two-step `INCR`+`PEXPIRE` with atomic Lua/pipeline. |
| 5 | **Chapa payment gateway outage** | Fails closed (`502 CHAPA_UNREACHABLE`) in production (`payment.service.ts:413`); saved unpaid orders remain retryable from "My Orders" via existing idempotency protections (`AUD-P1-004b` caveat on cancelled parent retry!). | **Resilient** | Fix parent-child retry (`AUD-P1-004b`). |
| 6 | **Brevo Email / Geez SMS outage** | Fails closed in production with safe structured logs; non-blocking delivery for logistics alerts (`notification.service.ts`). | **Resilient** (no durable dead-letter/retry queue) | OTP failures return user-friendly guidance; add retry queue (`BullMQ`/DB outbox) for critical post-payment SMS/email alerts. |
| 7 | **Mobile closes during Chapa payment** | Order is persisted before external Chapa URL opens ([`checkout.tsx:180-210`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/app/(buyer)/checkout.tsx#L180-L210)). Re-opening `orders.tsx` triggers `useFocusEffect` reload, deep-link `tx_ref` verification, and manual "Verify Payment Status" button; backend webhook independently confirms if user never returns. | **Strong** | Wait until `AUD-P0-003` & `AUD-P1-008` are fixed so returning/late webhooks never drop or oversell. |
| 8 | **Mobile driver loses connectivity mid-delivery** | Web (`offlineQueue.ts`) & Mobile (`locationQueue.ts` + `offlineActionQueue.ts`) persist GPS fixes (`<=200` fixes) and delivery actions (`<=100` items per userId) to `AsyncStorage`/`localStorage`, auto-flushing chronologically on reconnect (`NetInfo`). | **Strong Client UX** / **Partial Backend Gap (`AUD-P2-003`)** | Backend ignores `X-Idempotency-Key` on delivery/incident routes (`INCIDENT_REPORT` duplicate risk on flaky timeout). |
| 9 | **Duplicate Chapa webhooks** | Protected by `prisma.$transaction` conditional claim `Payment.updateMany({ where: { id, status: { not: 'COMPLETED' } } })` + idempotent ledger keys (`sale:...`, `refund:...`). | **Strong for Duplicate Success** / **Broken After Expiry (`AUD-P0-003`)** | Add `status: { not: 'CANCELLED' }` guard + strict `stockQuantity >= qty` commit check. |
| 10 | **0 drivers online at dispatch time** | `dispatchOrder()` (`dispatch.service.ts`) creates `DeliveryJob(BROADCASTING)` with `0` offers and returns cleanly. | **Stuck State Gap (`AUD-P2-003`)** | **Zero background scheduler** retries `BROADCASTING` local jobs when new couriers go `ONLINE`. |

---

## 2. Database Backup, Restore & Disaster Recovery Gaps (`[AUD-P1-007]`)

### 2.1 Critical Discrepancy: Fake Backup Snapshot Endpoint vs Documentation
- **Runbook vs Implementation:** [`docs/ops/backup-and-restore.md`](file:///d:/Final_Project/Agriculture_marketplace/docs/ops/backup-and-restore.md) documents automated Neon WAL Point-in-Time Recovery (PITR) + scheduled `pg_dump` + quarterly restore drills. However, **zero automated `pg_dump` cron job exists in `.github/workflows/`**, and no restore drill evidence exists.
- **Fake Application Endpoint:** [`superadmin.service.ts:1245-1318`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1245-L1318) exposes `POST /api/superadmin/backup/snapshot`, which executes row `.count()` across 7 tables and writes an `AuditLog` (`entityType: 'DatabaseBackup'`) **without dumping or exporting a single byte of data**, yet `getDatabaseHealth()` flips `backupStatus` to `'ACTIVE'`! While [`frontend/src/app/dashboard/superadmin/backup/page.tsx:80`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/superadmin/backup/page.tsx#L80) added a warning banner acknowledging this does not create a restorable dump, **the backend API itself misleads telemetry/operators**.

### 2.2 RPO / RTO Assessment (Current Unverified State)
- **Current RPO / RTO:** **Unverified (High Risk)**. Dependent entirely on Neon plan PITR limits (unverified via Neon API) with no off-provider encrypted SQL dump archive or automated restore check.
- **Target Pre-Launch DR Standard:**
  1. Remove fake snapshot persistence or bind `POST /api/superadmin/backup/snapshot` to real Neon branch/snapshot API or CI/worker `pg_dump` encrypted upload (S3/R2).
  2. Configure GitHub Actions nightly cron or dedicated backup runner executing encrypted `pg_dump --format=custom` + PostGIS verification, retaining >=30 days outside Neon.
  3. Execute & document an end-to-end `pg_restore` drill verifying full `users`, `orders`, `payments`, `financial_ledger_entries`, `onboarding_documents`, and PostGIS `ST_DWithin` restoration (Target **RPO <= 15m via WAL / <= 24h via logical dump; RTO <= 2h**).

---

## 3. Observability, Health Probes & Alerting Assessment
- **Implemented:** Structured JSON logger with field redaction (`logger.ts`), `X-Request-Id` correlation headers, `/health` liveness, `/health/ready` readiness probing PostgreSQL latency, Upstash ping, Socket.IO client count/adapter mode, and email/SMS env availability (`app.ts:220-265`), plus immutable `AuditLog` recording privileged actions & admin KYC document views.
- **Missing Before Commercial Launch:**
  1. External error aggregation & APM (e.g., Sentry / OpenTelemetry) — currently logs go only to Render stdout.
  2. External uptime monitoring & pager alerting on `/health/ready` non-200, spike in `http_server_error` (5xx), Chapa webhook 4xx/5xx failures, or `BROADCASTING` delivery aging >10 min.
  3. Fix [`index.ts:23-42`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/index.ts#L23-L42) so `reservationTimer` does not permanently disable itself if `prisma.$connect()` fails transiently on cold start!

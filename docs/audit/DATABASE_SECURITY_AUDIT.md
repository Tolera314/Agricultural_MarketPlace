# AgriMarket Database Security & PostgreSQL Audit

**Audit Date:** 2027-01-01  
**ORM / Driver:** Prisma `^7.8.0` + `@prisma/adapter-pg` + `pg` `^8.20.0`  
**Schema:** [`backend/prisma/schema.prisma`](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/schema.prisma) (62 Models, 43 Enums, 121 `Decimal` fields, 123 `@@index`, 38 Unique Constraints)  
**Target Engine:** PostgreSQL 16+ with `PostGIS 3.x` & optional `pgvector`

---

## 1. Schema Architecture, Integrity Constraints & Migrations

### 1.1 Data Types, Foreign Keys & Domain Constraints
- **Financial Precision**: All prices, order totals, commissions, settlements, withdrawal amounts, and ledger credits/debits use `Decimal(14,4)` (or `Decimal` with strict scale) rather than floating-point numbers.
- **Database-Enforced Check & Enum Constraints**:
  - `20261224_phase1_integrity_constraints`: Deduplicated legacy `gatewayReference` and composite `reviews` before creating partial unique index `payments_gatewayReference_key` (`WHERE "gatewayReference" IS NOT NULL`) and `reviews_reviewerId_orderId_targetUserId_targetRole_key`.
  - `20261224_phase2_db_constraints`: Added FK `cash_reconciliations_jobId_fkey`, converted 6 legacy free-text columns (`support_tickets`, `farmer_withdrawals`, `shipment_pickups`, `shipment_incidents`, `transport_settlements`, `delivery_confirmations`) to PostgreSQL enum types, locked `Review.targetRole` `NOT NULL`, and added `CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL)` on `users`.
  - `20261226_phase5_indexes_and_constraints`: Added idempotent `CHECK` constraints guaranteeing `"stockQuantity" >= 0`, `"reservedQuantity" >= 0`, `"totalCargoWeightKg" >= 0`, `"totalCargoVolumeM3" >= 0`, and `"activeJobCount" >= 0`.
  - `20261226_phase6_ledger_withdrawals_child_orders`: Added parent/child order self-FK (`parentOrderId` `ON DELETE CASCADE`), `FarmerWithdrawal.amount > 0`, and immutable `financial_ledger_entries` with unique `idempotencyKey` and `amount > 0`.

### 1.2 Migration Pipeline Drift & Gaps (`[AUD-P1-009]`)
- **Finding**: [`backend/scripts/predeploy-db.mjs`](file:///d:/Final_Project/Agriculture_marketplace/backend/scripts/predeploy-db.mjs) enforces fail-closed `npx prisma db push` (omitting `--accept-data-loss`) followed by only **14 manually enumerated** post-`20261215` migration SQL files out of **22 total directories** in [`backend/prisma/migrations/`](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/migrations/).
- **Risk**: `prisma db push` in production bypasses `_prisma_migrations` history tracking used by `prisma migrate deploy`, risking drift across environments and zero native rollback tracking when manual column alters are introduced.
- **Recommendation**: Baseline/reconcile `_prisma_migrations` cleanly and transition `predeploy` from `db push` to `prisma migrate deploy` + verified PostGIS/extension bootstrap script.

---

## 2. PostgreSQL Row-Level Security (RLS) Evaluation

- **Current Status (Observed Across Repo)**: **0 matches** for `ROW LEVEL SECURITY`, `CREATE POLICY`, or `BYPASSRLS` in any `.sql` or `.ts` file under `backend/`. **PostgreSQL RLS is NOT implemented.**
- **Architectural Analysis with Prisma v7 + Neon Pooler**:
  1. Prisma connects via a single `DATABASE_URL` pool using the database owner/application role, which in Neon defaults to a privileged role possessing table ownership (bypassing RLS unless `FORCE ROW LEVEL SECURITY` and a restricted `NOINHERIT NOBYPASSRLS` role are configured).
  2. Furthermore, PgBouncer/Neon transaction pooling (`-pooler`) invalidates persistent session variables (`SET app.current_user_id`) across queries unless wrapped inside explicit transactions using `SET LOCAL app.current_user_id = ...`.
  3. **Verdict**: Blindly enabling RLS with the current privileged pool role would create security theater while breaking background workers, webhooks, and public catalog reads. The appropriate strategy for AgriMarket is:
     - **Immediate**: Retain strict application-layer authorization (`requireAuth`, `requireRole`, `OnboardingDocument` user ownership, service-layer `where: { buyerId }` / `farmerId` / `workerId`) AND revoke superuser/DDL privileges from the runtime app DB role (`agrimarket_app_rw`) separate from the migration role (`agrimarket_migrator`).
     - **Optional Defense-in-Depth (Phase 2/Post-Launch)**: If financial/KYC multi-tenant isolation at DB layer is required, introduce transaction-scoped `SET LOCAL` + `NOBYPASSRLS` policies specifically on PII/financial tables (`onboarding_documents`, `financial_ledger_entries`, `farmer_withdrawals`, `chat_messages`).

---

## 3. SQL Injection & Raw Query Audit

Audited every `$queryRaw`, `$queryRawUnsafe`, and `$executeRaw` call site across `backend/src`:
- **Safe Parameterized Tagged Templates**: [`geospatial.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/geospatial.service.ts#L97,L168,L359,L579), [`inventory.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/inventory.service.ts#L40,L88,L111), [`financial-ledger.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/financial-ledger.service.ts#L187), [`knowledge-retrieval.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/knowledge/knowledge-retrieval.ts#L138), [`knowledge-ingestion.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/knowledge/knowledge-ingestion.ts#L253) — all use tagged `` `... ${param}` `` / `Prisma.sql` parameter binding.
- **`$queryRawUnsafe` Review**: [`knowledge-ingestion.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/knowledge/knowledge-ingestion.ts#L49,L70) uses `$queryRawUnsafe` strictly for static constant strings (`'SELECT EXISTS (...)'` and `'SELECT 1'`) with zero user input (No SQLi vulnerability — **False Positive** if flagged automatically).

---

## 4. Transactions, Concurrency & Financial Integrity

### 4.1 Strong Concurrency Controls Observed
- **Inventory Reservation (`reserveStock`)**: [`inventory.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/inventory.service.ts#L40-L47) executes an atomic conditional SQL `UPDATE` (`WHERE "status" = 'ACTIVE' AND ("stockQuantity" - "reservedQuantity") >= ${quantity}`) inside `$transaction`. Concurrent buyers racing for the last item cannot over-reserve.
- **Financial Ledger & Withdrawals**: [`financial-ledger.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/financial-ledger.service.ts#L187, L630-L890) uses `pg_advisory_xact_lock(hashtext(lockKey))`, `Serializable` transaction isolation for withdrawal requests/approvals, and unique `idempotencyKey` (`sale:...`, `refund:...`, `wd-reserve:...`, `wd-release:...`), blocking double credits, double refunds, and negative available balance races.
- **Driver Offer Acceptance & Settlements**: Conditional atomic `updateMany` claims prevent two drivers from accepting the same offer or double-settling payouts.

### 4.2 Critical Concurrency & Transaction Defects Found

| ID | Defect | File / Reference | Failure Scenario & Financial Impact |
|---|---|---|---|
| `AUD-P0-003` | Delayed Chapa webhook overrides `CANCELLED` order & oversells stock | [`payment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/payment.service.ts#L746-L778,L895-L966), [`inventory.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/inventory.service.ts#L79-L95) | 1) Buyer starts Chapa order (`reserved=10`, `stock=10`). 2) 30 min passes; `releaseExpiredReservations()` marks order `CANCELLED` (`reserved=0`). 3) Buyer B buys the 10 items (`stock=0`). 4) Delayed Chapa webhook/verify arrives for Buyer A (`paymentStatus` still `PENDING`): `tx.order.updateMany` matches `{ id, paymentStatus: { not: 'COMPLETED' } }` without `status: { not: 'CANCELLED' }`, restores `CONFIRMED`, and `commitReservation` executes `GREATEST(0, stock - 10)` -> **stock depleted/oversold to two buyers**. Also, on parent orders, `childOrders` stay `CANCELLED` while parent becomes `CONFIRMED`! |
| `AUD-P1-003` | Paid cancellation skips refund & reactivates admin-paused listings | [`buyer.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts#L1749-L1895), [`admin.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/admin.service.ts#L1340-L1355) | Buyer cancels a paid `CONFIRMED`/`PREPARING` Chapa order -> order becomes `CANCELLED`, stock increments and `status` forced to `'ACTIVE'` (even if listing was `PAUSED` by admin), while `Payment` remains `COMPLETED` with zero refund record! Also `AdminService.refundOrder` only releases stock for `PENDING_APPROVAL` and fails to cancel active deliveries/shipments on confirmed orders. |
| `AUD-P1-004b` | Cancelled parent-order retry leaves child orders `CANCELLED` | [`payment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/payment.service.ts#L284-L296) | Retrying Chapa on an expired/failed multi-farmer parent order re-reserves stock for child items, flips parent to `PENDING_PAYMENT`, yet queries `parentOrderId: order.id, status: { not: 'CANCELLED' }`, leaving all child orders stuck `CANCELLED`! |
| `AUD-P2-002b` | COD delivery & intercity payout settlement ledger/payment sync gap | [`worker.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/worker.controller.ts#L1020-L1035), [`logistics.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/logistics.controller.ts#L1280-L1325) | Worker COD completion updates `Order.paymentStatus = 'COMPLETED'` without updating `Payment.status = 'COMPLETED'` (unlike farmer self-pickup in `farmer.controller.ts:1270`!). `adminSettlePayout` marks `TransportSettlement` `SETTLED` without updating `FinancialLedgerEntry`. |
| `AUD-P2-003b` | `incident(terminateJob=true)` orphans Order status | [`worker.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/worker.controller.ts#L1168-L1190) | Sets `DeliveryJob` `FAILED` and decrements `activeJobCount`, leaving `Order.status` stuck in `CONFIRMED`/`IN_TRANSIT` with no automatic re-dispatch or cancellation. |

---

## 5. Index Coverage, Connection Pooling & Query Performance

- **Strengths**: 123 Prisma indexes covering hot paths (`orders(buyerId, createdAt)`, `orders(status, reservationExpiresAt)`, `delivery_jobs(assignedWorker, status)`, `refresh_tokens(family)`), plus PostGIS `GiST` spatial indexes ([`20261215_enable_postgis_geospatial`](file:///d:/Final_Project/Agriculture_marketplace/backend/prisma/migrations/20261215_enable_postgis_geospatial/migration.sql)) and GIN FTS trigger indexes on `knowledge_chunks`.
- **Weaknesses Found**:
  1. **Default Connection Pool Too Small / Inconsistent Config**: [`prisma.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/prisma.ts#L22) defaults `PRISMA_POOL_MAX` to `3` (`|| 3`), whereas [`.env.example`](file:///d:/Final_Project/Agriculture_marketplace/.env.example) documents `8`, and `.env` leaves `PRISMA_POOL_MAX` unset. Under concurrency (`50+` concurrent requests), a 3-connection pool will queue transactions and trigger `P2024` connection pool timeouts.
  2. **PostGIS `COALESCE` Bypasses Spatial GiST Index**: [`geospatial.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/geospatial.service.ts#L204-L216) uses `(fp."farmLocation" IS NOT NULL AND ST_DWithin(fp."farmLocation", ...)) OR (fp."farmLocation" IS NULL AND ST_DWithin(safe_geog_point(...), ...))` — an `OR` branch with computed `safe_geog_point` that can force sequential scans if `farmLocation` has null rows.
  3. **In-Memory Sorting & Missing Composite Indexes**: `searchProducts` ([`buyer.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts#L380)) runs `take = Math.min(250, ...)` ordered by `createdAt DESC` and sorts distance/rating in JS. `DeliveryLocationHistory` lacks an automated purge schedule despite the 30-day retention policy.

---

## 6. Verification Notes
- All PostgreSQL schema constraints, PostGIS spatial SQL, and `FinancialLedgerService` isolation properties were inspected in source and migrations (`20261215` through `20270101`), with `phase5` and `phase6` offline suites passing (using mocked transaction clients). **Live PostgreSQL integration, negative-stock race tests, and EXPLAIN ANALYZE query plans could not run** because no local PostgreSQL server is active (`LOCAL_PG_OPEN=false`) and `.env` points to a remote Neon pooler.

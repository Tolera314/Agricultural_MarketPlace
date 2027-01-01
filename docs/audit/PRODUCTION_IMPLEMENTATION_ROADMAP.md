# AgriMarket Production Implementation Roadmap & Issue Register

**Audit Date:** 2027-01-01  
**Gate Verdict:** **NOT READY FOR MARKET**  
**Strict Execution Constraint:** No application source code has been modified. Wait for explicit approval of this roadmap before beginning Phase A.

---

## 1. Detailed Prioritized Issue Register (`P0` – `P4`)

### `AUD-P0-001` — Complete Absence of CSRF Protection on Cookie-Authenticated Endpoints
- **Priority:** `P0 — Critical` | **Category:** API & Web Security | **Affected:** Backend, Web
- **File Path & Evidence:** [`backend/src/middleware/requireAuth.ts:71-78`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/requireAuth.ts#L71-L78), [`backend/src/controllers/auth.controller.ts:53-79`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/auth.controller.ts#L53-L79), [`render.yaml:32-33`](file:///d:/Final_Project/Agriculture_marketplace/render.yaml#L32-L33), [`backend/src/services/superadmin.service.ts:1222`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1222)
- **Business & Technical Impact:** Authenticated web users are vulnerable to Cross-Site Request Forgery on order creation/cancellation, withdrawal requests, password updates, and admin/superadmin actions whenever cookie auth (`SameSite=None` cross-site or proxied `SameSite=Lax`) is accepted without CSRF validation. Superadmin security dashboard falsely reports `csrfProtected: true`.
- **Reproduction Steps:** Authenticate via web -> visit external origin -> trigger cross-site `POST` with `credentials: 'include'` and simple `text/plain` content-type targeting a state-changing API without `Authorization` header -> `requireAuth` reads `req.cookies.accessToken` and executes request.
- **Recommended Fix:** Decouple API access auth from cookies (require `Authorization: Bearer` header for API routes, restricting `HttpOnly` cookies strictly to `/api/auth/refresh` + `/logout` with `COOKIE_ONLY_WEB_AUTH=true` OR implement double-submit CSRF tokens + strict `Origin`/`Sec-Fetch-Site` check on all non-GET cookie routes), and derive `csrfProtected` honestly from middleware configuration.
- **Verification Method:** Automated test verifying `POST/PATCH/DELETE` authenticated solely by cookie without CSRF token/valid Origin returns `403`, while Bearer requests succeed cleanly.
- **Dependencies:** Coordinate Web proxy ([`/api/auth/[...path]`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/api/auth/[...path]/route.ts)) + [`auth.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/auth.ts) + `socket.ts`. | **Estimated Effort:** 1–2 days

---

### `AUD-P0-002` — Unverified Accounts Receive Full Auth Sessions on Registration & Login
- **Priority:** `P0 — Critical` | **Category:** Authentication & JWT | **Affected:** Backend
- **File Path & Evidence:** [`backend/src/services/auth.service.ts:468-526`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L468-L526) (`registerUser`), [`auth.service.ts:707-754`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L707-L754) (`loginUser`)
- **Business & Technical Impact:** Anyone registering with another person's phone/email immediately receives usable `accessToken` + `refreshToken` and can browse protected APIs, start onboarding, send AI/chat traffic, or place COD orders without verifying ownership via OTP; `loginUser` also permits subsequent logins with `isVerified: false`.
- **Reproduction Steps:** Call `POST /api/auth/register` or `POST /api/auth/login` with an unverified account -> observe `200/201` returning valid JWT tokens and `Set-Cookie` headers -> use token to call `/api/onboarding/select-role` or `/api/buyer/orders`.
- **Recommended Fix:** Stop calling `createSession()` in `registerUser()` (return `requiresVerification: true`, masked recipient, no tokens/cookies); reject `loginUser()` on unverified accounts (`403 OTP_VERIFICATION_REQUIRED`, triggering optional OTP resend); mint sessions only upon verified OTP or verified Google email.
- **Verification Method:** Integration tests confirming `register` & unverified `login` return no usable tokens and fail `/api/auth/me` with `401`. Also verify web `signup/page.tsx` and mobile `(auth)/register.tsx` transitions cleanly to `/verify-otp`.
- **Dependencies:** Fixes `AUD-P1-001` simultaneously! | **Estimated Effort:** 1 day

---

### `AUD-P0-003` — Late Chapa Webhook Overrides Expired/Cancelled Orders & Oversells Inventory
- **Priority:** `P0 — Critical` | **Category:** Payment & Inventory Integrity | **Affected:** Backend, Database
- **File Path & Evidence:** [`payment.service.ts:746-778, 895-966`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/payment.service.ts#L746-L778), [`inventory.service.ts:79-95, 118-174`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/inventory.service.ts#L79-L95)
- **Business & Technical Impact:** Direct double-selling/negative-margin financial loss: after an unpaid order expires (30 min) and `releaseExpiredReservations()` marks it `CANCELLED` and releases stock to another buyer, a late Chapa success webhook updates the root order (`where: { id, paymentStatus: { not: 'COMPLETED' } }`) from `CANCELLED` back to `CONFIRMED`, executes `GREATEST(0, "stockQuantity" - qty)` without verifying sufficient stock, and on parent orders leaves `childOrders` `CANCELLED`!
- **Reproduction Steps:** Order A reserves last 5 units -> expiration job cancels Order A -> Order B buys remaining 5 units (`stock=0`) -> Chapa webhook arrives for Order A -> `finalizePaymentSuccess` returns success, confirms Order A despite `stock=0`, and dispatches.
- **Recommended Fix:** Exclude `status: 'CANCELLED'` from `tx.order.updateMany` inside `finalizePaymentSuccess`/`finalizePaymentSuccessById` unless stock can still be atomically re-reserved (`stockQuantity - reservedQuantity >= qty` or `stockQuantity >= qty` guard inside `commitReservation` returning row count); if stock is already exhausted on a late webhook, move payment/order into `DISPUTED` / admin refund-required state and alert buyer/admin instead of confirming unbacked inventory.
- **Verification Method:** Concurrent Vitest/node integration test simulating expiry + competing buyer + delayed webhook against real Postgres.
- **Dependencies:** Coordinates with `AUD-P1-004b`. | **Estimated Effort:** 1.5 days

---

### `AUD-P1-001` — OTP Verification & Resend Crash on Email or User-ID Identifiers
- **Priority:** `P1 — High` | **Category:** Authentication | **Affected:** Backend
- **File Path & Evidence:** [`auth.service.ts:163-170, 533-534, 635-636`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L533-L534)
- **Business & Technical Impact:** Users attempting email-based OTP verification or resend crash with `Invalid Ethiopian phone number format` instead of looking up their email/user ID cleanly.
- **Recommended Fix:** Wrap `normalizeEthiopianPhone(identifier)` safely (`resolveUserIdentifier` or `tryNormalizePhone`) returning `null` when non-phone, allowing Prisma `OR` email/id lookup to proceed.
- **Verification Method:** Unit + integration tests verifying OTP verify/resend via email, `+251...`, `09...`, and unknown strings.
- **Dependencies:** Must land alongside `AUD-P0-002`. | **Estimated Effort:** 2 hours

---

### `AUD-P1-002` — Unauthenticated `/google/link` Skips Password Check on Null Password Hash & Unverified Emails Accepted
- **Priority:** `P1 — High` | **Category:** Auth & OAuth Security | **Affected:** Backend
- **File Path & Evidence:** [`auth.routes.ts:61`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/auth.routes.ts#L61), [`auth.service.ts:1497, 1559, 1612-1648`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L1612-L1648)
- **Business & Technical Impact:** Potential account takeover if `passwordHash === null` during link flow, plus acceptance of unverified Google `email_verified === false` accounts.
- **Recommended Fix:** Reject Google tokens in `verifyGoogleCredential` if `!payload.email_verified`; reject `linkGoogleAccount` if `!user.passwordHash` (or require authenticated session + OTP confirmation).
- **Verification Method:** Unit/integration tests rejecting `email_verified: false` and `passwordHash: null` on `/google/link`.
- **Dependencies:** None. | **Estimated Effort:** 0.5 days

---

### `AUD-P1-003` — Paid Buyer Order Cancellation Triggers No Refund & Blindly Reactivates Paused Listings; Admin Refund Gaps
- **Priority:** `P1 — High` | **Category:** Payment & Financial Integrity | **Affected:** Backend
- **File Path & Evidence:** [`buyer.service.ts:1749-1895`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts#L1749-L1895), [`admin.service.ts:1340-1595`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/admin.service.ts#L1340-L1595)
- **Business & Technical Impact:** Buyers cancelling a paid `CONFIRMED`/`PREPARING`/`READY_FOR_PICKUP` Chapa order lose their payment (`Payment.status` remains `COMPLETED`, no refund ticket/ledger reversal is triggered), and admin-moderated `PAUSED` listings are silently reset to `ACTIVE`. Admin refunds on confirmed orders omit cancelling active jobs/shipments and restoring stock, and perform DB-only ledger updates without Chapa API calls.
- **Recommended Fix:** Block direct self-service buyer cancellation of already-paid `CHAPA` orders once confirmed (route to Refund/Dispute workflow OR automatically invoke refund queue/Chapa refund + `FinancialLedgerService.recordRefundDebitsInTx`), preserve admin-`PAUSED` listing status (`status: existing.stockQuantity + qty > 0 && existing.status === 'OUT_OF_STOCK' ? 'ACTIVE' : existing.status`), and cancel downstream active deliveries/restore stock safely on full admin refunds.
- **Verification Method:** Integration tests across buyer paid cancellation, admin listing pause preservation, and full refund cleanup.
- **Dependencies:** Requires owner decision on Chapa refund execution vs manual Chapa dashboard refund tracking workflow. | **Estimated Effort:** 2 days

---

### `AUD-P1-004` — Checkout & Payment Retry Validation Gaps (`minOrderQty`, Verification, Multi-Farmer Origin, Child Sync)
- **Priority:** `P1 — High` | **Category:** Business Logic Integrity | **Affected:** Backend
- **File Path & Evidence:** [`buyer.service.ts:760-845, 1072-1139`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts#L760-L845), [`payment.service.ts:284-296`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/payment.service.ts#L284-L296)
- **Business & Technical Impact:** Buyers can purchase below `minOrderQty` or from suspended/unverified farmers; mixed local+intercity multi-farmer carts get misclassified as local; invalid dropoff coordinates pass `Number.isFinite`; retrying a cancelled multi-farmer parent order leaves child orders `CANCELLED`.
- **Recommended Fix:** Enforce `cumulativeQty >= listing.minOrderQty`, `farmerProfile.verificationStatus === 'VERIFIED'`, and `farmer.isActive` in `calculateCheckout`; validate `[-90,90]`/`[-180,180]` coordinate bounds in `createBuyerOrder`; evaluate per-farmer origin fulfillment in multi-farmer checkouts; include `status: 'CANCELLED'` child orders belonging to the retried parent when calling `persistInitializedPayment` for retryable failures/expiries.
- **Verification Method:** Unit + DB tests for minOrderQty, unverified/inactive seller rejection, mixed-origin cart pricing, and cancelled parent retry.
- **Dependencies:** Coordinate with `AUD-P0-003`. | **Estimated Effort:** 1.5 days

---

### `AUD-P1-005` — Intercity Shipment Weight & Web `CartDrawer` Ignore Unit Weight Conversion
- **Priority:** `P1 — High` | **Category:** Logistics & Data Integrity | **Affected:** Backend, Web
- **File Path & Evidence:** [`shipment.service.ts:107`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/shipment.service.ts#L107), [`consolidation.service.ts:125, 296`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/consolidation.service.ts#L125), [`CartDrawer.tsx:102`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/cart/CartDrawer.tsx#L102), [`buyer/page.tsx:983`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/buyer/page.tsx#L983)
- **Business & Technical Impact:** `10 quintals` (`1,000 kg`) gets recorded as `10 kg` on `Shipment` & consolidation candidates, selecting undersized pickup vans (`LIGHT_PICKUP_1T` instead of trucks) and breaking buyer delivery shortage calculations.
- **Recommended Fix:** Replace raw quantity sums in `shipment.service.ts`, `consolidation.service.ts`, and frontend weight helpers with `estimateItemWeightKg(item.quantity, item.listing?.unit, item.listing?.cargoVolumePerUnitM3)` matching `calculateCheckout`.
- **Verification Method:** Unit tests comparing `quintal`, `bag`, `ton`, and `kg` shipments end-to-end.
- **Dependencies:** None. | **Estimated Effort:** 0.5 days

---

### `AUD-P1-006` — Self-Pickup OTP Omission Bypass & Intercity Delivery Verification State Skip
- **Priority:** `P1 — High` | **Category:** Authorization & State Integrity | **Affected:** Backend
- **File Path & Evidence:** [`farmer.controller.ts:1239-1258`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/farmer.controller.ts#L1239-L1258), [`shipment.service.ts:895-960`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/shipment.service.ts#L895-L960)
- **Business & Technical Impact:** Farmers can mark self-pickup orders delivered/paid without entering the buyer's PIN by omitting `otpCode`; buyers can trigger `verifyBuyerDelivery` on shipments that have never entered transit (`SCHEDULED`/`REQUESTED`).
- **Recommended Fix:** Require non-empty `otpCode` + constant-time `timingSafeEqual` + 5-attempt lock in `updateFarmerOrderStatus`; require `shipment.status` in `['IN_TRANSIT', 'ARRIVED', 'UNLOADING']` inside `verifyBuyerDelivery`.
- **Verification Method:** Controller/service tests asserting `400`/`409` on omitted OTP or premature shipment delivery.
- **Dependencies:** None. | **Estimated Effort:** 0.5 days

---

### `AUD-P1-007` — Fake SuperAdmin Backup Snapshot & Hardcoded Security Posture Claims
- **Priority:** `P1 — High` | **Category:** Disaster Recovery & Observability | **Affected:** Backend, Web
- **File Path & Evidence:** [`superadmin.service.ts:1217-1318`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1217-L1318), [`frontend/src/app/dashboard/superadmin/security/page.tsx:65-140`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/dashboard/superadmin/security/page.tsx#L65-L140)
- **Business & Technical Impact:** Operators may falsely assume backups are active and restorable or that CSRF/security checks passed runtime inspection when no dump exists and security flags are hardcoded `true`.
- **Recommended Fix:** Wire real encrypted `pg_dump` / Neon branch snapshot trigger + automated CI daily dump & restore drill verification; dynamically reflect real security configuration (`csrfProtected`, `redisConnected`, `sandboxDisabled`, `auditCount`) in `getSecurityOverview()` and frontend UI.
- **Verification Method:** Verified restore drill restoring `pg_dump` into clean PostGIS schema + truthful posture unit test.
- **Dependencies:** Backup object storage / Neon API credentials. | **Estimated Effort:** 2 days

---

### `AUD-P1-008` — Rate Limiting on Chapa Webhooks & Non-Atomic Upstash Window + `proxy-addr` CVE
- **Priority:** `P1 — High` | **Category:** Rate Limiting & Reliability | **Affected:** Backend
- **File Path & Evidence:** [`app.ts:48, 403, 414-415`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L48), [`rateLimiter.ts:213`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/rateLimiter.ts#L213), [`redis.ts:173-201`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/redis.ts#L173-L201)
- **Recommended Fix:** Exempt verified Chapa webhook paths from `paymentRateLimiter`; execute Upstash rate counter increment via atomic single-request pipeline/script; update Express/`proxy-addr` package overrides.
- **Verification Method:** Unit + burst webhook test verifying 100 webhooks/min succeed with valid HMAC while invalid signatures fast-fail `401`.
- **Dependencies:** Dependency update in `AUD-P1-010`. | **Estimated Effort:** 0.5 days

---

### `AUD-P1-009` — Hosting Tier, `prisma db push` Drift, Unconfigured `REDIS_URL`, & Mobile Manifest/Push Gaps
- **Priority:** `P1 — High` | **Category:** Infrastructure & Mobile Security | **Affected:** Infra, DB, Mobile
- **File Path & Evidence:** [`render.yaml:14, 89`](file:///d:/Final_Project/Agriculture_marketplace/render.yaml#L14), [`predeploy-db.mjs:67`](file:///d:/Final_Project/Agriculture_marketplace/backend/scripts/predeploy-db.mjs#L67), [`mobile/app.json`](file:///d:/Final_Project/Agriculture_marketplace/mobile/app.json), [`pushNotifications.ts`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/pushNotifications.ts)
- **Recommended Fix:** Upgrade Render backend/frontend off `plan: free`, provision managed `REDIS_URL` + set `PRISMA_POOL_MAX=8`, reconcile migration baseline to `prisma migrate deploy`; set `android.allowBackup=false`, enable verified App Links/Universal Links (`autoVerify: true` / `associatedDomains`) + OAuth PKCE, implement TLS pinning per [`docs/ops/mobile-pinning.md`](file:///d:/Final_Project/Agriculture_marketplace/docs/ops/mobile-pinning.md), and install `expo-notifications` if remote push is required at launch.
- **Estimated Effort:** 2–3 days

---

### `AUD-P1-010` — Unpatched Critical/High Dependencies & Non-Blocking CI Security Audit
- **Priority:** `P1 — High` | **Category:** Dependency Security & CI | **Affected:** All Workspaces, CI
- **File Path & Evidence:** `npm audit --json` results (`2` Crit / `10` High backend, `5` High frontend, `4` High mobile), [`.github/workflows/ci.yml:204-205`](file:///d:/Final_Project/Agriculture_marketplace/.github/workflows/ci.yml#L204-L205)
- **Recommended Fix:** Upgrade `next`, `postcss`, `sharp`, `prisma`, `express` (`proxy-addr`/`body-parser`), and apply non-breaking `ws`/`node-forge` overrides; remove `|| true` from CI `npm audit` and add `mobile` lint + audit to CI. | **Estimated Effort:** 1 day

---

### `P2`–`P4` Tracked Remediation Items
| ID | Priority | Title | Affected | Est. Effort |
|---|---|---|---|---|
| `AUD-P2-001` | `P2` | JWT `alg`/`iss`/`aud` pinning, `>=32` startup secret check, remove `?token=`, align `optionalAuth`, multi-tab refresh coordination | Backend, Web | 1 day |
| `AUD-P2-002` | `P2` | Enforce dedicated `CHAPA_WEBHOOK_SECRET`, encode `txRef`, validate `tx_ref` equality, update `Payment` on worker COD delivery, sync `FinancialLedgerEntry` on settlements, bind quotation cities | Backend | 1 day |
| `AUD-P2-003` | `P2` | Fix `dbConnected` startup gate on cleanup timer, add local `BROADCASTING` retry job, schedule `purgeExpiredHistory()`, support `X-Idempotency-Key` on driver actions, validate `proofOfDeliveryUrl`, handle `terminateJob` order state | Backend | 1.5 days |
| `AUD-P2-004` | `P2` | Add Next CSP & HSTS headers, verify edge JWT/session in `middleware.ts`, strict HTTPS CORS origin match, remove hardcoded `+251 911 234 567` fallback, rebuild/clean tracked `backend/dist/`, re-enable frontend ESLint safety rules | Backend, Web | 1.5 days |
| `AUD-P2-005` | `P2` | Replace 250-item `searchProducts` truncation with SQL/PostGIS sorting & pagination; backfill `farmLocation` geometry; limit `productListings` child fetch in `getNearbyFarmers`; confirm `pgvector` active in prod | Backend, DB | 1.5 days |
| `AUD-P2-006` | `P2` | Implement self-service account deletion & data export (`privacy.ts` gap), persist versioned T&C consent on DB + Google signup gate, complete Oromo translations on landing & legal copy | Backend, Web, Mobile | 2–3 days |
| `AUD-P2-007` | `P2` | Include omitted 10 backend suites in `npm test`/CI, run mobile ESLint in CI, execute staging concurrency/load suite (`10`–`500` VUs), Playwright E2E, and physical Android/iOS device QA | QA / CI | 3 days |
| `AUD-P3-001` | `P3` | Clean up 18 ESLint warnings in `mobile/src` | Mobile | 2 hours |
| `AUD-P3-002` | `P3` | Reconcile `.env`/`.env.example`/`README.md` (`ACCESS_TOKEN_EXPIRES_IN`, `GEEZ_SMS_API_KEY`, Next.js 15); remove stale tracked `.js.map`/`.d.ts` under `backend/dist/` | Docs / Config | 2 hours |
| `AUD-P3-003` | `P3` | Align iOS `keychainAccessible` for background worker tracking & remove unused `SecureStore` cart delete | Mobile | 2 hours |
| `AUD-P4-001` | `P4` | Future V2 planning: separate DB app role (`NOBYPASSRLS`) + optional RLS evaluation, V2 competitive freight offers, Agricultural Input Company role if required later | Architecture | Post-Launch |

---

## 2. Recommended Phased Implementation Sequence (Upon Approval)

```mermaid
flowchart LR
    P1["Phase A: P0 Auth, CSRF, OTP & Payment/Stock Race (Days 1-4)"] --> P2["Phase B: P1 Checkout, Weight, Self-Pickup OTP, Refunds & Backups (Days 5-8)"]
    P2 --> P3["Phase C: Infra, Dependencies, Pool/Redis, DB Migrations & Schedulers (Days 9-12)"]
    P3 --> P4["Phase D: Web/Mobile Hardening, Privacy/i18n & Full E2E/Load Sign-Off (Days 13-17)"]
```

- **Phase A (Critical Gate — Security & Financial Safety):**
  1. `AUD-P0-001` (CSRF / Bearer-only API enforcement) + `AUD-P0-002` (Block unverified auth sessions) + `AUD-P1-001` (Email OTP lookup) + `AUD-P1-002` (Google `email_verified` & passwordless `/google/link` fix).
  2. `AUD-P0-003` (Late webhook vs expired `CANCELLED` oversell protection) + `AUD-P1-004b` (Cancelled parent retry child sync) + `AUD-P1-008` (Exempt Chapa webhooks from rate limiting).
- **Phase B (Core Marketplace Integrity & Truthful Reporting):**
  3. `AUD-P1-003` (Paid cancellation refund policy + pause preservation + full refund cleanup) + `AUD-P1-004` (`minOrderQty`, seller verification, multi-farmer origin, coordinate bounds).
  4. `AUD-P1-005` (Unit cargo weight across shipment/consolidation/`CartDrawer`) + `AUD-P1-006` (Self-pickup OTP & shipment delivery state check) + `AUD-P2-002` (`txRef` encoding/assert, webhook secret isolation, COD `Payment` + ledger settlement sync).
  5. `AUD-P1-007` (Honest DB health/security reporting + real scheduled `pg_dump`/Neon snapshot trigger).
- **Phase C (Scalability, Infrastructure & Background Reliability):**
  6. `AUD-P1-010` (Patch dependencies & enforce blocking CI `npm audit`) + `AUD-P1-009` (Paid always-on Render hosting, `REDIS_URL`, `PRISMA_POOL_MAX=8`, `migrate deploy` baseline).
  7. `AUD-P2-003` (`reservationTimer` cold-start recovery, local dispatch retry job, scheduled `purgeExpiredHistory()`, mobile offline idempotency support, `terminateJob` order handling) + `AUD-P2-005` (SQL/PostGIS `searchProducts` beyond 250 items).
- **Phase D (Web/Mobile Hardening, Compliance & Final Release Verification):**
  8. `AUD-P2-001` + `AUD-P2-004` + `AUD-P1-009` Mobile (`allowBackup=false`, App/Universal Links, PKCE, TLS pinning, `expo-notifications`, Next CSP/HSTS, edge session check, rebuild `dist/`, clean ESLint warnings).
  9. `AUD-P2-006` (Account delete/export + consent version DB persistence + Oromo copy completion).
  10. `AUD-P2-007` (Full Staging PostgreSQL/PostGIS integration pass, concurrency oversell test, 10–500 VU load test, verified restore drill, physical Android/iOS Keystore/Keychain test).

---

## 3. Mandatory Final Release Gate Criteria

AgriMarket must remain classified **`NOT READY FOR MARKET`** until ALL of the following verification gates pass after final edits:
- [ ] **Auth & CSRF:** `register` and unverified `login` return no active session; CSRF enforced on all cookie-bearing mutations; `/google/link` rejects `passwordHash=null`; email OTP verify/resend works.
- [ ] **Payment & Stock Integrity:** Zero overselling under concurrent 50-user stock race AND expired-order vs delayed-webhook race; Chapa webhooks bypass IP throttling safely; paid cancellation & refund workflows reconcile payments, orders, shipments, and farmer ledger accurately; unit cargo weights match everywhere.
- [ ] **Infrastructure & DR:** Hosted off free-tier sleep; `REDIS_URL` active for Socket.IO; atomic Upstash rate limits; Critical/High CVEs patched & CI failing on High/Critical; verified `pg_dump`/`pg_restore` drill succeeds end-to-end with documented RTO/RPO.
- [ ] **Mobile & Web Hardening:** Next CSP/HSTS active; `android:allowBackup="false"`, verified App/Universal Links + PKCE, and SSL pinning validated on Android/iOS test builds.
- [ ] **Full QA Pass:** All 31 backend suites passing against real PostGIS PostgreSQL, frontend/mobile test & lint suites clean, and staging load/soak benchmarks (`P95 < 500ms`, `0%` consistency errors) signed off.

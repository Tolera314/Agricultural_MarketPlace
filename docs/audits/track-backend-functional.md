# Backend Functional & Database Audit — Agriculture Marketplace

Audit type: READ-ONLY white-box inspection. No source files were modified.

Scope inspected (line-by-line where business-critical):

- `backend/src/app.ts`, `backend/src/index.ts`, `backend/src/socket.ts`
- Controllers: `auth`, `buyer`, `farmer`, `payment`, `worker`, `admin`, `superadmin`, `post`, `rating`, `report`, `message`, `delivery`, `logistics`, `onboarding`, `category`, `location`, `chatbot` (route + handler mapping verified for each)
- Services: `auth`, `buyer`, `payment`, `dispatch`, `admin`, `post`, `rating`, `report`, `message`, `notification`, `governance`, `superadmin`, `geospatial`, `location`, `routing`, `cloudinary`, `category`, plus `services/logistics/inventory.service.ts` (full read)
- Middleware: `requireAuth`, `rateLimiter`, `errorHandler`
- `backend/prisma/schema.prisma` (complete, all models)
- All migration SQL files under `backend/prisma/migrations/` (scanned for destructive DDL/DML)
- All test files under `backend/src/tests/` (20 suites; full reads of `auth.test.ts`, `buyer.test.ts`, `delivery.test.ts`, `admin.test.ts`, `social-reputation.test.ts` head, `messaging-approval.test.ts` assertion map, `error-handling.test.ts`/`guest-browsing.test.ts` mock usage)
- Scripts: `seed.ts` (large portion), plus credential scan across `src/scripts/*.ts`
- `backend/package.json` (build/test commands)

Severity scale: P0 (release blocker) / P1 (critical, breaks a core flow) / P2 (major) / P3 (moderate) / P4 (minor).

---

## Part A — Functional audit by business flow

### 1. Registration and OTP verification — flow completes; OTP hygiene is weak

Route chain `POST /api/auth/register` → `handleRegister` (`controllers/auth.controller.ts`) → `registerUser` (`services/auth.service.ts`) → `users` + `otp_verifications` rows → `NotificationService.sendOTPVerification`. Verification chain `POST /api/auth/verify-otp` → `verifyOTPUser` marks `isVerified`, clears `users.otpCode`, marks `OTPVerification.isUsed`, issues session. Errors are mapped to 400/404 with field labels; refresh rotation with reuse detection and password reset with atomic revocation are correctly implemented. Residual defects: OTP entropy and storage (FUNC-007, DB-002) and account enumeration through verify/resend responses (FUNC-008).

### 2. Farmer onboarding and admin approval — gate is enforced

Farmer states: `User.onboardingStatus` PENDING_ROLE → PENDING_VERIFICATION → COMPLETED/REJECTED, mirrored by `FarmerProfile.verificationStatus` PENDING/VERIFIED/REJECTED/SUSPENDED. Product creation (`controllers/farmer.controller.ts` `createProduct`) enforces `requireFarmerVerification` or the unverified listing quota; `updateProduct` re-checks verification when activating; order fulfillment (`updateFarmerOrderStatus`) rejects unverified farmers; post publishing (`services/post.service.ts` `assertApprovedFarmer`) requires VERIFIED. Admin approval (`services/admin.service.ts` `verifyFarmer`) transactionally flips profile + user + listing statuses and revokes sessions on suspension — except that the suspension branch throws at runtime (FUNC-001).

### 3. Product listing, search, filtering, pagination — functionally correct, scalability gaps

`searchProducts` filters by status/stock/category/price and sorts by distance/price/rating; `getProductDetails`, `getFarmerProfile`, `getCategories` are implemented against real tables. Full-catalog in-memory sorting and an N+1 city resolution per listing are the defects (FUNC-009), plus unbounded list endpoints (FUNC-010) and permissive query params (FUNC-011). Product search uses `contains` filters with no supporting text index (DB-004).

### 4. Cart and order placement — inventory is atomic; duplicates are prevented

`createBuyerOrder` (`services/buyer.service.ts`) runs a single Prisma transaction that reserves stock through conditional raw SQL (`inventoryService.reserveStock` guards `(stockQuantity - reservedQuantity) >= qty`), snapshots prices into `order_items.listingSnapshot`, writes the payment row, admin approval, quotation snapshot, clears purchased cart lines, and honors `orders.idempotencyKey` (unique) for duplicate retries with a cross-account conflict check. A reservation-reaper interval in `index.ts` releases expired unpaid holds. Defects: stock edits below `reservedQuantity` drift the ledger (FUNC-018) and COD/digital branch handling leaves `paymentStatus` PENDING for COD until courier delivery completes (working as designed).

### 5. Chapa initialization and callback — end-to-end implemented; two race/enumeration defects

Initialization enforces buyer ownership, approval gate, paid-state, COD-after-dispatch, and re-reserves stock on retry. Webhook verifies HMAC-SHA256 timing-safely over the raw body buffer, resolves the payment by `gatewayReference`, re-verifies amount/currency against the Chapa verify API, then finalizes inside a transaction (payment COMPLETED + order CONFIRMED/PENDING_APPROVAL + inventory commit) and dispatches shipment or courier. Duplicate success callbacks short-circuit through the already-COMPLETED check — but that check is read outside the transaction, so webhook + buyer-return verify can interleave (FUNC-004). Failure callbacks mark FAILED/CANCELLED and release reservations. Remaining defects: `gatewayReference` resolution and suffix fallback (FUNC-006/DB-003) and the sandbox simulation branch (MOCK-002).

### 6. Delivery assignment and tracking — broadcast/offer model is sound; assignment race exists

`dispatchOrder` creates a unique-per-order `DeliveryJob`, broadcasts `DeliveryOffer` rows (unique per job+worker) plus notifications, and uses PostGIS candidate expansion with freshness windows. `acceptOffer` in `controllers/worker.controller.ts` performs status/ownership/expiry checks inside a transaction, withdraws competing offers, assigns the job, increments `activeJobCount`, and is idempotent for the same worker. However the read-then-write pattern has no row lock or conditional assignment update, and the `activeJobCount >= 3` cap is checked before the transaction (FUNC-003). Status transitions are enforced by a transition map; DELIVERED requires OTP (timing-safe compare with attempt cap and expiry) or proof upload, decrements the worker's active count, marks the order DELIVERED, and auto-creates COD reconciliation records.

### 7. Messaging — persistence exists; Socket.IO carries no chat traffic

`Conversation`/`ChatMessage` models and `services/message.service.ts` implement conversation creation (unique buyer+farmer), message persistence, read-state, batched unread counts (single groupBy — no N+1), and participant/admin authorization on history. The Socket.IO server (`src/socket.ts`) only implements tracking rooms, admin fleet rooms, GPS telemetry, and offline batch ingestion with JWT + tokenVersion auth — there is no chat namespace (FUNC-015), and conversation creation has a create race (FUNC-016).

### 8. Farmer posts, comments, likes — CRUD complete

Post service implements upload validation (MIME/size), text/image post rules, 20s duplicate-submission guard, cursor keyset pagination, owner/admin visibility rules, edit/delete with moderation locks, transactional like toggle with exact recount, comment creation with spam window, and comment deletion with author/farmer/admin moderation tiers. Counters (`likeCount`, `commentCount`) are recomputed inside transactions. No missing CRUD operations found.

### 9. Ratings and reports — verified-purchase gating is correct; duplicate protection is app-level only

`RatingService.submitTransactionRating` requires order ownership, DELIVERED/PARTIALLY_DELIVERED status, actual farmer participation in the order's items (or assigned-worker completion for worker ratings), blocks duplicates via a pre-check plus a `P2002` catch — but the schema has no unique constraint to make `P2002` reachable (FUNC-006/DB-001). Edit-window enforcement, Redis-cached summaries, and batch farmer summaries are implemented. Reports validate target existence, block self-reports, enforce related-order ownership, dedupe active reports, escalate on distinct-reporter thresholds, and expose a full admin moderation queue with audit logs and reversible content actions.

### 10. Admin management dashboard — broad and real, with one broken branch and one dead path

Admin routes cover dashboard metrics, product/category/farmer/buyer/worker/order/intercity-approval/transaction/reconciliation/report/audit/moderation endpoints; superadmin adds user provisioning, role/status changes, session revocation, city/market/route/pricing-rule governance, security overview, and DB health/snapshot. Metrics are computed from real tables (grouped top products, batched chart query). Suspension branches crash (FUNC-001); refunds and support-ticket responses have no endpoint (FUNC-002/FUNC-017).

---

## Part B — Database audit (schema.prisma)

Models present (all read): User, UserProfile, FarmerProfile, BuyerProfile, DeliveryWorkerProfile, City, Market, DeliveryZone, Category, ProductListing, ListingImage, IntercityRoute, PricingRule, Order, OrderItem, Payment, DeliveryJob, DeliveryOffer, DeliveryEvent, CashReconciliation, AdminApproval, Review, Dispute, Report, FarmerPost, PostLike, PostComment, Notification, OTPVerification, RefreshToken, LinkedIdentity, AuditLog, UserLocationRecord, BuyerAddress, SavedFarmer, ProductFavorite, BuyerCartItem, SupportTicket, Conversation, ChatMessage, TransportRate, TransportRateVersion, LogisticsPolicy, QuotationSnapshot, Shipment, ShipmentOrder, ShipmentPickup, ShipmentEvent, ShipmentIncident, TransportSettlement, DeliveryConfirmation, PlatformSettings, FarmerWithdrawal, UserLocation, DeliveryLocationHistory, KnowledgeDocument, KnowledgeChunk, AiChatConversation, AiChatMessage. Money uses Decimal(14,4) and stock Decimal(14,3) consistently; order snapshots freeze agreed prices.

Referential integrity strengths: profile tables cascade from User; Payment/AdminApproval/DeliveryJob cascade from Order; unique constraints protect `Order.idempotencyKey`, `Payment.orderId`, `Payment.idempotencyKey`, `DeliveryJob.orderId`, `DeliveryOffer(jobId, workerId)`, `Conversation(buyerId, farmerId)`, `PostLike(postId, userId)`, `SavedFarmer`, `ProductFavorite`, `BuyerCartItem`, `IntercityRoute(origin, destination)`, `LinkedIdentity(provider, providerSub)`, `FarmerWithdrawal.reference`, `Shipment.trackingNumber`, `ShipmentOrder(shipmentId, orderId)`.

Weaknesses found are listed as DB-001 … DB-014 below and cross-referenced from the functional findings.

---

## Findings register

### FUNC-001 — Admin suspension/deactivation branches throw a Prisma validation error (runtime break)
- Severity: P1 | Category: Functional
- Files: `backend/src/services/admin.service.ts` — `verifyFarmer` (suspension array-transaction, refreshToken.updateMany with `revokedAt`), `verifyWorker` (same pattern), `updateBuyerStatus` (deactivation transaction with `revokedAt`)
- Evidence: schema `RefreshToken` has fields `tokenHash, family, isRevoked, expiresAt, createdAt, updatedAt, userAgent, ipAddress` and **no `revokedAt` column**; the service writes `data: { isRevoked: true, revokedAt: new Date() }`.
- Impact: suspending a farmer/worker or deactivating a buyer raises `PrismaClientValidationError` inside `prisma.$transaction`, rolling back the entire verification/status update and returning HTTP 500. Moderation actions `SUSPEND_FARMER`, `SUSPEND_WORKER`, `DEACTIVATE_BUYER` in `report.service.moderateReport` fail through the same path, so report-driven enforcement never lands.
- Fix (describe only): drop `revokedAt` from those `updateMany` payloads or add the column to schema + migration, and cover the suspension branch with an integration test.

### FUNC-002 — No refund flow exists despite full refund data model
- Severity: P2 | Category: Functional
- Files: `backend/src/routes/payment.routes.ts` (routes present: initialize, webhook, verify, status, simulate), `backend/src/controllers/payment.controller.ts`, `backend/prisma/schema.prisma` (`PaymentStatus.REFUNDED/PARTIALLY_REFUNDED`, `Payment.refundAmount/refundedAt/refundReason`, `OrderStatus.REFUNDED`, `Dispute` lifecycle)
- Impact: a failed/disputed delivered order can be resolved in words (`adminResolveDispute`) but no endpoint moves money back or transitions `paymentStatus` to REFUNDED; farmers keep revenue for undelivered goods and buyers have no recovery path. `OrderStatus.REFUNDED` is reachable only through internal failure handling of CANCELLED-adjacent states.
- Fix: add an admin refund endpoint that reverses settlement/payout ledgers transactionally, or explicitly document refunds as out of scope and remove the dead status/fields.

### FUNC-003 — Delivery assignment race and active-job cap race
- Severity: P2 | Category: Functional
- Files: `backend/src/controllers/worker.controller.ts` `acceptOffer` (transaction block approx. lines 466-540) and pre-transaction `activeJobCount >= 3` check; compare `backend/src/services/dispatch.service.ts` `acceptCorridorBatch` (status check inside its transaction, same pattern)
- Evidence: the transaction reads offer/job, checks `offer.status === 'PENDING'` and `job.status` in ('BROADCASTING','UNASSIGNED'), then unconditionally `deliveryJob.update({ data: { status: 'ASSIGNED', assignedWorker: workerId } })`; there is no `SELECT ... FOR UPDATE`, no conditional `updateMany({ where: { id, assignedWorker: null } })`, and the capacity check sits outside the transaction.
- Impact: two workers accepting two different offers for the same job concurrently (Read Committed) can both pass the guards; the second update overwrites `assignedWorker`, both workers' `activeJobCount` increment, both receive assignment notifications, and both can later drive status transitions for a job no longer theirs. Similarly, concurrent accepts across different jobs can push a worker past the 3-job cap.
- Fix: make the job claim a guarded conditional update (rows-updated == 1 else 409), re-check capacity inside the transaction (or enforce with a DB constraint/trigger), and apply the same guard to the corridor batch acceptance.

### FUNC-004 — Payment finalization idempotency check is outside the transaction
- Severity: P2 | Category: Functional
- Files: `backend/src/services/payment.service.ts` `finalizePaymentSuccess` and `finalizePaymentSuccessById` (pre-transaction `payment.status === 'COMPLETED' && order.paymentStatus === 'COMPLETED'` early return; transaction then updates payment/order and commits reservations)
- Impact: Chapa webhook and the buyer's `/chapa/verify/:txRef` return can interleave. Both requests read the payment as PENDING, both run the success transaction (double inventory commit, clamped by GREATEST but still drifting stock), and both trigger dispatch/shipment side effects; `dispatchOrder` is fire-and-forget while `createShipmentFromOrder` can be invoked twice. Failure path `finalizePaymentFailure` has equivalent exposure for double release.
- Fix: replace the read-then-act check with a conditional claim inside the transaction (e.g., `updateMany({ where: { id, status: { not: 'COMPLETED' } } })` and abort when zero rows update), and make shipment creation idempotent on orderId.

### FUNC-005 — Farmer product deletion hard-deletes listings referenced by orders
- Severity: P2 | Category: Functional
- Files: `backend/src/controllers/farmer.controller.ts` `deleteProduct` (`prisma.productListing.delete`); `backend/prisma/schema.prisma` `OrderItem.listing` relation (no `onDelete`, default Restrict)
- Impact: any listing that appears in an order item causes a Prisma FK restriction error surfaced as HTTP 500 with a generic message; listings with no orders vanish, destroying the `Review.listing` and report targets (SetNull softens those) and breaking historical analytics that join `order_items.listing`. The listing snapshot keeps display data, but joins/counters degrade.
- Fix: switch to soft delete (`status: REMOVED`, `deletedAt`) as already modeled by `ListingStatus.REMOVED`, and reserve hard delete for listings with zero order items.

### FUNC-006 — Duplicate ratings possible under concurrent submissions
- Severity: P2 | Category: Functional
- Files: `backend/src/services/rating.service.ts` `submitTransactionRating` (pre-check `findFirst` outside the create transaction; `catch (err.code === 'P2002')` maps to DUPLICATE_RATING)
- Impact: two concurrent submissions for the same (buyer, order, target) both pass the pre-check and both insert; the `P2002` catch can never fire because the schema defines no unique constraint (DB-001). Farmer/worker averages then double-count one purchase.
- Fix: add the unique constraint (see DB-001) and keep the catch as the authoritative conflict path.

### FUNC-007 — OTP generation and comparison hygiene
- Severity: P2 | Category: Functional
- Files: `backend/src/services/auth.service.ts` `registerUser`, `resendOTPUser`, `forgotPassword` (`Math.floor(100000 + Math.random() * 900000)`), `verifyOTPUser` (`user.otpCode !== cleanCode` string compare)
- Impact: OTPs come from a non-cryptographic RNG and registration OTPs are compared non-constant-time against a plaintext column; the delivery OTP path, by contrast, correctly uses `crypto.randomInt` and `timingSafeEqual`. Combined with the identifier-keyed limiter only, this weakens brute-force resistance for the register/resend OTP surface.
- Fix: use `crypto.randomInt` for all OTPs, compare with `timingSafeEqual`, and persist per-user attempt counters for register OTP as done for the delivery OTP.

### FUNC-008 — Account enumeration through verify/resend OTP responses
- Severity: P3 | Category: Functional
- Files: `backend/src/services/auth.service.ts` `verifyOTPUser`/`resendOTPUser` (404 "User account not found."), while `forgotPassword` deliberately returns a generic message
- Impact: the OTP endpoints behave as an existence oracle for phone/email identifiers, undermining the enumeration protection implemented for password recovery.
- Fix: return the same generic "if an account exists, a code was sent" shape for resend/verify when the user is missing (keeping OTP failure distinct only for existing accounts).

### FUNC-009 — Product search loads the full catalog and resolves cities per listing
- Severity: P3 | Category: Functional
- Files: `backend/src/services/buyer.service.ts` `searchProducts` (`findMany` without take/skip; then `Promise.all(dbListings.map(async l => { const geo = await resolveCityByCoordinatesOrName(...) }))`; sorting and `limit` applied after mapping)
- Impact: latency and memory grow linearly with catalog size; each listing triggers an extra city-resolution query (N+1), and rating batch lookups are the only aggregate safeguard. The API `limit` parameter does not bound the database read.
- Fix: push ordering/limit into SQL (or keyset pagination like the post service), batch the city resolution per distinct origin, and cache resolved cities.

### FUNC-010 — Unbounded list endpoints across buyer/farmer/admin surfaces
- Severity: P3 | Category: Functional
- Files: `backend/src/services/buyer.service.ts` `getBuyerOrders` (findMany, no take/skip), `getBuyerNotifications`, `getSavedFarmers`, `getBuyerCart`; `getBuyerDashboardOverview` (all buyer orders with `items + deliveryJob + payment` includes); `backend/src/controllers/farmer.controller.ts` `getMyProducts`, `getFarmerOrders`, `getFarmerEarnings` (all order items with nested order/listing includes); `backend/src/services/admin.service.ts` `getBuyers` (includes every `buyerOrders` row); `backend/src/services/message.service.ts` `getConversationMessages` (`take: 100`, no cursor)
- Impact: responses and query cost grow without bound for high-volume accounts (farmers with years of order items, admins listing buyers), risking timeouts and payload bloat; message history silently truncates at 100 messages with no paging cursor.
- Fix: add limit/offset or cursor pagination to each list endpoint (the admin product/farmer/worker/order lists already demonstrate the pattern) and aggregate dashboard sums in SQL.

### FUNC-011 — Query parameter validation gaps on public discovery endpoints
- Severity: P3 | Category: Functional
- Files: `backend/src/controllers/buyer.controller.ts` `handleSearchProducts` (`sortBy` cast unchecked — invalid values silently behave as distance sort; `minPrice/maxPrice` silently dropped when unparsable), `handleGetNearbyFarmers` (`radius` accepted with no upper bound; service clamps to 2000 km only)
- Impact: clients receive distance-ordered results while believing a sort/filter was applied; unbounded radius parameters pass through to the geospatial service, and numeric filters fail silently instead of returning 400.
- Fix: validate `sortBy` against the allowed set and reject malformed numeric filters with 400; cap radius explicitly in the controller.

### FUNC-012 — Farmer product creation silently mis-categorizes and stores asymmetric coordinates
- Severity: P3 | Category: Functional
- Files: `backend/src/controllers/farmer.controller.ts` `createProduct` — unknown `categoryId` falls back to "first category found"; pickup assignment is `pickupLatitude: validatedPickup ? validatedPickup.latitude : profile.farmLatitude` but `pickupLongitude: pickupLongitude ?? profile.farmLongitude`
- Impact: a typo'd category silently files produce under an arbitrary category instead of returning 400; when only one coordinate is supplied the code asserts the pair (throwing) only when either is present — but the latitude line reads the validated pair while the longitude line reads the raw body value, so any future partial-input path persists mismatched farm-latitude/body-longitude coordinates that corrupt distance ranking and dispatch pickup points.
- Fix: reject unknown categories explicitly and derive both pickup coordinates from the single validated pair.

### FUNC-013 — Dispatch fabricates pickup address and conflates units with kilograms
- Severity: P3 | Category: Functional
- Files: `backend/src/services/dispatch.service.ts` `dispatchOrder` (`pickupAddress = ... ? `${farmName}, Addis Ababa Hub` : 'Farmer Collection Point, Addis Ababa'`; `totalWeightKg = items.reduce((sum, item) => sum + Number(item.quantity))`)
- Impact: couriers see an "Addis Ababa Hub" pickup label for farms in other regions, and capacity filtering treats quantity in the listing's unit (box, bunch, kg) as kilograms, so motorcycle capacity checks and `requiredCapacityKg` are wrong for non-kg units.
- Fix: derive the pickup address from the farmer profile market/city and compute weight from a per-listing unit weight (or persist `weightPerUnitKg`) instead of quantity.

### FUNC-014 — Admin verification fabricates missing profiles with default data
- Severity: P3 | Category: Functional
- Files: `backend/src/services/admin.service.ts` `verifyFarmer` (creates profile with `farmName: "${fullName}'s Farm"`, coordinates 9.0320/38.7482) and `verifyWorker` (creates profile with `vehicleType: 'MOTORCYCLE'`)
- Impact: verifying a user id that has no profile silently mints profile rows with invented farm location and vehicle class; those rows then feed geospatial farmer discovery (fake coordinates near Addis) and worker capacity matching.
- Fix: return 404 for missing profiles instead of synthesizing them, or route the creation through the real onboarding submission data.

### FUNC-015 — Socket.IO server has no chat namespace; messaging is polling-only
- Severity: P3 | Category: Functional
- Files: `backend/src/socket.ts` (implemented events: `admin:fleet:join/leave`, `tracking:join/leave`, `worker:location`, `tracking:batch`), `backend/src/routes/message.routes.ts` (HTTP-only conversation endpoints)
- Impact: messages persist and history is retrievable, but there is no realtime delivery/read-receipt channel; if the frontend expects Socket.IO chat (the dependency and server exist), conversations update only via refetch. No duplicate-persistence or loss bug — this is a completeness gap.
- Fix: either add authenticated chat rooms (join conversation after participant check, emit `message:new`/`message:read`) or document HTTP polling as the contract and remove unused client expectations.

### FUNC-016 — Conversation creation race and unconditional 201 semantics
- Severity: P3 | Category: Functional
- Files: `backend/src/services/message.service.ts` `startOrGetConversation` (findUnique then create, no P2002 retry/upsert), `backend/src/controllers/message.controller.ts` `startOrGetConversation` (always `res.status(201)`)
- Impact: two concurrent "start conversation" requests for the same buyer/farmer pair can both miss the lookup; the second create violates `Conversation(buyerId, farmerId)` unique and surfaces as 500. Additionally, retrieving an existing conversation returns 201 Created.
- Fix: wrap creation in an upsert/unique-conflict retry and return 200 for the already-existing pair.

### FUNC-017 — Support tickets have no operator resolution path
- Severity: P3 | Category: Functional
- Files: `backend/src/routes/buyer.routes.ts` `/support`, `farmer.routes.ts` `/support`, `worker.routes.ts` `/support` (submission only); `backend/src/routes/admin.routes.ts` (no support/ticket endpoints); schema `SupportTicket.reply`
- Impact: buyers/farmers/workers can raise tickets with a `reply` column, but no admin endpoint lists or answers them; tickets accumulate unanswered.
- Fix: add admin list/reply endpoints or remove the feature from the clients.

### FUNC-018 — Stock edits can fall below outstanding reservations
- Severity: P3 | Category: Functional
- Files: `backend/src/controllers/farmer.controller.ts` `updateProduct` (`stockQuantity` validated only as `>= 0`), `backend/src/services/logistics/inventory.service.ts` `commitReservation`/`releaseReservation` (GREATEST(0, ...) clamps)
- Impact: a farmer can lower `stockQuantity` under `reservedQuantity` for listings holding pending orders; later commits clamp to zero, so the ledger drifts (reservations never fully released) and buyers' paid orders can under-deliver without any error.
- Fix: reject stock updates that would make `stockQuantity - reservedQuantity < 0`, or auto-cancel affected pending reservations transactionally.

### FUNC-019 — Maintenance-mode middleware performs a settings read per API request
- Severity: P3 | Category: Functional
- Files: `backend/src/app.ts` (`app.use('/api', async (req, res, next) => { ... const settings = await getPlatformSettings(); ... })`)
- Impact: every authenticated API call pays a platform-settings database roundtrip before route dispatch (plus `getPlatformSettings` calls inside product/order/payment handlers), adding latency and DB load under normal traffic.
- Fix: cache the settings snapshot with a short TTL and invalidate on superadmin settings updates (the rating service already demonstrates the cache pattern).

### FUNC-020 — CORS/Socket origin policy admits credential-bearing requests without origin checks
- Severity: P3 | Category: Functional
- Files: `backend/src/app.ts` (cors callback returns `callback(null, true)` for missing origin; `credentials: true`), `backend/src/socket.ts` `isOriginAllowedForSocket` (returns true when origin is absent)
- Impact: non-browser clients can attach cookie-based session credentials without any origin validation. This is deliberate for mobile/server-to-server, but combined with cookie access tokens it widens CSRF-adjacent exposure; the CSP `connect-src https: wss:` is also permissive.
- Fix: keep the no-origin allowance but require `SameSite`/`__Host-` cookie discipline and tighten CSP connect-src to explicit origins in production.

### DB-001 — Review model lacks the unique constraint its duplicate handling expects
- Severity: P2 | Category: Database
- File: `backend/prisma/schema.prisma` `model Review` (indexes only on listingId, orderId, targetUserId composite) vs `backend/src/services/rating.service.ts` P2002 handler
- Impact: nothing stops two rows with the same (reviewerId, orderId, targetUserId); duplicate ratings are only prevented by a racy application check (FUNC-006).
- Fix: add `@@unique([reviewerId, orderId, targetUserId, targetRole])` (and keep a partial unique for listing-scoped reviews if that path stays).

### DB-002 — OTPs are stored in plaintext in two places with divergent verification paths
- Severity: P2 | Category: Database
- File: `backend/prisma/schema.prisma` `User.otpCode/otpExpiresAt` and `model OTPVerification` (`code String`, index `(userId, isUsed)` only)
- Impact: registration OTP lives in `users.otpCode` (verified against that column, never against `OTPVerification`), while password reset OTP lives only in `otp_verifications`; codes are unhashed, database-readable, and the register path never expires old `OTPVerification` rows beyond the column's timestamp.
- Fix: keep a single hashed OTP store keyed by (userId, purpose) with expiry/attempts columns, and verify both flows against it.

### DB-003 — Payment gateway reference is non-unique and resolution uses fragile suffix matching
- Severity: P2 | Category: Database
- Files: `backend/prisma/schema.prisma` `model Payment` (`gatewayReference String?` with no `@unique`/index), `backend/src/services/payment.service.ts` `resolvePaymentTarget`/`finalizePaymentSuccess` fallback (`order.findFirst({ where: { OR: [{ id: { endsWith: rawSuffix } }, { id: txRef }] } })`)
- Impact: `findFirst` on a non-unique reference can resolve to an unintended row after retries, and the fallback matches on the last six characters of an order UUID — the generated txRef embeds those characters in uppercase while UUIDs are lowercase, so the fallback mostly misses (webhook returns 404 for payments whose row was superseded) and, when it does match, six hex characters of entropy can collide with another order.
- Fix: make `gatewayReference` unique per active attempt (or store attempts keyed by unique txRef) and resolve exclusively through that column; drop the suffix fallback.

### DB-004 — Missing indexes for the hot search and reporting queries
- Severity: P2 | Category: Database
- Files: `backend/prisma/schema.prisma` (`ProductListing` has farmerId/categoryId/status/pickup indexes only; `Order` lacks a `createdAt` index; `Notification` has `(userId, status)` only; `SupportTicket` has no status index; `CashReconciliation` has no jobId index)
- Impact: buyer search filters `name contains / description contains / farmer.fullName contains` (case-insensitive) plus category and status with no trigram/GIN index — these are sequential scans; the admin weekly chart filters `orders.createdAt` range without an index; unread-notification counts filter `readAt: null`; reconciliation lookups by job scan.
- Fix: add a composite `(status, categoryId)` index on `product_listings`, a pg_trgm GIN index for name/description search, `orders(created_at)`, partial `notifications(userId) WHERE readAt IS NULL`, and `cash_reconciliations(jobId)`.

### DB-005 — Schema drift: `revokedAt` referenced by code but absent from RefreshToken
- Severity: P2 | Category: Database
- Files: `backend/prisma/schema.prisma` `model RefreshToken`; `backend/src/services/admin.service.ts` (three `revokedAt` writes)
- Impact: this is the schema-side root cause of FUNC-001; it also signals that no compile-time or migration check guards field usage in raw `updateMany` payloads.
- Fix: align schema and code (add the column with a migration, or remove the writes) and add a generated-client type test over the mutation payloads.

### DB-006 — Category deletion is structurally blocked for any category in use
- Severity: P3 | Category: Database
- Files: `backend/prisma/schema.prisma` (`ProductListing.category` and `PricingRule.category` relations default Restrict), `backend/src/routes/admin.routes.ts`/`superadmin.routes.ts` `DELETE /categories/:id`
- Impact: deleting a category referenced by a listing or pricing rule raises an FK error surfaced as 500 with a generic message, and `Category.isActive` already models soft-deactivation — the destructive route contradicts the model.
- Fix: implement deletion as `isActive: false` (and reassignment of listings) rather than row deletion.

### DB-007 — CashReconciliation.jobId has no foreign key to DeliveryJob
- Severity: P3 | Category: Database
- File: `backend/prisma/schema.prisma` `model CashReconciliation` (`jobId String?` with only the worker relation)
- Impact: reconciliation records can reference nonexistent jobs (no referential check), complicating COD audit joins and orphan cleanup.
- Fix: add the relation with SetNull, or validate job existence at write time.

### DB-008 — Lifecycle states modeled as free-text strings instead of enums
- Severity: P3 | Category: Database
- Files: `backend/prisma/schema.prisma` — `User.onboardingStatus String`, `SupportTicket.status/category`, `ShipmentOrder.status`, `DeliveryConfirmation.cargoCondition/resolutionStatus`, `ShipmentPickup.cargoCondition/status`, `TransportSettlement.status`, `FarmerWithdrawal.status`, `Payment`-adjacent `FarmerWithdrawal` strings
- Impact: invalid states (`"APROVED"`, arbitrary onboarding strings) are accepted by the database; the codebase compensates with ad hoc uppercase/allow-list parsing, but typos silently fall through to default branches.
- Fix: promote these to Prisma enums (the order/delivery/shipment enums show the pattern) or add CHECK constraints in migrations.

### DB-009 — Nullable `Review.targetRole` forces OR-filtered rating aggregation
- Severity: P3 | Category: Database
- Files: `backend/prisma/schema.prisma` `model Review` (`targetRole RatingTargetRole?`), `backend/src/services/rating.service.ts` `buildRoleFilter`/`getFarmerSummariesBatch` (OR over targetRole null/legacy listing-owner attribution)
- Impact: farmer summaries must union direct-target reviews with legacy listing-attributed reviews; every aggregation query and cache key carries this branching, and a review with `targetUserId` set but role null is attributed through the listing join, which is fragile if listings are later removed.
- Fix: backfill `targetUserId`/`targetRole` for legacy rows and make both columns required for new writes.

### DB-010 — User identifier nullability relies on application-level enforcement only
- Severity: P3 | Category: Database
- File: `backend/prisma/schema.prisma` `model User` (`email String? @unique`, `phone String? @unique`)
- Impact: the "at least one identifier" rule lives only in `updateUserProfile`; the database accepts users with neither identifier, which the auth resolution layer (`resolveUserIdentifier`) cannot address.
- Fix: add a CHECK constraint (`email IS NOT NULL OR phone IS NOT NULL`) or enforce uniqueness of a computed identifier column.

### DB-011 — Destructive migrations without archival paths
- Severity: P3 | Category: Database
- Files: `backend/prisma/migrations/20261204_remove_transport_provider_role/migration.sql` (DROPs `transport_drivers`, `transport_vehicles`, `transport_provider_profiles`; drops `shipments.assignedProviderId/assignedVehicleId/assignedDriverId` and `transport_settlements.providerId`); `backend/prisma/migrations/20261215_enable_postgis_geospatial/rollback.sql` (DROPs `user_locations`, `delivery_location_history`, and all geography columns)
- Impact: applying the removal migration permanently discards provider/driver/vehicle history and prior assignment columns with no backup table; running the PostGIS rollback destroys all live and breadcrumb location telemetry.
- Fix: precede drops with archive tables (`*_archive`) or verified-empty assertions, and gate the rollback script behind an explicit data-preserving export step.

### DB-012 — Future-dated migration folder names
- Severity: P4 | Category: Database
- File: `backend/prisma/migrations/` (folders dated 2026-04 through 2026-12, `migration_lock.toml` present)
- Impact: names imply a 2026 timeline; while Prisma orders by applied timestamps, the folder labels invite misreading of chronology during reviews and make "newest migration" ambiguous for humans.
- Fix: none required functionally; optionally rename with real creation dates in a fresh baseline.

### DB-013 — Heavy includes and per-row aggregation in list paths (N+1-adjacent)
- Severity: P3 | Category: Database
- Files: `backend/src/services/buyer.service.ts` `getBuyerDashboardOverview` (all orders with items/deliveryJob/payment includes), `backend/src/controllers/farmer.controller.ts` `getFarmerOrders`/`getFarmerEarnings` (all matching order items each including nested order + listing + images), `backend/src/services/admin.service.ts` `getBuyers` (every buyer row includes every order row), `getDashboardOverview` (fetches full order rows to sum totals instead of SQL aggregates)
- Impact: dashboard/earnings queries transfer and hydrate entire histories per request; totals that could be `groupBy`/`aggregate` calls are computed in Node over full row sets.
- Fix: replace with `aggregate`/`groupBy` queries, bounded `take`, and counts via `_count` relations (the admin product/farmer lists already show the correct pattern). Post/comment/like and messaging unread-count paths were verified as already batched.

### DB-014 — Message persistence and conversation bump are not atomic
- Severity: P4 | Category: Database
- Files: `backend/src/services/message.service.ts` `sendMessage` and `startOrGetConversation` (sequential `chatMessage.create` then `conversation.update` awaits)
- Impact: a crash between the two writes leaves a persisted message with a stale conversation `lastMessageText/lastMessageAt`, so inbox ordering diverges from thread contents until the next message.
- Fix: wrap both writes in one `prisma.$transaction`.

### MOCK-001 — Notification providers report success when unconfigured
- Severity: P2 | Category: Code Quality (mock in production path)
- Files: `backend/src/services/notification.service.ts` `sendEmail` (returns `{ success: true, messageId: 'mock-brevo-...', mocked: true }` when `BREVO_API_KEY` absent), `sendSMS` (returns `{ success: true, mocked: true }` when neither Geez nor Ethio Telecom keys exist)
- Impact: with missing credentials the API tells callers (including `sendOTPVerification` and `resetPasswordWithCode`) that OTP delivery succeeded; users never receive codes and cannot verify or recover accounts. This executes in any environment, including a production deployment that forgot the env vars — there is no production guard analogous to the payment service's `CHAPA_NOT_CONFIGURED` failure.
- Fix: fail closed in production (throw or return `success: false` with a clear code) and surface a health/config check for provider keys.

### MOCK-002 — Payment gateway silently degrades to sandbox simulation outside production
- Severity: P2 | Category: Code Quality
- Files: `backend/src/services/payment.service.ts` `initializeChapaPayment` (falls through to `SIMULATED` checkout URL whenever the key is missing/malformed and `NODE_ENV !== 'production'`), `verifyTransactionWithChapaApi` (auto-verifies any txRef in non-production when key absent), `backend/src/controllers/payment.controller.ts` `handleSimulatePayment` (production-guarded)
- Impact: staging/demo/UAT deployments that omit `NODE_ENV=production` can "complete" orders with no gateway interaction, so integration sign-off can happen against a simulated payment path while logs show only warnings.
- Fix: require an explicit `CHAPA_SANDBOX_MODE=true` opt-in for the simulated path rather than inferring it from NODE_ENV, and log a structured config-degradation event.

### MOCK-003 — Test-environment worker synthesis inside the dispatch service
- Severity: P3 | Category: Code Quality
- File: `backend/src/services/dispatch.service.ts` `dispatchOrder` (fallback candidate loop keyed on `process.env.NODE_ENV === 'test'`, treating workers without location timestamps as fresh at coordinates 9.02/38.76)
- Impact: production business logic contains a branch that invents worker freshness/position for synthetic users; a mis-set NODE_ENV would let dispatch assign workers whose real location is unknown.
- Fix: move the synthetic-candidate behavior into the test fixture layer (inject candidates or seed real location rows as the delivery suite already does).

### MOCK-004 — Hardcoded corridor labels, incentive pricing, and carbon figures
- Severity: P3 | Category: Code Quality
- File: `backend/src/services/dispatch.service.ts` `getAvailableCorridorBatches` (`originRegion: 'Shewa / Oromia Agricultural Belt'`, `destinationZone: 'Metropolitan Commercial Core'`, `corridorIncentive = 120 + (n-2)*60`, `carbonSaved = distSaved * 0.192`)
- Impact: couriers see fabricated corridor geography regardless of actual pickup/dropoff cities, and payout bonuses/carbon metrics are constants not derived from `PricingRule`/`TransportRate` governance; settlement math shown to workers cannot be audited.
- Fix: derive region labels from the cities/markets on the clustered jobs and source the bonus and carbon coefficients from governed configuration.

### MOCK-005 — Placeholder product images returned by APIs
- Severity: P3 | Category: Code Quality
- Files: `backend/src/services/buyer.service.ts` (dashboard items, verifiedItems imageUrl fallback `'/images/prod_tomatoes.jpg'`), `backend/src/services/admin.service.ts` (`topProducts`/`recentOrders` image fallbacks), `backend/src/services/category.service.ts` `resolveCategoryImage` consumers
- Impact: listings without photos and admin dashboards serve a static tomato asset as if it were the farmer's produce — misleading product presentation rather than an empty-state.
- Fix: return `null` (or an explicit category icon flag) and let clients render an empty state.

### MOCK-006 — Seeder ships default credentials and prints them
- Severity: P3 | Category: Code Quality
- File: `backend/src/scripts/seed.ts` (`ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin@AgriMarket2026!'`, `USER_PASSWORD || 'User@AgriMarket2026!'`; summary logs print each account phone/email with its password)
- Impact: a production seed run permitted via `ALLOW_PRODUCTION_SEED=true` would create a SUPERADMIN with a publicly-known password and print it to logs; the prod guard blocks the default path but the fallback credentials remain in source.
- Fix: require the env vars (abort when unset) and never log passwords.

### MOCK-007 — Dev admin bypass header with a default shared secret
- Severity: P3 | Category: Code Quality
- File: `backend/src/middleware/requireAuth.ts` (`DEV_BYPASS_SECRET = process.env.DEV_BYPASS_SECRET || 'agrimarket_dev_2026'`; gate requires non-production plus `ENABLE_DEV_ADMIN_BYPASS === 'true'`)
- Impact: any non-production deployment (including internet-reachable staging) that sets only the opt-in flag gains a header-based SUPERADMIN impersonation with a source-committed secret, and `sub: 'dev-admin'` bypasses the DB user checks (services already sanitize `dev-` actor ids, showing awareness of the hazard).
- Fix: remove the bypass from shared middleware or require a random per-run secret and log every use.

### MOCK-008 — In-memory post media fallback route
- Severity: P4 | Category: Code Quality
- Files: `backend/src/services/post.service.ts` `getFallbackMediaAsset`/`inMemoryAssetStore` usage, `backend/src/routes/post.routes.ts` `GET /media/:filename`
- Impact: the public route can serve post images from a process-local store populated by prior uploads; restarts lose assets, and multiple instances serve inconsistent media, though path traversal (`..`/`/`) is blocked.
- Fix: serve media exclusively from Cloudinary and restrict the fallback route to test builds.

### MOCK-009 — Legacy withdrawal history embedded in KYC document JSON
- Severity: P4 | Category: Code Quality
- File: `backend/src/controllers/farmer.controller.ts` `getFarmerEarnings` (reads `verificationDocuments.withdrawals`, filters against `FarmerWithdrawal` references, merges both)
- Impact: payout history partially lives inside a JSON blob intended for verification documents, duplicating the dedicated `FarmerWithdrawal` ledger and complicating financial audit.
- Fix: one-time migrate legacy entries into `farmer_withdrawals` and read only the ledger.

### MOCK-010 — Webhook signature fallback secret `'dev'` in non-production
- Severity: P3 | Category: Code Quality
- File: `backend/src/services/payment.service.ts` `verifyChapaWebhookSignature` (`candidateSecrets.push('dev')` when no configured secrets and not production)
- Impact: any non-production deployment accepts webhooks signed with the literal string `dev`, so payment state transitions can be driven by third parties on staging environments.
- Fix: require a configured secret in all environments and reject unsigned/unconfigured webhooks with 503-style config errors.

### TEST-001 — No test framework; default `npm test` runs 8 of 20 suites
- Severity: P2 | Category: Testing
- Files: `backend/package.json` (`test` script lists boundary, auth, location, delivery, onboarding, cloudinary, superadmin, routes-auth only; the remaining suites exist only under `test:buyer`, `test:admin`, `test:social`, `test:messaging`, `test:guest`, `test:error`, `test:corridor`, `test:logistics`, `test:e2e:logistics`, `test:geospatial`, `test:ai`, `test:google`)
- Impact: buyer/order/payment, social/reputation, messaging, moderation, corridor, logistics, and AI suites never run in the default pipeline; regressions in those flows pass CI. Suites are ad hoc scripts with hand-rolled `assert` counters and `process.exit`, so there are no reporters, retries, or per-test isolation.
- Fix: adopt vitest/jest (the suites already export runnable functions and use identical request helpers) and include every suite in the default command.

### TEST-002 — Tests share one real PostgreSQL database with global fixtures
- Severity: P2 | Category: Testing
- Files: `backend/src/tests/delivery.test.ts` (upserts fixed-phone workers, resets other jobs/reconciliations globally), `backend/src/tests/admin.test.ts` (requires seeded SuperAdmin `+251911223344` to exist and asserts metrics > 0), `backend/src/tests/buyer.test.ts` (asserts public-overview counts derived from any DB content)
- Impact: suite outcomes depend on seed state and on execution order; `admin.test` fails on an empty database for data reasons rather than code reasons; parallel execution is unsafe; the delivery suite mutates worker state (`updateMany` setting locations ONLINE) that other suites observe.
- Fix: provision per-suite schema/database or transactions with rollback, seed the SuperAdmin fixture inside the suite, and assert deltas rather than absolute counts.

### TEST-003 — Authorization exercised with locally minted JWTs, not real sessions
- Severity: P3 | Category: Testing
- Files: `backend/src/tests/buyer.test.ts`, `delivery.test.ts`, `admin.test.ts`, `social-reputation.test.ts` (`jwt.sign({ sub, role }, JWT_SECRET)`), while `auth.test.ts` covers credential flows at the service layer
- Impact: RBAC and role rejection are covered (401/403 assertions present), but token expiry, refresh-rotation-in-request-context, cookie flows, and revoked-token behavior via HTTP are only partially covered (`routes-auth.test.ts` aside), so session middleware regressions can slip through.
- Fix: add HTTP-level tests that register/login, rotate, revoke, and then call protected routes with the resulting cookies/tokens.

### TEST-004 — Socket.IO transport and room authorization are untested
- Severity: P2 | Category: Testing
- Files: `backend/src/tests/geospatial-tracking.test.ts` (exercises location service and mocked routing servers, not socket connections), `backend/src/socket.ts` (no suite imports `socket.io-client` despite it being a dependency)
- Impact: JWT handshake rejection, tokenVersion revocation, `tracking:join` participant/admin/worker/farmer authorization, worker GPS ingestion acks, and Redis adapter fallback have zero coverage; a regression would silently break live tracking for buyers.
- Fix: add a suite that starts the HTTP server with the socket server and asserts connect/deny plus room join allow/deny for each role against seeded jobs.

### TEST-005 — Payment-critical negative paths are untested
- Severity: P2 | Category: Testing
- Files: `backend/src/tests/buyer.test.ts` (covers initialize → signed failed webhook → retry → simulate-success on one order), no other payment coverage across the 20 suites
- Impact: untested behaviors include duplicate success webhook delivery (double inventory commit path of FUNC-004), gateway amount/currency mismatch rejection in `verifyTransactionWithChapaApi`, webhook with invalid signature returning 401, `finalizePaymentFailure` actually restoring `reservedQuantity` (the suite asserts only HTTP 200 for the failed webhook), and COD reconciliation amount correctness (delivery suite asserts a record exists, not its value).
- Fix: extend the buyer/payment coverage with those assertions, including reading `product_listings.reservedQuantity` before/after each step as the suite already does for creation.

### TEST-006 — Object-level authorization coverage is uneven
- Severity: P3 | Category: Testing
- Files: `backend/src/tests/buyer.test.ts` (order/address ownership asserted), `delivery.test.ts` (cross-worker job update rejected 403, competing accept 409), `social-reputation.test.ts` (rating eligibility/duplicate paths), `messaging-approval.test.ts` (no non-participant conversation access test)
- Impact: untested BOLA surfaces include messaging history/send for a non-participant buyer, farmer editing/deleting another farmer's listing or order status, buyer cancelling another buyer's order, rating update on another buyer's review, and superadmin role-change/provision misuse. Handlers do enforce these checks (verified in code), but no test pins them.
- Fix: add cross-account negative tests for each of those endpoints.

### TEST-007 — Error-handling and guest tests run against mock req/res objects
- Severity: P3 | Category: Testing
- Files: `backend/src/tests/error-handling.test.ts`, `backend/src/tests/guest-browsing.test.ts` (`createMockReq`/`createMockRes` shims invoking middleware and controllers directly)
- Impact: middleware/controller behavior is verified in isolation from the Express pipeline (no body parsing, error routing, cookie parsing, or rate limiter interaction), so status-code and error-shape regressions caused by app wiring are not caught by these suites.
- Fix: duplicate the key assertions against the real server instance as other suites do.

### TEST-008 — Social/moderation suites are excluded from the default run
- Severity: P3 | Category: Testing
- Files: `backend/src/tests/social-reputation.test.ts`, `messaging-approval.test.ts` (assertion maps verified), `backend/package.json` (`test` script omits them)
- Impact: post duplicate-submission guards, like/unlike recount transactions, comment moderation tiers, rating edit-window expiry, duplicate-rating conflict, and report escalation thresholds run only when invoked manually.
- Fix: include them in the default test command (see TEST-001).

### TEST-009 — Zero-coverage operational areas
- Severity: P3 | Category: Testing
- Files: absence verified against route maps in `admin.routes.ts`, `superadmin.routes.ts`, `logistics.routes.ts`, `payment.routes.ts` and the suite list
- Impact: untested paths include admin order-status transitions (`PATCH /admin/orders/:id/status`), intercity approval decisions (`decideIntercityApproval`), dispute/incident resolution and settlement payout endpoints, superadmin backup health/snapshot, user provisioning/role changes/session revocation, category create/update/delete, pricing-rule updates, reservation-expiry reaper (`releaseExpiredReservations` is never invoked by a test), and refund behavior (no endpoint exists — FUNC-002).
- Fix: prioritize approval/dispute/settlement and the reservation reaper (time-travel by injecting `reservationExpiresAt`), then the governance endpoints.

### TEST-010 — Suite-level error swallowing weakens failure reporting
- Severity: P4 | Category: Testing
- File: `backend/src/tests/delivery.test.ts` (`catch (err) { console.error(...); failed++; }` around the whole suite body; several `⚠️ SKIP` branches when fixtures are missing), `backend/src/tests/admin.test.ts` (assertions tied to seeded metric magnitudes)
- Impact: an early fixture failure collapses the remaining assertions into a single failure count (masking which checks ran), and skipped branches let the suite pass without exercising offer-competition or incident paths; admin assertions can pass vacuously whenever seeded data satisfies numeric thresholds unrelated to the code under test.
- Fix: fail fast on fixture errors, convert skips into explicit failures, and assert computed deltas instead of seed-dependent magnitudes.

---

## Verified positives (for balance)

- Order placement is genuinely atomic: stock reservation via guarded raw SQL, snapshot creation, payment/approval/quotation writes, and cart clearing share one transaction; idempotency keys are unique and cross-account conflicts return 409.
- Inventory cannot oversell under concurrency (`(stockQuantity - reservedQuantity) >= qty` conditional update), and expired unpaid reservations are released by a guarded reaper with per-order re-checks.
- Payment success/failure paths commit payment + order + inventory in one transaction, verify amount and currency against the gateway, and treat intercity approval gating correctly.
- Delivery lifecycle enforces a transition map, timing-safe delivery OTP with attempt cap and expiry, proof-of-delivery requirements, COD reconciliation auto-creation, and worker isolation checks.
- Ratings require completed orders with verified participation; summaries are Redis-cached with batched farmer lookups; posts/comments/likes use keyset pagination, transactional counter recounts, and deduped engagement notifications.
- Messaging unread counts are computed with one `groupBy` (no N+1), and conversation access requires participant or admin role.
- Auth implements rotating refresh-token families with reuse detection, tokenVersion revocation, password policy, phone normalization, and enumeration-safe password recovery.

## Finding count by severity

| Severity | Count | IDs |
|---|---|---|
| P1 | 1 | FUNC-001 |
| P2 | 17 | FUNC-002, FUNC-003, FUNC-004, FUNC-005, FUNC-006, FUNC-007, DB-001, DB-002, DB-003, DB-004, DB-005, MOCK-001, MOCK-002, TEST-001, TEST-002, TEST-004, TEST-005 |
| P3 | 31 | FUNC-008 through FUNC-020 (13), DB-006, DB-007, DB-008, DB-009, DB-010, DB-011, DB-013 (7), MOCK-003, MOCK-004, MOCK-005, MOCK-006, MOCK-007, MOCK-010 (6), TEST-003, TEST-006, TEST-007, TEST-008, TEST-009 (5) |
| P4 | 5 | DB-012, DB-014, MOCK-008, MOCK-009, TEST-010 |

Total findings: 54 — FUNC-001…FUNC-020 (20 functional), DB-001…DB-014 (14 database), MOCK-001…MOCK-010 (10 mock/placeholder/hardcoded), TEST-001…TEST-010 (10 testing).

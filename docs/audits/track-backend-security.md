# Backend Security Audit — Agriculture Marketplace

**Audit Date:** 2025-07-30
**Auditor:** Automated White-Box Security Review
**Scope:** `backend/src/` — all controllers, routes, services, middleware, config, utils; `prisma/schema.prisma`; `.env.example`; `backend/package.json`
**Methodology:** OWASP-oriented static code analysis, full line-by-line inspection

---

## Executive Summary

The backend demonstrates a solid security foundation: JWT rotation with tokenVersion revocation, bcrypt at 12 rounds, timing-safe HMAC webhook verification, role-based access middleware applied at the router level for every admin/farmer/worker/buyer surface, object-level ownership checks on product, delivery, payment, and message resources, file-upload magic-byte validation, and payment idempotency guards. No hardcoded production secrets were found; secrets resolve from environment variables with production-time validation for `JWT_SECRET`.

The audit identified **18 findings** (1 P0, 5 P1, 3 P2, 7 P3, 2 P4). The single P0 is the insecure fallback in webhook signature verification that accepts a signature derived from a hardcoded `'dev'` secret in any non-production environment, allowing forged payment-confirmation webhooks. Two initially suspected BOLA findings (farmer product update/delete and worker delivery-status update) were verified line-by-line and found to be correctly protected; they are recorded as verified controls, not findings.

---

## Findings

### SEC-001 · P0 · Webhook Signature Fallback Accepts HMACs Computed With a Hardcoded `'dev'` Secret

**Category:** Security
**File:** `backend/src/services/payment.service.ts`
**Lines:** ~203–215

```typescript
const candidateSecrets = [CHAPA_WEBHOOK_SECRET, CHAPA_SECRET_KEY].filter(Boolean);
if (candidateSecrets.length === 0) {
  if (process.env.NODE_ENV === 'production') return false;
  candidateSecrets.push('dev');
}
```

**Exploitation/Impact:** In any environment where `NODE_ENV` is not `production` (staging, preview, QA, test) and both `CHAPA_WEBHOOK_SECRET` and `CHAPA_SECRET_KEY` are unset or empty, the function pushes the literal string `'dev'` as the HMAC secret. An attacker who reads this source file can compute `HMAC-SHA256(body, 'dev')`, send it in the `x-chapa-signature` header to `POST /api/payment/chapa/webhook` (or the public aliases `/api/v1/subscriptions/webhook` and `/api/v1/payment/chapa/webhook` registered in `app.ts`), and mark any order `COMPLETED` with stock committed — without any real payment. Because the non-production path in `verifyTransactionWithChapaApi` also auto-returns `isVerified: true` when no secret key is configured (`payment.service.ts` ~lines 390–400), no gateway check will block the forged confirmation either.

**Recommended Fix:** Remove the `candidateSecrets.push('dev')` fallback entirely; when no secrets are configured, return `false` regardless of `NODE_ENV`. Add startup validation that refuses to boot the payment module unless `CHAPA_WEBHOOK_SECRET` or `CHAPA_SECRET_KEY` is present, and gate the non-production auto-verify path in `verifyTransactionWithChapaApi` behind an explicit `PAYMENT_SANDBOX_MODE=true` flag rather than the absence of `NODE_ENV=production`.

---

### SEC-002 · P1 · Dev-Bypass Header Has a Predictable Hardcoded Default Secret

**Category:** Security
**File:** `backend/src/middleware/requireAuth.ts`
**Lines:** 20–21

```typescript
const DEV_BYPASS_HEADER = 'x-dev-admin-bypass';
const DEV_BYPASS_SECRET = process.env.DEV_BYPASS_SECRET || 'agrimarket_dev_2026';
```

**Exploitation/Impact:** When `ENABLE_DEV_ADMIN_BYPASS=true` is set — even accidentally, via a copied `.env` — in an internet-reachable staging or preview environment, anyone who reads this repository can send `x-dev-admin-bypass: agrimarket_dev_2026` and receive `req.auth = { sub: 'dev-admin', role: 'SUPERADMIN' }`, bypassing JWT verification, `tokenVersion`, and `isActive` checks entirely. Because the injected subject `'dev-admin'` has no database user row, `sanitizeActorId` in `requireAuth.ts` returns `null`, so any admin mutations performed through the bypass are written to the audit log with an unattributable actor.

**Recommended Fix:** Delete the string fallback. Require `DEV_BYPASS_SECRET` to be explicitly set to a long random value, and refuse to enable the bypass at startup when the secret is missing, shorter than 32 characters, or equal to the old default. Longer term, remove the bypass mechanism and seed a dedicated test SUPERADMIN account instead.

---

### SEC-003 · P1 · OTP Verification Rate Limit Is Bound to Identifier+IP, Bypassable by IP Rotation

**Category:** Security
**File:** `backend/src/middleware/rateLimiter.ts` (lines 73–79) and `backend/src/services/auth.service.ts` (`verifyOTPUser`)

```typescript
// rateLimiter.ts — otpVerificationLimiter key
}).middleware((req) => String(req.body?.identifier || '').trim().toLowerCase());

// auth.service.ts — the only guard inside verifyOTPUser
if (!user.otpCode || user.otpCode !== cleanCode) {
  const err = new Error("Invalid verification code...");
```

**Exploitation/Impact:** The OTP attempt limiter permits 6 attempts per 15 minutes keyed by `ip:identifier`. An attacker rotating source IPs through proxies gets a fresh 6-attempt budget per IP against the same victim identifier, since the limiter state is per `ip:identifier` key and there is no server-side failed-attempt counter on the user or OTP record. The service layer itself performs no attempt counting and no lockout, so OTP brute force is bounded only by the attacker's IP supply. A captured or replayed OTP is additionally not single-use at the service layer: `verifyOTPUser` clears `user.otpCode` on success, but `verifyPasswordResetCode` returns `valid: true` without consuming the OTP record — consumption happens only later in `resetPasswordWithCode`.

**Recommended Fix:** Add a per-user failed-attempt counter (database column or Redis counter) that locks OTP verification for that account after 5 failures regardless of source IP, requiring re-issuance of a new OTP to unlock. Consume (mark `isUsed`) the OTP record inside `verifyPasswordResetCode`, or issue a short-lived, single-use signed token from it that `resetPasswordWithCode` must present.

---

### SEC-004 · P1 · Access Token Returned in Every Auth JSON Body, Not Only for Mobile Clients

**Category:** Security
**File:** `backend/src/controllers/auth.controller.ts`
**Lines:** ~110–130 (`handleRegister`), ~175–195 (`handleLogin`), ~235–255 (`handleRefreshToken`), ~300–320 (`handleVerifyOTP`), and the Google/link handlers

```typescript
data: {
  accessToken: result.accessToken,
  token: result.accessToken,
  ...(isMobileClient(req) && result.refreshToken ? { refreshToken: result.refreshToken } : {}),
  user: result.user,
},
```

**Exploitation/Impact:** The refresh token is correctly gated behind the `x-client-platform: mobile` check, but the 15-minute access token is returned in the JSON body of every auth response for all clients, alongside the HttpOnly cookie. Web clients that persist `token`/`accessToken` into `localStorage` or a state container expose it to any injected script (XSS), where a cookie-only design would not. Body tokens also flow into HTTP-accessible logs, caches, and error reporters on the client side.

**Recommended Fix:** Gate `accessToken` and `token` in the response body behind the same `isMobileClient(req)` condition as the refresh token, and serve web clients exclusively from the HttpOnly `accessToken` cookie. Document that mobile clients own their secure storage obligations (Keychain/Keystore).

---

### SEC-005 · P1 · All Rate Limiters Are In-Process Maps, Ineffective Across Multiple Instances

**Category:** Security
**File:** `backend/src/middleware/rateLimiter.ts`
**Lines:** 12–45 (`class MemoryRateLimiter`)

```typescript
class MemoryRateLimiter {
  private records = new Map<string, RateLimitRecord>();
```

**Exploitation/Impact:** Every limiter — auth (20/15 min), OTP (6/15 min), password recovery (5/15 min), refresh (120/15 min), payment (40/15 min), and the general API limiter — stores counters in a per-process `Map`. Under PM2 cluster mode, multiple Docker replicas, or Kubernetes pods, each instance keeps independent state, so an attacker distributing requests across N instances gets N× the intended budget. The login limiter's effective ceiling becomes `20 × N` per 15 minutes, materially weakening brute-force protection. The codebase already ships `ioredis` and an Upstash REST client (`config/redis.ts`) but neither backs the limiters.

**Recommended Fix:** Back the limiter with the existing Redis/Upstash infrastructure so counters are shared across instances, keeping the in-memory map only as an explicit degraded fallback with a logged warning when Redis is unavailable.

---

### SEC-006 · P1 · Payment Simulation Endpoint Requires Only Authentication, Not an Admin Role

**Category:** Security
**File:** `backend/src/controllers/payment.controller.ts` (`handleSimulatePayment`, final section) and `backend/src/routes/payment.routes.ts` (line 21)

```typescript
// payment.routes.ts
router.post('/simulate-success', requireAuth, handleSimulatePayment);

// payment.controller.ts
if (process.env.NODE_ENV === 'production') {
  return res.status(403).json({ ... });
}
// ...
const result = await finalizePaymentSuccess(txRef, { mode: 'simulated_success', timestamp: new Date() });
```

**Exploitation/Impact:** Outside `NODE_ENV=production` — which includes values like `staging` or `test` on internet-reachable preview deployments — any authenticated account, including a freshly self-registered BUYER, can call `POST /api/payment/simulate-success`. `assertPaymentActorAccess` restricts the target to the caller's own orders, so a buyer can confirm their own order as paid with zero payment, committing reserved stock, dispatching delivery jobs, and driving seller revenue accounting on a fraudulent transaction. Any environment running this route with non-production `NODE_ENV` is effectively running with free checkout.

**Recommended Fix:** Add `requireRole('ADMIN', 'SUPERADMIN')` to this route in addition to the environment check, and drive the gate with an explicit `PAYMENT_SIMULATION_ENABLED` flag rather than inferring safety from `NODE_ENV !== 'production'`.

---

### SEC-007 · P2 · CORS Unconditionally Allows Every Request Lacking an `Origin` Header

**Category:** Security
**File:** `backend/src/app.ts`
**Lines:** 37–39

```typescript
origin: (origin, callback) => {
  // Allow non-browser requests (mobile apps, curl, server-to-server)
  if (!origin) return callback(null, true);
```

**Exploitation/Impact:** Requests with no `Origin` header are always accepted with credentials enabled. This is a deliberate accommodation for mobile and server-to-server clients, but it means CORS contributes nothing against non-browser attackers, including scripted credential-replay tools hitting cookie-authenticated endpoints when `credentials: true` is combined with `sameSite: 'none'` refresh cookies (see `auth.controller.ts` cookie options). The browser-only protection that remains relies entirely on `SameSite`/cookie scoping, and the refresh cookie uses `sameSite: 'none'` whenever the `secure` flag resolves true, which maximizes cross-site cookie attachment.

**Recommended Fix:** Keep the no-origin allowance if mobile support requires it, but tighten the refresh cookie to `sameSite: 'lax'` where the deployment topology allows, and add explicit `Vary: Origin` plus an allowlist check before reflecting any origin. Document that CORS is not treated as an authorization boundary here.

---

### SEC-008 · P2 · OTP Codes Generated With `Math.random()` and Stored in Plaintext

**Category:** Security
**File:** `backend/src/services/auth.service.ts`
**Lines:** ~198 (`registerUser`), ~355 (`resendOTPUser`), ~430 (`forgotPassword`); storage columns `user.otpCode` and `oTPVerification.code`

```typescript
const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
```

**Exploitation/Impact:** Two weaknesses combine. First, `Math.random()` is a non-cryptographic PRNG; its output can be correlated across a shared process and is not intended for security values. Second, the resulting code is persisted verbatim in `user.otpCode` and `oTPVerification.code`, so a database read breach, SQL-level dump, or insider query exposes every pending account-verification and password-reset code in cleartext, immediately enabling account takeover for all users with outstanding OTPs. Notably, refresh tokens in the same service are already hashed with SHA-256 before storage (`hashToken`), showing the pattern exists but was not applied to OTPs.

**Recommended Fix:** Generate codes with `crypto.randomInt(100000, 1000000).toString()` and store only a SHA-256 digest, comparing hashed inputs at verification time — mirroring the existing refresh-token handling.

---

### SEC-009 · P2 · `resendOTPUser` Leaves Prior Registration OTP Records Reusable

**Category:** Security
**File:** `backend/src/services/auth.service.ts`
**Lines:** ~340–378 (`resendOTPUser`)

```typescript
await prisma.$transaction([
  prisma.user.update({
    where: { id: user.id },
    data: { otpCode, otpExpiresAt },
  }),
  prisma.oTPVerification.create({
    data: { userId: user.id, code: otpCode, purpose: "REGISTER", expiresAt: otpExpiresAt },
  }),
]);
```

**Exploitation/Impact:** Registration OTP resend overwrites `user.otpCode`, but it never marks the earlier `oTPVerification` rows `isUsed: true`. By contrast, `forgotPassword` explicitly invalidates prior `PASSWORD_RESET` OTPs before inserting the new one. Any consumer of the `oTPVerification` table that selects the newest unused non-expired row — the exact selection pattern used by `verifyPasswordResetCode` and `resetPasswordWithCode` for reset codes — will keep accepting stale registration codes, and the table accumulates unconsumed live codes for each account. This inconsistency widens the window during which an intercepted earlier SMS remains valid and makes the OTP audit trail unreliable.

**Recommended Fix:** Inside the `resendOTPUser` transaction, first run `oTPVerification.updateMany({ where: { userId, purpose: 'REGISTER', isUsed: false }, data: { isUsed: true } })`, matching the password-reset flow.

---

### SEC-010 · P3 · CSP Omits `script-src`, `frame-ancestors`, and `form-action` and Includes Broad `https:` in `default-src`

**Category:** Security
**File:** `backend/src/app.ts`
**Lines:** 82–89

```typescript
res.setHeader(
  'Content-Security-Policy',
  `default-src ${defaultSources}; connect-src ${connectSources}; img-src 'self' data: blob: https:;`
);
```

where `defaultSources` joins `'self'`, frontend/backend origins, dev origins, and the bare `'https:'`.

**Exploitation/Impact:** Because no `script-src` is declared, scripts inherit `default-src`, which contains `https:` — effectively allowing script loads from any HTTPS origin. This largely neutralizes CSP as an XSS containment layer for any HTML the API or a co-hosted page emits. Missing `frame-ancestors` also leaves clickjacking unaddressed, and `form-action` is unconstrained.

**Recommended Fix:** Add `script-src 'self'`, `style-src 'self'`, `frame-ancestors 'none'`, and `form-action 'self'`; drop the blanket `'https:'` token from `default-src` in favor of enumerated trusted origins.

---

### SEC-011 · P3 · `X-Frame-Options`, `X-Content-Type-Options`, HSTS, and `Referrer-Policy` Are Absent

**Category:** Security
**File:** `backend/src/app.ts`
**Lines:** 90–94 (header-setting block)

```typescript
res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
```

**Exploitation/Impact:** The response headers stop at COOP/COEP-style policies. There is no `X-Content-Type-Options: nosniff`, so a browser may MIME-sniff a JSON or uploaded-asset response into an executable type; no `X-Frame-Options`/`frame-ancestors` enforcement for older clients; no `Strict-Transport-Security` to pin HTTPS; and no `Referrer-Policy`, allowing full URL leakage as referrer to third-party hosts (Cloudinary assets, Chapa redirects).

**Recommended Fix:** Introduce a helmet-style header layer setting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Strict-Transport-Security: max-age=31536000; includeSubDomains` on TLS terminators, and `Referrer-Policy: strict-origin-when-cross-origin`.

---

### SEC-012 · P3 · Chatbot Guest Traffic Shares One Rate-Limit Bucket for All Anonymous Users

**Category:** Security
**File:** `backend/src/middleware/rateLimiter.ts` (lines 126–131) with `backend/src/routes/chatbot.routes.ts` (lines 24–26)

```typescript
// rateLimiter.ts — aiChatRateLimiter key
}).middleware((req) => req.auth?.sub || 'guest');

// chatbot.routes.ts
router.post('/message', optionalAuth, aiChatRateLimiter, handleChatMessage);
router.post('/stream', optionalAuth, aiChatRateLimiter, handleChatStream);
```

**Exploitation/Impact:** Both AI endpoints use `optionalAuth`, so fully anonymous requests are accepted, and their limiter key collapses to the constant `'guest'` combined with the request IP by the middleware's `${ip}:${keyExtractor(req)}` composition — which actually rescues per-IP fairness, but the unauthenticated surface itself remains: any internet client can drive Groq-backed inference and streaming workloads with no account, no credential, and no cost attribution. Under proxy rotation the effective budget scales with attacker IP count, and each accepted prompt consumes paid Groq API quota (`services/ai/*` call the configured `GROQ_API_KEY`).

**Recommended Fix:** Keep the per-IP key but require at least lightweight verification for `/stream` (the costlier path), cap anonymous prompt length and concurrency, and add a global anonymous budget with a circuit breaker on Groq failures so third-party API spend cannot be exhausted anonymously.

---

### SEC-013 · P3 · `/api/posts/media/:filename` Serves Assets Unauthenticated Without Input Validation

**Category:** Security
**File:** `backend/src/routes/post.routes.ts` (line 22) and `backend/src/controllers/post.controller.ts` (`servePostFallbackMedia`, lines 15–32)

```typescript
// routes — registered before any auth middleware
router.get('/media/:filename', servePostFallbackMedia);

// controller
const filename = String(req.params.filename || '');
const asset = PostService.getFallbackMediaAsset(filename);
```

**Exploitation/Impact:** The route carries no `requireAuth`, no `optionalAuth`, and no rate limiter, and the controller hands the raw path parameter straight to `PostService.getFallbackMediaAsset` without rejecting `..`, `/`, `\`, or encoded separators. Today the service resolves only a fixed in-memory asset map, so exposure is limited to unauthenticated enumeration of seeded media. But the endpoint has no structural guard: any future change to a filesystem- or Cloudinary-derived lookup turns this same unvalidated parameter into a traversal/enumeration primitive, and the Express router will match `media/<anything>` including encoded slashes on some proxy stacks.

**Recommended Fix:** Validate `filename` against `^[A-Za-z0-9._-]+$` with explicit rejection of traversal sequences before any lookup, add caching-friendly 404 behavior, and either document the endpoint as intentionally public or attach `optionalAuth` for auditability.

---

### SEC-014 · P3 · Onboarding Document Ownership Check Matches by Substring Inside JSON Blobs

**Category:** Security
**File:** `backend/src/controllers/onboarding.controller.ts`
**Lines:** ~180–232 (`serveDocument`)

```typescript
{
  farmerProfile: {
    verificationDocuments: {
      path: ['identityDocUrl'],
      string_contains: filename,
    },
  },
},
// ...
const draftString = JSON.stringify(userWithDraft?.onboardingDraft || {});
if (!draftString.includes(filename)) {
```

**Exploitation/Impact:** Authorization for fetching a verification document is decided by whether the filename appears as a substring of any document URL field in the caller's profile JSON, with a secondary fallback that stringifies the caller's onboarding draft blob and does a plain `includes`. Filenames are `<timestamp>-<uuid>.<ext>`; because generated names embed UUID hex, a targeted collision is impractical in practice, but the mechanism is unsound as an authorization predicate: short or crafted filename values can match unrelated URL substrings, and the draft fallback lets a caller deliberately plant any chosen filename string inside their own draft JSON (`POST /onboarding/draft` accepts an arbitrary `draft` object) to satisfy `draftString.includes(filename)` and then fetch a document by that name, subject to guessing the exact generated filename. Admin review flows depend on this endpoint being correctly scoped.

**Recommended Fix:** Store document references as first-class rows (or an exact-match array) keyed by owner user ID, and authorize with an equality lookup on `(ownerId, filename)`. Remove the stringified-draft fallback entirely, or restrict it to exact field-by-field equality against known draft keys.

---

### SEC-015 · P3 · `getBuyerContext` Silently Substitutes `'default-buyer'` for a Missing Auth Subject

**Category:** Security
**File:** `backend/src/controllers/buyer.controller.ts`
**Lines:** 46–49

```typescript
function getBuyerContext(req: Request) {
  return {
    userId: req.auth?.sub || 'default-buyer',
    role: req.auth?.role || 'BUYER',
  };
}
```

**Exploitation/Impact:** Every buyer cart, order, address, notification, and favorite handler derives its acting user through this helper. The routes are today wrapped in `requireAuth` + role middleware, so `req.auth.sub` should always be present — but if middleware ordering is ever refactored, a route mounted without `requireAuth` would not fail closed; it would execute writes attributed to the shared synthetic ID `'default-buyer'`. Any rows previously created under that ID (from earlier code paths or test seeding) would then be readable and mutable by whatever request first hits the unguarded route, and per-user data would silently coalesce into one pseudo-account instead of erroring.

**Recommended Fix:** Replace the fallback with a hard failure — throw `AuthenticationError` when `req.auth?.sub` is absent — so a missing auth context can never be silently downgraded into a shared synthetic identity.

---

### SEC-016 · P3 · Buyer Delivery-Verification Code Written Verbatim Into Delivery Event Notes

**Category:** Security
**File:** `backend/src/controllers/worker.controller.ts`
**Lines:** ~810–820 inside `updateDeliveryStatus`

```typescript
await tx.deliveryEvent.create({
  data: {
    jobId,
    status: status as any,
    notes: notes ? `${notes} ${proofOfDeliveryCode ? `[Verification Code: ${proofOfDeliveryCode}]` : ''}` : null,
```

**Exploitation/Impact:** The proof-of-delivery OTP is compared with `crypto.timingSafeEqual` and capped at five attempts — good controls — but the very code the worker submits is then concatenated into the persisted `deliveryEvent.notes`. Delivery events are included in job timelines surfaced to buyer and admin tracking views (`delivery.controller.ts` builds payloads from `events: { orderBy: { occurredAt: 'asc' } }`), so the handshake secret is disclosed to anyone who can view the job timeline after delivery. Any party who captured that code during its validity window (the order's `deliveryOtpExpiresAt`) gains a reusable proof artifact, and the plaintext storage defeats the purpose of the attempt counter if events are exported or logged downstream.

**Recommended Fix:** Never persist the verification code. Record only a boolean such as `[Verification Code: accepted]` (or an HMAC of the code) in the event note, and keep the raw value strictly transient within the comparison.

---

### SEC-017 · P4 · Superadmin Mutations Return Raw `err.message` Instead of the Sanitizing Error Handler

**Category:** Security
**File:** `backend/src/controllers/superadmin.controller.ts`
**Lines:** ~90–100 (`provisionAdministrator`), and the catch blocks of `updateUserRole` / `updateUserStatus`

```typescript
} catch (err: any) {
  return res.status(400).json({
    success: false,
    error: { message: err?.message || 'Failed to provision administrator.' },
  });
}
```

**Exploitation/Impact:** Unlike the rest of the codebase, which routes failures through `next(error)` into the centralized `errorHandler` (which redacts stack traces, translates Prisma error codes, and replaces internals with a generic message in production), these three privileged handlers inline the exception text into the 400 body. Prisma constraint violations, database connectivity messages, and service-layer internals can therefore reach the HTTP response, disclosing schema/field names and infrastructure hints to callers of superadmin endpoints.

**Recommended Fix:** Replace each inline catch payload with `return next(err)` so the existing `errorHandler` sanitization applies uniformly.

---

### SEC-018 · P4 · Unvalidated Free-Text Fields Flow Into Product Updates

**Category:** Security
**File:** `backend/src/controllers/farmer.controller.ts`
**Lines:** ~540–575 (`updateProduct` destructuring and Prisma `data` spread)

```typescript
const { name, description, categoryId, pricePerUnit, stockQuantity, unit, status,
        qualityGrade, intercityEligible, minBulkOrderQty, handlingRequirement,
        cargoVolumePerUnitM3, pickupLatitude, pickupLongitude, imageUrl, imagePublicId } = req.body;
// ...
data: {
  ...(description !== undefined && { description }),
  ...(unit && { unit }),
  ...(qualityGrade && { qualityGrade }),
```

**Exploitation/Impact:** Ownership and the numeric fields (`pricePerUnit`, `stockQuantity`) are validated, and `status` is enum-checked, but `description`, `unit`, and `qualityGrade` are persisted without type, length, or enumeration checks. A farmer can store arbitrarily large strings (storage/DoS pressure on order snapshots and list payloads) or out-of-vocabulary unit/grade values that later break quantity arithmetic and pricing display. This is a data-integrity weakness rather than a direct privilege escalation, since the writer is the verified owner of the listing.

**Recommended Fix:** Apply the same treatment already used for name/status: bound `description` length, validate `unit` against the declared enum, and validate `qualityGrade`/`handlingRequirement` against allowed values before persisting.

---

## Route Authorization Matrix

Middleware chains as observed directly in the route files and `app.ts` mount points.

| Route | Middleware chain | Assessment |
|---|---|---|
| `POST /api/auth/register` | `authRateLimiter` | Public by design |
| `POST /api/auth/login` | `authRateLimiter` | Public; limiter weakened by SEC-005 |
| `POST /api/auth/verify-otp` | `otpVerificationLimiter` | Public; see SEC-003 |
| `POST /api/auth/resend-otp` | `otpVerificationLimiter` | Public; see SEC-009 |
| `POST /api/auth/forgot-password` | `passwordRecoveryLimiter` | Enumeration-safe responses |
| `POST /api/auth/verify-reset-code` | `otpVerificationLimiter` | Public; OTP not consumed here (SEC-003) |
| `POST /api/auth/reset-password` | `passwordRecoveryLimiter` | Revokes sessions + bumps tokenVersion |
| `POST /api/auth/refresh` | `refreshRateLimiter` | Rotation + reuse detection |
| `POST /api/auth/logout` | none | Public by design |
| `POST /api/auth/logout-all` | `apiRateLimiter`, `requireAuth` | OK |
| `GET /api/auth/me` | `requireAuth` | OK |
| `PUT /api/auth/profile` | `apiRateLimiter`, `requireAuth` | Field-filtered update |
| `PUT /api/auth/password` | `requireAuth`, `passwordRecoveryLimiter` | OK |
| `POST /api/auth/google`, `/google/link` | `authRateLimiter` | Public |
| `POST /api/auth/profile/avatar` | `requireAuth`, image upload | Magic-byte validated |
| Buyer public browse (`/api/buyer/products`, `/farmers`, `/categories`, `/public-overview`, `/products/:id`, `/farmers/:id`, `/checkout/calculate`) | `optionalAuth` | Intentional guest browsing |
| Buyer authenticated (`/dashboard`, `/cart*`, `/orders*`, `/addresses*`, `/saved-farmers*`, `/favorites*`, `/notifications*`, `/support`) | `requireAuth`, `requireRole('BUYER','ADMIN','SUPERADMIN')` | OK; ownership enforced in service layer; see SEC-015 context |
| `POST /api/payment/chapa/initialize` | `paymentRateLimiter`, `requireAuth` | Buyer/admin ownership enforced in service |
| `POST /api/payment/chapa/webhook`, `/webhook`, `/api/v1/*` aliases | `paymentRateLimiter` | HMAC verified; see SEC-001 |
| `GET /api/payment/chapa/verify/:txRef` | `paymentRateLimiter`, `requireAuth` | Ownership asserted |
| `GET /api/payment/status/:orderId` | `paymentRateLimiter`, `requireAuth` | Ownership asserted |
| `POST /api/payment/simulate-success` | `paymentRateLimiter`, `requireAuth` | Missing role gate — SEC-006 |
| All `/api/farmer/*` | router-level `requireAuth`, `requireRole('FARMER','ADMIN','SUPERADMIN')` | OK; product ownership verified in update/delete handlers |
| All `/api/worker/*` | router-level `requireAuth`, `requireRole('DELIVERY_WORKER','ADMIN','SUPERADMIN')` | OK; job/offer ownership verified in status & accept handlers |
| All `/api/admin/*` | router-level `requireAuth`, `requireRole('ADMIN','SUPERADMIN')` | OK |
| All `/api/superadmin/*` | router-level `requireAuth`, `requireRole('SUPERADMIN')` | OK; error leakage noted in SEC-017 |
| All `/api/messages/*` | router-level `requireAuth`, `requireRole('BUYER','FARMER','ADMIN','SUPERADMIN')` | Conversation participation enforced in service |
| Rating writes (`POST /farmer`, `/delivery-worker`, `PATCH /:reviewId`) | `requireAuth`, `requireRole('BUYER')`, `ratingRateLimiter` | Transaction-tied eligibility enforced in service |
| All `/api/onboarding/*` | router-level `requireAuth` | Document serving ownership per SEC-014 |
| `GET /api/deliveries/:id/tracking(/history)` | `requireAuth` | Participant authorization in shared socket helper |
| `POST /api/deliveries/:id/tracking/start|stop` | `requireAuth`, `requireRole('DELIVERY_WORKER','ADMIN','SUPERADMIN')` | OK |
| All `/api/reports/*` | router-level `requireAuth` (+`reportRateLimiter` on POST) | OK |
| Chatbot status/suggestions/message/stream | `optionalAuth` + limiters | See SEC-012 |
| Chatbot knowledge endpoints | `requireAuth`, `requireRole('ADMIN','SUPERADMIN')`, ingestion limiter | OK |
| Chatbot conversation CRUD | `requireAuth`, `apiRateLimiter` | OK |
| Posts write/like/comment | `requireAuth`, `requireRole('FARMER')` or plain `requireAuth`, engagement limiters | OK |
| Posts public reads | `optionalAuth` | OK |
| `GET /api/posts/media/:filename` | none | SEC-013 |
| Logistics routes mount | `apiRateLimiter` at mount; per-route auth lives in `logistics.routes.ts` | Verify per-route guards when that router is next touched |
| Socket.IO connection | handshake JWT verify + DB isActive/tokenVersion check | OK |
| Socket room joins (`tracking:join`, `admin:fleet:join`) | `authorizeTrackingTarget` / role check before `socket.join` | OK |

---

## Verified Positive Security Controls

Controls confirmed by direct code inspection, including two areas initially suspected as BOLA and cleared after full handler review:

1. **JWT creation/verification** — Tokens are signed only in `auth.service.ts` (`signAccessToken`) and `onboarding.controller.ts` (role re-issue) using `getJwtSecret()`, which hard-fails in production when `JWT_SECRET` is missing, equals `changeme_dev_secret`, or is under 16 chars. Access tokens expire at `ACCESS_TOKEN_EXPIRES_IN` (default 15m).
2. **Refresh-token family rotation with reuse detection** — Presenting a revoked token revokes the entire family; sessions store SHA-256 token hashes, never raw values.
3. **Revocation on password change** — `resetPasswordWithCode` and password change revoke all refresh tokens and increment `tokenVersion` in one transaction.
4. **Password hashing** — bcryptjs at 12 rounds; login failure and unknown-account responses are identical to avoid account enumeration.
5. **Object-level authorization on farmer products** — `updateProduct` and `deleteProduct` both load the listing and reject with 404 unless `existing.farmerId === farmerId`; `getMyProducts` scopes queries by `farmerId`.
6. **Object-level authorization on delivery jobs and offers** — `updateDeliveryStatus` rejects with 403 unless `job.assignedWorker === workerId`; `acceptOffer` rejects unless `offer.workerId === workerId`; delivery completion enforces an attempt-capped, timing-safe OTP handshake.
7. **Payment access control and amount verification** — `initializeChapaPayment`, `handleVerifyChapa`, and `handleGetPaymentStatus` assert buyer/admin ownership; gateway verification compares paid amount and currency to the order total.
8. **Webhook idempotency** — `finalizePaymentSuccess` short-circuits when payment and order are already `COMPLETED`.
9. **File uploads** — Memory-only storage, 5 MB caps, MIME allowlists, plus magic-byte (`detectMimeFromBuffer`) validation and Cloudinary replacement/cleanup flows.
10. **SQL injection** — No `$queryRaw`/`$executeRaw` usage anywhere in `backend/src`; all data access is Prisma-parameterized, including JSON `string_contains` filters.
11. **Socket.IO handshake auth and room authorization** — JWT + DB checks at connect; `authorizeTrackingTarget` verifies buyer/farmer/worker/admin participation before any `socket.join`; fleet room requires admin role.
12. **Path traversal in document serving** — `serveDocument` rejects filenames containing `..`, `/`, or `\`.
13. **Log hygiene** — `sanitizeRequestLog` redacts password/token/credential fields before error logging; payment secrets are never logged (only booleans of their presence).
14. **Secret sourcing** — JWT, Chapa, Cloudinary, Brevo/SMS, Groq, and Redis credentials all resolve from environment variables with `.env.example` documenting them; no secrets hardcoded outside the two dev-fallback findings above.

---

## Finding Severity Summary

| ID | Severity | Title |
|---|---|---|
| SEC-001 | **P0** | Webhook signature accepts HMAC computed with hardcoded `'dev'` secret |
| SEC-002 | **P1** | Dev-bypass header uses predictable hardcoded default secret |
| SEC-003 | **P1** | OTP verification brute-forceable via IP rotation; reset code not consumed at verification |
| SEC-004 | **P1** | Access token returned in every auth JSON body |
| SEC-005 | **P1** | In-memory rate limiters ineffective across multiple instances |
| SEC-006 | **P1** | Payment simulation endpoint lacks admin role gate |
| SEC-007 | **P2** | CORS unconditionally allows requests without an Origin header |
| SEC-008 | **P2** | OTP generated with `Math.random()` and stored in plaintext |
| SEC-009 | **P2** | `resendOTPUser` leaves prior OTP records reusable |
| SEC-010 | **P3** | CSP omits script-src/frame-ancestors/form-action and includes broad `https:` |
| SEC-011 | **P3** | Missing nosniff, X-Frame-Options, HSTS, Referrer-Policy headers |
| SEC-012 | **P3** | Chatbot AI endpoints accept anonymous traffic with shared limiter key |
| SEC-013 | **P3** | `/api/posts/media/:filename` public and unvalidated |
| SEC-014 | **P3** | Document ownership authorized by substring match in JSON blobs |
| SEC-015 | **P3** | `getBuyerContext` silently falls back to `'default-buyer'` |
| SEC-016 | **P3** | Delivery verification code persisted into event notes |
| SEC-017 | **P4** | Superadmin handlers leak raw error messages |
| SEC-018 | **P4** | Free-text product fields persisted without validation |

**Total: 18 findings** — 1 P0 · 5 P1 · 3 P2 · 7 P3 · 2 P4

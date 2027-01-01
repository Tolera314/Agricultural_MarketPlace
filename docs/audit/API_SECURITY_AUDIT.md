# AgriMarket Complete API Security Audit & Endpoint Inventory

**Audit Date:** 2027-01-01  
**Framework:** Express `^5.2.1`, Helmet `^8.3.1`, Cookie-Parser, Socket.IO `^4.8.4`  
**Security Baseline:** OWASP API Security Top 10 (2023) & OWASP ASVS v4.0

---

## 1. Global HTTP, CORS, Headers & Middleware Security Posture

### 1.1 Middleware Pipeline ([`backend/src/app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts))
- **Reverse Proxy Trust ([`app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L48))**: `app.set('trust proxy', 1)` trusts the first upstream proxy hop (Render edge proxy) for `req.ip`. Coupled with vulnerable transitive `proxy-addr <= 2.0.7` (`GHSA-jqcg-44mw-7w3h`), spoofed IPv4-mapped IPv6 subnet headers pose an IP-rate-limit bypass risk until dependencies are patched.
- **Security Headers ([`app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L53-L157))**: Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`, HSTS (`max-age=31536000; includeSubDomains; preload` in `production`), `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-site`, and API CSP (`default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'`). Suppresses `X-Powered-By`. Verified passing in `security-headers.test.ts` (12/12 assertions).
- **CORS ([`app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L69-L118) & [`socket.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/socket.ts#L40-L85))**: Removes wildcard subdomain matching (`*.vercel.app` fixed in Phase 2), sets `credentials: true` and `Vary: Origin`. However, fallback host matching (`explicitHosts.add(new URL(configuredFrontend).hostname)`) compares only `.hostname`, permitting plain `http://` from the production hostname if misrouted.
- **Raw Body Preservation ([`app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L161-L167))**: `express.json({ verify })` preserves `(req as any).rawBody` for Chapa HMAC-SHA256 verification. Notice no explicit JSON `limit` (defaults to Express/body-parser `100kb`) and no explicit `urlencoded` parameter limit tuning.
- **Maintenance Gate ([`app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L298-L343))**: Enforced on `/api`, exempting `/auth`, `/admin`, `/superadmin`, `/public/`, `/payment/chapa/webhook`, `/payment/webhook`, and `/v1/`. Note its inline admin JWT bypass verifies against DB (`isActive`, `role`, `tokenVersion`), but lacks `algorithms: ['HS256']`, `iss`, `aud` validation.
- **Error Masking & Correlation ([`errorHandler.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/errorHandler.ts), [`logger.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/utils/logger.ts))**: Assigns `X-Request-Id`, sanitizes credential fields (`password`, `token`, `refreshToken`, `credential`, `otpCode`), and returns normalized `{ success: false, error: { code, message, status } }` without stack traces in production (65/65 unit assertions passed).

---

## 2. Complete API Security Findings (OWASP API Top 10 Mapped)

### `[AUD-P0-001]` Missing CSRF Protection on Cookie-Authenticated Mutating Endpoints (Critical / Confirmed Vulnerability)
- **File & Lines**: [`backend/src/middleware/requireAuth.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/requireAuth.ts#L71-L78), [`backend/src/controllers/auth.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/auth.controller.ts#L53-L79), [`render.yaml`](file:///d:/Final_Project/Agriculture_marketplace/render.yaml#L32-L33)
- **Actual Problem**: When `COOKIE_ONLY_WEB_AUTH=false` (Render production configuration), backend sets both `accessToken` and `agrimarket_refresh` as `HttpOnly; Secure; SameSite=None` cookies, and the Next.js proxy ([`authCookieProxy.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/authCookieProxy.ts)) re-emits them as `SameSite=Lax`. `requireAuth` automatically authenticates any request bearing `req.cookies.accessToken` when no `Authorization: Bearer` header is sent. Neither `app.ts` nor any route enforces CSRF tokens (`csrf-csrf` / double-submit), custom header enforcement, or strict `Origin`/`Sec-Fetch-Site` validation on state-changing requests.
- **Security Impact**: Any malicious site visited by a logged-in buyer, farmer, admin, or superadmin can trigger cross-site `POST`/`PUT`/`PATCH`/`DELETE` form/fetch requests (against Render direct cookies with `SameSite=None`, or top-level POST/GET-adjacent paths if misconfigured), initiating orders, cancelling orders, requesting withdrawals, changing roles, or revoking users—while [`superadmin.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/superadmin.service.ts#L1222) falsely reports `csrfProtected: true`.
- **Reproduction Steps**: Log into the web dashboard; send a cross-origin `POST` from an external origin with `credentials: 'include'` and `Content-Type: text/plain` (simple CORS request, omitting preflight) targeting `/api/buyer/orders/:id/cancel` or `/api/farmer/withdraw`. Cookie `accessToken` is transmitted and `requireAuth` succeeds.
- **Recommended Fix**: Either stop reading `accessToken` from cookies for API calls when Bearer tokens are held in JS memory (`COOKIE_ONLY_WEB_AUTH` Bearer separation + refresh-only `HttpOnly` cookie with CSRF header on `/refresh`), OR enforce strict `Origin` + `Sec-Fetch-Site` + synchronizer/double-submit CSRF token validation on every cookie-authenticated non-`GET/HEAD/OPTIONS` route and remove the hardcoded `csrfProtected: true` lie.
- **Affected Platforms**: Backend + Web.

### `[AUD-P1-002]` Unauthenticated `POST /api/auth/google/link` Bypasses Password Check When `passwordHash` Is Null (High / Confirmed Vulnerability)
- **File & Lines**: [`backend/src/routes/auth.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/auth.routes.ts#L61), [`backend/src/services/auth.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L1497-L1648)
- **Actual Problem**: First, `verifyGoogleCredential` extracts `emailVerified` (`Boolean(payload.email_verified)`) at line 1497 and **never rejects `email_verified === false`**. Second, `POST /api/auth/google/link` has no `requireAuth` guard, and `linkGoogleAccount` writes `if (user.passwordHash) { const valid = await bcrypt.compare(...); ... }` — skipping password validation silently if `user.passwordHash` is `null`!
- **Security Impact**: Any attacker presenting a Google token matching a passwordless account (`passwordHash === null`, e.g., future OAuth/passwordless account state or unverified Google account with matching email) can attach a new Google `sub` and take over the account via `POST /api/auth/google/link`. Also allows unverified Google Workspace/email identities to register verified AgriMarket accounts.
- **Recommended Fix**: Reject Google payloads where `!profile.emailVerified` with 403; reject `linkGoogleAccount` with 400/403 whenever `!user.passwordHash` (requiring authenticated Google/OTP re-verification rather than empty password check).
- **Affected Platforms**: Backend.

### `[AUD-P1-006]` Farmer Self-Pickup `DELIVERED` Transition Bypasses Delivery OTP When `otpCode` Is Omitted (High / Confirmed Vulnerability)
- **File & Lines**: [`backend/src/controllers/farmer.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/farmer.controller.ts#L1239-L1258)
- **Actual Problem**: Inside `PATCH /api/farmer/orders/:id/status`, when transitioning a self-pickup order (`requiresDelivery === false`) to `DELIVERED`, the guard reads:
  `if (orderItem.order.deliveryOtp && otpCode !== undefined && String(otpCode).trim() !== orderItem.order.deliveryOtp)`
  Simply omitting `otpCode` (`undefined`) bypasses the entire PIN check, marks the order `DELIVERED`, and marks COD payments `COMPLETED`.
- **Security Impact**: A farmer can unilaterally mark self-pickup orders as delivered/paid without physical handover or buyer pickup PIN confirmation, falsely crediting farmer earnings ledger balances (`FinancialLedgerService`).
- **Recommended Fix**: Require non-empty `otpCode` matching `orderItem.order.deliveryOtp` with constant-time `timingSafeEqual` and attempt lockout (`deliveryOtpAttempts < 5`) whenever `orderItem.order.deliveryOtp` exists.
- **Affected Platforms**: Backend (affects Web & Mobile self-pickup orders).

### `[AUD-P1-008]` Chapa Webhook Endpoint Shared Under IP Rate Limiter & Critical `proxy-addr` IP-Spoofing CVE (High / Confirmed Defect)
- **File & Lines**: [`backend/src/app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L48, L403, L414-L415), [`backend/src/middleware/rateLimiter.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/rateLimiter.ts#L213-L219), [`backend/src/config/redis.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/config/redis.ts#L173-L201)
- **Actual Problem**: `paymentRateLimiter` (40 requests per 15 min keyed by `${ip}:${req.path}`) wraps `/api/payment` (including `POST /chapa/webhook` and `/webhook`) as well as `/api/v1/payment/chapa/webhook`. During launch traffic spikes, Chapa's fixed webhook egress IPs share one 40 req/15m counter across all customer payments, returning `429 Too Many Requests`. Simultaneously, `app.ts` enables `trust proxy = 1` over `proxy-addr <= 2.0.7` (`GHSA-jqcg-44mw-7w3h`), and Redis `incrementWindowCounter` uses separate `INCR` + `PEXPIRE` HTTP requests (non-atomic: failure between calls leaves infinite keyless TTL).
- **Recommended Fix**: Exclude verified Chapa webhook paths from `paymentRateLimiter` (rely on cryptographic `verifyChapaWebhookSignature` + `timingSafeEqual` + fast idempotent DB checks); upgrade `express`/`proxy-addr`; replace `INCR` + `PEXPIRE` with atomic Upstash Redis pipeline / Lua script.

### `[AUD-P2-001]` JWT Algorithm/Issuer/Audience Omission, Query-String Tokens, and `optionalAuth` Inconsistency (Medium)
- **File & Lines**: [`backend/src/middleware/requireAuth.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/requireAuth.ts#L8-L15, L80-L87, L97, L232, L241), [`backend/src/services/auth.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/auth.service.ts#L127-L133), [`backend/src/app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L318)
- **Actual Problem**: `jwt.verify` omits explicit `algorithms: ['HS256']`, `issuer`, and `audience`; `JWT_SECRET` accepts 16-byte strings in production and is only checked lazily per request instead of fail-fast at startup; `requireAuth` accepts `?token=...` on any GET path matching `.includes('/documents/')` (which logs JWTs in reverse proxy/access logs, even though [`frontend/src/lib/documentAccess.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/documentAccess.ts) correctly uses `Authorization: Bearer`); and `optionalAuth` ignores missing `tokenVersion` even after password reset (`dbUser.tokenVersion > 1`).
- **Recommended Fix**: Enforce `JWT_SECRET.length >= 32` at startup in `index.ts`, pin `algorithms: ['HS256']`, `issuer`, and `audience` on sign/verify, align `optionalAuth` `tokenVersion` check with `requireAuth`, and remove `?token=` query authentication.

### `[AUD-P2-002]` Chapa `txRef` Unencoded Verify Path, Secret Key Webhook Fallback, & Untrusted POD URL Input (Medium)
- **File & Lines**: [`payment.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/payment.service.ts#L390, L482-L530), [`worker.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/worker.controller.ts#L974), [`pricing.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/logistics/pricing.service.ts#L88-L145), [`buyer.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/buyer.service.ts#L1106-L1139)
- **Actual Problem**: `verifyChapaWebhookSignature` falls back to `CHAPA_SECRET_KEY` alongside `CHAPA_WEBHOOK_SECRET`; `verifyTransactionWithChapaApi` builds `/transaction/verify/${txRef}` without `encodeURIComponent(txRef)` and never verifies `data.data.tx_ref === txRef`; `updateDeliveryStatus` persists client-supplied `proofOfDeliveryUrl` without validating an allowlisted Cloudinary/relative upload domain; and `createBuyerOrder` verifies `quotationToken` total cost tolerance (`<= 1.0` ETB) without verifying `originCity`/`destCity` match checkout calculation.
- **Recommended Fix**: Use `CHAPA_WEBHOOK_SECRET` exclusively (never fallback to secret key), URL-encode `txRef` and validate `data.data.tx_ref === txRef`, bind `originCity` & `destCity` + cargo weight in quotation verification, and validate Cloudinary URL allowlist for `proofOfDeliveryUrl` / evidence URLs.

### Positive API Security Controls Verified (False-Positive Exclusions)
- **IDOR / BOLA on Documents, Tracking & Chat**: Verified strong! `serveDocument` ([`onboarding.controller.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/controllers/onboarding.controller.ts#L476-L580)) validates strict filename regex, checks `OnboardingDocument.userId === userId` (or exact JSON leaf equality for legacy records), restricts cross-user access strictly to `ADMIN`/`SUPERADMIN`, and writes `AuditAction.VIEW` logs. `authorizeTrackingTarget` & `authorizeChatParticipant` ([`socket.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/socket.ts#L120-L265)) verify participant ownership for REST & WebSocket rooms.
- **File Uploads**: `upload.ts` keeps files strictly in memory buffers (`5 MB`, `files: 1`), and `detectMimeFromBuffer` ([`cloudinary.service.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/services/cloudinary.service.ts#L46-L88)) inspects binary magic headers for PNG/JPEG/WebP/PDF—blocking renamed `.exe`/HTML payloads (17/17 checks passed). Note: SVG is intentionally excluded, avoiding stored SVG XSS.
- **No Unprotected Dev Bypasses**: `isDevBypassAuthorized` ([`requireAuth.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/requireAuth.ts#L20-L33)) fails closed in `NODE_ENV=production` and requires `ENABLE_DEV_ADMIN_BYPASS=true` + 32+ char constant-time header match (verified in `phase0-security.test.ts`).

---

## 3. Complete REST & WebSocket Endpoint Inventory

Rate-limit defaults per [`rateLimiter.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/middleware/rateLimiter.ts): `apiRateLimiter` = `250 req / 5m per IP`, `authRateLimiter` = `20 req / 15m per IP`, `refreshRateLimiter` = `120 req / 15m per IP`, `passwordRecoveryLimiter` = `5 req / 15m per IP:identifier`, `otpVerificationLimiter` = `6 req / 15m per IP:identifier`, `paymentRateLimiter` = `40 req / 15m per IP:path`, `postRateLimiter` = `15 / 15m per user`, `socialInteractionRateLimiter` = `60 / 5m per user:path`, `ratingRateLimiter` = `20 / 15m per user`, `reportRateLimiter` = `10 / 15m per user`, `aiChatRateLimiter` = `30 / 5m (auth)` or `6 / 10m + 20 / 24h + 300 / 1h global (guest)`.

### 3.1 System & Infrastructure Routes ([`app.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts))
| Method | URL | Auth / Role | Rate Limit | Validation & Ownership | Concerns |
|---|---|---|---|---|---|
| `GET` | `/` | Public | None | None | Low (metadata) |
| `GET` | `/health` | Public | None | None | Clean liveness |
| `GET` | `/health/ready` | Public | None | DB `SELECT 1`, Redis ping, Socket status | Clean readiness |
| `GET` | `/api/public/support-config` | Public | **None** | Reads cached `PlatformSettings` | Unthrottled DB/cache read |
| `GET` | `/api/docs`, `/api/docs/openapi.yaml` | Public | None | Static YAML | Verify visibility policy for prod |
| `POST` | `/api/v1/payment/chapa/webhook`, `/api/v1/subscriptions/webhook` | Public (HMAC) | `paymentRateLimiter` | `verifyChapaWebhookSignature` + Chapa API re-verify | **`P1`** Shared IP rate limit drops bursts; fallback secret |

### 3.2 Authentication & Profile (`/api/auth` — [`auth.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/auth.routes.ts))
| Method | URL | Auth / Role | Rate Limit | Params / Body & Validation | Ownership & Security Concerns |
|---|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public | `authRateLimiter` | Body: `fullName`, `phone`, `email?`, `password` (policy checked) | **`P0`** Issues full session before OTP verify; no DB consent version |
| `POST` | `/api/auth/verify-otp` | Public | `otpVerificationLimiter` | Body: `identifier`, `otpCode` (6-digit SHA-256 + 5-attempt lock) | **`P1`** Throws on email/UUID identifier before DB lookup |
| `POST` | `/api/auth/resend-otp` | Public | `otpVerificationLimiter` | Body: `identifier` | **`P1`** Throws on email/UUID identifier |
| `POST` | `/api/auth/login` | Public | `authRateLimiter` | Body: `identifier`, `password`, `rememberMe?` | **`P0`** Does not verify `user.isVerified` |
| `POST` | `/api/auth/refresh` | Cookie / Body | `refreshRateLimiter` | Cookie `agrimarket_refresh` or body `refreshToken` | Strict family revocation lacks concurrency grace window |
| `POST` | `/api/auth/logout` | Cookie / Body | **None** | Revokes current refresh token & clears cookies | Missing rate limit & CSRF protection |
| `POST` | `/api/auth/logout-all` | `requireAuth` | `apiRateLimiter` | None | Increments `tokenVersion`; self-owned |
| `GET` | `/api/auth/me` | `requireAuth` | **None** | None | Self-owned profile; unthrottled |
| `PUT` | `/api/auth/profile` | `requireAuth` | `apiRateLimiter` | Body: profile contact fields | Self-owned |
| `GET/PUT/PATCH` | `/api/auth/preferences` | `requireAuth` | `apiRateLimiter` | `preferredLanguage` (`en`/`am`/`om`), `orderSmsUpdates` | Self-owned |
| `PUT` | `/api/auth/password` | `requireAuth` | `passwordRecoveryLimiter` | `currentPassword`, `newPassword` | Rotates tokens; self-owned |
| `POST` | `/api/auth/forgot-password` | Public | `passwordRecoveryLimiter` | `identifier` | Enumeration-safe message + SHA-256 OTP |
| `POST` | `/api/auth/verify-reset-code` | Public | `otpVerificationLimiter` | `identifier`, `code` | Returns single-use reset token |
| `POST` | `/api/auth/reset-password` | Public | `passwordRecoveryLimiter` | `identifier`, `resetToken`/`code`, `newPassword` | Revokes all sessions (`tokenVersion++`) |
| `POST` | `/api/auth/google` | Public | `authRateLimiter` | `credential` (code or ID token), `redirectUri?` | **`P1`** Ignores `email_verified === false`; Google signup skips T&C |
| `POST` | `/api/auth/google/link` | **Public** | `authRateLimiter` | `credential`, `password`, `redirectUri?` | **`P1`** Skips password check if `passwordHash === null` |
| `GET` | `/api/auth/google/mobile-callback` | Public | **None** | Query: `code`, `state`, `error` | Validates redirect state; forwards OAuth code to `agrimarket://` |
| `POST/DELETE` | `/api/auth/profile/avatar` | `requireAuth` | **None** | Multipart `avatar` (`uploadMemoryImage` 5MB) | Missing route rate limiter (file upload) |
| `POST/DELETE` | `/api/auth/push-token` | `requireAuth` | `apiRateLimiter` | Expo push `token`, `platform` | Self-owned (`DevicePushToken`) |

*(Note: Self-service `DELETE /api/auth/me` and `GET /api/auth/export` do NOT exist.)*

### 3.3 Onboarding & KYC (`/api/onboarding` — [`onboarding.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/onboarding.routes.ts), global `apiRateLimiter`)
| Method | URL | Auth / Role | Path / Body | Ownership & Concerns |
|---|---|---|---|---|
| `GET` | `/api/onboarding/status` | `requireAuth` | None | Self-owned |
| `POST` | `/api/onboarding/select-role` | `requireAuth` | Body: `role` (`BUYER`/`FARMER`/`DELIVERY_WORKER` only; admin blocked) | Enforces `PENDING_ROLE` state |
| `GET/POST` | `/api/onboarding/draft` | `requireAuth` | Draft JSON stored on `User.onboardingDraft` | Self-owned |
| `POST` | `/api/onboarding/upload` | `requireAuth` | Multipart `file` (5MB PDF/img, magic-byte check) | Creates `OnboardingDocument` bound to `userId` |
| `GET` | `/api/onboarding/documents/:filename` | `requireAuth` | `:filename` strict regex check | Strong IDOR check (`userId` or `ADMIN`/`SUPERADMIN`) + `AuditAction.VIEW` log; **`P2`** accepts `?token=` query string |
| `POST` | `/api/onboarding/submit-farmer` | `requireAuth` | KYC & farm coordinates (`consentedToTerms` required) | Role validated; consent timestamp not stored |
| `POST` | `/api/onboarding/submit-worker` | `requireAuth` | KYC, vehicle, license & `locationConsent` | Post-verification vehicle edits locked |

### 3.4 Public Discovery, Buyer Cart, Orders & Support (`/api/buyer` — [`buyer.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/buyer.routes.ts), global `apiRateLimiter`)
| Method | URL | Auth / Role | Ownership & Security Concerns |
|---|---|---|---|
| `GET` | `/api/buyer/public-overview`, `/testimonials`, `/products`, `/products/:productId`, `/farmers`, `/farmers/nearby`, `/farmers/:farmerId`, `/categories` | `optionalAuth` | Strips unverified farmers & private raw farm coords (uses distance bands); `searchProducts` caps non-price sorts at 250 items |
| `POST` | `/api/buyer/checkout/calculate` | `optionalAuth` | **`P1`** Omits `listing.minOrderQty`, `farmerProfile.verificationStatus`, & multi-farmer origin check |
| `GET` | `/api/buyer/dashboard` | `BUYER`/`ADMIN`/`SUPERADMIN` | Self-scoped metrics |
| `GET/PUT/POST/DELETE` | `/api/buyer/cart`, `/cart/sync` | `BUYER`/`ADMIN`/`SUPERADMIN` | User-scoped `BuyerCartItem`; syncs guest cart |
| `POST` | `/api/buyer/orders` | `BUYER`/`ADMIN`/`SUPERADMIN` | Atomic `reserveStock` + `idempotencyKey` ownership check (`409` on cross-user key reuse); **`P1`** inherits `calculateCheckout` gaps + lacks lat/lng bounds |
| `GET` | `/api/buyer/orders`, `/orders/:orderId` | `BUYER`/`ADMIN`/`SUPERADMIN` | Scoped by `buyerId: ctx.userId` |
| `POST` | `/api/buyer/orders/:orderId/cancel` | `BUYER`/`ADMIN`/`SUPERADMIN` | Scoped by `buyerId`; **`P1`** Chapa-paid orders cancelled without refund & reactivates `PAUSED` listings |
| `GET` | `/api/buyer/orders/:orderId/tracking` | `BUYER`/`ADMIN`/`SUPERADMIN` | Scoped by `buyerId` |
| `GET/POST/PUT/DELETE` | `/api/buyer/addresses`, `/addresses/:addressId` | `BUYER`/`ADMIN`/`SUPERADMIN` | Ownership enforced (`buyerId`) |
| `GET/POST` | `/api/buyer/saved-farmers`, `/saved-farmers/:farmerId/toggle`, `/favorites`, `/favorites/:listingId/toggle` | `BUYER`/`ADMIN`/`SUPERADMIN` | Self-owned |
| `GET/PATCH/POST` | `/api/buyer/notifications`, `/notifications/read-all`, `/notifications/:notifId/read`, `/support` | `BUYER`/`ADMIN`/`SUPERADMIN` | `where: { id, userId }` ownership |

### 3.5 Payments (`/api/payment` — [`payment.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/payment.routes.ts), `paymentRateLimiter`)
| Method | URL | Auth / Role | Validation & Ownership | Concerns |
|---|---|---|---|---|
| `POST` | `/api/payment/chapa/initialize` | `requireAuth` | Verifies `order.buyerId === req.auth.sub` (or admin), `sanitizeReturnUrl` | **`P1`** Child orders of retried cancelled parent stay `CANCELLED`; `paymentRateLimiter` |
| `POST` | `/api/payment/chapa/webhook`, `/webhook` | Public (HMAC) | `timingSafeEqual` HMAC + server-to-server Chapa check | **`P0`** Reactivates cancelled orders & oversells; **`P1`** 40/15m IP limiter; secret fallback |
| `GET` | `/api/payment/chapa/verify/:txRef` | `requireAuth` | `assertPaymentActorAccess` verifies buyer ownership/admin | **`P0`** Same `finalizePaymentSuccess` cancelled-order bug; **`P2`** unencoded `txRef` URL |
| `GET` | `/api/payment/status/:orderId` | `requireAuth` | Verifies `payment.order.buyerId === sub` or admin | Safe |
| `POST` | `/api/payment/simulate-success` | `ADMIN`/`SUPERADMIN` | Double-gated by `NODE_ENV !== 'production'` & `PAYMENT_SIMULATION_ENABLED === 'true'` | Fails closed (`403`) in production (verified in `phase0-security.test.ts`) |

### 3.6 Farmer Operations (`/api/farmer` — [`farmer.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/farmer.routes.ts), `requireAuth` + `requireRole('FARMER','ADMIN','SUPERADMIN')`, `apiRateLimiter`)
| Method | URL | Ownership & Validation | Concerns |
|---|---|---|---|
| `GET` | `/api/farmer/dashboard`, `/analytics`, `/products`, `/products/:id` | Scoped to `farmerId: req.auth.sub` | Clean |
| `POST` | `/api/farmer/upload-image` | Multipart `file` 5MB + magic-byte verify | Lacks tighter upload-specific limiter |
| `POST/PATCH/DELETE` | `/api/farmer/products`, `/products/:id` | Enforces ownership (`farmerId`), positive price, verification/quota check; blocks hard delete if ordered/reserved | Clean |
| `GET/PATCH` | `/api/farmer/orders`, `/orders/:id`, `/orders/:id/status` | Matches `orderItem` with `listing.farmerId === farmerId` | **`P1`** Omitting `otpCode` bypasses self-pickup delivery PIN |
| `GET/POST` | `/api/farmer/earnings`, `/withdraw` | `Serializable` tx + advisory lock (`FinancialLedgerService`) | **`P2`** `getFarmerSettings` returns hardcoded `+251 911 234 567` fallback if phone null |
| `GET/POST/PUT` | `/api/farmer/deliveries`, `/reviews`, `/reviews/:id/reply`, `/profile`, `/settings`, `/notifications*`, `/support` | Self-owned `farmerId` checks throughout | Clean |

### 3.7 Delivery Worker Operations (`/api/worker` — [`worker.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/worker.routes.ts), `requireRole('DELIVERY_WORKER','ADMIN','SUPERADMIN')`, `apiRateLimiter`)
| Method | URL | Ownership & Validation | Concerns |
|---|---|---|---|
| `GET` | `/api/worker/dashboard`, `/offers`, `/corridors/batches`, `/deliveries`, `/deliveries/active`, `/deliveries/:jobId`, `/earnings`, `/reconciliations`, `/profile`, `/notifications` | Scoped by `workerId === req.auth.sub` / `assignedWorker === workerId` | Strict job ownership enforced |
| `POST` | `/api/worker/offers/:offerId/accept`, `/reject`, `/corridors/batches/accept` | Atomic `accept` + daily COD limit + `activeJobCount < 3`; checks `offer.workerId === workerId` | Clean concurrency claim |
| `PATCH` | `/api/worker/deliveries/:jobId/status` | Checks `job.assignedWorker === workerId`, FSM & delivery OTP (`>= 5` attempts locked); **`P2`** COD completion leaves `Payment.status` `PENDING`; unvalidated `proofOfDeliveryUrl` |
| `POST` | `/api/worker/deliveries/:jobId/incident` | Checks `job.assignedWorker === workerId` | **`P2`** `terminateJob=true` sets `DeliveryJob=FAILED` leaving `Order` stalled; lacks idempotency key check |
| `POST` | `/api/worker/deliveries/upload-proof` | Multipart `file` 5MB + magic bytes | Should add per-user upload rate cap |
| `POST` | `/api/worker/reconciliations/submit` | Validates worker cash reconciliation records | Safe |
| `POST` | `/api/worker/dispatch/:orderId` | Extra `requireRole('ADMIN','SUPERADMIN')` gate | Explicitly blocks workers self-dispatching |

### 3.8 Live Delivery Tracking, Intercity Logistics & Geospatial (`/api/deliveries`, `/api/logistics`, `/api/location[s]`)
- **Live Tracking ([`delivery.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/delivery.routes.ts))**: `GET /:deliveryId/tracking`, `GET /:deliveryId/tracking/history`, `POST /:deliveryId/tracking/start`, `POST /:deliveryId/tracking/stop` — all enforce `authorizeTrackingTarget()` (buyer, farmer, assigned worker, or admin only).
- **Logistics ([`logistics.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/logistics.routes.ts))**:
  - Public: `GET /policies/public`, `GET /corridors/public`, `POST /fulfillment/evaluate`, `POST /quotations/calculate` (no separate quota below `apiRateLimiter`).
  - Auth: `GET /quotations/:orderId`, `POST /upload`, Worker (`/worker/earnings`, `/worker/shipments`, `/shipments/available`, `/shipments/:id/{accept,reject,milestone}`), Shared (`/shipments/:id/incidents`, `/shipments/:id`), Farmer (`/shipments/:id/pickups/:pickupId/confirm`, `/farmer/orders`, `/farmer/orders/:orderId/confirm-availability`), Buyer (`/shipments/deliver`, `/shipments/:id/deliver`, `/buyer/orders/:orderId/regenerate-otp`, `/buyer/shipment/:orderId`), and 15 `/admin/*` endpoints strictly gated by `requireRole('ADMIN','SUPERADMIN')`.
  - Concerns: `shipmentService.verifyBuyerDelivery` does not verify `shipment.status` is `IN_TRANSIT`/`ARRIVED`/`UNLOADING` (`P1`); `createShipmentFromOrder` & `consolidation` omit unit weights (`P1`); `adminSettlePayout` omits ledger sync (`P2`).
- **Location ([`location.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/location.routes.ts))**:
  - User (`requireAuth`): `POST /share`, `/update`, `/batch`, `GET /my-latest`, `/me`, `PUT/PATCH /registered`, `DELETE /my-history`, `GET /farmers/nearby`, `/distance`, `/route`, `/search`, `/reverse`.
  - Admin-only (`requireRole('ADMIN','SUPERADMIN')`): `GET /workers/nearby`, `/users/nearby`, `/admin/records`, `/admin/fleet`, `DELETE /admin/records/:id`. Worker GPS telemetry strictly requires active `locationConsentGranted`.

### 3.9 Social, Messaging, Ratings, Reports, Notifications & AI Chatbot
- **Messages ([`message.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/message.routes.ts))**: `BUYER`/`FARMER`/`ADMIN`/`SUPERADMIN` only; `/conversations`, `/conversations/:id`, `/conversations/:id/messages`, `/conversations/:id/read`. Participant ownership verified in `MessageService` & Socket `authorizeChatParticipant`.
- **Posts ([`post.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/post.routes.ts))**: `FARMER` owns CRUD (`/my`, `/upload-image`, `/`, `/:postId`); public `optionalAuth` GET; rate-limited authenticated likes/comments (`socialInteractionRateLimiter`); moderation deletes allowed for comment author, post farmer, or admin.
- **Ratings ([`rating.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/rating.routes.ts))**: Public GET `/farmers/:farmerId`, `/workers/:workerId`; `BUYER` verified-purchase-only submission (`/farmer`, `/delivery-worker`, `PATCH /:reviewId`) throttled by `ratingRateLimiter`.
- **Reports ([`report.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/report.routes.ts))**: Authenticated `POST /`, `GET /my` (`reportRateLimiter`). Private moderation queue restricted to Admin.
- **Notifications ([`notification.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/notification.routes.ts))**: `requireAuth`; GET `/`, PATCH `/read-all`, `/:id/read` scoped to `userId`.
- **AI Chatbot ([`chatbot.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/chatbot.routes.ts))**: Public/auth `GET /status`, `/suggestions`, `POST /message`, `/stream` (`aiChatRateLimiter` + max 10 concurrent guest slots + 500-char guest cap); authenticated personal CRUD on `/conversations*`; Admin/SuperAdmin-only `/knowledge/status` & `/knowledge/ingest` (`aiKnowledgeIngestRateLimiter`).

### 3.10 Admin & SuperAdmin (`/api/admin` & `/api/superadmin` — [`admin.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/admin.routes.ts), [`superadmin.routes.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/routes/superadmin.routes.ts))
- **`/api/admin/*`**: 37 endpoints globally gated by `requireAuth, requireRole('ADMIN','SUPERADMIN')`. Covers dashboard, products moderation, categories, farmer/worker KYC verify, buyer suspend, order status/refund (`P1` DB-only refund issue), intercity approvals, markets, ledger/payments/COD reconciliations/withdrawals, reports, settings/pricing rules, audit logs, moderation queue, support tickets, notifications.
- **`/api/superadmin/*`**: Public `GET /about`; all remaining 29 routes globally gated by `requireAuth, requireRole('SUPERADMIN')` (strict separation verified so `ADMIN` gets `403`), covering user role changes/admin provisioning/session revocation, settings, About CMS/media, cities/markets/routes/commissions, reports, audit logs, `/security` (`P1` hardcoded posture), `/backup/health` & `/backup/snapshot` (`P1` fake backup), notifications.

### 3.11 Socket.IO Event Inventory ([`backend/src/socket.ts`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/socket.ts))
- Handshake rejects query-string tokens (`extractTokenFromSocket`), accepts Bearer / `handshake.auth.token` / cookie, validates JWT & DB `isActive` + `tokenVersion`.
- Client -> Server events with server-side auth/ownership: `admin:fleet:join` (`ADMIN`/`SUPERADMIN` only), `admin:fleet:leave`, `tracking:join` (`authorizeTrackingTarget`), `tracking:leave`, `worker:location` & `tracking:batch` (`DELIVERY_WORKER` only + `locationConsentGranted`), `chat:join` / `chat:message` / `chat:delivered` / `chat:read` (`authorizeChatParticipant`).
- Server -> Client events: `tracking:snapshot`, `tracking:location`, `tracking:status`, `tracking:stopped`, `admin:fleet:location`, `admin:fleet:status`, `chat:message`, `chat:status`, `chat:conversation:updated`, `notification:new`.

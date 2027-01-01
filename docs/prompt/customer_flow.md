# AgriMarket Customer (`BUYER`) Complete System Flows

**Document Scope:** Exhaustive end-to-end engineering and functional specification of every customer (`BUYER` and unauthenticated visitor) flow implemented in the AgriMarket platform across the Next.js frontend and Express/Prisma backend.  
**Target Role:** `BUYER` (with guest pre-authentication flows, shared auth/security flows, and operational touchpoints with `FARMER`, `DELIVERY_WORKER`, `ADMIN`, and `SUPERADMIN`).

---

## Table of Contents

1. [High-Level Customer Lifecycle Overview](#1-high-level-customer-lifecycle-overview)
2. [Access Control, Route Guards & Maintenance Mode](#2-access-control-route-guards--maintenance-mode)
3. [Public Discovery & Guest Browsing Flows (Pre-Auth)](#3-public-discovery--guest-browsing-flows-pre-auth)
4. [Global Guest Bag & Pre-Auth Freight Estimation (`CartDrawer`)](#4-global-guest-bag--pre-auth-freight-estimation-cartdrawer)
5. [Registration, OTP Verification, Google OAuth & Role Onboarding](#5-registration-otp-verification-google-oauth--role-onboarding)
6. [Session Lifecycle, JWT Rotation, Password Recovery & Logout](#6-session-lifecycle-jwt-rotation-password-recovery--logout)
7. [Buyer Portal Architecture (`/dashboard/buyer` & `/dashboard/buyer/[tab]`)](#7-buyer-portal-architecture-dashboardbuyer--dashboardbuyertab)
8. [Checkout Pricing Governance, Fulfillment Routing & Order Creation](#8-checkout-pricing-governance-fulfillment-routing--order-creation)
9. [Payment Processing Flows (Chapa, Sandbox Simulation, Webhooks & COD)](#9-payment-processing-flows-chapa-sandbox-simulation-webhooks--cod)
10. [Post-Order Progression: Admin Approval, Tracking, Handover, OTP & Disputes](#10-post-order-progression-admin-approval-tracking-handover-otp--disputes)
11. [Order Cancellation & Reservation Release Flows](#11-order-cancellation--reservation-release-flows)
12. [Buyer–Farmer Direct Messaging Flows](#12-buyerfarmer-direct-messaging-flows)
13. [Saved Farmers, Favorite Products & Delivery Address Flows](#13-saved-farmers-favorite-products--delivery-address-flows)
14. [Notifications, Support Tickets, Profile, Settings & Admin Moderation](#14-notifications-support-tickets-profile-settings--admin-moderation)
15. [PWA Offline Resilience, Security Headers & Rate Limits](#15-pwa-offline-resilience-security-headers--rate-limits)
16. [Implemented Boundaries & Unwired Backend Capabilities](#16-implemented-boundaries--unwired-backend-capabilities)
17. [Complete Customer API & UI Route Reference Matrix](#17-complete-customer-api--ui-route-reference-matrix)

---

## 1. High-Level Customer Lifecycle Overview

A customer interacts with AgriMarket across four major stages:
1. **Unauthenticated Discovery:** Freely browses products, categories, nearest-first farmers, regional inter-city corridors/tariffs, and manages a local persistent bag (`localStorage`).
2. **Conversion & Instant `BUYER` Onboarding:** Signs up via phone/email OTP or Google OAuth (with password-verified collision linking) and selects **Customer / Buyer**, which immediately completes onboarding (`COMPLETED`) without waiting for document approval.
3. **Purchasing & Logistics Orchestration:** Executes local proximity delivery (`LOCAL_DELIVERY`) or commercial highway bulk freight (`INTERCITY_BULK`) governed by server-side pricing rules, cryptographic quotation tokens, atomic stock reservation, Chapa or Cash-on-Delivery payments, and optional admin high-value/high-weight approval.
4. **Fulfillment, Verification & Retention:** Tracks live courier/truck status, coordinates directly with farmers via persisted chat, verifies receipt via 6-digit OTP (plus digital gate scale weight for inter-city cargo, triggering shortage/damage disputes when needed), manages saved addresses/farmers/favorites, and files support tickets.

```mermaid
flowchart TD
    Guest["Unauthenticated Visitor"] --> Browse["Browse Home / Products / Farmers"]
    Browse --> GuestCart["Add to Guest Bag (localStorage)"]
    Browse --> AuthGate["Buy Now / Checkout / Talk to Farmer"]
    GuestCart --> AuthGate
    AuthGate -->|"AuthRequiredModal"| AuthChoice{"Login or Signup"}

    AuthChoice -->|"/signup"| Register["Register + 6-Digit OTP"]
    Register --> VerifyOTP["Verify OTP (/verify-otp)"]
    AuthChoice -->|"Google OAuth"| GoogleAuth["Google Identity / Account Link"]
    AuthChoice -->|"/login"| Login["Password Login (rememberMe)"]

    VerifyOTP -->|"PENDING_ROLE"| RoleSelect["Choose BUYER (/onboarding/select-role)"]
    GoogleAuth -->|"PENDING_ROLE"| RoleSelect
    RoleSelect -->|"Instant COMPLETED + BuyerProfile"| Redirect["Safe Internal Redirect Resolver"]
    Login -->|"COMPLETED BUYER"| Redirect
    GoogleAuth -->|"Existing BUYER"| Redirect

    Redirect -->|"?buyNow / ?checkout / ?tab=messages"| BuyerPortal["Buyer Portal (/dashboard/buyer)"]

    BuyerPortal --> Quote["POST /api/buyer/checkout/calculate"]
    Quote -->|"UNFULFILLABLE"| AdjustCart["Adjust Route or Quantity"]
    Quote -->|"LOCAL_DELIVERY or INTERCITY_BULK"| CreateOrder["POST /api/buyer/orders"]

    CreateOrder -->|"Needs Admin Review"| PendingApproval["PENDING_APPROVAL"]
    CreateOrder -->|"Digital Method (Chapa/etc.)"| PendingPay["PENDING_PAYMENT"]
    CreateOrder -->|"CASH_ON_DELIVERY"| Confirmed["CONFIRMED + Dispatch"]

    PendingApproval -->|"Admin Rejects"| Cancelled["CANCELLED (Stock Released)"]
    PendingApproval -->|"Admin Approves + Unpaid Chapa"| ApprovedPay["APPROVED (Pay Chapa)"]
    PendingApproval -->|"Admin Approves + Paid/COD"| Confirmed

    PendingPay --> Chapa["Chapa Checkout / Sandbox Simulation"]
    ApprovedPay --> Chapa
    Chapa -->|"Webhook / Client Verify Success"| Confirmed
    Chapa -->|"Webhook Failed/Cancelled"| Cancelled

    Confirmed -->|"Cancel Pre-Transit"| Cancelled
    Confirmed --> Transit["PREPARING / IN_TRANSIT"]
    Transit -->|"Local Courier Enters Buyer OTP"| Delivered["DELIVERED (+ COD Reconcile)"]
    Transit -->|"Intercity Buyer Scale + OTP Modal"| ScaleCheck{"Shortage > 0.5kg or Damaged/Spoiled?"}
    ScaleCheck -->|"No (SATISFACTORY)"| Delivered
    ScaleCheck -->|"Yes (Dispute Opened)"| Disputed["PARTIALLY_DELIVERED / DISPUTED"]
    Disputed -->|"Admin Resolves Dispute"| Resolved["DELIVERED or REFUNDED"]
```

---

## 2. Access Control, Route Guards & Maintenance Mode

### 2.1 Edge Middleware Protection (`frontend/src/middleware.ts`)
Next.js middleware runs on page navigations (skipping `/_next`, `/api`, `/icons`, `/images`, `/fonts`, `/favicon.ico`, `/icon.svg`, `/manifest.webmanifest`, `/sw.js`):
- **Protected Prefixes:** `/dashboard/*` and `/onboarding/*`.
- **Session Hint Detection:** Checks presence of `agrimarket_refresh`, `accessToken`, or `agrimarket_session` cookies.
- **Unauthenticated Access to Protected Pages:** Redirects to `/login?redirect=<encodedPathnameAndQuery>` (validated via `getSafeRedirectUrl` starting with `/` and excluding `//` or `/\`), setting `X-Robots-Tag: noindex, nofollow`.
- **Reverse Auth Guard:** Authenticated visitors hitting `/login` or `/signup` are automatically redirected to `/dashboard` **unless** `?session=expired` or `?redirect=...` is present (preventing infinite refresh/login loops).
- **HTTP Security Headers Injected:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`.

### 2.2 Client-Side Guards (`frontend/src/components/auth/RouteGuard.tsx` & Layouts)
- `frontend/src/app/dashboard/layout.tsx` wraps all `/dashboard/*` pages with `<RouteGuard>`.
- `frontend/src/app/dashboard/buyer/layout.tsx` enforces `<RouteGuard allowedRoles={['BUYER', 'ADMIN', 'SUPERADMIN']}>`.
- **Guard Evaluation Steps:**
  1. Waits while `isLoading` (`AuthContext` session restoration). Shows `<DashboardScreenSkeleton />`.
  2. If unauthenticated -> calls `clearClientSessionState()` and redirects to `/login?redirect=<sanitizedPath>&session=expired`.
  3. If `user.onboardingStatus === 'PENDING_ROLE'` and not already on `/onboarding/select-role` -> redirects to `/onboarding/select-role`.
  4. If `user.role` is not in `allowedRoles` (for example, a `FARMER` or `DELIVERY_WORKER` opening `/dashboard/buyer`) -> renders an **"Access Restricted"** screen noting their current role and auto-redirects after `2.5` seconds via `getDashboardRouteForUser(user)`.

### 2.3 Post-Authentication Destination Resolver (`frontend/src/lib/auth.ts`)
- **`sanitizeRedirectPath(rawRedirect)`:** Accepts only single-slash internal paths (rejects empty strings, `//`, `/\`, `://`, and auth bounce routes `/login`, `/signup`, `/verify-otp`, `/auth/`).
- **`getDashboardRouteForUser(user, safeRedirect)`:**
  - `PENDING_ROLE` -> `/onboarding/select-role` (preserving `?redirect=...` query parameter if valid).
  - `IN_PROGRESS` (for `FARMER` or `DELIVERY_WORKER`) -> `/onboarding/farmer` or `/onboarding/worker`.
  - Otherwise checks `isRedirectCompatibleWithRole(cleanRedirect, user.role)`:
    - `/dashboard/buyer*` allows `BUYER`, `ADMIN`, `SUPERADMIN` (and rejects `/dashboard` bare hub so it resolves directly to the role portal).
    - Compatible `safeRedirect` (such as `/dashboard/buyer?buyNow=...`) wins; otherwise falls back to `/dashboard/buyer`.

### 2.4 Backend Authorization & Maintenance Mode
- **Middleware Stack (`backend/src/middleware/requireAuth.ts`):**
  - Extracts JWT from `Authorization: Bearer <token>`, fallback cookie `accessToken` or `token`, and verifies `JWT_SECRET`.
  - Re-validates against PostgreSQL `User`: blocks `!isActive` (`401 ACCOUNT_DEACTIVATED`), compares `payload.tokenVersion` vs `dbUser.tokenVersion` (`401 TOKEN_REVOKED`), and attaches authoritative `{ sub, role, tokenVersion }` onto `req.auth`.
  - **RBAC (`requireRole('BUYER', 'ADMIN', 'SUPERADMIN')`):** Protects authenticated buyer routes; non-authorized roles receive `403 FORBIDDEN_ROLE` (`"Access denied. This feature is reserved for Customer (Buyer) or Administrator or System Administrator accounts."`).
- **Maintenance Mode Gate (`backend/src/app.ts` & `buyer.service.ts`):**
  - Reads SuperAdmin `PlatformSettings.maintenanceMode`. When enabled, non-`ADMIN`/non-`SUPERADMIN` requests to `/api/buyer`, `/api/onboarding`, `/api/messages`, `/api/payment` (except `/api/payment/chapa/webhook` and `/api/v1/*`), `/api/logistics`, and `/api/location` receive HTTP `503 MAINTENANCE_MODE`.
  - Explicitly checked inside `createBuyerOrder()` before order placement as well.

---

## 3. Public Discovery & Guest Browsing Flows (Pre-Auth)

All public catalog endpoints use `optionalAuth` so both anonymous visitors and signed-in customers access identical baseline discovery data.

### 3.1 Marketplace Landing Page (`/`)
Rendered by `frontend/src/app/page.tsx` with `CartDrawer`:
1. **`Header` (`frontend/src/components/layout/Header.tsx`):**
   - Desktop links (`Home`, `Products`, `Farmers`, smooth-scroll `#categories`, `#how-it-works`, `#intercity-trade`, `#about`), `ThemeToggle`, Shopping Bag button with live `totalCartCount` badge opening `CartDrawer`.
   - When signed out: single **Log In** CTA (`/login`).
   - When signed in: role dashboard pill (e.g., `My Dashboard` -> `/dashboard/buyer`) + avatar initial dropdown (`Dashboard`, `My Orders & Profile`, `Sign Out`). Mobile menu provides a slide-down drawer with identity ribbon and nav items.
2. **`Hero`:** Interactive crop suggestion/market ticker card triggers category/crop filtering and scrolls to browse section.
3. **`ShopByCategory`:** Calls `GET /api/buyer/categories` (`getCategories()`), filtering out `all` so category cards display live active listing counts per category with retry support on failure.
4. **`FreshAndSeasonalProducts`:** Calls `GET /api/buyer/products?limit=8`.
   - Displays harvest thumbnail, farmer/farm name, Haversine distance (`km`), rating (`0` if unreviewed), review count, unit price (`/ {prod.unit || 'kg'}`), stock, and `intercityEligible` / organic flags.
   - **Heart Icon on Landing Card:** Signed-in buyers toggle persistent product favorites via `POST /api/buyer/favorites/:listingId/toggle` (with optimistic state rollback on failure); guests are prompted via `AuthRequiredModal`.
   - **`Add to Cart`:** Adds 1 unit to `CartContext` (`localStorage`) without requiring login.
   - **`Buy Now`:** If guest, opens `AuthRequiredModal`.
5. **`ConnectAcrossCities`:**
   - Displays inter-city commercial truck & cold-chain capabilities.
   - Clicking **"Explore Trade Corridors & Rates"** opens a modal and calls `GET /api/logistics/corridors/public`, rendering active corridors (`origin -> destination`, highway `km`, estimated transit days, produce notes) and live DB `TransportRate` tariff cards (`Base`, `per km`, `multi-stop surcharge`).
   - **"Browse Bulk Harvests"** links/scrolls to `/products`.

### 3.2 Public Product Catalog (`/products`)
Handled by `frontend/src/app/products/page.tsx` -> `GET /api/buyer/products`:
- **Nearest-First Proximity Ranking:** Uses buyer coordinates (`lat`, `lng`) or defaults to Addis Ababa (`9.0125, 38.7636`). Backend computes `haversineKm()` from listing `pickupLatitude`/`pickupLongitude` and resolves `originCity` via `resolveCityByCoordinatesOrName()`.
- **Active Filters & Sorting:**
  - `search`: Case-insensitive match across `ProductListing.name`, `description`, or `farmer.fullName`.
  - `category`: Matches `categoryId`, `category.slug`, or partial `category.name` (excludes `all`).
  - `sortBy`: `distance` (default nearest-first), `price_asc`, `price_desc`, `rating`.
  - `minPrice` / `maxPrice`: Supported both by backend `GET /api/buyer/products` and price-range inputs on `/products` (Web) and `(buyer)/browse` (Mobile).
  - Only returns `status: 'ACTIVE'` and `stockQuantity > 0` listings, exposing `availableStock = max(0, stockQuantity - reservedQuantity)`.
- **Purchase Gating:**
  - **`Add to Cart`**: Works immediately for guests and `BUYER`/`ADMIN`/`SUPERADMIN`; stores item in `CartContext`.
  - **`Buy Now`**:
    - **Not authenticated:** Opens `AuthRequiredModal` with `redirectUrl = "/dashboard/buyer?buyNow=<productId>"`.
    - **Wrong role (`FARMER` / `DELIVERY_WORKER`):** Shows inline `roleNotice` warning telling the user to sign in with a Buyer account.
    - **Authorized (`BUYER` / `ADMIN` / `SUPERADMIN`):** Proceeds with purchase flow.

### 3.3 Single Product Detail Flow (`/products/[id]`)
Handled by `frontend/src/app/products/[id]/page.tsx` -> `GET /api/buyer/products/:productId`:
1. Displays full harvest specifications: 100% Farm-Gate Price badge, quality grade (`Grade A`, etc.), dynamic cultivation method (`cultivationMethod` or `Certified Organic` / `Heirloom / Natural`), aggregated farmer star rating and review count, Haversine distance, unreserved `availableStock`, `minOrderQty`, `intercityEligible`, `minBulkOrderQty`, `cargoVolumePerUnitM3`, and `handlingRequirement` (highlighting `COLD_CHAIN_REFRIGERATED`).
2. **Quantity Stepper:** Clamped between `minOrderQty` (`>= 1`) and `availableStock ?? stockQuantity`.
3. **Navigation & Conversion Actions:**
   - **`View Farmer`:** Navigates to `/farmers/[farmerId]`.
   - **`Add to Bag`:** Pushes selected quantity into `CartContext`.
   - **`Buy Now`:** Same role & guest gating via `AuthRequiredModal` -> `/dashboard/buyer?buyNow=<id>`.
   - **`Other Harvests from this Farmer`:** Renders up to 4 additional `ACTIVE` listings from the same producer so buyers can combine multi-product single-farm orders.
4. Returns `404` error message if listing does not exist.

### 3.4 Public Farmers Directory (`/farmers`) & Farmer Profile (`/farmers/[id]`)
1. **`/farmers` (`GET /api/buyer/farmers` & `/api/buyer/farmers/nearby`):**
   - Queries `FarmerProfile` where `verificationStatus === 'VERIFIED'` and active stock exists.
   - Includes a browser GPS **"Near Me (Use GPS)"** / **"GPS Active (Clear)"** toggle on `/farmers` that centers proximity queries on the buyer's live GPS fix.
   - Filters within radius (`maxRadiusKm` param, or SuperAdmin `defaultServiceRadiusKm`, or controller default `50` km / fallback `35` km), sorted ascending by `distanceKm`.
   - Client-side search filters displayed cards by farmer name, farm name, city/location, and produce names.
2. **`/farmers/[id]` (`GET /api/buyer/farmers/:farmerId`):**
   - Resolves profile by either `userId` or `farmerProfile.id`.
   - Shows farm bio, rating/review count, distance, active harvest cards (`Add to Cart`, `Buy Now`), and **`Talk with Farmer`**:
     - **Guest:** Opens `AuthRequiredModal` targeting `/dashboard/buyer?tab=messages&farmerId=<farmerId>`.
     - **Authenticated Non-Buyer/Non-Admin:** Displays role restriction notice.
     - **Authenticated `BUYER`/`ADMIN`/`SUPERADMIN`:** Navigates straight to `/dashboard/buyer?tab=messages&farmerId=<farmerId>`.

---

## 4. Global Guest Bag & Pre-Auth Freight Estimation (`CartDrawer`)

`frontend/src/context/CartContext.tsx` and `frontend/src/components/cart/CartDrawer.tsx` provide the persistent cart experience on Landing, `/products`, `/products/[id]`, `/farmers`, and `/farmers/[id]`.

1. **Persistence Lifecycle:**
   - Cart items live in `localStorage` under `agrimarket_guest_cart`.
   - Operations: `addToCart(product, quantity)` (merges quantities by `listingId`/`id`), `updateQuantity(id, qty)` (auto-removes when `qty <= 0`), `removeItem(id)`, `clearCart()`, `totalCartCount`.
2. **Real-Time Freight & Pricing Preview (`POST /api/buyer/checkout/calculate`):**
   - Whenever `CartDrawer` is open with `items.length > 0` or the buyer switches the **Destination City** dropdown (`ETHIOPIAN_CITIES`: Addis Ababa, Adama, Hawassa, Jimma, Bahir Dar, Mekelle, Dire Dawa, Mojo with lat/lng coordinates), it calls `calculateCheckout()`.
   - Renders:
     - **If `UNFULFILLABLE`:** Blocks checkout CTA (`"Adjust Route or Quantity to Continue"`) and displays `unfulfillableReason` + `suggestedAction`.
     - **If `INTERCITY_BULK`:** Shows origin -> destination city corridor, road distance (`km`), required vehicle category label, cargo weight (`kg`), base pickup + distance + weight charge, loading & logistics coordination surcharge, total fixed freight charge, quotation expiry timestamp + `pricingPolicyVersion`, admin approval notice if `requiresAdminApproval = true`, plus 5% marketplace service commission.
     - **If `LOCAL_DELIVERY`:** Shows flat local proximity courier fee + 5% platform commission + total payable ETB.
3. **Checkout Execution inside `CartDrawer`:**
   - **Step 1 -> Step 2 (`Proceed to Delivery Details`):**
     - If `!isAuthenticated` -> opens `AuthRequiredModal` with `redirectUrl = "/dashboard/buyer?checkout=true"`.
     - If role is not `BUYER`, `ADMIN`, or `SUPERADMIN` -> shows inline `roleErrorMessage` blocking checkout.
   - **Step 2 Form:** Collects Recipient Name (pre-filled from `user.fullName`), Delivery Street Address, Optional Delivery Notes / Gate Code, and **Payment Method** (`CHAPA` or `CASH_ON_DELIVERY`).
   - **Submission (`Place Direct Order`):** Generates client `idempotencyKey`, calls `POST /api/buyer/orders` passing `items`, `deliveryAddress`, city lat/lng, `destinationCity`, `paymentMethod`, `buyerNotes`, and `quotationToken` (if inter-city).
   - **Post-Create Routing:**
     - If `paymentMethod === 'CHAPA'` AND `createdOrder.status !== 'PENDING_APPROVAL'` -> calls `POST /api/payment/chapa/initialize` with returnUrl `/dashboard/buyer?tab=orders`, clears guest cart, and navigates `window.location.href` to Chapa/Sandbox checkout.
     - Otherwise -> clears guest cart and advances drawer to **`confirmed`** screen showing order reference (`#...`) or `PENDING_APPROVAL` banner ("Inventory Reserved — Under Review").

---

## 5. Registration, OTP Verification, Google OAuth & Role Onboarding

### 5.1 Standard Registration & OTP Flow (`/signup` -> `/verify-otp`)
1. **Signup (`POST /api/auth/register`, `authRateLimiter`: 20 req / 15 min per IP):**
   - Validates `fullName` (`>= 2` chars).
   - Normalizes Ethiopian phone (`normalizeEthiopianPhone`: converts `09...`, `07...`, `9...`, `7...`, `251...`, `+251...` to E.164 `+2519XXXXXXXX` / `+2517XXXXXXXX`; rejects duplicates with `409`).
   - Optional lowercase email (rejects duplicates with `409`).
   - Validates password (`validatePasswordStrength`: `>= 8` chars, `>= 1` uppercase, `>= 1` digit, `>= 1` symbol; hashed with `bcrypt` cost factor `12`).
   - Creates `User` (`role: 'BUYER'`, `onboardingStatus: 'PENDING_ROLE'`, `isVerified: false`, `isActive: true`, `tokenVersion: 1`), inserts `OTPVerification` (`purpose: 'REGISTER'`, 6-digit code, 15-minute TTL), dispatches OTP via **Email** (if email provided) or **SMS**, creates an initial `RefreshToken` session + HttpOnly cookies (`accessToken`, `agrimarket_refresh`), and returns `requiresVerification: true`.
2. **OTP Verification (`/verify-otp`, `otpVerificationLimiter`: 6 req / 15 min per identifier/IP):**
   - `POST /api/auth/verify-otp`: Accepts identifier (phone, normalized phone, email, or user ID) + 6-digit `otpCode`.
   - Rejects invalid code (`400`, field `otpCode`) or expired code (`> 15 min`).
   - Marks `isVerified: true`, clears `otpCode`/`otpExpiresAt`, marks `OTPVerification.isUsed = true`, sends Welcome notification, and creates/returns session tokens.
   - `POST /api/auth/resend-otp` (`otpVerificationLimiter`): Issues a new 6-digit 15-min OTP record and resends via Email/SMS.

### 5.2 Google OAuth & Anti-Takeover Linking Flow (`/auth/google/callback`, `GoogleAuthButton`)
1. Supports both Google Identity Services client trigger and OAuth 2.0 authorization-code redirect (`callbackUri = <origin>/auth/google/callback`) via `POST /api/auth/google` (`authRateLimiter`).
2. **Three Backend Outcomes (`authenticateWithGoogle`):**
   - **Outcome A — Existing `LinkedIdentity(provider='google')`:** Checks `isActive` (`403` if suspended), updates `UserProfile.avatarUrl` if Google returned a picture, creates `rememberMe: true` session, and returns user.
   - **Outcome B — Existing `User` matching `email`, NO Google link (`409`):** Refuses silent merge to prevent account takeover! Returns `requiresLinkVerification: true` + conflicting `email`.
     - UI opens password confirmation prompt (either modal on login/signup or dedicated linking form in `/auth/google/callback`).
     - User submits existing password -> `POST /api/auth/google/link` verifies password (`bcrypt.compare`), creates `LinkedIdentity`, syncs avatar, and signs user in (`409` if that Google `sub` belongs to another account).
   - **Outcome C — Brand New Google User:** Transactionally creates `User` (`role: 'BUYER'`, `onboardingStatus: 'PENDING_ROLE'`, `isVerified: emailVerified`, `passwordHash: null`), `LinkedIdentity`, optional `UserProfile(avatarUrl)`, sends Welcome notification, and creates 30-day session.

### 5.3 Instant Customer Role Selection (`/onboarding/select-role` & `RoleSelectionModal`)
After OTP verification or first Google sign-in while `onboardingStatus === 'PENDING_ROLE'`, the customer chooses among three roles (`FARMER`, `DELIVERY_WORKER`, `BUYER`):
- Selecting **Customer / Buyer** calls `POST /api/onboarding/select-role` with `{ role: 'BUYER' }` (`requireAuth`):
  - **No manual document upload or admin verification required** (unlike Farmers & Delivery Workers).
  - Transactionally updates `User` -> `role: 'BUYER'`, `onboardingStatus: 'COMPLETED'`, and idempotently upserts `BuyerProfile`.
  - Mints a fresh 15-minute access JWT carrying updated claims and updates HttpOnly `accessToken` cookie.
  - Redirects via `getDashboardRouteForUser()` to `/dashboard/buyer` (or preserved `?redirect=...`, such as `?buyNow=...` or `?checkout=true`).
- **Role Upgrade Note:** Verified `FARMER` and `DELIVERY_WORKER` users (`onboardingStatus: 'COMPLETED'`) are blocked (`403`) from arbitrarily switching roles via `/select-role`, whereas `BUYER` accounts remain permitted by the guard (`user.role !== 'BUYER'`) if they later apply to onboard as a Farmer or Delivery Worker.

---

## 6. Session Lifecycle, JWT Rotation, Password Recovery & Logout

### 6.1 Credentials Login (`/login`)
- `POST /api/auth/login` (`authRateLimiter`: 20 req / 15 min per IP): accepts Ethiopian phone or email + password + `rememberMe` boolean.
- Rejects inactive/missing users or wrong password with uniform `401 Invalid phone/email or password.` to avoid user enumeration; rejects Google-only accounts (`!passwordHash`) with `400` prompting Google Sign-In or Password Reset.

### 6.2 Token Architecture, Persistence Policy & Silent Refresh
| Token / Cookie | Lifetime | Storage / Flags | Purpose |
| :--- | :--- | :--- | :--- |
| **Access JWT (`accessToken`)** | `15 minutes` (`ACCESS_TOKEN_EXPIRES_IN`) | JS Memory (`memoryAccessToken`) + HttpOnly `accessToken` cookie | Authorizes API requests (`{ sub, role, tokenVersion }`); **never stored in `localStorage`** |
| **Refresh Token (`agrimarket_refresh`)** | `24 hours` (`rememberMe=false`) or `30 days` (`rememberMe=true`, configurable via `REFRESH_TOKEN_DAYS`) | HttpOnly cookie (`SameSite=None; Secure` on prod HTTPS, `Lax` locally) + SHA-256 hash in DB (`RefreshToken`) | Session renewal without re-login; persistent cookie only when `rememberMe=true`, otherwise browser session cookie |
| **Client Session Hint (`agrimarket_session`)** | Browser session or `max-age=2592000` (30d) | JS-readable cookie (`=1`) + `agrimarket_remember` & `agrimarket_user_profile` cache in `localStorage` | Prevents SSR middleware redirect flashes & prevents spurious `/refresh` calls on unauthenticated public visits |

- **Automatic Proactive Refresh & Request Retry (`frontend/src/lib/auth.ts`):**
  1. `setAccessToken()` parses JWT `exp` and schedules a background timer **60 seconds prior to expiration** (minimum floor 15s) to call `refreshSession()`.
  2. Concurrent refresh attempts share a single `refreshPromise` so rotating tokens never collide.
  3. On `POST /api/auth/refresh` (`refreshRateLimiter`: 120 req / 15 min per IP), backend marks the consumed token `isRevoked: true`, preserves original `rememberMe` span policy (`originalSpanMs > 25h`), and issues a new pair inside the same `family`.
  4. **Reuse Detection:** If an already-revoked `RefreshToken` is replayed (theft/race indicator), backend immediately revokes **all tokens in that `family`** and returns `401`.
  5. **Transparent 401 Retry (`authFetch`):** Any API call receiving `401` triggers one automatic `refreshSession()` and replays the original request with the new Bearer token. Transient `429` or `5xx` errors keep the client state intact; only definitive `401`/`403` invokes `clearClientSessionState()`.

### 6.3 Password Recovery (`/forgot-password` & `/reset-password`)
1. **Request Reset Code (`POST /api/auth/forgot-password`, `passwordRecoveryLimiter`: 5 req / 15 min per identifier/IP):**
   - Anti-enumeration guarantee: returns generic success message even if identifier is malformed, unknown, or suspended.
   - If valid active user: invalidates prior unused `PASSWORD_RESET` OTPs, creates a new 6-digit single-use OTP (`15 min` TTL), sends via Email or SMS.
2. **Optional Code Verification (`POST /api/auth/verify-reset-code`, `otpVerificationLimiter`):** Verifies unused non-expired code before password entry.
3. **Complete Password Reset (`POST /api/auth/reset-password`, `passwordRecoveryLimiter`):**
   - Validates new password against the 4-requirement strength policy (`length`, uppercase, digit, symbol).
   - Transactionally marks the OTP `isUsed: true`, **`passwordHash` updated**, **all active `RefreshToken` rows revoked**, and **`User.tokenVersion` incremented** (immediately invalidating every existing access JWT on all devices!).
   - Sends password-reset confirmation alert via Email/SMS.

### 6.4 Sign Out & Global Device Revocation
- **Single-Device Sign Out (`POST /api/auth/logout`):** Revokes the current `agrimarket_refresh` token in DB, clears `agrimarket_refresh`, `accessToken`, and `agrimarket_session`, clears `localStorage` user/remember caches, and navigates to `/login`.
- **All-Devices Sign Out (`POST /api/auth/logout-all`, `apiRateLimiter`, `requireAuth`):** Transactionally revokes all active `RefreshToken` rows for the user and increments `User.tokenVersion`. Wired in both Web Buyer Settings (`Sign Out All Devices`) and Mobile Account Settings (`Sign Out All`).

---

## 7. Buyer Portal Architecture (`/dashboard/buyer` & `/dashboard/buyer/[tab]`)

Authenticated customers operate primarily inside `/dashboard/buyer` (or `/dashboard/buyer/[tab]`), which exposes **9 integrated portal tabs** plus modals/drawers:

### 7.1 Navigation Shell & URL Deep-Links
- **Desktop Fixed Sidebar / Mobile Overlay Drawer:** Lists 9 tabs (`Overview`, `Browse Products`, `My Orders`, `Saved Farmers`, `Favorites`, `Delivery Addresses`, `Messages`, `Profile`, `Settings`) + bottom **`Need Help?` -> Contact Support** card.
- **Sticky Mobile Bottom Bar (`BuyerBottomNav`):** 5 primary tabs — `Market` (Overview), `Orders` (live active-order count badge), `Cart` (live item count badge), `Messages`, and `Menu` (opens full drawer).
- **Top Header Bar:**
  - Global search input (typing while on `dashboard` automatically switches view to `products`).
  - `ThemeToggle`, Bag icon badge, Notification Bell (pulsing dot when `unreadNotificationsCount > 0`), User Profile badge.
- **URL Query Triggers Processed Automatically:**
  - `?tab=<tab>` or `/dashboard/buyer/<tab>`: Selects active tab cleanly.
  - `?buyNow=<listingId>`: Fetches `GET /api/buyer/products/:id`, adds `1` unit into the dashboard cart, opens the cart drawer automatically.
  - `?checkout=true`: Opens dashboard cart drawer on checkout confirmation.
  - `?tab=orders&tx_ref=<ref>&payment=success`: Automatically triggers `GET /api/payment/chapa/verify/:txRef`, shows confirmation toast, strips URL params, and refreshes order list.
  - `?tab=messages&farmerId=<id>`: Switches to `messages` tab and immediately opens/creates conversation with that farmer.

### 7.2 Summary of All 9 Tabs
1. **Tab 1 — `Overview` (`dashboard`):**
   - Time-aware greeting (`Good morning` / `Good afternoon` / `Good evening`, first name).
   - 4 KPI Cards (`getDashboard` -> `/api/buyer/dashboard`): `Total Orders`, `Ongoing Deliveries` (`CONFIRMED | PREPARING | READY_FOR_PICKUP | IN_TRANSIT`), `Saved Farmers`, `Total Spent` (`totalAmount` sum excluding `CANCELLED`/`REFUNDED`).
   - Top 3 **Nearby Farmers** (quick **`Message`** & **`View`** produce filter buttons).
   - **Popular Categories** grid (clicking filters `products` tab).
   - **Recent Orders** (latest 2 cards with status badge and `Track` modal trigger).
2. **Tab 2 — `Browse Products` (`products`):**
   - Category pills (`All Products` + DB categories), Sort selector (`Nearest First (Default)`, `Price: Low to High`, `Price: High to Low`, `Top Rated`), search bar sync, distance pill, Heart Favorite toggle (`POST /api/buyer/favorites/:listingId/toggle`), stock count, `+ Add` to dashboard cart.
3. **Tab 3 — `My Orders` (`orders`):** Shows full order history, inter-city bulk/consolidated tags, line items, transport/loading fee breakdowns, 6-digit `deliveryOtp` handover PIN banner, `Complete Payment` / `Retry Payment` (when `CHAPA` + payable pending/failed state), `Track Delivery`, `Verify Scale Weight`, `Rate Order`, `Report`, and pre-transit `Cancel` modal (with optional cancellation `reason`).
4. **Tab 4 — `Saved Farmers` (`farmers`):** Saved producers grid (`Message`, `View Harvest`, Heart unsaving toggle).
5. **Tab 5 — `Favorites` (`favorites`):** Saved produce grid with 1-click `Add to Cart`.
6. **Tab 6 — `Delivery Addresses` (`addresses`):** Saved address cards (`Default` badge, GPS coordinates, delivery notes, Add/Delete controls).
7. **Tab 7 — `Messages` (`messages`):** Split-pane `BuyerChatView` real-time farmer chat portal.
8. **Tab 8 — `Profile` (`profile`):** Editable Full Name, Phone, and Email (`PUT /api/auth/profile`), Password Change (`PUT /api/auth/password`), Cloudinary Avatar upload/remove (`POST`/`DELETE /api/auth/profile/avatar`), and `LocationShareWidget` GPS consent & live position sharing card.
9. **Tab 9 — `Settings` (`settings`):** Backend-synced Language selector (`en`, `am` [Preview], `om` [Preview]) and Order SMS Updates toggle persisted in PostgreSQL `UserProfile` (`GET`/`PUT`/`PATCH /api/auth/preferences` with `localStorage` cache), plus `Sign Out` and `Sign Out All Devices`.

---

## 8. Checkout Pricing Governance, Fulfillment Routing & Order Creation

Both `CartDrawer` and the Dashboard Cart Drawer invoke `POST /api/buyer/checkout/calculate` (`calculateCheckout`) followed by `POST /api/buyer/orders` (`createBuyerOrder`).

### 8.1 Server-Side Pricing & Commission Engine (`governance.service.ts`)
Client prices and fees are never trusted. `calculateOrderPricingBreakdown()` evaluates active `PricingRule` records matching the single-precedence hierarchy:
> **Precedence:** `IntercityRoute` rule -> `Market` rule -> `Category` rule -> `Global` rule

- **Platform Commission:** Computes `COMMISSION_PERCENTAGE` per item (clamped `0%–50%`, rounded ETB; defaults to **`5.0%`**) or `FLAT_COMMISSION`.
- **Delivery Fee:**
  - If `INTERCITY_BULK`: Uses dynamic freight engine cost (`totalPayableTransportCost`), or `INTERCITY_FEE` pricing rule fallback.
  - If `LOCAL_DELIVERY`: Uses scoped `DELIVERY_BASE_FEE` rule (defaults to **`ETB 50`**).
- **Optional Tax & Discounts:** Evaluates `TAX_PERCENTAGE` (`0%–50%`) and `DISCOUNT_PERCENTAGE` (`0%–100%`) against `productSubtotal`.
- **Total Payable Formula:**
  $$\text{TotalAmount} = \max\bigl(0,\ \text{productSubtotal} + \text{deliveryFee} + \text{platformCommission} + \text{taxAmount} - \text{discountAmount}\bigr)$$

### 8.2 Centralized Fulfillment Classification Engine (`fulfillment.service.ts`)
Evaluated automatically when destination differs from origin city, `totalWeightKg > 300`, straight-line distance `>= 50 km`, or any cross-city item is marked `intercityEligible`:

1. **Distance Estimation:** Looks up known verified highway pairs (`VERIFIED_HIGHWAY_DISTANCES`, e.g., Addis Ababa–Adama `98 km`, Addis–Hawassa `275 km`, Addis–Bahir Dar `565 km`, Addis–Mekelle `780 km`, etc.), otherwise estimates `straightLineKm * 1.15` (same city) or `* 1.25` (cross-city).
2. **Decision Rules:**
   - **`LOCAL_DELIVERY`:** Same city AND `roadDistanceKm < intercityDistanceThresholdKm` (`100 km` default) AND `totalWeightKg <= 300 kg`.
   - **`UNFULFILLABLE` Rejection Conditions (Checkout Blocked):**
     1. Cross-city / bulk order contains any product where `intercityEligible === false`.
     2. `totalWeightKg < minBulkOrderQty` configured on any product.
     3. `totalWeightKg > 30,000 kg` (maximum single-truck legal payload).
     4. Corridor `IntercityRoute.status === 'SUSPENDED'`.
     5. `productSubtotal < IntercityRoute.minTransactionLimit`.
   - **`INTERCITY_BULK`:** Eligible cross-city or heavy/long-distance bulk order.
3. **Vehicle Tier Selection (`selectVehicleCategory`):**
   - **Cold-Chain (`COLD_CHAIN_REFRIGERATED`):** `<= 1,500 kg` & `<= 6 m³` -> `REEFER_VAN_COLD_CHAIN`; otherwise -> `REEFER_TRUCK_COLD_CHAIN`.
   - **Ambient Cargo:**
     - `<= 1,000 kg` & `<= 4 m³` -> `LIGHT_PICKUP_1T`
     - `<= 5,000 kg` & `<= 24 m³` -> `MEDIUM_TRUCK_ISUZU_5T`
     - `<= 15,000 kg` & `<= 55 m³` -> `HEAVY_TRUCK_15T`
     - `> 15,000 kg` -> `HEAVY_TRUCK_30T`

### 8.3 V1 Fixed-Price Transport Quotation & HMAC Token Signing (`pricing.service.ts`)
- Resolves `TransportRate` tariffs in priority order: **(1) Exact corridor** -> **(2) Origin wildcard** -> **(3) National distance band** -> **(4) Fallback matrix (`DEFAULT_RATE_MATRIX`)**.
- Calculates:
  $$\text{TransportSubtotal} = \text{basePickupFee} + (\text{distanceKm} \times \text{ratePerKm}) + (\text{totalWeightKg} \times \text{ratePerKg}) + (\text{totalVolumeM3} \times \text{ratePerM3}) + (\text{extraPickups} \times \text{additionalPickupFee}) + \text{loadingUnloadingFee}$$
  (multiplied by `coldChainMultiplier` such as `1.25x`–`1.30x` when refrigerated), plus **`platformLogisticsCommission`** (default `5%` from `LogisticsPolicy`).
- **Cryptographic Anti-Tampering (`quotationToken`):** Signs `originCity|destCity|totalCost|expiresAt|rateVersionId` with HMAC-SHA256 (`quotationExpiryMinutes`, default `30 min`).
- When creating an `INTERCITY_BULK` order, `createBuyerOrder` validates the token (`400 QUOTATION_REQUIRED`, `400 QUOTATION_TAMPERED`, `409 QUOTATION_EXPIRED`, `409 QUOTATION_STALE` if live tariff shifted by `> 1.00 ETB`).

### 8.4 Admin Approval & Limit Checks + Transactional Persistence (`createBuyerOrder`)
1. **Idempotency Guard:** Matching `idempotencyKey` returns `200` with existing order (`duplicatePrevented: true`) — preventing double orders on network retries or double-clicks.
2. **Transaction Value Caps:** Rejects with `400 ORDER_LIMIT_EXCEEDED` if `totalAmount > settings.limits.localMaxOrderValue` or `intercityMaxOrderValue`.
3. **Admin Approval Triggers (`requiresAdminApproval = true`):**
   - `IntercityRoute.requiresApproval === true`
   - `totalAmount > IntercityRoute.maxTransactionLimit`
   - `totalWeightKg >= policy.adminApprovalWeightThresholdKg`
   - `totalAmount >= min(policy.adminApprovalOrderValueThreshold, settings.limits.adminApprovalThreshold)`
4. **Atomic Stock Reservation (`inventoryService.reserveStock`):** Executes conditional SQL `UPDATE` checking `status = 'ACTIVE' AND ("stockQuantity" - "reservedQuantity") >= qty`. Fails atomically with `400 INSUFFICIENT_STOCK` / `PRODUCT_INACTIVE` if sold out concurrently.
5. **Initial Order Status & Side Effects:**

| Fulfillment / Approval | Payment Method | Initial `Order.status` | `Order.paymentStatus` | Stock Behavior | Immediate Side Effect |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Needs Admin Approval | Any | `PENDING_APPROVAL` | `PENDING` | Reserved (`reservedQuantity += qty`), `reservationExpiresAt` (+30m default) | `AdminApproval(PENDING)` created; `ORDER_PENDING_APPROVAL` notification sent |
| Instant / No Approval | `CASH_ON_DELIVERY` | `CONFIRMED` | `PENDING` *(collected at handover)* | Immediately committed (`commitReservation`) | 6-digit OTP created (`24h` local / `7d` inter-city); `dispatchOrder` (local) or `createShipmentFromOrder` (inter-city) triggered |
| Instant / No Approval | `CHAPA` *(legacy `TELEBIRR`/`CBEBIRR`/`BANK_TRANSFER` normalized to `CHAPA`)* | `PENDING_PAYMENT` | `PENDING` | Reserved (`reservationExpiresAt` +30m default; auto-released every 60s by `backend/src/index.ts`) | Awaits payment completion via Chapa hosted checkout (`POST /api/payment/chapa/initialize`); supports Telebirr, CBE Birr, and Card inside Chapa |

*(All online payments route exclusively through **Chapa** across both Web and Mobile. Standalone `TELEBIRR` / `CBEBIRR` buttons have been removed).*

---

## 9. Payment Processing Flows (Chapa, Sandbox Simulation, Webhooks & COD)

```mermaid
sequenceDiagram
    actor Buyer as Buyer Browser
    participant FE as Frontend (/dashboard/buyer & /checkout/simulate-chapa)
    participant API as Backend Payment Service
    participant Chapa as Chapa API / Sandbox
    participant Log as Dispatch / Intercity Shipment

    Buyer->>FE: Places CHAPA order (or clicks Complete Payment)
    FE->>API: POST /api/payment/chapa/initialize {orderId}
    Note over API: Blocks if PENDING_APPROVAL, CANCELLED, REFUNDED, or COMPLETED
    API->>Chapa: /v1/transaction/initialize (or fallback sandbox URL)
    API-->>FE: {checkoutUrl, txRef}
    FE->>Buyer: Redirects to Chapa Hosted Checkout or /checkout/simulate-chapa

    alt Sandbox Mode (/checkout/simulate-chapa)
        Buyer->>FE: Selects Telebirr / CBE Birr / Card & confirms
        FE->>API: POST /api/payment/simulate-success {txRef}
    else Live Chapa Gateway
        Chapa-->>API: POST /api/payment/chapa/webhook (HMAC-SHA256)
    end

    Buyer->>FE: Returned to /dashboard/buyer?tab=orders&tx_ref=...&payment=success
    FE->>API: GET /api/payment/chapa/verify/:txRef
    API->>Chapa: GET /v1/transaction/verify/:txRef (Checks currency=ETB & amount >= total)
    API->>API: finalizePaymentSuccess (DB tx: Payment=COMPLETED, Order=CONFIRMED, commit stock)
    API->>Log: dispatchOrder (local) or createShipmentFromOrder (inter-city)
```

### 9.1 Initializing, Resuming & Retrying Chapa Payment
- **Trigger 1 (Immediate Checkout):** When order is created with `paymentMethod: 'CHAPA'` and `status !== 'PENDING_APPROVAL'`, client calls `POST /api/payment/chapa/initialize`.
- **Trigger 2 (Deferred Payment / Retry on Failed or Expired Attempts):** In `My Orders` (Web & Mobile), any unpaid non-COD order in `['PENDING_PAYMENT', 'APPROVED', 'CONFIRMED']` renders **`Complete Payment`** (or **`Retry Payment`** when `paymentStatus` is `FAILED`/`EXPIRED`/`CANCELLED`). Retrying reuses the **same `orderId`**, atomically re-reserves stock if previously released by payment failure/expiry, mints a fresh `txRef`, and records the attempt history without creating duplicate orders.
- **Guards (`initializeChapaPayment`):**
  - Verifies ownership (`order.buyerId === req.auth.sub`, or `ADMIN`/`SUPERADMIN`).
  - Validates `returnUrl` against `FRONTEND_URL` origin or the `agrimarket://` mobile scheme.
  - Blocks `PENDING_APPROVAL` (`400 APPROVAL_REQUIRED`), non-retryable `CANCELLED` / `REFUNDED`, or already `COMPLETED` payments.
  - Mints `txRef = AGRI-CHAPA-<ORDER6>-<TIMESTAMP>`, upserts `Payment(PENDING)`, sets `Order.status = 'PENDING_PAYMENT'`.
  - When `CHAPA_SECRET_KEY` starts with `CHASECK`, initializes live hosted checkout via Chapa API (`callback_url`, `return_url`). In `NODE_ENV=production`, gateway failures return `502` rather than falling back to the sandbox URL; non-production environments fall back to `/checkout/simulate-chapa?tx_ref=...&orderId=...&amount=...`.
  - Neither Web nor Mobile marks an order as paid/confirmed on client redirect parameters alone or on Chapa initialization failure. Both display retry controls for the saved order while backend verification decides final status.

### 9.2 Sandbox Simulation Page (`/checkout/simulate-chapa`)
- Displays amount (`ETB`), channel selector (`Telebirr`, `CBE Birr`, `Bank Card`), input field, and `txRef`.
- Clicking **`Confirm & Authorize`** calls `POST /api/payment/simulate-success` (blocked with `403` when `NODE_ENV === 'production'`; in non-production, verifies `assertPaymentActorAccess()` and runs `finalizePaymentSuccess()`) and redirects to `/dashboard/buyer?tab=orders&tx_ref=<txRef>&payment=success&orderId=<orderId>`.

### 9.3 Server-to-Server Verification, Webhooks & Failure Release
- **Client Return Verification (`GET /api/payment/chapa/verify/:txRef`):** Auth + ownership validated (`assertPaymentActorAccess`). Performs server-to-server check via `verifyTransactionWithChapaApi()` verifying **`status` is paid/success**, **`currency === 'ETB'`**, and **`paidAmount + 0.01 >= expectedAmount`**.
- **Async Webhooks (`POST /api/payment/chapa/webhook`, `/api/payment/webhook`, `/api/v1/subscriptions/webhook`, `/api/v1/payment/chapa/webhook`):**
  - Validates raw body buffer with timing-safe **HMAC-SHA256** (`x-chapa-signature` / `chapa-signature` header using `CHAPA_WEBHOOK_SECRET` or `CHAPA_SECRET_KEY`). Rejects invalid signatures with `401`.
  - **On `success` / `charge.success`:** Double-checks live gateway API amount/currency before calling `finalizePaymentSuccess()` (idempotent if already processed!).
  - **Idempotent Finalization (`finalizePaymentSuccess`):** Sets `Payment.status = 'COMPLETED'`, clears `reservationExpiresAt`, transitions `Order.status` -> `CONFIRMED` (unless still awaiting admin review -> remains `PENDING_APPROVAL`), commits reserved inventory (`commitReservation`), and triggers either `dispatchOrder()` or `shipmentService.createShipmentFromOrder()`.
  - **On `failed` / `charge.failed` / `cancelled`:** Runs `finalizePaymentFailure()`, marking `Payment.status = 'FAILED'`, `Order.status = 'CANCELLED'`, releasing reserved inventory back to active stock, and notifying the buyer (`PAYMENT_FAILED`).
- **Payment Status Lookup (`GET /api/payment/status/:orderId`):** Owner or admin inspects live payment details.

### 9.4 Cash on Delivery (`CASH_ON_DELIVERY`)
- Local and non-approval orders become `CONFIRMED` immediately while `Order.paymentStatus` remains `PENDING`.
- Buyer inspects goods on arrival and hands cash + 6-digit `deliveryOtp` to the courier.
- When the courier submits delivery confirmation in the Worker portal (`PATCH /api/worker/deliveries/:jobId/status` with `status: 'DELIVERED'`), the backend marks `Order.paymentStatus = 'COMPLETED'`, records `DeliveryJob.cashCollected`, and opens a `CashReconciliation(PENDING)` record for admin settlement.

---

## 10. Post-Order Progression: Admin Approval, Tracking, Handover, OTP & Disputes

```mermaid
stateDiagram-v2
    [*] --> PENDING_APPROVAL: Intercity Approval Needed
    [*] --> PENDING_PAYMENT: Digital Unpaid
    [*] --> CONFIRMED: COD (No Approval)

    PENDING_APPROVAL --> APPROVED: Admin Approves + Unpaid CHAPA
    PENDING_APPROVAL --> CONFIRMED: Admin Approves + Paid / COD
    PENDING_APPROVAL --> CANCELLED: Admin Rejects / Buyer Cancels

    PENDING_PAYMENT --> CONFIRMED: Chapa Webhook / Verify Success
    PENDING_PAYMENT --> CANCELLED: Payment Failed / Cancelled / Expired

    APPROVED --> CONFIRMED: Buyer Completes Chapa Payment
    APPROVED --> CANCELLED: Buyer Cancels

    CONFIRMED --> PREPARING: Farmer Preparing Harvest
    CONFIRMED --> CANCELLED: Buyer Cancels
    PREPARING --> CANCELLED: Buyer Cancels
    PREPARING --> IN_TRANSIT: Courier / Truck Dispatched

    IN_TRANSIT --> DELIVERED: Local OTP Handover OR Satisfactory Intercity Scale Check
    IN_TRANSIT --> PARTIALLY_DELIVERED: Intercity Shortage > 0.5kg
    IN_TRANSIT --> DISPUTED: Intercity Condition DAMAGED/SPOILED or Flagged Dispute

    PARTIALLY_DELIVERED --> DELIVERED: Admin Resolves (Release Payout / Partial Refund)
    PARTIALLY_DELIVERED --> REFUNDED: Admin Resolves (Full Refund)
    DISPUTED --> DELIVERED: Admin Resolves (Release Payout / Partial Refund)
    DISPUTED --> REFUNDED: Admin Resolves (Full Refund)
```

### 10.1 Inter-City Admin Review Flow (`AdminService.decideIntercityApproval`)
For orders placed in `PENDING_APPROVAL`:
- **Approved + Unpaid `CHAPA`:** Order status -> `APPROVED`; buyer receives SMS + in-app alert (`INTERCITY_APPROVAL_APPROVED`) prompting them to click **Complete Payment** in `My Orders` to start truck dispatch.
- **Approved + Already Paid or `CASH_ON_DELIVERY`:** Order status -> `CONFIRMED`, stock reservation committed, `Shipment` + multi-farm `ShipmentPickup` stops generated automatically, buyer notified via SMS + in-app.
- **Rejected:** Order status -> `CANCELLED`, reserved stock released (`releaseReservation`), buyer notified (`INTERCITY_APPROVAL_REJECTED`) with admin reason.

### 10.2 Tracking Modals (Local vs Inter-City)
When a buyer clicks **Track** (Overview) or **Track Delivery** (`My Orders`), `handleTrackOrder()` checks `GET /api/logistics/buyer/shipment/:orderId` first and falls back to `GET /api/buyer/orders/:orderId/tracking`:

1. **Local Proximity Courier Tracking (`/api/buyer/orders/:orderId/tracking`):**
   - Displays assigned courier's name, click-to-call `phone` (`tel:`), vehicle type, pickup/dropoff info, and 4 milestones: `Order Confirmed`, `Farm Harvest & Packaging`, `Courier En Route`, `Delivered`.
2. **Inter-City Bulk Freight Tracking (`/api/logistics/buyer/shipment/:orderId` or `/api/logistics/shipments/:id`):**
   - Strictly enforces buyer ownership (non-owners `403`, and `/shipments/:id` strips `deliveryOtp` and private buyer phone from unrelated participants).
   - Displays waybill `trackingNumber`, origin/destination cities, scheduled pickup & ETA, allocated freight cost, truck driver name/phone/plate/refrigeration flag (`❄️ Cold-Chain Active`), ordered `ShipmentPickup` farm gate progress, milestone `events` log, `incidents` alerts, copyable 6-digit **Delivery Release PIN** (`deliveryOtp`), and completed `DeliveryConfirmation` snapshot if verified.

### 10.3 Local Delivery Handover (Buyer-to-Courier PIN Exchange)
1. `My Orders` renders the buyer's 6-digit `deliveryOtp` in a highlighted emerald banner with instruction: *"Share this OTP with your local courier at delivery handover"*.
2. On doorstep arrival, the buyer verbally shares the 6-digit OTP with the courier.
3. Courier submits `proofOfDeliveryCode` (`PATCH /api/worker/deliveries/:jobId/status` -> `DELIVERED`):
   - Backend validates timing-safe match (max **5 wrong attempts** before `429`, **24h expiration** for local orders).
   - On match: updates `Order.status = 'DELIVERED'`, clears `deliveryOtp`/`deliveryOtpAttempts`, and settles COD cash reconciliation if applicable.

### 10.4 Inter-City Offloading, Digital Scale Verification & Dispute Flow
For active inter-city orders (not yet `CANCELLED`, `DELIVERED`, `PARTIALLY_DELIVERED`, `DISPUTED`, `PENDING_APPROVAL`, `PENDING_PAYMENT`, or `REFUNDED`), the buyer receives **`Verify Scale Weight`** on order cards and **`Confirm Offloading & Scale Weight`** inside tracking:

1. **Buyer Physical Inspection Modal (`openVerifyDeliveryModal`):**
   - **Measured Scale Weight Received (`receivedQuantityKg`):** Numeric input compared live against `expectedWeightKg`; shows immediate red shortage badge (`Shortage: X.Y kg`) if under-weight. Must be `>= 0`.
   - **Produce & Packaging Condition:**
     - `SATISFACTORY` — *Satisfactory - High Quality, Undamaged*
     - `MINOR_DAMAGE` — *Minor Packaging Abrasion*
     - `DAMAGED` — *Damaged Cargo (Auto-Dispute)*
     - `SPOILED` — *Spoiled / Temperature Compromised (Auto-Dispute)*
   - **6-Digit Carrier Release PIN (`otpCode`):** Verified against `Order.deliveryOtp` (7-day inter-city expiry, max **5 wrong attempts** before `429 OTP_MAX_ATTEMPTS_EXCEEDED`).
   - **Refresh Expired/Locked OTP (`POST /api/logistics/buyer/orders/:orderId/regenerate-otp`):** Clicking **"Refresh Expired/Locked OTP"** mints a fresh 6-digit OTP (`7 days`), resets `deliveryOtpAttempts` to `0`, updates modal/tracking UI, and dispatches SMS + in-app notification (`OTP_REFRESHED`).
   - **Optional Scale/Shortage Photo Upload (`POST /api/logistics/upload`):** Accepts JPEG, PNG, WebP, or PDF up to `5 MB` uploaded to Cloudinary (`agrimarket/logistics/delivery_evidence`).
   - **Optional Inspector Notes (`buyerNotes`) & Explicit Dispute Flag (`raiseDispute`):** Supports free-text inspection notes and an explicit **`Flag Dispute`** checkbox forwarded as `raiseDispute`.
2. **Verification Execution & Escrow Settlement (`POST /api/logistics/shipments/deliver` / `:id/deliver` -> `verifyBuyerDelivery`):**
   - Calculates `shortageKg = max(0, dispatchedWeight - receivedWeight)`.
   - Evaluates **`hasDispute`**: triggered if **`shortageKg > 0.5 kg`** OR **`cargoCondition` is `DAMAGED` or `SPOILED`** OR **`raiseDispute === true`**.
   - **Clean Handover (`hasDispute === false`):**
     - Creates `DeliveryConfirmation` (`resolutionStatus: 'NONE'`).
     - Marks `Order` and `ShipmentOrder` as **`DELIVERED`**, clears `deliveryOtp` (single-use).
     - Moves `TransportSettlement` -> **`ELIGIBLE_FOR_PAYOUT`**.
     - When all stops on the shipment complete, `Shipment.status` -> **`DELIVERED`**, creates `ShipmentEvent`, notifies truck driver & farmers.
   - **Disputed / Shortage Handover (`hasDispute === true`):**
     - Atomically creates a **`Dispute`** record (`status: 'OPEN'`) with auto-generated shortage/damage summary + `buyerNotes`.
     - Marks `DeliveryConfirmation` (`hasDispute: true`, `resolutionStatus: 'PENDING_REVIEW'`).
     - **Protects Escrow:** Never marks order `DELIVERED`! Sets `Order` & `ShipmentOrder` to **`PARTIALLY_DELIVERED`** (if `shortageKg > 0.5`) or **`DISPUTED`** (quality/flag dispute), clears OTP, and freezes **`TransportSettlement.status = 'ON_HOLD_DISPUTE'`**.
     - Sends **`DELIVERY_DISPUTED`** / **`ORDER_DISPUTED`** alerts to driver and all participating farmers.
     - Once all stops finish, `Shipment.status` -> **`PARTIALLY_DELIVERED`**.
3. **Administrative Dispute Resolution (`resolveDisputeAndSettlement`):**
   - Admin resolves disputes with one of three decisions: **`RELEASE_PAYOUT`**, **`PARTIAL_REFUND`**, or **`FULL_REFUND`** (`refundAmount` deducted from `netCarrierPayout`).
   - Updates `Dispute` (`RESOLVED`), `DeliveryConfirmation` (`RESOLVED_RELEASED` or `RESOLVED_REFUND`), `TransportSettlement` (`REFUNDED` or `ELIGIBLE_FOR_PAYOUT`), `Order.status` (`REFUNDED` for full refund, `DELIVERED` otherwise), and logs `AuditLog`.
4. **Incident Reporting (`POST /api/logistics/shipments/:id/incidents`):** Backend authorizes Buyers linked to an order on the shipment to submit incident reports (`type`, `severity`, `title`, `description`, GPS coords, `photoEvidenceUrl`), adding a timeline event and notifying shipment participants. Exposed in both Web (`dashboard/buyer` tracking modal) and Mobile (`shared/order/[id]`) UI.

---

## 11. Order Cancellation & Reservation Release Flows

### 11.1 Buyer-Initiated Cancellation (`POST /api/buyer/orders/:orderId/cancel`)
- **UI Visibility:** In `My Orders`, the **`Cancel`** button renders for pre-transit statuses (`PENDING_PAYMENT`, `PENDING_APPROVAL`, `APPROVED`, `CONFIRMED`, `PREPARING`, `READY_FOR_PICKUP`) and opens an in-UI cancellation modal allowing an optional cancellation `reason` across both Web and Mobile.
- **Backend Pre-Transit Rule Validation (`cancelBuyerOrder`):**
  - Verifies ownership (`buyerId === ctx.userId`, else `404`).
  - **Blocked (`400 ORDER_CANCELLATION_FORBIDDEN`)** if `Order.status` is in `['IN_TRANSIT', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'CANCELLED', 'REFUNDED']` OR if any linked `Shipment.status` is in `['PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING']`.
  - Permitted pre-transit (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `PENDING_PAYMENT`, `CONFIRMED`, `PREPARING`, `READY_FOR_PICKUP`).
- **Transactional Rollback Effects:**
  1. Sets `Order.status = 'CANCELLED'`, `cancelledAt`, `cancellationReason`.
  2. **Inventory Restoration:**
     - If order was pre-confirmation (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `PENDING_PAYMENT`): calls `inventoryService.releaseReservation()` to decrement `reservedQuantity`.
     - If stock had already been committed (`CONFIRMED`, `PREPARING`, `READY_FOR_PICKUP`): increments `ProductListing.stockQuantity` and forces `status = 'ACTIVE'`.
  3. Cancels open `PENDING` `AdminApproval` rows.
  4. Cancels early-stage linked `Shipment` & `ShipmentOrder` rows (`REQUESTED`, `QUOTATION_PENDING`, `AWAITING_APPROVAL`, `SCHEDULED`), clearing `assignedWorkerId`.
  5. Marks linked `TransportSettlement` rows `CANCELLED`.

### 11.2 Expired Unpaid Reservation Release Helper (`inventory.service.ts`)
- `inventoryService.releaseExpiredReservations()` targets orders in `['PENDING_PAYMENT', 'PENDING_APPROVAL']` with `paymentStatus in ['PENDING', 'FAILED']` whose `reservationExpiresAt < NOW()` (batch size `50`), atomically releasing reserved quantities and marking orders `CANCELLED` (`"Inventory reservation expired prior to payment confirmation."`).

---

## 12. Buyer–Farmer Direct Messaging Flows

Accessible via `Talk with Farmer` (`/farmers/[id]`), Nearby Farmers card icons (`Overview`), `Message` buttons (`Saved Farmers`), or the **`Messages`** sidebar/bottom-nav tab (`BuyerChatView` + `message.routes.ts` allowing `BUYER`, `FARMER`, `ADMIN`, `SUPERADMIN`).

1. **Conversation Initialization (`POST /api/messages/conversations`):**
   - Resolves `farmerId` from either a `User.id` or `FarmerProfile.id` (`404` if missing; blocks self-messaging `400 SELF_MESSAGING_DISALLOWED`).
   - Enforces a unique `(buyerId, farmerId)` `Conversation` row (creates one if none exists, or retrieves the existing thread).
   - If `initialMessage` is supplied, saves a `ChatMessage`, updates `lastMessageText` (100-char preview) & `lastMessageAt`, and inserts an in-app `DIRECT_MESSAGE` notification for the farmer.
2. **Thread List & Unread Badges (`GET /api/messages/conversations`):**
   - Ordered newest-first by `lastMessageAt`, batch-computing unread messages sent by the farmer (`senderId !== buyerId && isRead === false`).
   - Client provides live search filtering by farmer name, farm name, or last message text.
3. **Loading Thread & Auto-Read (`GET /api/messages/conversations/:id`):**
   - Enforces participant check (buyer or farmer of conversation, or Admin/SuperAdmin; else `403`).
   - Loads latest `100` messages chronologically and **automatically marks unread farmer messages as read** (`isRead: true`, `readAt`).
   - **`BuyerChatView` Live Polling:** Polls active conversation every **`4` seconds** silently while open.
   - Displays verified grower badge, partner phone number (`Call Grower` `tel:` link), and read status (`Check` sent vs emerald `CheckCheck` read on buyer messages).
4. **Sending Messages (`POST /api/messages/conversations/:id/messages`):**
   - Validates non-empty trimmed content up to `2,000` characters (`400` if exceeded).
   - Frontend appends an **optimistic bubble** immediately; on network/validation error, reverts the bubble, restores input draft, and shows dismissible error alert.
   - Backend updates `Conversation.lastMessageText`/`lastMessageAt` and creates a `DIRECT_MESSAGE` notification for the farmer.
5. **Explicit Read Marker (`PATCH /api/messages/conversations/:id/read`):** Exposed via API for marking unread incoming messages read without reloading full payload.

---

## 13. Saved Farmers, Favorite Products & Delivery Address Flows

### 13.1 Saved Farmers (`farmers` tab)
- **`GET /api/buyer/saved-farmers`:** Lists bookmarked farmers with Haversine distance, location, aggregated rating/review count, and active produce list.
- **`POST /api/buyer/saved-farmers/:farmerId/toggle`:** Verifies target exists as `role: 'FARMER'` (`404` otherwise), toggles `SavedFarmer` row (`isSaved: true | false`), returns updated total count.

### 13.2 Favorite Products (`favorites` tab)
- **`GET /api/buyer/favorites`:** Lists bookmarked product listings with price, unit, stock, distance, and farmer/farm info.
- **`POST /api/buyer/favorites/:listingId/toggle`:** Verifies listing exists (`404` otherwise), toggles `ProductFavorite` row (`isFavorite: true | false`), returns updated total count.

### 13.3 Delivery Address Book (`addresses` tab)
- **`GET /api/buyer/addresses`:** Sorted by `isDefault DESC, createdAt DESC`.
- **`POST /api/buyer/addresses`:**
  - Modal **Auto-Detect Real GPS** triggers `navigator.geolocation` + Nominatim reverse geocoding on Web (and `LocationPickerModal` with `Location.reverseGeocodeAsync` + Nominatim fallback on Mobile) to prefill `streetAddress`, `city`, `subcity`, `latitude`, and `longitude`.
  - Backend validates coordinates (`-90..90` lat, `-180..180` lng). When `isDefault: true`, atomically clears `isDefault` on the buyer's existing addresses first.
- **`PUT /api/buyer/addresses/:addressId`:** Ownership-checked (`403 FORBIDDEN_ADDRESS`); enforces default address exclusivity on update. Both Web and Mobile UI expose **Edit**, **Set Default**, and **Delete** address actions.
- **`DELETE /api/buyer/addresses/:addressId`:**
  - Ownership-checked (`403`).
  - **Active Order Protection:** Checks if any active buyer order (`PENDING_PAYMENT`, `PENDING_APPROVAL`, `APPROVED`, `CONFIRMED`, `PREPARING`, `READY_FOR_PICKUP`, `IN_TRANSIT`) references that `streetAddress`; blocks deletion with **`400 ADDRESS_IN_USE`** (`"Cannot delete address linked to an active in-transit delivery or open order."`).

---

## 14. Notifications, Support Tickets, Profile, Settings & Admin Moderation

### 14.1 Notifications Drawer (`Bell` button)
- **`GET /api/buyer/notifications`:** Ordered newest-first for `req.auth.sub`. Bell renders an emerald pulse badge whenever `dashboardData.unreadNotificationsCount > 0`. Drawer highlights unread items (`!readAt`).
- **`PATCH /api/buyer/notifications/:notifId/read`:** Enforces `existing.userId === ctx.userId` (`403 FORBIDDEN_NOTIFICATION`) and sets `readAt`.

### 14.2 Customer Support Tickets (`Contact Support` modal)
- Triggered from the sidebar **"Need Help?"** card -> submits `POST /api/buyer/support`.
- Requires `subject`, `message`, optional `category` (`ORDER_ISSUE`, `PAYMENT_INQUIRY`, `PRODUCE_QUALITY`, `GENERAL`), and optional `orderId`.
- Persists `SupportTicket` with `status: 'OPEN'`.

### 14.3 Buyer Profile, Backend Preferences, i18n & Avatar Management
- **Profile Tab (`profile`):** Editable Full Name, Phone, and Email (`PUT /api/auth/profile`), Password Change form (`PUT /api/auth/password`), and Cloudinary Profile Photo Upload/Remove (`POST` & `DELETE /api/auth/profile/avatar`, `<= 3 MB`, stored under `agrimarket/avatars`).
- **Settings Tab (`settings`) — PostgreSQL Source of Truth (`UserProfile.preferredLanguage`, `UserProfile.orderSmsUpdates`):**
  - **Language (`GET/PUT/PATCH /api/auth/preferences`):** Supports `en` (**Full**), `am` (**Preview** — Amharic), and `om` (**Preview** — Afaan Oromo) using the extensible dictionary modules `frontend/src/lib/i18n.ts` and `mobile/src/lib/i18n.ts`. `localStorage` (`agrimarket_lang`) is used only as a fast optional UX cache; PostgreSQL `UserProfile` is authoritative across Web & Mobile. Partial coverage notices are shown honestly whenever `am` or `om` is selected.
  - **Order SMS Updates (`orderSmsUpdates`):** Persisted boolean on `UserProfile`. When disabled (`false`), `NotificationService.notifyUserLogisticsEvent()` suppresses optional order/logistics SMS dispatches while **never** suppressing essential security or OTP authentication SMS.
  - **Account Sessions:** Wires both `Sign Out` (`await logout()`) and `Sign Out All Devices` (`await logoutAll()`).

### 14.4 Administrative Buyer Moderation (`AdminService.updateBuyerStatus`)
- Admins & SuperAdmins manage buyer accounts via `/dashboard/admin/buyers` (`GET /api/admin/buyers`, `PATCH /api/admin/buyers/:id/status`).
- When an Admin **suspends** a customer (`isActive: false`):
  - Updates `User.isActive = false` and **increments `tokenVersion`**.
  - Revokes all active `RefreshToken` rows for that customer.
  - Active sessions fail immediately on next API call with `401 ACCOUNT_DEACTIVATED`, and future logins fail with `401`.
- Reactivating (`isActive: true`) restores login access without restoring old revoked sessions.

---

## 15. PWA Offline Resilience, Security Headers & Rate Limits

### 15.1 Progressive Web App & Auth-Safe Service Worker (`frontend/public/sw.js` & `PwaInstallPrompt.tsx`)
- **Pre-cached Shell (`agrimarket-static-v2`):** `/`, `/offline`, `/manifest.webmanifest`, icons, signup landscape hero.
- **Security Isolation Rule (`PRIVATE_ROUTE_PREFIXES`):** Navigations under `/dashboard`, `/onboarding`, `/admin`, `/orders`, `/profile`, `/messages`, `/settings`, `/worker`, `/farmer`, `/buyer` are **NEVER cached** (`cache: 'no-store'`). When offline, the browser safely falls back to **`/offline`** (which shows cached draft assurance and `"Check Connection"` retry) without ever caching or leaking another user's private order/dashboard data.
- **Public Nav Cache & Asset Caching:** Public pages (`/`, `/products`, `/farmers`, `/login`, `/signup`, `/verify-otp`, `/forgot-password`, `/reset-password`, `/privacy`, `/terms`, `/offline`) update cache on 200 OK and fall back when offline; static `/_next/static/`, `/images/`, `/icons/`, `/fonts/` use Stale-While-Revalidate.
- **Network Passthrough:** `/api/*`, non-GET methods, cross-origin hosts (e.g., Chapa, backend API host), `_rsc` payloads, and WebSockets bypass cache completely.
- **Online/Offline UX (`PwaInstallPrompt`):** Fixed amber status ribbon while `navigator.onLine === false`, emerald reconnect toast on `online` event, and deferred `beforeinstallprompt` install banner (dismissible for 7 days via `localStorage` `agrimarket_pwa_install_dismissed`).

### 15.2 API Rate Limiting Tiers (`backend/src/middleware/rateLimiter.ts`)
| Limiter | Applied Endpoints | Max Requests | Window | Key Scope |
| :--- | :--- | :--- | :--- | :--- |
| `authRateLimiter` | `/api/auth/login`, `/register`, `/google`, `/google/link` | `20` | `15 min` | Client IP |
| `refreshRateLimiter` | `/api/auth/refresh` | `120` | `15 min` | Client IP |
| `passwordRecoveryLimiter` | `/api/auth/forgot-password`, `/reset-password` | `5` | `15 min` | IP + Identifier |
| `otpVerificationLimiter` | `/api/auth/verify-otp`, `/resend-otp`, `/verify-reset-code` | `6` | `15 min` | IP + Identifier |
| `paymentRateLimiter` | `/api/payment/*` | `40` | `15 min` | IP + Route path |
| `apiRateLimiter` | `/api/buyer/*`, `/onboarding/*`, `/messages/*`, `/logistics/*`, `/location/*` | `250` | `5 min` | Client IP |

---

## 16. Cross-Platform Parity & Remaining Scope

1. **Unified Chapa Payment Lifecycle (Web + Mobile + Backend):** All online payments flow solely through **Chapa** hosted checkout (`CHAPA` + `CASH_ON_DELIVERY`). Legacy `TELEBIRR`/`CBEBIRR` inputs normalize to `CHAPA` server-side; standalone wallet buttons were removed from Web & Mobile. Payment retry runs on the same `orderId` without creating duplicate orders.
2. **Synchronized Guest & Authenticated Cart (`buyer_cart_items`):**
   - **Web:** `CartContext` (`localStorage` key `agrimarket_guest_cart`) is shared by landing pages, `/products`, `/farmers`, `CartDrawer`, and `/dashboard/buyer`. On login, `POST /api/buyer/cart/sync` merges guest items into PostgreSQL `buyer_cart_items`, and subsequent mutations sync via `PUT/DELETE /api/buyer/cart`.
   - **Mobile:** Guests open directly into `(buyer)/home` without a login wall, browse products/farmers/posts/ratings, and manage a persistent guest cart in `SecureStore` (`agrimarket_cart`). Checkout, orders, favorites, ratings/reviews, post likes, reports, and account settings require login (with `?redirect=` returning buyers straight to checkout after auth and syncing the guest cart via `POST /api/buyer/cart/sync`).
3. **Backend-Persisted Preferences & Incremental i18n:** `UserProfile.preferredLanguage` (`en` / `am` / `om`) and `UserProfile.orderSmsUpdates` (`boolean`) persist in PostgreSQL and sync via `GET/PUT/PATCH /api/auth/preferences` across Web & Mobile. `en` has full coverage; `am` and `om` are labeled honestly as **Preview** dictionaries until complete app-wide translation strings are authored.
4. **Ratings, Farmer Activity Posts, Comments, Reporting & Buyer Self-Service:** Both Web and Mobile surface Farmer Posts (`/api/posts/farmer/:farmerId`, like toggle, plus full comments via `GET/POST /api/posts/:postId/comments` and `DELETE /api/posts/comments/:commentId`), separate Farmer/Delivery Worker Ratings (`/api/ratings/*`), private Reporting (`/api/reports`), editable Profile/Avatar/Password, Web Buyer Profile `LocationShareWidget`, Address Edit/Set Default (with reverse-geocoding on Mobile `LocationPickerModal`), Notification mark-read, Order-linked categorized Support Tickets, Mobile & Web Inter-City Freight Waybill / Scale Verification / Transit Incident reporting (`POST /api/logistics/shipments/:id/incidents`), Mobile `Produce`/`Farmers` Favorites switcher + price-range filtering, and Global `Sign Out All Devices` (`POST /api/auth/logout-all`).
5. **Reservation Expiry Scheduler:** `backend/src/index.ts` schedules `inventoryService.releaseExpiredReservations()` every 60 seconds with non-overlapping execution and graceful shutdown cleanup.

---

## 17. Complete Customer API & UI Route Reference Matrix

### 17.1 Frontend Customer Pages
| Route | Guard | Primary Purpose |
| :--- | :--- | :--- |
| `/` | Public | Landing page, categories, featured harvests, inter-city corridors modal, global `CartDrawer` |
| `/products`, `/products/[id]` | Public | Nearest-first product catalog search/sort/filter & detailed harvest inspection |
| `/farmers`, `/farmers/[id]` | Public | Verified farmer directory & farm store profiles with `Talk with Farmer` |
| `/login`, `/signup` | Public (Reverse Auth Redirect) | Credentials login (`rememberMe`), registration, Google OAuth entry |
| `/verify-otp`, `/auth/google/callback` | Public | 6-digit SMS/Email OTP confirmation & Google OAuth / password-link completion |
| `/forgot-password`, `/reset-password` | Public | Single-use 6-digit recovery OTP request & password reset |
| `/onboarding/select-role` | Auth (`PENDING_ROLE`) | Role selection; choosing `BUYER` completes onboarding immediately |
| `/dashboard/buyer`, `/dashboard/buyer/[tab]` | Auth (`BUYER`, `ADMIN`, `SUPERADMIN`) | Full 9-tab Buyer Portal, local/inter-city cart, Chapa verify hook, OTP & scale modals |
| `/checkout/simulate-chapa` | Auth (`BUYER`, `ADMIN`, `SUPERADMIN`) | Non-production Chapa sandbox payment channel simulator (`Telebirr`, `CBE Birr`, `Card`) |
| `/offline` | Public (PWA) | Safe offline fallback for uncached private portals and disconnected states |

### 17.2 Backend Customer-Accessible Endpoints
| Domain | Method & Endpoint | Access | Core Behavior |
| :--- | :--- | :--- | :--- |
| **Discovery** | `GET /api/buyer/products` | `optionalAuth` | Nearest-first catalog search (`search`, `category`, `sortBy`, `minPrice`, `maxPrice`, `lat`, `lng`) |
| **Discovery** | `GET /api/buyer/products/:productId` | `optionalAuth` | Single harvest details, farmer ratings & up to 4 related harvests |
| **Discovery** | `GET /api/buyer/farmers`, `/farmers/nearby` | `optionalAuth` | Verified farmers within radius sorted nearest-first (`lat`, `lng`, `radius`) |
| **Discovery** | `GET /api/buyer/farmers/:farmerId` | `optionalAuth` | Farmer profile, bio, ratings & active product catalog |
| **Discovery** | `GET /api/buyer/categories` | `optionalAuth` | Active taxonomy with live active-listing counts |
| **Logistics (Public)** | `GET /api/logistics/policies/public`, `/corridors/public` | Public | Active logistics policy rules, city corridors & published fleet rate cards |
| **Logistics (Public)** | `POST /api/logistics/fulfillment/evaluate`, `/quotations/calculate` | Public | Fulfillment eligibility evaluator (`LOCAL_DELIVERY` vs `INTERCITY_BULK` vs `UNFULFILLABLE`) & fixed freight calculator |
| **Checkout** | `POST /api/buyer/checkout/calculate` | `optionalAuth` | Authoritative produce + freight/delivery + commission + tax/discount quote |
| **Orders** | `POST /api/buyer/orders` | `BUYER, ADMIN, SUPERADMIN` | Idempotent order creation, HMAC quotation check, atomic stock reserve & dispatch/approval init |
| **Orders** | `GET /api/buyer/dashboard`, `/orders`, `/orders/:orderId` | `BUYER, ADMIN, SUPERADMIN` | Metrics overview, order list (`?status=`) & immutable snapshot order detail |
| **Orders** | `POST /api/buyer/orders/:orderId/cancel` | `BUYER, ADMIN, SUPERADMIN` | Pre-transit order cancellation with reserved/committed stock & settlement rollback |
| **Tracking & Handover** | `GET /api/buyer/orders/:orderId/tracking` | `BUYER, ADMIN, SUPERADMIN` | Local courier status, phone, vehicle & 4-stage timeline |
| **Tracking & Handover** | `GET /api/logistics/buyer/shipment/:orderId`, `/shipments/:id` | Auth / Buyer | Inter-city shipment waybill, truck/cold-chain details, stops, events, OTP PIN & confirmation |
| **Tracking & Handover** | `POST /api/logistics/shipments/deliver`, `/shipments/:id/deliver` | `BUYER, ADMIN, SUPERADMIN` | OTP verification + measured kg scale check -> `DELIVERED` or `Dispute` (`ON_HOLD_DISPUTE`) |
| **Tracking & Handover** | `POST /api/logistics/buyer/orders/:orderId/regenerate-otp` | `BUYER, ADMIN, SUPERADMIN` | Refresh expired/locked 6-digit OTP (7d TTL, resets attempts to 0, sends SMS) |
| **Tracking & Handover** | `POST /api/logistics/upload`, `/shipments/:id/incidents` | `BUYER` allowed | Cloudinary offloading photo upload (`<=5MB`) & shipment participant incident logging |
| **Payments** | `POST /api/payment/chapa/initialize` | Auth | Initialize Chapa checkout session or dev sandbox URL (`PENDING_APPROVAL` blocked) |
| **Payments** | `GET /api/payment/chapa/verify/:txRef`, `/status/:orderId` | Auth | Server-to-server Chapa verification (ETB + amount match) & payment status check |
| **Payments** | `POST /api/payment/simulate-success` | Auth | Non-production sandbox confirmation trigger |
| **Payments** | `POST /api/payment/chapa/webhook` *(+ 3 aliases)* | HMAC-SHA256 | Gateway webhook finalizing `CONFIRMED` + dispatch or `FAILED` -> `CANCELLED` |
| **Addresses** | `GET/POST /api/buyer/addresses`, `PUT/DELETE /addresses/:addressId` | `BUYER, ADMIN, SUPERADMIN` | Saved address CRUD with default exclusivity & active-order delete guard |
| **Bookmarks** | `GET/POST toggle` on `/saved-farmers` & `/favorites` | `BUYER, ADMIN, SUPERADMIN` | Persistent farmer & product bookmark management |
| **Messaging** | `POST/GET /api/messages/conversations`, `/conversations/:id/messages`, `PATCH .../read` | `BUYER, FARMER, ADMIN, SUPERADMIN` | Buyer–farmer persistent chat threads, auto-read & unread counts |
| **Notifications & Support** | `GET /api/buyer/notifications`, `PATCH .../read`, `POST /api/buyer/support` | `BUYER, ADMIN, SUPERADMIN` | Notification feed & support ticket submission (`OPEN`) |
| **Cart Sync** | `GET/PUT/DELETE /api/buyer/cart`, `POST /api/buyer/cart/sync` | `BUYER, ADMIN, SUPERADMIN` | Persistent PostgreSQL cart CRUD & guest-cart merge upon authentication |
| **Social & Reputation** | `GET /api/posts/farmer/:farmerId`, `POST /api/posts/:postId/toggle-like`, `GET/POST /api/posts/:postId/comments`, `DELETE /api/posts/comments/:commentId`, `GET /api/ratings/{farmers,workers}/:id`, `GET /api/ratings/eligibility/:orderId`, `POST /api/ratings/{farmer,delivery-worker}`, `POST /api/reports` | Public read / Auth write | Farmer activity posts, likes, comments, separate farmer & worker ratings, and private safety reporting |
| **Preferences & Account** | `GET/PUT/PATCH /api/auth/preferences`, `PUT /api/auth/profile`, `PUT /api/auth/password`, `POST/DELETE /api/auth/profile/avatar`, `POST /api/auth/logout-all` | Auth | Persisted language/SMS preferences, editable profile, password rotation, avatar upload, and global session revocation |
| **Auth & Onboarding** | `/api/auth/*`, `/api/onboarding/select-role`, `/api/locations/*` | Public / Auth | Registration, OTP, Google OAuth/Link, JWT refresh rotation, password reset, `BUYER` role completion & location APIs |

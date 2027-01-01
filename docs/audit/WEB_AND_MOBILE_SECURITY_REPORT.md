# AgriMarket Web & Mobile Security Audit Report

**Audit Date:** 2027-01-01  
**Web Stack:** Next.js `^15.2.0` (App Router) + React `^19.0.0` + Tailwind v4 + MapLibre GL  
**Mobile Stack:** Expo `~58.1.4` (Managed CNG) + Expo Router `~58.1.1` + React Native `0.88.2` + `expo-secure-store`

---

## 1. Authentication, JWT & Session Lifecycle Comparison

| Security Control | Web Implementation | Mobile Implementation | Risk / Gap |
|---|---|---|---|
| **Access Token Storage** | **In-memory JS variable** (`memoryAccessToken` in [`auth.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/auth.ts#L31)); NOT saved to `localStorage` | Stored in native **SecureStore** (`ACCESS_TOKEN_KEY` in [`storage.ts`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/storage.ts#L10)) + memory cache | **Web Good** against `localStorage` JWT theft; however see Cookie duplication below! |
| **Refresh Token Storage** | `HttpOnly` cookie `agrimarket_refresh` set cross-site (`SameSite=None` on Render) OR first-party proxied (`SameSite=Lax` via [`/api/auth/[...path]`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/api/auth/[...path]/route.ts)) | Stored in **SecureStore** (`REFRESH_TOKEN_KEY`), cleared if `rememberMe=false` via `setSessionPersistence(false)` | **Critical CSRF Gap (`AUD-P0-001`)**: Web `accessToken` is ALSO sent in `HttpOnly` cookie because `COOKIE_ONLY_WEB_AUTH=false` & no CSRF token protects mutating calls |
| **Multi-Tab / Concurrent Refresh** | Single-tab `refreshPromise` dedup in `auth.ts:323`; separate browser tabs DO NOT coordinate refresh | Single-flight `refreshPromise` in `mobile/src/services/api.ts:210` | **Medium (`AUD-P2-001`)**: Two open web tabs refreshing simultaneously cause the 2nd tab to trigger backend refresh-token reuse detection (`auth.service.ts:290`), revoking the whole family and signing out the user |
| **Logout & Revocation** | Calls `/api/auth/logout` / `/logout-all`; clears memory tokens, profile cache, cookies, `agrimarket_courier_offline_queue_v1`, `agrimarket_gps_offline_queue_v1` | Calls `/api/auth/logout` (with `refreshToken`), `clearPushTokenOnSignOut()`, disconnects Socket, clears offline actions & `SecureStore` | Mobile & Web cleanup on logout is solid (`MOB_TEST` #6/#7, `FE_TEST` #39) |
| **JWT Signing & Claims** | Backend signs HS256 (`expiresIn: 15m`) `{ sub, role, tokenVersion }` (`auth.service.ts:127`) | Same backend JWT | **`AUD-P2-001`**: Backend `jwt.verify` omits `algorithms`, `iss`, `aud` validation |
| **Session Expiry & Unverified Login** | Web `signup` & `verify-otp` receive tokens immediately on `/register` (`auth.service.ts:518`) | Mobile `authApi.register` ignores returned tokens in TS type, guiding users cleanly to `/verify-otp` | **`AUD-P0-002`**: Backend itself grants valid sessions before OTP verification on both `/register` and `/login` |

---

## 2. Web Application Security Audit ([`frontend/`](file:///d:/Final_Project/Agriculture_marketplace/frontend/))

### 2.1 Confirmed Security & Functional Findings

1. **`[AUD-P0-001]` Cross-Site Cookie Auth Without CSRF Tokens (`authCookieProxy.ts`, `auth.controller.ts`, `requireAuth.ts`)**:
   - In [`next.config.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/next.config.ts#L71-L76), `/api/:path*` rewrites to Render, while `/api/auth/[...path]/route.ts` explicitly intercepts auth endpoints, strips upstream `Domain=`, and rewrites cookies to `SameSite=Lax` (`Secure` on HTTPS). Meanwhile direct client API calls (`${API_BASE_URL}/api/...`) send `credentials: 'include'` directly to Render carrying `SameSite=None` `accessToken` cookies! Without CSRF tokens on non-GET routes, any cookie-based authentication leaves state-changing endpoints vulnerable to CSRF.
2. **`[AUD-P2-004]` Missing Browser CSP & HSTS Headers on Frontend (`next.config.ts` & `middleware.ts`)**:
   - [`frontend/next.config.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/next.config.ts#L40-L68) only sets `Cross-Origin-Opener-Policy: same-origin-allow-popups` and `Content-Type`/`Cache-Control` for `/workers/*`.
   - [`frontend/src/middleware.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/middleware.ts#L70-L85) sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` ONLY on matched HTML page routes—excluding `/api`, `_next`, `/icons`, `/images`, and setting **zero `Content-Security-Policy` or `Strict-Transport-Security`** headers on the Next.js frontend origin!
3. **`[AUD-P2-004b]` Weak Edge Middleware Route Guard (`frontend/src/middleware.ts:37-42`)**:
   - `middleware.ts` checks `Boolean(request.cookies.get('agrimarket_refresh')?.value) || Boolean(accessToken) || Boolean(agrimarket_session)` without validating any JWT signature or role claim. Setting `document.cookie = "agrimarket_session=1"` bypasses edge redirect, deferring authorization solely to client-side `RouteGuard` ([`RouteGuard.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/auth/RouteGuard.tsx)). While protected API data still fails `401`/`403` at backend, Next.js page shells/bundles are served before client redirect.
4. **`[AUD-P1-005]` Checkout Cargo Weight Mismatch (`frontend/src/components/cart/CartDrawer.tsx:102` & `buyer/page.tsx:983`)**:
   - `CartDrawer.tsx` computes `totalWeightKg = items.reduce((acc, item) => acc + item.quantity, 0)` without unit weights (e.g., showing `10 kg` for `10 quintals` = 1,000 kg), and `buyer/page.tsx` falls back similarly for `openVerifyDeliveryModal`.
5. **`[AUD-P1-007]` Misleading SuperAdmin Security UI (`frontend/src/app/dashboard/superadmin/security/page.tsx:65-140`)**:
   - Displays static `getValue: () => true` checkmarks for JWT, RBAC, CORS, Validation, SQLi, Safe Errors, Session Revocation, Privilege Escalation, Audit Logging, plus `p.csrfProtected` (`true` hardcoded by backend) regardless of actual deployment configuration.
6. **DOM Injection & XSS Inspection (Verified Clean with One Hardening Note)**:
   - `layout.tsx:68` uses `dangerouslySetInnerHTML` strictly with static hardcoded strings reading `agrimarket-theme` and `agrimarket_lang` (`en`/`am`/`om` whitelist)—no user input.
   - [`BaseMapMarker.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/map/BaseMapMarker.tsx#L91,L122-L128) assigns `pin.innerHTML = iconSvg` (from internal SVG icon constants; ensure callers never pass user HTML) and properly escapes marker popup `title`/`subtitle` via `escapeHtml()`.
   - [`ChatMessage.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/chatbot/ChatMessage.tsx) renders AI markdown manually with React elements (`<strong>`, `<span>`), completely avoiding raw HTML injection!
   - [`DocumentViewerModal.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/components/admin/DocumentViewerModal.tsx) and [`documentAccess.ts`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/documentAccess.ts) fetch KYC PDFs/images via authenticated `Blob` (`Authorization: Bearer`) with magic-byte MIME sniffing, revoking `URL.createObjectURL` cleanly on modal close/unmount (`FE_TEST` #9–#14 passed).

### 2.2 Positive Web Security Controls
- Google OAuth redirect generates a random 16-byte nonce stored in `sessionStorage` (`agrimarket_google_oauth_nonce`) and verified in [`auth/google/callback/page.tsx`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/auth/google/callback/page.tsx#L60-L80), with `sanitizeRedirectPath()` blocking protocol-relative (`//`, `/\`) and external (`://`) open redirects.
- User profile localStorage cache ([`auth.ts:272-286`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/lib/auth.ts#L272-L286)) strips `email` and `phone` PII and enforces a 12-hour TTL.
- Production payment simulation UI ([`simulate-chapa/page.tsx:10`](file:///d:/Final_Project/Agriculture_marketplace/frontend/src/app/checkout/simulate-chapa/page.tsx#L10)) is dead-gated behind `NODE_ENV !== 'production' && NEXT_PUBLIC_PAYMENT_SIMULATION_ENABLED === 'true'`.
- Service Worker ([`public/sw.js`](file:///d:/Final_Project/Agriculture_marketplace/frontend/public/sw.js)) skips `/api/`, `/_next/`, WebSockets, and `no-store` private dashboard routes.

---

## 3. Mobile Application Security Audit — Android & iOS ([`mobile/`](file:///d:/Final_Project/Agriculture_marketplace/mobile/))

> [!NOTE]
> Native directories (`mobile/android/` and `mobile/ios/`) do **not** exist in git (`Test-Path` returned `False`); Expo Managed CNG generates native manifests from [`mobile/app.json`](file:///d:/Final_Project/Agriculture_marketplace/mobile/app.json) and plugin config during `eas build`.

### 3.1 Platform Security Assessment Matrix

| Control | Android Status | iOS Status | Exact File Evidence & Gap |
|---|---|---|---|
| **Encrypted Token Storage** | **Implemented** (`expo-secure-store` uses Android Keystore + EncryptedSharedPreferences) | **Implemented** (`expo-secure-store` uses iOS Keychain) | [`storage.ts`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/storage.ts#L76-L86); validates stored JSON user schema & role enum via `isValidStoredUser()`. **`P3`**: Does not pass explicit `keychainAccessible` (default `WHEN_UNLOCKED` can fail background GPS token reloads in [`useDriverLocationTracker.ts:55`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/hooks/useDriverLocationTracker.ts#L55) while iOS phone is locked). |
| **Unencrypted Local Cache / Backup** | **Gap (`AUD-P1-009`)**: `android.allowBackup` is NOT set to `false` in `app.json`! | Standard device backups | Cart, offline GPS fixes (`locationQueue.ts`), and offline driver actions (`offlineActionQueue.ts`) reside in unencrypted `AsyncStorage`. Without `android:allowBackup="false"`, ADB/cloud backups could extract local queues/routes (`P1` hardening before Play release). |
| **Deep Links & OAuth CSRF** | **`P1` Custom scheme hijack risk**: `intentFilters` uses `"scheme": "agrimarket"` with `"autoVerify": false`! | **Custom scheme only**: `ios.associatedDomains` missing! | [`mobile/app.json`](file:///d:/Final_Project/Agriculture_marketplace/mobile/app.json#L32-L44), [`googleRedirect.ts`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/googleRedirect.ts#L58-L78). Any rogue app registering `agrimarket://` on Android can intercept OAuth redirect codes; OAuth flow sends Web `client_id` **without PKCE (`code_challenge`)**! Mitigated partially by checking `params.state === pending.state` in `SecureStore`. |
| **Transport Security & Pinning** | Cleartext blocked in release JS check (`resolveApiBaseUrl` rejects non-loopback `http://` when `!__DEV__`); **No SSL Pinning** & **No `network_security_config.xml`** | ATS active via OS defaults; **No SSL Pinning** | [`mobile/src/services/api.ts:21-35`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/api.ts#L21-L35); [`docs/ops/mobile-pinning.md`](file:///d:/Final_Project/Agriculture_marketplace/docs/ops/mobile-pinning.md) documents future pinning, not implemented in runtime/prebuild plugins. |
| **Root / Jailbreak / Debug / Play Integrity** | No root detection, no Play Integrity attestation; managed EAS release disables JS `__DEV__` | No jailbreak detection or App Attest | High-risk financial / driver GPS spoofing vectors rely on server checks (`LOCATION_MAX_SPEED_KMH`, server OTP/Chapa verification) rather than client integrity signals. |
| **Background Location Permissions** | Requests `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION` for **all** users in shared APK (`app.json:45-51`) | `NSLocationAlwaysAndWhenInUseUsageDescription` + `UIBackgroundModes: ["location"]` | [`mobile/app.json`](file:///d:/Final_Project/Agriculture_marketplace/mobile/app.json#L13-L61). Google Play / Apple App Store reviewers scrutinize `ACCESS_BACKGROUND_LOCATION` when buyer/farmer roles never use background location; ensure clear Play policy declaration/consent UI or role-conditional UX. |
| **Push Notification Entitlements** | **Missing dependency (`expo-notifications`)** | **Missing dependency (`expo-notifications`)** | [`pushNotifications.ts:14`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/pushNotifications.ts#L14) dynamically `require('expo-notifications')`, catching missing module and returning `null`. |
| **Client-Side Role Isolation** | Redirects `ADMIN`/`SUPERADMIN` to `/admin-blocked` modal; guards `(buyer)`/`(farmer)`/`(driver)` layouts via `homeRouteForRole()` | Same | Server remains ultimate authority via `requireRole()` on all APIs; verified across `phase1-mobile-guards.test.mjs` and `api-and-security.test.mjs`. |

### 3.2 Native Security Recommendations Before App Store / Play Store Submission
1. Add an Expo Config Plugin or `expo-build-properties` configuration setting `android:allowBackup="false"`, explicit Release ProGuard/R8 shrinking (`enableProguardInReleaseBuilds: true`), and custom Android `network_security_config.xml` disabling cleartext even in release builds.
2. Replace `agrimarket://` OAuth return with verified **HTTPS Android App Links (`autoVerify: true`) + iOS Universal Links (`associatedDomains`)** and add **PKCE (`code_challenge`/`code_verifier`)** on Google OAuth requests.
3. Bundle TLS certificate / SPKI public key pinning for `api.*` and `*.chapa.co` (with dual backup pins) via native networking plugin before high-volume launch.
4. Install and configure `expo-notifications` with Firebase Cloud Messaging (Android) and APNs credentials (iOS) if push notifications are promised at launch.

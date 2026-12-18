# AgriMarket Mobile App — Development Report

React Native (Expo SDK 58) + TypeScript app in `mobile/`, consuming the existing Express/Prisma backend. No duplicate backend or database was created.

## Architecture

- **Router**: Expo Router, routes in `mobile/src/app/` (per `mobile/AGENTS.md`).
- **Roles**: `(farmer)/`, `(buyer)/`, `(driver)/` tab navigators with role guards; `(auth)/` for login/register/OTP/forgot-password; `shared/` for cross-role detail screens; `admin-blocked` for ADMIN/SUPERADMIN.
- **State**: `AuthContext` (session restore, login/register/OTP/logout, token refresh), `CartContext` (cart persisted in SecureStore).
- **API layer**: `src/services/api.ts` — `apiFetch` with Bearer auth, automatic 401 → `/api/auth/refresh` → retry, `EXPO_PUBLIC_API_URL` env override. Role services: `authApi`, `buyerApi`, `farmerApi`, `workerApi`, `messageApi`.
- **Design system**: `src/constants/theme.ts` tokens extracted from the web app's globals.css (forest green `#075C3B`, ivory `#FAF8F5`, gold accents); reusable kit in `src/components/ui.tsx` + `cards.tsx` matching the website's rounded-card language.

## Screens implemented

**Auth** — login (identifier+password, remember me), register, OTP verification, forgot/reset password.

**Buyer** — home aligned with the web overview (see parity doc): time-aware greeting + backend subtitle, all 4 web metric cards (Total Orders, Ongoing Deliveries, Saved Farmers, Total Spent — with real change/status sub-labels), **real categories** from `/api/buyer/dashboard` `popularCategories` (image thumbs, hardcoded fallback), nearby farmers with **5/10/15/20 km radius selector** wired to `/api/buyer/farmers/nearby?radius=`, delivery promo card, unread-notification badge; promo banner, fresh products, recent orders, cart badge, marketplace browse (search, category chips, price sort, product/farmer tabs), product detail (gallery image, price, stock, farmer card, qty selector, **Add to Cart** + Buy Now, message farmer, favorite), farmer profile (products grid, save, message), cart (qty controls, remove), checkout (saved-address picker or manual address, payment method COD/Chapa/Telebirr, `checkout/calculate` totals, `createOrder` with idempotency key, Chapa redirect for digital payments), orders (status filters, pay-now via Chapa, cancel, track), favorites, addresses CRUD, messages + chat, notifications, support assistant.

**Farmer** — dashboard aligned with the web dashboard (see `docs/MOBILE_DASHBOARD_PARITY.md`): web-parity stat cards (Active Listings / Pending Orders / Total Orders / Total Products with subtitles), **revenue bar chart** with Week/Month/Year selector via `/api/farmer/analytics`, verification banner (PENDING/REJECTED/SUSPENDED + admin note), unread-notification badge, featured-product card, earnings strip, Local Market card (region/woreda), recent orders ×5, tip card. Products (list, delete, **create** with photo upload via `expo-image-picker` → `/api/farmer/upload-image` → `imageUrl`/`imagePublicId`, **edit** incl. status ACTIVE/PAUSED/OUT_OF_STOCK), orders (status transitions), **earnings screen** (balances, payout destination, transactions — hidden tab), messages + chat, profile (farm fields, verification status), notifications, support.

**Driver** — dashboard aligned with the web `DashboardSection` (see parity doc): verification banner, web-parity metrics (Available Orders, Today's Deliveries, Today's Earnings, Rating), active delivery card + **live map** (`LiveTrackingMap` + `LocationStatusBadge` + GPS tracker), nearby delivery requests ×5 with **expiry countdown**, accept gated on VERIFIED, recent-activity list, vehicle card with **ONLINE/OFFLINE availability switch**, customer ratings & reviews card; deliveries (status filters, pickup→dropoff, COD, **GPS share** via `expo-location`, status progression), delivery detail, earnings + reconciliations, profile (vehicle fields), notifications, support.

**Shared** — order detail with **progress timeline** (Awaiting Confirmation → Accepted → Ready for Pickup → In Transit → Delivered), live tracking card, role-aware actions; delivery detail; product/farmer detail; conversation list + chat (8s polling, mark-read); notifications; support chatbot (rule-based FAQ + escalation to role support endpoint); admin-blocked screen.

## Backend endpoints consumed

`/api/auth/*` (login, register, verify-otp, resend-otp, forgot/reset-password, refresh, me, profile, password, logout) · `/api/buyer/*` (dashboard, products, product details, categories, farmers/nearby, farmer profile, checkout/calculate, orders, order tracking, cancel, addresses CRUD, saved-farmers, favorites, notifications, support) · `/api/farmer/*` (dashboard, **analytics**, products CRUD, upload-image, orders + status, **earnings**, deliveries, reviews + reply, profile, notifications, support) · `/api/worker/*` (dashboard, offers accept/reject, deliveries + status/active, upload-proof, incident, earnings, reconciliations, profile + availability, notifications, support, corridors/batches) · `/api/messages/*` (conversations, messages, read) · `/api/payment/*` (chapa initialize, status) · `/api/notifications`.

## Configuration

- `mobile/.env` — `EXPO_PUBLIC_API_URL` (git-ignored; defaults: Android emulator `10.0.2.2:5000`, else `localhost:5000`).
- `app.json` — scheme `agrimarket`, package `com.agrimarket.app`, location/image permissions, config plugins for router, secure-store, location, image, image-picker.
- `eas.json` — `development` (dev client, LAN API), `preview` (**APK** build), `production` profiles.

## How to run

```bash
# Backend (repo root/backend)
cd backend && npm run dev          # port 5000

# Mobile
cd mobile
npx expo start                     # scan QR with Expo Go (same Wi-Fi)
npx expo start --android           # or press "a" for emulator
npx expo start --web               # browser preview (react-native-web installed)
```

## Android build (Stage 9)

```bash
npm i -g eas-cli
cd mobile
eas login
eas build --profile preview --platform android   # produces an installable APK
```

Install the APK on the device, set `EXPO_PUBLIC_API_URL` (baked per build profile) to the reachable backend URL, and sign in. For a dev-client build with live reload: `eas build --profile development --platform android` then `npx expo start --dev-client`.

Alternatively without EAS: `npx expo run:android` (requires Android SDK locally).

## Verification performed

- `npx tsc --noEmit` — clean (mobile + backend after `prisma generate`).
- `npx expo lint` — 0 errors, 0 warnings (two React-Compiler-era rules scoped off in `eslint.config.js`: `set-state-in-effect`, `purity` — they false-positive on standard fetch-in-effect/event-handler patterns).
- Backend `npm install` + `prisma generate` repaired missing `socket.io`/`ioredis` deps; `npm run dev` verified booting on :5000.

## Known gaps / limitations

- **Not yet device-tested end-to-end** — API envelopes are unwrapped defensively (`res.data ?? res`, array fallbacks) but field names may need adjustment against live responses. Dashboard parity changes (charts, radius selector, availability toggle, earnings screen) are verified statically only.
- **Dashboard parity gaps** — farmer posts/reviews/deliveries sub-pages and buyer nearby-farmers map are documented in `docs/MOBILE_DASHBOARD_PARITY.md`; APIs exist, mobile screens not yet built.
- **No cart API on backend** — cart is client-side (SecureStore); checkout calls real `checkout/calculate` + `orders`.
- **Chat is polling** (8s), not socket.io — backend has socket infra; `socketClient.ts` exists for location/events but chat uses REST.
- **Delivery map**: `LiveTrackingMap` renders via `react-native-maps`; full turn-by-turn navigation is not implemented.
- **Admin roles** intentionally blocked — they use the Next.js dashboard.
- Image picker/location need a development build for full native behavior; Expo Go covers the rest.

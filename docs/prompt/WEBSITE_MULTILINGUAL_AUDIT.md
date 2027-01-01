# AgriMarket Website — Multilingual Translation Audit (Phase 2, Step 1)

**Scope:** Website (`frontend/`) only — English (`en`), Afaan Oromoo (`om`), Amharic (`am`).
**Branch:** `feat/website-multilingual-translation` (from merged `main`, which now includes PR #51 / Phase 1).
**Status:** Audit complete — translation implementation has NOT started.

---

## 1. Existing architecture (Phase 1 — verified working)

| Piece | Location | Status |
|---|---|---|
| Dictionaries | `frontend/src/lib/i18n.ts` — `EN_DICTIONARY` (84 keys), `AM_DICTIONARY` (35), `OM_DICTIONARY` (35), all TypeScript, no JSON | Working; AM/OM are `Partial<>` subsets |
| `t(lang, key, fallback?)` | `lib/i18n.ts` — falls back `am/om → en → fallback → key` | Working; missing keys silently fall back to English |
| Language state | `context/LanguageContext.tsx` — `LanguageProvider`, `useLanguage`, `useOptionalLanguage`, `performWebLanguageChange`, `resolveInitialWebLanguage` | Working; guest localStorage + authenticated `preferredLanguage` sync + rollback + race protection |
| Persistence | `localStorage['agrimarket_lang']` (guest) + `PUT /api/auth/preferences` → `UserProfile.preferredLanguage` (auth) | Working end-to-end |
| `<html lang>` sync | `layout.tsx` inline boot script + provider effect | Working |
| Selector UI | `components/layout/LanguageSelector.tsx` | Mounted in: public `Header`, `AuthSplitLayout`, buyer dashboard, farmer settings + `FarmerDashboardContent` header, worker dashboard, `AdminHeader`, `SuperadminHeader` — i.e. **every role shell has a switcher** |

### Dictionary completeness (measured)

- EN keys: **84**
- AM keys: **35** — missing 14: `settings.languageHint`, `settings.securityDescription`, `profile.subtitle`, `profile.currentPassword`, `profile.newPassword`, `profile.confirmPassword`, `profile.updatePassword`, `checkout.payWithChapaHint`, `checkout.codHint`, `orders.verifyWeight`, `orders.cancelOrder`, `orders.reportIssue`, `orders.trackDelivery`, `common.loading`
- OM keys: **35** — identical 14 missing
- AM/OM coverage of existing EN keys: **~42%**; and the 84 EN keys cover only nav/settings/profile/checkout/orders fragments — the vast majority of UI strings are not keyed at all.

### Established usage pattern

Only `src/app/dashboard/buyer/page.tsx` (4,051 lines) uses translations today — ~37 `t(buyerLanguage, '…')` calls concentrated in the profile/settings/orders/checkout sections. All other pages/components render hardcoded English. `t()` accepts `(string & {})` keys, so **missing keys produce no type errors** — a completeness test must diff dictionary keys explicitly.

---

## 2. Page-by-page inventory

60 `page.tsx` files + 92 component files ≈ **46,800 lines of TSX**. String counts below are **heuristic estimates** (JSX text nodes + `placeholder`/`title`/`aria-label` literals); they undercount strings inside JS logic (toasts, error messages, object labels, template literals), so treat them as a floor.

### 2.1 Public website — NOT translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `app/page.tsx` + `components/landing/*` (Hero, HowItWorks, ShopByCategory, FreshAndSeasonalProducts, ConnectAcrossCities, CommunityImpact, Testimonials, CtaBanner) | ~120 | Marketing copy, CTAs, category labels |
| `app/products/page.tsx`, `app/products/[id]/page.tsx` | ~60 | Search, filters, sort, product cards, detail, reviews |
| `app/farmers/page.tsx`, `app/farmers/[id]/page.tsx`, `app/workers/[id]/page.tsx` | ~50 | Directory, profiles, verification badges |
| `app/privacy/page.tsx`, `app/terms/page.tsx` | ~80 | Long-form legal English — decision needed: translate or keep English with notice |
| `app/offline/page.tsx`, `app/loading.tsx`, `app/dashboard/page.tsx` (redirect) | ~15 | PWA offline, loading states |
| `components/layout/Footer.tsx`, `MobileBottomNav.tsx`, `ThemeToggle.tsx` | ~40 | Footer links, bottom-nav labels |
| `components/cart/CartDrawer.tsx` | ~30 | Cart lines, totals, checkout CTA |
| `components/location/*`, `components/map/*` (14 files) | ~60 | Permission prompts, distance/ETA labels, status text |

### 2.2 Authentication & onboarding — NOT translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `app/login/page.tsx`, `app/signup/page.tsx`, `app/forgot-password`, `app/reset-password`, `app/verify-otp`, `app/auth/google/callback` | ~90 | Forms, validation, OTP, Google button, errors |
| `app/onboarding/{select-role,farmer,worker}` + `components/onboarding/*` (4 files) | ~100 | Role selection, KYC forms, verification status |
| `components/auth/*` (AuthSplitLayout, GoogleAuthButton, AuthRequiredModal, RouteGuard) | ~40 | Shared auth chrome, link-account modal |

### 2.3 Buyer dashboard — PARTIALLY translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `app/dashboard/buyer/page.tsx` (4,051 lines) + `[tab]/page.tsx` | ~350 hardcoded remaining | Only profile/settings/orders/checkout fragments keyed; marketplace browse, cart, checkout form, order tracking, favorites, addresses, messages tabs all hardcoded |
| `components/chat/*`, `components/ratings/*`, `components/social/*` (9 files) | ~120 | Chat UI, rating stars/reviews, social feed posts/comments |

### 2.4 Farmer dashboard — NOT translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `app/dashboard/farmer/page.tsx` + `deliveries|earnings|messages|orders|posts|products|profile|reviews|settings|verification-status` (10 pages) | ~400 | Stats, product CRUD forms, order management, earnings charts |
| `components/farmer/*` (FarmerDashboardContent ~1,000 lines, FarmerSidebar, MyProductsContent) | ~180 | Sidebar nav, tables, dialogs |

### 2.5 Delivery worker dashboard — NOT translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `app/dashboard/worker/page.tsx` + `[section]` + `verification-status` | ~450 | Offers, active delivery, GPS/tracking, earnings, COD reconciliation |
| `components/worker/*` (5 files: ActiveDeliverySection, CodReconciliationModal, IntercityFreightSection, ProofOfDeliveryModal, ReportIncidentModal) | ~120 | Delivery modals, incident reports |

### 2.6 Admin dashboard — NOT translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `app/dashboard/admin/page.tsx` + 13 sub-pages (buyers, farmers, intercity, locations, markets, moderation, orders, products, reports, settings, transactions, workers) | ~500 | User management, verification queues, order/product moderation, financial reports |
| `components/admin/*` (8 files), `components/moderation/*` (3 files), `components/location/AdminLocationViewModal` | ~200 | Sidebar, charts, report dialogs |

### 2.7 Super Admin dashboard — NOT translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `app/dashboard/superadmin/page.tsx` + 9 sub-pages (audit-logs, backup, commissions, markets, reports, routes, security, settings, transaction-limits, users) | ~350 | Platform-wide controls |
| `components/superadmin/*` (7 files) | ~100 | Sidebar, growth charts, activity feeds |

### 2.8 Shared/cross-cutting — NOT translated

| File(s) | Est. strings | Notes |
|---|---|---|
| `components/chatbot/*` (8 files) + `components/ui/*` | ~80 | AI assistant widget, suggested questions, typing indicator |
| `components/pwa/*` | ~15 | Install prompt |
| `src/lib/*.ts` (21 API/lib files) | ~86 error/status strings | User-facing `error`/`message` strings returned to UI — decide per-call-site vs lib-level keys |
| `app/layout.tsx` metadata, `middleware.ts` | ~10 | `<title>`/meta descriptions English-only |

**Estimated total user-facing strings to key: ~2,500–3,500** (heuristic floor ~1,100 JSX literals + JS-embedded strings). This is the dominant cost of Phase 2.

---

## 3. Gaps & risks

1. **Scale:** ~50× the current dictionary. Keys must be namespaced by feature (`common.*`, `nav.*`, `auth.*`, `home.*`, `farmer.*`, `buyer.*`, `worker.*`, `admin.*`, `superadmin.*`, `products.*`, `orders.*`, `delivery.*`, `payments.*`, `messages.*`, `profile.*`, `settings.*`, `support.*`, `validation.*`, `errors.*`, `chatbot.*`) to stay manageable.
2. **No compile-time completeness:** `Partial<TranslationDictionary>` + `(string & {})` key type means missing AM/OM keys fail silently to English. Phase 2 must add a dictionary-parity test (every EN key present in AM/OM).
3. **Interpolation:** `t()` currently has **no interpolation support** — strings with dynamic values ("Order #123", "{count} products") need a `{var}` substitution mechanism added to `t()`.
4. **Pluralization/gender:** not required by spec; keep simple count-aware phrasing where needed.
5. **Legal pages** (`privacy`, `terms`): long-form; recommend translating or adding a translated-summary + English-full-text notice — flag for review.
6. **Lib-layer strings:** API error messages in `lib/*.ts` are English; UI should map error codes to keys where feasible, or translate at display site.
7. **Backend data:** product names, farmer names, categories from DB remain as-entered (correct — do not translate data).
8. **Chatbot:** AI responses come from backend (out of scope); only widget chrome/suggested questions are translated.
9. **Font/rendering:** Ethiopic text needs font check (verify `globals.css` font stack covers Amharic/Oromo; likely falls back to system fonts — acceptable but verify no tofu).
10. **`cls` file:** stray untracked file in repo root — unrelated junk, will not be committed.

## 4. Implementation plan (after audit approval)

1. Extend `i18n.ts`: add interpolation (`{name}`) to `t()`; expand EN dictionary by feature namespace; fill AM/OM completely.
2. Add `frontend/src/tests/i18n-completeness.test.mjs`: EN/AM/OM key parity, no empty values, interpolation placeholders preserved across languages, `t()` fallback behavior.
3. Wire `useLanguage()` into shared shells first (Header/Footer/nav/sidebars, AuthSplitLayout, cart, chatbot, map/location, UI atoms) — highest visibility per effort.
4. Translate public pages + auth/onboarding.
5. Translate buyer dashboard (build on existing partial keys).
6. Translate farmer, worker, admin, superadmin dashboards.
7. `tsc`, `npm test`, `npm run build`; manual smoke of language switching per role.
8. Update this document with final counts/results; commit + push branch; open PR to `main`.

## 5. Translation quality notes

- Existing AM/OM entries use standard patterns (e.g. ገበሬዎች/ farmers, ትዕዛዝ/ order, ገበያ/ market) — will keep terminology consistent with these.
- Uncertain translations will be flagged in code review notes rather than guessed.

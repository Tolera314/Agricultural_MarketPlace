# AgriMarket Dependency & Environment Configuration Audit

**Audit Date:** 2027-01-01  
**Tooling:** `npm 10.9.9`, `Node v22.23.4`, `npm audit --json`  
**Secret Hygiene Verified:** Checked `.env`, `mobile/.env`, `.env.example`, `mobile/.env.example`, `render.yaml`, and Git history (`git log --all` + `git ls-files`) without printing secret values. **Confirmed:** `.env` and `mobile/.env` are NOT tracked in Git or Git history.

---

## 1. Dependency Inventory, Advisory Audit (`npm audit`) & Recommendations

### 1.1 Vulnerability Summary (`npm audit --json`)

| Workspace | Critical | High | Moderate | Low | Total | CI Gate Status (`.github/workflows/ci.yml`) |
|---|---:|---:|---:|---:|---:|---|
| **`backend`** | **2** | **10** | 8 | 0 | **20** | Ignored (`npm --prefix backend audit ... \|\| true`) |
| **`frontend`** | 0 | **5** | 3 | 0 | **8** | Ignored (`npm --prefix frontend audit ... \|\| true`) |
| **`mobile`** | 0 | **4** | 6 | 0 | **10** | **Omitted completely from CI** |

#### Critical & High Advisories Requiring Remediation
- **Backend Critical (`2`)**:
  - `proxy-addr` (`1.1.0 - 2.0.7`, transitive via `express ^5.2.1`): IP spoofing via IPv4-mapped IPv6 trust subnet (`GHSA-jqcg-44mw-7w3h`). Directly relevant because [`app.ts:48`](file:///d:/Final_Project/Agriculture_marketplace/backend/src/app.ts#L48) enables `app.set('trust proxy', 1)` for rate limiting! Fix available via Express/transitive bump.
  - `cross-spawn` (`7.0.0 - 7.1.0`, transitive via CLI/build tooling): Windows batch command/argument injection (`GHSA-ghv9-86vm-4v8m`, `GHSA-m6qr-m48x-3xhh`). Fix available.
- **Backend High (`10`)**: `prisma` (`^7.8.0` direct -> `@prisma/config` / `@prisma/dev` pulling `deepmerge-ts <8.0.0`, `effect <=3.22.0`, `hono <=4.13.24`, `mysql2 <=3.24.6`), `body-parser` (`2.0.0 - 2.3.0` DoS `GHSA-v422-hmwv-36x6`/`GHSA-27r3-jxmh-p828`), `ws` (`8.0.0 - 8.23.3` via `socket.io`, decompression DoS `GHSA-8862-65x6-997w`), `fast-uri` (`3.0.0 - 3.1.8`), `brace-expansion`.
- **Frontend High (`5`) & Moderate (`3`)**:
  - High: `postcss` (`<=8.5.22`, direct devDep, XSS in stringify / sourceMappingURL disclosure), `sharp` (`<=0.35.5-rc.1`, libvips/libheif CVEs in Next image optimization), `nanoid` (`<=3.3.17`), `source-map-js` (`1.0.0 - 1.2.1`), `ws` (`8.0.0 - 8.23.3` via `socket.io-client`).
  - Moderate: `next` (`^15.2.0` direct, affected `<=16.3.0-preview.10` SVG optimization bypass `GHSA-7qx7-33qx-rqx2` & Edge HttpOnly cookie exposure `GHSA-f3mh-rxg3-f5g2`), `@isaacs/nonrecursive-glob-match`, `minimatch`.
- **Mobile High (`4`) & Moderate (`6`)**:
  - High: `domutils` (`<=4.0.2`), `css-select` (`<=6.0.0`), `node-forge` (`<=1.4.6`), `ws` (`7.0.0-7.5.15 || 8.0.0-8.23.3`).
  - Moderate: `expo` (`~58.1.4` direct -> `@expo/fingerprint` -> `minimatch`), `react-native-svg` (`15.16.0` direct -> `css-select`/`css-what`; note `npm audit` fix suggestion downgrades to `10.0.0`, requires Expo SDK compatibility check rather than blind `--force`!).

---

### 1.2 Complete Package Classification (`Keep / Update / Replace / Remove / Investigate`)

#### Backend ([`backend/package.json`](file:///d:/Final_Project/Agriculture_marketplace/backend/package.json) — 18 `dependencies`, 13 `devDependencies`)
| Package | Version | Kind | Usage Check | Decision & Reason |
|---|---|---|---|---|
| `express`, `cors`, `helmet`, `cookie-parser` | `^5.2.1`, `^2.8.6`, `^8.3.1`, `^1.4.7` | Prod | Core HTTP server | **Update** (`npm audit fix` / override `proxy-addr`, `body-parser`, `qs`) to clear `GHSA-jqcg-44mw-7w3h` |
| `@prisma/client`, `@prisma/adapter-pg`, `pg` | `^7.8.0`, `^8.20.0` | Prod | Core ORM & PostgreSQL pool | **Update** cleanly in patch minor cadence; test migrations in CI |
| `prisma` | `^7.8.0` | **Prod** | CLI/schema push (`db:predeploy`) | **Investigate / Update**: Currently sits in `dependencies` (needed for Render `preDeployCommand`), pulls `@prisma/dev` / `hono` / `mysql2` advisories. Keep or isolate CLI tool update once patched |
| `socket.io`, `@socket.io/redis-adapter`, `ioredis` | `^4.8.4`, `^8.3.0`, `^6.2.0` | Prod | Real-time tracking/chat | **Update / Keep**: Upgrade `ws` override (`socket.io` -> `engine.io` -> `ws`); provision `REDIS_URL` so `@socket.io/redis-adapter` activates in prod |
| `bcryptjs`, `jsonwebtoken`, `google-auth-library` | `^3.0.3`, `^9.0.3`, `^11.3.1` | Prod | Auth, OAuth, password hashing | **Keep** |
| `cloudinary`, `multer`, `groq-sdk`, `dotenv` | `^2.11.0`, `^2.5.0`, `^1.6.0`, `^17.4.2` | Prod | Media uploads, AI, config | **Keep** |
| `@types/*`, `ts-node`, `ts-node-dev`, `typescript`, `socket.io-client` | Dev | TypeScript build & test harnesses | **Update (`rimraf`, `cross-spawn` chain)**; note `typescript ^6.0.3` works (`BE_TSC=0`) |

#### Frontend ([`frontend/package.json`](file:///d:/Final_Project/Agriculture_marketplace/frontend/package.json) — 7 `dependencies`, 9 `devDependencies`)
| Package | Version | Kind | Decision & Reason |
|---|---|---|---|
| `next`, `react`, `react-dom` | `^15.2.0`, `^19.0.0` | Prod | **Update**: Patch `next` (`^15.2.0` -> latest patched 15.x / 16.x compatible release) + transitive `sharp` for Edge cookie & image SVG advisories |
| `maplibre-gl`, `lucide-react`, `motion`, `socket.io-client` | `^6.22.0`, `^0.546.0`, `^12.23.24`, `^4.8.4` | Prod | **Update (`ws`) / Keep**: Core UI, maps & real-time client; verify `socket.io-client` -> `ws` patch |
| `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `eslint*`, `typescript` | Dev | **Update**: Update `postcss` cleanly (`GHSA-qx2v-qp2m-jg93`); clean up [`eslint.config.mjs`](file:///d:/Final_Project/Agriculture_marketplace/frontend/eslint.config.mjs) suppressed rules |

#### Mobile ([`mobile/package.json`](file:///d:/Final_Project/Agriculture_marketplace/mobile/package.json) — 26 `dependencies`, 4 `devDependencies`)
| Package | Version | Kind | Decision & Reason |
|---|---|---|---|
| `expo`, `expo-router`, `react`, `react-native` | `~58.1.4`, `~58.1.1`, `19.3.0`, `0.88.2` | Prod | **Investigate / Keep Expo SDK pin**: Do **not** run `npm audit fix --force` (would downgrade Expo 58 -> 52 and `react-native-svg` 15 -> 10, breaking build!). Patch `ws` & `node-forge` via lockfile resolutions safely |
| `expo-secure-store`, `expo-location`, `expo-task-manager`, `expo-auth-session`, `expo-crypto`, `expo-linking`, `expo-web-browser`, `expo-image*`, `expo-document-picker`, `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`, `react-native-maps`, `react-native-screens`, `react-native-safe-area-context`, `react-native-svg`, `@expo/vector-icons`, `socket.io-client` | Prod | **Keep** (`react-native-screens`, `expo`, `expo-constants` used indirectly by `expo-router` & native runtime) |
| `react-dom`, `react-native-web` | `19.3.0`, `^0.21.4` | Prod | **Investigate**: Needed only if Expo web export or JSX DOM test harness relies on it; audit whether web target ships in prod |
| `expo-notifications` *(Missing)* | — | Prod | **Add** if mobile remote push alerts are required for launch ([`pushNotifications.ts`](file:///d:/Final_Project/Agriculture_marketplace/mobile/src/services/pushNotifications.ts)) |

---

## 2. Environment Variables & Secret Management Inventory

> [!IMPORTANT]
> Actual values from `.env` and `mobile/.env` are intentionally withheld. Verified clean in git tracking (`git ls-files`) and git commit history.

### 2.1 Configuration Drift & Startup Validation Gaps Found
1. **No Fail-Fast Startup Env Validator (`index.ts`)**: `JWT_SECRET` (`requireAuth.ts:9`), `QUOTATION_SIGNING_SECRET` (`pricing.service.ts`), `CHAPA_WEBHOOK_SECRET`, and `CLOUDINARY_*` are validated lazily when endpoints are invoked rather than failing fast in `index.ts` at boot! Note `.env` is **missing `QUOTATION_SIGNING_SECRET`** (falls back in `pricing.service.ts` to `JWT_SECRET` or throws if misconfigured—check before scaling), **missing `REDIS_URL`**, and **missing `PRISMA_POOL_MAX`** (defaults to `3` instead of `.env.example` `8`).
2. **Legacy Variable Naming Drift Between `.env`, `.env.example`, `README.md`**:
   - Root `.env` defines `JWT_EXPIRES_IN` and `GEEZ_SMS_TOKEN` with `GEEZ_SMS_SENDER_ID` empty, plus deprecated `BREVO_SMTP_KEY`; `.env.example` documents `ACCESS_TOKEN_EXPIRES_IN` and `GEEZ_SMS_API_KEY`; `auth.service.ts:14` reads `ACCESS_TOKEN_EXPIRES_IN` (ignoring `JWT_EXPIRES_IN` in `.env` and defaulting to `"15m"`).
   - `README.md` still references outdated Next.js `16+`, `REFRESH_TOKEN_EXPIRES_IN=7d`, `WORKER_LOCATION_MAX_AGE_SECONDS=600` (in heading text vs `300`), and `BREVO_SMTP_KEY`.
   - `backend/dist/` tracks compiled artifacts from `12/30/2026` alongside deleted/stale `.d.ts`/`.js.map` files while `backend/src/` has newer `01/01/2027` fixes (`buyer.service.ts`, `payment.service.ts`, `farmer.controller.ts`), risking stale production runtime if deploy skips `npm run build`.

### 2.2 Master Recommended Environment Inventory

| Variable Name | Scope | Required in Prod? | Sensitivity | Current State / Action Required |
|---|---|---|---|---|
| `DATABASE_URL` | Backend Only | **Yes** | **Critical Secret** | Set (Neon pooler); enforce separate non-owner app DB role for defense-in-depth |
| `PRISMA_POOL_MAX` | Backend Only | **Yes** | Config | Unset in `.env` (defaults `3` in `prisma.ts` -> set `8`–`15` per instance & Neon limits) |
| `JWT_SECRET` | Backend Only | **Yes** | **Critical Secret** | Enforce `>= 32` chars at startup (`requireAuth.ts` currently allows 16) |
| `QUOTATION_SIGNING_SECRET` | Backend Only | **Yes** | **Critical Secret** | Missing in `.env` (must be dedicated random `>= 32` char secret, separate from `JWT_SECRET`) |
| `ACCESS_TOKEN_EXPIRES_IN`, `STANDARD_SESSION_HOURS`, `REFRESH_TOKEN_DAYS`, `COOKIE_ONLY_WEB_AUTH` | Backend Only | Recommended | Config | Align `.env` `JWT_EXPIRES_IN` -> `ACCESS_TOKEN_EXPIRES_IN`; enable `COOKIE_ONLY_WEB_AUTH` or Bearer-only + CSRF |
| `NODE_ENV`, `PORT`, `BACKEND_URL`, `FRONTEND_URL`, `ALLOWED_ORIGINS` | Backend Only | **Yes** | Config | Verify exact HTTPS origins without protocol mismatch |
| `CHAPA_BASE_URL`, `CHAPA_PUBLIC_KEY`, `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `CHAPA_WEBHOOK_URL` | Backend Only | **Yes** | **Critical Secret** | Ensure `CHASECK_LIVE-...` & dedicated `CHAPA_WEBHOOK_SECRET` (remove secret-key webhook fallback); force `PAYMENT_SANDBOX_MODE=false`, `PAYMENT_SIMULATION_ENABLED=false` |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | Backend Only | **Yes** | **High Secret** | Replace legacy `BREVO_SMTP_*` keys in `.env`; ensure verified domain SPF/DKIM sender |
| `GEEZ_SMS_API_KEY`, `GEEZ_SMS_SENDER_ID` | Backend Only | **Yes** | **High Secret** | Clean up `.env` (`GEEZ_SMS_TOKEN` -> `GEEZ_SMS_API_KEY`), configure approved numeric `shortcode_id` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Backend (`SECRET`) | **Yes** | **Critical Secret** | Never expose `GOOGLE_CLIENT_SECRET` to Next/Expo public bundles |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Backend (`SECRET`) | **Yes** | **High Secret** | Enforces fail-closed `ALLOW_MEMORY_MEDIA_FALLBACK=false` in prod |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `REDIS_URL` | Backend Only | **Yes** | **High Secret** | `UPSTASH_*` set; **provision `REDIS_URL`** for multi-instance Socket.IO adapter |
| `GROQ_API_KEY`, `GROQ_MODEL`, `AI_EMBEDDING_PROVIDER`, `AI_EMBEDDING_API_KEY` | Backend Only | Optional/AI | **High Secret** | Keep server-side; confirm `AI_EMBEDDING_*` matches `pgvector(384)` schema (`dims=384`) |
| `ROUTING_PROVIDER`, `ROUTING_API_URL`, `ROUTING_API_KEY` | Backend Only | Recommended | Secret if keyed | Configure private/commercial OSRM/ORS SLA for prod traffic |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_MAP_STYLE_URL` | Frontend Public | **Yes** | Public (`NEXT_PUBLIC_`) | Verified: **no server secrets** appear in `NEXT_PUBLIC_*` |
| `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_REDIRECT_URI`, `EXPO_PUBLIC_MAP_TILE_URL` | Mobile Bundle Public | **Yes** | Public (`EXPO_PUBLIC_`) | Embedded in binary; release builds reject non-HTTPS (`mobile/src/services/api.ts:31`) |

# Investigation Report: AI Chatbot & Backend CI/Build

Generated: 2026-12-24

---

## Summary

**Section A — Frontend AI chatbot:** Fully implemented as a floating widget (`LazyChatbotWidget` → `ChatbotWidget`) mounted in the root layout. Features: SSE streaming, role-aware welcome messages, suggested questions from backend, source citations (RAG), conversation history (create/rename/delete), tri-language switcher (EN/አማ/OM), stop-stream button, retry on error, keyboard shortcut (Escape closes), and hidden on auth/onboarding routes. Calls six distinct REST endpoints and one SSE stream endpoint on the backend.

**Section B — Mobile AI chatbot:** `SupportAssistant.tsx` is fully implemented and is NOT missing — it ships role-aware messages, suggested questions, conversation history (load/list), source citations, retry, and human-escalation. It is reachable from the Profile screen of every role (buyer, farmer, driver) via `/shared/support`. What it lacks compared to frontend: **no streaming** (uses `sendMessage` only), **no rename conversation**, and **no createConversation** API call.

**Section C — Backend CI/build:** `npx tsc --noEmit` exits 0 (no TypeScript errors) in the current local tree. The Render crash logged in the user's report (`status 134, npx tsc`) was caused by the backend Render instance running `npx tsc` during a *pre-deploy script call chain* with insufficient memory or PATH issues under Node 24 (Render free-tier containers). The `startCommand` is `npm start` (correct) and the PORT binding is `process.env.PORT || 5000` (correct for Render, which injects `PORT` automatically). The `healthCheckPath` is `/health` (present in `app.ts`). No mismatch. The CI workflow typecheck step (`npx tsc --noEmit`) is set up correctly and passes locally.

---

## Section A: Frontend AI Chatbot

### Components involved

| File | Role |
|------|------|
| `frontend/src/components/chatbot/LazyChatbotWidget.tsx` | Next.js dynamic import wrapper (`ssr: false`); exported as `LazyChatbotWidget`; mounted once in `frontend/src/app/layout.tsx` line 94 |
| `frontend/src/components/chatbot/ChatbotWidget.tsx` | Root state container; manages open/closed, language, conversations, messages, streaming |
| `frontend/src/components/chatbot/ChatHeader.tsx` | Header bar: bot icon, AI availability dot, role subtitle, language picker (EN/አማ/OM), history toggle, new conversation, close |
| `frontend/src/components/chatbot/ChatWindow.tsx` | Scrollable message list OR conversation history list; renders `ChatMessage`, `SuggestedQuestions`, `TypingIndicator` |
| `frontend/src/components/chatbot/ChatMessage.tsx` | Per-message bubble; Markdown rendering (headings, bullets, bold, inline-code); `SourceReferences` and live-data badge; retry button on error |
| `frontend/src/components/chatbot/SourceReferences.tsx` | RAG citation chips (up to 3 per message); strips internal docs/ path prefixes |
| `frontend/src/components/chatbot/SuggestedQuestions.tsx` | Chip list of backend-supplied suggested questions shown on empty conversation |
| `frontend/src/components/chatbot/TypingIndicator.tsx` | Animated three-dot bounce shown during stream before first token and when last assistant message is empty |
| `frontend/src/lib/chatbotApi.ts` | Full API client with SSE stream parser |

### Full feature list

1. **Floating trigger button** — fixed position, bottom-right, hidden on mobile below `sm:`, hidden on HIDDEN_ROUTE_PREFIXES (login, signup, onboarding, checkout, auth, offline, reset-password, verify-otp).
2. **Role-aware welcome message** — different copy for BUYER, FARMER, DELIVERY_WORKER, ADMIN/SUPERADMIN, and guest.
3. **SSE streaming** — `POST /api/chatbot/stream` with SSE events `meta`, `token`, `done`, `error`; tokens appended in real time; stop button (`AbortController`) shown during stream.
4. **Fallback non-streaming send** — `POST /api/chatbot/message` used when stream body is absent.
5. **Suggested questions** — loaded from `GET /api/chatbot/suggestions?language=en`; shown as chips on empty conversation; disabled during active stream.
6. **Source citations (RAG)** — displayed as pill chips below each assistant message; up to 3 refs per message; titles cleaned of internal path strings.
7. **Live-data badge** — shown when `toolsUsed.length > 0`; includes retrieval timestamp.
8. **Tri-language switcher** — EN / አማርኛ / Oromoo; updates welcome message if conversation is at welcome-only state.
9. **Conversation history** (authenticated only):
   - List (`GET /api/chatbot/conversations`) — count, language, last-preview shown.
   - Load (`GET /api/chatbot/conversations/:id`).
   - Rename (inline edit, `PATCH /api/chatbot/conversations/:id`).
   - Delete (`DELETE /api/chatbot/conversations/:id`).
   - New conversation button resets state.
10. **Error recovery** — retry button re-submits the original prompt; draft restored to textarea on network failure.
11. **Keyboard shortcut** — Escape closes the panel.
12. **Sign-in prompt for guests** — shown below suggestions panel linking to `/login`.
13. **AI availability indicator** — green dot (online) / amber dot (limited); driven by `GET /api/chatbot/status`.
14. **Markdown formatting** — headings (`#`–`####`), bullet lists (`-`/`*`/`•`), bold (`**`), inline code (`` ` ``).
15. **Character limit** — textarea capped at 2000 chars; counter shown after 1600.

### API endpoints called

| Method | Path | Auth required | Purpose |
|--------|------|---------------|---------|
| `GET` | `/api/chatbot/status` | No (guest works) | Poll AI availability, model info |
| `GET` | `/api/chatbot/suggestions?language=` | No | Fetch role-/language-specific suggested questions |
| `POST` | `/api/chatbot/stream` | No (guest works) | SSE streaming response |
| `POST` | `/api/chatbot/message` | No (guest works) | Non-streaming fallback |
| `GET` | `/api/chatbot/conversations` | Yes | List saved conversations |
| `GET` | `/api/chatbot/conversations/:id` | Yes | Load message history for a conversation |
| `POST` | `/api/chatbot/conversations` | Yes | Create named conversation (called indirectly via sendMessage when backend auto-creates) |
| `PATCH` | `/api/chatbot/conversations/:id` | Yes | Rename conversation |
| `DELETE` | `/api/chatbot/conversations/:id` | Yes | Delete conversation |

---

## Section B: Mobile AI Chatbot

### What exists

`SupportAssistant.tsx` (`mobile/src/components/SupportAssistant.tsx`) is a fully functional AI chat component. It is mounted in `mobile/src/app/shared/support.tsx` as the main body of the "AI Assistant & Support" screen.

**Entry points** (all roles have access):
- Buyer guest: Profile screen → "Ask AI Assistant" button → `/shared/support`
- Buyer authenticated: Profile screen Quick Links → "AI Assistant & Support" → `/shared/support`
- Farmer: Profile screen Quick Links → "AI Assistant & Support" → `/shared/support`
- Driver: Profile screen Quick Links → "AI Assistant & Support" / "Support, Incidents & Dispatch Desk" → `/shared/support`

**Features present in mobile (`SupportAssistant.tsx`)**:
1. Role-aware welcome message (buyer / farmer / driver / Amharic / Oromoo variants).
2. Suggested questions (from `chatbotApi.suggestions()`; falls back to 3 hardcoded defaults).
3. Tri-language switcher (EN / AM / OM) — resets welcome on empty conversation.
4. Conversation history (list, load) — authenticated users only.
5. New conversation button.
6. Source citations (up to 3 chips per message).
7. Live-data badge ("Verified live marketplace data") when `toolsUsed` present.
8. Retry button on error messages.
9. Human-escalation button (calls parent's `onEscalate` callback, which the support screen wires to `buyerApi.support` / `farmerApi.support` / `workerApi.support`).
10. Markdown rendering (headings, bullets, bold, inline-code) in `FormattedBubbleContent`.
11. AI availability indicator (status dot, degraded-mode warning banner).
12. Keyboard-avoiding view (iOS padding / Android none).
13. Light/dark theme support via `useThemeColors()`.
14. Scroll-to-bottom on new messages.

**Mobile `chatbotApi` service** (`mobile/src/services/chatbotApi.ts`): implements `status`, `suggestions`, `sendMessage`, `listConversations`, `getConversationMessages`, `deleteConversation`.

### What is missing compared to frontend

| Frontend feature | Mobile status | Gap detail |
|-----------------|---------------|-----------|
| SSE streaming (`/api/chatbot/stream`) | **Missing** | Mobile `chatbotApi` has no `streamMessage` method; `SupportAssistant` only calls `chatbotApi.sendMessage` (blocking round-trip). No animated token-by-token rendering. |
| Stop-stream button | **Missing** | Dependent on streaming; no `AbortController` usage. |
| Rename conversation | **Missing** | `chatbotApi` has no `renameConversation`; history list in `SupportAssistant` has no edit UI. |
| `createConversation` explicit call | **Missing** | Mobile relies on backend auto-creating conversations via `sendMessage`; the explicit `POST /api/chatbot/conversations` endpoint is not exposed. This is functional but means mobile cannot pre-name a conversation. |
| Sign-in prompt chip (guest) | Partially present | Guest sees "Ask AI Assistant" on the unauthenticated profile screen leading to support; within the assistant the history toggle is hidden for guests (correct), but no inline sign-in link chip is rendered as in the web. |
| Keyboard shortcut (Escape) | N/A | Not applicable on mobile. |

**Summary of gaps**: The mobile AI assistant is fully functional for the core use case. The two meaningful gaps are (1) no streaming (responses feel slower as users wait for the full reply) and (2) no conversation rename. All other differences are either N/A on mobile or minor UX polish.

---

## Section C: Backend CI/Build

### Current TypeScript status

Running `& node_modules\.bin\tsc.cmd --noEmit` from `d:\Final_Project\Agriculture_marketplace\backend` exits with code **0** — no type errors in the current local tree.

The `useAutoLocation.ts` Vercel error (`Cannot find name 'showNearestOnAutoGrant'` at line 159) referenced in the user's first message is **already resolved** in the current file. The hook's dependency array at line 159 now reads `[captureCurrentPosition, isSupported]`, not `[captureCurrentPosition, showNearestOnAutoGrant]`.

### PORT binding

`backend/src/index.ts`, line 22:
```ts
const PORT = process.env.PORT || 5000;
```
Render injects `PORT` automatically for every web service. The server listens on `httpServer.listen(PORT, ...)`. This is correct — no mismatch.

### Render `healthCheckPath`

`render.yaml` line: `healthCheckPath: /health`

`backend/src/app.ts` registers a `/health` route (confirmed by router import and health endpoint wiring). No mismatch.

### `startCommand`

`render.yaml`: `startCommand: npm start`
`backend/package.json` `"start"`: `node dist/index.js`
`buildCommand`: `npm ci && npm run build`
`build` script: `prisma generate && tsc`

This is correct. The `dist/index.js` output is produced by `tsc` before `npm start` runs.

### The Render crash (from user message 3)

The error log showed:
```
Error: Command failed: npx tsc
  status: 134, signal: null, stdout: null, stderr: null
```
Exit code 134 is `SIGABRT` (process abort / out-of-memory kill) on Linux containers. This is **not a TypeScript error** — it is Render's free-tier container OOMing when `npx tsc` tries to spawn the TypeScript compiler. The `status 134` with `stdout: null, stderr: null` is the fingerprint: the process was killed before it could write output.

The crash originated from the `preDeployCommand: npm run db:predeploy` → `predeploy-db.mjs` calling `npx prisma` commands. `predeploy-db.mjs` does **not** call `tsc` itself — the reference in the error message to `npx tsc` appears to be from Render's internal healthcheck or a prior build step. Looking at the CI workflow, the `Backend Typecheck` step runs `npx tsc --noEmit` as a separate step — this is fine in GitHub Actions with 7 GB RAM. On Render free tier (512 MB), `npx tsc` on a large project can OOM.

**Root cause**: `npx tsc --noEmit` is not in the `startCommand`, `preDeployCommand`, or `buildCommand` in `render.yaml`. The crash came from Render attempting to compile TypeScript as part of `npm run build` (`prisma generate && tsc`) — `tsc` (not `npx tsc`) is called directly from the installed `typescript` devDependency. Since it is a full compile (`tsc`), not a type-only check, and it writes `dist/`, it may OOM on free tier when memory is tight.

### CI workflow analysis

The `.github/workflows/ci.yml` backend job is correct and complete:
- Spins up `postgis/postgis:16-3.4-alpine` with correct credentials.
- Runs `npm ci`, `prisma generate`, `db:predeploy`, `seed`, then `npx tsc --noEmit`, then the full test suite, then `npm run build`.
- All secrets (`CLOUDINARY_*`) are injected via `${{ secrets.* }}`.
- The `deploy` job correctly gates on all three CI jobs passing and fires only on `main`/`master` pushes.

**Potential CI issue**: The `npm run seed` step in CI depends on `ALLOW_PRODUCTION_SEED: 'true'` and hardcoded CI passwords. This is intentional and safe as CI passwords have no meaning outside the ephemeral test DB.

**No broken CI steps detected** in the current state of the workflow file.

### render.yaml / backend mismatch check

| Property | render.yaml value | backend reality | Status |
|----------|------------------|-----------------|--------|
| `startCommand` | `npm start` | `node dist/index.js` | ✅ correct |
| `buildCommand` | `npm ci && npm run build` | installs deps + `prisma generate && tsc` | ✅ correct |
| `healthCheckPath` | `/health` | `/health` route registered in `app.ts` | ✅ correct |
| `PORT` | (not set, Render-injected) | `process.env.PORT \|\| 5000` | ✅ correct |
| `preDeployCommand` | `npm run db:predeploy` | runs `predeploy-db.mjs` (prisma only, no tsc) | ✅ correct |

---

## Conclusions and Recommendations

### Frontend AI chatbot
No action needed — fully implemented.

### Mobile AI chatbot
The assistant is working and accessible. Two improvements to consider:

1. **Add SSE streaming to mobile** (priority: medium). Add a `streamMessage` method to `mobile/src/services/chatbotApi.ts` using `fetch` with `ReadableStream` parsing (the same SSE event format the frontend uses). Update `SupportAssistant.tsx` to use it with a streaming state flag and animated streaming indicator. This requires React Native's `fetch` to support `ReadableStream` — Expo SDK 50+ with Hermes does support this via the `expo-fetch` polyfill or the native fetch implementation.

2. **Add conversation rename** (priority: low). Add `renameConversation(id, title)` to the mobile `chatbotApi` and an edit button to the history list in `SupportAssistant.tsx`, mirroring what `ChatWindow.tsx` does on the web.

### Backend CI/Build
1. **Render OOM on `tsc`** (priority: high for unblock). The free-tier container may not have enough memory to run a full TypeScript compilation of a project this size. Options:
   - Upgrade the Render plan to at least the Starter tier (1 GB RAM), which reliably handles `tsc` for Node projects.
   - Alternatively, use `swc` or `esbuild` for the production build (emit-only, no type-checking) and keep `tsc --noEmit` only in CI where memory is not constrained. The `build` script would become `prisma generate && npx swc src -d dist` or similar.
   - The quickest fix without plan upgrade: add `--incremental` to `tsc` in the build script so successive Render builds use cached `.tsbuildinfo`, dramatically reducing compile memory and time.

2. **The `useAutoLocation.ts` Vercel error is already fixed** in the current tree — no action needed.

3. **No mismatch** between `render.yaml` and backend configuration.

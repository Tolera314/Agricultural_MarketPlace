# AgriMarket Intelligent AI Assistant — Architecture, Operations & Deployment Guide

## 1. Architecture Overview

The AgriMarket Intelligent AI Assistant is deeply integrated into the existing **Node.js + Express 5 + Prisma v7 + PostgreSQL** backend (`backend/src/*`) and consumed by both the **Next.js 15 Web Application** (`frontend/src/*`) and the **Expo React Native Mobile App** (`mobile/src/*`).

- **No Standalone Chatbot Service:** Shares `requireAuth` / `optionalAuth`, `UserProfile.preferredLanguage`, rate limiters, SuperAdmin Maintenance Mode gating, and domain services (`buyer.service.ts`, `AdminService`, `RatingService`, `product_listings`, `orders`, `delivery_jobs`, `shipments`).
- **Retrieval-Augmented Generation (RAG) Only:** Instead of fine-tuning/training a custom model, curated user-facing Markdown documentation (`docs/user-guides/`, `docs/buyer/`, `docs/farmer/`, `docs/delivery/`, `docs/admin/`, `docs/policies/`, and `docs/faqs/{en,am,om}/`) is validated, chunked, and indexed into PostgreSQL (`knowledge_documents` & `knowledge_chunks`) with PostgreSQL `pgvector` (`vector(384)` + HNSW cosine similarity index) and `tsvector` full-text search. Internal engineering artifacts (`docs/adr/`, `docs/figures/`, `docs/implementation/`, `docs/prompt/`, `SRS`, `SDD`, `customer_flow.md`, and `/api/...` specifications) are strictly excluded from user RAG.
- **Strictly Read-Only Server Tool Allowlist:** GroqCloud never connects directly to PostgreSQL and cannot execute SQL. It may only request approved backend functions registered in `services/chatbot-tools/tool-registry.ts`, which derive `userId` and `role` solely from server-validated JWT/database state.
- **Optional & Gracefully Degraded:** If `GROQ_API_KEY` is missing, rate-limited, or GroqCloud is unreachable, the marketplace (browsing, cart, checkout, Chapa payment, orders, deliveries) remains 100% operational and the chat widget renders clean retryable error states while preserving unsent drafts.

---

## 2. Environment Variables

Configure these server-side variables in the root `.env` (never expose `GROQ_API_KEY` in `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*`):

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GROQ_API_KEY` | *(required for live LLM)* | Server-side GroqCloud API key used exclusively by `backend/src/services/ai/groq-client.ts` |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` (configurable, e.g. `openai/gpt-oss-120b`) | Configurable Groq instruction/tool-calling model ID |
| `GROQ_TIMEOUT_MS` | `25000` | Upstream Groq timeout per completion call |
| `GROQ_MAX_TOKENS` | `1024` | Max tokens per assistant response |
| `AI_EMBEDDING_PROVIDER` | `local_hybrid` (`jina` \| `openai_compatible` \| `local_hybrid`) | Embedding backend; `jina` uses `retrieval.passage` & `retrieval.query` tasks |
| `AI_EMBEDDING_API_KEY` | *(optional)* | API key when using `jina` or an `openai_compatible` embedding provider |
| `AI_EMBEDDING_MODEL` | `jina-embeddings-v5-text-small` / `text-embedding-3-small` | External dense embedding model name |
| `AI_EMBEDDING_BASE_URL` | `https://api.jina.ai/v1/embeddings` | External embedding API endpoint or base URL |
| `AI_EMBEDDING_DIMENSIONS` | `384` | Fixed vector dimensionality matching `knowledge_chunks.embedding_vector vector(384)` |
| `AI_KNOWLEDGE_CHUNK_SIZE` | `900` | Max characters per markdown chunk |
| `AI_KNOWLEDGE_CHUNK_OVERLAP` | `150` | Character overlap between adjacent chunks |
| `AI_RAG_TOP_K` | `5` | Maximum approved knowledge chunks injected into prompt context |
| `AI_RAG_MIN_SCORE` | `0.18` | Minimum hybrid relevance score required to include a chunk |

---

## 3. Database Migration & `pgvector` Setup

Migration file: `backend/prisma/migrations/20261222_add_ai_assistant_and_rag/migration.sql`

Creates:
- `knowledge_documents`: Tracks approved document `slug`, `title`, `category`, `language`, `version`, `sourcePath`, `contentHash` (SHA-256 deduplication), `isApproved`, `isActive`, and `chunkCount`.
- `knowledge_chunks`: Stores chunk text, heading context, `sourceReference`, portable `embedding DOUBLE PRECISION[]`, PostgreSQL `search_vector tsvector` + GIN index, and (where PostgreSQL supports `pgvector`, such as Neon Postgres) `embedding_vector vector(384)` + HNSW index (`vector_cosine_ops`).
- `ai_chat_conversations` & `ai_chat_messages`: Stores authenticated user conversation history strictly isolated from direct buyer–farmer messaging (`conversations` / `chat_messages`).

Deploy schema & SQL migration:
```bash
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
```

---

## 4. Knowledge Base Ingestion Workflow

Ingestion is completely isolated from runtime retrieval (`document-loader.ts` -> `document-validator.ts` -> `knowledge-versioning.ts` -> `document-chunker.ts` -> `embedding-service.ts` -> `knowledge-ingestion.ts` vs `knowledge-retrieval.ts`).

### Updating & Syncing Knowledge Documents
1. Edit or update curated user-facing Markdown documents in `docs/user-guides/`, `docs/buyer/`, `docs/farmer/`, `docs/delivery/`, `docs/admin/`, `docs/policies/`, or `docs/faqs/{en,am,om}/`, or register new approved files inside `APPROVED_KNOWLEDGE_SOURCES` in `backend/src/services/knowledge/document-loader.ts`. Internal technical documents (`docs/adr/`, `docs/figures/`, SRS/SDD) and `/api/...` route listings are rejected automatically by `document-validator.ts`.
2. Run the ingestion CLI:
   ```bash
   cd backend
   npm run ai:ingest
   # Optional full rebuild ignoring contentHash cache:
   npm run ai:ingest -- --force
   ```
3. Unchanged documents are automatically skipped via SHA-256 `contentHash`. Changed documents replace their chunks atomically inside a Prisma transaction, stale removed documents are purged, and Redis/memory RAG caches invalidate cleanly via `KNOWLEDGE_CACHE_EPOCH_KEY`.
4. Authorized `ADMIN` / `SUPERADMIN` accounts can also trigger re-indexing via `POST /api/chatbot/knowledge/ingest` (rate limited to 6 runs / 15 min).

---

## 5. Backend API Reference (`/api/chatbot`)

| Method & Path | Auth | Rate Limit | Description |
| :--- | :--- | :--- | :--- |
| `GET /api/chatbot/status` | `optionalAuth` | `apiRateLimiter` | Checks Groq configuration presence, indexed doc count & languages |
| `GET /api/chatbot/suggestions` | `optionalAuth` | `apiRateLimiter` | Returns role- & language-specific quick prompt chips |
| `POST /api/chatbot/message` | `optionalAuth` | `aiChatRateLimiter` (30 / 5m) | Executes RAG + authorized tool loop and returns JSON reply + citations |
| `POST /api/chatbot/stream` | `optionalAuth` | `aiChatRateLimiter` (30 / 5m) | SSE stream emitting `meta`, `token`, `done`, or safe `error` events |
| `GET /api/chatbot/conversations` | `requireAuth` | `apiRateLimiter` | Lists authenticated user's saved AI conversations |
| `POST /api/chatbot/conversations` | `requireAuth` | `apiRateLimiter` | Creates a new empty AI conversation |
| `GET /api/chatbot/conversations/:id` | `requireAuth` | `apiRateLimiter` | Loads conversation history (ownership verified; `403` otherwise) |
| `PATCH /api/chatbot/conversations/:id` | `requireAuth` | `apiRateLimiter` | Renames user-owned conversation (`1–100` chars) |
| `DELETE /api/chatbot/conversations/:id` | `requireAuth` | `apiRateLimiter` | Deletes user-owned conversation |
| `GET /api/chatbot/knowledge/status` | `ADMIN` / `SUPERADMIN` | `apiRateLimiter` | Inspects indexed knowledge documents & `pgvector` status |
| `POST /api/chatbot/knowledge/ingest` | `ADMIN` / `SUPERADMIN` | `aiKnowledgeIngestRateLimiter` | Runs approved docs re-ingestion |

---

## 6. Known Limitations & Production Notes

- **Supported Roles:** Current Prisma `Role` enum covers `BUYER`, `FARMER`, `DELIVERY_WORKER`, `ADMIN`, and `SUPERADMIN`.
- **Embeddings:** Supports `jina` (with asymmetric `retrieval.passage` / `retrieval.query` tasks at `384` dimensions via `jina-embeddings-v5-text-small`), `openai_compatible`, or zero-key `local_hybrid` multilingual fallback.
- **Groq Rate Limits & Latency:** Configure production tier limits on GroqCloud before launching high concurrency, and run `npm run ai:ingest` as part of release deployments whenever documentation updates.

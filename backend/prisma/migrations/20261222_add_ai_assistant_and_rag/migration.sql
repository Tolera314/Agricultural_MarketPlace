-- ============================================================
-- Migration: 20261222_add_ai_assistant_and_rag
-- Adds AI Assistant conversation persistence, Knowledge Base indexing,
-- PostgreSQL GIN FTS triggers, and optional pgvector HNSW similarity indexes.
-- Compatible with both pgvector-enabled PostgreSQL (Neon) and standard CI PostGIS images.
-- ============================================================

DO $$ BEGIN
  CREATE TYPE "AiChatMessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM', 'TOOL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "knowledge_documents" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "version" TEXT NOT NULL DEFAULT '1.0.0',
  "sourcePath" TEXT NOT NULL,
  "contentHash" TEXT NOT NULL,
  "isApproved" BOOLEAN NOT NULL DEFAULT true,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "chunkCount" INTEGER NOT NULL DEFAULT 0,
  "indexedById" TEXT,
  "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "knowledge_documents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_documents_slug_key" ON "knowledge_documents"("slug");
CREATE INDEX IF NOT EXISTS "knowledge_documents_isApproved_isActive_language_idx"
  ON "knowledge_documents"("isApproved", "isActive", "language");
CREATE INDEX IF NOT EXISTS "knowledge_documents_category_idx" ON "knowledge_documents"("category");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'knowledge_documents_indexedById_fkey') THEN
    ALTER TABLE "knowledge_documents"
      ADD CONSTRAINT "knowledge_documents_indexedById_fkey"
      FOREIGN KEY ("indexedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "knowledge_chunks" (
  "id" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "chunkIndex" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "sectionHeading" TEXT,
  "category" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "version" TEXT NOT NULL DEFAULT '1.0.0',
  "sourceReference" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "tokenCount" INTEGER NOT NULL DEFAULT 0,
  "embedding" DOUBLE PRECISION[] NOT NULL DEFAULT ARRAY[]::DOUBLE PRECISION[],
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_chunks_documentId_chunkIndex_key"
  ON "knowledge_chunks"("documentId", "chunkIndex");
CREATE INDEX IF NOT EXISTS "knowledge_chunks_language_category_idx"
  ON "knowledge_chunks"("language", "category");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'knowledge_chunks_documentId_fkey') THEN
    ALTER TABLE "knowledge_chunks"
      ADD CONSTRAINT "knowledge_chunks_documentId_fkey"
      FOREIGN KEY ("documentId") REFERENCES "knowledge_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Full-Text Search (tsvector) maintenance for fast multilingual/keyword hybrid retrieval
ALTER TABLE "knowledge_chunks" ADD COLUMN IF NOT EXISTS "search_vector" tsvector;

CREATE OR REPLACE FUNCTION sync_knowledge_chunk_fts() RETURNS TRIGGER AS $$
BEGIN
  NEW."search_vector" :=
    setweight(to_tsvector('simple', COALESCE(NEW."title", '')), 'A') ||
    setweight(to_tsvector('simple', COALESCE(NEW."sectionHeading", '')), 'B') ||
    setweight(to_tsvector('simple', COALESCE(NEW."content", '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_knowledge_chunks_fts ON "knowledge_chunks";
CREATE TRIGGER trg_knowledge_chunks_fts
  BEFORE INSERT OR UPDATE OF "title", "sectionHeading", "content"
  ON "knowledge_chunks"
  FOR EACH ROW
  EXECUTE FUNCTION sync_knowledge_chunk_fts();

UPDATE "knowledge_chunks"
SET "search_vector" =
  setweight(to_tsvector('simple', COALESCE("title", '')), 'A') ||
  setweight(to_tsvector('simple', COALESCE("sectionHeading", '')), 'B') ||
  setweight(to_tsvector('simple', COALESCE("content", '')), 'C')
WHERE "search_vector" IS NULL;

CREATE INDEX IF NOT EXISTS "knowledge_chunks_search_vector_gin_idx"
  ON "knowledge_chunks" USING GIN ("search_vector");

-- Optional pgvector native acceleration (enabled automatically on Neon Postgres and pgvector hosts)
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
  ALTER TABLE "knowledge_chunks" ADD COLUMN IF NOT EXISTS "embedding_vector" vector(384);
  CREATE INDEX IF NOT EXISTS "knowledge_chunks_embedding_vector_hnsw_idx"
    ON "knowledge_chunks" USING hnsw ("embedding_vector" vector_cosine_ops);
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pgvector extension/index skipped on this PostgreSQL instance: %', SQLERRM;
END $$;

-- AI Chat Conversations & Messages
CREATE TABLE IF NOT EXISTS "ai_chat_conversations" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT 'New conversation',
  "language" TEXT NOT NULL DEFAULT 'en',
  "roleSnapshot" "Role",
  "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_chat_conversations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ai_chat_conversations_userId_lastMessageAt_idx"
  ON "ai_chat_conversations"("userId", "lastMessageAt" DESC);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_chat_conversations_userId_fkey') THEN
    ALTER TABLE "ai_chat_conversations"
      ADD CONSTRAINT "ai_chat_conversations_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ai_chat_messages" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "role" "AiChatMessageRole" NOT NULL,
  "content" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "sourceReferences" JSONB,
  "toolsUsed" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ai_chat_messages_conversationId_createdAt_idx"
  ON "ai_chat_messages"("conversationId", "createdAt" ASC);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_chat_messages_conversationId_fkey') THEN
    ALTER TABLE "ai_chat_messages"
      ADD CONSTRAINT "ai_chat_messages_conversationId_fkey"
      FOREIGN KEY ("conversationId") REFERENCES "ai_chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

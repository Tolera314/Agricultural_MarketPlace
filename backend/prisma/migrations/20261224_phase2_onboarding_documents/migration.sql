-- Phase 2 Step 2.1 Security Migration: Owner-Keyed Onboarding Document Registry
-- Replaces heuristic draft JSON substring matching with explicit ownership records.

CREATE TABLE IF NOT EXISTS "onboarding_documents" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "publicId" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL,
  "purpose" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "onboarding_documents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "onboarding_documents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "onboarding_documents_filename_key"
  ON "onboarding_documents" ("filename");

CREATE INDEX IF NOT EXISTS "onboarding_documents_userId_idx"
  ON "onboarding_documents" ("userId");

-- Phase 1 Hot-Path Indexes & Unread Notification Partial Index

CREATE INDEX IF NOT EXISTS "product_listings_status_categoryId_idx"
  ON "product_listings"("status", "categoryId");

CREATE INDEX IF NOT EXISTS "orders_createdAt_idx"
  ON "orders"("createdAt");

CREATE INDEX IF NOT EXISTS "cash_reconciliations_jobId_idx"
  ON "cash_reconciliations"("jobId");

CREATE INDEX IF NOT EXISTS "notifications_unread_idx"
  ON "notifications"("userId")
  WHERE "readAt" IS NULL;

-- Optional trigram GIN index for fast produce search when pg_trgm extension is available
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  CREATE INDEX IF NOT EXISTS "product_listings_search_trgm_idx"
    ON "product_listings"
    USING GIN ((COALESCE("name", '') || ' ' || COALESCE("description", '')) gin_trgm_ops);
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Skipping optional pg_trgm index: %', SQLERRM;
END $$;

-- Phase 1 Concurrency & Uniqueness Integrity Migration
-- 1. Deduplicate any legacy duplicate gatewayReference values safely, then enforce unique constraint
-- 2. Deduplicate any legacy duplicate verified order ratings safely, then enforce unique composite index

DO $$
BEGIN
  WITH ranked_payments AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY "gatewayReference" ORDER BY "updatedAt" DESC, "createdAt" DESC) AS rn
    FROM "payments"
    WHERE "gatewayReference" IS NOT NULL
  )
  UPDATE "payments" p
  SET "gatewayReference" = NULL
  FROM ranked_payments rp
  WHERE p.id = rp.id AND rp.rn > 1;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "payments_gatewayReference_key"
  ON "payments"("gatewayReference")
  WHERE "gatewayReference" IS NOT NULL;

DO $$
BEGIN
  WITH ranked_reviews AS (
    SELECT id,
           ROW_NUMBER() OVER (
             PARTITION BY "reviewerId", "orderId", "targetUserId", "targetRole"
             ORDER BY "createdAt" ASC
           ) AS rn
    FROM "reviews"
    WHERE "orderId" IS NOT NULL
      AND "targetUserId" IS NOT NULL
      AND "targetRole" IS NOT NULL
  )
  DELETE FROM "reviews" r
  USING ranked_reviews rr
  WHERE r.id = rr.id AND rr.rn > 1;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "reviews_reviewerId_orderId_targetUserId_targetRole_key"
  ON "reviews"("reviewerId", "orderId", "targetUserId", "targetRole");

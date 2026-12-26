-- Idempotent Phase 5 Database Integrity Constraints & Hot-Path Indexes

-- 1. Re-apply stock, cargo & active job safety CHECK constraints (ensures fresh DBs
-- provisioned via db:predeploy receive all domain invariants even if pre-20261215 SQL was skipped)
DO $$ BEGIN
  ALTER TABLE "product_listings" ADD CONSTRAINT "product_listings_stock_nonnegative" CHECK ("stockQuantity" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "product_listings" ADD CONSTRAINT "product_listings_reserved_nonnegative" CHECK ("reservedQuantity" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "shipments" ADD CONSTRAINT "shipments_weight_nonnegative" CHECK ("totalCargoWeightKg" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "shipments" ADD CONSTRAINT "shipments_volume_nonnegative" CHECK ("totalCargoVolumeM3" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "delivery_worker_profiles" ADD CONSTRAINT "delivery_worker_profiles_active_jobs_nonnegative" CHECK ("activeJobCount" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Missing hot-path indexes matching Prisma schema.prisma @@index declarations
CREATE INDEX IF NOT EXISTS "farmer_profiles_verificationStatus_idx"
  ON "farmer_profiles"("verificationStatus");

CREATE INDEX IF NOT EXISTS "product_listings_farmerProfileId_idx"
  ON "product_listings"("farmerProfileId");

CREATE INDEX IF NOT EXISTS "product_listings_status_createdAt_idx"
  ON "product_listings"("status", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "orders_buyerId_createdAt_idx"
  ON "orders"("buyerId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "orders_status_reservationExpiresAt_idx"
  ON "orders"("status", "reservationExpiresAt");

CREATE INDEX IF NOT EXISTS "orders_tradeType_status_idx"
  ON "orders"("tradeType", "status");

CREATE INDEX IF NOT EXISTS "orders_intercityRouteId_idx"
  ON "orders"("intercityRouteId");

CREATE INDEX IF NOT EXISTS "delivery_jobs_assignedWorker_status_idx"
  ON "delivery_jobs"("assignedWorker", "status");

CREATE INDEX IF NOT EXISTS "notifications_userId_createdAt_idx"
  ON "notifications"("userId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "otp_verifications_userId_purpose_isUsed_expiresAt_idx"
  ON "otp_verifications"("userId", "purpose", "isUsed", "expiresAt");

CREATE INDEX IF NOT EXISTS "refresh_tokens_family_idx"
  ON "refresh_tokens"("family");

CREATE INDEX IF NOT EXISTS "refresh_tokens_isRevoked_expiresAt_idx"
  ON "refresh_tokens"("isRevoked", "expiresAt");

CREATE INDEX IF NOT EXISTS "support_tickets_status_createdAt_idx"
  ON "support_tickets"("status", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "shipments_assignedWorkerId_status_idx"
  ON "shipments"("assignedWorkerId", "status");

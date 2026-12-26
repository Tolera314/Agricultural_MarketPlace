-- Phase 2 Step 2.3 Database Integrity & Constraint Hardening
-- 1. Enforce CashReconciliation -> DeliveryJob foreign key (DB-007)
-- 2. Create strongly-typed PostgreSQL enums replacing free-text status columns (DB-008)
-- 3. Backfill and lock Review.targetRole as NOT NULL DEFAULT 'FARMER' (DB-010)
-- 4. Enforce CHECK (email IS NOT NULL OR phone IS NOT NULL) on users (DB-011)

-- DB-007: Clean orphaned job references and add foreign key constraint
UPDATE "cash_reconciliations"
SET "jobId" = NULL
WHERE "jobId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "delivery_jobs" d WHERE d."id" = "cash_reconciliations"."jobId"
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cash_reconciliations_jobId_fkey'
  ) THEN
    ALTER TABLE "cash_reconciliations"
      ADD CONSTRAINT "cash_reconciliations_jobId_fkey"
      FOREIGN KEY ("jobId") REFERENCES "delivery_jobs"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- DB-008: Idempotent PostgreSQL Enum Types
DO $$ BEGIN CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FarmerWithdrawalStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REJECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ShipmentPickupStatus" AS ENUM ('PENDING', 'EN_ROUTE', 'ARRIVED', 'LOADED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ShipmentIncidentStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "TransportSettlementStatus" AS ENUM ('PENDING_DELIVERY', 'ELIGIBLE_FOR_PAYOUT', 'ON_HOLD_DISPUTE', 'SETTLED', 'REFUNDED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "DeliveryConfirmationResolutionStatus" AS ENUM ('NONE', 'PENDING_REVIEW', 'RESOLVED_RELEASED', 'RESOLVED_REFUND'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Normalize any legacy free-text values safely before casting columns to enums
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'support_tickets' AND column_name = 'status'
      AND data_type IN ('text', 'character varying', 'character')
  ) THEN
    UPDATE "support_tickets" SET "status" = UPPER(TRIM("status")) WHERE "status" IS NOT NULL;
    UPDATE "support_tickets" SET "status" = 'OPEN' WHERE "status" NOT IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
  END IF;
END $$;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'support_tickets' AND column_name = 'status' AND udt_name <> 'SupportTicketStatus'
  ) THEN
    ALTER TABLE "support_tickets" ALTER COLUMN "status" DROP DEFAULT;
    ALTER TABLE "support_tickets" ALTER COLUMN "status" TYPE "SupportTicketStatus" USING "status"::"SupportTicketStatus";
    ALTER TABLE "support_tickets" ALTER COLUMN "status" SET DEFAULT 'OPEN'::"SupportTicketStatus";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'farmer_withdrawals' AND column_name = 'status'
      AND data_type IN ('text', 'character varying', 'character')
  ) THEN
    UPDATE "farmer_withdrawals" SET "status" = UPPER(TRIM("status")) WHERE "status" IS NOT NULL;
    UPDATE "farmer_withdrawals" SET "status" = 'COMPLETED' WHERE "status" NOT IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REJECTED');
  END IF;
END $$;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'farmer_withdrawals' AND column_name = 'status' AND udt_name <> 'FarmerWithdrawalStatus'
  ) THEN
    ALTER TABLE "farmer_withdrawals" ALTER COLUMN "status" DROP DEFAULT;
    ALTER TABLE "farmer_withdrawals" ALTER COLUMN "status" TYPE "FarmerWithdrawalStatus" USING "status"::"FarmerWithdrawalStatus";
    ALTER TABLE "farmer_withdrawals" ALTER COLUMN "status" SET DEFAULT 'COMPLETED'::"FarmerWithdrawalStatus";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipment_pickups' AND column_name = 'status'
      AND data_type IN ('text', 'character varying', 'character')
  ) THEN
    UPDATE "shipment_pickups" SET "status" = UPPER(TRIM("status")) WHERE "status" IS NOT NULL;
    UPDATE "shipment_pickups" SET "status" = 'PENDING' WHERE "status" NOT IN ('PENDING', 'EN_ROUTE', 'ARRIVED', 'LOADED', 'CANCELLED');
  END IF;
END $$;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipment_pickups' AND column_name = 'status' AND udt_name <> 'ShipmentPickupStatus'
  ) THEN
    ALTER TABLE "shipment_pickups" ALTER COLUMN "status" DROP DEFAULT;
    ALTER TABLE "shipment_pickups" ALTER COLUMN "status" TYPE "ShipmentPickupStatus" USING "status"::"ShipmentPickupStatus";
    ALTER TABLE "shipment_pickups" ALTER COLUMN "status" SET DEFAULT 'PENDING'::"ShipmentPickupStatus";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipment_incidents' AND column_name = 'status'
      AND data_type IN ('text', 'character varying', 'character')
  ) THEN
    UPDATE "shipment_incidents" SET "status" = UPPER(TRIM("status")) WHERE "status" IS NOT NULL;
    UPDATE "shipment_incidents" SET "status" = 'OPEN' WHERE "status" NOT IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED');
  END IF;
END $$;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipment_incidents' AND column_name = 'status' AND udt_name <> 'ShipmentIncidentStatus'
  ) THEN
    ALTER TABLE "shipment_incidents" ALTER COLUMN "status" DROP DEFAULT;
    ALTER TABLE "shipment_incidents" ALTER COLUMN "status" TYPE "ShipmentIncidentStatus" USING "status"::"ShipmentIncidentStatus";
    ALTER TABLE "shipment_incidents" ALTER COLUMN "status" SET DEFAULT 'OPEN'::"ShipmentIncidentStatus";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'transport_settlements' AND column_name = 'status'
      AND data_type IN ('text', 'character varying', 'character')
  ) THEN
    UPDATE "transport_settlements" SET "status" = UPPER(TRIM("status")) WHERE "status" IS NOT NULL;
    UPDATE "transport_settlements" SET "status" = 'PENDING_DELIVERY' WHERE "status" NOT IN ('PENDING_DELIVERY', 'ELIGIBLE_FOR_PAYOUT', 'ON_HOLD_DISPUTE', 'SETTLED', 'REFUNDED', 'CANCELLED');
  END IF;
END $$;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'transport_settlements' AND column_name = 'status' AND udt_name <> 'TransportSettlementStatus'
  ) THEN
    ALTER TABLE "transport_settlements" ALTER COLUMN "status" DROP DEFAULT;
    ALTER TABLE "transport_settlements" ALTER COLUMN "status" TYPE "TransportSettlementStatus" USING "status"::"TransportSettlementStatus";
    ALTER TABLE "transport_settlements" ALTER COLUMN "status" SET DEFAULT 'PENDING_DELIVERY'::"TransportSettlementStatus";
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_confirmations' AND column_name = 'resolutionStatus'
      AND data_type IN ('text', 'character varying', 'character')
  ) THEN
    UPDATE "delivery_confirmations" SET "resolutionStatus" = UPPER(TRIM("resolutionStatus")) WHERE "resolutionStatus" IS NOT NULL;
    UPDATE "delivery_confirmations" SET "resolutionStatus" = 'NONE' WHERE "resolutionStatus" NOT IN ('NONE', 'PENDING_REVIEW', 'RESOLVED_RELEASED', 'RESOLVED_REFUND');
  END IF;
END $$;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_confirmations' AND column_name = 'resolutionStatus' AND udt_name <> 'DeliveryConfirmationResolutionStatus'
  ) THEN
    ALTER TABLE "delivery_confirmations" ALTER COLUMN "resolutionStatus" DROP DEFAULT;
    ALTER TABLE "delivery_confirmations" ALTER COLUMN "resolutionStatus" TYPE "DeliveryConfirmationResolutionStatus" USING "resolutionStatus"::"DeliveryConfirmationResolutionStatus";
    ALTER TABLE "delivery_confirmations" ALTER COLUMN "resolutionStatus" SET DEFAULT 'NONE'::"DeliveryConfirmationResolutionStatus";
  END IF;
END $$;

-- DB-010: Backfill nullable Review.targetRole & enforce NOT NULL DEFAULT 'FARMER'
UPDATE "reviews" r
SET "targetRole" = 'FARMER'::"RatingTargetRole",
    "targetUserId" = COALESCE(
      r."targetUserId",
      (SELECT pl."farmerId" FROM "product_listings" pl WHERE pl."id" = r."listingId")
    )
WHERE r."targetRole" IS NULL;

ALTER TABLE "reviews" ALTER COLUMN "targetRole" SET DEFAULT 'FARMER'::"RatingTargetRole";
ALTER TABLE "reviews" ALTER COLUMN "targetRole" SET NOT NULL;

-- DB-011: Require at least one contact channel (email or phone) per user row
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_email_or_phone_required'
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_email_or_phone_required"
      CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL);
  END IF;
END $$;

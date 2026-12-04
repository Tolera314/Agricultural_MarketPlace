-- Consolidate TRANSPORT_PROVIDER into DELIVERY_WORKER (max capacity / vehicle type / cold chain)
-- and remove separate TransportProviderProfile, TransportVehicle, and TransportDriver tables.

-- 1. Extend delivery_worker_profiles with inter-city freight attributes
ALTER TABLE "delivery_worker_profiles"
  ADD COLUMN IF NOT EXISTS "usableCargoVolumeM3" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "hasRefrigeration" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "operatingCities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- 2. Add unified worker foreign keys on shipments & transport_settlements
ALTER TABLE "shipments"
  ADD COLUMN IF NOT EXISTS "assignedWorkerId" TEXT;

ALTER TABLE "transport_settlements"
  ADD COLUMN IF NOT EXISTS "workerId" TEXT;

-- 3. Backfill shipment worker ownership from assignedProviderId / assignedDriverId if tables still exist
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'transport_provider_profiles') THEN
    UPDATE "shipments" s
    SET "assignedWorkerId" = (
      SELECT COALESCE(td."userId", tp."userId")
      FROM "transport_provider_profiles" tp
      LEFT JOIN "transport_drivers" td ON td."id" = s."assignedDriverId"
      WHERE tp."id" = s."assignedProviderId"
      LIMIT 1
    )
    WHERE s."assignedProviderId" IS NOT NULL
      AND s."assignedWorkerId" IS NULL;

    UPDATE "transport_settlements" ts
    SET "workerId" = tp."userId"
    FROM "transport_provider_profiles" tp
    WHERE ts."providerId" = tp."id"
      AND ts."workerId" IS NULL;

    -- Preserve any TRANSPORT_PROVIDER account as a TRUCK-equipped DELIVERY_WORKER
    INSERT INTO "delivery_worker_profiles" (
      "id",
      "userId",
      "vehicleType",
      "vehiclePlate",
      "vehicleCapacityKg",
      "usableCargoVolumeM3",
      "hasRefrigeration",
      "operatingCities",
      "verificationStatus",
      "verificationNote",
      "verificationDocuments",
      "createdAt",
      "updatedAt"
    )
    SELECT
      gen_random_uuid()::text,
      tp."userId",
      'TRUCK'::"VehicleType",
      v."plateNumber",
      COALESCE(v."payloadCapacityKg", 5000),
      v."usableCargoVolumeM3",
      COALESCE(v."hasRefrigeration", false),
      COALESCE(tp."operatingCities", ARRAY[]::TEXT[]),
      tp."verificationStatus"::text::"VerificationStatus",
      tp."verificationNote",
      tp."verificationDocuments",
      tp."createdAt",
      NOW()
    FROM "transport_provider_profiles" tp
    LEFT JOIN LATERAL (
      SELECT tv."plateNumber", tv."payloadCapacityKg", tv."usableCargoVolumeM3", tv."hasRefrigeration"
      FROM "transport_vehicles" tv
      WHERE tv."providerId" = tp."id"
      ORDER BY tv."payloadCapacityKg" DESC NULLS LAST, tv."createdAt" ASC
      LIMIT 1
    ) v ON true
    WHERE NOT EXISTS (
      SELECT 1 FROM "delivery_worker_profiles" dwp WHERE dwp."userId" = tp."userId"
    );
  END IF;
END $$;

-- 4. Convert any TRANSPORT_PROVIDER user role -> DELIVERY_WORKER
UPDATE "users"
SET "role" = 'DELIVERY_WORKER'
WHERE "role"::text = 'TRANSPORT_PROVIDER';

-- 5. Drop legacy carrier constraints, indexes, columns, and tables
ALTER TABLE "shipments" DROP CONSTRAINT IF EXISTS "shipments_assignedProviderId_fkey";
ALTER TABLE "shipments" DROP CONSTRAINT IF EXISTS "shipments_assignedVehicleId_fkey";
ALTER TABLE "shipments" DROP CONSTRAINT IF EXISTS "shipments_assignedDriverId_fkey";
DROP INDEX IF EXISTS "shipments_assignedProviderId_idx";
DROP INDEX IF EXISTS "shipments_assignedVehicleId_idx";
ALTER TABLE "shipments"
  DROP COLUMN IF EXISTS "assignedProviderId",
  DROP COLUMN IF EXISTS "assignedVehicleId",
  DROP COLUMN IF EXISTS "assignedDriverId";

CREATE INDEX IF NOT EXISTS "shipments_assignedWorkerId_idx" ON "shipments"("assignedWorkerId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shipments_assignedWorkerId_fkey') THEN
    ALTER TABLE "shipments"
      ADD CONSTRAINT "shipments_assignedWorkerId_fkey"
      FOREIGN KEY ("assignedWorkerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "transport_settlements" DROP CONSTRAINT IF EXISTS "transport_settlements_providerId_fkey";
DROP INDEX IF EXISTS "transport_settlements_providerId_idx";
ALTER TABLE "transport_settlements" DROP COLUMN IF EXISTS "providerId";

CREATE INDEX IF NOT EXISTS "transport_settlements_workerId_idx" ON "transport_settlements"("workerId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transport_settlements_workerId_fkey') THEN
    ALTER TABLE "transport_settlements"
      ADD CONSTRAINT "transport_settlements_workerId_fkey"
      FOREIGN KEY ("workerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DROP TABLE IF EXISTS "transport_drivers";
DROP TABLE IF EXISTS "transport_vehicles";
DROP TABLE IF EXISTS "transport_provider_profiles";
DROP TYPE IF EXISTS "CarrierVerificationStatus";

-- 6. Remove TRANSPORT_PROVIDER from Role enum
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'Role' AND e.enumlabel = 'TRANSPORT_PROVIDER'
  ) THEN
    CREATE TYPE "Role_new" AS ENUM ('FARMER', 'BUYER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN');
    ALTER TABLE "users" ALTER COLUMN "role" TYPE "Role_new" USING ("role"::text::"Role_new");
    ALTER TYPE "Role" RENAME TO "Role_old";
    ALTER TYPE "Role_new" RENAME TO "Role";
    DROP TYPE "Role_old";
  END IF;
END $$;

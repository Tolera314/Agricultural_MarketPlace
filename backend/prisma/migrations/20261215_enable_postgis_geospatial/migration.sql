-- ============================================================
-- Phase 1: Enterprise Geolocation, PostGIS & Real-Time Tracking
-- Migration: 20261215_enable_postgis_geospatial
-- Compatible with PostgreSQL 18 + PostGIS 3.x (SRID 4326)
-- ============================================================

-- 1. Enable PostGIS Extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- 2. Immutable helper to safely construct WGS84 geography(Point, 4326)
-- Note: PostGIS ST_MakePoint expects (longitude, latitude).
CREATE OR REPLACE FUNCTION safe_geog_point(lat DOUBLE PRECISION, lng DOUBLE PRECISION)
RETURNS geography(Point, 4326)
LANGUAGE SQL
IMMUTABLE
STRICT
AS $$
  SELECT CASE
    WHEN lat BETWEEN -90.0 AND 90.0 AND lng BETWEEN -180.0 AND 180.0
    THEN ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
    ELSE NULL
  END;
$$;

-- 3. Create UserLocation table (latest live GPS per user; separated from registered addresses)
CREATE TABLE IF NOT EXISTS "user_locations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "location" geography(Point, 4326),
    "accuracy" DOUBLE PRECISION,
    "altitude" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'BROWSER_GPS',
    "consentGranted" BOOLEAN NOT NULL DEFAULT true,
    "isSharing" BOOLEAN NOT NULL DEFAULT true,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_locations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_locations_userId_key" ON "user_locations"("userId");
CREATE INDEX IF NOT EXISTS "user_locations_recordedAt_idx" ON "user_locations"("recordedAt");
CREATE INDEX IF NOT EXISTS "user_locations_isSharing_recordedAt_idx" ON "user_locations"("isSharing", "recordedAt");

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_locations_userId_fkey'
    ) THEN
        ALTER TABLE "user_locations"
        ADD CONSTRAINT "user_locations_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 4. Create DeliveryLocationHistory table (active-delivery route breadcrumbs only)
CREATE TABLE IF NOT EXISTS "delivery_location_history" (
    "id" TEXT NOT NULL,
    "deliveryJobId" TEXT,
    "shipmentId" TEXT,
    "deliveryWorkerId" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "location" geography(Point, 4326),
    "accuracy" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_location_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "delivery_location_history_deliveryJobId_recordedAt_idx" ON "delivery_location_history"("deliveryJobId", "recordedAt");
CREATE INDEX IF NOT EXISTS "delivery_location_history_shipmentId_recordedAt_idx" ON "delivery_location_history"("shipmentId", "recordedAt");
CREATE INDEX IF NOT EXISTS "delivery_location_history_deliveryWorkerId_recordedAt_idx" ON "delivery_location_history"("deliveryWorkerId", "recordedAt");
CREATE INDEX IF NOT EXISTS "delivery_location_history_recordedAt_idx" ON "delivery_location_history"("recordedAt");

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'delivery_location_history_deliveryJobId_fkey'
    ) THEN
        ALTER TABLE "delivery_location_history"
        ADD CONSTRAINT "delivery_location_history_deliveryJobId_fkey"
        FOREIGN KEY ("deliveryJobId") REFERENCES "delivery_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'delivery_location_history_shipmentId_fkey'
    ) THEN
        ALTER TABLE "delivery_location_history"
        ADD CONSTRAINT "delivery_location_history_shipmentId_fkey"
        FOREIGN KEY ("shipmentId") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'delivery_location_history_deliveryWorkerId_fkey'
    ) THEN
        ALTER TABLE "delivery_location_history"
        ADD CONSTRAINT "delivery_location_history_deliveryWorkerId_fkey"
        FOREIGN KEY ("deliveryWorkerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 5. Add PostGIS geography(Point, 4326) columns to existing spatial tables
ALTER TABLE "farmer_profiles"          ADD COLUMN IF NOT EXISTS "farmLocation"      geography(Point, 4326);
ALTER TABLE "buyer_profiles"           ADD COLUMN IF NOT EXISTS "preferredLocation" geography(Point, 4326);
ALTER TABLE "buyer_addresses"          ADD COLUMN IF NOT EXISTS "location"          geography(Point, 4326);
ALTER TABLE "delivery_worker_profiles" ADD COLUMN IF NOT EXISTS "lastLocation"      geography(Point, 4326);
ALTER TABLE "cities"                   ADD COLUMN IF NOT EXISTS "location"          geography(Point, 4326);
ALTER TABLE "markets"                  ADD COLUMN IF NOT EXISTS "location"          geography(Point, 4326);
ALTER TABLE "delivery_zones"           ADD COLUMN IF NOT EXISTS "location"          geography(Point, 4326);
ALTER TABLE "product_listings"         ADD COLUMN IF NOT EXISTS "pickupLocation"    geography(Point, 4326);
ALTER TABLE "orders"                   ADD COLUMN IF NOT EXISTS "deliveryLocation"  geography(Point, 4326);
ALTER TABLE "delivery_jobs"            ADD COLUMN IF NOT EXISTS "pickupLocation"    geography(Point, 4326);
ALTER TABLE "delivery_jobs"            ADD COLUMN IF NOT EXISTS "dropoffLocation"   geography(Point, 4326);
ALTER TABLE "user_location_records"    ADD COLUMN IF NOT EXISTS "location"          geography(Point, 4326);
ALTER TABLE "shipment_pickups"         ADD COLUMN IF NOT EXISTS "pickupLocation"    geography(Point, 4326);

-- 6. Synchronization triggers (guarantees Prisma Float writes <-> PostGIS geography consistency)
CREATE OR REPLACE FUNCTION sync_lat_lng_location() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."latitude" IS NOT NULL AND NEW."longitude" IS NOT NULL THEN
    NEW."location" := safe_geog_point(NEW."latitude", NEW."longitude");
  ELSE
    NEW."location" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_farmer_farm_location() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."farmLatitude" IS NOT NULL AND NEW."farmLongitude" IS NOT NULL THEN
    NEW."farmLocation" := safe_geog_point(NEW."farmLatitude", NEW."farmLongitude");
  ELSE
    NEW."farmLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_buyer_preferred_location() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."preferredLatitude" IS NOT NULL AND NEW."preferredLongitude" IS NOT NULL THEN
    NEW."preferredLocation" := safe_geog_point(NEW."preferredLatitude", NEW."preferredLongitude");
  ELSE
    NEW."preferredLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_worker_last_location() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."lastLatitude" IS NOT NULL AND NEW."lastLongitude" IS NOT NULL THEN
    NEW."lastLocation" := safe_geog_point(NEW."lastLatitude", NEW."lastLongitude");
  ELSE
    NEW."lastLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_order_delivery_location() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."deliveryLatitude" IS NOT NULL AND NEW."deliveryLongitude" IS NOT NULL THEN
    NEW."deliveryLocation" := safe_geog_point(NEW."deliveryLatitude", NEW."deliveryLongitude");
  ELSE
    NEW."deliveryLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_delivery_job_locations() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."pickupLatitude" IS NOT NULL AND NEW."pickupLongitude" IS NOT NULL THEN
    NEW."pickupLocation" := safe_geog_point(NEW."pickupLatitude", NEW."pickupLongitude");
  ELSE
    NEW."pickupLocation" := NULL;
  END IF;
  IF NEW."dropoffLatitude" IS NOT NULL AND NEW."dropoffLongitude" IS NOT NULL THEN
    NEW."dropoffLocation" := safe_geog_point(NEW."dropoffLatitude", NEW."dropoffLongitude");
  ELSE
    NEW."dropoffLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_pickup_location() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."pickupLatitude" IS NOT NULL AND NEW."pickupLongitude" IS NOT NULL THEN
    NEW."pickupLocation" := safe_geog_point(NEW."pickupLatitude", NEW."pickupLongitude");
  ELSE
    NEW."pickupLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Attach triggers idempotently
DROP TRIGGER IF EXISTS trg_user_locations_geog ON "user_locations";
CREATE TRIGGER trg_user_locations_geog
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "user_locations"
  FOR EACH ROW EXECUTE FUNCTION sync_lat_lng_location();

DROP TRIGGER IF EXISTS trg_delivery_location_history_geog ON "delivery_location_history";
CREATE TRIGGER trg_delivery_location_history_geog
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "delivery_location_history"
  FOR EACH ROW EXECUTE FUNCTION sync_lat_lng_location();

DROP TRIGGER IF EXISTS trg_buyer_addresses_geog ON "buyer_addresses";
CREATE TRIGGER trg_buyer_addresses_geog
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "buyer_addresses"
  FOR EACH ROW EXECUTE FUNCTION sync_lat_lng_location();

DROP TRIGGER IF EXISTS trg_cities_geog ON "cities";
CREATE TRIGGER trg_cities_geog
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "cities"
  FOR EACH ROW EXECUTE FUNCTION sync_lat_lng_location();

DROP TRIGGER IF EXISTS trg_markets_geog ON "markets";
CREATE TRIGGER trg_markets_geog
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "markets"
  FOR EACH ROW EXECUTE FUNCTION sync_lat_lng_location();

DROP TRIGGER IF EXISTS trg_delivery_zones_geog ON "delivery_zones";
CREATE TRIGGER trg_delivery_zones_geog
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "delivery_zones"
  FOR EACH ROW EXECUTE FUNCTION sync_lat_lng_location();

DROP TRIGGER IF EXISTS trg_user_location_records_geog ON "user_location_records";
CREATE TRIGGER trg_user_location_records_geog
  BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON "user_location_records"
  FOR EACH ROW EXECUTE FUNCTION sync_lat_lng_location();

DROP TRIGGER IF EXISTS trg_farmer_profiles_geog ON "farmer_profiles";
CREATE TRIGGER trg_farmer_profiles_geog
  BEFORE INSERT OR UPDATE OF "farmLatitude", "farmLongitude" ON "farmer_profiles"
  FOR EACH ROW EXECUTE FUNCTION sync_farmer_farm_location();

DROP TRIGGER IF EXISTS trg_buyer_profiles_geog ON "buyer_profiles";
CREATE TRIGGER trg_buyer_profiles_geog
  BEFORE INSERT OR UPDATE OF "preferredLatitude", "preferredLongitude" ON "buyer_profiles"
  FOR EACH ROW EXECUTE FUNCTION sync_buyer_preferred_location();

DROP TRIGGER IF EXISTS trg_delivery_worker_profiles_geog ON "delivery_worker_profiles";
CREATE TRIGGER trg_delivery_worker_profiles_geog
  BEFORE INSERT OR UPDATE OF "lastLatitude", "lastLongitude" ON "delivery_worker_profiles"
  FOR EACH ROW EXECUTE FUNCTION sync_worker_last_location();

DROP TRIGGER IF EXISTS trg_orders_geog ON "orders";
CREATE TRIGGER trg_orders_geog
  BEFORE INSERT OR UPDATE OF "deliveryLatitude", "deliveryLongitude" ON "orders"
  FOR EACH ROW EXECUTE FUNCTION sync_order_delivery_location();

DROP TRIGGER IF EXISTS trg_delivery_jobs_geog ON "delivery_jobs";
CREATE TRIGGER trg_delivery_jobs_geog
  BEFORE INSERT OR UPDATE OF "pickupLatitude", "pickupLongitude", "dropoffLatitude", "dropoffLongitude" ON "delivery_jobs"
  FOR EACH ROW EXECUTE FUNCTION sync_delivery_job_locations();

DROP TRIGGER IF EXISTS trg_product_listings_geog ON "product_listings";
CREATE TRIGGER trg_product_listings_geog
  BEFORE INSERT OR UPDATE OF "pickupLatitude", "pickupLongitude" ON "product_listings"
  FOR EACH ROW EXECUTE FUNCTION sync_pickup_location();

DROP TRIGGER IF EXISTS trg_shipment_pickups_geog ON "shipment_pickups";
CREATE TRIGGER trg_shipment_pickups_geog
  BEFORE INSERT OR UPDATE OF "pickupLatitude", "pickupLongitude" ON "shipment_pickups"
  FOR EACH ROW EXECUTE FUNCTION sync_pickup_location();

-- 7. Backfill existing records cleanly into geography(Point, 4326)
UPDATE "farmer_profiles"
SET "farmLocation" = safe_geog_point("farmLatitude", "farmLongitude")
WHERE "farmLatitude" IS NOT NULL AND "farmLongitude" IS NOT NULL AND "farmLocation" IS NULL;

UPDATE "buyer_profiles"
SET "preferredLocation" = safe_geog_point("preferredLatitude", "preferredLongitude")
WHERE "preferredLatitude" IS NOT NULL AND "preferredLongitude" IS NOT NULL AND "preferredLocation" IS NULL;

UPDATE "buyer_addresses"
SET "location" = safe_geog_point("latitude", "longitude")
WHERE "latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "location" IS NULL;

UPDATE "delivery_worker_profiles"
SET "lastLocation" = safe_geog_point("lastLatitude", "lastLongitude")
WHERE "lastLatitude" IS NOT NULL AND "lastLongitude" IS NOT NULL AND "lastLocation" IS NULL;

UPDATE "cities"
SET "location" = safe_geog_point("latitude", "longitude")
WHERE "latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "location" IS NULL;

UPDATE "markets"
SET "location" = safe_geog_point("latitude", "longitude")
WHERE "latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "location" IS NULL;

UPDATE "delivery_zones"
SET "location" = safe_geog_point("latitude", "longitude")
WHERE "latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "location" IS NULL;

UPDATE "product_listings"
SET "pickupLocation" = safe_geog_point("pickupLatitude", "pickupLongitude")
WHERE "pickupLatitude" IS NOT NULL AND "pickupLongitude" IS NOT NULL AND "pickupLocation" IS NULL;

UPDATE "orders"
SET "deliveryLocation" = safe_geog_point("deliveryLatitude", "deliveryLongitude")
WHERE "deliveryLatitude" IS NOT NULL AND "deliveryLongitude" IS NOT NULL AND "deliveryLocation" IS NULL;

UPDATE "delivery_jobs"
SET
  "pickupLocation" = COALESCE("pickupLocation", safe_geog_point("pickupLatitude", "pickupLongitude")),
  "dropoffLocation" = COALESCE("dropoffLocation", safe_geog_point("dropoffLatitude", "dropoffLongitude"))
WHERE ("pickupLatitude" IS NOT NULL AND "pickupLongitude" IS NOT NULL AND "pickupLocation" IS NULL)
   OR ("dropoffLatitude" IS NOT NULL AND "dropoffLongitude" IS NOT NULL AND "dropoffLocation" IS NULL);

UPDATE "user_location_records"
SET "location" = safe_geog_point("latitude", "longitude")
WHERE "latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "location" IS NULL;

UPDATE "shipment_pickups"
SET "pickupLocation" = safe_geog_point("pickupLatitude", "pickupLongitude")
WHERE "pickupLatitude" IS NOT NULL AND "pickupLongitude" IS NOT NULL AND "pickupLocation" IS NULL;

-- Backfill initial UserLocation rows for workers/users that already have live lastLatitude/lastLongitude
INSERT INTO "user_locations" (
  "id", "userId", "latitude", "longitude", "location", "accuracy",
  "source", "consentGranted", "isSharing", "recordedAt", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  dwp."userId",
  dwp."lastLatitude",
  dwp."lastLongitude",
  safe_geog_point(dwp."lastLatitude", dwp."lastLongitude"),
  dwp."lastAccuracy",
  'MIGRATION_BACKFILL',
  dwp."locationConsentGranted",
  true,
  COALESCE(dwp."lastLocationAt", CURRENT_TIMESTAMP),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "delivery_worker_profiles" dwp
WHERE dwp."lastLatitude" IS NOT NULL
  AND dwp."lastLongitude" IS NOT NULL
ON CONFLICT ("userId") DO NOTHING;

-- 8. GiST spatial indexes for O(log N) ST_DWithin / ST_Distance queries
CREATE INDEX IF NOT EXISTS "user_locations_location_gist_idx"            ON "user_locations" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "delivery_location_history_location_gist_idx" ON "delivery_location_history" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "farmer_profiles_farmLocation_gist_idx"       ON "farmer_profiles" USING GIST ("farmLocation");
CREATE INDEX IF NOT EXISTS "buyer_profiles_preferredLocation_gist_idx"   ON "buyer_profiles" USING GIST ("preferredLocation");
CREATE INDEX IF NOT EXISTS "buyer_addresses_location_gist_idx"           ON "buyer_addresses" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "delivery_worker_profiles_lastLocation_gist_idx" ON "delivery_worker_profiles" USING GIST ("lastLocation");
CREATE INDEX IF NOT EXISTS "cities_location_gist_idx"                    ON "cities" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "markets_location_gist_idx"                   ON "markets" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "delivery_zones_location_gist_idx"            ON "delivery_zones" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "product_listings_pickupLocation_gist_idx"    ON "product_listings" USING GIST ("pickupLocation");
CREATE INDEX IF NOT EXISTS "orders_deliveryLocation_gist_idx"            ON "orders" USING GIST ("deliveryLocation");
CREATE INDEX IF NOT EXISTS "delivery_jobs_pickupLocation_gist_idx"       ON "delivery_jobs" USING GIST ("pickupLocation");
CREATE INDEX IF NOT EXISTS "delivery_jobs_dropoffLocation_gist_idx"      ON "delivery_jobs" USING GIST ("dropoffLocation");
CREATE INDEX IF NOT EXISTS "user_location_records_location_gist_idx"     ON "user_location_records" USING GIST ("location");
CREATE INDEX IF NOT EXISTS "shipment_pickups_pickupLocation_gist_idx"    ON "shipment_pickups" USING GIST ("pickupLocation");

-- 9. Missing relational B-tree indexes identified during schema audit
CREATE INDEX IF NOT EXISTS "delivery_worker_profiles_lastLocationAt_idx"     ON "delivery_worker_profiles"("lastLocationAt");
CREATE INDEX IF NOT EXISTS "delivery_worker_profiles_deliveryZoneId_idx"     ON "delivery_worker_profiles"("deliveryZoneId");
CREATE INDEX IF NOT EXISTS "delivery_worker_profiles_verificationStatus_idx" ON "delivery_worker_profiles"("verificationStatus");
CREATE INDEX IF NOT EXISTS "delivery_jobs_assignedWorker_idx"                ON "delivery_jobs"("assignedWorker");

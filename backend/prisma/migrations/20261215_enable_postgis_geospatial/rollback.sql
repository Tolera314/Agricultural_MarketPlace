-- ============================================================
-- Rollback Reference for 20261215_enable_postgis_geospatial
-- NOTE: Prisma Migrate does not auto-execute rollback files.
-- Run manually ONLY if reverting this geospatial release.
-- ============================================================

DROP TRIGGER IF EXISTS trg_user_locations_geog ON "user_locations";
DROP TRIGGER IF EXISTS trg_delivery_location_history_geog ON "delivery_location_history";
DROP TRIGGER IF EXISTS trg_buyer_addresses_geog ON "buyer_addresses";
DROP TRIGGER IF EXISTS trg_cities_geog ON "cities";
DROP TRIGGER IF EXISTS trg_markets_geog ON "markets";
DROP TRIGGER IF EXISTS trg_delivery_zones_geog ON "delivery_zones";
DROP TRIGGER IF EXISTS trg_user_location_records_geog ON "user_location_records";
DROP TRIGGER IF EXISTS trg_farmer_profiles_geog ON "farmer_profiles";
DROP TRIGGER IF EXISTS trg_buyer_profiles_geog ON "buyer_profiles";
DROP TRIGGER IF EXISTS trg_delivery_worker_profiles_geog ON "delivery_worker_profiles";
DROP TRIGGER IF EXISTS trg_orders_geog ON "orders";
DROP TRIGGER IF EXISTS trg_delivery_jobs_geog ON "delivery_jobs";
DROP TRIGGER IF EXISTS trg_product_listings_geog ON "product_listings";
DROP TRIGGER IF EXISTS trg_shipment_pickups_geog ON "shipment_pickups";

DROP TABLE IF EXISTS "delivery_location_history";
DROP TABLE IF EXISTS "user_locations";

ALTER TABLE "farmer_profiles"          DROP COLUMN IF EXISTS "farmLocation";
ALTER TABLE "buyer_profiles"           DROP COLUMN IF EXISTS "preferredLocation";
ALTER TABLE "buyer_addresses"          DROP COLUMN IF EXISTS "location";
ALTER TABLE "delivery_worker_profiles" DROP COLUMN IF EXISTS "lastLocation";
ALTER TABLE "cities"                   DROP COLUMN IF EXISTS "location";
ALTER TABLE "markets"                  DROP COLUMN IF EXISTS "location";
ALTER TABLE "delivery_zones"           DROP COLUMN IF EXISTS "location";
ALTER TABLE "product_listings"         DROP COLUMN IF EXISTS "pickupLocation";
ALTER TABLE "orders"                   DROP COLUMN IF EXISTS "deliveryLocation";
ALTER TABLE "delivery_jobs"            DROP COLUMN IF EXISTS "pickupLocation";
ALTER TABLE "delivery_jobs"            DROP COLUMN IF EXISTS "dropoffLocation";
ALTER TABLE "user_location_records"    DROP COLUMN IF EXISTS "location";
ALTER TABLE "shipment_pickups"         DROP COLUMN IF EXISTS "pickupLocation";

DROP INDEX IF EXISTS "delivery_worker_profiles_lastLocationAt_idx";
DROP INDEX IF EXISTS "delivery_worker_profiles_deliveryZoneId_idx";
DROP INDEX IF EXISTS "delivery_worker_profiles_verificationStatus_idx";
DROP INDEX IF EXISTS "delivery_jobs_assignedWorker_idx";

DROP FUNCTION IF EXISTS sync_lat_lng_location();
DROP FUNCTION IF EXISTS sync_farmer_farm_location();
DROP FUNCTION IF EXISTS sync_buyer_preferred_location();
DROP FUNCTION IF EXISTS sync_worker_last_location();
DROP FUNCTION IF EXISTS sync_order_delivery_location();
DROP FUNCTION IF EXISTS sync_delivery_job_locations();
DROP FUNCTION IF EXISTS sync_pickup_location();
DROP FUNCTION IF EXISTS safe_geog_point(DOUBLE PRECISION, DOUBLE PRECISION);

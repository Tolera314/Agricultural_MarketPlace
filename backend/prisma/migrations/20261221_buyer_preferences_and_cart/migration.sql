-- ============================================================
-- Migration: 20261221_buyer_preferences_and_cart
-- Adds persisted language & order SMS preferences to user_profiles
-- and creates buyer_cart_items for cross-device cart synchronization.
-- ============================================================

-- 1. Add user preference columns on user_profiles (idempotent)
ALTER TABLE "user_profiles"
  ADD COLUMN IF NOT EXISTS "preferredLanguage" TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS "orderSmsUpdates" BOOLEAN NOT NULL DEFAULT true;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_profiles_preferredLanguage_chk') THEN
    ALTER TABLE "user_profiles"
      ADD CONSTRAINT "user_profiles_preferredLanguage_chk"
      CHECK ("preferredLanguage" IN ('en', 'am', 'om'));
  END IF;
END $$;

-- 2. Create buyer_cart_items table for authenticated buyer cart persistence & guest cart merge
CREATE TABLE IF NOT EXISTS "buyer_cart_items" (
  "id" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "quantity" DECIMAL(14, 3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "buyer_cart_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "buyer_cart_items_buyerId_listingId_key"
  ON "buyer_cart_items"("buyerId", "listingId");

CREATE INDEX IF NOT EXISTS "buyer_cart_items_buyerId_idx"
  ON "buyer_cart_items"("buyerId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'buyer_cart_items_buyerId_fkey') THEN
    ALTER TABLE "buyer_cart_items"
      ADD CONSTRAINT "buyer_cart_items_buyerId_fkey"
      FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'buyer_cart_items_listingId_fkey') THEN
    ALTER TABLE "buyer_cart_items"
      ADD CONSTRAINT "buyer_cart_items_listingId_fkey"
      FOREIGN KEY ("listingId") REFERENCES "product_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'buyer_cart_items_quantity_chk') THEN
    ALTER TABLE "buyer_cart_items"
      ADD CONSTRAINT "buyer_cart_items_quantity_chk"
      CHECK ("quantity" > 0);
  END IF;
END $$;

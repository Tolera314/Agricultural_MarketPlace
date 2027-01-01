-- Idempotent migration: add explicit requiresDelivery flag on orders
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "requiresDelivery" BOOLEAN NOT NULL DEFAULT true;

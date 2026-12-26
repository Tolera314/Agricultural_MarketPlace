-- Idempotent Phase 6 Migration:
-- 1. Multi-farmer parent/child order hierarchy on orders
-- 2. Admin-approved manual withdrawal fields & PENDING default on farmer_withdrawals
-- 3. Immutable FinancialLedgerEntry table with unique idempotencyKey and strict amount CHECK

DO $$ BEGIN
  CREATE TYPE "LedgerEntryType" AS ENUM (
    'ORDER_SALE_CREDIT',
    'PARTIAL_REFUND_DEBIT',
    'FULL_REFUND_DEBIT',
    'WITHDRAWAL_RESERVE',
    'WITHDRAWAL_RELEASE'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "LedgerDirection" AS ENUM ('CREDIT', 'DEBIT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 1. Parent / Per-Farmer Child Order Hierarchy (additive & data-preserving)
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "parentOrderId" TEXT,
  ADD COLUMN IF NOT EXISTS "farmerId" TEXT,
  ADD COLUMN IF NOT EXISTS "isParentOrder" BOOLEAN NOT NULL DEFAULT false;

DO $$ BEGIN
  ALTER TABLE "orders"
    ADD CONSTRAINT "orders_parentOrderId_fkey"
    FOREIGN KEY ("parentOrderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "orders"
    ADD CONSTRAINT "orders_farmerId_fkey"
    FOREIGN KEY ("farmerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "orders_parentOrderId_idx"
  ON "orders"("parentOrderId");

CREATE INDEX IF NOT EXISTS "orders_farmerId_createdAt_idx"
  ON "orders"("farmerId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "orders_isParentOrder_status_idx"
  ON "orders"("isParentOrder", "status");

-- 2. Manual Admin-Approved Farmer Withdrawals (preserves existing rows)
ALTER TABLE "farmer_withdrawals"
  ALTER COLUMN "status" SET DEFAULT 'PENDING';

ALTER TABLE "farmer_withdrawals"
  ADD COLUMN IF NOT EXISTS "payoutMethod" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedById" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "externalTransferRef" TEXT,
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;

DO $$ BEGIN
  ALTER TABLE "farmer_withdrawals"
    ADD CONSTRAINT "farmer_withdrawals_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "farmer_withdrawals"
    ADD CONSTRAINT "farmer_withdrawals_amount_positive" CHECK ("amount" > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "farmer_withdrawals_status_requestedAt_idx"
  ON "farmer_withdrawals"("status", "requestedAt" DESC);

-- 3. Immutable Financial Ledger Entries
CREATE TABLE IF NOT EXISTS "financial_ledger_entries" (
  "id" TEXT NOT NULL,
  "farmerId" TEXT NOT NULL,
  "orderId" TEXT,
  "paymentId" TEXT,
  "withdrawalId" TEXT,
  "entryType" "LedgerEntryType" NOT NULL,
  "direction" "LedgerDirection" NOT NULL,
  "amount" DECIMAL(14,4) NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "description" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financial_ledger_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "financial_ledger_entries_amount_positive" CHECK ("amount" > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "financial_ledger_entries_idempotencyKey_key"
  ON "financial_ledger_entries"("idempotencyKey");

CREATE INDEX IF NOT EXISTS "financial_ledger_entries_farmerId_createdAt_idx"
  ON "financial_ledger_entries"("farmerId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "financial_ledger_entries_orderId_idx"
  ON "financial_ledger_entries"("orderId");

CREATE INDEX IF NOT EXISTS "financial_ledger_entries_paymentId_idx"
  ON "financial_ledger_entries"("paymentId");

CREATE INDEX IF NOT EXISTS "financial_ledger_entries_withdrawalId_idx"
  ON "financial_ledger_entries"("withdrawalId");

DO $$ BEGIN
  ALTER TABLE "financial_ledger_entries"
    ADD CONSTRAINT "financial_ledger_entries_farmerId_fkey"
    FOREIGN KEY ("farmerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "financial_ledger_entries"
    ADD CONSTRAINT "financial_ledger_entries_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "financial_ledger_entries"
    ADD CONSTRAINT "financial_ledger_entries_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "financial_ledger_entries"
    ADD CONSTRAINT "financial_ledger_entries_withdrawalId_fkey"
    FOREIGN KEY ("withdrawalId") REFERENCES "farmer_withdrawals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

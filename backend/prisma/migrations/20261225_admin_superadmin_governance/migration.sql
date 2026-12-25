-- Admin & Super Admin Governance Extensions (RBAC permissions, moderation targets, audit actions, and platform units/grades)

-- 1. Extend ReportTargetType enum
ALTER TYPE "ReportTargetType" ADD VALUE IF NOT EXISTS 'BUYER';
ALTER TYPE "ReportTargetType" ADD VALUE IF NOT EXISTS 'LISTING';

-- 2. Extend AuditAction enum
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'VIEW';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'LOGIN';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'SECURITY_EVENT';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'FINANCIAL_ADJUSTMENT';

-- 3. Granular admin permissions JSON on users
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "adminPermissions" JSONB;

-- 4. Report moderation & investigation extensions
ALTER TABLE "reports"
  ADD COLUMN IF NOT EXISTS "reportedListingId" TEXT,
  ADD COLUMN IF NOT EXISTS "investigationNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "assignedToId" TEXT;

CREATE INDEX IF NOT EXISTS "reports_assignedToId_idx"
  ON "reports"("assignedToId");

CREATE INDEX IF NOT EXISTS "reports_reportedListingId_idx"
  ON "reports"("reportedListingId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_assignedToId_fkey') THEN
    ALTER TABLE "reports"
      ADD CONSTRAINT "reports_assignedToId_fkey"
      FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_reportedListingId_fkey') THEN
    ALTER TABLE "reports"
      ADD CONSTRAINT "reports_reportedListingId_fkey"
      FOREIGN KEY ("reportedListingId") REFERENCES "product_listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Supported units & quality grades on platform_settings
ALTER TABLE "platform_settings"
  ADD COLUMN IF NOT EXISTS "supportedUnits" TEXT[] DEFAULT ARRAY['kg', 'quintal', 'ton', 'crate', 'bag', 'liter']::TEXT[],
  ADD COLUMN IF NOT EXISTS "supportedQualityGrades" TEXT[] DEFAULT ARRAY['Grade A', 'Grade B', 'Grade C', 'Organic']::TEXT[];

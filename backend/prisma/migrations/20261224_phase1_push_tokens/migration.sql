
-- Phase 1 Mobile Push Notification Device Token Registry
-- Stores registered mobile device push tokens for authenticated users.

CREATE TABLE IF NOT EXISTS "device_push_tokens" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "platform" TEXT NOT NULL DEFAULT 'android',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "device_push_tokens_pkey"
    PRIMARY KEY ("id")
);

-- Each push token must be unique.
CREATE UNIQUE INDEX IF NOT EXISTS "device_push_tokens_token_key"
  ON "device_push_tokens" ("token");

-- Supports efficient lookup of active tokens belonging to a user.
CREATE INDEX IF NOT EXISTS "device_push_tokens_userId_isActive_idx"
  ON "device_push_tokens" ("userId", "isActive");

-- Link device tokens to users and remove them when a user is deleted.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'device_push_tokens_userId_fkey'
  ) THEN
    ALTER TABLE "device_push_tokens"
      ADD CONSTRAINT "device_push_tokens_userId_fkey"
      FOREIGN KEY ("userId")
      REFERENCES "users"("id")
      ON DELETE CASCADE
      ON UPDATE CASCADE;
  END IF;
END $$;

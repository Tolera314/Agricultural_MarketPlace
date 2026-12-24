-- Phase 0 Security & Schema Integrity Migration
-- 1. Add revocation timestamp on refresh_tokens (used by admin deactivation & password reset)
-- 2. Add per-user OTP lockout counters (prevents distributed brute-force against 6-digit OTPs)

ALTER TABLE "refresh_tokens"
  ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3);

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "otpFailedAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "otpLockedUntil" TIMESTAMP(3);

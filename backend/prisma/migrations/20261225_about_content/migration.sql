-- Add aboutContent JSON column to platform_settings for superadmin-managed About page
ALTER TABLE "platform_settings" ADD COLUMN IF NOT EXISTS "aboutContent" JSONB;

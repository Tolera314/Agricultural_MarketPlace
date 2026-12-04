-- AlterTable
ALTER TABLE "farmer_profiles" ADD COLUMN     "defaultPayoutConfig" JSONB,
ADD COLUMN     "notificationPreferences" JSONB,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "specialties" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "woreda" TEXT;

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN     "repliedAt" TIMESTAMP(3),
ADD COLUMN     "reply" TEXT;

-- CreateTable
CREATE TABLE "platform_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "platformName" TEXT NOT NULL DEFAULT 'AgriMarket Ethiopia',
    "tagline" TEXT NOT NULL DEFAULT 'Farmers · Buyers · Better Tomorrow',
    "currency" TEXT NOT NULL DEFAULT 'ETB',
    "supportedLanguages" TEXT[] DEFAULT ARRAY['English', 'Amharic', 'Oromiffa']::TEXT[],
    "supportContact" TEXT NOT NULL DEFAULT '+251 911 22 33 44',
    "supportEmail" TEXT NOT NULL DEFAULT 'support@agrimarket.et',
    "maintenanceMode" BOOLEAN NOT NULL DEFAULT false,
    "requireFarmerVerification" BOOLEAN NOT NULL DEFAULT true,
    "requireDriverInspection" BOOLEAN NOT NULL DEFAULT true,
    "autoCancelUnpaidOrdersMinutes" INTEGER NOT NULL DEFAULT 120,
    "defaultServiceRadiusKm" DOUBLE PRECISION NOT NULL DEFAULT 35,
    "smsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "localMaxOrderValue" DECIMAL(14,4) NOT NULL DEFAULT 50000,
    "intercityMaxOrderValue" DECIMAL(14,4) NOT NULL DEFAULT 500000,
    "adminApprovalThreshold" DECIMAL(14,4) NOT NULL DEFAULT 25000,
    "dailyCodLimitPerWorker" DECIMAL(14,4) NOT NULL DEFAULT 15000,
    "maxListingsPerUnverifiedFarmer" INTEGER NOT NULL DEFAULT 5,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farmer_withdrawals" (
    "id" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,
    "destination" TEXT NOT NULL,
    "accountNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "notes" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "farmer_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "farmer_withdrawals_reference_key" ON "farmer_withdrawals"("reference");

-- CreateIndex
CREATE INDEX "farmer_withdrawals_farmerId_status_idx" ON "farmer_withdrawals"("farmerId", "status");

-- AddForeignKey
ALTER TABLE "farmer_withdrawals" ADD CONSTRAINT "farmer_withdrawals_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrderStatus" ADD VALUE 'PARTIALLY_DELIVERED';
ALTER TYPE "OrderStatus" ADD VALUE 'DISPUTED';

-- AlterTable
ALTER TABLE "delivery_confirmations" ADD COLUMN     "disputeId" TEXT,
ADD COLUMN     "resolutionStatus" TEXT NOT NULL DEFAULT 'NONE';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "deliveryOtpAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "logisticsCommission" DECIMAL(14,4) NOT NULL DEFAULT 0,
ADD COLUMN     "reservationExpiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "quotation_snapshots" ADD COLUMN     "breakdown" JSONB,
ADD COLUMN     "cargoVolumeM3" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "cargoWeightKg" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "commissionAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
ADD COLUMN     "destinationLat" DOUBLE PRECISION,
ADD COLUMN     "destinationLng" DOUBLE PRECISION,
ADD COLUMN     "finalPayableAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
ADD COLUMN     "handlingRequirement" "CargoHandlingRequirement" NOT NULL DEFAULT 'STANDARD_DRY',
ADD COLUMN     "originLat" DOUBLE PRECISION,
ADD COLUMN     "originLng" DOUBLE PRECISION,
ADD COLUMN     "productSubtotal" DECIMAL(14,4) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "shipment_orders" ADD COLUMN     "adjustmentAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
ADD COLUMN     "consolidationApproved" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "originalTransportCost" DECIMAL(14,4);

-- AlterTable
ALTER TABLE "shipment_pickups" ADD COLUMN     "orderId" TEXT,
ADD COLUMN     "pickupSequence" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "allocationStrategy" "AllocationStrategy" NOT NULL DEFAULT 'WEIGHT_PROPORTIONAL',
ADD COLUMN     "destinationCityName" TEXT,
ADD COLUMN     "originCityName" TEXT,
ADD COLUMN     "requiresColdChain" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "transport_rates" ADD COLUMN     "destinationCityName" TEXT,
ADD COLUMN     "originCityName" TEXT,
ADD COLUMN     "pricingPolicyVersion" TEXT NOT NULL DEFAULT 'V1-FIXED';

-- CreateTable
CREATE TABLE "transport_rate_versions" (
    "id" TEXT NOT NULL,
    "rateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changedById" TEXT,
    "changeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transport_rate_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logistics_policies" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'DEFAULT',
    "intercityDistanceThresholdKm" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "adminApprovalWeightThresholdKg" DOUBLE PRECISION NOT NULL DEFAULT 10000,
    "adminApprovalOrderValueThreshold" DECIMAL(14,4) NOT NULL DEFAULT 250000,
    "platformLogisticsCommissionPct" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "quotationExpiryMinutes" INTEGER NOT NULL DEFAULT 30,
    "reservationExpiryMinutes" INTEGER NOT NULL DEFAULT 30,
    "otpMaxAttempts" INTEGER NOT NULL DEFAULT 5,
    "defaultAllocationStrategy" "AllocationStrategy" NOT NULL DEFAULT 'WEIGHT_PROPORTIONAL',
    "enableConsolidatedIntercity" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "logistics_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_incidents" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "reportedById" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "estimatedDelayHours" DOUBLE PRECISION,
    "photoEvidenceUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionNotes" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shipment_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transport_settlements" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "orderId" TEXT,
    "providerId" TEXT,
    "farmerId" TEXT,
    "produceAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "transportAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "loadingFeeAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "platformCommission" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "adjustmentAmount" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "netCarrierPayout" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "netFarmerPayout" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING_DELIVERY',
    "settledAt" TIMESTAMP(3),
    "reference" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transport_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transport_rate_versions_rateId_idx" ON "transport_rate_versions"("rateId");

-- CreateIndex
CREATE UNIQUE INDEX "transport_rate_versions_rateId_version_key" ON "transport_rate_versions"("rateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "logistics_policies_name_key" ON "logistics_policies"("name");

-- CreateIndex
CREATE INDEX "shipment_incidents_shipmentId_idx" ON "shipment_incidents"("shipmentId");

-- CreateIndex
CREATE INDEX "shipment_incidents_status_idx" ON "shipment_incidents"("status");

-- CreateIndex
CREATE INDEX "transport_settlements_shipmentId_idx" ON "transport_settlements"("shipmentId");

-- CreateIndex
CREATE INDEX "transport_settlements_orderId_idx" ON "transport_settlements"("orderId");

-- CreateIndex
CREATE INDEX "transport_settlements_providerId_idx" ON "transport_settlements"("providerId");

-- CreateIndex
CREATE INDEX "transport_settlements_status_idx" ON "transport_settlements"("status");

-- CreateIndex
CREATE INDEX "shipment_pickups_orderId_idx" ON "shipment_pickups"("orderId");

-- CreateIndex
CREATE INDEX "transport_rates_originCityName_destinationCityName_idx" ON "transport_rates"("originCityName", "destinationCityName");

-- AddForeignKey
ALTER TABLE "transport_rate_versions" ADD CONSTRAINT "transport_rate_versions_rateId_fkey" FOREIGN KEY ("rateId") REFERENCES "transport_rates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_incidents" ADD CONSTRAINT "shipment_incidents_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_incidents" ADD CONSTRAINT "shipment_incidents_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_settlements" ADD CONSTRAINT "transport_settlements_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_settlements" ADD CONSTRAINT "transport_settlements_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_settlements" ADD CONSTRAINT "transport_settlements_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "transport_provider_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enforce DB-level safety invariants against negative stock/cargo
DO $$ BEGIN
  ALTER TABLE "product_listings" ADD CONSTRAINT "product_listings_stock_nonnegative" CHECK ("stockQuantity" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "product_listings" ADD CONSTRAINT "product_listings_reserved_nonnegative" CHECK ("reservedQuantity" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "shipments" ADD CONSTRAINT "shipments_weight_nonnegative" CHECK ("totalCargoWeightKg" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "shipments" ADD CONSTRAINT "shipments_volume_nonnegative" CHECK ("totalCargoVolumeM3" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "transport_vehicles" ADD CONSTRAINT "transport_vehicles_payload_positive" CHECK ("payloadCapacityKg" > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

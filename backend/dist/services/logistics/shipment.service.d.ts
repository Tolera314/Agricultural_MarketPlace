import { type Prisma } from '@prisma/client';
import type { ShipmentStatus } from './types.js';
export interface ShipmentActorContext {
    userId: string;
    role: string;
    isAdminOverride?: boolean;
}
export declare const shipmentService: {
    /**
     * Create a new shipment record linked to a confirmed inter-city order (100% idempotent).
     */
    createShipmentFromOrder(orderId: string, externalTx?: Prisma.TransactionClient): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.ShipmentStatus;
        trackingNumber: string;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        originMarketId: string | null;
        destinationMarketId: string | null;
        requiredCategory: import("@prisma/client").$Enums.VehicleCategory;
        requiresColdChain: boolean;
        allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
        totalCargoWeightKg: number;
        totalCargoVolumeM3: number;
        totalTransportCost: Prisma.Decimal;
        scheduledPickupDate: Date | null;
        actualPickupDate: Date | null;
        estimatedArrivalDate: Date | null;
        actualDeliveryDate: Date | null;
        assignedWorkerId: string | null;
        notes: string | null;
    }>;
    /**
     * Assign a verified truck delivery worker to an available shipment (atomic race-safe).
     * Eligibility is determined dynamically from the worker's DeliveryWorkerProfile
     * (vehicleType, vehicleCapacityKg, usableCargoVolumeM3, hasRefrigeration).
     */
    assignShipmentToWorker(shipmentId: string, workerUserId: string, isAdminOverride?: boolean): Promise<{
        worker: {
            id: string;
            phone: string | null;
            fullName: string;
            deliveryProfile: {
                id: string;
                createdAt: Date;
                updatedAt: Date;
                vehiclePlate: string | null;
                userId: string;
                vehicleType: import("@prisma/client").$Enums.VehicleType;
                vehicleCapacityKg: number | null;
                usableCargoVolumeM3: number | null;
                hasRefrigeration: boolean;
                operatingCities: string[];
                availability: import("@prisma/client").$Enums.WorkerAvailability;
                verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                verificationNote: string | null;
                verificationDocuments: Prisma.JsonValue | null;
                lastLatitude: number | null;
                lastLongitude: number | null;
                lastAccuracy: number | null;
                lastLocationAt: Date | null;
                locationConsentGranted: boolean;
                locationConsentAt: Date | null;
                deliveryZoneId: string | null;
                activeJobCount: number;
            } | null;
        } | null;
        events: {
            id: string;
            description: string | null;
            latitude: number | null;
            longitude: number | null;
            status: import("@prisma/client").$Enums.ShipmentStatus;
            shipmentId: string;
            occurredAt: Date;
            actorId: string | null;
            title: string;
        }[];
        pickups: {
            id: string;
            createdAt: Date;
            orderId: string | null;
            status: import("@prisma/client").$Enums.ShipmentPickupStatus;
            pickupAddress: string;
            pickupLatitude: number;
            pickupLongitude: number;
            notes: string | null;
            shipmentId: string;
            farmerId: string;
            pickupSequence: number;
            scheduledTime: Date | null;
            actualArrivalTime: Date | null;
            collectedAt: Date | null;
            collectedQuantityKg: number;
            packageCount: number | null;
            cargoCondition: string;
            photoEvidenceUrl: string | null;
            farmerConfirmed: boolean;
            farmerConfirmedAt: Date | null;
        }[];
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.ShipmentStatus;
        trackingNumber: string;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        originMarketId: string | null;
        destinationMarketId: string | null;
        requiredCategory: import("@prisma/client").$Enums.VehicleCategory;
        requiresColdChain: boolean;
        allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
        totalCargoWeightKg: number;
        totalCargoVolumeM3: number;
        totalTransportCost: Prisma.Decimal;
        scheduledPickupDate: Date | null;
        actualPickupDate: Date | null;
        estimatedArrivalDate: Date | null;
        actualDeliveryDate: Date | null;
        assignedWorkerId: string | null;
        notes: string | null;
    }>;
    /**
     * Unassign/Reject a shipment assignment before dispatch so another verified truck worker can take it.
     */
    rejectOrUnassignShipment(shipmentId: string, actor: ShipmentActorContext, reason: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.ShipmentStatus;
        trackingNumber: string;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        originMarketId: string | null;
        destinationMarketId: string | null;
        requiredCategory: import("@prisma/client").$Enums.VehicleCategory;
        requiresColdChain: boolean;
        allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
        totalCargoWeightKg: number;
        totalCargoVolumeM3: number;
        totalTransportCost: Prisma.Decimal;
        scheduledPickupDate: Date | null;
        actualPickupDate: Date | null;
        estimatedArrivalDate: Date | null;
        actualDeliveryDate: Date | null;
        assignedWorkerId: string | null;
        notes: string | null;
    }>;
    rescheduleShipment(shipmentId: string, adminId: string, data: {
        scheduledPickupDate?: string;
        estimatedArrivalDate?: string;
        reason?: string;
    }): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.ShipmentStatus;
        trackingNumber: string;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        originMarketId: string | null;
        destinationMarketId: string | null;
        requiredCategory: import("@prisma/client").$Enums.VehicleCategory;
        requiresColdChain: boolean;
        allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
        totalCargoWeightKg: number;
        totalCargoVolumeM3: number;
        totalTransportCost: Prisma.Decimal;
        scheduledPickupDate: Date | null;
        actualPickupDate: Date | null;
        estimatedArrivalDate: Date | null;
        actualDeliveryDate: Date | null;
        assignedWorkerId: string | null;
        notes: string | null;
    }>;
    /**
     * Farmer or Assigned Carrier confirms gate collection handover at the farm gate.
     */
    confirmPickupHandover(pickupId: string, data: {
        shipmentId?: string | undefined;
        collectedQuantityKg: number;
        packageCount?: number;
        cargoCondition?: string;
        photoEvidenceUrl?: string;
        notes?: string;
        farmerConfirmed?: boolean;
    }, actor?: ShipmentActorContext): Promise<{
        id: string;
        createdAt: Date;
        orderId: string | null;
        status: import("@prisma/client").$Enums.ShipmentPickupStatus;
        pickupAddress: string;
        pickupLatitude: number;
        pickupLongitude: number;
        notes: string | null;
        shipmentId: string;
        farmerId: string;
        pickupSequence: number;
        scheduledTime: Date | null;
        actualArrivalTime: Date | null;
        collectedAt: Date | null;
        collectedQuantityKg: number;
        packageCount: number | null;
        cargoCondition: string;
        photoEvidenceUrl: string | null;
        farmerConfirmed: boolean;
        farmerConfirmedAt: Date | null;
    }>;
    /**
     * Update shipment transportation milestone (enforces ownership, valid FSM transition, and blocks driver closing DELIVERED).
     */
    updateMilestone(shipmentId: string, newStatus: ShipmentStatus, data: {
        title?: string;
        notes?: string;
        latitude?: number;
        longitude?: number;
        actorId?: string;
    }, actor?: ShipmentActorContext): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.ShipmentStatus;
        trackingNumber: string;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        originMarketId: string | null;
        destinationMarketId: string | null;
        requiredCategory: import("@prisma/client").$Enums.VehicleCategory;
        requiresColdChain: boolean;
        allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
        totalCargoWeightKg: number;
        totalCargoVolumeM3: number;
        totalTransportCost: Prisma.Decimal;
        scheduledPickupDate: Date | null;
        actualPickupDate: Date | null;
        estimatedArrivalDate: Date | null;
        actualDeliveryDate: Date | null;
        assignedWorkerId: string | null;
        notes: string | null;
    }>;
    /**
     * Buyer Delivery Verification using 6-Digit OTP with brute-force lockout, expiry,
     * partial delivery shortage handling, and automatic dispute + settlement hold.
     */
    verifyBuyerDelivery(shipmentOrderId: string, buyerId: string, data: {
        otpCode: string;
        receivedQuantityKg: number;
        cargoCondition?: string;
        buyerNotes?: string;
        photoEvidenceUrl?: string;
        raiseDispute?: boolean;
    }): Promise<{
        id: string;
        buyerNotes: string | null;
        confirmedAt: Date;
        cargoCondition: string;
        photoEvidenceUrl: string | null;
        shipmentOrderId: string;
        dispatchedQuantityKg: number;
        receivedQuantityKg: number;
        shortageQuantityKg: number;
        verifiedWithOtp: boolean;
        hasDispute: boolean;
        disputeId: string | null;
        resolutionStatus: import("@prisma/client").$Enums.DeliveryConfirmationResolutionStatus;
    }>;
    /**
     * Regenerate expired or locked-out 6-digit delivery OTP.
     */
    regenerateDeliveryOtp(orderId: string, actorUserId: string, isAdmin?: boolean): Promise<{
        orderId: string;
        deliveryOtp: string;
        deliveryOtpExpiresAt: Date;
    }>;
    /**
     * Report an operational roadside incident or delay during transit/pickup.
     */
    reportIncident(shipmentId: string, actor: ShipmentActorContext, data: {
        type: string;
        severity?: string;
        title: string;
        description?: string;
        latitude?: number;
        longitude?: number;
        estimatedDelayHours?: number;
        photoEvidenceUrl?: string;
    }): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        description: string | null;
        type: string;
        latitude: number | null;
        longitude: number | null;
        status: import("@prisma/client").$Enums.ShipmentIncidentStatus;
        shipmentId: string;
        photoEvidenceUrl: string | null;
        title: string;
        resolvedAt: Date | null;
        resolvedById: string | null;
        reportedById: string;
        severity: string;
        estimatedDelayHours: number | null;
        resolutionNotes: string | null;
    }>;
    resolveIncident(incidentId: string, adminId: string, data: {
        status?: string;
        resolutionNotes: string;
    }): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        description: string | null;
        type: string;
        latitude: number | null;
        longitude: number | null;
        status: import("@prisma/client").$Enums.ShipmentIncidentStatus;
        shipmentId: string;
        photoEvidenceUrl: string | null;
        title: string;
        resolvedAt: Date | null;
        resolvedById: string | null;
        reportedById: string;
        severity: string;
        estimatedDelayHours: number | null;
        resolutionNotes: string | null;
    }>;
    /**
     * Admin resolves an inter-city delivery shortage/damage dispute and releases or adjusts financial settlement.
     */
    resolveDisputeAndSettlement(disputeId: string, adminId: string, data: {
        decision: "RELEASE_PAYOUT" | "PARTIAL_REFUND" | "FULL_REFUND";
        refundAmount?: number;
        resolutionNotes: string;
    }): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        description: string | null;
        orderId: string;
        status: import("@prisma/client").$Enums.DisputeStatus;
        reason: string;
        resolution: string | null;
        resolvedAt: Date | null;
        raisedById: string;
        resolvedById: string | null;
    }>;
    /**
     * Retrieve shipment details with events, pickups, incidents, and settlements.
     */
    getShipmentDetails(shipmentId: string): Promise<({
        worker: {
            id: string;
            phone: string | null;
            fullName: string;
            deliveryProfile: {
                id: string;
                createdAt: Date;
                updatedAt: Date;
                vehiclePlate: string | null;
                userId: string;
                vehicleType: import("@prisma/client").$Enums.VehicleType;
                vehicleCapacityKg: number | null;
                usableCargoVolumeM3: number | null;
                hasRefrigeration: boolean;
                operatingCities: string[];
                availability: import("@prisma/client").$Enums.WorkerAvailability;
                verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                verificationNote: string | null;
                verificationDocuments: Prisma.JsonValue | null;
                lastLatitude: number | null;
                lastLongitude: number | null;
                lastAccuracy: number | null;
                lastLocationAt: Date | null;
                locationConsentGranted: boolean;
                locationConsentAt: Date | null;
                deliveryZoneId: string | null;
                activeJobCount: number;
            } | null;
        } | null;
        events: {
            id: string;
            description: string | null;
            latitude: number | null;
            longitude: number | null;
            status: import("@prisma/client").$Enums.ShipmentStatus;
            shipmentId: string;
            occurredAt: Date;
            actorId: string | null;
            title: string;
        }[];
        shipmentOrders: ({
            order: {
                items: ({
                    listing: {
                        id: string;
                        createdAt: Date;
                        updatedAt: Date;
                        name: string;
                        description: string | null;
                        categoryId: string;
                        status: import("@prisma/client").$Enums.ListingStatus;
                        pickupLatitude: number;
                        pickupLongitude: number;
                        farmerId: string;
                        farmerProfileId: string;
                        qualityGrade: import("@prisma/client").$Enums.QualityGrade;
                        pricePerUnit: Prisma.Decimal;
                        unit: string;
                        stockQuantity: Prisma.Decimal;
                        minOrderQty: Prisma.Decimal;
                        maxOrderQty: Prisma.Decimal | null;
                        harvestDate: Date | null;
                        productionDate: Date | null;
                        expiryDate: Date | null;
                        intercityEligible: boolean;
                        minBulkOrderQty: Prisma.Decimal | null;
                        reservedQuantity: Prisma.Decimal;
                        cargoVolumePerUnitM3: number | null;
                        handlingRequirement: import("@prisma/client").$Enums.CargoHandlingRequirement;
                    };
                } & {
                    id: string;
                    createdAt: Date;
                    orderId: string;
                    listingId: string;
                    listingSnapshot: Prisma.JsonValue;
                    quantity: Prisma.Decimal;
                    agreedUnitPrice: Prisma.Decimal;
                    subtotal: Prisma.Decimal;
                })[];
                buyer: {
                    id: string;
                    phone: string | null;
                    fullName: string;
                };
                quotationSnapshot: {
                    expiresAt: Date;
                    id: string;
                    createdAt: Date;
                    productSubtotal: Prisma.Decimal;
                    orderId: string;
                    totalTransportCost: Prisma.Decimal;
                    handlingRequirement: import("@prisma/client").$Enums.CargoHandlingRequirement;
                    cargoWeightKg: number;
                    cargoVolumeM3: number;
                    originCity: string;
                    destinationCity: string;
                    distanceKm: number;
                    rateVersionId: string | null;
                    originLat: number | null;
                    originLng: number | null;
                    destinationLat: number | null;
                    destinationLng: number | null;
                    vehicleCategory: import("@prisma/client").$Enums.VehicleCategory;
                    baseFee: Prisma.Decimal;
                    distanceCharge: Prisma.Decimal;
                    weightCharge: Prisma.Decimal;
                    volumeCharge: Prisma.Decimal;
                    multiStopSurcharge: Prisma.Decimal;
                    handlingSurcharge: Prisma.Decimal;
                    commissionAmount: Prisma.Decimal;
                    finalPayableAmount: Prisma.Decimal;
                    breakdown: Prisma.JsonValue | null;
                    pricingPolicyVersion: string;
                } | null;
            } & {
                id: string;
                createdAt: Date;
                updatedAt: Date;
                fulfillmentType: import("@prisma/client").$Enums.FulfillmentType;
                intercityRouteId: string | null;
                productSubtotal: Prisma.Decimal;
                deliveryFee: Prisma.Decimal;
                platformCommission: Prisma.Decimal;
                taxAmount: Prisma.Decimal;
                discountAmount: Prisma.Decimal;
                totalAmount: Prisma.Decimal;
                status: import("@prisma/client").$Enums.OrderStatus;
                buyerId: string;
                farmerId: string | null;
                parentOrderId: string | null;
                isParentOrder: boolean;
                tradeType: import("@prisma/client").$Enums.TradeType;
                deliveryAddress: string;
                deliveryLatitude: number;
                deliveryLongitude: number;
                idempotencyKey: string | null;
                paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
                paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
                buyerNotes: string | null;
                transportFee: Prisma.Decimal;
                loadingFee: Prisma.Decimal;
                logisticsCommission: Prisma.Decimal;
                deliveryOtp: string | null;
                deliveryOtpExpiresAt: Date | null;
                deliveryOtpAttempts: number;
                reservationExpiresAt: Date | null;
                cancellationReason: string | null;
                confirmedAt: Date | null;
                cancelledAt: Date | null;
            };
            deliveryConfirmation: {
                id: string;
                buyerNotes: string | null;
                confirmedAt: Date;
                cargoCondition: string;
                photoEvidenceUrl: string | null;
                shipmentOrderId: string;
                dispatchedQuantityKg: number;
                receivedQuantityKg: number;
                shortageQuantityKg: number;
                verifiedWithOtp: boolean;
                hasDispute: boolean;
                disputeId: string | null;
                resolutionStatus: import("@prisma/client").$Enums.DeliveryConfirmationResolutionStatus;
            } | null;
        } & {
            id: string;
            createdAt: Date;
            orderId: string;
            status: string;
            shipmentId: string;
            allocatedTransportCost: Prisma.Decimal;
            originalTransportCost: Prisma.Decimal | null;
            adjustmentAmount: Prisma.Decimal;
            cargoWeightKg: number;
            cargoVolumeM3: number | null;
            deliverySequence: number;
            consolidationApproved: boolean;
        })[];
        pickups: {
            id: string;
            createdAt: Date;
            orderId: string | null;
            status: import("@prisma/client").$Enums.ShipmentPickupStatus;
            pickupAddress: string;
            pickupLatitude: number;
            pickupLongitude: number;
            notes: string | null;
            shipmentId: string;
            farmerId: string;
            pickupSequence: number;
            scheduledTime: Date | null;
            actualArrivalTime: Date | null;
            collectedAt: Date | null;
            collectedQuantityKg: number;
            packageCount: number | null;
            cargoCondition: string;
            photoEvidenceUrl: string | null;
            farmerConfirmed: boolean;
            farmerConfirmedAt: Date | null;
        }[];
        incidents: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            description: string | null;
            type: string;
            latitude: number | null;
            longitude: number | null;
            status: import("@prisma/client").$Enums.ShipmentIncidentStatus;
            shipmentId: string;
            photoEvidenceUrl: string | null;
            title: string;
            resolvedAt: Date | null;
            resolvedById: string | null;
            reportedById: string;
            severity: string;
            estimatedDelayHours: number | null;
            resolutionNotes: string | null;
        }[];
        settlements: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            platformCommission: Prisma.Decimal;
            orderId: string | null;
            status: import("@prisma/client").$Enums.TransportSettlementStatus;
            notes: string | null;
            shipmentId: string;
            farmerId: string | null;
            adjustmentAmount: Prisma.Decimal;
            workerId: string | null;
            reference: string | null;
            produceAmount: Prisma.Decimal;
            transportAmount: Prisma.Decimal;
            loadingFeeAmount: Prisma.Decimal;
            netCarrierPayout: Prisma.Decimal;
            netFarmerPayout: Prisma.Decimal;
            settledAt: Date | null;
        }[];
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.ShipmentStatus;
        trackingNumber: string;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        originMarketId: string | null;
        destinationMarketId: string | null;
        requiredCategory: import("@prisma/client").$Enums.VehicleCategory;
        requiresColdChain: boolean;
        allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
        totalCargoWeightKg: number;
        totalCargoVolumeM3: number;
        totalTransportCost: Prisma.Decimal;
        scheduledPickupDate: Date | null;
        actualPickupDate: Date | null;
        estimatedArrivalDate: Date | null;
        actualDeliveryDate: Date | null;
        assignedWorkerId: string | null;
        notes: string | null;
    }) | null>;
};
//# sourceMappingURL=shipment.service.d.ts.map
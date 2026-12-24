import { AllocationStrategy } from '@prisma/client';
export interface OrderWeightSlice {
    orderId: string;
    weightKg: number;
    volumeM3?: number;
}
export interface CostAllocationResult {
    totalShipmentCost: number;
    totalWeightKg: number;
    strategy: AllocationStrategy;
    allocations: {
        orderId: string;
        weightKg: number;
        volumeM3: number;
        allocatedCost: number;
        allocationPercentage: number;
    }[];
}
export declare const consolidationService: {
    /**
     * Transport cost allocation with exact penny rounding reconciliation.
     * Supports WEIGHT_PROPORTIONAL (default), VOLUME_PROPORTIONAL, and HYBRID (50/50 weight+volume).
     */
    allocateFreightCost(totalShipmentCost: number, slices: OrderWeightSlice[], strategy?: AllocationStrategy): CostAllocationResult;
    /**
     * Discover confirmed inter-city orders that are waiting for physical dispatch
     * and have not yet been assigned to an active Shipment, grouped by corridor.
     */
    getConsolidationCandidates(filters?: {
        destinationCity?: string;
        originCity?: string;
    }): Promise<{
        orders: {
            id: string;
            buyerId: string;
            buyerName: string;
            originCity: string;
            destinationCity: string;
            status: import("@prisma/client").$Enums.OrderStatus;
            weightKg: number;
            volumeM3: number;
            requiresColdChain: boolean;
            transportFee: number;
            productSubtotal: number;
            farmerNames: string[];
            createdAt: Date;
        }[];
        suggestedCorridors: {
            originCity: string;
            destinationCity: string;
            requiresColdChain: boolean;
            orderCount: number;
            totalWeightKg: number;
            totalVolumeM3: number;
            orderIds: string[];
        }[];
    }>;
    /**
     * Evaluate compatibility of multiple pending orders for consolidated corridor haulage.
     */
    evaluateConsolidation(orderIds: string[], requestedStrategy?: AllocationStrategy): Promise<{
        isEligible: boolean;
        reason: string;
        originCity?: never;
        destinationCity?: never;
        requiresColdChain?: never;
        allocationStrategy?: never;
        requiredVehicleCategory?: never;
        totalWeightKg?: never;
        totalVolumeM3?: never;
        pickupStopsCount?: never;
        consolidatedTotalCost?: never;
        separateShipmentsTotalCost?: never;
        estimatedSavings?: never;
        allocation?: never;
    } | {
        isEligible: boolean;
        reason: string;
        originCity: string;
        destinationCity: string;
        requiresColdChain: boolean;
        allocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
        requiredVehicleCategory: import("./types.js").VehicleCategory;
        totalWeightKg: number;
        totalVolumeM3: number;
        pickupStopsCount: number;
        consolidatedTotalCost: number;
        separateShipmentsTotalCost: number;
        estimatedSavings: number;
        allocation: CostAllocationResult;
    }>;
    /**
     * Create a single consolidated freight shipment from multiple confirmed orders.
     */
    createConsolidatedShipment(orderIds: string[], adminId?: string, requestedStrategy?: AllocationStrategy): Promise<{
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
        totalTransportCost: import("@prisma/client-runtime-utils").Decimal;
        scheduledPickupDate: Date | null;
        actualPickupDate: Date | null;
        estimatedArrivalDate: Date | null;
        actualDeliveryDate: Date | null;
        assignedWorkerId: string | null;
        notes: string | null;
    }>;
};
//# sourceMappingURL=consolidation.service.d.ts.map
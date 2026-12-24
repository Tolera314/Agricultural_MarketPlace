import type { ITransportPricingStrategy, QuotationContext, TransportQuotationBreakdown, VehicleCategory } from './types.js';
/**
 * Generate a cryptographically signed quotation token to prevent client-side freight tampering.
 */
export declare function signQuotationToken(payload: {
    originCity: string;
    destCity: string;
    totalCost: number;
    expiresAt: string;
    rateVersionId?: string | undefined;
}): string;
/**
 * Timing-safe verification of quotation token integrity and expiration.
 */
export declare function verifyQuotationToken(token: string): {
    isValid: boolean;
    isExpired: boolean;
    originCity?: string;
    destCity?: string;
    totalCost?: number;
    expiresAt?: string;
    rateVersionId?: string;
};
/**
 * Active V1: Fixed-Price Transportation Pricing Strategy.
 * Resolves exact corridor rates first, then distance band default rules,
 * computes deterministic charges using active LogisticsPolicy commission and expiration windows.
 */
export declare class FixedPriceTransportStrategy implements ITransportPricingStrategy {
    calculateQuotation(ctx: QuotationContext): Promise<TransportQuotationBreakdown>;
}
/**
 * V2 Competitive Bidding Transport Strategy (Isolated architectural stub for V2 release).
 * Inactive in V1: throws if invoked so V1 remains strictly admin fixed-price governed.
 */
export declare class CompetitiveBiddingTransportStrategy implements ITransportPricingStrategy {
    calculateQuotation(_ctx: QuotationContext): Promise<TransportQuotationBreakdown>;
}
export declare function calculateTransportQuotation(ctx: QuotationContext): Promise<TransportQuotationBreakdown>;
export interface UpsertTransportRateInput {
    name: string;
    description?: string | null;
    originCityId?: string | null;
    destinationCityId?: string | null;
    originCityName?: string | null;
    destinationCityName?: string | null;
    minDistanceKm?: number;
    maxDistanceKm?: number | null;
    vehicleCategory: VehicleCategory;
    basePickupFee: number;
    ratePerKm: number;
    ratePerKg?: number;
    ratePerM3?: number;
    additionalPickupFee?: number;
    loadingUnloadingFee?: number;
    coldChainMultiplier?: number;
    effectiveFrom?: string | Date;
    effectiveTo?: string | Date | null;
    isActive?: boolean;
    changeReason?: string;
}
export declare const rateGovernanceService: {
    createRate(adminId: string, input: UpsertTransportRateInput): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        isActive: boolean;
        effectiveFrom: Date;
        effectiveTo: Date | null;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        vehicleCategory: import("@prisma/client").$Enums.VehicleCategory;
        pricingPolicyVersion: string;
        version: number;
        minDistanceKm: number;
        maxDistanceKm: number | null;
        basePickupFee: import("@prisma/client-runtime-utils").Decimal;
        ratePerKm: import("@prisma/client-runtime-utils").Decimal;
        ratePerKg: import("@prisma/client-runtime-utils").Decimal;
        ratePerM3: import("@prisma/client-runtime-utils").Decimal;
        additionalPickupFee: import("@prisma/client-runtime-utils").Decimal;
        loadingUnloadingFee: import("@prisma/client-runtime-utils").Decimal;
        coldChainMultiplier: number;
    }>;
    updateRate(adminId: string, rateId: string, input: Partial<UpsertTransportRateInput>): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        isActive: boolean;
        effectiveFrom: Date;
        effectiveTo: Date | null;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        vehicleCategory: import("@prisma/client").$Enums.VehicleCategory;
        pricingPolicyVersion: string;
        version: number;
        minDistanceKm: number;
        maxDistanceKm: number | null;
        basePickupFee: import("@prisma/client-runtime-utils").Decimal;
        ratePerKm: import("@prisma/client-runtime-utils").Decimal;
        ratePerKg: import("@prisma/client-runtime-utils").Decimal;
        ratePerM3: import("@prisma/client-runtime-utils").Decimal;
        additionalPickupFee: import("@prisma/client-runtime-utils").Decimal;
        loadingUnloadingFee: import("@prisma/client-runtime-utils").Decimal;
        coldChainMultiplier: number;
    }>;
    listRatesWithVersions(includeInactive?: boolean): Promise<({
        versions: {
            id: string;
            createdAt: Date;
            version: number;
            rateId: string;
            snapshot: import("@prisma/client/runtime/client").JsonValue;
            changedById: string | null;
            changeReason: string | null;
        }[];
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        isActive: boolean;
        effectiveFrom: Date;
        effectiveTo: Date | null;
        originCityId: string | null;
        destinationCityId: string | null;
        originCityName: string | null;
        destinationCityName: string | null;
        vehicleCategory: import("@prisma/client").$Enums.VehicleCategory;
        pricingPolicyVersion: string;
        version: number;
        minDistanceKm: number;
        maxDistanceKm: number | null;
        basePickupFee: import("@prisma/client-runtime-utils").Decimal;
        ratePerKm: import("@prisma/client-runtime-utils").Decimal;
        ratePerKg: import("@prisma/client-runtime-utils").Decimal;
        ratePerM3: import("@prisma/client-runtime-utils").Decimal;
        additionalPickupFee: import("@prisma/client-runtime-utils").Decimal;
        loadingUnloadingFee: import("@prisma/client-runtime-utils").Decimal;
        coldChainMultiplier: number;
    })[]>;
};
//# sourceMappingURL=pricing.service.d.ts.map
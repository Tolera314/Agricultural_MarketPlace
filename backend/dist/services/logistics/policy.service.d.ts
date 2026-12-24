import { AllocationStrategy } from '@prisma/client';
export interface LogisticsPolicyConfig {
    id: string;
    name: string;
    intercityDistanceThresholdKm: number;
    adminApprovalWeightThresholdKg: number;
    adminApprovalOrderValueThreshold: number;
    platformLogisticsCommissionPct: number;
    quotationExpiryMinutes: number;
    reservationExpiryMinutes: number;
    otpMaxAttempts: number;
    defaultAllocationStrategy: AllocationStrategy;
    enableConsolidatedIntercity: boolean;
}
export declare const DEFAULT_LOGISTICS_POLICY: LogisticsPolicyConfig;
/**
 * Single canonical Haversine great-circle distance calculation (km).
 */
export declare function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number;
export declare function invalidatePolicyAndCitiesCache(): void;
export declare function getActiveLogisticsPolicy(): Promise<LogisticsPolicyConfig>;
export declare function updateLogisticsPolicy(adminId: string, input: Partial<{
    intercityDistanceThresholdKm: number;
    adminApprovalWeightThresholdKg: number;
    adminApprovalOrderValueThreshold: number;
    platformLogisticsCommissionPct: number;
    quotationExpiryMinutes: number;
    reservationExpiryMinutes: number;
    otpMaxAttempts: number;
    defaultAllocationStrategy: AllocationStrategy;
    enableConsolidatedIntercity: boolean;
}>): Promise<{
    id: string;
    updatedById: string | null;
    createdAt: Date;
    updatedAt: Date;
    name: string;
    isActive: boolean;
    intercityDistanceThresholdKm: number;
    adminApprovalWeightThresholdKg: number;
    adminApprovalOrderValueThreshold: import("@prisma/client-runtime-utils").Decimal;
    platformLogisticsCommissionPct: number;
    quotationExpiryMinutes: number;
    reservationExpiryMinutes: number;
    otpMaxAttempts: number;
    defaultAllocationStrategy: import("@prisma/client").$Enums.AllocationStrategy;
    enableConsolidatedIntercity: boolean;
}>;
export declare function resolveCityByCoordinatesOrName(params: {
    cityName?: string | null | undefined;
    latitude?: number | null | undefined;
    longitude?: number | null | undefined;
}): Promise<{
    cityId: string | null;
    cityName: string;
    latitude: number;
    longitude: number;
}>;
//# sourceMappingURL=policy.service.d.ts.map
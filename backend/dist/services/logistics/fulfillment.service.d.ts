import type { FulfillmentEvaluationParams, FulfillmentDecision, VehicleCategory, CargoHandlingRequirement } from './types.js';
/** Canonical great-circle distance wrapper */
export declare function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number;
/** Get highway road distance estimate with arterial winding factor fallback */
export declare function getEstimatedRoadDistance(originCity: string, destCity: string, straightLineKm: number): number;
/** Determine the required vehicle category based on cargo mass, volume, and cold chain */
export declare function selectVehicleCategory(weightKg: number, volumeM3?: number, handling?: CargoHandlingRequirement): {
    category: VehicleCategory;
    requiresColdChain: boolean;
};
/**
 * Centralized Fulfillment Classification & Eligibility Engine.
 * Evaluates distance, city boundary, admin policy thresholds, product eligibility,
 * bulk minimum order qty, cargo limits, and route status.
 */
export declare function evaluateFulfillmentEligibility(params: FulfillmentEvaluationParams): Promise<FulfillmentDecision>;
//# sourceMappingURL=fulfillment.service.d.ts.map
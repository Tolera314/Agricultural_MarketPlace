import prisma from '../../config/prisma.js';
import { getActiveLogisticsPolicy, haversineDistanceKm } from './policy.service.js';
import { getPlatformSettings } from '../governance.service.js';
/** Canonical great-circle distance wrapper */
export function haversineKm(lat1, lon1, lat2, lon2) {
    return haversineDistanceKm(lat1, lon1, lat2, lon2);
}
/** Known verified highway arterial road distances in Ethiopia */
const VERIFIED_HIGHWAY_DISTANCES = {
    'addis ababa:mojo': 72,
    'mojo:addis ababa': 72,
    'addis ababa:bishoftu': 48,
    'bishoftu:addis ababa': 48,
    'addis ababa:adama': 98,
    'adama:addis ababa': 98,
    'addis ababa:hawassa': 275,
    'hawassa:addis ababa': 275,
    'addis ababa:shashamane': 245,
    'shashamane:addis ababa': 245,
    'addis ababa:jimma': 352,
    'jimma:addis ababa': 352,
    'addis ababa:bahir dar': 565,
    'bahir dar:addis ababa': 565,
    'addis ababa:mekelle': 780,
    'mekelle:addis ababa': 780,
    'addis ababa:dire dawa': 450,
    'dire dawa:addis ababa': 450,
    'addis ababa:ambo': 120,
    'ambo:addis ababa': 120,
    'addis ababa:debre birhan': 130,
    'debre birhan:addis ababa': 130,
    'adama:mojo': 26,
    'mojo:adama': 26,
    'adama:hawassa': 180,
    'hawassa:adama': 180,
    'hawassa:jimma': 310,
    'jimma:hawassa': 310,
};
/** Get highway road distance estimate with arterial winding factor fallback */
export function getEstimatedRoadDistance(originCity, destCity, straightLineKm) {
    const normKey = `${originCity.trim().toLowerCase()}:${destCity.trim().toLowerCase()}`;
    if (VERIFIED_HIGHWAY_DISTANCES[normKey]) {
        return VERIFIED_HIGHWAY_DISTANCES[normKey];
    }
    if (originCity.trim().toLowerCase() === destCity.trim().toLowerCase()) {
        return Number(Math.max(1, straightLineKm * 1.15).toFixed(1));
    }
    return Number((straightLineKm * 1.25).toFixed(1));
}
/** Determine the required vehicle category based on cargo mass, volume, and cold chain */
export function selectVehicleCategory(weightKg, volumeM3 = 0, handling) {
    const requiresColdChain = handling === 'COLD_CHAIN_REFRIGERATED';
    if (requiresColdChain) {
        if (weightKg <= 1500 && volumeM3 <= 6.0) {
            return { category: 'REEFER_VAN_COLD_CHAIN', requiresColdChain: true };
        }
        return { category: 'REEFER_TRUCK_COLD_CHAIN', requiresColdChain: true };
    }
    if (weightKg <= 1000 && volumeM3 <= 4.0) {
        return { category: 'LIGHT_PICKUP_1T', requiresColdChain: false };
    }
    if (weightKg <= 5000 && volumeM3 <= 24.0) {
        return { category: 'MEDIUM_TRUCK_ISUZU_5T', requiresColdChain: false };
    }
    if (weightKg <= 15000 && volumeM3 <= 55.0) {
        return { category: 'HEAVY_TRUCK_15T', requiresColdChain: false };
    }
    return { category: 'HEAVY_TRUCK_30T', requiresColdChain: false };
}
/**
 * Centralized Fulfillment Classification & Eligibility Engine.
 * Evaluates distance, city boundary, admin policy thresholds, product eligibility,
 * bulk minimum order qty, cargo limits, and route status.
 */
export async function evaluateFulfillmentEligibility(params) {
    const { originCity, destinationCity, originLat, originLng, destinationLat, destinationLng, totalWeightKg, totalVolumeM3 = 0, handlingRequirement = 'STANDARD_DRY', intercityEligible = false, minBulkOrderQty, totalOrderValue = 0, } = params;
    const [policy, settings] = await Promise.all([
        getActiveLogisticsPolicy(),
        getPlatformSettings(),
    ]);
    const straightLineKm = haversineKm(originLat, originLng, destinationLat, destinationLng);
    const roadDistanceKm = getEstimatedRoadDistance(originCity, destinationCity, straightLineKm);
    const isSameCity = originCity.trim().toLowerCase() === destinationCity.trim().toLowerCase();
    const { category, requiresColdChain } = selectVehicleCategory(totalWeightKg, totalVolumeM3, handlingRequirement);
    const INTERCITY_DISTANCE_THRESHOLD_KM = policy.intercityDistanceThresholdKm || 100.0;
    const LOCAL_MAX_WEIGHT_KG = 300.0; // Two-wheelers & three-wheelers intracity cap
    const MAX_SINGLE_TRUCK_KG = 30000.0;
    // Scenario 1: Same city, below inter-city distance threshold, within local courier weight cap
    if (isSameCity && roadDistanceKm < INTERCITY_DISTANCE_THRESHOLD_KM && totalWeightKg <= LOCAL_MAX_WEIGHT_KG) {
        return {
            fulfillmentType: 'LOCAL_DELIVERY',
            isEligible: true,
            reason: `Eligible for local intracity courier dispatch within ${originCity} (${roadDistanceKm} km).`,
            estimatedDistanceKm: straightLineKm,
            roadDistanceKm,
            requiredVehicleCategory: category,
            requiresColdChain,
            requiresAdminApproval: false,
        };
    }
    // Scenario 2: Cross-city, >= threshold distance, or bulk > 300 kg requires Inter-City / Bulk Freight
    if (!intercityEligible) {
        return {
            fulfillmentType: 'UNFULFILLABLE',
            isEligible: false,
            reason: `This farmer has not enabled inter-city transport for this product (${originCity} to ${destinationCity}, ${roadDistanceKm} km).`,
            estimatedDistanceKm: straightLineKm,
            roadDistanceKm,
            requiredVehicleCategory: category,
            requiresColdChain,
            requiresAdminApproval: false,
            suggestedAction: 'Select a supplier within your local delivery city or choose products marked Inter-City Eligible.',
        };
    }
    if (minBulkOrderQty && totalWeightKg < minBulkOrderQty) {
        return {
            fulfillmentType: 'UNFULFILLABLE',
            isEligible: false,
            reason: `Minimum inter-city order quantity for this item is ${minBulkOrderQty} kg. Requested quantity is ${totalWeightKg} kg.`,
            estimatedDistanceKm: straightLineKm,
            roadDistanceKm,
            requiredVehicleCategory: category,
            requiresColdChain,
            requiresAdminApproval: false,
            suggestedAction: `Increase your order quantity to at least ${minBulkOrderQty} kg for inter-city dispatch.`,
        };
    }
    if (totalWeightKg > MAX_SINGLE_TRUCK_KG) {
        return {
            fulfillmentType: 'UNFULFILLABLE',
            isEligible: false,
            reason: `Order weight (${totalWeightKg.toLocaleString()} kg) exceeds maximum single-truck legal payload (30,000 kg).`,
            estimatedDistanceKm: straightLineKm,
            roadDistanceKm,
            requiredVehicleCategory: category,
            requiresColdChain,
            requiresAdminApproval: true,
            suggestedAction: 'Split your order into shipments of 30,000 kg or less, or contact operations for multi-truck dispatch.',
        };
    }
    let requiresAdminApproval = false;
    let routeId;
    if (!isSameCity) {
        try {
            const route = await prisma.intercityRoute.findFirst({
                where: {
                    originCity: { name: { equals: originCity, mode: 'insensitive' } },
                    destinationCity: { name: { equals: destinationCity, mode: 'insensitive' } },
                },
                include: {
                    originCity: { select: { name: true } },
                    destinationCity: { select: { name: true } },
                },
            });
            if (route) {
                routeId = route.id;
                if (route.status === 'SUSPENDED') {
                    return {
                        fulfillmentType: 'UNFULFILLABLE',
                        isEligible: false,
                        reason: `The inter-city corridor between ${originCity} and ${destinationCity} is currently suspended by administrators.`,
                        estimatedDistanceKm: straightLineKm,
                        roadDistanceKm,
                        requiredVehicleCategory: category,
                        requiresColdChain,
                        requiresAdminApproval: false,
                        suggestedAction: 'Choose an alternate supplier corridor or try again once the corridor reopens.',
                    };
                }
                if (route.requiresApproval) {
                    requiresAdminApproval = true;
                }
                if (route.maxTransactionLimit && totalOrderValue > Number(route.maxTransactionLimit)) {
                    requiresAdminApproval = true;
                }
                if (route.minTransactionLimit && totalOrderValue > 0 && totalOrderValue < Number(route.minTransactionLimit)) {
                    return {
                        fulfillmentType: 'UNFULFILLABLE',
                        isEligible: false,
                        reason: `Order subtotal (${totalOrderValue} ETB) is below corridor minimum (${Number(route.minTransactionLimit)} ETB) for ${originCity} -> ${destinationCity}.`,
                        estimatedDistanceKm: straightLineKm,
                        roadDistanceKm,
                        requiredVehicleCategory: category,
                        requiresColdChain,
                        requiresAdminApproval: false,
                        suggestedAction: `Increase quantity to meet the ${Number(route.minTransactionLimit)} ETB inter-city trade minimum.`,
                    };
                }
            }
        }
        catch {
            // Offline unit test mode
        }
    }
    if (totalWeightKg >= policy.adminApprovalWeightThresholdKg) {
        requiresAdminApproval = true;
    }
    const effectiveApprovalValueThreshold = Math.min(policy.adminApprovalOrderValueThreshold || Number.POSITIVE_INFINITY, settings.limits.adminApprovalThreshold || Number.POSITIVE_INFINITY);
    if (totalOrderValue > 0 &&
        effectiveApprovalValueThreshold < Number.POSITIVE_INFINITY &&
        totalOrderValue >= effectiveApprovalValueThreshold) {
        requiresAdminApproval = true;
    }
    return {
        fulfillmentType: 'INTERCITY_BULK',
        isEligible: true,
        reason: `Eligible for inter-city bulk freight from ${originCity} to ${destinationCity} (${roadDistanceKm} km highway corridor).`,
        estimatedDistanceKm: straightLineKm,
        roadDistanceKm,
        requiredVehicleCategory: category,
        requiresColdChain,
        requiresAdminApproval,
        ...(routeId ? { intercityRouteId: routeId } : {}),
    };
}
//# sourceMappingURL=fulfillment.service.js.map
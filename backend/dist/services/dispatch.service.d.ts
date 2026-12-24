import type { VehicleType, TradeType } from '@prisma/client';
/** Haversine distance in km between two lat/lon pairs */
export declare function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number;
export interface DispatchCandidate {
    workerId: string;
    fullName: string;
    phone: string;
    distanceKm: number;
    vehicleType: VehicleType;
    vehicleCapacityKg: number;
    locationAgeSeconds?: number | null;
    isLocationRecent: boolean;
    lastLocationAt?: Date | null;
}
export interface DispatchOptions {
    broadcastRadiusKm?: number;
    expirySeconds?: number;
    allowStaleLocations?: boolean;
    maxLocationAgeSeconds?: number;
    expandRadius?: boolean;
}
export interface DispatchResult {
    jobId: string;
    orderId: string;
    tradeType: TradeType;
    eligibleWorkerCount: number;
    offersCreatedCount: number;
    candidates: DispatchCandidate[];
}
/**
 * Dispatch Engine: Identifies eligible delivery workers and broadcasts time-limited offers.
 *
 * Enforces business rules:
 * 1. Order status must be ready for delivery (CONFIRMED or PREPARING).
 * 2. Cross-city (INTERCITY): validates approved route and administrative approval.
 * 3. Worker eligibility:
 *    - verificationStatus === 'VERIFIED'
 *    - availability === 'ONLINE'
 *    - activeJobCount < maxActiveJobs (default 3)
 *    - vehicleCapacityKg >= order total weight
 *    - Location within broadcast radius (default 25km) and fresh (<= WORKER_LOCATION_MAX_AGE_SECONDS).
 */
export declare function dispatchOrder(orderId: string, options?: DispatchOptions): Promise<DispatchResult>;
export interface CorridorStop {
    stopSequence: number;
    stopType: 'PICKUP' | 'DROPOFF';
    orderId: string;
    jobId: string;
    orderNumber: string;
    address: string;
    latitude: number;
    longitude: number;
    cargoWeightKg: number;
    contactName?: string | undefined;
    contactPhone?: string | undefined;
    instructions?: string | undefined;
}
export interface CorridorBatch {
    corridorId: string;
    corridorName: string;
    originRegion: string;
    destinationZone: string;
    jobIds: string[];
    jobs: {
        id: string;
        orderId: string;
        orderNumber: string;
        pickupAddress: string;
        dropoffAddress: string;
        cargoWeightKg: number;
        deliveryFee: number;
        farmerName: string;
        buyerName: string;
    }[];
    totalCargoWeightKg: number;
    totalStops: number;
    stops: CorridorStop[];
    estimatedTotalDistanceKm: number;
    distanceSavedKm: number;
    carbonReductionKg: number;
    basePayout: number;
    corridorBonus: number;
    combinedCourierPayout: number;
}
/**
 * Evaluates pending broadcasting jobs and identifies optimal multi-stop corridor batches.
 * Groups nearby smallholder farm pickups in the same agricultural valley/woreda
 * that are bound for destinations within the same urban drop-off sector.
 */
export declare function getAvailableCorridorBatches(workerId: string): Promise<CorridorBatch[]>;
/**
 * Concurrency-safe atomic transaction to accept an entire Corridor Batch.
 * Assigns all associated jobs to the worker, withdraws competing offers,
 * and sets active status with route sequence.
 */
export declare function acceptCorridorBatch(workerId: string, jobIds: string[]): Promise<{
    success: boolean;
    message: string;
    assignedJobCount: number;
    jobIds: string[];
}>;
//# sourceMappingURL=dispatch.service.d.ts.map
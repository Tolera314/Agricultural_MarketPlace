import { type LocationFreshness } from './location.service.js';
export interface Coordinates {
    latitude: number;
    longitude: number;
}
export interface NearbyFarmerResult {
    farmerId: string;
    farmerProfileId: string;
    fullName: string;
    farmName: string | null;
    farmLocation: string | null;
    farmLatitude: number;
    farmLongitude: number;
    isVerified: boolean;
    ratingAverage: number | null;
    activeProductCount: number;
    market: {
        id: string;
        name: string;
    } | null;
    straightLineDistanceKm: number;
    distanceUnit: 'km';
    distanceType: 'STRAIGHT_LINE';
}
export interface NearbyWorkerResult {
    userId: string;
    profileId: string;
    fullName: string;
    phone: string | null;
    vehicleType: string;
    vehicleCapacityKg: number | null;
    availability: string;
    latitude: number;
    longitude: number;
    accuracy: number | null;
    lastLocationAt: Date | null;
    operatingCities: string[];
    straightLineDistanceKm: number;
    distanceUnit: 'km';
    distanceType: 'STRAIGHT_LINE';
    freshness: LocationFreshness;
}
export declare function assertValidCoordinatePair(lat: unknown, lng: unknown, label?: string): Coordinates;
export declare function clampRadiusKm(requestedKm?: number | null): number;
export declare class GeospatialService {
    /**
     * Computes spheroidal surface distance (ST_Distance on geography SRID 4326) when PostGIS is enabled,
     * returning strictly labeled straight-line distance in kilometers and meters.
     */
    calculateStraightLineDistance(origin: Coordinates, destination: Coordinates): Promise<{
        distanceMeters: number;
        distanceKm: number;
        distanceUnit: "km";
        distanceType: "STRAIGHT_LINE";
        method: string;
    }>;
    /**
     * Finds nearby active farmers using PostGIS ST_DWithin + GiST index on farmer_profiles.farmLocation.
     * Sorted by proximity ascending. Cached briefly in Redis for fast marketplace browsing.
     */
    findNearbyFarmers(params: {
        latitude: number;
        longitude: number;
        radiusKm?: number | undefined;
        limit?: number | undefined;
        verifiedOnly?: boolean | undefined;
        bypassCache?: boolean | undefined;
        bypassMaxRadiusClamp?: boolean | undefined;
    }): Promise<{
        center: Coordinates;
        radiusKm: number;
        maxAllowedRadiusKm: number;
        farmers: NearbyFarmerResult[];
    }>;
    /**
     * Finds available & eligible delivery workers near a pickup point using PostGIS ST_DWithin,
     * automatically excluding stale/offline/unconsented/unverified workers.
     */
    findNearbyAvailableWorkers(params: {
        latitude: number;
        longitude: number;
        radiusKm?: number | undefined;
        maxAgeSeconds?: number | undefined;
        requiredCapacityKg?: number | undefined;
        excludeWorkerIds?: string[] | undefined;
        includeUnavailable?: boolean | undefined;
        maxActiveJobCount?: number | undefined;
        limit?: number | undefined;
    }): Promise<{
        center: Coordinates;
        radiusKm: number;
        workers: NearbyWorkerResult[];
    }>;
    /**
     * Expands search radius across configured tiers (e.g., 5km -> 10km -> 20km -> 35km)
     * until eligible workers are found.
     */
    findEligibleWorkersWithExpansion(params: {
        latitude: number;
        longitude: number;
        initialRadiusKm?: number | undefined;
        radiiStepsKm?: number[] | undefined;
        maxAgeSeconds?: number | undefined;
        requiredCapacityKg?: number | undefined;
        excludeWorkerIds?: string[] | undefined;
        maxActiveJobCount?: number | undefined;
        limit?: number | undefined;
    }): Promise<{
        workers: NearbyWorkerResult[];
        matchedRadiusKm: number;
        attemptedRadiiKm: number[];
        expanded: boolean;
    }>;
    /**
     * Admin-only operational nearby user lookup over live UserLocation coordinates.
     */
    findNearbyUsersForAdmin(params: {
        latitude: number;
        longitude: number;
        radiusKm?: number | undefined;
        role?: string | undefined;
        includeStale?: boolean | undefined;
        limit?: number | undefined;
    }): Promise<{
        center: Coordinates;
        radiusKm: number;
        users: {
            userId: string;
            fullName: string;
            role: string;
            latitude: number;
            longitude: number;
            accuracy: number | null;
            recordedAt: Date;
            source: string;
            straightLineDistanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            freshness: LocationFreshness;
        }[];
    }>;
    /**
     * Calculates pairwise straight-line distances across Farmer, Customer, and Delivery Worker.
     */
    calculateEntityDistances(params: {
        farmerId?: string | undefined;
        workerId?: string | undefined;
        customerCoords?: Coordinates | undefined;
    }): Promise<{
        farmerCoords: Coordinates | null;
        workerCoords: (Coordinates & {
            freshness: LocationFreshness;
        }) | null;
        customerCoords: Coordinates | null;
        farmerToCustomer: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
        workerToFarmer: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
        workerToCustomer: {
            distanceMeters: number;
            distanceKm: number;
            distanceUnit: "km";
            distanceType: "STRAIGHT_LINE";
            method: string;
        } | null;
    }>;
}
export declare const geospatialService: GeospatialService;
export default geospatialService;
//# sourceMappingURL=geospatial.service.d.ts.map
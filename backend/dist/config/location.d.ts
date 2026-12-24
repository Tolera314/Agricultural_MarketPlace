/**
 * Centralized Geolocation, Proximity & Live Tracking Configuration
 * Reads from existing environment variables with validated safe defaults.
 * Avoids hardcoding business radii, accuracy gates, or TTLs across services.
 */
export interface LocationConfig {
    featureEnabled: boolean;
    postgisEnabled: boolean;
    defaultCountryCode: string;
    srid: number;
    updateIntervalMs: number;
    minMovementMeters: number;
    historyMinMovementMeters: number;
    dbPersistMinIntervalMs: number;
    maxAccuracyMeters: number;
    discoveryMaxAccuracyMeters: number;
    staleThresholdSeconds: number;
    maxLocationAgeSeconds: number;
    workerMaxAgeSeconds: number;
    historyRetentionDays: number;
    defaultSearchRadiusKm: number;
    maxSearchRadiusKm: number;
    workerSearchRadiiKm: number[];
    maxReasonableSpeedKmh: number;
    routeCacheTtlSeconds: number;
    nearbyCacheTtlSeconds: number;
}
export declare function getLocationConfig(): LocationConfig;
export declare const ROUTING_CONFIG: {
    readonly provider: "osrm" | "openrouteservice" | "none";
    readonly apiUrl: string;
    readonly apiKey: string;
    readonly timeoutMs: number;
};
//# sourceMappingURL=location.d.ts.map
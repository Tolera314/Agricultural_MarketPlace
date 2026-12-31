/**
 * Centralized Geolocation, Proximity & Live Tracking Configuration
 * Reads from existing environment variables with validated safe defaults.
 * Avoids hardcoding business radii, accuracy gates, or TTLs across services.
 */

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  return raw.trim().toLowerCase() === 'true';
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePositiveFloat(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseRadiusSteps(raw: string | undefined, fallback: number[]): number[] {
  if (!raw || !raw.trim()) return fallback;
  const parsed = raw
    .split(',')
    .map((v) => Number.parseFloat(v.trim()))
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  return parsed.length > 0 ? Array.from(new Set(parsed)) : fallback;
}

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
  coarseDiscoveryMaxAccuracyMeters: number;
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

export function getLocationConfig(): LocationConfig {
  const workerMaxAge = parsePositiveInt(process.env.WORKER_LOCATION_MAX_AGE_SECONDS, 300);
  const staleThreshold = parsePositiveInt(process.env.LOCATION_STALE_THRESHOLD_SECONDS, 60);
  const maxAge = parsePositiveInt(process.env.LOCATION_MAX_AGE_SECONDS, workerMaxAge);
  const maxSearchRadiusKm = parsePositiveFloat(
    process.env.LOCATION_MAX_SEARCH_RADIUS_KM ?? process.env.FARMER_SEARCH_RADIUS_KM,
    20
  );
  const defaultSearchRadiusKm = Math.min(
    maxSearchRadiusKm,
    parsePositiveFloat(process.env.LOCATION_DEFAULT_SEARCH_RADIUS_KM, 5)
  );

  return {
    featureEnabled: parseBoolean(process.env.LOCATION_FEATURE_ENABLED, true),
    postgisEnabled: parseBoolean(process.env.POSTGIS_ENABLED, true),
    defaultCountryCode: (process.env.DEFAULT_COUNTRY_CODE || 'ET').trim().toUpperCase(),
    srid: parsePositiveInt(process.env.LOCATION_SRID, 4326),
    updateIntervalMs: parsePositiveInt(process.env.LOCATION_UPDATE_INTERVAL_MS, 5000),
    minMovementMeters: parsePositiveFloat(process.env.LOCATION_MIN_MOVEMENT_METERS, 15),
    historyMinMovementMeters: parsePositiveFloat(process.env.LOCATION_HISTORY_MIN_MOVEMENT_METERS, 25),
    dbPersistMinIntervalMs: parsePositiveInt(process.env.LOCATION_DB_PERSIST_MIN_INTERVAL_MS, 10000),
    maxAccuracyMeters: parsePositiveFloat(process.env.LOCATION_MAX_ACCURACY_METERS, 100),
    discoveryMaxAccuracyMeters: parsePositiveFloat(process.env.LOCATION_DISCOVERY_MAX_ACCURACY_METERS, 2500),
    coarseDiscoveryMaxAccuracyMeters: parsePositiveFloat(
      process.env.LOCATION_COARSE_DISCOVERY_MAX_ACCURACY_METERS,
      150000
    ),
    staleThresholdSeconds: staleThreshold,
    maxLocationAgeSeconds: maxAge,
    workerMaxAgeSeconds: workerMaxAge,
    historyRetentionDays: parsePositiveInt(process.env.LOCATION_HISTORY_RETENTION_DAYS, 30),
    defaultSearchRadiusKm,
    maxSearchRadiusKm,
    workerSearchRadiiKm: parseRadiusSteps(process.env.WORKER_SEARCH_RADII_KM, [5, 10, 20, 35]),
    maxReasonableSpeedKmh: parsePositiveFloat(process.env.LOCATION_MAX_SPEED_KMH, 160),
    routeCacheTtlSeconds: parsePositiveInt(process.env.ROUTING_CACHE_TTL_SECONDS, 300),
    nearbyCacheTtlSeconds: parsePositiveInt(process.env.LOCATION_NEARBY_CACHE_TTL_SECONDS, 20),
  };
}

export const ROUTING_CONFIG = {
  get provider(): 'osrm' | 'openrouteservice' | 'none' {
    const raw = (process.env.ROUTING_PROVIDER || 'osrm').trim().toLowerCase();
    if (raw === 'openrouteservice' || raw === 'ors') return 'openrouteservice';
    if (raw === 'none' || raw === 'disabled') return 'none';
    return 'osrm';
  },
  get apiUrl(): string {
    return (process.env.ROUTING_API_URL || '').trim().replace(/\/+$/, '');
  },
  get apiKey(): string {
    return (process.env.ROUTING_API_KEY || '').trim();
  },
  get timeoutMs(): number {
    return parsePositiveInt(process.env.ROUTING_TIMEOUT_MS, 4500);
  },
};

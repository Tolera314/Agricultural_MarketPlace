import { Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import { getLocationConfig } from '../config/location.js';
import { cacheService } from '../config/redis.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';
import {
  computeFreshness,
  haversineMeters,
  locationService,
  type LocationFreshness,
} from './location.service.js';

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
  market: { id: string; name: string } | null;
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

export function assertValidCoordinatePair(lat: unknown, lng: unknown, label = 'coordinates'): Coordinates {
  const numLat = typeof lat === 'string' ? Number(lat) : lat;
  const numLng = typeof lng === 'string' ? Number(lng) : lng;
  if (
    typeof numLat !== 'number' ||
    typeof numLng !== 'number' ||
    !Number.isFinite(numLat) ||
    !Number.isFinite(numLng)
  ) {
    throw new ValidationError(`Invalid ${label}: latitude and longitude must be numbers.`, 'latitude', undefined, 'INVALID_COORDINATES');
  }
  if (numLat < -90 || numLat > 90) {
    throw new ValidationError(`Invalid ${label}: latitude must be between -90 and 90.`, 'latitude', undefined, 'LATITUDE_OUT_OF_RANGE');
  }
  if (numLng < -180 || numLng > 180) {
    throw new ValidationError(`Invalid ${label}: longitude must be between -180 and 180.`, 'longitude', undefined, 'LONGITUDE_OUT_OF_RANGE');
  }
  if (numLat === 0 && numLng === 0) {
    throw new ValidationError(`Invalid ${label}: (0, 0) is not a valid physical coordinate.`, 'latitude', undefined, 'INVALID_COORDINATES');
  }
  return { latitude: numLat, longitude: numLng };
}

export function clampRadiusKm(requestedKm?: number | null): number {
  const cfg = getLocationConfig();
  if (requestedKm === undefined || requestedKm === null || !Number.isFinite(requestedKm) || requestedKm <= 0) {
    return cfg.defaultSearchRadiusKm;
  }
  return Math.min(cfg.maxSearchRadiusKm, Math.max(0.2, Number(requestedKm)));
}

export class GeospatialService {
  /**
   * Computes spheroidal surface distance (ST_Distance on geography SRID 4326) when PostGIS is enabled,
   * returning strictly labeled straight-line distance in kilometers and meters.
   */
  public async calculateStraightLineDistance(origin: Coordinates, destination: Coordinates) {
    const o = assertValidCoordinatePair(origin.latitude, origin.longitude, 'origin');
    const d = assertValidCoordinatePair(destination.latitude, destination.longitude, 'destination');
    const cfg = getLocationConfig();

    let distanceMeters: number;
    if (cfg.postgisEnabled) {
      const rows = await prisma.$queryRaw<Array<{ meters: number }>>(Prisma.sql`
        SELECT ST_Distance(
          ST_SetSRID(ST_MakePoint(${o.longitude}, ${o.latitude}), 4326)::geography,
          ST_SetSRID(ST_MakePoint(${d.longitude}, ${d.latitude}), 4326)::geography
        ) AS meters
      `);
      distanceMeters = Number(rows[0]?.meters ?? haversineMeters(o.latitude, o.longitude, d.latitude, d.longitude));
    } else {
      distanceMeters = haversineMeters(o.latitude, o.longitude, d.latitude, d.longitude);
    }

    return {
      distanceMeters: Number(distanceMeters.toFixed(1)),
      distanceKm: Number((distanceMeters / 1000).toFixed(2)),
      distanceUnit: 'km' as const,
      distanceType: 'STRAIGHT_LINE' as const,
      method: cfg.postgisEnabled ? 'POSTGIS_GEOGRAPHY' : 'HAVERSINE_FALLBACK',
    };
  }

  /**
   * Finds nearby active farmers using PostGIS ST_DWithin + GiST index on farmer_profiles.farmLocation.
   * Sorted by proximity ascending. Cached briefly in Redis for fast marketplace browsing.
   */
  public async findNearbyFarmers(params: {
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
  }> {
    const center = assertValidCoordinatePair(params.latitude, params.longitude, 'search center');
    const cfg = getLocationConfig();
    const radiusKm =
      params.bypassMaxRadiusClamp &&
      typeof params.radiusKm === 'number' &&
      Number.isFinite(params.radiusKm) &&
      params.radiusKm > 0
        ? Number(params.radiusKm)
        : clampRadiusKm(params.radiusKm);
    const radiusMeters = radiusKm * 1000;
    const limit = Math.min(200, Math.max(1, Number(params.limit) || 30));
    const verifiedOnly = Boolean(params.verifiedOnly);

    const cacheKey = `geo:farmers:${center.latitude.toFixed(3)}:${center.longitude.toFixed(3)}:${radiusKm}:${limit}:${verifiedOnly}`;
    if (!params.bypassCache) {
      const cached = await cacheService.get<NearbyFarmerResult[]>(cacheKey);
      if (cached) {
        return {
          center,
          radiusKm,
          maxAllowedRadiusKm: cfg.maxSearchRadiusKm,
          farmers: cached,
        };
      }
    }

    let farmers: NearbyFarmerResult[] = [];

    if (cfg.postgisEnabled) {
      const verifiedClause = verifiedOnly
        ? Prisma.sql`AND fp."verificationStatus" = 'VERIFIED'`
        : Prisma.empty;

      const rows = await prisma.$queryRaw<
        Array<{
          farmerId: string;
          farmerProfileId: string;
          fullName: string;
          farmName: string | null;
          region: string | null;
          woreda: string | null;
          farmLatitude: number;
          farmLongitude: number;
          verificationStatus: string;
          marketId: string | null;
          marketName: string | null;
          activeProductCount: bigint | number;
          distanceMeters: number;
        }>
      >(Prisma.sql`
        SELECT
          u.id AS "farmerId",
          fp.id AS "farmerProfileId",
          u."fullName",
          fp."farmName",
          fp.region,
          fp.woreda,
          fp."farmLatitude",
          fp."farmLongitude",
          fp."verificationStatus",
          m.id AS "marketId",
          m.name AS "marketName",
          COUNT(pl.id) FILTER (WHERE pl.status = 'ACTIVE' AND pl."stockQuantity" > 0) AS "activeProductCount",
          ST_Distance(
            COALESCE(fp."farmLocation", safe_geog_point(fp."farmLatitude", fp."farmLongitude")),
            ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography
          ) AS "distanceMeters"
        FROM "farmer_profiles" fp
        INNER JOIN "users" u ON u.id = fp."userId"
        LEFT JOIN "markets" m ON m.id = fp."marketId"
        LEFT JOIN "product_listings" pl ON pl."farmerId" = u.id
        WHERE u."isActive" = true
          AND u.role = 'FARMER'
          ${verifiedClause}
          AND (
            (fp."farmLocation" IS NOT NULL AND ST_DWithin(
              fp."farmLocation",
              ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography,
              ${radiusMeters}
            ))
            OR (
              fp."farmLocation" IS NULL AND ST_DWithin(
                safe_geog_point(fp."farmLatitude", fp."farmLongitude"),
                ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography,
                ${radiusMeters}
              )
            )
          )
        GROUP BY u.id, fp.id, m.id
        ORDER BY "distanceMeters" ASC
        LIMIT ${limit}
      `);

      farmers = rows.map((r: any) => ({
        farmerId: r.farmerId,
        farmerProfileId: r.farmerProfileId,
        fullName: r.fullName,
        farmName: r.farmName,
        farmLocation: [r.region, r.woreda].filter(Boolean).join(', ') || null,
        farmLatitude: Number(r.farmLatitude),
        farmLongitude: Number(r.farmLongitude),
        isVerified: r.verificationStatus === 'VERIFIED',
        ratingAverage: null,
        activeProductCount: Number(r.activeProductCount || 0),
        market: r.marketId ? { id: r.marketId, name: r.marketName } : null,
        straightLineDistanceKm: Number((Number(r.distanceMeters) / 1000).toFixed(2)),
        distanceUnit: 'km',
        distanceType: 'STRAIGHT_LINE',
      }));
    } else {
      const profiles = await prisma.farmerProfile.findMany({
        where: {
          ...(verifiedOnly ? { verificationStatus: 'VERIFIED' } : {}),
          user: { isActive: true, role: 'FARMER' },
        },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              _count: { select: { productListings: true } },
            },
          },
          market: { select: { id: true, name: true } },
        },
      });

      farmers = profiles
        .map((fp) => {
          const distMeters = haversineMeters(
            center.latitude,
            center.longitude,
            fp.farmLatitude,
            fp.farmLongitude
          );
          return {
            farmerId: fp.user.id,
            farmerProfileId: fp.id,
            fullName: fp.user.fullName,
            farmName: fp.farmName,
            farmLocation: [fp.region, fp.woreda].filter(Boolean).join(', ') || null,
            farmLatitude: fp.farmLatitude,
            farmLongitude: fp.farmLongitude,
            isVerified: fp.verificationStatus === 'VERIFIED',
            ratingAverage: null,
            activeProductCount: fp.user._count.productListings,
            market: fp.market,
            straightLineDistanceKm: Number((distMeters / 1000).toFixed(2)),
            distanceUnit: 'km' as const,
            distanceType: 'STRAIGHT_LINE' as const,
            _distMeters: distMeters,
          };
        })
        .filter((f) => f._distMeters <= radiusMeters)
        .sort((a, b) => a._distMeters - b._distMeters)
        .slice(0, limit)
        .map(({ _distMeters, ...rest }) => rest);
    }

    if (!params.bypassCache) {
      await cacheService.set(cacheKey, farmers, cfg.nearbyCacheTtlSeconds);
    }
    return {
      center,
      radiusKm,
      maxAllowedRadiusKm: cfg.maxSearchRadiusKm,
      farmers,
    };
  }

  /**
   * Finds available & eligible delivery workers near a pickup point using PostGIS ST_DWithin,
   * automatically excluding stale/offline/unconsented/unverified workers.
   */
  public async findNearbyAvailableWorkers(params: {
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
  }> {
    const center = assertValidCoordinatePair(params.latitude, params.longitude, 'pickup center');
    const cfg = getLocationConfig();
    const radiusKm = params.radiusKm && params.radiusKm > 0 ? Number(params.radiusKm) : cfg.defaultSearchRadiusKm;
    const radiusMeters = radiusKm * 1000;
    const maxAgeSeconds = params.maxAgeSeconds ?? cfg.workerMaxAgeSeconds;
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
    const excludeIds = (params.excludeWorkerIds || []).filter(Boolean);

    let workers: NearbyWorkerResult[] = [];

    if (cfg.postgisEnabled) {
      const availabilityClause = params.includeUnavailable
        ? Prisma.empty
        : Prisma.sql`
            AND dwp.availability = 'ONLINE'
            AND (dwp."locationConsentGranted" = true OR dwp."lastLocationAt" IS NOT NULL)
            AND COALESCE(ul."isSharing", true) = true
            AND COALESCE(ul."recordedAt", dwp."lastLocationAt") >= NOW() - make_interval(secs => ${maxAgeSeconds})
          `;

      const activeJobsClause =
        params.maxActiveJobCount !== undefined
          ? Prisma.sql`AND dwp."activeJobCount" < ${Number(params.maxActiveJobCount)}`
          : Prisma.empty;

      const capacityClause =
        params.requiredCapacityKg && params.requiredCapacityKg > 0
          ? Prisma.sql`AND COALESCE(dwp."vehicleCapacityKg", 0) >= ${Number(params.requiredCapacityKg)}`
          : Prisma.empty;

      const excludeClause =
        excludeIds.length > 0
          ? Prisma.sql`AND u.id NOT IN (${Prisma.join(excludeIds)})`
          : Prisma.empty;

      const rows = await prisma.$queryRaw<
        Array<{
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
          operatingCities: string[] | null;
          distanceMeters: number;
        }>
      >(Prisma.sql`
        SELECT
          u.id AS "userId",
          dwp.id AS "profileId",
          u."fullName",
          u.phone,
          dwp."vehicleType"::text AS "vehicleType",
          dwp."vehicleCapacityKg",
          dwp.availability::text AS "availability",
          COALESCE(ul.latitude, dwp."lastLatitude") AS latitude,
          COALESCE(ul.longitude, dwp."lastLongitude") AS longitude,
          COALESCE(ul.accuracy, dwp."lastAccuracy") AS accuracy,
          COALESCE(ul."recordedAt", dwp."lastLocationAt") AS "lastLocationAt",
          dwp."operatingCities",
          ST_Distance(
            COALESCE(ul.location, dwp."lastLocation", safe_geog_point(COALESCE(ul.latitude, dwp."lastLatitude"), COALESCE(ul.longitude, dwp."lastLongitude"))),
            ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography
          ) AS "distanceMeters"
        FROM "delivery_worker_profiles" dwp
        INNER JOIN "users" u ON u.id = dwp."userId"
        LEFT JOIN "user_locations" ul ON ul."userId" = dwp."userId"
        WHERE u."isActive" = true
          AND u.role = 'DELIVERY_WORKER'
          AND dwp."verificationStatus" = 'VERIFIED'
          AND COALESCE(ul.latitude, dwp."lastLatitude") IS NOT NULL
          AND COALESCE(ul.longitude, dwp."lastLongitude") IS NOT NULL
          ${availabilityClause}
          ${activeJobsClause}
          ${capacityClause}
          ${excludeClause}
          AND (
            (ul.location IS NOT NULL AND ST_DWithin(
              ul.location,
              ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography,
              ${radiusMeters}
            ))
            OR (
              ul.location IS NULL AND dwp."lastLocation" IS NOT NULL AND ST_DWithin(
                dwp."lastLocation",
                ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography,
                ${radiusMeters}
              )
            )
            OR (
              ul.location IS NULL AND dwp."lastLocation" IS NULL AND ST_DWithin(
                safe_geog_point(COALESCE(ul.latitude, dwp."lastLatitude"), COALESCE(ul.longitude, dwp."lastLongitude")),
                ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography,
                ${radiusMeters}
              )
            )
          )
        ORDER BY "distanceMeters" ASC
        LIMIT ${limit}
      `);

      workers = rows.map((r) => {
        const recordedAt = r.lastLocationAt ? new Date(r.lastLocationAt) : null;
        return {
          userId: r.userId,
          profileId: r.profileId,
          fullName: r.fullName,
          phone: r.phone,
          vehicleType: r.vehicleType,
          vehicleCapacityKg: r.vehicleCapacityKg !== null ? Number(r.vehicleCapacityKg) : null,
          availability: r.availability,
          latitude: Number(r.latitude),
          longitude: Number(r.longitude),
          accuracy: r.accuracy !== null ? Number(r.accuracy) : null,
          lastLocationAt: recordedAt,
          operatingCities: Array.isArray(r.operatingCities) ? r.operatingCities : [],
          straightLineDistanceKm: Number((Number(r.distanceMeters) / 1000).toFixed(2)),
          distanceUnit: 'km',
          distanceType: 'STRAIGHT_LINE',
          freshness: computeFreshness(recordedAt, true),
        };
      });
    } else {
      const candidates = await prisma.deliveryWorkerProfile.findMany({
        where: {
          verificationStatus: 'VERIFIED',
          ...(params.includeUnavailable ? {} : { availability: 'ONLINE', locationConsentGranted: true }),
          lastLatitude: { not: null },
          lastLongitude: { not: null },
          user: { isActive: true, role: 'DELIVERY_WORKER', ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}) },
          ...(params.requiredCapacityKg ? { vehicleCapacityKg: { gte: params.requiredCapacityKg } } : {}),
        },
        include: { user: { select: { id: true, fullName: true, phone: true } } },
      });

      const cutoff = Date.now() - maxAgeSeconds * 1000;
      workers = candidates
        .filter((w) => params.includeUnavailable || (w.lastLocationAt && w.lastLocationAt.getTime() >= cutoff))
        .map((w) => {
          const distMeters = haversineMeters(center.latitude, center.longitude, w.lastLatitude!, w.lastLongitude!);
          return {
            userId: w.userId,
            profileId: w.id,
            fullName: w.user.fullName,
            phone: w.user.phone,
            vehicleType: w.vehicleType,
            vehicleCapacityKg: w.vehicleCapacityKg,
            availability: w.availability,
            latitude: w.lastLatitude!,
            longitude: w.lastLongitude!,
            accuracy: w.lastAccuracy,
            lastLocationAt: w.lastLocationAt,
            operatingCities: w.operatingCities,
            straightLineDistanceKm: Number((distMeters / 1000).toFixed(2)),
            distanceUnit: 'km' as const,
            distanceType: 'STRAIGHT_LINE' as const,
            freshness: computeFreshness(w.lastLocationAt, true),
            _distMeters: distMeters,
          };
        })
        .filter((w) => w._distMeters <= radiusMeters)
        .sort((a, b) => a._distMeters - b._distMeters)
        .slice(0, limit)
        .map(({ _distMeters, ...rest }) => rest);
    }

    return {
      center,
      radiusKm,
      workers,
    };
  }

  /**
   * Expands search radius across configured tiers (e.g., 5km -> 10km -> 20km -> 35km)
   * until eligible workers are found.
   */
  public async findEligibleWorkersWithExpansion(params: {
    latitude: number;
    longitude: number;
    initialRadiusKm?: number | undefined;
    radiiStepsKm?: number[] | undefined;
    maxAgeSeconds?: number | undefined;
    requiredCapacityKg?: number | undefined;
    excludeWorkerIds?: string[] | undefined;
    maxActiveJobCount?: number | undefined;
    limit?: number | undefined;
  }) {
    const cfg = getLocationConfig();
    const baseSteps = params.radiiStepsKm?.length ? params.radiiStepsKm : cfg.workerSearchRadiiKm;
    const steps = params.initialRadiusKm
      ? Array.from(new Set([params.initialRadiusKm, ...baseSteps.filter((r) => r >= params.initialRadiusKm!)])).sort((a, b) => a - b)
      : baseSteps;

    const attemptedRadiiKm: number[] = [];
    for (const rKm of steps) {
      attemptedRadiiKm.push(rKm);
      const res = await this.findNearbyAvailableWorkers({
        latitude: params.latitude,
        longitude: params.longitude,
        radiusKm: rKm,
        maxAgeSeconds: params.maxAgeSeconds,
        requiredCapacityKg: params.requiredCapacityKg,
        excludeWorkerIds: params.excludeWorkerIds,
        maxActiveJobCount: params.maxActiveJobCount,
        limit: params.limit,
      });
      if (res.workers.length > 0) {
        return {
          workers: res.workers,
          matchedRadiusKm: rKm,
          attemptedRadiiKm,
          expanded: attemptedRadiiKm.length > 1,
        };
      }
    }

    return {
      workers: [] as NearbyWorkerResult[],
      matchedRadiusKm: steps[steps.length - 1] ?? cfg.defaultSearchRadiusKm,
      attemptedRadiiKm,
      expanded: attemptedRadiiKm.length > 1,
    };
  }

  /**
   * Admin-only operational nearby user lookup over live UserLocation coordinates.
   */
  public async findNearbyUsersForAdmin(params: {
    latitude: number;
    longitude: number;
    radiusKm?: number | undefined;
    role?: string | undefined;
    includeStale?: boolean | undefined;
    limit?: number | undefined;
  }) {
    const center = assertValidCoordinatePair(params.latitude, params.longitude, 'search center');
    const cfg = getLocationConfig();
    const radiusKm = clampRadiusKm(params.radiusKm);
    const radiusMeters = radiusKm * 1000;
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));

    const roleClause =
      params.role && params.role !== 'ALL'
        ? Prisma.sql`AND u.role::text = ${params.role}`
        : Prisma.empty;
    const staleClause = params.includeStale
      ? Prisma.empty
      : Prisma.sql`AND ul."recordedAt" >= NOW() - make_interval(secs => ${cfg.maxLocationAgeSeconds})`;

    const rows = await prisma.$queryRaw<
      Array<{
        userId: string;
        fullName: string;
        role: string;
        latitude: number;
        longitude: number;
        accuracy: number | null;
        recordedAt: Date;
        source: string;
        distanceMeters: number;
      }>
    >(Prisma.sql`
      SELECT
        u.id AS "userId",
        u."fullName",
        u.role::text AS role,
        ul.latitude,
        ul.longitude,
        ul.accuracy,
        ul."recordedAt",
        ul.source,
        ST_Distance(
          COALESCE(ul.location, safe_geog_point(ul.latitude, ul.longitude)),
          ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography
        ) AS "distanceMeters"
      FROM "user_locations" ul
      INNER JOIN "users" u ON u.id = ul."userId"
      WHERE u."isActive" = true
        AND ul."isSharing" = true
        AND ul."consentGranted" = true
        ${roleClause}
        ${staleClause}
        AND (
          (ul.location IS NOT NULL AND ST_DWithin(
            ul.location,
            ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography,
            ${radiusMeters}
          ))
          OR (
            ul.location IS NULL AND ST_DWithin(
              safe_geog_point(ul.latitude, ul.longitude),
              ST_SetSRID(ST_MakePoint(${center.longitude}, ${center.latitude}), 4326)::geography,
              ${radiusMeters}
            )
          )
        )
      ORDER BY "distanceMeters" ASC
      LIMIT ${limit}
    `);

    return {
      center,
      radiusKm,
      users: rows.map((r) => ({
        userId: r.userId,
        fullName: r.fullName,
        role: r.role,
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        accuracy: r.accuracy !== null ? Number(r.accuracy) : null,
        recordedAt: r.recordedAt,
        source: r.source,
        straightLineDistanceKm: Number((Number(r.distanceMeters) / 1000).toFixed(2)),
        distanceUnit: 'km' as const,
        distanceType: 'STRAIGHT_LINE' as const,
        freshness: computeFreshness(r.recordedAt, true),
      })),
    };
  }

  /**
   * Calculates pairwise straight-line distances across Farmer, Customer, and Delivery Worker.
   */
  public async calculateEntityDistances(params: {
    farmerId?: string | undefined;
    workerId?: string | undefined;
    customerCoords?: Coordinates | undefined;
  }) {
    let farmerCoords: Coordinates | null = null;
    let workerCoords: (Coordinates & { freshness: LocationFreshness }) | null = null;

    if (params.farmerId) {
      const fp = await prisma.farmerProfile.findUnique({
        where: { userId: params.farmerId },
        select: { farmLatitude: true, farmLongitude: true },
      });
      if (!fp) throw new NotFoundError('farmer profile', 'FARMER_NOT_FOUND');
      if (fp.farmLatitude !== null && fp.farmLongitude !== null) {
        farmerCoords = { latitude: fp.farmLatitude, longitude: fp.farmLongitude };
      }
    }

    if (params.workerId) {
      const state = await locationService.getLatestUserLocation(params.workerId, 'DELIVERY_WORKER');
      if (state.latestLocation) {
        workerCoords = {
          latitude: state.latestLocation.latitude,
          longitude: state.latestLocation.longitude,
          freshness: computeFreshness(state.latestLocation.capturedAt, state.latestLocation.isSharing),
        };
      }
    }

    const [farmerToCustomer, workerToFarmer, workerToCustomer] = await Promise.all([
      farmerCoords && params.customerCoords
        ? this.calculateStraightLineDistance(farmerCoords, params.customerCoords)
        : Promise.resolve(null),
      workerCoords && farmerCoords
        ? this.calculateStraightLineDistance(workerCoords, farmerCoords)
        : Promise.resolve(null),
      workerCoords && params.customerCoords
        ? this.calculateStraightLineDistance(workerCoords, params.customerCoords)
        : Promise.resolve(null),
    ]);

    return {
      farmerCoords,
      workerCoords,
      customerCoords: params.customerCoords || null,
      farmerToCustomer,
      workerToFarmer,
      workerToCustomer,
    };
  }
}

export const geospatialService = new GeospatialService();
export default geospatialService;

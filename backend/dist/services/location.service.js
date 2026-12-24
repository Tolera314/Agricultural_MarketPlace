import { AuditAction, DeliveryStatus, ShipmentStatus } from '@prisma/client';
import prisma from '../config/prisma.js';
import { getLocationConfig } from '../config/location.js';
import { cacheService } from '../config/redis.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError, } from '../utils/errors.js';
export const ACTIVE_DELIVERY_JOB_STATUSES = [
    DeliveryStatus.ASSIGNED,
    DeliveryStatus.HEADING_TO_PICKUP,
    DeliveryStatus.PICKED_UP,
    DeliveryStatus.EN_ROUTE,
];
export const ACTIVE_SHIPMENT_STATUSES = [
    ShipmentStatus.SCHEDULED,
    ShipmentStatus.PICKUP_IN_PROGRESS,
    ShipmentStatus.LOADING,
    ShipmentStatus.READY_FOR_DISPATCH,
    ShipmentStatus.IN_TRANSIT,
    ShipmentStatus.ARRIVED,
    ShipmentStatus.UNLOADING,
];
const EARTH_RADIUS_METERS = 6_371_000;
export function haversineMeters(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_METERS * c;
}
export function haversineKm(lat1, lon1, lat2, lon2) {
    return Number((haversineMeters(lat1, lon1, lat2, lon2) / 1000).toFixed(3));
}
export function computeFreshness(recordedAt, isSharing = true) {
    const config = getLocationConfig();
    if (!recordedAt || !isSharing) {
        return {
            locationAgeSeconds: null,
            isStale: true,
            isLocationRecent: false,
            staleThresholdSeconds: config.staleThresholdSeconds,
            maxAgeSecondsThreshold: config.maxLocationAgeSeconds,
            stalenessStatus: 'OUTDATED',
            freshness: 'UNAVAILABLE',
        };
    }
    const ts = typeof recordedAt === 'string' ? new Date(recordedAt).getTime() : recordedAt.getTime();
    if (!Number.isFinite(ts)) {
        return computeFreshness(null, false);
    }
    const ageSeconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    const isStale = ageSeconds > config.staleThresholdSeconds;
    const isLocationRecent = ageSeconds <= config.maxLocationAgeSeconds;
    const freshness = ageSeconds <= 15 ? 'LIVE' : !isStale ? 'RECENT' : 'STALE';
    return {
        locationAgeSeconds: ageSeconds,
        isStale,
        isLocationRecent,
        staleThresholdSeconds: config.staleThresholdSeconds,
        maxAgeSecondsThreshold: config.maxLocationAgeSeconds,
        stalenessStatus: isLocationRecent ? 'RECENT' : 'OUTDATED',
        freshness,
    };
}
export function validateLocationInput(raw, options = {}) {
    const config = getLocationConfig();
    const requireConsent = options.requireExplicitConsent ?? false;
    const consentGranted = raw.consentGranted === undefined ? true : Boolean(raw.consentGranted === true);
    if (requireConsent && raw.consentGranted !== true) {
        throw new ValidationError('Location sharing requires explicit user consent.', 'consentGranted', undefined, 'CONSENT_REQUIRED');
    }
    const lat = typeof raw.latitude === 'string' ? Number(raw.latitude) : raw.latitude;
    const lon = typeof raw.longitude === 'string' ? Number(raw.longitude) : raw.longitude;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new ValidationError('Latitude and longitude must be valid floating point numbers.', 'latitude', undefined, 'INVALID_COORDINATES');
    }
    if (lat < -90 || lat > 90) {
        throw new ValidationError('Latitude must be between -90 and 90 degrees.', 'latitude', undefined, 'LATITUDE_OUT_OF_RANGE');
    }
    if (lon < -180 || lon > 180) {
        throw new ValidationError('Longitude must be between -180 and 180 degrees.', 'longitude', undefined, 'LONGITUDE_OUT_OF_RANGE');
    }
    if (lat === 0 && lon === 0) {
        throw new ValidationError('Zero coordinates (0, 0) are not a valid physical location.', 'latitude', undefined, 'INVALID_COORDINATES');
    }
    let accuracy = null;
    if (raw.accuracy !== undefined && raw.accuracy !== null) {
        const numAcc = typeof raw.accuracy === 'string' ? Number(raw.accuracy) : raw.accuracy;
        if (typeof numAcc !== 'number' || !Number.isFinite(numAcc) || numAcc < 0) {
            throw new ValidationError('Reported accuracy must be a non-negative number representing meters.', 'accuracy', undefined, 'INVALID_ACCURACY');
        }
        accuracy = numAcc;
    }
    const source = typeof raw.source === 'string' && raw.source.trim()
        ? raw.source.trim().toUpperCase().slice(0, 40)
        : 'BROWSER_GPS';
    const isManualPin = source === 'MAP_PIN' || source === 'REGISTERED_UPDATE';
    const enforceStrictAccuracy = Boolean(raw.strictAccuracy) ||
        source === 'WORKER_TRACKING' ||
        Boolean(raw.deliveryJobId) ||
        Boolean(raw.shipmentId);
    let isLowAccuracy = false;
    if (accuracy !== null && !isManualPin) {
        if (accuracy > config.discoveryMaxAccuracyMeters) {
            throw new ValidationError(`GPS accuracy (${Math.round(accuracy)}m) exceeds maximum acceptable limit (${config.discoveryMaxAccuracyMeters}m). Please retry with clearer GPS signal.`, 'accuracy', undefined, 'ACCURACY_TOO_LOW');
        }
        if (accuracy > config.maxAccuracyMeters) {
            if (enforceStrictAccuracy) {
                throw new ValidationError(`GPS signal accuracy (${Math.round(accuracy)}m) exceeds the ${config.maxAccuracyMeters}m live-tracking limit.`, 'accuracy', undefined, 'ACCURACY_TOO_LOW');
            }
            isLowAccuracy = true;
        }
    }
    let altitude = null;
    if (raw.altitude !== undefined && raw.altitude !== null) {
        const numAlt = typeof raw.altitude === 'string' ? Number(raw.altitude) : raw.altitude;
        if (typeof numAlt === 'number' && Number.isFinite(numAlt)) {
            altitude = numAlt;
        }
    }
    let heading = null;
    if (raw.heading !== undefined && raw.heading !== null) {
        const numHead = typeof raw.heading === 'string' ? Number(raw.heading) : raw.heading;
        if (typeof numHead !== 'number' || !Number.isFinite(numHead) || numHead < 0 || numHead > 360) {
            throw new ValidationError('Heading must be between 0 and 360 degrees.', 'heading', undefined, 'INVALID_HEADING');
        }
        heading = numHead;
    }
    let speed = null;
    if (raw.speed !== undefined && raw.speed !== null) {
        const numSpeed = typeof raw.speed === 'string' ? Number(raw.speed) : raw.speed;
        if (typeof numSpeed !== 'number' || !Number.isFinite(numSpeed) || numSpeed < 0) {
            throw new ValidationError('Speed must be a non-negative number (m/s).', 'speed', undefined, 'INVALID_SPEED');
        }
        speed = numSpeed;
    }
    const rawTs = raw.recordedAt ?? raw.capturedAt;
    let recordedAt = new Date();
    if (rawTs !== undefined && rawTs !== null) {
        const parsed = new Date(rawTs);
        if (Number.isNaN(parsed.getTime())) {
            throw new ValidationError('Invalid location timestamp format.', 'recordedAt', undefined, 'INVALID_TIMESTAMP');
        }
        const diffSeconds = (Date.now() - parsed.getTime()) / 1000;
        if (diffSeconds < -60) {
            throw new ValidationError('Location timestamp cannot be in the future.', 'recordedAt', undefined, 'FUTURE_TIMESTAMP');
        }
        if (!raw.isOfflineReplay && !isManualPin && diffSeconds > config.maxLocationAgeSeconds) {
            throw new ValidationError(`GPS fix is too old (${Math.round(diffSeconds)}s > ${config.maxLocationAgeSeconds}s). Please capture a fresh fix.`, 'recordedAt', undefined, 'LOCATION_TOO_OLD');
        }
        recordedAt = parsed;
    }
    const consentPurpose = typeof raw.consentPurpose === 'string' && raw.consentPurpose.trim()
        ? raw.consentPurpose.trim().slice(0, 64)
        : options.role === 'DELIVERY_WORKER'
            ? 'DELIVERY_DISPATCH'
            : 'MARKETPLACE_DISCOVERY';
    return {
        latitude: lat,
        longitude: lon,
        accuracy,
        altitude,
        heading,
        speed,
        recordedAt,
        source,
        consentGranted,
        consentPurpose,
        isLowAccuracy,
    };
}
export function getLatestLocationCacheKey(userId) {
    return `geo:user:latest:${userId}`;
}
export function getLastBreadcrumbCacheKey(scopeKey) {
    return `geo:breadcrumb:last:${scopeKey}`;
}
async function resolveActiveDeliveryTarget(userId, role, requestedJobId, requestedShipmentId) {
    // Explicit deliveryJobId must belong to this worker and be active
    if (requestedJobId) {
        const job = await prisma.deliveryJob.findUnique({
            where: { id: requestedJobId },
            select: { id: true, assignedWorker: true, status: true },
        });
        if (!job) {
            throw new NotFoundError('delivery job', 'DELIVERY_NOT_FOUND');
        }
        if (job.assignedWorker !== userId) {
            throw new ForbiddenError('You are not assigned to this delivery.', 'DELIVERY_NOT_ASSIGNED');
        }
        if (!ACTIVE_DELIVERY_JOB_STATUSES.includes(job.status)) {
            throw new BusinessRuleError(`Tracking is inactive because delivery status is ${job.status}.`, 'TRACKING_INACTIVE');
        }
        return { deliveryJobIds: [job.id], shipmentIds: [] };
    }
    if (requestedShipmentId) {
        const shipment = await prisma.shipment.findUnique({
            where: { id: requestedShipmentId },
            select: { id: true, assignedWorkerId: true, status: true },
        });
        if (!shipment) {
            throw new NotFoundError('shipment', 'SHIPMENT_NOT_FOUND');
        }
        if (shipment.assignedWorkerId !== userId) {
            throw new ForbiddenError('You are not assigned to this shipment.', 'SHIPMENT_NOT_ASSIGNED');
        }
        if (!ACTIVE_SHIPMENT_STATUSES.includes(shipment.status)) {
            throw new BusinessRuleError(`Tracking is inactive because shipment status is ${shipment.status}.`, 'TRACKING_INACTIVE');
        }
        return { deliveryJobIds: [], shipmentIds: [shipment.id] };
    }
    if (role !== 'DELIVERY_WORKER') {
        return { deliveryJobIds: [], shipmentIds: [] };
    }
    const [activeJobs, activeShipments] = await Promise.all([
        prisma.deliveryJob.findMany({
            where: { assignedWorker: userId, status: { in: [...ACTIVE_DELIVERY_JOB_STATUSES] } },
            select: { id: true },
        }),
        prisma.shipment.findMany({
            where: { assignedWorkerId: userId, status: { in: [...ACTIVE_SHIPMENT_STATUSES] } },
            select: { id: true },
        }),
    ]);
    return {
        deliveryJobIds: activeJobs.map((j) => j.id),
        shipmentIds: activeShipments.map((s) => s.id),
    };
}
export class LocationService {
    /**
     * Central ingestion path for GPS/location updates across REST, Socket.IO, and worker lifecycle hooks.
     * Implements Redis-first caching, movement/interval DB write throttling, teleport anomaly detection,
     * worker profile sync, and delivery-scoped breadcrumb persistence.
     */
    async updateLiveLocation(userId, role, raw, options = {}) {
        const config = getLocationConfig();
        if (!config.featureEnabled) {
            throw new BusinessRuleError('Location service is currently disabled by configuration.', 'LOCATION_DISABLED', undefined, 503);
        }
        const validated = validateLocationInput(raw, {
            requireExplicitConsent: Boolean(options.requireExplicitConsent),
            role,
        });
        const cacheKey = getLatestLocationCacheKey(userId);
        const previousCached = await cacheService.get(cacheKey);
        let previous = previousCached;
        if (!previous) {
            const existingRow = await prisma.userLocation.findUnique({ where: { userId } });
            if (existingRow) {
                previous = {
                    userId,
                    latitude: existingRow.latitude,
                    longitude: existingRow.longitude,
                    accuracy: existingRow.accuracy,
                    altitude: existingRow.altitude,
                    heading: existingRow.heading,
                    speed: existingRow.speed,
                    source: existingRow.source,
                    isSharing: existingRow.isSharing,
                    consentGranted: existingRow.consentGranted,
                    recordedAt: existingRow.recordedAt.toISOString(),
                    updatedAt: existingRow.updatedAt.toISOString(),
                };
            }
        }
        // Check suspicious jump / teleportation against recent previous point
        let suspiciousMovement = false;
        let impliedSpeedKmh = null;
        if (previous && !raw.isOfflineReplay && validated.source !== 'MAP_PIN') {
            const prevTs = new Date(previous.recordedAt).getTime();
            const deltaSeconds = (validated.recordedAt.getTime() - prevTs) / 1000;
            const movedMeters = haversineMeters(previous.latitude, previous.longitude, validated.latitude, validated.longitude);
            if (deltaSeconds >= 2 && deltaSeconds <= 600 && movedMeters > 1000) {
                impliedSpeedKmh = Number(((movedMeters / 1000) / (deltaSeconds / 3600)).toFixed(1));
                if (impliedSpeedKmh > config.maxReasonableSpeedKmh) {
                    suspiciousMovement = true;
                    if (raw.rejectSuspiciousMovement) {
                        throw new ValidationError(`Unrealistic location jump detected (${Math.round(movedMeters)}m in ${Math.round(deltaSeconds)}s, ~${impliedSpeedKmh} km/h).`, 'latitude', undefined, 'SUSPICIOUS_MOVEMENT');
                    }
                }
            }
        }
        // Verify assignment & active delivery status when delivery IDs supplied or worker is active
        const targets = await resolveActiveDeliveryTarget(userId, role, raw.deliveryJobId, raw.shipmentId);
        const movedSinceLastMeters = previous
            ? haversineMeters(previous.latitude, previous.longitude, validated.latitude, validated.longitude)
            : Infinity;
        const msSinceLastPersist = previous
            ? Math.max(0, validated.recordedAt.getTime() - new Date(previous.updatedAt).getTime())
            : Infinity;
        const shouldUpdateLivePoint = !previous ||
            validated.recordedAt.getTime() >= new Date(previous.recordedAt).getTime();
        const shouldPersistDb = Boolean(raw.forcePersist) ||
            Boolean(raw.recordConsentAudit) ||
            !previous ||
            movedSinceLastMeters >= config.minMovementMeters ||
            msSinceLastPersist >= config.dbPersistMinIntervalMs;
        const nowIso = new Date().toISOString();
        let cachedPayload = {
            userId,
            latitude: validated.latitude,
            longitude: validated.longitude,
            accuracy: validated.accuracy,
            altitude: validated.altitude,
            heading: validated.heading,
            speed: validated.speed,
            source: validated.source,
            isSharing: true,
            consentGranted: validated.consentGranted,
            recordedAt: validated.recordedAt.toISOString(),
            updatedAt: nowIso,
        };
        if (shouldUpdateLivePoint) {
            await cacheService.set(cacheKey, cachedPayload, Math.max(config.workerMaxAgeSeconds * 2, 600));
        }
        else if (previous) {
            cachedPayload = previous;
        }
        let consentRecordId = null;
        if (raw.recordConsentAudit) {
            const created = await prisma.userLocationRecord.create({
                data: {
                    userId,
                    latitude: validated.latitude,
                    longitude: validated.longitude,
                    accuracy: validated.accuracy,
                    altitude: validated.altitude,
                    heading: validated.heading,
                    speed: validated.speed,
                    consentGranted: validated.consentGranted,
                    consentPurpose: validated.consentPurpose,
                    consentVersion: '1.0',
                    ipAddress: raw.ipAddress ?? null,
                    userAgent: raw.userAgent ? raw.userAgent.slice(0, 255) : null,
                    capturedAt: validated.recordedAt,
                    isRevoked: false,
                },
            });
            consentRecordId = created.id;
        }
        let dbPersisted = false;
        if (shouldUpdateLivePoint && shouldPersistDb) {
            await prisma.userLocation.upsert({
                where: { userId },
                create: {
                    userId,
                    latitude: validated.latitude,
                    longitude: validated.longitude,
                    accuracy: validated.accuracy,
                    altitude: validated.altitude,
                    heading: validated.heading,
                    speed: validated.speed,
                    source: validated.source,
                    consentGranted: validated.consentGranted,
                    isSharing: true,
                    recordedAt: validated.recordedAt,
                },
                update: {
                    latitude: validated.latitude,
                    longitude: validated.longitude,
                    accuracy: validated.accuracy,
                    altitude: validated.altitude,
                    heading: validated.heading,
                    speed: validated.speed,
                    source: validated.source,
                    consentGranted: validated.consentGranted,
                    isSharing: true,
                    recordedAt: validated.recordedAt,
                },
            });
            dbPersisted = true;
        }
        let updatedWorkerProfile = null;
        if (role === 'DELIVERY_WORKER' && shouldUpdateLivePoint && (shouldPersistDb || raw.recordConsentAudit)) {
            const existingWorker = await prisma.deliveryWorkerProfile.findUnique({ where: { userId } });
            if (existingWorker) {
                updatedWorkerProfile = await prisma.deliveryWorkerProfile.update({
                    where: { userId },
                    data: {
                        lastLatitude: validated.latitude,
                        lastLongitude: validated.longitude,
                        lastAccuracy: validated.accuracy,
                        lastLocationAt: validated.recordedAt,
                        locationConsentGranted: true,
                        locationConsentAt: existingWorker.locationConsentAt ?? new Date(),
                    },
                    select: {
                        id: true,
                        lastLatitude: true,
                        lastLongitude: true,
                        lastAccuracy: true,
                        lastLocationAt: true,
                        locationConsentGranted: true,
                        availability: true,
                    },
                });
            }
        }
        // Record breadcrumbs ONLY for currently assigned active deliveries/shipments
        let breadcrumbsRecorded = 0;
        const breadcrumbWrites = [
            ...targets.deliveryJobIds.map((id) => ({ deliveryJobId: id, shipmentId: null, scopeKey: `job:${id}` })),
            ...targets.shipmentIds.map((id) => ({ deliveryJobId: null, shipmentId: id, scopeKey: `ship:${id}` })),
        ];
        for (const target of breadcrumbWrites) {
            const bKey = getLastBreadcrumbCacheKey(target.scopeKey);
            const lastBreadcrumb = await cacheService.get(bKey);
            const distFromBreadcrumb = lastBreadcrumb
                ? haversineMeters(lastBreadcrumb.lat, lastBreadcrumb.lng, validated.latitude, validated.longitude)
                : Infinity;
            if (raw.isOfflineReplay || distFromBreadcrumb >= config.historyMinMovementMeters) {
                await prisma.deliveryLocationHistory.create({
                    data: {
                        deliveryJobId: target.deliveryJobId,
                        shipmentId: target.shipmentId,
                        deliveryWorkerId: userId,
                        latitude: validated.latitude,
                        longitude: validated.longitude,
                        accuracy: validated.accuracy,
                        heading: validated.heading,
                        speed: validated.speed,
                        recordedAt: validated.recordedAt,
                    },
                });
                await cacheService.set(bKey, { lat: validated.latitude, lng: validated.longitude }, 3600);
                breadcrumbsRecorded += 1;
            }
        }
        if (suspiciousMovement) {
            await prisma.auditLog.create({
                data: {
                    actor: { connect: { id: userId } },
                    action: AuditAction.UPDATE,
                    entityType: 'UserLocation',
                    entityId: userId,
                    reason: 'LOCATION_TELEPORT_DETECTED',
                    newValue: {
                        latitude: validated.latitude,
                        longitude: validated.longitude,
                        impliedSpeedKmh,
                        source: validated.source,
                    },
                },
            }).catch(() => undefined);
        }
        const freshness = computeFreshness(validated.recordedAt, true);
        return {
            recordId: consentRecordId,
            userId,
            latitude: validated.latitude,
            longitude: validated.longitude,
            accuracy: validated.accuracy,
            altitude: validated.altitude,
            heading: validated.heading,
            speed: validated.speed,
            source: validated.source,
            capturedAt: validated.recordedAt,
            recordedAt: validated.recordedAt,
            isLowAccuracy: validated.isLowAccuracy,
            suspiciousMovement,
            impliedSpeedKmh,
            dbPersisted,
            breadcrumbsRecorded,
            activeDeliveryJobIds: targets.deliveryJobIds,
            activeShipmentIds: targets.shipmentIds,
            workerProfile: updatedWorkerProfile
                ? { ...updatedWorkerProfile, ...freshness }
                : null,
            ...freshness,
        };
    }
    /**
     * Synchronizes queued GPS coordinates captured while offline, in chronological order.
     */
    async ingestOfflineBatch(userId, role, updates) {
        if (!Array.isArray(updates) || updates.length === 0) {
            throw new ValidationError('updates array must contain at least one location fix.', 'updates');
        }
        if (updates.length > 100) {
            throw new ValidationError('Maximum 100 queued fixes per batch sync.', 'updates');
        }
        const sorted = [...updates].sort((a, b) => {
            const ta = new Date((a.recordedAt ?? a.capturedAt ?? 0)).getTime();
            const tb = new Date((b.recordedAt ?? b.capturedAt ?? 0)).getTime();
            return ta - tb;
        });
        const results = [];
        let accepted = 0;
        let rejected = 0;
        for (let i = 0; i < sorted.length; i++) {
            try {
                await this.updateLiveLocation(userId, role, {
                    ...sorted[i],
                    isOfflineReplay: true,
                    forcePersist: i === sorted.length - 1,
                });
                accepted += 1;
                results.push({ index: i, ok: true });
            }
            catch (err) {
                rejected += 1;
                results.push({ index: i, ok: false, reason: err?.code || err?.message || 'INVALID_FIX' });
            }
        }
        const latest = await this.getLatestUserLocation(userId, role);
        return {
            total: sorted.length,
            accepted,
            rejected,
            results,
            latest,
        };
    }
    /**
     * Returns current live GPS (Redis-first with PostgreSQL fallback), staleness metrics,
     * and role-specific worker metadata.
     */
    async getLatestUserLocation(userId, role) {
        const config = getLocationConfig();
        const cached = await cacheService.get(getLatestLocationCacheKey(userId));
        const [dbLocation, latestRecord, workerProfile] = await Promise.all([
            prisma.userLocation.findUnique({ where: { userId } }),
            prisma.userLocationRecord.findFirst({
                where: { userId, isRevoked: false },
                orderBy: { capturedAt: 'desc' },
            }),
            role === 'DELIVERY_WORKER' || !role
                ? prisma.deliveryWorkerProfile.findUnique({
                    where: { userId },
                    select: {
                        id: true,
                        lastLatitude: true,
                        lastLongitude: true,
                        lastAccuracy: true,
                        lastLocationAt: true,
                        locationConsentGranted: true,
                        locationConsentAt: true,
                        availability: true,
                        verificationStatus: true,
                        operatingCities: true,
                    },
                })
                : Promise.resolve(null),
        ]);
        let latest = null;
        if (cached && cached.isSharing) {
            latest = {
                latitude: cached.latitude,
                longitude: cached.longitude,
                accuracy: cached.accuracy,
                altitude: cached.altitude,
                heading: cached.heading,
                speed: cached.speed,
                source: cached.source,
                capturedAt: new Date(cached.recordedAt),
                isSharing: cached.isSharing,
                consentGranted: cached.consentGranted,
            };
        }
        else if (dbLocation && dbLocation.isSharing) {
            latest = {
                latitude: dbLocation.latitude,
                longitude: dbLocation.longitude,
                accuracy: dbLocation.accuracy,
                altitude: dbLocation.altitude,
                heading: dbLocation.heading,
                speed: dbLocation.speed,
                source: dbLocation.source,
                capturedAt: dbLocation.recordedAt,
                isSharing: dbLocation.isSharing,
                consentGranted: dbLocation.consentGranted,
            };
        }
        else if (latestRecord) {
            latest = {
                latitude: latestRecord.latitude,
                longitude: latestRecord.longitude,
                accuracy: latestRecord.accuracy,
                altitude: latestRecord.altitude,
                heading: latestRecord.heading,
                speed: latestRecord.speed,
                source: 'CONSENT_AUDIT',
                capturedAt: latestRecord.capturedAt,
                isSharing: true,
                consentGranted: latestRecord.consentGranted,
            };
        }
        else if (workerProfile?.lastLatitude !== null && workerProfile?.lastLatitude !== undefined && workerProfile.lastLongitude !== null) {
            latest = {
                latitude: workerProfile.lastLatitude,
                longitude: workerProfile.lastLongitude,
                accuracy: workerProfile.lastAccuracy ?? null,
                altitude: null,
                heading: null,
                speed: null,
                source: 'WORKER_PROFILE',
                capturedAt: workerProfile.lastLocationAt ?? new Date(),
                isSharing: true,
                consentGranted: workerProfile.locationConsentGranted,
            };
        }
        const refTimestamp = latest?.capturedAt ?? workerProfile?.lastLocationAt ?? null;
        const freshness = computeFreshness(refTimestamp, latest ? latest.isSharing : false);
        return {
            latestLocation: latest,
            workerProfile: workerProfile
                ? {
                    ...workerProfile,
                    ...freshness,
                }
                : null,
            ...freshness,
            maxAgeSecondsThreshold: config.maxLocationAgeSeconds,
            hasConsented: Boolean(latest || dbLocation?.consentGranted || workerProfile?.locationConsentGranted),
        };
    }
    /**
     * Returns permanent registered addresses separated from live GPS coordinates.
     */
    async getRegisteredLocations(userId) {
        const [farmerProfile, buyerProfile, buyerAddresses, workerProfile, userLocation] = await Promise.all([
            prisma.farmerProfile.findUnique({
                where: { userId },
                include: { market: { select: { id: true, name: true, cityId: true, latitude: true, longitude: true } } },
            }),
            prisma.buyerProfile.findUnique({ where: { userId } }),
            prisma.buyerAddress.findMany({ where: { buyerId: userId }, orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] }),
            prisma.deliveryWorkerProfile.findUnique({
                where: { userId },
                include: { deliveryZone: { select: { id: true, name: true, latitude: true, longitude: true, radiusKm: true } } },
            }),
            this.getLatestUserLocation(userId),
        ]);
        return {
            registered: {
                farmer: farmerProfile
                    ? {
                        farmName: farmerProfile.farmName,
                        region: farmerProfile.region,
                        woreda: farmerProfile.woreda,
                        farmLatitude: farmerProfile.farmLatitude,
                        farmLongitude: farmerProfile.farmLongitude,
                        market: farmerProfile.market,
                    }
                    : null,
                buyer: buyerProfile
                    ? {
                        preferredDeliveryAddress: buyerProfile.preferredDeliveryAddress,
                        preferredLatitude: buyerProfile.preferredLatitude,
                        preferredLongitude: buyerProfile.preferredLongitude,
                    }
                    : null,
                buyerAddresses,
                worker: workerProfile
                    ? {
                        operatingCities: workerProfile.operatingCities,
                        deliveryZone: workerProfile.deliveryZone,
                        availability: workerProfile.availability,
                    }
                    : null,
            },
            liveDevice: userLocation,
        };
    }
    /**
     * Updates permanent registered farm or buyer delivery coordinates separately from live GPS.
     */
    async updateRegisteredLocation(userId, role, input) {
        const validated = validateLocationInput({
            latitude: input.latitude,
            longitude: input.longitude,
            consentGranted: true,
            source: 'REGISTERED_UPDATE',
        }, { role });
        if (role === 'FARMER') {
            const existing = await prisma.farmerProfile.findUnique({ where: { userId } });
            if (!existing)
                throw new NotFoundError('farmer profile', 'FARMER_PROFILE_NOT_FOUND');
            const updated = await prisma.farmerProfile.update({
                where: { userId },
                data: {
                    farmLatitude: validated.latitude,
                    farmLongitude: validated.longitude,
                    ...(input.region?.trim() ? { region: input.region.trim() } : {}),
                    ...(input.woreda?.trim() ? { woreda: input.woreda.trim() } : input.addressLabel?.trim() ? { woreda: input.addressLabel.trim() } : {}),
                },
                select: {
                    id: true,
                    farmName: true,
                    region: true,
                    woreda: true,
                    farmLatitude: true,
                    farmLongitude: true,
                },
            });
            return { role: 'FARMER', registeredLocation: updated };
        }
        if (role === 'BUYER') {
            const updated = await prisma.buyerProfile.upsert({
                where: { userId },
                create: {
                    userId,
                    preferredLatitude: validated.latitude,
                    preferredLongitude: validated.longitude,
                    preferredDeliveryAddress: input.addressLabel?.trim() || null,
                },
                update: {
                    preferredLatitude: validated.latitude,
                    preferredLongitude: validated.longitude,
                    ...(input.addressLabel?.trim()
                        ? { preferredDeliveryAddress: input.addressLabel.trim() }
                        : {}),
                },
            });
            return { role: 'BUYER', registeredLocation: updated };
        }
        throw new ForbiddenError('Registered static coordinates are managed for FARMER and BUYER accounts.', 'REGISTERED_LOCATION_NOT_APPLICABLE');
    }
    /**
     * Revokes consent, stops sharing, clears worker live GPS fields, and evicts Redis cache.
     */
    async revokeConsent(userId) {
        const now = new Date();
        const updateCount = await prisma.userLocationRecord.updateMany({
            where: { userId, isRevoked: false },
            data: { isRevoked: true, revokedAt: now },
        });
        await prisma.userLocation.updateMany({
            where: { userId },
            data: { isSharing: false, consentGranted: false },
        });
        await prisma.deliveryWorkerProfile.updateMany({
            where: { userId },
            data: {
                locationConsentGranted: false,
                lastLatitude: null,
                lastLongitude: null,
                lastAccuracy: null,
                lastLocationAt: null,
            },
        });
        await cacheService.del(getLatestLocationCacheKey(userId));
        return {
            revokedRecordsCount: updateCount.count,
        };
    }
    /**
     * Returns paginated location breadcrumb history strictly scoped to a DeliveryJob or Shipment,
     * verifying participant or administrative authorization.
     */
    async getDeliveryHistory(deliveryId, viewerId, viewerRole, pagination = {}) {
        const page = Math.max(1, Number(pagination.page) || 1);
        const limit = Math.min(200, Math.max(1, Number(pagination.limit) || 50));
        const skip = (page - 1) * limit;
        const job = await prisma.deliveryJob.findUnique({
            where: { id: deliveryId },
            include: {
                order: {
                    include: {
                        items: { select: { listing: { select: { farmerId: true } } } },
                    },
                },
            },
        });
        const shipment = !job
            ? await prisma.shipment.findUnique({
                where: { id: deliveryId },
                include: {
                    shipmentOrders: {
                        include: {
                            order: {
                                include: {
                                    items: { select: { listing: { select: { farmerId: true } } } },
                                },
                            },
                        },
                    },
                },
            })
            : null;
        if (!job && !shipment) {
            throw new NotFoundError('delivery', 'DELIVERY_NOT_FOUND');
        }
        const isAdmin = viewerRole === 'ADMIN' || viewerRole === 'SUPERADMIN';
        if (!isAdmin) {
            let authorized = false;
            if (job) {
                if (job.assignedWorker === viewerId || job.order.buyerId === viewerId) {
                    authorized = true;
                }
                else if (job.order.items.some((i) => i.listing.farmerId === viewerId)) {
                    authorized = true;
                }
            }
            else if (shipment) {
                if (shipment.assignedWorkerId === viewerId) {
                    authorized = true;
                }
                else {
                    for (const so of shipment.shipmentOrders) {
                        if (so.order.buyerId === viewerId ||
                            so.order.items.some((i) => i.listing.farmerId === viewerId)) {
                            authorized = true;
                            break;
                        }
                    }
                }
            }
            if (!authorized) {
                throw new ForbiddenError('You do not have access to this delivery tracking history.', 'DELIVERY_FORBIDDEN');
            }
        }
        const whereClause = job ? { deliveryJobId: job.id } : { shipmentId: shipment.id };
        const [total, points] = await Promise.all([
            prisma.deliveryLocationHistory.count({ where: whereClause }),
            prisma.deliveryLocationHistory.findMany({
                where: whereClause,
                orderBy: { recordedAt: 'asc' },
                skip,
                take: limit,
                select: {
                    id: true,
                    deliveryWorkerId: true,
                    latitude: true,
                    longitude: true,
                    accuracy: true,
                    heading: true,
                    speed: true,
                    recordedAt: true,
                },
            }),
        ]);
        return {
            deliveryId,
            kind: job ? 'DELIVERY_JOB' : 'SHIPMENT',
            status: job ? job.status : shipment.status,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            history: points,
        };
    }
    /**
     * Purges expired route breadcrumb records older than configured retention days.
     */
    async purgeExpiredHistory(retentionDays) {
        const days = retentionDays ?? getLocationConfig().historyRetentionDays;
        const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        const result = await prisma.deliveryLocationHistory.deleteMany({
            where: { recordedAt: { lt: cutoff } },
        });
        return { deletedCount: result.count };
    }
    /**
     * Administrative audit listing of consent location records.
     */
    async getAdminLocationRecords(page = 1, limit = 20, filters = {}) {
        const safePage = Math.max(1, page);
        const safeLimit = Math.min(100, Math.max(1, limit));
        const skip = (safePage - 1) * safeLimit;
        const where = {};
        if (filters.role && filters.role !== 'ALL') {
            where.user = { role: filters.role };
        }
        if (filters.isRevoked === 'true' || filters.isRevoked === 'false') {
            where.isRevoked = filters.isRevoked === 'true';
        }
        const [total, records] = await Promise.all([
            prisma.userLocationRecord.count({ where }),
            prisma.userLocationRecord.findMany({
                where,
                skip,
                take: safeLimit,
                orderBy: { capturedAt: 'desc' },
                include: {
                    user: {
                        select: {
                            id: true,
                            fullName: true,
                            phone: true,
                            email: true,
                            role: true,
                        },
                    },
                },
            }),
        ]);
        return {
            total,
            page: safePage,
            limit: safeLimit,
            totalPages: Math.ceil(total / safeLimit),
            records: records.map((r) => ({
                id: r.id,
                userId: r.userId,
                user: r.user,
                coordinates: {
                    latitude: r.latitude,
                    longitude: r.longitude,
                    accuracy: r.accuracy,
                },
                consent: {
                    granted: r.consentGranted,
                    purpose: r.consentPurpose,
                    version: r.consentVersion,
                    isRevoked: r.isRevoked,
                    revokedAt: r.revokedAt,
                },
                capturedAt: r.capturedAt,
                createdAt: r.createdAt,
                freshness: computeFreshness(r.capturedAt, !r.isRevoked),
            })),
        };
    }
    /**
     * Authorized Admin/SuperAdmin operational fleet monitoring snapshot:
     * active deliveries, active shipments, and verified workers' operational GPS health.
     */
    async getAdminFleetOverview() {
        const [workers, activeJobs, activeShipments] = await Promise.all([
            prisma.deliveryWorkerProfile.findMany({
                where: { verificationStatus: 'VERIFIED' },
                include: {
                    user: { select: { id: true, fullName: true, phone: true, isActive: true } },
                    deliveryZone: { select: { id: true, name: true, latitude: true, longitude: true } },
                },
                orderBy: { updatedAt: 'desc' },
                take: 150,
            }),
            prisma.deliveryJob.findMany({
                where: {
                    status: {
                        in: [
                            DeliveryStatus.UNASSIGNED,
                            DeliveryStatus.BROADCASTING,
                            DeliveryStatus.ASSIGNED,
                            DeliveryStatus.HEADING_TO_PICKUP,
                            DeliveryStatus.PICKED_UP,
                            DeliveryStatus.EN_ROUTE,
                        ],
                    },
                },
                include: {
                    order: {
                        select: {
                            id: true,
                            status: true,
                            deliveryAddress: true,
                            deliveryLatitude: true,
                            deliveryLongitude: true,
                            buyer: { select: { id: true, fullName: true } },
                        },
                    },
                    worker: { select: { id: true, fullName: true, phone: true } },
                },
                orderBy: { updatedAt: 'desc' },
                take: 100,
            }),
            prisma.shipment.findMany({
                where: {
                    status: {
                        in: [
                            ShipmentStatus.REQUESTED,
                            ShipmentStatus.SCHEDULED,
                            ShipmentStatus.PICKUP_IN_PROGRESS,
                            ShipmentStatus.LOADING,
                            ShipmentStatus.READY_FOR_DISPATCH,
                            ShipmentStatus.IN_TRANSIT,
                            ShipmentStatus.ARRIVED,
                            ShipmentStatus.UNLOADING,
                        ],
                    },
                },
                include: {
                    pickups: {
                        select: {
                            id: true,
                            pickupAddress: true,
                            pickupLatitude: true,
                            pickupLongitude: true,
                            status: true,
                        },
                    },
                    worker: { select: { id: true, fullName: true, phone: true } },
                },
                orderBy: { updatedAt: 'desc' },
                take: 50,
            }),
        ]);
        // Overlay Redis latest cached GPS over worker rows for zero-lag operational accuracy
        const enrichedWorkers = await Promise.all(workers.map(async (w) => {
            const cached = await cacheService.get(getLatestLocationCacheKey(w.userId));
            const lat = cached?.latitude ?? w.lastLatitude;
            const lng = cached?.longitude ?? w.lastLongitude;
            const recordedAt = cached ? new Date(cached.recordedAt) : w.lastLocationAt;
            const freshness = computeFreshness(recordedAt, cached ? cached.isSharing : Boolean(lat !== null));
            return {
                id: w.id,
                userId: w.userId,
                fullName: w.user.fullName,
                phone: w.user.phone,
                isActive: w.user.isActive,
                vehicleType: w.vehicleType,
                availability: w.availability,
                operatingCities: w.operatingCities,
                deliveryZone: w.deliveryZone,
                latitude: lat,
                longitude: lng,
                accuracy: cached?.accuracy ?? w.lastAccuracy,
                recordedAt,
                ...freshness,
            };
        }));
        const workersOnline = enrichedWorkers.filter((w) => w.availability === 'ONLINE' || w.availability === 'BUSY').length;
        const staleWorkers = enrichedWorkers.filter((w) => (w.availability === 'ONLINE' || w.availability === 'BUSY') && w.isStale).length;
        return {
            summary: {
                totalVerifiedWorkers: enrichedWorkers.length,
                activeWorkers: workersOnline,
                staleSignalWorkers: staleWorkers,
                activeDeliveryJobs: activeJobs.length,
                activeShipments: activeShipments.length,
            },
            workers: enrichedWorkers,
            activeJobs,
            activeShipments,
        };
    }
}
export const locationService = new LocationService();
export default locationService;
//# sourceMappingURL=location.service.js.map
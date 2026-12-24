import { AuditAction } from '@prisma/client';
import prisma from '../config/prisma.js';
import { getLocationConfig } from '../config/location.js';
import { cacheService } from '../config/redis.js';
import { locationService } from '../services/location.service.js';
import { geospatialService } from '../services/geospatial.service.js';
import { routingService } from '../services/routing.service.js';
import { emitDeliveryLocationUpdate } from '../socket.js';
import { ValidationError } from '../utils/errors.js';
function getAuthContext(req) {
    const auth = req.auth;
    return {
        userId: auth?.sub || null,
        role: auth?.role || 'UNKNOWN',
    };
}
function getClientIp(req) {
    return (req.ip ||
        (typeof req.headers['x-forwarded-for'] === 'string'
            ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
            : null) ||
        req.socket?.remoteAddress ||
        null);
}
function getClientUserAgent(req) {
    const raw = req.headers['user-agent'];
    const ua = Array.isArray(raw) ? raw[0] : raw;
    return ua ? ua.slice(0, 255) : null;
}
/**
 * POST /api/location/share
 * Consent-based initial/explicit location sharing endpoint (preserves backward compatibility).
 */
export async function shareLocation(req, res, next) {
    try {
        const { userId, role } = getAuthContext(req);
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { message: 'Authentication required to share location.' },
            });
        }
        const { latitude, longitude, accuracy, altitude, heading, speed, consentGranted, consentPurpose, source, } = req.body || {};
        const result = await locationService.updateLiveLocation(userId, role, {
            latitude,
            longitude,
            accuracy,
            altitude,
            heading,
            speed,
            consentGranted,
            consentPurpose,
            source: source || 'EXPLICIT_SHARE',
            recordConsentAudit: true,
            forcePersist: true,
            ipAddress: getClientIp(req),
            userAgent: getClientUserAgent(req),
        }, { requireExplicitConsent: true });
        if (role === 'DELIVERY_WORKER') {
            emitDeliveryLocationUpdate({
                workerId: userId,
                latitude: result.latitude,
                longitude: result.longitude,
                accuracy: result.accuracy,
                heading: result.heading,
                speed: result.speed,
                recordedAt: result.recordedAt,
                deliveryJobIds: result.activeDeliveryJobIds,
                shipmentIds: result.activeShipmentIds,
            });
        }
        return res.status(201).json({
            success: true,
            message: 'Location successfully shared with your consent.',
            data: {
                recordId: result.recordId,
                latitude: result.latitude,
                longitude: result.longitude,
                accuracy: result.accuracy,
                capturedAt: result.capturedAt,
                isLowAccuracy: result.isLowAccuracy,
                workerProfile: result.workerProfile ?? undefined,
                locationAgeSeconds: result.locationAgeSeconds,
                isLocationRecent: result.isLocationRecent,
                maxAgeSecondsThreshold: result.maxAgeSecondsThreshold,
                stalenessStatus: result.stalenessStatus,
                freshness: result.freshness,
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * POST /api/locations/update
 * High-frequency live GPS coordinate update endpoint with movement & interval DB throttling.
 */
export async function updateLocation(req, res, next) {
    try {
        const { userId, role } = getAuthContext(req);
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { message: 'Authentication required to update location.' },
            });
        }
        const { latitude, longitude, accuracy, altitude, heading, speed, recordedAt, capturedAt, source, deliveryJobId, shipmentId, strictAccuracy, rejectSuspiciousMovement, } = req.body || {};
        const result = await locationService.updateLiveLocation(userId, role, {
            latitude,
            longitude,
            accuracy,
            altitude,
            heading,
            speed,
            recordedAt: recordedAt ?? capturedAt,
            consentGranted: true,
            source: source || (role === 'DELIVERY_WORKER' ? 'WORKER_TRACKING' : 'BROWSER_GPS'),
            deliveryJobId,
            shipmentId,
            strictAccuracy,
            rejectSuspiciousMovement,
            ipAddress: getClientIp(req),
            userAgent: getClientUserAgent(req),
        });
        if (role === 'DELIVERY_WORKER') {
            emitDeliveryLocationUpdate({
                workerId: userId,
                latitude: result.latitude,
                longitude: result.longitude,
                accuracy: result.accuracy,
                heading: result.heading,
                speed: result.speed,
                recordedAt: result.recordedAt,
                deliveryJobIds: result.activeDeliveryJobIds,
                shipmentIds: result.activeShipmentIds,
            });
        }
        return res.status(200).json({
            success: true,
            message: 'Live location processed.',
            data: result,
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * POST /api/locations/batch
 * Offline queued GPS coordinate recovery synchronization (chronological order).
 */
export async function syncOfflineLocations(req, res, next) {
    try {
        const { userId, role } = getAuthContext(req);
        if (!userId) {
            return res.status(401).json({
                success: false,
                error: { message: 'Authentication required.' },
            });
        }
        const { updates } = req.body || {};
        const summary = await locationService.ingestOfflineBatch(userId, role, updates);
        return res.status(200).json({
            success: true,
            message: `Synchronized ${summary.accepted} of ${summary.total} queued location fixes.`,
            data: summary,
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/location/my-latest
 * Retrieves the authenticated user's latest live GPS state & staleness check.
 */
export async function getMyLatestLocation(req, res, next) {
    try {
        const { userId, role } = getAuthContext(req);
        if (!userId) {
            return res.status(401).json({ success: false, error: { message: 'Authentication required.' } });
        }
        const data = await locationService.getLatestUserLocation(userId, role);
        return res.json({
            success: true,
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/me
 * Retrieves complete location state: live device GPS, registered farm/buyer addresses,
 * and configured client telemetry parameters.
 */
export async function getMyLocationState(req, res, next) {
    try {
        const { userId } = getAuthContext(req);
        if (!userId) {
            return res.status(401).json({ success: false, error: { message: 'Authentication required.' } });
        }
        const config = getLocationConfig();
        const [state, cacheHealth] = await Promise.all([
            locationService.getRegisteredLocations(userId),
            cacheService.ping(),
        ]);
        return res.json({
            success: true,
            data: {
                ...state,
                config: {
                    updateIntervalMs: config.updateIntervalMs,
                    minMovementMeters: config.minMovementMeters,
                    maxAccuracyMeters: config.maxAccuracyMeters,
                    staleThresholdSeconds: config.staleThresholdSeconds,
                    defaultSearchRadiusKm: config.defaultSearchRadiusKm,
                    maxSearchRadiusKm: config.maxSearchRadiusKm,
                    postgisEnabled: config.postgisEnabled,
                    cacheProvider: cacheHealth.provider,
                },
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * PUT / PATCH /api/locations/registered
 * Updates permanent registered farm (FARMER) or preferred delivery (BUYER) coordinates.
 */
export async function updateRegisteredLocation(req, res, next) {
    try {
        const { userId, role } = getAuthContext(req);
        if (!userId) {
            return res.status(401).json({ success: false, error: { message: 'Authentication required.' } });
        }
        const { latitude, longitude, addressLabel } = req.body || {};
        const result = await locationService.updateRegisteredLocation(userId, role, {
            latitude,
            longitude,
            addressLabel,
        });
        return res.json({
            success: true,
            message: 'Registered location updated successfully.',
            data: result,
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * DELETE /api/location/my-history
 * Allows users to revoke location consent and clear active sharing state.
 */
export async function revokeLocationConsent(req, res, next) {
    try {
        const { userId } = getAuthContext(req);
        if (!userId) {
            return res.status(401).json({ success: false, error: { message: 'Authentication required.' } });
        }
        const result = await locationService.revokeConsent(userId);
        return res.json({
            success: true,
            message: 'Location consent revoked and active location records marked as revoked.',
            revokedRecordsCount: result.revokedRecordsCount,
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/location/admin/records
 * Admin-only audit view of location consent records.
 */
export async function getAdminLocationRecords(req, res, next) {
    try {
        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 20;
        const roleFilter = typeof req.query.role === 'string' ? req.query.role : undefined;
        const isRevoked = typeof req.query.isRevoked === 'string' ? req.query.isRevoked : undefined;
        const data = await locationService.getAdminLocationRecords(page, limit, {
            role: roleFilter,
            isRevoked,
        });
        return res.json({
            success: true,
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/admin/fleet
 * Admin & SuperAdmin operational fleet and active-delivery health monitoring.
 */
export async function getAdminFleetLocations(req, res, next) {
    try {
        const data = await locationService.getAdminFleetOverview();
        return res.json({
            success: true,
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * DELETE /api/location/admin/records/:id
 * Admin-only deletion of specific audit location record with AuditLog.
 */
export async function deleteLocationRecordAdmin(req, res, next) {
    try {
        const id = req.params.id;
        const { userId: adminId } = getAuthContext(req);
        if (!id) {
            return res.status(400).json({ success: false, error: { message: 'Record ID is required.' } });
        }
        const existing = await prisma.userLocationRecord.findUnique({ where: { id } });
        if (!existing) {
            return res.status(404).json({ success: false, error: { message: 'Location record not found.' } });
        }
        await prisma.userLocationRecord.delete({ where: { id } });
        await prisma.auditLog.create({
            data: {
                ...(adminId ? { actor: { connect: { id: adminId } } } : {}),
                action: AuditAction.DELETE,
                entityType: 'UserLocationRecord',
                entityId: id,
                reason: 'ADMIN_DELETE_LOCATION_RECORD',
                previousValue: { targetUserId: existing.userId },
            },
        });
        return res.json({ success: true, message: 'Location record deleted.' });
    }
    catch (err) {
        return next(err);
    }
}
async function resolveQueryCenter(req, userId) {
    const rawLat = req.query.lat ?? req.query.latitude;
    const rawLng = req.query.lng ?? req.query.longitude;
    if (rawLat !== undefined && rawLng !== undefined) {
        return { latitude: Number(rawLat), longitude: Number(rawLng) };
    }
    if (userId) {
        const live = await locationService.getLatestUserLocation(userId);
        if (live.latestLocation) {
            return {
                latitude: live.latestLocation.latitude,
                longitude: live.latestLocation.longitude,
            };
        }
        const buyerPref = await prisma.buyerProfile.findUnique({
            where: { userId },
            select: { preferredLatitude: true, preferredLongitude: true },
        });
        if (buyerPref?.preferredLatitude != null && buyerPref?.preferredLongitude != null) {
            return {
                latitude: buyerPref.preferredLatitude,
                longitude: buyerPref.preferredLongitude,
            };
        }
    }
    throw new ValidationError('Search center latitude and longitude are required (or capture your current location first).', 'latitude', undefined, 'COORDINATES_REQUIRED');
}
/**
 * GET /api/locations/farmers/nearby
 * Returns farmers within configured PostGIS search radius sorted by straight-line proximity.
 */
export async function getNearbyFarmers(req, res, next) {
    try {
        const { userId } = getAuthContext(req);
        const center = await resolveQueryCenter(req, userId);
        const radiusRaw = req.query.radiusKm ?? req.query.radius;
        const radiusKm = radiusRaw !== undefined ? Number(radiusRaw) : undefined;
        const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
        const verifiedOnly = req.query.verifiedOnly === 'true';
        const data = await geospatialService.findNearbyFarmers({
            latitude: center.latitude,
            longitude: center.longitude,
            radiusKm,
            limit,
            verifiedOnly,
        });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/workers/nearby
 * Admin/SuperAdmin operational proximity search for delivery workers around a pickup point.
 */
export async function getNearbyWorkers(req, res, next) {
    try {
        const { userId } = getAuthContext(req);
        const center = await resolveQueryCenter(req, userId);
        const radiusRaw = req.query.radiusKm ?? req.query.radius;
        const radiusKm = radiusRaw !== undefined ? Number(radiusRaw) : undefined;
        const expand = req.query.expand !== 'false';
        const requiredCapacityKg = req.query.requiredCapacityKg !== undefined ? Number(req.query.requiredCapacityKg) : undefined;
        const includeUnavailable = req.query.includeUnavailable === 'true';
        const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
        if (expand && !includeUnavailable) {
            const expanded = await geospatialService.findEligibleWorkersWithExpansion({
                latitude: center.latitude,
                longitude: center.longitude,
                initialRadiusKm: radiusKm,
                requiredCapacityKg,
                limit,
            });
            return res.json({ success: true, data: expanded });
        }
        const result = await geospatialService.findNearbyAvailableWorkers({
            latitude: center.latitude,
            longitude: center.longitude,
            radiusKm,
            requiredCapacityKg,
            includeUnavailable,
            limit,
        });
        return res.json({ success: true, data: result });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/users/nearby
 * Admin/SuperAdmin operational proximity query across live sharing users.
 */
export async function getNearbyUsers(req, res, next) {
    try {
        const { userId } = getAuthContext(req);
        const center = await resolveQueryCenter(req, userId);
        const radiusRaw = req.query.radiusKm ?? req.query.radius;
        const radiusKm = radiusRaw !== undefined ? Number(radiusRaw) : undefined;
        const role = typeof req.query.role === 'string' ? req.query.role : undefined;
        const includeStale = req.query.includeStale === 'true';
        const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
        const data = await geospatialService.findNearbyUsersForAdmin({
            latitude: center.latitude,
            longitude: center.longitude,
            radiusKm,
            role,
            includeStale,
            limit,
        });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/distance
 * Computes PostGIS straight-line distances between coordinates or farmer/worker/customer entities.
 */
export async function calculateDistances(req, res, next) {
    try {
        const { originLat, originLng, destLat, destLng, farmerId, workerId, customerLat, customerLng, } = req.query;
        if (originLat !== undefined && originLng !== undefined && destLat !== undefined && destLng !== undefined) {
            const direct = await geospatialService.calculateStraightLineDistance({ latitude: Number(originLat), longitude: Number(originLng) }, { latitude: Number(destLat), longitude: Number(destLng) });
            return res.json({ success: true, data: direct });
        }
        const data = await geospatialService.calculateEntityDistances({
            farmerId: typeof farmerId === 'string' ? farmerId : undefined,
            workerId: typeof workerId === 'string' ? workerId : undefined,
            customerCoords: customerLat !== undefined && customerLng !== undefined
                ? { latitude: Number(customerLat), longitude: Number(customerLng) }
                : undefined,
        });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/route
 * Calculates road route geometry, distance, and ETA from configured OSRM/ORS provider,
 * honestly returning etaAvailable: false if unavailable.
 */
export async function calculateRoadRoute(req, res, next) {
    try {
        const { originLat, originLng, destLat, destLng, waypointLat, waypointLng, } = req.query;
        const waypoints = waypointLat !== undefined && waypointLng !== undefined
            ? [{ latitude: Number(waypointLat), longitude: Number(waypointLng) }]
            : [];
        const data = await routingService.calculateRoute({ latitude: Number(originLat), longitude: Number(originLng) }, { latitude: Number(destLat), longitude: Number(destLng) }, waypoints);
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/search?q=...&limit=...
 * Forward place-name search using PostgreSQL Ethiopian cities/markets and configured geocoding.
 */
export async function searchPlaces(req, res, next) {
    try {
        const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        if (rawQuery.length < 2) {
            throw new ValidationError('Please enter at least 2 characters to search for a place.', 'q');
        }
        const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 5;
        const limit = Number.isFinite(rawLimit) ? Math.min(8, Math.max(1, Math.round(rawLimit))) : 5;
        const data = await routingService.searchPlaces(rawQuery, limit);
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/locations/reverse?lat=...&lng=...
 * Reverse-geocodes coordinates cleanly through backend PostgreSQL hubs + optional OSM geocoder.
 */
export async function reverseGeocodePlace(req, res, next) {
    try {
        const rawLat = req.query.lat ?? req.query.latitude;
        const rawLng = req.query.lng ?? req.query.longitude;
        const lat = Number(rawLat);
        const lng = Number(rawLng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            throw new ValidationError('Valid numeric lat and lng query parameters are required.', 'lat');
        }
        const data = await routingService.reverseGeocode(lat, lng);
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
//# sourceMappingURL=location.controller.js.map
import type { Request, Response, NextFunction } from 'express';
/**
 * POST /api/location/share
 * Consent-based initial/explicit location sharing endpoint (preserves backward compatibility).
 */
export declare function shareLocation(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/locations/update
 * High-frequency live GPS coordinate update endpoint with movement & interval DB throttling.
 */
export declare function updateLocation(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/locations/batch
 * Offline queued GPS coordinate recovery synchronization (chronological order).
 */
export declare function syncOfflineLocations(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/location/my-latest
 * Retrieves the authenticated user's latest live GPS state & staleness check.
 */
export declare function getMyLatestLocation(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/me
 * Retrieves complete location state: live device GPS, registered farm/buyer addresses,
 * and configured client telemetry parameters.
 */
export declare function getMyLocationState(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * PUT / PATCH /api/locations/registered
 * Updates permanent registered farm (FARMER) or preferred delivery (BUYER) coordinates.
 */
export declare function updateRegisteredLocation(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * DELETE /api/location/my-history
 * Allows users to revoke location consent and clear active sharing state.
 */
export declare function revokeLocationConsent(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/location/admin/records
 * Admin-only audit view of location consent records.
 */
export declare function getAdminLocationRecords(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/admin/fleet
 * Admin & SuperAdmin operational fleet and active-delivery health monitoring.
 */
export declare function getAdminFleetLocations(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * DELETE /api/location/admin/records/:id
 * Admin-only deletion of specific audit location record with AuditLog.
 */
export declare function deleteLocationRecordAdmin(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/farmers/nearby
 * Returns farmers within configured PostGIS search radius sorted by straight-line proximity.
 */
export declare function getNearbyFarmers(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/workers/nearby
 * Admin/SuperAdmin operational proximity search for delivery workers around a pickup point.
 */
export declare function getNearbyWorkers(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/users/nearby
 * Admin/SuperAdmin operational proximity query across live sharing users.
 */
export declare function getNearbyUsers(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/distance
 * Computes PostGIS straight-line distances between coordinates or farmer/worker/customer entities.
 */
export declare function calculateDistances(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/route
 * Calculates road route geometry, distance, and ETA from configured OSRM/ORS provider,
 * honestly returning etaAvailable: false if unavailable.
 */
export declare function calculateRoadRoute(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/search?q=...&limit=...
 * Forward place-name search using PostgreSQL Ethiopian cities/markets and configured geocoding.
 */
export declare function searchPlaces(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/locations/reverse?lat=...&lng=...
 * Reverse-geocodes coordinates cleanly through backend PostgreSQL hubs + optional OSM geocoder.
 */
export declare function reverseGeocodePlace(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
//# sourceMappingURL=location.controller.d.ts.map
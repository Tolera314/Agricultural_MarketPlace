import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/requireAuth.js';
import { shareLocation, updateLocation, syncOfflineLocations, getMyLatestLocation, getMyLocationState, updateRegisteredLocation, revokeLocationConsent, getAdminLocationRecords, getAdminFleetLocations, deleteLocationRecordAdmin, getNearbyFarmers, getNearbyWorkers, getNearbyUsers, calculateDistances, calculateRoadRoute, searchPlaces, reverseGeocodePlace, } from '../controllers/location.controller.js';
const router = Router();
// User live & consent location endpoints (authenticated roles)
router.post('/share', requireAuth, shareLocation);
router.post('/update', requireAuth, updateLocation);
router.post('/batch', requireAuth, syncOfflineLocations);
router.get('/my-latest', requireAuth, getMyLatestLocation);
router.get('/me', requireAuth, getMyLocationState);
router.put('/registered', requireAuth, updateRegisteredLocation);
router.patch('/registered', requireAuth, updateRegisteredLocation);
router.delete('/my-history', requireAuth, revokeLocationConsent);
// Geospatial discovery, distance & routing endpoints
router.get('/farmers/nearby', requireAuth, getNearbyFarmers);
router.get('/workers/nearby', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), getNearbyWorkers);
router.get('/users/nearby', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), getNearbyUsers);
router.get('/distance', requireAuth, calculateDistances);
router.get('/route', requireAuth, calculateRoadRoute);
router.get('/search', requireAuth, searchPlaces);
router.get('/reverse', requireAuth, reverseGeocodePlace);
// Administrative audit & operational fleet monitoring (RBAC: ADMIN & SUPERADMIN only)
router.get('/admin/records', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), getAdminLocationRecords);
router.get('/admin/fleet', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), getAdminFleetLocations);
router.delete('/admin/records/:id', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), deleteLocationRecordAdmin);
export default router;
//# sourceMappingURL=location.routes.js.map
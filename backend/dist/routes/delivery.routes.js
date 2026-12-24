import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/requireAuth.js';
import { getDeliveryTrackingSnapshot, getDeliveryTrackingHistory, startDeliveryTracking, stopDeliveryTracking, } from '../controllers/delivery.controller.js';
const router = Router();
// Authorized live tracking snapshot & breadcrumb history (buyer, farmer, assigned worker, admin)
router.get('/:deliveryId/tracking', requireAuth, getDeliveryTrackingSnapshot);
router.get('/:deliveryId/tracking/history', requireAuth, getDeliveryTrackingHistory);
// Delivery worker / admin live tracking session lifecycle controls
router.post('/:deliveryId/tracking/start', requireAuth, requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'), startDeliveryTracking);
router.post('/:deliveryId/tracking/stop', requireAuth, requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'), stopDeliveryTracking);
export default router;
//# sourceMappingURL=delivery.routes.js.map
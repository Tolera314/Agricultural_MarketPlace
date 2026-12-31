import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/requireAuth.js';
import { handleSingleUpload, uploadMemoryImage } from '../middleware/upload.js';
import {
  getDashboard,
  getMyOffers,
  acceptOffer,
  rejectOffer,
  getMyDeliveries,
  getActiveDelivery,
  getDeliveryById,
  updateDeliveryStatus,
  reportDeliveryIncident,
  getEarnings,
  getCashReconciliations,
  submitCashReconciliation,
  getWorkerProfile,
  updateWorkerProfile,
  getNotifications,
  markWorkerNotificationRead,
  submitWorkerSupportTicket,
  dispatchOrderAction,
  uploadProofOfDelivery,
  getCorridorBatchesAction,
  acceptCorridorBatchAction,
} from '../controllers/worker.controller.js';
import { handleMarkAllNotificationsRead } from '../controllers/notification.controller.js';

const router = Router();

// All routes require authentication + DELIVERY_WORKER role
router.use(requireAuth, requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'));

router.get('/dashboard', getDashboard);
router.get('/offers', getMyOffers);
router.post('/offers/:offerId/accept', acceptOffer);
router.post('/offers/:offerId/reject', rejectOffer);

// Farm Corridor Multi-Stop Batching
router.get('/corridors/batches', getCorridorBatchesAction);
router.post('/corridors/batches/accept', acceptCorridorBatchAction);

router.get('/deliveries', getMyDeliveries);
router.get('/deliveries/active', getActiveDelivery);
router.get('/deliveries/:jobId', getDeliveryById);
router.patch('/deliveries/:jobId/status', updateDeliveryStatus);
router.post('/deliveries/:jobId/incident', reportDeliveryIncident);
router.post('/deliveries/upload-proof', handleSingleUpload('file', uploadMemoryImage), uploadProofOfDelivery);

router.get('/earnings', getEarnings);
router.get('/reconciliations', getCashReconciliations);
router.post('/reconciliations/submit', submitCashReconciliation);

router.get('/profile', getWorkerProfile);
router.patch('/profile', updateWorkerProfile);

router.get('/notifications', getNotifications);
router.patch('/notifications/read-all', handleMarkAllNotificationsRead);
router.patch('/notifications/:id/read', markWorkerNotificationRead);
router.post('/support', submitWorkerSupportTicket);

// Operational Dispatch action — administrative only; delivery workers must never
// self-dispatch orders (enforced here in addition to the service-level payment gate).
router.post('/dispatch/:orderId', requireRole('ADMIN', 'SUPERADMIN'), dispatchOrderAction);

export default router;

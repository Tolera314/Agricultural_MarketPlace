import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/requireAuth.js';
import { handleSingleUpload, uploadMemoryDocument } from '../middleware/upload.js';
import { logisticsController } from '../controllers/logistics.controller.js';

const router = Router();

// ─── Public / Evaluative Logistics Capabilities ─────────────────────────────
router.get('/policies/public', logisticsController.getPublicPolicy);
router.get('/corridors/public', logisticsController.getPublicCorridors);
router.post('/fulfillment/evaluate', logisticsController.evaluateFulfillment);
router.post('/quotations/calculate', logisticsController.calculateQuotation);
router.get('/quotations/:orderId', requireAuth, logisticsController.getOrderQuotation);

// ─── Secure Media / Evidence Upload (Cloudinary Memory Buffer) ──────────────
router.post(
  '/upload',
  requireAuth,
  requireRole('BUYER', 'FARMER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  handleSingleUpload('file', uploadMemoryDocument),
  logisticsController.uploadLogisticsMedia
);

// ─── Delivery Worker Inter-City Freight Shipments & Settlements ─────────────
router.get(
  '/worker/earnings',
  requireAuth,
  requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getWorkerEarnings
);
router.get(
  '/worker/shipments',
  requireAuth,
  requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getWorkerShipments
);

// ─── Shipment Lifecycle, Pickups, Milestones & Incidents ───────────────────
router.get(
  '/shipments/available',
  requireAuth,
  requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getAvailableShipments
);
router.post(
  '/shipments/:id/accept',
  requireAuth,
  requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.acceptShipment
);
router.post(
  '/shipments/:id/reject',
  requireAuth,
  requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.rejectShipment
);
router.post(
  '/shipments/:id/milestone',
  requireAuth,
  requireRole('DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.updateMilestone
);
router.post(
  '/shipments/:id/incidents',
  requireAuth,
  logisticsController.reportIncident
);
router.get(
  '/shipments/:id',
  requireAuth,
  logisticsController.getShipmentDetails
);

// ─── Farmer Pickup Handover & Availability Confirmation ──────────────────────
router.post(
  '/shipments/:id/pickups/:pickupId/confirm',
  requireAuth,
  requireRole('FARMER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.confirmPickup
);
router.get(
  '/farmer/orders',
  requireAuth,
  requireRole('FARMER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getFarmerOrders
);
router.patch(
  '/farmer/orders/:orderId/confirm-availability',
  requireAuth,
  requireRole('FARMER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.farmerConfirmAvailability
);

// ─── Buyer Delivery Verification, OTP Refresh & Tracking ────────────────────
router.post(
  '/shipments/deliver',
  requireAuth,
  requireRole('BUYER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.verifyDelivery
);
router.post(
  '/shipments/:id/deliver',
  requireAuth,
  requireRole('BUYER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.verifyDelivery
);
router.post(
  '/buyer/orders/:orderId/regenerate-otp',
  requireAuth,
  requireRole('BUYER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.regenerateDeliveryOtp
);
router.get(
  '/buyer/shipment/:orderId',
  requireAuth,
  requireRole('BUYER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getBuyerShipment
);

// ─── Administrative Logistics Governance ────────────────────────────────────
router.get('/admin/overview', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminOverview);
router.get('/admin/shipments', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminShipments);
router.post('/admin/shipments/:id/assign', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminAssignShipment);
router.patch('/admin/shipments/:id/reschedule', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminRescheduleShipment);

router.get('/admin/consolidation/candidates', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getConsolidationCandidates);
router.post('/admin/consolidate/evaluate', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminEvaluateConsolidation);
router.post('/admin/consolidate', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminConsolidate);

router.get('/admin/workers', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminWorkers);

router.get('/admin/rates', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminRates);
router.post('/admin/rates', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.saveAdminRate);
router.patch('/admin/rates/:id', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.updateAdminRate);

router.get('/admin/policies', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminPolicies);
router.put('/admin/policies', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.updateAdminPolicies);

router.get('/admin/disputes', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminDisputesAndIncidents);
router.patch('/admin/disputes/:disputeId/resolve', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminResolveDispute);
router.patch('/admin/incidents/:incidentId/resolve', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminResolveIncident);
router.patch('/admin/settlements/:id/settle', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminSettlePayout);

router.get('/admin/reports', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminReports);

export default router;

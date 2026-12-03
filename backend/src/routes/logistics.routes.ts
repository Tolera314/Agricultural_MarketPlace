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
  requireRole('BUYER', 'FARMER', 'DELIVERY_WORKER', 'TRANSPORT_PROVIDER', 'ADMIN', 'SUPERADMIN'),
  handleSingleUpload('file', uploadMemoryDocument),
  logisticsController.uploadLogisticsMedia
);

// ─── Transport Provider, Fleet & Driver Management ──────────────────────────
router.get('/providers/profile', requireAuth, logisticsController.getProviderProfile);
router.put('/providers/profile', requireAuth, requireRole('TRANSPORT_PROVIDER', 'ADMIN', 'SUPERADMIN'), logisticsController.updateProviderProfile);
router.post('/providers/register', requireAuth, requireRole('BUYER', 'FARMER', 'DELIVERY_WORKER', 'TRANSPORT_PROVIDER', 'ADMIN', 'SUPERADMIN'), logisticsController.registerProvider);

router.get(
  '/providers/vehicles',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getVehicles
);
router.post(
  '/providers/vehicles',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.addVehicle
);
router.patch(
  '/providers/vehicles/:vehicleId',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.updateVehicle
);

router.get(
  '/providers/drivers',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getDrivers
);
router.post(
  '/providers/drivers',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.addDriver
);
router.patch(
  '/providers/drivers/:driverId',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.updateDriver
);

router.get(
  '/providers/earnings',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getProviderEarnings
);
router.get(
  '/providers/shipments',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getProviderShipments
);

// ─── Shipment Lifecycle, Pickups, Milestones & Incidents ───────────────────
router.get(
  '/shipments/available',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.getAvailableShipments
);
router.post(
  '/shipments/:id/accept',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.acceptShipment
);
router.patch(
  '/shipments/:id/driver',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.reassignShipmentDriver
);
router.post(
  '/shipments/:id/reject',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
  logisticsController.rejectShipment
);
router.post(
  '/shipments/:id/milestone',
  requireAuth,
  requireRole('TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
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
  requireRole('FARMER', 'TRANSPORT_PROVIDER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'),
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

router.get('/admin/providers', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminProviders);
router.patch('/admin/providers/:id/verify', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminVerifyProvider);

router.get('/admin/vehicles', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.getAdminVehicles);
router.patch('/admin/vehicles/:id/verify', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), logisticsController.adminVerifyVehicle);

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

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/requireAuth.js';
import {
  getDashboardOverview,
  getProducts,
  updateProductStatus,
  getFarmers,
  verifyFarmer,
  getBuyers,
  updateBuyerStatus,
  getWorkers,
  verifyWorker,
  getOrders,
  getOrderById,
  updateOrderStatus,
  handleRefundOrder,
  getIntercityRoutes,
  getIntercityApprovals,
  decideIntercityApproval,
  getMarketsAndCities,
  getTransactions,
  getPaymentTransactions,
  getCashReconciliations,
  decideCashReconciliation,
  getFarmerWithdrawals,
  decideFarmerWithdrawal,
  getReports,
  getSettings,
  updatePricingRule,
  getAuditLogs,
  getModerationReports,
  getModerationReportDetail,
  moderateReportAction,
  getModerationReviews,
  moderateReviewAction,
  getSupportTickets,
  updateSupportTicket,
} from '../controllers/admin.controller.js';
import {
  handleListNotifications,
  handleMarkAllNotificationsRead,
  handleMarkSingleNotificationRead,
} from '../controllers/notification.controller.js';
import {
  handleListCategories,
  handleCreateCategory,
  handleUpdateCategory,
  handleDeleteCategory,
  handleUploadCategoryImage,
} from '../controllers/category.controller.js';
import { handleSingleUpload, uploadMemoryImage } from '../middleware/upload.js';

const router = Router();

// Protect ALL admin routes with Auth & Role check (ADMIN or SUPERADMIN)
router.use(requireAuth, requireRole('ADMIN', 'SUPERADMIN'));

// Dashboard Overview
router.get('/dashboard', getDashboardOverview);

// Products Moderation
router.get('/products', getProducts);
router.patch('/products/:id/status', updateProductStatus);

// Marketplace Categories Management (Shared with SuperAdmin)
router.get('/categories', handleListCategories);
router.post('/categories/upload-image', handleSingleUpload('file', uploadMemoryImage), handleUploadCategoryImage);
router.post('/categories', handleCreateCategory);
router.patch('/categories/:id', handleUpdateCategory);
router.delete('/categories/:id', handleDeleteCategory);

// Farmers Administration
router.get('/farmers', getFarmers);
router.patch('/farmers/:id/verify', verifyFarmer);

// Buyers Administration
router.get('/buyers', getBuyers);
router.patch('/buyers/:id/status', updateBuyerStatus);

// Delivery Workers Fleet
router.get('/workers', getWorkers);
router.patch('/workers/:id/verify', verifyWorker);

// Orders Lifecycles
router.get('/orders', getOrders);
router.get('/orders/:id', getOrderById);
router.patch('/orders/:id/status', updateOrderStatus);
router.post('/orders/:id/refund', handleRefundOrder);

// Intercity Trade Routes & Authorization
router.get('/intercity/routes', getIntercityRoutes);
router.get('/intercity/approvals', getIntercityApprovals);
router.patch('/intercity/approvals/:id', decideIntercityApproval);

// Geographic Markets & Cities
router.get('/markets', getMarketsAndCities);

// Financial Ledger, Farmer Withdrawals & COD Reconciliation
router.get('/transactions', getTransactions);
router.get('/transactions/payments', getPaymentTransactions);
router.get('/transactions/reconciliations', getCashReconciliations);
router.patch('/transactions/reconciliations/:id', decideCashReconciliation);
router.get('/withdrawals', getFarmerWithdrawals);
router.patch('/withdrawals/:id', decideFarmerWithdrawal);

// Operational & Financial Reports
router.get('/reports', getReports);

// Platform Configuration & Pricing Rules
router.get('/settings', getSettings);
router.patch('/settings/pricing-rules/:id', updatePricingRule);

// Immutable Audit Logs
router.get('/audit-logs', getAuditLogs);

// Private Safety & Content Moderation Queue
router.get('/moderation/reports', getModerationReports);
router.get('/moderation/reports/:reportId', getModerationReportDetail);
router.patch('/moderation/reports/:reportId', moderateReportAction);
router.get('/moderation/reviews', getModerationReviews);
router.patch('/moderation/reviews/:reviewId', moderateReviewAction);

// Support Tickets Triage & Reply Queue
router.get('/support-tickets', getSupportTickets);
router.patch('/support-tickets/:id', updateSupportTicket);

// Admin Notifications & Alerts
router.get('/notifications', handleListNotifications);
router.patch('/notifications/read-all', handleMarkAllNotificationsRead);
router.patch('/notifications/:id/read', handleMarkSingleNotificationRead);

export default router;

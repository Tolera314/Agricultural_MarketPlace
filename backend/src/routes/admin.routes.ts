import { Router } from 'express';
import {
  requireAuth,
  requireRole,
  requirePermission,
  requireAnyPermission,
} from '../middleware/requireAuth.js';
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
  decideCashReconciliation,
  getReports,
  getSettings,
  updatePricingRule,
  getAuditLogs,
  getModerationReports,
  getModerationReportDetail,
  moderateReportAction,
  moderateReviewAction,
  getSupportTickets,
  updateSupportTicket,
} from '../controllers/admin.controller.js';
import {
  handleListCategories,
  handleCreateCategory,
  handleUpdateCategory,
  handleDeleteCategory,
} from '../controllers/category.controller.js';

const router = Router();

// Protect ALL admin routes with Auth & Role check (ADMIN or SUPERADMIN)
router.use(requireAuth, requireRole('ADMIN', 'SUPERADMIN'));

// Dashboard Overview
router.get('/dashboard', requirePermission('admin:dashboard:read'), getDashboardOverview);

// Products Moderation
router.get('/products', requirePermission('admin:products:moderate'), getProducts);
router.patch('/products/:id/status', requirePermission('admin:products:moderate'), updateProductStatus);

// Marketplace Categories Management (Shared with SuperAdmin)
router.get('/categories', requireAnyPermission('admin:categories:manage', 'admin:products:moderate'), handleListCategories);
router.post('/categories', requirePermission('admin:categories:manage'), handleCreateCategory);
router.patch('/categories/:id', requirePermission('admin:categories:manage'), handleUpdateCategory);
router.delete('/categories/:id', requirePermission('admin:categories:manage'), handleDeleteCategory);

// Farmers Administration
router.get('/farmers', requirePermission('admin:farmers:verify'), getFarmers);
router.patch('/farmers/:id/verify', requirePermission('admin:farmers:verify'), verifyFarmer);

// Buyers Administration
router.get('/buyers', requirePermission('admin:buyers:manage'), getBuyers);
router.patch('/buyers/:id/status', requirePermission('admin:buyers:manage'), updateBuyerStatus);

// Delivery Workers Fleet
router.get('/workers', requirePermission('admin:workers:verify'), getWorkers);
router.patch('/workers/:id/verify', requirePermission('admin:workers:verify'), verifyWorker);

// Orders Lifecycles
router.get('/orders', requirePermission('admin:orders:read'), getOrders);
router.get('/orders/:id', requirePermission('admin:orders:read'), getOrderById);
router.patch('/orders/:id/status', requirePermission('admin:orders:manage'), updateOrderStatus);
router.post('/orders/:id/refund', requirePermission('admin:orders:manage'), handleRefundOrder);

// Intercity Trade Routes & Authorization
router.get('/intercity/routes', requirePermission('admin:logistics:manage'), getIntercityRoutes);
router.get('/intercity/approvals', requirePermission('admin:logistics:manage'), getIntercityApprovals);
router.patch('/intercity/approvals/:id', requirePermission('admin:logistics:manage'), decideIntercityApproval);

// Geographic Markets & Cities
router.get('/markets', requirePermission('admin:logistics:manage'), getMarketsAndCities);

// Financial Ledger & COD Reconciliation
router.get('/transactions', requirePermission('admin:transactions:read'), getTransactions);
router.patch('/transactions/reconciliations/:id', requirePermission('admin:transactions:reconcile'), decideCashReconciliation);

// Operational & Financial Reports
router.get('/reports', requirePermission('admin:reports:moderate'), getReports);

// Platform Configuration & Pricing Rules
// Ordinary Admins can inspect settings read-only; mutating global pricing rules is strictly SuperAdmin-only.
router.get('/settings', requirePermission('admin:settings:read'), getSettings);
router.patch('/settings/pricing-rules/:id', requireRole('SUPERADMIN'), updatePricingRule);

// Immutable Audit Logs
router.get('/audit-logs', requirePermission('admin:audit:read'), getAuditLogs);

// Private Safety & Content Moderation Queue
router.get('/moderation/reports', requirePermission('admin:reports:moderate'), getModerationReports);
router.get('/moderation/reports/:reportId', requirePermission('admin:reports:moderate'), getModerationReportDetail);
router.patch('/moderation/reports/:reportId', requirePermission('admin:reports:moderate'), moderateReportAction);
router.patch('/moderation/reviews/:reviewId', requirePermission('admin:reports:moderate'), moderateReviewAction);

// Support Tickets Triage & Reply Queue
router.get('/support-tickets', requirePermission('admin:reports:moderate'), getSupportTickets);
router.patch('/support-tickets/:id', requirePermission('admin:reports:moderate'), updateSupportTicket);

export default router;

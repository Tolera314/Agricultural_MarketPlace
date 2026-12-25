import { Router } from 'express';
import {
  requireAuth,
  requireRole,
  requirePermission,
  requireAnyPermission,
} from '../middleware/requireAuth.js';
import {
  getDashboardOverview,
  getUsers,
  getUserById,
  updateUserStatus,
  getProducts,
  getProductById,
  updateProductStatus,
  getFarmers,
  getFarmerById,
  verifyFarmer,
  getBuyers,
  getBuyerById,
  updateBuyerStatus,
  getWorkers,
  getWorkerById,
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
  getDisputes,
  resolveDispute,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  sendAnnouncement,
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

// Unified User Management
router.get('/users', requirePermission('admin:users:read'), getUsers);
router.get('/users/:id', requirePermission('admin:users:read'), getUserById);
router.patch('/users/:id/status', requirePermission('admin:users:manage'), updateUserStatus);

// Products Moderation
router.get('/products', requirePermission('admin:products:moderate'), getProducts);
router.get('/products/:id', requirePermission('admin:products:moderate'), getProductById);
router.patch('/products/:id/status', requirePermission('admin:products:moderate'), updateProductStatus);

// Marketplace Categories Management (Shared with SuperAdmin)
router.get('/categories', requireAnyPermission('admin:categories:manage', 'admin:products:moderate'), handleListCategories);
router.post('/categories', requirePermission('admin:categories:manage'), handleCreateCategory);
router.patch('/categories/:id', requirePermission('admin:categories:manage'), handleUpdateCategory);
router.delete('/categories/:id', requirePermission('admin:categories:manage'), handleDeleteCategory);

// Farmers Administration
router.get('/farmers', requirePermission('admin:farmers:verify'), getFarmers);
router.get('/farmers/:id', requirePermission('admin:farmers:verify'), getFarmerById);
router.patch('/farmers/:id/verify', requirePermission('admin:farmers:verify'), verifyFarmer);

// Buyers Administration
router.get('/buyers', requirePermission('admin:buyers:manage'), getBuyers);
router.get('/buyers/:id', requirePermission('admin:buyers:manage'), getBuyerById);
router.patch('/buyers/:id/status', requirePermission('admin:buyers:manage'), updateBuyerStatus);

// Delivery Workers Fleet
router.get('/workers', requirePermission('admin:workers:verify'), getWorkers);
router.get('/workers/:id', requirePermission('admin:workers:verify'), getWorkerById);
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

// Order Disputes Queue
router.get('/disputes', requirePermission('admin:disputes:manage'), getDisputes);
router.patch('/disputes/:id/resolve', requirePermission('admin:disputes:manage'), resolveDispute);

// Administrative Notifications & Announcements
router.get('/notifications', getNotifications);
router.post('/notifications/read-all', markAllNotificationsRead);
router.patch('/notifications/:id/read', markNotificationRead);
router.post('/notifications/announce', requirePermission('admin:notifications:send'), sendAnnouncement);

export default router;

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/requireAuth.js';
import {
  getDashboardOverview,
  getUsers,
  verifyFarmer,
  verifyWorker,
  provisionAdministrator,
  updateUserRole,
  updateUserStatus,
  revokeUserSessions,
  getSettings,
  updateSettings,
  getMarketsAndCities,
  createCity,
  createMarket,
  updateMarket,
  getIntercityRoutes,
  createIntercityRoute,
  updateIntercityRoute,
  getPricingRules,
  createPricingRule,
  updatePricingRule,
  getReports,
  getAuditLogs,
  getSecurityOverview,
  getDatabaseHealth,
  triggerBackup,
  handleGetAbout,
  handleUpdateAbout,
  handleListSuperadminMedia,
  handleUploadSuperadminMedia,
} from '../controllers/superadmin.controller.js';
import {
  handleListCategories,
  handleCreateCategory,
  handleUpdateCategory,
  handleDeleteCategory,
  handleUploadCategoryImage,
} from '../controllers/category.controller.js';
import {
  handleListNotifications,
  handleMarkAllNotificationsRead,
  handleMarkSingleNotificationRead,
} from '../controllers/notification.controller.js';
import { handleSingleUpload, uploadMemoryImage } from '../middleware/upload.js';

const router = Router();

// ─── PUBLIC: About page content (readable by anyone) ─────────────────────────
router.get('/about', handleGetAbout);

// ─── STRICT SUPERADMIN AUTHORIZATION ─────────────────────────────────────────
// Requires valid authentication AND strictly the SUPERADMIN role.
// Any non-superadmin (including ordinary ADMIN) will receive 403 Forbidden.
router.use(requireAuth, requireRole('SUPERADMIN'));

// 1. Dashboard Overview
router.get('/dashboard', getDashboardOverview);

// 2. Users & Roles Governance
router.get('/users', getUsers);
router.patch('/farmers/:id/verify', verifyFarmer);
router.patch('/workers/:id/verify', verifyWorker);
router.post('/users/provision', provisionAdministrator);
router.patch('/users/:id/role', updateUserRole);
router.patch('/users/:id/status', updateUserStatus);
router.post('/users/:id/revoke-sessions', revokeUserSessions);

// 3. System Settings & Transaction Limits
router.get('/settings', getSettings);
router.patch('/settings', updateSettings);
// 3b. About Page Content (superadmin editable) & Cloudinary Media Library
router.patch('/about', handleUpdateAbout);
router.get('/media', handleListSuperadminMedia);
router.post('/media/upload', handleSingleUpload('file', uploadMemoryImage), handleUploadSuperadminMedia);

// 4. Geographic Regions & Markets
router.get('/markets', getMarketsAndCities);
router.post('/cities', createCity);
router.post('/markets', createMarket);
router.patch('/markets/:id', updateMarket);

// 4b. Marketplace Categories Management (Unified with Admin)
router.get('/categories', handleListCategories);
router.post('/categories/upload-image', handleSingleUpload('file', uploadMemoryImage), handleUploadCategoryImage);
router.post('/categories', handleCreateCategory);
router.patch('/categories/:id', handleUpdateCategory);
router.delete('/categories/:id', handleDeleteCategory);

// 5. Intercity Trading Routes
router.get('/routes', getIntercityRoutes);
router.post('/routes', createIntercityRoute);
router.patch('/routes/:id', updateIntercityRoute);

// 6. Commissions & Fees (Pricing Rules)
router.get('/commissions', getPricingRules);
router.post('/commissions', createPricingRule);
router.patch('/commissions/:id', updatePricingRule);

// 7. Platform Reports & Analytics
router.get('/reports', getReports);

// 8. Audit Logs
router.get('/audit-logs', getAuditLogs);

// 9. Security Oversight
router.get('/security', getSecurityOverview);

// 10. Database Health & Backups
router.get('/backup/health', getDatabaseHealth);
router.post('/backup/snapshot', triggerBackup);

// 11. SuperAdmin Notifications & Alerts
router.get('/notifications', handleListNotifications);
router.patch('/notifications/read-all', handleMarkAllNotificationsRead);
router.patch('/notifications/:id/read', handleMarkSingleNotificationRead);

export default router;


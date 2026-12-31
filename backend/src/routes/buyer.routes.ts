import { Router } from 'express';
import { requireAuth, requireRole, optionalAuth } from '../middleware/requireAuth.js';
import {
  handleGetDashboard,
  handleGetPublicOverview,
  handleGetPublicTestimonials,
  handleGetNearbyFarmers,
  handleGetFarmerProfile,
  handleSearchProducts,
  handleGetProductDetails,
  handleGetCategories,
  handleCalculateCheckout,
  handleGetCart,
  handleReplaceCart,
  handleSyncCart,
  handleClearCart,
  handleCreateOrder,
  handleGetOrders,
  handleGetOrderDetails,
  handleCancelOrder,
  handleGetDeliveryTracking,
  handleGetAddresses,
  handleCreateAddress,
  handleUpdateAddress,
  handleDeleteAddress,
  handleToggleSavedFarmer,
  handleGetSavedFarmers,
  handleToggleFavorite,
  handleGetFavorites,
  handleGetNotifications,
  handleMarkNotificationRead,
  handleCreateSupportTicket,
} from '../controllers/buyer.controller.js';
import { handleMarkAllNotificationsRead } from '../controllers/notification.controller.js';

const router = Router();

// ============================================================
// 1. Public Guest Browsing Endpoints (No forced login or wall)
// ============================================================
router.get('/public-overview', optionalAuth, handleGetPublicOverview);
router.get('/testimonials', optionalAuth, handleGetPublicTestimonials);
router.get('/products', optionalAuth, handleSearchProducts);
router.get('/products/:productId', optionalAuth, handleGetProductDetails);
router.get('/farmers', optionalAuth, handleGetNearbyFarmers);
router.get('/farmers/nearby', optionalAuth, handleGetNearbyFarmers);
router.get('/farmers/:farmerId', optionalAuth, handleGetFarmerProfile);
router.get('/categories', optionalAuth, handleGetCategories);
router.post('/checkout/calculate', optionalAuth, handleCalculateCheckout);

// ============================================================
// 2. Authenticated Buyer Actions (Strict RBAC: BUYER role required)
// ============================================================
// Personal Buyer Dashboard Overview (Protected: No unauthenticated preview)
router.get('/dashboard', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetDashboard);

// Synchronized Cart Persistence & Guest Merge
router.get('/cart', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetCart);
router.put('/cart', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleReplaceCart);
router.post('/cart/sync', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleSyncCart);
router.delete('/cart', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleClearCart);

// Orders & Checkout (Protected)
router.post('/orders', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleCreateOrder);
router.get('/orders', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetOrders);
router.get('/orders/:orderId', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetOrderDetails);
router.post('/orders/:orderId/cancel', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleCancelOrder);
router.get('/orders/:orderId/tracking', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetDeliveryTracking);

// Delivery Addresses
router.get('/addresses', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetAddresses);
router.post('/addresses', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleCreateAddress);
router.put('/addresses/:addressId', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleUpdateAddress);
router.delete('/addresses/:addressId', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleDeleteAddress);

// Saved Farmers & Favorites
router.get('/saved-farmers', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetSavedFarmers);
router.post('/saved-farmers/:farmerId/toggle', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleToggleSavedFarmer);
router.get('/favorites', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetFavorites);
router.post('/favorites/:listingId/toggle', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleToggleFavorite);

// Notifications & Support
router.get('/notifications', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleGetNotifications);
router.patch('/notifications/read-all', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleMarkAllNotificationsRead);
router.patch('/notifications/:notifId/read', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleMarkNotificationRead);
router.post('/support', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), handleCreateSupportTicket);

export default router;

import { Router } from 'express';
import { requireAuth, requireRole, optionalAuth } from '../middleware/requireAuth.js';
import { ratingRateLimiter } from '../middleware/rateLimiter.js';
import { getOrderRatingEligibility, submitFarmerRating, submitDeliveryWorkerRating, updateMyRating, getFarmerRatings, getDeliveryWorkerRatings, } from '../controllers/rating.controller.js';
const router = Router();
// Public / optionalAuth rating profiles & review lists (separated strictly by targetRole)
router.get('/farmers/:farmerId', optionalAuth, getFarmerRatings);
router.get('/workers/:workerId', optionalAuth, getDeliveryWorkerRatings);
// Authenticated buyer rating eligibility & submission
router.get('/eligibility/:orderId', requireAuth, requireRole('BUYER', 'ADMIN', 'SUPERADMIN'), getOrderRatingEligibility);
router.post('/farmer', requireAuth, requireRole('BUYER'), ratingRateLimiter, submitFarmerRating);
router.post('/delivery-worker', requireAuth, requireRole('BUYER'), ratingRateLimiter, submitDeliveryWorkerRating);
router.patch('/:reviewId', requireAuth, requireRole('BUYER'), ratingRateLimiter, updateMyRating);
export default router;
//# sourceMappingURL=rating.routes.js.map
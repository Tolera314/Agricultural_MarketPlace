import { RatingTargetRole } from '@prisma/client';
import { RatingService } from '../services/rating.service.js';
export async function getOrderRatingEligibility(req, res, next) {
    try {
        const customerId = req.auth.sub;
        const orderId = String(req.params.orderId || '');
        const data = await RatingService.getOrderRatingEligibility(customerId, orderId);
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function submitFarmerRating(req, res, next) {
    try {
        const customerId = req.auth.sub;
        const { orderId, farmerId, targetUserId, rating, review, comment, listingId } = req.body || {};
        const resolvedTargetId = String(farmerId || targetUserId || '');
        const data = await RatingService.submitTransactionRating({
            customerId,
            orderId: String(orderId || ''),
            targetUserId: resolvedTargetId,
            targetRole: RatingTargetRole.FARMER,
            rating,
            review: review ?? comment ?? null,
            listingId: listingId ? String(listingId) : null,
        });
        return res.status(201).json({
            success: true,
            message: 'Your farmer rating has been submitted successfully.',
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function submitDeliveryWorkerRating(req, res, next) {
    try {
        const customerId = req.auth.sub;
        const { orderId, workerId, deliveryWorkerId, targetUserId, rating, review, comment } = req.body || {};
        const resolvedTargetId = String(workerId || deliveryWorkerId || targetUserId || '');
        const data = await RatingService.submitTransactionRating({
            customerId,
            orderId: String(orderId || ''),
            targetUserId: resolvedTargetId,
            targetRole: RatingTargetRole.DELIVERY_WORKER,
            rating,
            review: review ?? comment ?? null,
        });
        return res.status(201).json({
            success: true,
            message: 'Your delivery worker rating has been submitted successfully.',
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function updateMyRating(req, res, next) {
    try {
        const customerId = req.auth.sub;
        const reviewId = String(req.params.reviewId || '');
        const { rating, review, comment } = req.body || {};
        const data = await RatingService.updateMyRating(customerId, reviewId, {
            ...(rating !== undefined ? { rating } : {}),
            ...(review !== undefined || comment !== undefined ? { review: review ?? comment } : {}),
        });
        return res.json({
            success: true,
            message: 'Your rating has been updated.',
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function getFarmerRatings(req, res, next) {
    try {
        const farmerId = String(req.params.farmerId || '');
        const page = req.query.page ? Number(req.query.page) : 1;
        const limit = req.query.limit ? Number(req.query.limit) : 10;
        const data = await RatingService.getFarmerRatings(farmerId, { page, limit });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function getDeliveryWorkerRatings(req, res, next) {
    try {
        const workerId = String(req.params.workerId || '');
        const page = req.query.page ? Number(req.query.page) : 1;
        const limit = req.query.limit ? Number(req.query.limit) : 10;
        const data = await RatingService.getDeliveryWorkerRatings(workerId, { page, limit });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
//# sourceMappingURL=rating.controller.js.map
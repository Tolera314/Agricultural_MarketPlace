import { RatingTargetRole, ReviewStatus, Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import cacheService from '../config/redis.js';
import { ValidationError, ForbiddenError, NotFoundError, ConflictError, BusinessRuleError, } from '../utils/errors.js';
const DEFAULT_EDIT_WINDOW_HOURS = 48;
const RATING_SUMMARY_CACHE_TTL_SECONDS = 300;
function summaryCacheKey(targetUserId, targetRole) {
    return `rating:summary:${targetRole}:${targetUserId}`;
}
function getEditWindowHours() {
    const raw = Number(process.env.RATING_EDIT_WINDOW_HOURS);
    return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_EDIT_WINDOW_HOURS;
}
function emptyDistribution() {
    return { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
}
function sanitizeOptionalReview(raw) {
    if (raw === undefined || raw === null)
        return null;
    const cleaned = String(raw).replace(/\u0000/g, '').trim();
    if (!cleaned)
        return null;
    if (cleaned.length > 1500) {
        throw new ValidationError('Written review must be 1,500 characters or fewer.', 'review', undefined, 'REVIEW_TOO_LONG');
    }
    return cleaned;
}
function validateStarRating(raw) {
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 1 || num > 5) {
        throw new ValidationError('Rating must be a whole number from 1 to 5 stars.', 'rating', undefined, 'INVALID_RATING_VALUE');
    }
    return num;
}
function buildRoleFilter(targetUserId, targetRole) {
    return {
        status: ReviewStatus.PUBLISHED,
        targetUserId,
        targetRole,
    };
}
async function resolveFarmerUserId(farmerIdOrProfileId) {
    const profile = await prisma.farmerProfile.findFirst({
        where: {
            OR: [{ userId: farmerIdOrProfileId }, { id: farmerIdOrProfileId }],
        },
        select: { userId: true },
    });
    return profile?.userId ?? null;
}
export class RatingService {
    /** Invalidate cached rating summary for a farmer or delivery worker */
    static async invalidateRatingCache(targetUserId, targetRole) {
        if (!targetUserId)
            return;
        if (targetRole) {
            await cacheService.del(summaryCacheKey(targetUserId, targetRole));
            return;
        }
        await Promise.all([
            cacheService.del(summaryCacheKey(targetUserId, RatingTargetRole.FARMER)),
            cacheService.del(summaryCacheKey(targetUserId, RatingTargetRole.DELIVERY_WORKER)),
        ]);
    }
    /** Single source of truth: aggregate average + 5★..1★ breakdown from PUBLISHED reviews only (Redis cached) */
    static async getRatingSummary(targetUserId, targetRole) {
        const cacheKey = summaryCacheKey(targetUserId, targetRole);
        const cached = await cacheService.get(cacheKey);
        if (cached && typeof cached.totalReviews === 'number' && cached.distribution) {
            return cached;
        }
        const groups = await prisma.review.groupBy({
            by: ['rating'],
            where: buildRoleFilter(targetUserId, targetRole),
            _count: { rating: true },
        });
        const distribution = emptyDistribution();
        let totalReviews = 0;
        let sum = 0;
        for (const g of groups) {
            const stars = Number(g.rating);
            const count = Number(g._count.rating || 0);
            if (stars >= 1 && stars <= 5 && count > 0) {
                distribution[stars] += count;
                totalReviews += count;
                sum += stars * count;
            }
        }
        const summary = {
            averageRating: totalReviews > 0 ? Number((sum / totalReviews).toFixed(1)) : null,
            totalReviews,
            distribution,
        };
        await cacheService.set(cacheKey, summary, RATING_SUMMARY_CACHE_TTL_SECONDS);
        return summary;
    }
    /** Batch farmer summary lookup for directory/search endpoints (Upstash cached + single DB miss query) */
    static async getFarmerSummariesBatch(farmerUserIds) {
        const uniqueIds = Array.from(new Set(farmerUserIds.filter(Boolean)));
        const result = new Map();
        if (uniqueIds.length === 0)
            return result;
        const cacheChecks = await Promise.all(uniqueIds.map(async (id) => ({
            id,
            cached: await cacheService.get(summaryCacheKey(id, RatingTargetRole.FARMER)),
        })));
        const uncachedIds = [];
        for (const entry of cacheChecks) {
            if (entry.cached && typeof entry.cached.totalReviews === 'number' && entry.cached.distribution) {
                result.set(entry.id, entry.cached);
            }
            else {
                result.set(entry.id, {
                    averageRating: null,
                    totalReviews: 0,
                    distribution: emptyDistribution(),
                });
                uncachedIds.push(entry.id);
            }
        }
        if (uncachedIds.length === 0)
            return result;
        const rows = await prisma.review.findMany({
            where: {
                status: ReviewStatus.PUBLISHED,
                targetUserId: { in: uncachedIds },
                targetRole: RatingTargetRole.FARMER,
            },
            select: {
                targetUserId: true,
                rating: true,
            },
        });
        const sums = new Map();
        for (const row of rows) {
            const ownerId = row.targetUserId;
            if (!ownerId || !result.has(ownerId))
                continue;
            const summary = result.get(ownerId);
            const stars = Number(row.rating);
            if (stars >= 1 && stars <= 5) {
                summary.distribution[stars] += 1;
                summary.totalReviews += 1;
                sums.set(ownerId, (sums.get(ownerId) || 0) + stars);
            }
        }
        await Promise.all(uncachedIds.map(async (id) => {
            const summary = result.get(id);
            if (summary.totalReviews > 0) {
                summary.averageRating = Number(((sums.get(id) || 0) / summary.totalReviews).toFixed(1));
            }
            await cacheService.set(summaryCacheKey(id, RatingTargetRole.FARMER), summary, RATING_SUMMARY_CACHE_TTL_SECONDS);
        }));
        return result;
    }
    /** Submit verified customer rating for a farmer or delivery worker on a completed order */
    static async submitTransactionRating(params) {
        const ratingValue = validateStarRating(params.rating);
        const reviewText = sanitizeOptionalReview(params.review);
        if (!params.orderId || !params.targetUserId) {
            throw new ValidationError('Order ID and target user ID are required.', 'orderId');
        }
        const order = await prisma.order.findUnique({
            where: { id: params.orderId },
            include: {
                items: {
                    include: {
                        listing: { select: { id: true, farmerId: true, name: true } },
                    },
                },
                childOrders: {
                    include: {
                        items: {
                            include: {
                                listing: { select: { id: true, farmerId: true, name: true } },
                            },
                        },
                        deliveryJob: {
                            select: { id: true, assignedWorker: true, status: true },
                        },
                        shipmentOrders: {
                            include: {
                                shipment: { select: { id: true, assignedWorkerId: true, status: true } },
                            },
                        },
                    },
                },
                deliveryJob: {
                    select: { id: true, assignedWorker: true, status: true },
                },
                shipmentOrders: {
                    include: {
                        shipment: { select: { id: true, assignedWorkerId: true, status: true } },
                    },
                },
            },
        });
        if (!order) {
            throw new NotFoundError('order', 'ORDER_NOT_FOUND');
        }
        if (order.buyerId !== params.customerId) {
            throw new ForbiddenError('You can only rate participants from orders you placed.', 'ORDER_OWNERSHIP_REQUIRED');
        }
        // Reject cancelled/incomplete orders cleanly
        if (order.status !== 'DELIVERED' && order.status !== 'PARTIALLY_DELIVERED') {
            const roleLabel = params.targetRole === RatingTargetRole.DELIVERY_WORKER ? 'delivery worker' : 'farmer';
            throw new BusinessRuleError(`You can rate this ${roleLabel} after your order is completed.`, 'ORDER_NOT_COMPLETED', 'orderId', 400);
        }
        const effectiveItems = order.isParentOrder && order.childOrders.length > 0
            ? order.childOrders.flatMap((c) => c.items.map((it) => ({ ...it, _parentChildStatus: c.status })))
            : order.items.map((it) => ({ ...it, _parentChildStatus: order.status }));
        let resolvedListingId = null;
        if (params.targetRole === RatingTargetRole.FARMER) {
            const matchingItems = effectiveItems.filter((it) => it.listing.farmerId === params.targetUserId);
            if (matchingItems.length === 0) {
                throw new ForbiddenError('This farmer did not supply products in the specified order.', 'UNRELATED_FARMER');
            }
            if (!matchingItems.some((it) => it._parentChildStatus === 'DELIVERED' || it._parentChildStatus === 'PARTIALLY_DELIVERED')) {
                throw new BusinessRuleError('You can rate this farmer after their delivery portion is completed.', 'ORDER_NOT_COMPLETED', 'orderId', 400);
            }
            if (params.listingId) {
                const specificItem = matchingItems.find((it) => it.listingId === params.listingId);
                if (!specificItem) {
                    throw new ValidationError('Selected product listing does not match this order and farmer.', 'listingId');
                }
                resolvedListingId = specificItem.listingId;
            }
            else {
                resolvedListingId = matchingItems[0]?.listingId ?? null;
            }
        }
        else {
            const candidateJobs = order.isParentOrder && order.childOrders.length > 0
                ? order.childOrders.map((c) => c.deliveryJob).filter(Boolean)
                : order.deliveryJob
                    ? [order.deliveryJob]
                    : [];
            const candidateShipments = order.isParentOrder && order.childOrders.length > 0
                ? order.childOrders.flatMap((c) => c.shipmentOrders)
                : order.shipmentOrders;
            const localDelivered = candidateJobs.some((j) => j?.assignedWorker === params.targetUserId && j?.status === 'DELIVERED');
            const intercityDelivered = candidateShipments.some((so) => so.shipment.assignedWorkerId === params.targetUserId &&
                so.shipment.status === 'DELIVERED');
            if (!localDelivered && !intercityDelivered) {
                const assignedButIncomplete = candidateJobs.some((j) => j?.assignedWorker === params.targetUserId) ||
                    candidateShipments.some((so) => so.shipment.assignedWorkerId === params.targetUserId);
                if (assignedButIncomplete) {
                    throw new BusinessRuleError('You can rate this delivery worker after your delivery is completed.', 'DELIVERY_NOT_COMPLETED', 'orderId', 400);
                }
                throw new ForbiddenError('This delivery worker was not assigned to fulfill this order.', 'UNRELATED_DELIVERY_WORKER');
            }
        }
        const existing = await prisma.review.findFirst({
            where: {
                reviewerId: params.customerId,
                orderId: order.id,
                targetUserId: params.targetUserId,
            },
            select: { id: true },
        });
        if (existing) {
            const targetNoun = params.targetRole === RatingTargetRole.DELIVERY_WORKER ? 'delivery worker' : 'farmer';
            throw new ConflictError(`You have already rated this ${targetNoun} for this order.`, 'DUPLICATE_RATING');
        }
        let created;
        try {
            created = await prisma.$transaction(async (tx) => {
                const rev = await tx.review.create({
                    data: {
                        reviewerId: params.customerId,
                        orderId: order.id,
                        targetUserId: params.targetUserId,
                        targetRole: params.targetRole,
                        listingId: resolvedListingId,
                        rating: ratingValue,
                        comment: reviewText,
                        isVerified: true,
                        status: ReviewStatus.PUBLISHED,
                    },
                    include: {
                        reviewer: {
                            select: {
                                id: true,
                                fullName: true,
                                userProfile: { select: { avatarUrl: true } },
                            },
                        },
                        listing: { select: { id: true, name: true } },
                    },
                });
                return rev;
            });
        }
        catch (err) {
            if (err?.code === 'P2002') {
                const targetNoun = params.targetRole === RatingTargetRole.DELIVERY_WORKER ? 'delivery worker' : 'farmer';
                throw new ConflictError(`You have already rated this ${targetNoun} for this order.`, 'DUPLICATE_RATING');
            }
            throw err;
        }
        await RatingService.invalidateRatingCache(params.targetUserId, params.targetRole);
        const summary = await RatingService.getRatingSummary(params.targetUserId, params.targetRole);
        return {
            review: {
                id: created.id,
                orderId: created.orderId,
                targetUserId: created.targetUserId,
                targetRole: created.targetRole,
                rating: created.rating,
                review: created.comment,
                status: created.status,
                isVerified: created.isVerified,
                createdAt: created.createdAt,
                updatedAt: created.updatedAt,
                reviewer: {
                    id: created.reviewer.id,
                    fullName: created.reviewer.fullName,
                    avatarUrl: created.reviewer.userProfile?.avatarUrl ?? null,
                },
                productName: created.listing?.name ?? null,
            },
            summary,
        };
    }
    /** Allow customer to edit their published rating within the allowed edit window */
    static async updateMyRating(customerId, reviewId, input) {
        const existing = await prisma.review.findUnique({
            where: { id: reviewId },
        });
        if (!existing) {
            throw new NotFoundError('rating', 'RATING_NOT_FOUND');
        }
        if (existing.reviewerId !== customerId) {
            throw new ForbiddenError('You can only update your own submitted ratings.', 'RATING_OWNERSHIP_REQUIRED');
        }
        if (existing.status !== ReviewStatus.PUBLISHED) {
            throw new BusinessRuleError('This rating has been moderated or hidden and can no longer be edited.', 'RATING_NOT_EDITABLE', undefined, 403);
        }
        const windowHours = getEditWindowHours();
        const ageMs = Date.now() - new Date(existing.createdAt).getTime();
        if (ageMs > windowHours * 3600 * 1000) {
            throw new BusinessRuleError(`Ratings can only be edited within ${windowHours} hours of submission.`, 'RATING_EDIT_WINDOW_EXPIRED', undefined, 400);
        }
        const nextRating = input.rating !== undefined ? validateStarRating(input.rating) : existing.rating;
        const nextComment = input.review !== undefined ? sanitizeOptionalReview(input.review) : existing.comment;
        const updated = await prisma.review.update({
            where: { id: reviewId },
            data: {
                rating: nextRating,
                comment: nextComment,
            },
        });
        const role = existing.targetRole || RatingTargetRole.FARMER;
        if (existing.targetUserId) {
            await RatingService.invalidateRatingCache(existing.targetUserId, role);
        }
        const summary = existing.targetUserId
            ? await RatingService.getRatingSummary(existing.targetUserId, role)
            : null;
        return {
            review: {
                id: updated.id,
                orderId: updated.orderId,
                targetUserId: updated.targetUserId,
                targetRole: updated.targetRole,
                rating: updated.rating,
                review: updated.comment,
                status: updated.status,
                createdAt: updated.createdAt,
                updatedAt: updated.updatedAt,
            },
            summary,
        };
    }
    /** Determine rating eligibility for farmers and assigned delivery worker on a buyer order */
    static async getOrderRatingEligibility(customerId, orderId) {
        const order = await prisma.order.findUnique({
            where: { id: orderId },
            include: {
                items: {
                    include: {
                        listing: {
                            include: {
                                farmer: {
                                    select: {
                                        id: true,
                                        fullName: true,
                                        userProfile: { select: { avatarUrl: true } },
                                        farmerProfile: { select: { farmName: true } },
                                    },
                                },
                            },
                        },
                    },
                },
                childOrders: {
                    include: {
                        items: {
                            include: {
                                listing: {
                                    include: {
                                        farmer: {
                                            select: {
                                                id: true,
                                                fullName: true,
                                                userProfile: { select: { avatarUrl: true } },
                                                farmerProfile: { select: { farmName: true } },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                        deliveryJob: {
                            include: {
                                worker: {
                                    select: {
                                        id: true,
                                        fullName: true,
                                        userProfile: { select: { avatarUrl: true } },
                                        deliveryProfile: { select: { vehicleType: true } },
                                    },
                                },
                            },
                        },
                        shipmentOrders: {
                            include: {
                                shipment: {
                                    include: {
                                        worker: {
                                            select: {
                                                id: true,
                                                fullName: true,
                                                userProfile: { select: { avatarUrl: true } },
                                                deliveryProfile: { select: { vehicleType: true } },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                deliveryJob: {
                    include: {
                        worker: {
                            select: {
                                id: true,
                                fullName: true,
                                userProfile: { select: { avatarUrl: true } },
                                deliveryProfile: { select: { vehicleType: true } },
                            },
                        },
                    },
                },
                shipmentOrders: {
                    include: {
                        shipment: {
                            include: {
                                worker: {
                                    select: {
                                        id: true,
                                        fullName: true,
                                        userProfile: { select: { avatarUrl: true } },
                                        deliveryProfile: { select: { vehicleType: true } },
                                    },
                                },
                            },
                        },
                    },
                },
                reviews: {
                    where: { reviewerId: customerId },
                    select: {
                        id: true,
                        targetUserId: true,
                        targetRole: true,
                        rating: true,
                        comment: true,
                        status: true,
                        createdAt: true,
                    },
                },
            },
        });
        if (!order) {
            throw new NotFoundError('order', 'ORDER_NOT_FOUND');
        }
        if (order.buyerId !== customerId) {
            throw new ForbiddenError('You are not authorized to inspect ratings for this order.', 'ORDER_OWNERSHIP_REQUIRED');
        }
        const orderCompleted = order.status === 'DELIVERED' || order.status === 'PARTIALLY_DELIVERED';
        const existingByTarget = new Map();
        for (const r of order.reviews) {
            if (r.targetUserId) {
                existingByTarget.set(`${r.targetUserId}:${r.targetRole || 'FARMER'}`, r);
            }
        }
        const scopedItems = order.isParentOrder && order.childOrders.length > 0
            ? order.childOrders.flatMap((c) => c.items.map((it) => ({
                ...it,
                _childCompleted: c.status === 'DELIVERED' || c.status === 'PARTIALLY_DELIVERED',
            })))
            : order.items.map((it) => ({ ...it, _childCompleted: orderCompleted }));
        // Distinct farmers participating in this order
        const farmerMap = new Map();
        for (const item of scopedItems) {
            const f = item.listing.farmer;
            if (!farmerMap.has(f.id)) {
                const existing = existingByTarget.get(`${f.id}:FARMER`) ?? null;
                farmerMap.set(f.id, {
                    userId: f.id,
                    fullName: f.fullName,
                    farmName: f.farmerProfile?.farmName || f.fullName,
                    avatarUrl: f.userProfile?.avatarUrl ?? null,
                    primaryListingId: item.listingId,
                    canRate: item._childCompleted && !existing,
                    existingRating: existing,
                });
            }
        }
        const effectiveJob = order.deliveryJob ||
            (order.isParentOrder ? order.childOrders.find((c) => c.deliveryJob?.worker)?.deliveryJob : null);
        const effectiveShipmentOrder = order.shipmentOrders.find((so) => so.shipment.worker) ||
            (order.isParentOrder
                ? order.childOrders.flatMap((c) => c.shipmentOrders).find((so) => so.shipment.worker)
                : undefined);
        // Assigned delivery worker (local DeliveryJob or Intercity Shipment)
        let deliveryWorker = null;
        if (effectiveJob?.worker) {
            const w = effectiveJob.worker;
            const existing = existingByTarget.get(`${w.id}:DELIVERY_WORKER`) ?? null;
            const delivered = effectiveJob.status === 'DELIVERED';
            deliveryWorker = {
                userId: w.id,
                fullName: w.fullName,
                vehicleType: w.deliveryProfile?.vehicleType || null,
                avatarUrl: w.userProfile?.avatarUrl ?? null,
                deliveryCompleted: delivered,
                canRate: delivered && !existing,
                existingRating: existing,
            };
        }
        else if (effectiveShipmentOrder?.shipment.worker) {
            const w = effectiveShipmentOrder.shipment.worker;
            const existing = existingByTarget.get(`${w.id}:DELIVERY_WORKER`) ?? null;
            const delivered = effectiveShipmentOrder.shipment.status === 'DELIVERED';
            deliveryWorker = {
                userId: w.id,
                fullName: w.fullName,
                vehicleType: w.deliveryProfile?.vehicleType || null,
                avatarUrl: w.userProfile?.avatarUrl ?? null,
                deliveryCompleted: delivered,
                canRate: delivered && !existing,
                existingRating: existing,
            };
        }
        return {
            orderId: order.id,
            orderStatus: order.status,
            orderCompleted,
            farmers: Array.from(farmerMap.values()),
            deliveryWorker,
        };
    }
    /** Retrieve published rating summary, star distribution & paginated reviews for a Farmer */
    static async getFarmerRatings(farmerIdOrProfileId, options = {}) {
        const farmerUserId = await resolveFarmerUserId(farmerIdOrProfileId);
        if (!farmerUserId) {
            throw new NotFoundError('farmer', 'FARMER_NOT_FOUND');
        }
        return RatingService.listUserRatings(farmerUserId, RatingTargetRole.FARMER, options);
    }
    /** Retrieve privacy-safe public profile metadata + rating summary & paginated reviews for a Delivery Worker */
    static async getDeliveryWorkerRatings(workerId, options = {}) {
        const worker = await prisma.user.findUnique({
            where: { id: workerId },
            select: {
                id: true,
                fullName: true,
                role: true,
                userProfile: { select: { avatarUrl: true } },
                deliveryProfile: {
                    select: {
                        vehicleType: true,
                        verificationStatus: true,
                        operatingCities: true,
                    },
                },
                _count: {
                    select: {
                        deliveryJobs: { where: { status: 'DELIVERED' } },
                        assignedShipments: { where: { status: 'DELIVERED' } },
                    },
                },
            },
        });
        if (!worker || worker.role !== 'DELIVERY_WORKER' || !worker.deliveryProfile) {
            throw new NotFoundError('delivery worker', 'WORKER_NOT_FOUND');
        }
        const ratings = await RatingService.listUserRatings(workerId, RatingTargetRole.DELIVERY_WORKER, options);
        return {
            worker: {
                id: worker.id,
                fullName: worker.fullName,
                avatarUrl: worker.userProfile?.avatarUrl ?? null,
                vehicleType: worker.deliveryProfile.vehicleType,
                isVerified: worker.deliveryProfile.verificationStatus === 'VERIFIED',
                verificationStatus: worker.deliveryProfile.verificationStatus,
                operatingCities: worker.deliveryProfile.operatingCities,
                completedDeliveries: Number(worker._count.deliveryJobs || 0) + Number(worker._count.assignedShipments || 0),
            },
            ...ratings,
        };
    }
    /** Shared paginated published-review query + aggregation */
    static async listUserRatings(targetUserId, targetRole, options = {}) {
        const page = Math.max(1, Number(options.page) || 1);
        const limit = Math.min(25, Math.max(1, Number(options.limit) || 10));
        const skip = (page - 1) * limit;
        const where = buildRoleFilter(targetUserId, targetRole);
        const [summary, rows] = await Promise.all([
            RatingService.getRatingSummary(targetUserId, targetRole),
            prisma.review.findMany({
                where,
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: limit,
                skip,
                include: {
                    reviewer: {
                        select: {
                            id: true,
                            fullName: true,
                            userProfile: { select: { avatarUrl: true } },
                        },
                    },
                    listing: { select: { id: true, name: true } },
                },
            }),
        ]);
        return {
            summary,
            reviews: rows.map((r) => ({
                id: r.id,
                orderId: r.orderId,
                targetUserId: r.targetUserId,
                targetRole: r.targetRole || targetRole,
                rating: r.rating,
                review: r.comment,
                reply: r.reply,
                repliedAt: r.repliedAt,
                isVerified: r.isVerified,
                createdAt: r.createdAt,
                updatedAt: r.updatedAt,
                productName: r.listing?.name ?? null,
                reviewer: {
                    id: r.reviewer.id,
                    fullName: r.reviewer.fullName,
                    avatarUrl: r.reviewer.userProfile?.avatarUrl ?? null,
                },
            })),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(summary.totalReviews / limit)),
        };
    }
}
//# sourceMappingURL=rating.service.js.map
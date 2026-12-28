import crypto from 'crypto';
import { RatingTargetRole } from '@prisma/client';
import prisma from '../config/prisma.js';
import { haversineKm, dispatchOrder, getAvailableCorridorBatches, acceptCorridorBatch, } from '../services/dispatch.service.js';
import { uploadToCloudinary, validateFileBuffer } from '../services/cloudinary.service.js';
import { getPlatformSettings } from '../services/governance.service.js';
import { locationService } from '../services/location.service.js';
import { RatingService } from '../services/rating.service.js';
import { NotificationService } from '../services/notification.service.js';
import { emitDeliveryLifecycleEvent, emitDeliveryLocationUpdate } from '../socket.js';
import { syncParentOrderStatus } from '../services/order-hierarchy.service.js';
/** Compute straight-line route distance in km when valid coordinates exist */
function computeJobDistanceKm(job) {
    if (Number.isFinite(job.pickupLatitude) &&
        Number.isFinite(job.pickupLongitude) &&
        Number.isFinite(job.dropoffLatitude) &&
        Number.isFinite(job.dropoffLongitude) &&
        (job.pickupLatitude !== 0 || job.pickupLongitude !== 0) &&
        (job.dropoffLatitude !== 0 || job.dropoffLongitude !== 0)) {
        return Number(haversineKm(job.pickupLatitude, job.pickupLongitude, job.dropoffLatitude, job.dropoffLongitude).toFixed(1));
    }
    return null;
}
// ─── GET /api/worker/dashboard ────────────────────────────────
export async function getDashboard(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const worker = await prisma.user.findUnique({
            where: { id: workerId },
            include: { deliveryProfile: true },
        });
        if (!worker || !worker.deliveryProfile) {
            return res.status(404).json({ success: false, error: { message: 'Worker profile not found.' } });
        }
        const profile = worker.deliveryProfile;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);
        // Today's deliveries (assigned to this worker, updated today)
        const todayJobs = await prisma.deliveryJob.findMany({
            where: {
                assignedWorker: workerId,
                updatedAt: { gte: today, lt: tomorrow },
            },
            include: {
                order: {
                    include: {
                        items: {
                            include: {
                                listing: {
                                    include: {
                                        images: { take: 1 },
                                    },
                                },
                            },
                        },
                        buyer: {
                            select: { fullName: true, phone: true },
                        },
                    },
                },
                events: {
                    orderBy: { occurredAt: 'desc' },
                    take: 3,
                },
            },
            orderBy: { updatedAt: 'desc' },
        });
        const completedToday = todayJobs.filter(j => j.status === 'DELIVERED').length;
        // Get completed deliveries for earnings calc (order.deliveryFee)
        const completedJobs = await prisma.deliveryJob.findMany({
            where: {
                assignedWorker: workerId,
                status: 'DELIVERED',
                deliveredAt: { gte: today, lt: tomorrow },
            },
            include: { order: true },
        });
        const todayEarnings = completedJobs.reduce((sum, j) => {
            return sum + (Number(j.order.deliveryFee) || 0);
        }, 0);
        // Available offers for this worker (PENDING and not expired)
        const availableOffers = await prisma.deliveryOffer.count({
            where: {
                workerId,
                status: 'PENDING',
                expiresAt: { gt: new Date() },
            },
        });
        // Worker rating (strictly isolated DELIVERY_WORKER published reviews)
        const workerRatings = await RatingService.listUserRatings(workerId, RatingTargetRole.DELIVERY_WORKER, {
            page: 1,
            limit: 10,
        });
        // Recent activity (last 6 delivery events for this worker's jobs)
        const recentEvents = await prisma.deliveryEvent.findMany({
            where: { job: { assignedWorker: workerId } },
            include: {
                job: {
                    include: {
                        order: {
                            include: {
                                items: {
                                    include: {
                                        listing: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
            orderBy: { occurredAt: 'desc' },
            take: 6,
        });
        // Active job for today's route
        const activeJob = todayJobs.find(j => ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'].includes(j.status));
        const [pendingCod, incidentCount, activeIntercityShipments, availableIntercityShipments] = await Promise.all([
            prisma.cashReconciliation.aggregate({
                where: { workerId, status: 'PENDING' },
                _sum: { amount: true },
                _count: { id: true },
            }),
            prisma.report.count({
                where: { reporterId: workerId, status: { in: ['PENDING', 'UNDER_REVIEW'] } },
            }),
            prisma.shipment.count({
                where: {
                    assignedWorkerId: workerId,
                    status: { in: ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] },
                },
            }),
            ['PICKUP_TRUCK', 'TRUCK'].includes(profile.vehicleType) && profile.verificationStatus === 'VERIFIED'
                ? prisma.shipment.count({
                    where: {
                        assignedWorkerId: null,
                        status: { in: ['REQUESTED', 'QUOTATION_PENDING', 'SCHEDULED'] },
                        totalCargoWeightKg: { lte: Number(profile.vehicleCapacityKg || 0) },
                        ...(profile.hasRefrigeration ? {} : { requiresColdChain: false }),
                    },
                })
                : Promise.resolve(0),
        ]);
        const maxAgeSeconds = parseInt(process.env.WORKER_LOCATION_MAX_AGE_SECONDS || '300', 10);
        const locationAgeSeconds = profile.lastLocationAt
            ? Math.max(0, Math.floor((Date.now() - new Date(profile.lastLocationAt).getTime()) / 1000))
            : null;
        const isLocationRecent = locationAgeSeconds !== null ? locationAgeSeconds <= maxAgeSeconds : false;
        return res.json({
            success: true,
            data: {
                worker: {
                    id: worker.id,
                    fullName: worker.fullName,
                    phone: worker.phone,
                    email: worker.email,
                },
                profile: {
                    vehicleType: profile.vehicleType,
                    vehiclePlate: profile.vehiclePlate,
                    vehicleCapacityKg: profile.vehicleCapacityKg,
                    usableCargoVolumeM3: profile.usableCargoVolumeM3,
                    hasRefrigeration: profile.hasRefrigeration,
                    operatingCities: profile.operatingCities,
                    intercityEligible: profile.verificationStatus === 'VERIFIED' && ['PICKUP_TRUCK', 'TRUCK'].includes(profile.vehicleType),
                    availability: profile.availability,
                    lastLatitude: profile.lastLatitude,
                    lastLongitude: profile.lastLongitude,
                    lastLocationAt: profile.lastLocationAt,
                    locationAgeSeconds,
                    isLocationRecent,
                    locationMaxAgeSeconds: maxAgeSeconds,
                    stalenessStatus: isLocationRecent ? 'RECENT' : 'OUTDATED',
                    activeJobCount: profile.activeJobCount,
                    verificationStatus: profile.verificationStatus,
                },
                metrics: {
                    availableOrders: availableOffers,
                    activeIntercityShipments,
                    availableIntercityShipments,
                    todayDeliveries: todayJobs.length,
                    completedToday,
                    todayEarnings,
                    rating: workerRatings.summary.averageRating ?? 0,
                    averageRating: workerRatings.summary.averageRating,
                    ratingCount: workerRatings.summary.totalReviews,
                    ratingDistribution: workerRatings.summary.distribution,
                    pendingCodBalance: Number(pendingCod._sum.amount || 0),
                    pendingCodCount: pendingCod._count.id,
                    activeIncidents: incidentCount,
                    locationStatus: {
                        isRecent: isLocationRecent,
                        ageSeconds: locationAgeSeconds,
                        maxAgeSeconds,
                        status: isLocationRecent ? 'RECENT' : 'OUTDATED',
                    },
                },
                todayJobs: todayJobs.slice(0, 10).map(j => ({
                    id: j.id,
                    orderId: j.orderId,
                    status: j.status,
                    pickupAddress: j.pickupAddress,
                    dropoffAddress: j.dropoffAddress,
                    pickupLatitude: j.pickupLatitude,
                    pickupLongitude: j.pickupLongitude,
                    dropoffLatitude: j.dropoffLatitude,
                    dropoffLongitude: j.dropoffLongitude,
                    acceptedAt: j.acceptedAt,
                    pickedUpAt: j.pickedUpAt,
                    deliveredAt: j.deliveredAt,
                    failedAt: j.failedAt,
                    product: j.order.items[0]?.listing?.name ?? 'Agricultural Produce',
                    quantityKg: j.order.items[0]?.quantity ? Number(j.order.items[0].quantity) : null,
                    deliveryFee: j.order.deliveryFee,
                    buyerName: j.order.buyer?.fullName,
                    buyerPhone: j.order.buyer?.phone,
                })),
                activeJob: activeJob
                    ? {
                        id: activeJob.id,
                        orderId: activeJob.orderId,
                        status: activeJob.status,
                        pickupAddress: activeJob.pickupAddress,
                        dropoffAddress: activeJob.dropoffAddress,
                        pickupLatitude: activeJob.pickupLatitude,
                        pickupLongitude: activeJob.pickupLongitude,
                        dropoffLatitude: activeJob.dropoffLatitude,
                        dropoffLongitude: activeJob.dropoffLongitude,
                        estimatedDistanceKm: computeJobDistanceKm(activeJob),
                        deliveryFee: activeJob.order.deliveryFee,
                        product: activeJob.order.items[0]?.listing?.name ?? 'Agricultural Produce',
                        quantityKg: activeJob.order.items[0]?.quantity ? Number(activeJob.order.items[0].quantity) : null,
                        buyerName: activeJob.order.buyer?.fullName,
                        buyerPhone: activeJob.order.buyer?.phone,
                        paymentMethod: activeJob.order.paymentMethod,
                        totalAmount: activeJob.order.totalAmount,
                    }
                    : null,
                recentActivity: recentEvents.map(e => ({
                    id: e.id,
                    status: e.status,
                    occurredAt: e.occurredAt,
                    notes: e.notes,
                    jobId: e.jobId,
                    product: e.job.order.items[0]?.listing?.name ?? 'Order',
                    dropoffAddress: e.job.dropoffAddress,
                    deliveryFee: e.job.order.deliveryFee,
                })),
                ratingSummary: workerRatings.summary,
                recentReviews: workerRatings.reviews,
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/offers ───────────────────────────────────
export async function getMyOffers(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const workerProfile = await prisma.deliveryWorkerProfile.findUnique({ where: { userId: workerId } });
        if (!workerProfile) {
            return res.status(404).json({ success: false, error: { message: 'Worker profile not found.' } });
        }
        const offers = await prisma.deliveryOffer.findMany({
            where: {
                workerId,
                status: 'PENDING',
                expiresAt: { gt: new Date() },
            },
            include: {
                job: {
                    include: {
                        order: {
                            include: {
                                items: {
                                    include: {
                                        listing: {
                                            include: {
                                                farmerProfile: true,
                                                images: { take: 1 },
                                            },
                                        },
                                    },
                                },
                                buyer: { select: { fullName: true, phone: true } },
                            },
                        },
                    },
                },
            },
            orderBy: { offeredAt: 'asc' },
        });
        const data = offers.map(o => {
            const job = o.job;
            const item = job.order.items[0];
            const distanceKm = workerProfile?.lastLatitude && workerProfile?.lastLongitude
                ? haversineKm(workerProfile.lastLatitude, workerProfile.lastLongitude, job.pickupLatitude, job.pickupLongitude)
                : null;
            const routeDistKm = job.pickupLatitude && job.dropoffLatitude
                ? haversineKm(job.pickupLatitude, job.pickupLongitude, job.dropoffLatitude, job.dropoffLongitude)
                : null;
            const secondsLeft = Math.max(0, Math.floor((o.expiresAt.getTime() - Date.now()) / 1000));
            return {
                offerId: o.id,
                jobId: job.id,
                orderId: job.orderId,
                tradeType: job.order.tradeType,
                status: o.status,
                offeredAt: o.offeredAt,
                expiresAt: o.expiresAt,
                secondsLeft,
                product: item?.listing?.name ?? 'Agricultural Produce',
                productImage: item?.listing?.images?.[0]?.url ?? null,
                quantityKg: item?.quantity ? Number(item.quantity) : null,
                pickupAddress: job.pickupAddress,
                dropoffAddress: job.dropoffAddress,
                pickupLatitude: job.pickupLatitude,
                pickupLongitude: job.pickupLongitude,
                dropoffLatitude: job.dropoffLatitude,
                dropoffLongitude: job.dropoffLongitude,
                distanceKm: distanceKm !== null ? Number(distanceKm.toFixed(1)) : null,
                routeDistKm: routeDistKm !== null ? Number(routeDistKm.toFixed(1)) : null,
                deliveryFee: job.order.deliveryFee,
                requiredVehicleType: job.requiredVehicleType,
                requiredCapacityKg: job.requiredCapacityKg,
                paymentMethod: job.order.paymentMethod,
                buyerName: job.order.buyer?.fullName,
                farmerName: item?.listing?.farmerProfile?.farmName,
            };
        });
        // Sort by proximity to pickup
        data.sort((a, b) => {
            if (a.distanceKm !== null && b.distanceKm !== null)
                return a.distanceKm - b.distanceKm;
            return 0;
        });
        return res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/worker/offers/:offerId/accept ──────────────────
export async function acceptOffer(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const offerId = String(req.params.offerId);
        // 1. Validate worker profile & platform governance before atomic assignment
        const [workerProfile, settings] = await Promise.all([
            prisma.deliveryWorkerProfile.findUnique({
                where: { userId: workerId },
            }),
            getPlatformSettings(),
        ]);
        if (settings.platform.maintenanceMode) {
            return res.status(503).json({
                success: false,
                error: {
                    code: 'MAINTENANCE_MODE',
                    message: 'AgriMarket is undergoing scheduled maintenance. Accepting deliveries is temporarily paused.',
                },
            });
        }
        if (!workerProfile) {
            return res.status(404).json({ success: false, error: { message: 'Worker profile not found.' } });
        }
        if (settings.policies.requireDriverInspection && workerProfile.verificationStatus !== 'VERIFIED') {
            return res.status(403).json({
                success: false,
                error: { message: 'Account is pending verification. Only approved workers can accept deliveries.' },
            });
        }
        // Enforce SuperAdmin daily COD limit per worker
        const offerPreview = await prisma.deliveryOffer.findUnique({
            where: { id: offerId },
            include: { job: { include: { order: { select: { paymentMethod: true, totalAmount: true } } } } },
        });
        if (offerPreview?.job?.order?.paymentMethod === 'CASH_ON_DELIVERY' && settings.limits.dailyCodLimitPerWorker > 0) {
            const incomingCodAmount = Number(offerPreview.job.order.totalAmount || 0);
            const [pendingReconAgg, activeCodJobs] = await Promise.all([
                prisma.cashReconciliation.aggregate({
                    where: { workerId, status: { in: ['PENDING', 'SUBMITTED'] } },
                    _sum: { amount: true },
                }),
                prisma.deliveryJob.findMany({
                    where: {
                        assignedWorker: workerId,
                        status: { in: ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'] },
                        order: { paymentMethod: 'CASH_ON_DELIVERY' },
                    },
                    include: { order: { select: { totalAmount: true } } },
                }),
            ]);
            const unreconciledCod = Number(pendingReconAgg._sum?.amount || 0);
            const activeCod = activeCodJobs.reduce((sum, j) => sum + Number(j.order?.totalAmount || 0), 0);
            if (unreconciledCod + activeCod + incomingCodAmount > settings.limits.dailyCodLimitPerWorker) {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'DAILY_COD_LIMIT_EXCEEDED',
                        message: `Accepting this COD order (ETB ${incomingCodAmount.toLocaleString()}) exceeds your maximum Cash-on-Delivery holding limit (ETB ${settings.limits.dailyCodLimitPerWorker.toLocaleString()}). Please reconcile existing cash first.`,
                    },
                });
            }
        }
        if (workerProfile.availability !== 'ONLINE') {
            return res.status(400).json({
                success: false,
                error: { message: 'You must set your availability to ONLINE before accepting delivery jobs.' },
            });
        }
        if (workerProfile.activeJobCount >= 3) {
            return res.status(409).json({
                success: false,
                error: { message: 'Maximum active delivery limit (3) reached. Please complete current deliveries first.' },
            });
        }
        // 2. Concurrency-Safe Atomic Assignment Transaction
        const result = await prisma.$transaction(async (tx) => {
            const offer = await tx.deliveryOffer.findUnique({
                where: { id: offerId },
                include: { job: true },
            });
            if (!offer)
                throw Object.assign(new Error('Offer not found.'), { status: 404 });
            if (offer.workerId !== workerId)
                throw Object.assign(new Error('Access denied: offer not assigned to you.'), { status: 403 });
            // Idempotency: if worker already accepted this job, return success
            if (offer.status === 'ACCEPTED' && offer.job.assignedWorker === workerId) {
                return offer.job;
            }
            if (offer.status !== 'PENDING')
                throw Object.assign(new Error(`Offer is already ${offer.status.toLowerCase()}.`), { status: 409 });
            if (offer.expiresAt < new Date())
                throw Object.assign(new Error('Offer has expired.'), { status: 410 });
            if (offer.job.status !== 'BROADCASTING' && offer.job.status !== 'UNASSIGNED') {
                throw Object.assign(new Error('This delivery job has already been accepted by another worker.'), { status: 409 });
            }
            // Atomically claim worker slot inside transaction (prevents parallel requests exceeding activeJobCount = 3)
            const claimedSlot = await tx.deliveryWorkerProfile.updateMany({
                where: { userId: workerId, availability: 'ONLINE', activeJobCount: { lt: 3 } },
                data: { activeJobCount: { increment: 1 } },
            });
            if (claimedSlot.count === 0) {
                throw Object.assign(new Error('Maximum active delivery limit (3) reached or worker offline.'), { status: 409 });
            }
            // Re-verify daily COD holding limit inside transaction to eliminate parallel accept races
            if (settings.limits.dailyCodLimitPerWorker > 0) {
                const jobOrder = await tx.order.findUnique({
                    where: { id: offer.job.orderId },
                    select: { paymentMethod: true, totalAmount: true },
                });
                if (jobOrder?.paymentMethod === 'CASH_ON_DELIVERY') {
                    const incomingCod = Number(jobOrder.totalAmount || 0);
                    const [pendingReconTx, activeCodTx] = await Promise.all([
                        tx.cashReconciliation.aggregate({
                            where: { workerId, status: { in: ['PENDING', 'SUBMITTED'] } },
                            _sum: { amount: true },
                        }),
                        tx.deliveryJob.findMany({
                            where: {
                                assignedWorker: workerId,
                                status: { in: ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'] },
                                order: { paymentMethod: 'CASH_ON_DELIVERY' },
                            },
                            include: { order: { select: { totalAmount: true } } },
                        }),
                    ]);
                    const totalHeld = Number(pendingReconTx._sum?.amount || 0) +
                        activeCodTx.reduce((sum, j) => sum + Number(j.order?.totalAmount || 0), 0);
                    if (totalHeld + incomingCod > settings.limits.dailyCodLimitPerWorker) {
                        throw Object.assign(new Error(`Accepting this COD order exceeds your maximum Cash-on-Delivery holding limit (ETB ${settings.limits.dailyCodLimitPerWorker.toLocaleString()}).`), { status: 403, code: 'DAILY_COD_LIMIT_EXCEEDED' });
                    }
                }
            }
            // Conditional claim on offer so double-taps cannot race
            const claimedOffer = await tx.deliveryOffer.updateMany({
                where: { id: offerId, workerId, status: 'PENDING', expiresAt: { gte: new Date() } },
                data: { status: 'ACCEPTED', respondedAt: new Date() },
            });
            if (claimedOffer.count === 0) {
                throw Object.assign(new Error('Offer has expired or is no longer pending.'), { status: 409 });
            }
            // Invalidate competing offers for the same job atomically
            await tx.deliveryOffer.updateMany({
                where: { jobId: offer.jobId, status: 'PENDING', NOT: { id: offerId } },
                data: { status: 'WITHDRAWN' },
            });
            // Conditional atomic claim on job itself (prevents two workers winning broadcast simultaneously)
            const claimedJob = await tx.deliveryJob.updateMany({
                where: {
                    id: offer.jobId,
                    assignedWorker: null,
                    status: { in: ['BROADCASTING', 'UNASSIGNED'] },
                },
                data: {
                    status: 'ASSIGNED',
                    assignedWorker: workerId,
                    acceptedAt: new Date(),
                },
            });
            if (claimedJob.count === 0) {
                throw Object.assign(new Error('This delivery job has already been accepted by another worker.'), { status: 409 });
            }
            const job = await tx.deliveryJob.findUniqueOrThrow({ where: { id: offer.jobId } });
            // Log event
            await tx.deliveryEvent.create({
                data: {
                    jobId: job.id,
                    status: 'ASSIGNED',
                    notes: 'Worker accepted delivery offer.',
                },
            });
            // Send in-app notification to worker
            await tx.notification.create({
                data: {
                    userId: workerId,
                    channel: 'IN_APP',
                    status: 'SENT',
                    sentAt: new Date(),
                    type: 'DELIVERY_ASSIGNED',
                    title: 'Delivery Assigned',
                    message: `Order ${job.orderId.slice(0, 8)} successfully assigned. Proceed to pickup location.`,
                    metadata: {
                        jobId: job.id,
                        orderId: job.orderId,
                        actionPath: '/dashboard/worker?tab=deliveries',
                    },
                },
            });
            return job;
        }, { maxWait: 15000, timeout: 30000 });
        await emitDeliveryLifecycleEvent({
            deliveryJobId: result.id,
            orderId: result.orderId,
            workerId,
            status: result.status,
            trackingActive: true,
        });
        return res.json({
            success: true,
            message: 'Delivery offer accepted. Job assigned successfully.',
            data: { jobId: result.id, status: result.status },
        });
    }
    catch (err) {
        if (err.status)
            return res.status(err.status).json({ success: false, error: { message: err.message } });
        next(err);
    }
}
// ─── POST /api/worker/offers/:offerId/reject ──────────────────
export async function rejectOffer(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const offerId = String(req.params.offerId);
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : null;
        const offer = await prisma.deliveryOffer.findUnique({ where: { id: offerId } });
        if (!offer)
            return res.status(404).json({ success: false, error: { message: 'Offer not found.' } });
        if (offer.workerId !== workerId)
            return res.status(403).json({ success: false, error: { message: 'Access denied.' } });
        if (offer.status !== 'PENDING')
            return res.status(409).json({ success: false, error: { message: `Offer is already ${offer.status.toLowerCase()}.` } });
        await prisma.deliveryOffer.update({
            where: { id: offerId },
            data: { status: 'REJECTED', respondedAt: new Date(), rejectionReason: reason },
        });
        return res.json({ success: true, message: 'Offer declined.' });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/deliveries ───────────────────────────────
export async function getMyDeliveries(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const workerProfile = await prisma.deliveryWorkerProfile.findUnique({
            where: { userId: workerId },
            select: { id: true },
        });
        if (!workerProfile) {
            return res.status(404).json({ success: false, error: { message: 'Worker profile not found.' } });
        }
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const pageStr = typeof req.query.page === 'string' ? req.query.page : '1';
        const limitStr = typeof req.query.limit === 'string' ? req.query.limit : '20';
        const take = Math.min(parseInt(limitStr, 10) || 20, 50);
        const skip = (Math.max(parseInt(pageStr, 10) || 1, 1) - 1) * take;
        const where = { assignedWorker: workerId };
        if (status && status !== 'ALL') {
            where.status = status;
        }
        const [jobs, total] = await Promise.all([
            prisma.deliveryJob.findMany({
                where,
                include: {
                    order: {
                        include: {
                            items: {
                                include: {
                                    listing: {
                                        select: {
                                            name: true,
                                            images: { select: { url: true }, take: 1 },
                                        },
                                    },
                                },
                            },
                            buyer: { select: { fullName: true, phone: true } },
                        },
                    },
                    events: { orderBy: { occurredAt: 'asc' } },
                },
                orderBy: { updatedAt: 'desc' },
                take,
                skip,
            }),
            prisma.deliveryJob.count({ where }),
        ]);
        return res.json({
            success: true,
            data: {
                jobs: jobs.map(j => ({
                    id: j.id,
                    orderId: j.orderId,
                    tradeType: j.order.tradeType,
                    status: j.status,
                    pickupAddress: j.pickupAddress,
                    dropoffAddress: j.dropoffAddress,
                    pickupLatitude: j.pickupLatitude,
                    pickupLongitude: j.pickupLongitude,
                    dropoffLatitude: j.dropoffLatitude,
                    dropoffLongitude: j.dropoffLongitude,
                    acceptedAt: j.acceptedAt,
                    pickedUpAt: j.pickedUpAt,
                    deliveredAt: j.deliveredAt,
                    failedAt: j.failedAt,
                    proofOfDeliveryUrl: j.proofOfDeliveryUrl,
                    product: j.order.items[0]?.listing?.name ?? 'Agricultural Produce',
                    productImage: j.order.items[0]?.listing?.images?.[0]?.url ?? null,
                    quantityKg: j.order.items[0]?.quantity ? Number(j.order.items[0].quantity) : null,
                    deliveryFee: j.order.deliveryFee,
                    paymentMethod: j.order.paymentMethod,
                    cashCollected: j.cashCollected,
                    buyerName: j.order.buyer?.fullName,
                    buyerPhone: j.order.buyer?.phone,
                    createdAt: j.createdAt,
                    events: j.events,
                })),
                total,
                page: parseInt(pageStr, 10) || 1,
                limit: take,
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/deliveries/:jobId ────────────────────────
export async function getDeliveryById(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const jobId = String(req.params.jobId);
        const isAdmin = req.auth?.role === 'ADMIN' || req.auth?.role === 'SUPERADMIN';
        const job = await prisma.deliveryJob.findUnique({
            where: { id: jobId },
            include: {
                order: {
                    include: {
                        items: {
                            include: {
                                listing: {
                                    include: {
                                        farmerProfile: true,
                                        images: { take: 1 },
                                    },
                                },
                            },
                        },
                        buyer: { select: { fullName: true, phone: true } },
                    },
                },
                events: { orderBy: { occurredAt: 'asc' } },
            },
        });
        if (!job) {
            return res.status(404).json({ success: false, error: { message: 'Delivery job not found.' } });
        }
        if (!isAdmin && job.assignedWorker !== workerId) {
            return res.status(403).json({ success: false, error: { message: 'Access denied: not your assigned job.' } });
        }
        const firstItem = job.order.items[0];
        return res.json({
            success: true,
            data: {
                id: job.id,
                orderId: job.orderId,
                tradeType: job.order.tradeType,
                status: job.status,
                pickupAddress: job.pickupAddress,
                dropoffAddress: job.dropoffAddress,
                pickupLatitude: job.pickupLatitude,
                pickupLongitude: job.pickupLongitude,
                dropoffLatitude: job.dropoffLatitude,
                dropoffLongitude: job.dropoffLongitude,
                requiredCapacityKg: job.requiredCapacityKg,
                acceptedAt: job.acceptedAt,
                pickedUpAt: job.pickedUpAt,
                deliveredAt: job.deliveredAt,
                failedAt: job.failedAt,
                proofOfDeliveryUrl: job.proofOfDeliveryUrl,
                product: firstItem?.listing?.name ?? 'Agricultural Produce',
                productImage: firstItem?.listing?.images?.[0]?.url ?? null,
                quantityKg: firstItem?.quantity ? Number(firstItem.quantity) : null,
                deliveryFee: job.order.deliveryFee,
                paymentMethod: job.order.paymentMethod,
                cashCollected: job.cashCollected,
                buyerName: job.order.buyer?.fullName,
                buyerPhone: job.order.buyer?.phone,
                farmerName: firstItem?.listing?.farmerProfile?.farmName || null,
                createdAt: job.createdAt,
                events: job.events,
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/deliveries/active ─────────────────────────
/** Get the single currently ongoing delivery job for this worker */
export async function getActiveDelivery(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const activeJob = await prisma.deliveryJob.findFirst({
            where: {
                assignedWorker: workerId,
                status: { in: ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'] },
            },
            include: {
                order: {
                    include: {
                        items: {
                            include: {
                                listing: {
                                    include: {
                                        farmerProfile: true,
                                        images: { take: 1 },
                                    },
                                },
                            },
                        },
                        buyer: { select: { fullName: true, phone: true } },
                    },
                },
                events: { orderBy: { occurredAt: 'desc' } },
            },
        });
        if (!activeJob) {
            return res.json({ success: true, data: null });
        }
        const item = activeJob.order.items[0];
        return res.json({
            success: true,
            data: {
                id: activeJob.id,
                orderId: activeJob.orderId,
                tradeType: activeJob.order.tradeType,
                status: activeJob.status,
                pickupAddress: activeJob.pickupAddress,
                dropoffAddress: activeJob.dropoffAddress,
                pickupLatitude: activeJob.pickupLatitude,
                pickupLongitude: activeJob.pickupLongitude,
                dropoffLatitude: activeJob.dropoffLatitude,
                dropoffLongitude: activeJob.dropoffLongitude,
                estimatedDistanceKm: computeJobDistanceKm(activeJob),
                deliveryFee: activeJob.order.deliveryFee,
                totalAmount: activeJob.order.totalAmount,
                paymentMethod: activeJob.order.paymentMethod,
                product: item?.listing?.name ?? 'Agricultural Produce',
                productImage: item?.listing?.images?.[0]?.url ?? null,
                quantityKg: item?.quantity ? Number(item.quantity) : null,
                farmerName: item?.listing?.farmerProfile?.farmName || 'Local Farmer',
                buyerName: activeJob.order.buyer?.fullName,
                buyerPhone: activeJob.order.buyer?.phone,
                acceptedAt: activeJob.acceptedAt,
                pickedUpAt: activeJob.pickedUpAt,
                events: activeJob.events,
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── PATCH /api/worker/deliveries/:jobId/status ───────────────
const VALID_TRANSITIONS = {
    ASSIGNED: ['HEADING_TO_PICKUP', 'CANCELLED'],
    HEADING_TO_PICKUP: ['PICKED_UP', 'CANCELLED'],
    PICKED_UP: ['EN_ROUTE', 'FAILED'],
    EN_ROUTE: ['DELIVERED', 'FAILED'],
};
export async function updateDeliveryStatus(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const jobId = String(req.params.jobId);
        const { status, notes, latitude, longitude, proofOfDeliveryCode, proofOfDeliveryUrl } = req.body;
        if (!status)
            return res.status(400).json({ success: false, error: { message: 'Status is required.' } });
        const job = await prisma.deliveryJob.findUnique({
            where: { id: jobId },
            include: { order: true },
        });
        if (!job)
            return res.status(404).json({ success: false, error: { message: 'Delivery job not found.' } });
        if (job.assignedWorker !== workerId)
            return res.status(403).json({ success: false, error: { message: 'Access denied: not your assigned job.' } });
        const allowed = VALID_TRANSITIONS[job.status] ?? [];
        if (!allowed.includes(status)) {
            return res.status(409).json({
                success: false,
                error: { message: `Invalid status transition: Cannot change from ${job.status} to ${status}.` },
            });
        }
        // Enforce Proof of Delivery / Delivery OTP when marking DELIVERED
        let otpVerified = false;
        if (status === 'DELIVERED') {
            const expectedOtp = job.order?.deliveryOtp?.trim();
            const submittedCode = typeof proofOfDeliveryCode === 'string' ? proofOfDeliveryCode.trim() : '';
            if (expectedOtp) {
                if ((job.order.deliveryOtpAttempts || 0) >= 5) {
                    return res.status(429).json({
                        success: false,
                        error: { message: 'Maximum OTP verification attempts exceeded. Please contact support or an administrator.' },
                    });
                }
                if (job.order.deliveryOtpExpiresAt && job.order.deliveryOtpExpiresAt < new Date()) {
                    return res.status(410).json({
                        success: false,
                        error: { message: 'Delivery verification OTP has expired.' },
                    });
                }
                if (!submittedCode) {
                    return res.status(400).json({
                        success: false,
                        error: { message: 'Delivery verification OTP code is required to complete this delivery.' },
                    });
                }
                const a = Buffer.from(submittedCode, 'utf8');
                const b = Buffer.from(expectedOtp, 'utf8');
                if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
                    await prisma.order.update({
                        where: { id: job.orderId },
                        data: { deliveryOtpAttempts: { increment: 1 } },
                    });
                    return res.status(400).json({
                        success: false,
                        error: { message: 'Invalid delivery verification code. Please confirm the code with the buyer.' },
                    });
                }
                otpVerified = true;
            }
            else if (!proofOfDeliveryUrl && submittedCode.length < 4) {
                return res.status(400).json({
                    success: false,
                    error: { message: 'Proof of delivery required: Please provide the buyer delivery verification code or upload a delivery proof photo.' },
                });
            }
        }
        const now = new Date();
        const updateData = { status };
        if (status === 'PICKED_UP')
            updateData.pickedUpAt = now;
        if (status === 'DELIVERED') {
            updateData.deliveredAt = now;
            if (proofOfDeliveryUrl)
                updateData.proofOfDeliveryUrl = proofOfDeliveryUrl;
        }
        if (status === 'FAILED')
            updateData.failedAt = now;
        const updated = await prisma.$transaction(async (tx) => {
            // 1. Update Job
            const j = await tx.deliveryJob.update({ where: { id: jobId }, data: updateData });
            // 2. Create Event Log (never persist raw POD verification PINs in notes)
            const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
            const eventNotes = proofOfDeliveryCode
                ? cleanNotes
                    ? `${cleanNotes} [Proof of delivery verified]`
                    : '[Proof of delivery verified]'
                : cleanNotes || null;
            await tx.deliveryEvent.create({
                data: {
                    jobId,
                    status: status,
                    notes: eventNotes,
                    imageUrl: proofOfDeliveryUrl ?? null,
                    latitude: latitude !== undefined ? Number(latitude) : null,
                    longitude: longitude !== undefined ? Number(longitude) : null,
                },
            });
            // 3. Handle Completion or Terminal States
            if (['DELIVERED', 'FAILED', 'CANCELLED'].includes(status)) {
                // Decrement worker's active job count safely without going negative
                await tx.deliveryWorkerProfile.updateMany({
                    where: { userId: workerId, activeJobCount: { gt: 0 } },
                    data: { activeJobCount: { decrement: 1 } },
                });
                if (status === 'DELIVERED') {
                    // Update Order Status and clear consumed delivery OTP
                    const orderUpdateData = { status: 'DELIVERED' };
                    if (otpVerified) {
                        orderUpdateData.deliveryOtp = null;
                        orderUpdateData.deliveryOtpExpiresAt = null;
                        orderUpdateData.deliveryOtpAttempts = 0;
                    }
                    if (job.order.paymentMethod === 'CASH_ON_DELIVERY') {
                        orderUpdateData.paymentStatus = 'COMPLETED';
                    }
                    await tx.order.update({
                        where: { id: job.orderId },
                        data: orderUpdateData,
                    });
                    await syncParentOrderStatus(tx, job.orderId);
                    // For Cash on Delivery (COD), record collected amount and create CashReconciliation record
                    if (job.order.paymentMethod === 'CASH_ON_DELIVERY') {
                        const collectedAmount = job.order.totalAmount;
                        await tx.deliveryJob.update({
                            where: { id: jobId },
                            data: { cashCollected: collectedAmount },
                        });
                        await tx.cashReconciliation.create({
                            data: {
                                workerId,
                                jobId,
                                amount: collectedAmount,
                                status: 'PENDING',
                                notes: `COD collection for Order ${job.orderId.slice(0, 8)}`,
                            },
                        });
                    }
                }
            }
            return j;
        }, { maxWait: 15000, timeout: 30000 });
        const reqLat = req.body?.latitude;
        const reqLng = req.body?.longitude;
        const isTerminal = ['DELIVERED', 'FAILED', 'CANCELLED'].includes(status);
        if (reqLat !== undefined && reqLng !== undefined) {
            try {
                const loc = await locationService.updateLiveLocation(workerId, 'DELIVERY_WORKER', {
                    latitude: reqLat,
                    longitude: reqLng,
                    source: 'WORKER_STATUS_TRANSITION',
                    deliveryJobId: isTerminal ? undefined : updated.id,
                    forcePersist: true,
                });
                if (!isTerminal) {
                    emitDeliveryLocationUpdate({
                        workerId,
                        latitude: loc.latitude,
                        longitude: loc.longitude,
                        accuracy: loc.accuracy,
                        heading: loc.heading,
                        speed: loc.speed,
                        recordedAt: loc.recordedAt,
                        deliveryJobIds: [updated.id],
                    });
                }
            }
            catch {
                // Status transition already succeeded; ignore non-blocking telemetry hiccups
            }
        }
        await emitDeliveryLifecycleEvent({
            deliveryJobId: updated.id,
            orderId: updated.orderId,
            workerId,
            status: updated.status,
            trackingActive: !isTerminal,
            reason: status,
        });
        const orderCode = updated.orderId.slice(-6).toUpperCase();
        if (status === 'PICKED_UP') {
            NotificationService.notifyUserLogisticsEvent({
                userId: job.order.buyerId,
                title: `Order #${orderCode} Picked Up`,
                message: `Your produce order #${orderCode} has been collected from the farm and will be dispatched shortly.`,
                type: 'DELIVERY_PICKED_UP',
                metadata: { orderId: updated.orderId, jobId: updated.id },
            });
        }
        else if (status === 'EN_ROUTE') {
            const otpNote = job.order.deliveryOtp
                ? ` Delivery OTP: ${job.order.deliveryOtp}. Share this code with your courier only after inspecting your produce.`
                : '';
            NotificationService.notifyUserLogisticsEvent({
                userId: job.order.buyerId,
                title: `Courier En Route — Order #${orderCode}`,
                message: `Your courier is on the way with order #${orderCode}!${otpNote}`,
                type: 'DELIVERY_EN_ROUTE_OTP',
                metadata: {
                    orderId: updated.orderId,
                    jobId: updated.id,
                    isDeliveryOtp: Boolean(job.order.deliveryOtp),
                },
                sendSms: true,
                sendEmail: true,
            });
        }
        else if (status === 'DELIVERED') {
            NotificationService.notifyUserLogisticsEvent({
                userId: job.order.buyerId,
                title: `Order #${orderCode} Delivered`,
                message: `Order #${orderCode} has been delivered and verified. Thank you for shopping directly with Ethiopian farmers!`,
                type: 'DELIVERY_COMPLETED',
                metadata: { orderId: updated.orderId, jobId: updated.id },
            });
        }
        return res.json({ success: true, message: `Delivery status updated to ${status}.`, data: { id: updated.id, status: updated.status } });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/worker/deliveries/:jobId/incident ──────────────
export async function reportDeliveryIncident(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const jobId = String(req.params.jobId);
        const { reasonCode, description, evidenceUrl, latitude, longitude, terminateJob } = req.body;
        if (!reasonCode || !description) {
            return res.status(400).json({
                success: false,
                error: { message: 'Incident reasonCode and description are required.' },
            });
        }
        const job = await prisma.deliveryJob.findUnique({
            where: { id: jobId },
            include: { order: true },
        });
        if (!job)
            return res.status(404).json({ success: false, error: { message: 'Delivery job not found.' } });
        if (job.assignedWorker !== workerId)
            return res.status(403).json({ success: false, error: { message: 'Access denied: not your assigned job.' } });
        const now = new Date();
        await prisma.$transaction(async (tx) => {
            // 1. Create DeliveryEvent
            await tx.deliveryEvent.create({
                data: {
                    jobId,
                    status: terminateJob ? 'FAILED' : job.status,
                    notes: `[INCIDENT: ${reasonCode}] ${description}`,
                    imageUrl: evidenceUrl ?? null,
                    latitude: latitude !== undefined ? Number(latitude) : null,
                    longitude: longitude !== undefined ? Number(longitude) : null,
                },
            });
            // 2. Create Audit Report for Administrative Attention
            await tx.report.create({
                data: {
                    reporterId: workerId,
                    relatedOrderId: job.orderId,
                    reason: reasonCode,
                    status: 'PENDING',
                    description: `Worker: ${workerId}\nOrder: ${job.orderId}\nReason: ${reasonCode}\nDetails: ${description}`,
                },
            });
            // 3. If the incident blocks completion, set job to FAILED
            if (terminateJob) {
                await tx.deliveryJob.update({
                    where: { id: jobId },
                    data: { status: 'FAILED', failedAt: now },
                });
                await tx.deliveryWorkerProfile.updateMany({
                    where: { userId: workerId, activeJobCount: { gt: 0 } },
                    data: { activeJobCount: { decrement: 1 } },
                });
            }
        }, { maxWait: 15000, timeout: 30000 });
        return res.json({
            success: true,
            message: 'Delivery incident reported and logged for review.',
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/earnings ─────────────────────────────────
export async function getEarnings(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const workerProfile = await prisma.deliveryWorkerProfile.findUnique({
            where: { userId: workerId },
            select: { id: true },
        });
        if (!workerProfile) {
            return res.status(404).json({ success: false, error: { message: 'Worker profile not found.' } });
        }
        const period = typeof req.query.period === 'string' ? req.query.period : 'today';
        const now = new Date();
        let from;
        if (period === 'week') {
            from = new Date(now);
            from.setDate(now.getDate() - 7);
        }
        else if (period === 'month') {
            from = new Date(now.getFullYear(), now.getMonth(), 1);
        }
        else {
            from = new Date(now);
            from.setHours(0, 0, 0, 0);
        }
        const jobs = await prisma.deliveryJob.findMany({
            where: {
                assignedWorker: workerId,
                status: 'DELIVERED',
                deliveredAt: { gte: from },
            },
            include: {
                order: {
                    select: {
                        id: true,
                        deliveryFee: true,
                        totalAmount: true,
                        productSubtotal: true,
                        platformCommission: true,
                        paymentMethod: true,
                    },
                },
            },
            orderBy: { deliveredAt: 'desc' },
        });
        const totalEarnings = jobs.reduce((sum, j) => sum + (Number(j.order.deliveryFee) || 0), 0);
        const totalOrderValues = jobs.reduce((sum, j) => sum + (Number(j.order.totalAmount) || 0), 0);
        // Pending Cash on Delivery remittance
        const pendingCod = await prisma.cashReconciliation.aggregate({
            where: { workerId, status: 'PENDING' },
            _sum: { amount: true },
            _count: { id: true },
        });
        return res.json({
            success: true,
            data: {
                period,
                from,
                totalEarnings,
                totalOrderValues,
                deliveryCount: jobs.length,
                pendingCodBalance: Number(pendingCod._sum.amount || 0),
                pendingCodCount: pendingCod._count.id,
                deliveries: jobs.map(j => ({
                    jobId: j.id,
                    orderId: j.orderId,
                    deliveryFee: j.order.deliveryFee,
                    orderSubtotal: j.order.productSubtotal,
                    totalAmount: j.order.totalAmount,
                    paymentMethod: j.order.paymentMethod,
                    deliveredAt: j.deliveredAt,
                    dropoffAddress: j.dropoffAddress,
                })),
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/reconciliations ──────────────────────────
export async function getCashReconciliations(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const records = await prisma.cashReconciliation.findMany({
            where: { workerId },
            orderBy: { createdAt: 'desc' },
            take: 50,
        });
        const pendingTotal = records
            .filter(r => r.status === 'PENDING')
            .reduce((sum, r) => sum + Number(r.amount), 0);
        return res.json({
            success: true,
            data: {
                pendingTotal,
                records: records.map(r => ({
                    id: r.id,
                    jobId: r.jobId,
                    amount: Number(r.amount),
                    status: r.status,
                    notes: r.notes,
                    submittedAt: r.submittedAt,
                    reviewedAt: r.reviewedAt,
                    createdAt: r.createdAt,
                })),
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/worker/reconciliations/submit ──────────────────
export async function submitCashReconciliation(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const { reconciliationIds, referenceNumber, paymentService, notes } = req.body;
        if (!Array.isArray(reconciliationIds) || reconciliationIds.length === 0) {
            return res.status(400).json({
                success: false,
                error: { message: 'Please select at least one cash reconciliation record.' },
            });
        }
        const now = new Date();
        const memo = `Deposited via ${paymentService || 'Telebirr'} (Ref: ${referenceNumber || 'N/A'}). ${notes || ''}`;
        const result = await prisma.cashReconciliation.updateMany({
            where: {
                id: { in: reconciliationIds },
                workerId,
                status: 'PENDING',
            },
            data: {
                status: 'SUBMITTED',
                submittedAt: now,
                notes: memo,
            },
        });
        if (result.count === 0) {
            return res.status(404).json({
                success: false,
                error: { message: 'No eligible pending cash reconciliation records were found for submission.' },
            });
        }
        return res.json({
            success: true,
            message: 'Cash remittance submitted for administrative audit.',
            submittedCount: result.count,
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/profile ──────────────────────────────────
export async function getWorkerProfile(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const user = await prisma.user.findUnique({
            where: { id: workerId },
            include: { deliveryProfile: true, userProfile: true },
        });
        if (!user)
            return res.status(404).json({ success: false, error: { message: 'User not found.' } });
        const maxAgeSeconds = parseInt(process.env.WORKER_LOCATION_MAX_AGE_SECONDS || '300', 10);
        const prof = user.deliveryProfile;
        const locationAgeSeconds = prof?.lastLocationAt
            ? Math.max(0, Math.floor((Date.now() - new Date(prof.lastLocationAt).getTime()) / 1000))
            : null;
        const isLocationRecent = locationAgeSeconds !== null ? locationAgeSeconds <= maxAgeSeconds : false;
        return res.json({
            success: true,
            data: {
                id: user.id,
                fullName: user.fullName,
                phone: user.phone,
                email: user.email,
                avatarUrl: user.userProfile?.avatarUrl ?? null,
                profile: prof
                    ? {
                        ...prof,
                        locationAgeSeconds,
                        isLocationRecent,
                        locationMaxAgeSeconds: maxAgeSeconds,
                        stalenessStatus: isLocationRecent ? 'RECENT' : 'OUTDATED',
                    }
                    : null,
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── PATCH /api/worker/profile ────────────────────────────────
const VALID_WORKER_AVAILABILITY = ['ONLINE', 'OFFLINE', 'BUSY'];
export async function updateWorkerProfile(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const { availability, vehiclePlate, vehicleCapacityKg, vehicleType, usableCargoVolumeM3, hasRefrigeration, operatingCities, latitude, longitude, consentGranted, } = req.body;
        const existing = await prisma.deliveryWorkerProfile.findUnique({ where: { userId: workerId } });
        if (!existing) {
            return res.status(404).json({ success: false, error: { message: 'Worker profile not found.' } });
        }
        const updateData = {};
        if (availability !== undefined) {
            if (!VALID_WORKER_AVAILABILITY.includes(availability)) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'availability', message: 'Availability must be ONLINE, OFFLINE, or BUSY.' },
                });
            }
            updateData.availability = availability;
        }
        const editingVehicle = vehicleType !== undefined ||
            vehiclePlate !== undefined ||
            vehicleCapacityKg !== undefined ||
            usableCargoVolumeM3 !== undefined ||
            hasRefrigeration !== undefined;
        if (editingVehicle && existing.verificationStatus === 'VERIFIED') {
            return res.status(403).json({
                success: false,
                error: { message: 'Verified vehicle details cannot be modified directly. Please contact an administrator.' },
            });
        }
        if (vehicleType !== undefined) {
            const normalizedVehicle = String(vehicleType).trim().toUpperCase();
            const allowedVehicles = ['BICYCLE', 'MOTORCYCLE', 'THREE_WHEELER', 'PICKUP_TRUCK', 'TRUCK', 'OTHER'];
            if (!allowedVehicles.includes(normalizedVehicle)) {
                return res.status(400).json({
                    success: false,
                    error: {
                        field: 'vehicleType',
                        message: `Invalid vehicleType. Allowed values: ${allowedVehicles.join(', ')}.`,
                    },
                });
            }
            updateData.vehicleType = normalizedVehicle;
        }
        if (vehiclePlate !== undefined)
            updateData.vehiclePlate = vehiclePlate ? String(vehiclePlate).trim().toUpperCase() : null;
        if (vehicleCapacityKg !== undefined) {
            const cap = Number(vehicleCapacityKg);
            if (!Number.isFinite(cap) || cap <= 0) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'vehicleCapacityKg', message: 'Vehicle capacity (kg) must be a positive number.' },
                });
            }
            updateData.vehicleCapacityKg = cap;
        }
        if (usableCargoVolumeM3 !== undefined) {
            if (usableCargoVolumeM3 === null || usableCargoVolumeM3 === '') {
                updateData.usableCargoVolumeM3 = null;
            }
            else {
                const vol = Number(usableCargoVolumeM3);
                if (!Number.isFinite(vol) || vol <= 0) {
                    return res.status(400).json({
                        success: false,
                        error: { field: 'usableCargoVolumeM3', message: 'Usable cargo volume (m³) must be a positive number.' },
                    });
                }
                updateData.usableCargoVolumeM3 = vol;
            }
        }
        if (hasRefrigeration !== undefined) {
            updateData.hasRefrigeration = Boolean(hasRefrigeration);
        }
        if (operatingCities !== undefined) {
            const normalizedCities = Array.isArray(operatingCities)
                ? operatingCities.filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim())
                : typeof operatingCities === 'string'
                    ? operatingCities.split(',').map((s) => s.trim()).filter(Boolean)
                    : [];
            updateData.operatingCities = normalizedCities;
        }
        if (latitude !== undefined || longitude !== undefined) {
            if (!existing.locationConsentGranted && consentGranted !== true) {
                return res.status(403).json({
                    success: false,
                    error: { code: 'LOCATION_CONSENT_REQUIRED', message: 'GPS tracking consent must be granted before updating coordinates.' },
                });
            }
            const locResult = await locationService.updateLiveLocation(workerId, 'DELIVERY_WORKER', {
                latitude,
                longitude,
                consentGranted: consentGranted === undefined ? existing.locationConsentGranted : consentGranted,
                source: 'WORKER_PROFILE',
                forcePersist: true,
            });
            if (locResult.activeDeliveryJobIds.length || locResult.activeShipmentIds.length) {
                emitDeliveryLocationUpdate({
                    workerId,
                    latitude: locResult.latitude,
                    longitude: locResult.longitude,
                    accuracy: locResult.accuracy,
                    heading: locResult.heading,
                    speed: locResult.speed,
                    recordedAt: locResult.recordedAt,
                    deliveryJobIds: locResult.activeDeliveryJobIds,
                    shipmentIds: locResult.activeShipmentIds,
                });
            }
        }
        const profile = await prisma.deliveryWorkerProfile.update({
            where: { userId: workerId },
            data: updateData,
        });
        return res.json({ success: true, data: profile });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/notifications ────────────────────────────
export async function getNotifications(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const notifications = await prisma.notification.findMany({
            where: { userId: workerId },
            orderBy: { createdAt: 'desc' },
            take: 25,
        });
        return res.json({ success: true, data: notifications });
    }
    catch (err) {
        next(err);
    }
}
// ─── PATCH /api/worker/notifications/:id/read ─────────────────
export async function markWorkerNotificationRead(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const notifId = String(req.params.id || '');
        const existing = await prisma.notification.findUnique({ where: { id: notifId } });
        if (!existing) {
            return res.status(404).json({ success: false, error: { message: 'Notification not found.' } });
        }
        if (existing.userId !== workerId) {
            return res.status(403).json({ success: false, error: { message: 'Access denied.' } });
        }
        const updated = await prisma.notification.update({
            where: { id: notifId },
            data: { readAt: existing.readAt || new Date(), status: 'READ' },
        });
        return res.json({ success: true, data: updated });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/worker/support ─────────────────────────────────
export async function submitWorkerSupportTicket(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const { subject, message, category, orderId } = req.body;
        if (!subject || !message || !String(subject).trim() || !String(message).trim()) {
            return res.status(400).json({
                success: false,
                error: { message: 'Subject and message description are required.' },
            });
        }
        let verifiedOrderId = null;
        if (orderId !== undefined && orderId !== null && String(orderId).trim() !== '') {
            const targetOrderId = String(orderId).trim();
            const [localAssigned, freightAssigned] = await Promise.all([
                prisma.deliveryJob.findFirst({
                    where: { orderId: targetOrderId, assignedWorker: workerId },
                    select: { id: true },
                }),
                prisma.shipmentOrder.findFirst({
                    where: { orderId: targetOrderId, shipment: { assignedWorkerId: workerId } },
                    select: { id: true },
                }),
            ]);
            if (!localAssigned && !freightAssigned) {
                return res.status(403).json({
                    success: false,
                    error: { field: 'orderId', message: 'You can only attach orders assigned to your courier account.' },
                });
            }
            verifiedOrderId = targetOrderId;
        }
        const ticket = await prisma.supportTicket.create({
            data: {
                buyerId: workerId,
                orderId: verifiedOrderId,
                subject: String(subject).trim(),
                message: String(message).trim(),
                category: String(category || 'COURIER_SUPPORT').trim(),
                status: 'OPEN',
            },
        });
        return res.status(201).json({
            success: true,
            message: 'Support ticket submitted to AgriMarket dispatch desk.',
            data: ticket,
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/worker/dispatch/:orderId ───────────────────────
export async function dispatchOrderAction(req, res, next) {
    try {
        const orderId = String(req.params.orderId);
        // Route-level guard restricts this endpoint to ADMIN/SUPERADMIN; the
        // service additionally enforces order readiness and payment settlement.
        const result = await dispatchOrder(orderId);
        return res.json({ success: true, message: 'Order dispatched successfully.', data: result });
    }
    catch (err) {
        if (err.status)
            return res.status(err.status).json({ success: false, error: { message: err.message } });
        next(err);
    }
}
// ─── POST /api/worker/upload-proof ────────────────────────────
export async function uploadProofOfDelivery(req, res, next) {
    try {
        const workerId = req.auth.sub;
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({
                success: false,
                error: { field: 'file', message: 'Please select an image file to upload as delivery proof.' },
            });
        }
        const detectedMime = validateFileBuffer(req.file.buffer, req.file.originalname, req.file.mimetype, {
            allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
            maxSizeBytes: 5 * 1024 * 1024,
            fieldName: 'file',
        });
        const uploaded = await uploadToCloudinary(req.file.buffer, {
            folder: 'agrimarket/deliveries',
            resourceType: 'image',
            tags: ['delivery_proof', `worker_${workerId}`],
        });
        return res.status(201).json({
            success: true,
            message: 'Delivery proof photo uploaded successfully.',
            data: {
                secureUrl: uploaded.secureUrl,
                publicId: uploaded.publicId,
                format: uploaded.format,
                bytes: uploaded.bytes,
            },
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── GET /api/worker/corridors/batches ────────────────────────
export async function getCorridorBatchesAction(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const batches = await getAvailableCorridorBatches(workerId);
        return res.json({
            success: true,
            data: batches,
        });
    }
    catch (err) {
        next(err);
    }
}
// ─── POST /api/worker/corridors/batches/accept ────────────────
export async function acceptCorridorBatchAction(req, res, next) {
    try {
        const workerId = req.auth.sub;
        const { jobIds } = req.body;
        const result = await acceptCorridorBatch(workerId, jobIds);
        return res.json(result);
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=worker.controller.js.map
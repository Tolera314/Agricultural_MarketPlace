import { DeliveryStatus } from '@prisma/client';
import prisma from '../config/prisma.js';
import { ACTIVE_DELIVERY_JOB_STATUSES, ACTIVE_SHIPMENT_STATUSES, computeFreshness, locationService, } from '../services/location.service.js';
import { geospatialService } from '../services/geospatial.service.js';
import { routingService } from '../services/routing.service.js';
import { authorizeTrackingTarget, emitDeliveryLifecycleEvent, } from '../socket.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, } from '../utils/errors.js';
function getAuth(req) {
    const auth = req.auth;
    return { userId: String(auth?.sub || ''), role: String(auth?.role || '') };
}
/**
 * Builds an authorized, privacy-safe live tracking snapshot for a deliveryJobId, shipmentId, or orderId.
 * Shared across /api/deliveries/:deliveryId/tracking and /api/buyer/orders/:orderId/tracking.
 */
export async function buildDeliveryTrackingPayload(deliveryId, userId, role) {
    const access = await authorizeTrackingTarget(deliveryId, userId, role);
    if (!access.allowed) {
        if (access.code === 'DELIVERY_NOT_FOUND') {
            throw new NotFoundError('delivery', 'DELIVERY_NOT_FOUND');
        }
        throw new ForbiddenError(access.message || 'Not authorized to track this delivery.', access.code);
    }
    if (access.kind === 'DELIVERY_JOB' && access.deliveryJobId) {
        const job = await prisma.deliveryJob.findUnique({
            where: { id: access.deliveryJobId },
            include: {
                order: {
                    select: {
                        id: true,
                        status: true,
                        deliveryAddress: true,
                        deliveryLatitude: true,
                        deliveryLongitude: true,
                        createdAt: true,
                    },
                },
                worker: {
                    select: {
                        id: true,
                        fullName: true,
                        phone: true,
                        deliveryProfile: { select: { vehicleType: true, vehiclePlate: true } },
                    },
                },
                events: { orderBy: { occurredAt: 'asc' } },
            },
        });
        if (!job)
            throw new NotFoundError('delivery', 'DELIVERY_NOT_FOUND');
        const trackingActive = ACTIVE_DELIVERY_JOB_STATUSES.includes(job.status);
        const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
        const exposeWorkerGps = Boolean(job.assignedWorker && (trackingActive || isAdmin));
        let workerLocation = null;
        if (exposeWorkerGps && job.assignedWorker) {
            const wState = await locationService.getLatestUserLocation(job.assignedWorker, 'DELIVERY_WORKER');
            if (wState.latestLocation) {
                workerLocation = {
                    latitude: wState.latestLocation.latitude,
                    longitude: wState.latestLocation.longitude,
                    accuracy: wState.latestLocation.accuracy,
                    heading: wState.latestLocation.heading,
                    speed: wState.latestLocation.speed,
                    recordedAt: wState.latestLocation.capturedAt,
                    ...computeFreshness(wState.latestLocation.capturedAt, wState.latestLocation.isSharing),
                };
            }
        }
        const pickup = {
            latitude: job.pickupLatitude,
            longitude: job.pickupLongitude,
            address: job.pickupAddress,
        };
        const dropoff = {
            latitude: job.dropoffLatitude,
            longitude: job.dropoffLongitude,
            address: job.dropoffAddress,
        };
        const [farmerToCustomer, workerToPickup, workerToCustomer, route] = await Promise.all([
            geospatialService.calculateStraightLineDistance(pickup, dropoff),
            workerLocation ? geospatialService.calculateStraightLineDistance(workerLocation, pickup) : Promise.resolve(null),
            workerLocation ? geospatialService.calculateStraightLineDistance(workerLocation, dropoff) : Promise.resolve(null),
            trackingActive
                ? workerLocation && (job.status === 'ASSIGNED' || job.status === 'HEADING_TO_PICKUP')
                    ? routingService.calculateRoute(workerLocation, dropoff, [pickup])
                    : workerLocation
                        ? routingService.calculateRoute(workerLocation, dropoff)
                        : routingService.calculateRoute(pickup, dropoff)
                : routingService.calculateRoute(pickup, dropoff),
        ]);
        return {
            deliveryId: job.id,
            kind: 'DELIVERY_JOB',
            orderId: job.orderId,
            orderStatus: job.order.status,
            deliveryStatus: job.status,
            trackingActive,
            trackingStopped: !trackingActive,
            socketRoom: `delivery:job:${job.id}`,
            pickup,
            dropoff,
            courier: job.worker
                ? {
                    id: job.worker.id,
                    name: job.worker.fullName,
                    phone: job.worker.phone,
                    vehicleType: job.worker.deliveryProfile?.vehicleType || 'VAN',
                    vehiclePlate: job.worker.deliveryProfile?.vehiclePlate || null,
                }
                : null,
            workerLocation,
            distances: {
                farmerToCustomer,
                workerToPickup,
                workerToCustomer,
            },
            route,
            events: job.events,
        };
    }
    const shipment = await prisma.shipment.findUnique({
        where: { id: access.shipmentId },
        include: {
            pickups: { orderBy: { createdAt: 'asc' } },
            shipmentOrders: {
                include: {
                    order: {
                        select: {
                            id: true,
                            status: true,
                            deliveryAddress: true,
                            deliveryLatitude: true,
                            deliveryLongitude: true,
                        },
                    },
                },
            },
            worker: {
                select: {
                    id: true,
                    fullName: true,
                    phone: true,
                    deliveryProfile: { select: { vehicleType: true, vehiclePlate: true } },
                },
            },
            events: { orderBy: { occurredAt: 'asc' } },
        },
    });
    if (!shipment)
        throw new NotFoundError('shipment', 'DELIVERY_NOT_FOUND');
    const trackingActive = ACTIVE_SHIPMENT_STATUSES.includes(shipment.status);
    const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
    let workerLocation = null;
    if (shipment.assignedWorkerId && (trackingActive || isAdmin)) {
        const wState = await locationService.getLatestUserLocation(shipment.assignedWorkerId, 'DELIVERY_WORKER');
        if (wState.latestLocation) {
            workerLocation = {
                latitude: wState.latestLocation.latitude,
                longitude: wState.latestLocation.longitude,
                accuracy: wState.latestLocation.accuracy,
                heading: wState.latestLocation.heading,
                speed: wState.latestLocation.speed,
                recordedAt: wState.latestLocation.capturedAt,
                ...computeFreshness(wState.latestLocation.capturedAt, wState.latestLocation.isSharing),
            };
        }
    }
    const firstPickup = shipment.pickups[0];
    const firstOrder = shipment.shipmentOrders[0]?.order;
    const pickup = firstPickup
        ? {
            latitude: firstPickup.pickupLatitude,
            longitude: firstPickup.pickupLongitude,
            address: firstPickup.pickupAddress,
        }
        : null;
    const dropoff = firstOrder
        ? {
            latitude: firstOrder.deliveryLatitude,
            longitude: firstOrder.deliveryLongitude,
            address: firstOrder.deliveryAddress,
        }
        : null;
    const [farmerToCustomer, workerToPickup, workerToCustomer, route] = await Promise.all([
        pickup && dropoff ? geospatialService.calculateStraightLineDistance(pickup, dropoff) : Promise.resolve(null),
        workerLocation && pickup ? geospatialService.calculateStraightLineDistance(workerLocation, pickup) : Promise.resolve(null),
        workerLocation && dropoff ? geospatialService.calculateStraightLineDistance(workerLocation, dropoff) : Promise.resolve(null),
        pickup && dropoff
            ? workerLocation && trackingActive
                ? routingService.calculateRoute(workerLocation, dropoff)
                : routingService.calculateRoute(pickup, dropoff)
            : Promise.resolve(null),
    ]);
    return {
        deliveryId: shipment.id,
        kind: 'SHIPMENT',
        trackingNumber: shipment.trackingNumber,
        deliveryStatus: shipment.status,
        trackingActive,
        trackingStopped: !trackingActive,
        socketRoom: `delivery:shipment:${shipment.id}`,
        pickup,
        dropoff,
        pickups: shipment.pickups,
        courier: shipment.worker
            ? {
                id: shipment.worker.id,
                name: shipment.worker.fullName,
                phone: shipment.worker.phone,
                vehicleType: shipment.worker.deliveryProfile?.vehicleType || 'TRUCK',
                vehiclePlate: shipment.worker.deliveryProfile?.vehiclePlate || null,
            }
            : null,
        workerLocation,
        distances: {
            farmerToCustomer,
            workerToPickup,
            workerToCustomer,
        },
        route,
        events: shipment.events,
    };
}
/**
 * GET /api/deliveries/:deliveryId/tracking
 * Authorized live tracking snapshot for buyer, involved farmer, assigned worker, or admin.
 * Strictly hides worker's live GPS once delivery ends or before worker accepts assignment.
 */
export async function getDeliveryTrackingSnapshot(req, res, next) {
    try {
        const { userId, role } = getAuth(req);
        const deliveryId = String(req.params.deliveryId || '').trim();
        const data = await buildDeliveryTrackingPayload(deliveryId, userId, role);
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/deliveries/:deliveryId/tracking/history
 * Paginated delivery breadcrumb history (role & participant verified).
 */
export async function getDeliveryTrackingHistory(req, res, next) {
    try {
        const { userId, role } = getAuth(req);
        const deliveryId = String(req.params.deliveryId || '').trim();
        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 50;
        const data = await locationService.getDeliveryHistory(deliveryId, userId, role, { page, limit });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * POST /api/deliveries/:deliveryId/tracking/start
 * Worker or admin explicitly activates active live tracking session for an assigned delivery.
 */
export async function startDeliveryTracking(req, res, next) {
    try {
        const { userId, role } = getAuth(req);
        const deliveryId = String(req.params.deliveryId || '').trim();
        const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
        const job = await prisma.deliveryJob.findUnique({ where: { id: deliveryId } });
        if (job) {
            if (!isAdmin && job.assignedWorker !== userId) {
                throw new ForbiddenError('Only the assigned worker or admin can start tracking.', 'DELIVERY_NOT_ASSIGNED');
            }
            if (['DELIVERED', 'CANCELLED', 'FAILED'].includes(job.status)) {
                throw new BusinessRuleError(`Cannot start tracking when status is ${job.status}.`, 'DELIVERY_ALREADY_ENDED');
            }
            let updatedJob = job;
            if (job.status === DeliveryStatus.ASSIGNED) {
                updatedJob = await prisma.deliveryJob.update({
                    where: { id: job.id },
                    data: { status: DeliveryStatus.HEADING_TO_PICKUP },
                });
                await prisma.deliveryEvent.create({
                    data: {
                        jobId: job.id,
                        status: DeliveryStatus.HEADING_TO_PICKUP,
                        notes: 'Live delivery tracking started.',
                        ...(req.body?.latitude !== undefined && req.body?.longitude !== undefined
                            ? { latitude: Number(req.body.latitude), longitude: Number(req.body.longitude) }
                            : {}),
                    },
                });
            }
            if (role === 'DELIVERY_WORKER' && req.body?.latitude !== undefined && req.body?.longitude !== undefined) {
                await locationService.updateLiveLocation(userId, role, {
                    latitude: req.body.latitude,
                    longitude: req.body.longitude,
                    accuracy: req.body.accuracy,
                    heading: req.body.heading,
                    speed: req.body.speed,
                    deliveryJobId: job.id,
                    source: 'WORKER_TRACKING',
                    strictAccuracy: true,
                    forcePersist: true,
                });
            }
            await emitDeliveryLifecycleEvent({
                deliveryJobId: updatedJob.id,
                orderId: updatedJob.orderId,
                workerId: updatedJob.assignedWorker,
                status: updatedJob.status,
                trackingActive: true,
            });
            return res.json({
                success: true,
                message: 'Live delivery tracking started.',
                data: {
                    deliveryId: updatedJob.id,
                    status: updatedJob.status,
                    trackingActive: true,
                },
            });
        }
        const shipment = await prisma.shipment.findUnique({ where: { id: deliveryId } });
        if (!shipment)
            throw new NotFoundError('delivery', 'DELIVERY_NOT_FOUND');
        if (!isAdmin && shipment.assignedWorkerId !== userId) {
            throw new ForbiddenError('Only the assigned worker or admin can start tracking.', 'SHIPMENT_NOT_ASSIGNED');
        }
        if (['DELIVERED', 'CANCELLED', 'FAILED'].includes(shipment.status)) {
            throw new BusinessRuleError(`Cannot start tracking when shipment status is ${shipment.status}.`, 'DELIVERY_ALREADY_ENDED');
        }
        await emitDeliveryLifecycleEvent({
            shipmentId: shipment.id,
            workerId: shipment.assignedWorkerId,
            status: shipment.status,
            trackingActive: true,
        });
        return res.json({
            success: true,
            message: 'Live shipment tracking active.',
            data: {
                deliveryId: shipment.id,
                status: shipment.status,
                trackingActive: true,
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * POST /api/deliveries/:deliveryId/tracking/stop
 * Stops active live-tracking room broadcasts for a delivery (called on completion, cancellation, or pause).
 */
export async function stopDeliveryTracking(req, res, next) {
    try {
        const { userId, role } = getAuth(req);
        const deliveryId = String(req.params.deliveryId || '').trim();
        const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
        const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
            ? req.body.reason.trim()
            : 'TRACKING_STOPPED';
        const job = await prisma.deliveryJob.findUnique({ where: { id: deliveryId } });
        if (job) {
            if (!isAdmin && job.assignedWorker !== userId) {
                throw new ForbiddenError('Only the assigned worker or admin can stop tracking.', 'DELIVERY_NOT_ASSIGNED');
            }
            await emitDeliveryLifecycleEvent({
                deliveryJobId: job.id,
                orderId: job.orderId,
                workerId: job.assignedWorker,
                status: job.status,
                trackingActive: false,
                reason,
            });
            return res.json({
                success: true,
                message: 'Live tracking stopped for delivery.',
                data: { deliveryId: job.id, status: job.status, trackingActive: false, reason },
            });
        }
        const shipment = await prisma.shipment.findUnique({ where: { id: deliveryId } });
        if (!shipment)
            throw new NotFoundError('delivery', 'DELIVERY_NOT_FOUND');
        if (!isAdmin && shipment.assignedWorkerId !== userId) {
            throw new ForbiddenError('Only the assigned worker or admin can stop tracking.', 'SHIPMENT_NOT_ASSIGNED');
        }
        await emitDeliveryLifecycleEvent({
            shipmentId: shipment.id,
            workerId: shipment.assignedWorkerId,
            status: shipment.status,
            trackingActive: false,
            reason,
        });
        return res.json({
            success: true,
            message: 'Live tracking stopped for shipment.',
            data: { deliveryId: shipment.id, status: shipment.status, trackingActive: false, reason },
        });
    }
    catch (err) {
        return next(err);
    }
}
//# sourceMappingURL=delivery.controller.js.map
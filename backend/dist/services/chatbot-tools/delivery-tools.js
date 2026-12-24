import prisma from '../../config/prisma.js';
import { ForbiddenError } from '../../utils/errors.js';
import { asBoundedInt, asOptionalString } from './types.js';
export const deliveryTools = [
    {
        name: 'getMyDeliveryTasks',
        allowedRoles: ['DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyDeliveryTasks',
                description: 'Retrieve active assigned local delivery jobs, pending delivery offers, and assigned inter-city freight shipments for the authenticated delivery worker.',
                parameters: {
                    type: 'object',
                    properties: {
                        limit: { type: 'integer', description: 'Max tasks to return (1-10).' },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const limit = asBoundedInt(args.limit, 6, 1, 10);
            const [assignedJobs, pendingOffers, assignedShipments] = await Promise.all([
                prisma.deliveryJob.findMany({
                    where: {
                        assignedWorker: actor.userId,
                        status: { in: ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'] },
                    },
                    include: {
                        order: {
                            select: {
                                id: true,
                                tradeType: true,
                                paymentMethod: true,
                                deliveryAddress: true,
                                deliveryFee: true,
                                items: {
                                    take: 2,
                                    select: { quantity: true, listing: { select: { name: true, unit: true } } },
                                },
                            },
                        },
                    },
                    orderBy: { updatedAt: 'desc' },
                    take: limit,
                }),
                prisma.deliveryOffer.findMany({
                    where: {
                        workerId: actor.userId,
                        status: 'PENDING',
                        expiresAt: { gt: new Date() },
                    },
                    include: {
                        job: {
                            select: {
                                id: true,
                                pickupAddress: true,
                                dropoffAddress: true,
                                order: { select: { id: true, deliveryFee: true } },
                            },
                        },
                    },
                    orderBy: { offeredAt: 'desc' },
                    take: limit,
                }),
                prisma.shipment.findMany({
                    where: {
                        assignedWorkerId: actor.userId,
                        status: {
                            in: ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'],
                        },
                    },
                    select: {
                        id: true,
                        trackingNumber: true,
                        status: true,
                        originCityName: true,
                        destinationCityName: true,
                        totalCargoWeightKg: true,
                        scheduledPickupDate: true,
                        estimatedArrivalDate: true,
                    },
                    orderBy: { updatedAt: 'desc' },
                    take: limit,
                }),
            ]);
            return {
                activeLocalJobCount: assignedJobs.length,
                pendingOfferCount: pendingOffers.length,
                activeIntercityShipmentCount: assignedShipments.length,
                activeLocalJobs: assignedJobs.map((j) => ({
                    jobId: j.id,
                    orderId: j.orderId,
                    orderNumber: `#AGRI-${j.orderId.slice(-6).toUpperCase()}`,
                    status: j.status,
                    pickupAddress: j.pickupAddress,
                    dropoffAddress: j.dropoffAddress || j.order.deliveryAddress,
                    deliveryFeeEtb: Number(j.order.deliveryFee),
                    paymentMethod: j.order.paymentMethod,
                    produce: j.order.items.map((it) => `${it.listing.name} (${Number(it.quantity)} ${it.listing.unit})`),
                })),
                pendingOffers: pendingOffers.map((o) => ({
                    offerId: o.id,
                    jobId: o.jobId,
                    pickupAddress: o.job.pickupAddress,
                    dropoffAddress: o.job.dropoffAddress,
                    deliveryFeeEtb: Number(o.job.order.deliveryFee),
                    expiresAt: o.expiresAt,
                })),
                assignedIntercityShipments: assignedShipments,
            };
        },
    },
    {
        name: 'getMyDeliveryStatus',
        allowedRoles: ['BUYER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyDeliveryStatus',
                description: 'Check live delivery progress and milestone events for the caller active delivery (as a Delivery Worker) or latest/specific order delivery (as a Buyer). Enforces strict ownership.',
                parameters: {
                    type: 'object',
                    properties: {
                        deliveryOrOrderId: {
                            type: 'string',
                            description: 'Optional delivery job ID, shipment tracking number, or buyer order ID.',
                        },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const refId = asOptionalString(args.deliveryOrOrderId, 80);
            if (actor.role === 'DELIVERY_WORKER') {
                const job = await prisma.deliveryJob.findFirst({
                    where: {
                        assignedWorker: actor.userId,
                        ...(refId ? { id: refId } : {}),
                    },
                    include: {
                        order: { select: { id: true, status: true, deliveryAddress: true, tradeType: true } },
                        events: { orderBy: { occurredAt: 'desc' }, take: 5 },
                    },
                    orderBy: { updatedAt: 'desc' },
                });
                if (!job) {
                    return {
                        found: false,
                        message: 'No matching delivery assignment found for your courier account.',
                    };
                }
                return {
                    found: true,
                    deliveryType: 'LOCAL_JOB',
                    jobId: job.id,
                    orderNumber: `#AGRI-${job.order.id.slice(-6).toUpperCase()}`,
                    deliveryStatus: job.status,
                    orderStatus: job.order.status,
                    pickupAddress: job.pickupAddress,
                    dropoffAddress: job.dropoffAddress || job.order.deliveryAddress,
                    recentEvents: job.events.map((e) => ({
                        status: e.status,
                        notes: e.notes,
                        occurredAt: e.occurredAt,
                    })),
                };
            }
            // Buyer ownership-enforced lookup (supports both local DeliveryJob & inter-city Shipment)
            const normalizedSuffix = refId ? refId.replace(/^#?AGRI-/i, '').trim().toLowerCase() : null;
            const order = await prisma.order.findFirst({
                where: {
                    buyerId: actor.userId,
                    ...(refId && refId.length >= 20
                        ? { id: refId }
                        : normalizedSuffix
                            ? { id: { endsWith: normalizedSuffix, mode: 'insensitive' } }
                            : {}),
                },
                include: {
                    deliveryJob: {
                        include: {
                            worker: { select: { fullName: true, deliveryProfile: { select: { vehicleType: true } } } },
                            events: { orderBy: { occurredAt: 'desc' }, take: 4 },
                        },
                    },
                    shipmentOrders: {
                        include: {
                            shipment: {
                                select: {
                                    trackingNumber: true,
                                    status: true,
                                    originCityName: true,
                                    destinationCityName: true,
                                    scheduledPickupDate: true,
                                    estimatedArrivalDate: true,
                                    events: { orderBy: { occurredAt: 'desc' }, take: 4 },
                                },
                            },
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            if (!order) {
                return {
                    found: false,
                    message: 'No matching order delivery was found in your account.',
                };
            }
            const shipment = order.shipmentOrders[0]?.shipment;
            if (shipment) {
                return {
                    found: true,
                    deliveryType: order.fulfillmentType,
                    orderId: order.id,
                    orderNumber: `#AGRI-${order.id.slice(-6).toUpperCase()}`,
                    orderStatus: order.status,
                    shipment: {
                        trackingNumber: shipment.trackingNumber,
                        status: shipment.status,
                        originCity: shipment.originCityName,
                        destinationCity: shipment.destinationCityName,
                        scheduledPickupDate: shipment.scheduledPickupDate,
                        estimatedArrivalDate: shipment.estimatedArrivalDate,
                        recentEvents: shipment.events.map((e) => ({
                            status: e.status,
                            title: e.title,
                            occurredAt: e.occurredAt,
                        })),
                    },
                };
            }
            return {
                found: true,
                deliveryType: 'LOCAL_DELIVERY',
                orderId: order.id,
                orderNumber: `#AGRI-${order.id.slice(-6).toUpperCase()}`,
                orderStatus: order.status,
                deliveryJob: order.deliveryJob
                    ? {
                        status: order.deliveryJob.status,
                        courierName: order.deliveryJob.worker?.fullName || 'Assigning courier',
                        vehicleType: order.deliveryJob.worker?.deliveryProfile?.vehicleType || null,
                        recentEvents: order.deliveryJob.events.map((e) => ({
                            status: e.status,
                            notes: e.notes,
                            occurredAt: e.occurredAt,
                        })),
                    }
                    : null,
            };
        },
    },
];
//# sourceMappingURL=delivery-tools.js.map
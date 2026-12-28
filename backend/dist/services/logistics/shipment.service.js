import crypto from 'crypto';
import { AuditAction } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { NotificationService } from '../notification.service.js';
import { getActiveLogisticsPolicy, haversineDistanceKm, resolveCityByCoordinatesOrName } from './policy.service.js';
import { sanitizeActorId } from '../../middleware/requireAuth.js';
import { locationService } from '../location.service.js';
import { emitDeliveryLifecycleEvent, emitDeliveryLocationUpdate } from '../../socket.js';
import { syncParentOrderStatus } from '../order-hierarchy.service.js';
import { FinancialLedgerService } from '../financial-ledger.service.js';
/** Valid state transitions enforced by the shipment finite state machine */
const VALID_SHIPMENT_TRANSITIONS = {
    REQUESTED: ['QUOTATION_PENDING', 'AWAITING_APPROVAL', 'SCHEDULED', 'CANCELLED'],
    QUOTATION_PENDING: ['AWAITING_APPROVAL', 'SCHEDULED', 'CANCELLED'],
    AWAITING_APPROVAL: ['SCHEDULED', 'CANCELLED'],
    SCHEDULED: ['PICKUP_IN_PROGRESS', 'FAILED', 'CANCELLED'],
    PICKUP_IN_PROGRESS: ['LOADING', 'FAILED', 'CANCELLED'],
    LOADING: ['READY_FOR_DISPATCH', 'PICKUP_IN_PROGRESS', 'FAILED'],
    READY_FOR_DISPATCH: ['IN_TRANSIT', 'FAILED'],
    IN_TRANSIT: ['ARRIVED', 'FAILED'],
    ARRIVED: ['UNLOADING', 'FAILED'],
    UNLOADING: ['DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED'],
    DELIVERED: [],
    PARTIALLY_DELIVERED: [],
    FAILED: ['SCHEDULED', 'CANCELLED'],
    CANCELLED: [],
};
/** Nearest-neighbor sorting so multi-stop pickups follow an efficient farm corridor order */
function sortPickupsByCorridor(pickups, startLat, startLng) {
    if (pickups.length <= 1)
        return pickups;
    const remaining = [...pickups];
    const ordered = [];
    let curLat = startLat ?? remaining[0].lat;
    let curLng = startLng ?? remaining[0].lng;
    while (remaining.length > 0) {
        let bestIdx = 0;
        let bestDist = Number.POSITIVE_INFINITY;
        for (let i = 0; i < remaining.length; i++) {
            const d = haversineDistanceKm(curLat, curLng, remaining[i].lat, remaining[i].lng);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        const nextStop = remaining.splice(bestIdx, 1)[0];
        ordered.push(nextStop);
        curLat = nextStop.lat;
        curLng = nextStop.lng;
    }
    return ordered;
}
async function assertCarrierOrAdminShipmentAccess(shipmentId, actor) {
    if (!actor)
        return;
    if (actor.role === 'ADMIN' || actor.role === 'SUPERADMIN')
        return;
    const shipment = await prisma.shipment.findUnique({
        where: { id: shipmentId },
        select: { id: true, assignedWorkerId: true },
    });
    if (!shipment) {
        throw new NotFoundError('Shipment');
    }
    if (shipment.assignedWorkerId !== actor.userId) {
        throw new ForbiddenError('You are not authorized to modify a shipment that is not assigned to you.');
    }
}
export const shipmentService = {
    /**
     * Create a new shipment record linked to a confirmed inter-city order (100% idempotent).
     */
    async createShipmentFromOrder(orderId, externalTx) {
        const db = externalTx || prisma;
        // Idempotency guard: if a shipment already exists for this order, return it cleanly
        const existingLink = await db.shipmentOrder.findFirst({
            where: { orderId },
            include: { shipment: true },
        });
        if (existingLink) {
            return existingLink.shipment;
        }
        const order = await db.order.findUnique({
            where: { id: orderId },
            include: {
                items: {
                    include: {
                        listing: {
                            include: {
                                farmer: { select: { id: true, fullName: true } },
                                farmerProfile: { select: { farmName: true, farmLatitude: true, farmLongitude: true } },
                            },
                        },
                    },
                },
                quotationSnapshot: true,
                buyer: { select: { id: true, fullName: true } },
            },
        });
        if (!order) {
            throw new NotFoundError('Order');
        }
        let totalWeightKg = 0;
        let totalVolumeM3 = 0;
        let requiresColdChain = order.quotationSnapshot?.handlingRequirement === 'COLD_CHAIN_REFRIGERATED';
        const pickupsMap = new Map();
        for (const item of order.items) {
            const qty = Number(item.quantity);
            totalWeightKg += qty;
            const volPerUnit = item.listing?.cargoVolumePerUnitM3 || 0.003;
            totalVolumeM3 += qty * volPerUnit;
            if (item.listing?.handlingRequirement === 'COLD_CHAIN_REFRIGERATED') {
                requiresColdChain = true;
            }
            const farmerId = item.listing.farmerId;
            const existing = pickupsMap.get(farmerId);
            if (existing) {
                existing.weight += qty;
            }
            else {
                pickupsMap.set(farmerId, {
                    farmerId,
                    lat: item.listing.pickupLatitude || item.listing.farmerProfile?.farmLatitude || 9.01,
                    lng: item.listing.pickupLongitude || item.listing.farmerProfile?.farmLongitude || 38.76,
                    address: item.listing.farmerProfile?.farmName ||
                        `${item.listing.farmer?.fullName || 'Farmer'} Farm Gate`,
                    weight: qty,
                });
            }
        }
        const category = order.quotationSnapshot?.vehicleCategory || (requiresColdChain ? 'REEFER_VAN_COLD_CHAIN' : 'LIGHT_PICKUP_1T');
        const totalTransportCost = Number(order.transportFee || order.quotationSnapshot?.totalTransportCost || 0);
        const loadingFeeAmount = Number(order.loadingFee || order.quotationSnapshot?.handlingSurcharge || 0);
        const logisticsCommission = Number(order.logisticsCommission || order.quotationSnapshot?.commissionAmount || 0);
        const produceAmount = Number(order.productSubtotal || 0);
        const netCarrierPayout = Math.max(0, Number((totalTransportCost - logisticsCommission).toFixed(2)));
        const netFarmerPayout = Math.max(0, Number((produceAmount - Number(order.platformCommission || 0)).toFixed(2)));
        const firstPickup = Array.from(pickupsMap.values())[0];
        const originGeo = order.quotationSnapshot?.originCity
            ? await resolveCityByCoordinatesOrName({ cityName: order.quotationSnapshot.originCity, latitude: firstPickup?.lat, longitude: firstPickup?.lng })
            : await resolveCityByCoordinatesOrName({ latitude: firstPickup?.lat, longitude: firstPickup?.lng });
        const destGeo = order.quotationSnapshot?.destinationCity
            ? await resolveCityByCoordinatesOrName({ cityName: order.quotationSnapshot.destinationCity, latitude: order.deliveryLatitude, longitude: order.deliveryLongitude })
            : await resolveCityByCoordinatesOrName({ latitude: order.deliveryLatitude, longitude: order.deliveryLongitude });
        const orderedPickups = sortPickupsByCorridor(Array.from(pickupsMap.values()));
        const trackingNumber = `SHP-${order.id.slice(-6).toUpperCase()}-${crypto.randomInt(1000, 9999)}`;
        const deliveryOtp = order.deliveryOtp || crypto.randomInt(100000, 999999).toString();
        const deliveryOtpExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const runCreation = async (tx) => {
            // Check again inside tx against race condition
            const dupCheck = await tx.shipmentOrder.findFirst({
                where: { orderId },
                include: { shipment: true },
            });
            if (dupCheck)
                return dupCheck.shipment;
            await tx.order.update({
                where: { id: orderId },
                data: {
                    deliveryOtp,
                    deliveryOtpExpiresAt,
                    deliveryOtpAttempts: 0,
                    tradeType: 'INTERCITY',
                    fulfillmentType: order.fulfillmentType === 'INTERCITY_CONSOLIDATED' ? 'INTERCITY_CONSOLIDATED' : 'INTERCITY_BULK',
                },
            });
            const shipment = await tx.shipment.create({
                data: {
                    trackingNumber,
                    originCityId: originGeo.cityId,
                    destinationCityId: destGeo.cityId,
                    originCityName: originGeo.cityName,
                    destinationCityName: destGeo.cityName,
                    requiredCategory: category,
                    requiresColdChain,
                    totalCargoWeightKg: totalWeightKg,
                    totalCargoVolumeM3: Number(totalVolumeM3.toFixed(3)),
                    totalTransportCost,
                    status: 'REQUESTED',
                    scheduledPickupDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
                    shipmentOrders: {
                        create: {
                            orderId,
                            allocatedTransportCost: totalTransportCost,
                            originalTransportCost: totalTransportCost,
                            cargoWeightKg: totalWeightKg,
                            cargoVolumeM3: Number(totalVolumeM3.toFixed(3)),
                            deliverySequence: 1,
                            status: 'SCHEDULED',
                        },
                    },
                    pickups: {
                        create: orderedPickups.map((p, idx) => ({
                            orderId,
                            farmerId: p.farmerId,
                            pickupSequence: idx + 1,
                            pickupLatitude: p.lat,
                            pickupLongitude: p.lng,
                            pickupAddress: p.address,
                            collectedQuantityKg: p.weight,
                            status: 'PENDING',
                        })),
                    },
                    events: {
                        create: {
                            status: 'REQUESTED',
                            title: 'Inter-City Freight Shipment Requested',
                            description: `Shipment ${trackingNumber} created (${originGeo.cityName} -> ${destGeo.cityName}, ${totalWeightKg} kg). Ready for verified carrier assignment.`,
                        },
                    },
                },
            });
            await tx.transportSettlement.create({
                data: {
                    shipmentId: shipment.id,
                    orderId,
                    farmerId: orderedPickups[0]?.farmerId || null,
                    produceAmount,
                    transportAmount: totalTransportCost,
                    loadingFeeAmount,
                    platformCommission: logisticsCommission,
                    netCarrierPayout,
                    netFarmerPayout,
                    status: 'PENDING_DELIVERY',
                    notes: 'Created on confirmed inter-city order shipment generation.',
                },
            });
            return shipment;
        };
        const createdShipment = externalTx
            ? await runCreation(externalTx)
            : await prisma.$transaction(runCreation, { maxWait: 15000, timeout: 30000 });
        // Non-blocking notifications to buyer & farmers
        NotificationService.notifyUserLogisticsEvent({
            userId: order.buyerId,
            title: `Inter-City Shipment ${createdShipment.trackingNumber} Scheduled`,
            message: `Your inter-city order shipment #${createdShipment.trackingNumber} (${originGeo.cityName} to ${destGeo.cityName}) has been queued. Delivery OTP: ${deliveryOtp}. Keep this code private until unloading inspection.`,
            type: 'SHIPMENT_CREATED',
            metadata: { shipmentId: createdShipment.id, orderId, trackingNumber: createdShipment.trackingNumber, isDeliveryOtp: true },
            sendSms: true,
            sendEmail: true,
        });
        for (const p of pickupsMap.values()) {
            NotificationService.notifyUserLogisticsEvent({
                userId: p.farmerId,
                title: `Bulk Farm Pickup Scheduled (#${createdShipment.trackingNumber})`,
                message: `Inter-city freight order (${p.weight} kg) is confirmed for farm-gate pickup at ${p.address}. Please prepare harvest and confirm availability.`,
                type: 'FARMER_PICKUP_SCHEDULED',
                metadata: { shipmentId: createdShipment.id, orderId },
                sendSms: true,
            });
        }
        return createdShipment;
    },
    /**
     * Assign a verified truck delivery worker to an available shipment (atomic race-safe).
     * Eligibility is determined dynamically from the worker's DeliveryWorkerProfile
     * (vehicleType, vehicleCapacityKg, usableCargoVolumeM3, hasRefrigeration).
     */
    async assignShipmentToWorker(shipmentId, workerUserId, isAdminOverride = false) {
        const [shipment, workerUser, activeWorkerShipment] = await Promise.all([
            prisma.shipment.findUnique({
                where: { id: shipmentId },
                include: {
                    shipmentOrders: { include: { order: { select: { id: true, buyerId: true } } } },
                    pickups: { select: { farmerId: true } },
                },
            }),
            prisma.user.findUnique({
                where: { id: workerUserId },
                include: { deliveryProfile: true },
            }),
            prisma.shipment.findFirst({
                where: {
                    assignedWorkerId: workerUserId,
                    id: { not: shipmentId },
                    status: {
                        in: [
                            'SCHEDULED',
                            'PICKUP_IN_PROGRESS',
                            'LOADING',
                            'READY_FOR_DISPATCH',
                            'IN_TRANSIT',
                            'ARRIVED',
                            'UNLOADING',
                        ],
                    },
                },
                select: { id: true, trackingNumber: true },
            }),
        ]);
        if (!shipment)
            throw new NotFoundError('Shipment');
        if (!workerUser || workerUser.role !== 'DELIVERY_WORKER' || !workerUser.deliveryProfile) {
            throw new NotFoundError('Delivery worker profile');
        }
        const profile = workerUser.deliveryProfile;
        if (profile.verificationStatus !== 'VERIFIED' || !workerUser.isActive) {
            throw new BusinessRuleError('Your delivery worker account must be VERIFIED and active before claiming or receiving inter-city shipments.', 'WORKER_UNVERIFIED', 'workerId', 403);
        }
        const eligibleIntercityVehicles = ['PICKUP_TRUCK', 'TRUCK'];
        if (!eligibleIntercityVehicles.includes(profile.vehicleType)) {
            throw new BusinessRuleError(`Only verified workers with a Pickup Truck or Heavy Truck can haul inter-city bulk freight (current vehicle: ${profile.vehicleType}).`, 'VEHICLE_TYPE_INELIGIBLE', 'vehicleType', 403);
        }
        if (shipment.requiresColdChain && !profile.hasRefrigeration) {
            throw new BusinessRuleError('Your registered truck lacks cold-chain refrigeration required for this perishable inter-city cargo.', 'COLD_CHAIN_REQUIRED', 'hasRefrigeration', 400);
        }
        const capacityKg = Number(profile.vehicleCapacityKg || 0);
        if (capacityKg < shipment.totalCargoWeightKg) {
            throw new BusinessRuleError(`Cargo payload (${shipment.totalCargoWeightKg} kg) exceeds your registered vehicle max capacity (${capacityKg} kg).`, 'CAPACITY_EXCEEDED_WEIGHT', 'vehicleCapacityKg', 400);
        }
        const effectiveVolumeM3 = profile.usableCargoVolumeM3 ?? Math.max(1, Number((capacityKg / 180).toFixed(2)));
        if (effectiveVolumeM3 < shipment.totalCargoVolumeM3) {
            throw new BusinessRuleError(`Cargo volume (${shipment.totalCargoVolumeM3} m³) exceeds your registered usable cargo volume (${effectiveVolumeM3} m³).`, 'CAPACITY_EXCEEDED_VOLUME', 'usableCargoVolumeM3', 400);
        }
        if (!isAdminOverride && activeWorkerShipment) {
            throw new BusinessRuleError(`You already have an active inter-city shipment (${activeWorkerShipment.trackingNumber}) in progress.`, 'WORKER_BUSY_INTERCITY', 'workerId', 409);
        }
        const updatedId = await prisma.$transaction(async (tx) => {
            // Re-check inside transaction to eliminate concurrent shipment claim races
            if (!isAdminOverride) {
                const concurrentActive = await tx.shipment.findFirst({
                    where: {
                        assignedWorkerId: workerUserId,
                        status: { in: ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] },
                        id: { not: shipmentId },
                    },
                    select: { trackingNumber: true },
                });
                if (concurrentActive) {
                    throw new BusinessRuleError(`You already have an active inter-city shipment (${concurrentActive.trackingNumber}) in progress.`, 'WORKER_BUSY_INTERCITY', 'workerId', 409);
                }
            }
            // Atomic claim check to prevent double-booking race conditions (AWAITING_APPROVAL blocked until approved)
            const claimRes = await tx.shipment.updateMany({
                where: {
                    id: shipmentId,
                    status: {
                        in: isAdminOverride
                            ? ['REQUESTED', 'SCHEDULED', 'QUOTATION_PENDING', 'AWAITING_APPROVAL', 'FAILED']
                            : ['REQUESTED', 'SCHEDULED', 'QUOTATION_PENDING', 'FAILED'],
                    },
                    ...(isAdminOverride ? {} : { assignedWorkerId: null }),
                },
                data: {
                    assignedWorkerId: workerUserId,
                    status: 'SCHEDULED',
                },
            });
            if (claimRes.count === 0) {
                throw new ConflictError('This shipment has already been claimed by another worker or is no longer open for dispatch.', 'SHIPMENT_ALREADY_ASSIGNED', 'shipmentId');
            }
            await tx.transportSettlement.updateMany({
                where: { shipmentId },
                data: { workerId: workerUserId },
            });
            const plateLabel = profile.vehiclePlate ? `, ${profile.vehiclePlate}` : '';
            await tx.shipmentEvent.create({
                data: {
                    shipmentId,
                    status: 'SCHEDULED',
                    title: isAdminOverride ? 'Admin Assigned Truck Worker' : 'Verified Truck Worker Claimed Shipment',
                    description: `Assigned to ${workerUser.fullName} (${profile.vehicleType}${plateLabel}, max ${capacityKg} kg).`,
                },
            });
            return shipmentId;
        }, { maxWait: 15000, timeout: 45000 });
        const assignedShipment = await prisma.shipment.findUniqueOrThrow({
            where: { id: updatedId },
            include: {
                worker: { select: { id: true, fullName: true, phone: true, deliveryProfile: true } },
                pickups: true,
                events: { orderBy: { occurredAt: 'desc' } },
            },
        });
        const vehicleDesc = profile.vehiclePlate
            ? `${workerUser.fullName} (${profile.vehicleType}, ${profile.vehiclePlate})`
            : `${workerUser.fullName} (${profile.vehicleType})`;
        // Non-blocking notifications
        for (const so of shipment.shipmentOrders) {
            NotificationService.notifyUserLogisticsEvent({
                userId: so.order.buyerId,
                title: `Carrier Assigned to Shipment ${shipment.trackingNumber}`,
                message: `${vehicleDesc} has been scheduled to collect and deliver your inter-city order.`,
                type: 'CARRIER_ASSIGNED',
                metadata: { shipmentId, orderId: so.order.id },
            });
        }
        for (const p of shipment.pickups) {
            NotificationService.notifyUserLogisticsEvent({
                userId: p.farmerId,
                title: `Truck Dispatched for Farm Gate Pickup (${shipment.trackingNumber})`,
                message: `${vehicleDesc} is scheduled for your farm gate pickup.`,
                type: 'PICKUP_TRUCK_ASSIGNED',
                metadata: { shipmentId },
            });
        }
        return assignedShipment;
    },
    /**
     * Unassign/Reject a shipment assignment before dispatch so another verified truck worker can take it.
     */
    async rejectOrUnassignShipment(shipmentId, actor, reason) {
        await assertCarrierOrAdminShipmentAccess(shipmentId, actor);
        const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
        if (!shipment)
            throw new NotFoundError('Shipment');
        if (!['SCHEDULED', 'PICKUP_IN_PROGRESS', 'FAILED'].includes(shipment.status)) {
            throw new BusinessRuleError(`Cannot unassign shipment in status ${shipment.status}. Reassignment requires administrator recovery if already loaded/in-transit.`, 'INVALID_UNASSIGN_STATE', 'status', 400);
        }
        return prisma.$transaction(async (tx) => {
            const updated = await tx.shipment.update({
                where: { id: shipmentId },
                data: {
                    assignedWorkerId: null,
                    status: 'REQUESTED',
                },
            });
            await tx.transportSettlement.updateMany({
                where: { shipmentId },
                data: { workerId: null },
            });
            await tx.shipmentEvent.create({
                data: {
                    shipmentId,
                    status: 'REQUESTED',
                    title: 'Carrier Assignment Released',
                    description: reason || 'Carrier released assignment back to the dispatch pool.',
                    actorId: actor.userId,
                },
            });
            return updated;
        });
    },
    async rescheduleShipment(shipmentId, adminId, data) {
        const existing = await prisma.shipment.findUnique({ where: { id: shipmentId } });
        if (!existing)
            throw new NotFoundError('Shipment');
        const updated = await prisma.$transaction(async (tx) => {
            const next = await tx.shipment.update({
                where: { id: shipmentId },
                data: {
                    ...(data.scheduledPickupDate ? { scheduledPickupDate: new Date(data.scheduledPickupDate) } : {}),
                    ...(data.estimatedArrivalDate ? { estimatedArrivalDate: new Date(data.estimatedArrivalDate) } : {}),
                },
            });
            await tx.shipmentEvent.create({
                data: {
                    shipmentId,
                    status: next.status,
                    title: 'Shipment Schedule Updated',
                    description: data.reason || 'Operations updated pickup or arrival schedule.',
                    actorId: sanitizeActorId(adminId),
                },
            });
            await tx.auditLog.create({
                data: {
                    actorId: sanitizeActorId(adminId),
                    action: AuditAction.UPDATE,
                    entityType: 'Shipment',
                    entityId: shipmentId,
                    previousValue: { scheduledPickupDate: existing.scheduledPickupDate, estimatedArrivalDate: existing.estimatedArrivalDate },
                    newValue: { scheduledPickupDate: next.scheduledPickupDate, estimatedArrivalDate: next.estimatedArrivalDate },
                    reason: data.reason || 'Admin rescheduled shipment',
                },
            });
            return next;
        }, { maxWait: 15000, timeout: 30000 });
        return updated;
    },
    /**
     * Farmer or Assigned Carrier confirms gate collection handover at the farm gate.
     */
    async confirmPickupHandover(pickupId, data, actor) {
        const pickup = await prisma.shipmentPickup.findUnique({
            where: { id: pickupId },
            include: {
                shipment: {
                    include: {
                        pickups: true,
                        shipmentOrders: { select: { orderId: true } },
                    },
                },
            },
        });
        if (!pickup)
            throw new NotFoundError('Pickup stop');
        if (data.shipmentId && pickup.shipmentId !== data.shipmentId) {
            throw new ForbiddenError('Pickup stop does not belong to the specified shipment.');
        }
        if (!['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH'].includes(pickup.shipment.status)) {
            throw new BusinessRuleError(`Cannot confirm farm pickup when shipment is in "${pickup.shipment.status}" status.`, 'INVALID_SHIPMENT_STATE_FOR_PICKUP', 'status', 409);
        }
        if (actor && actor.role !== 'ADMIN' && actor.role !== 'SUPERADMIN') {
            const isFarmerOwner = pickup.farmerId === actor.userId;
            const isAssignedCarrier = pickup.shipment.assignedWorkerId === actor.userId;
            if (!isFarmerOwner && !isAssignedCarrier) {
                throw new ForbiddenError('Only the farm owner or assigned delivery worker can confirm this pickup handover.');
            }
        }
        if (!Number.isFinite(data.collectedQuantityKg) || data.collectedQuantityKg <= 0) {
            throw new BusinessRuleError('Collected quantity must be greater than zero kg.', 'INVALID_PICKUP_QTY', 'collectedQuantityKg', 400);
        }
        const updatedPickup = await prisma.$transaction(async (tx) => {
            const res = await tx.shipmentPickup.update({
                where: { id: pickupId },
                data: {
                    collectedQuantityKg: Number(data.collectedQuantityKg),
                    packageCount: data.packageCount ?? null,
                    cargoCondition: data.cargoCondition || 'GOOD',
                    photoEvidenceUrl: data.photoEvidenceUrl || pickup.photoEvidenceUrl,
                    notes: data.notes || null,
                    farmerConfirmed: data.farmerConfirmed ?? true,
                    farmerConfirmedAt: new Date(),
                    actualArrivalTime: pickup.actualArrivalTime || new Date(),
                    collectedAt: new Date(),
                    status: 'LOADED',
                },
            });
            const allPickups = await tx.shipmentPickup.findMany({ where: { shipmentId: pickup.shipmentId } });
            const allLoaded = allPickups.every((p) => p.id === pickupId || p.status === 'LOADED');
            const nextShipmentStatus = allLoaded ? 'READY_FOR_DISPATCH' : 'LOADING';
            await tx.shipment.update({
                where: { id: pickup.shipmentId },
                data: { status: nextShipmentStatus },
            });
            const orderIds = pickup.shipment.shipmentOrders.map((o) => o.orderId);
            if (orderIds.length > 0 && allLoaded) {
                await tx.order.updateMany({
                    where: { id: { in: orderIds }, status: { in: ['CONFIRMED', 'PREPARING'] } },
                    data: { status: 'READY_FOR_PICKUP' },
                });
                for (const oid of orderIds) {
                    await syncParentOrderStatus(tx, oid);
                }
            }
            await tx.shipmentEvent.create({
                data: {
                    shipmentId: pickup.shipmentId,
                    status: nextShipmentStatus,
                    title: allLoaded ? 'All Farm Pickups Loaded & Secured' : `Farm Stop #${pickup.pickupSequence} Loaded`,
                    description: allLoaded
                        ? `All produce (${allPickups.length} stop(s)) weighed and loaded. Ready for highway dispatch.`
                        : `Collected ${data.collectedQuantityKg} kg from ${pickup.pickupAddress}.`,
                    latitude: pickup.pickupLatitude,
                    longitude: pickup.pickupLongitude,
                    actorId: actor?.userId || null,
                },
            });
            return res;
        }, { maxWait: 15000, timeout: 30000 });
        if (pickup.farmerId) {
            NotificationService.notifyUserLogisticsEvent({
                userId: pickup.farmerId,
                title: `Farm Pickup Confirmed (${pickup.shipment.trackingNumber})`,
                message: `Handover of ${data.collectedQuantityKg} kg at ${pickup.pickupAddress} was recorded (${data.cargoCondition || 'GOOD'}).`,
                type: 'PICKUP_CONFIRMED',
                metadata: { shipmentId: pickup.shipmentId, pickupId },
            });
        }
        return updatedPickup;
    },
    /**
     * Update shipment transportation milestone (enforces ownership, valid FSM transition, and blocks driver closing DELIVERED).
     */
    async updateMilestone(shipmentId, newStatus, data, actor) {
        if (actor) {
            await assertCarrierOrAdminShipmentAccess(shipmentId, actor);
        }
        const shipment = await prisma.shipment.findUnique({
            where: { id: shipmentId },
            include: {
                pickups: true,
                shipmentOrders: { include: { order: { select: { id: true, buyerId: true, deliveryOtp: true } } } },
            },
        });
        if (!shipment)
            throw new NotFoundError('Shipment');
        // SECURITY RULE: Carriers/drivers CANNOT manually set DELIVERED or PARTIALLY_DELIVERED; Buyer OTP is required
        const isAdminOverride = Boolean(actor?.isAdminOverride && (actor.role === 'ADMIN' || actor.role === 'SUPERADMIN'));
        if ((newStatus === 'DELIVERED' || newStatus === 'PARTIALLY_DELIVERED') && !isAdminOverride) {
            throw new ForbiddenError('Delivery completion requires buyer 6-digit OTP verification at destination offloading. Carriers may advance status up to UNLOADING.');
        }
        const allowed = VALID_SHIPMENT_TRANSITIONS[shipment.status];
        if (!allowed || !allowed.includes(newStatus)) {
            throw new BusinessRuleError(`Invalid status transition from ${shipment.status} to ${newStatus}. Allowed transitions: ${allowed ? allowed.join(', ') : 'none'}.`, 'INVALID_TRANSITION', 'status', 400);
        }
        // Check pickups are loaded before dispatching into IN_TRANSIT
        if ((newStatus === 'IN_TRANSIT' || newStatus === 'READY_FOR_DISPATCH') && !isAdminOverride) {
            const pendingPickups = shipment.pickups.filter((p) => p.status !== 'LOADED');
            if (pendingPickups.length > 0) {
                throw new BusinessRuleError(`Cannot mark shipment as ${newStatus} while ${pendingPickups.length} farm pickup stop(s) remain uncollected.`, 'PICKUPS_INCOMPLETE', 'status', 400);
            }
        }
        const updated = await prisma.$transaction(async (tx) => {
            const next = await tx.shipment.update({
                where: { id: shipmentId },
                data: {
                    status: newStatus,
                    ...(newStatus === 'IN_TRANSIT' && !shipment.actualPickupDate ? { actualPickupDate: new Date() } : {}),
                    ...(newStatus === 'DELIVERED' ? { actualDeliveryDate: new Date() } : {}),
                },
            });
            if (newStatus === 'IN_TRANSIT' || newStatus === 'ARRIVED') {
                const orderIds = shipment.shipmentOrders.map((so) => so.orderId);
                if (orderIds.length > 0) {
                    await tx.order.updateMany({
                        where: { id: { in: orderIds } },
                        data: { status: 'IN_TRANSIT' },
                    });
                    for (const oid of orderIds) {
                        await syncParentOrderStatus(tx, oid);
                    }
                }
                if (shipment.assignedWorkerId && data.latitude !== undefined && data.longitude !== undefined) {
                    await tx.deliveryWorkerProfile.updateMany({
                        where: { userId: shipment.assignedWorkerId },
                        data: {
                            lastLatitude: data.latitude,
                            lastLongitude: data.longitude,
                            lastLocationAt: new Date(),
                        },
                    });
                }
            }
            await tx.shipmentEvent.create({
                data: {
                    shipmentId,
                    status: newStatus,
                    title: data.title || `Milestone: ${newStatus.replace(/_/g, ' ')}`,
                    description: data.notes || null,
                    latitude: data.latitude || null,
                    longitude: data.longitude || null,
                    actorId: actor?.userId || data.actorId || null,
                },
            });
            return next;
        }, { maxWait: 15000, timeout: 30000 });
        if (shipment.assignedWorkerId && data.latitude !== undefined && data.longitude !== undefined) {
            const loc = await locationService.updateLiveLocation(shipment.assignedWorkerId, 'DELIVERY_WORKER', {
                latitude: data.latitude,
                longitude: data.longitude,
                shipmentId: ['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED', 'FAILED'].includes(newStatus)
                    ? undefined
                    : shipmentId,
                source: 'SHIPMENT_MILESTONE',
                forcePersist: true,
            }).catch(() => null);
            if (loc) {
                emitDeliveryLocationUpdate({
                    workerId: shipment.assignedWorkerId,
                    latitude: loc.latitude,
                    longitude: loc.longitude,
                    accuracy: loc.accuracy,
                    heading: loc.heading,
                    speed: loc.speed,
                    recordedAt: loc.recordedAt,
                    shipmentIds: [shipmentId],
                });
            }
        }
        const trackingActive = !['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED', 'FAILED'].includes(newStatus);
        await emitDeliveryLifecycleEvent({
            shipmentId,
            workerId: shipment.assignedWorkerId,
            status: newStatus,
            trackingActive,
            reason: newStatus,
        });
        if (newStatus === 'IN_TRANSIT' || newStatus === 'ARRIVED' || newStatus === 'UNLOADING') {
            for (const so of shipment.shipmentOrders) {
                const msg = newStatus === 'ARRIVED' || newStatus === 'UNLOADING'
                    ? `Your shipment ${shipment.trackingNumber} has arrived at destination! Inspect cargo weight & quality, then confirm with your private 6-digit OTP (${so.order.deliveryOtp || 'see order details'}).`
                    : `Shipment ${shipment.trackingNumber} is now IN TRANSIT on the highway corridor.`;
                NotificationService.notifyUserLogisticsEvent({
                    userId: so.order.buyerId,
                    title: `Shipment ${shipment.trackingNumber}: ${newStatus.replace(/_/g, ' ')}`,
                    message: msg,
                    type: 'SHIPMENT_MILESTONE',
                    metadata: { shipmentId, orderId: so.orderId, status: newStatus, isDeliveryOtp: newStatus === 'ARRIVED' && Boolean(so.order.deliveryOtp) },
                    sendSms: newStatus === 'ARRIVED',
                });
            }
        }
        return updated;
    },
    /**
     * Buyer Delivery Verification using 6-Digit OTP with brute-force lockout, expiry,
     * partial delivery shortage handling, and automatic dispute + settlement hold.
     */
    async verifyBuyerDelivery(shipmentOrderId, buyerId, data) {
        const policy = await getActiveLogisticsPolicy();
        const maxAttempts = policy.otpMaxAttempts || 5;
        const shipmentOrder = await prisma.shipmentOrder.findUnique({
            where: { id: shipmentOrderId },
            include: {
                order: { include: { items: { include: { listing: { select: { farmerId: true } } } } } },
                shipment: { include: { shipmentOrders: true } },
                deliveryConfirmation: true,
            },
        });
        if (!shipmentOrder)
            throw new NotFoundError('Shipment order');
        if (shipmentOrder.order.buyerId !== buyerId) {
            throw new ForbiddenError('Only the purchasing buyer can submit delivery verification.');
        }
        if (shipmentOrder.deliveryConfirmation) {
            throw new ConflictError('Delivery verification has already been completed for this shipment order.', 'ALREADY_CONFIRMED');
        }
        if ((shipmentOrder.order.deliveryOtpAttempts || 0) >= maxAttempts) {
            throw new BusinessRuleError(`Maximum OTP retry limit (${maxAttempts}) reached. Request a fresh OTP before verifying delivery.`, 'OTP_MAX_ATTEMPTS_EXCEEDED', 'otpCode', 429);
        }
        if (shipmentOrder.order.deliveryOtpExpiresAt &&
            shipmentOrder.order.deliveryOtpExpiresAt.getTime() < Date.now()) {
            throw new BusinessRuleError('Delivery confirmation OTP has expired. Please request a refreshed OTP.', 'OTP_EXPIRED', 'otpCode', 400);
        }
        const expectedOtp = shipmentOrder.order.deliveryOtp?.trim() || '';
        const submittedOtp = (data.otpCode || '').trim();
        const otpA = Buffer.from(submittedOtp, 'utf8');
        const otpB = Buffer.from(expectedOtp, 'utf8');
        if (!expectedOtp || !submittedOtp || otpA.length !== otpB.length || !crypto.timingSafeEqual(otpA, otpB)) {
            const updatedAttempts = (shipmentOrder.order.deliveryOtpAttempts || 0) + 1;
            await prisma.order.update({
                where: { id: shipmentOrder.orderId },
                data: { deliveryOtpAttempts: { increment: 1 } },
            });
            const remaining = Math.max(0, maxAttempts - updatedAttempts);
            throw new BusinessRuleError(`Invalid 6-digit delivery confirmation PIN. ${remaining} attempt(s) remaining.`, 'INVALID_OTP', 'otpCode', 400);
        }
        if (!Number.isFinite(data.receivedQuantityKg) || data.receivedQuantityKg < 0) {
            throw new BusinessRuleError('Received cargo weight cannot be negative.', 'INVALID_RECEIVED_WEIGHT', 'receivedQuantityKg', 400);
        }
        const dispatchedWeight = shipmentOrder.cargoWeightKg;
        const receivedWeight = Number(data.receivedQuantityKg);
        const shortageKg = Math.max(0, Number((dispatchedWeight - receivedWeight).toFixed(2)));
        const condition = (data.cargoCondition || 'SATISFACTORY').toUpperCase();
        const hasDispute = shortageKg > 0.5 ||
            condition === 'DAMAGED' ||
            condition === 'SPOILED' ||
            Boolean(data.raiseDispute);
        const confirmation = await prisma.$transaction(async (tx) => {
            let createdDisputeId = null;
            if (hasDispute) {
                const dispute = await tx.dispute.create({
                    data: {
                        orderId: shipmentOrder.orderId,
                        raisedById: buyerId,
                        reason: shortageKg > 0.5
                            ? `Inter-City Freight Weight Shortage: Dispatched ${dispatchedWeight} kg, Received ${receivedWeight} kg (${shortageKg} kg missing).`
                            : `Inter-City Cargo Quality Incident (${condition}) reported at destination offloading.`,
                        description: data.buyerNotes || 'Reported during OTP delivery inspection.',
                        status: 'OPEN',
                    },
                });
                createdDisputeId = dispute.id;
            }
            const conf = await tx.deliveryConfirmation.create({
                data: {
                    shipmentOrderId,
                    dispatchedQuantityKg: dispatchedWeight,
                    receivedQuantityKg: receivedWeight,
                    shortageQuantityKg: shortageKg,
                    cargoCondition: condition,
                    verifiedWithOtp: true,
                    buyerNotes: data.buyerNotes || null,
                    hasDispute,
                    disputeId: createdDisputeId,
                    resolutionStatus: hasDispute ? 'PENDING_REVIEW' : 'NONE',
                    photoEvidenceUrl: data.photoEvidenceUrl || null,
                },
            });
            const orderEndStatus = hasDispute
                ? shortageKg > 0.5
                    ? 'PARTIALLY_DELIVERED'
                    : 'DISPUTED'
                : 'DELIVERED';
            await tx.shipmentOrder.update({
                where: { id: shipmentOrderId },
                data: { status: orderEndStatus },
            });
            // Clear OTP after single use & NEVER mark disputed shortage as DELIVERED!
            await tx.order.update({
                where: { id: shipmentOrder.orderId },
                data: {
                    status: orderEndStatus,
                    deliveryOtp: null,
                    deliveryOtpAttempts: 0,
                },
            });
            await syncParentOrderStatus(tx, shipmentOrder.orderId);
            await tx.transportSettlement.updateMany({
                where: { shipmentId: shipmentOrder.shipmentId, orderId: shipmentOrder.orderId },
                data: {
                    status: hasDispute ? 'ON_HOLD_DISPUTE' : 'ELIGIBLE_FOR_PAYOUT',
                    notes: hasDispute
                        ? `Held pending resolution of ${shortageKg} kg shortage / condition dispute.`
                        : 'Buyer OTP confirmed full cargo receipt.',
                },
            });
            const allOrders = await tx.shipmentOrder.findMany({ where: { shipmentId: shipmentOrder.shipmentId } });
            const anyDisputed = allOrders.some((o) => o.id === shipmentOrderId ? hasDispute : o.status === 'PARTIALLY_DELIVERED' || o.status === 'DISPUTED');
            const allComplete = allOrders.every((o) => o.id === shipmentOrderId ||
                ['DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED'].includes(o.status));
            if (allComplete) {
                const finalShipmentStatus = anyDisputed ? 'PARTIALLY_DELIVERED' : 'DELIVERED';
                await tx.shipment.update({
                    where: { id: shipmentOrder.shipmentId },
                    data: { status: finalShipmentStatus, actualDeliveryDate: new Date() },
                });
                await tx.shipmentEvent.create({
                    data: {
                        shipmentId: shipmentOrder.shipmentId,
                        status: finalShipmentStatus,
                        title: anyDisputed ? 'Offloading Completed with Shortage / Dispute' : 'Shipment Delivered & Buyer OTP Verified',
                        description: anyDisputed
                            ? `Delivery verified with dispute (shortage: ${shortageKg} kg, condition: ${condition}). Settlements held pending admin review.`
                            : `Buyer verified receipt of ${receivedWeight} kg via 6-digit OTP.`,
                        actorId: buyerId,
                    },
                });
            }
            return conf;
        }, { maxWait: 15000, timeout: 30000 });
        // Notify assigned truck worker & farmers
        if (shipmentOrder.shipment.assignedWorkerId) {
            NotificationService.notifyUserLogisticsEvent({
                userId: shipmentOrder.shipment.assignedWorkerId,
                title: hasDispute
                    ? `Dispute Opened on Shipment ${shipmentOrder.shipment.trackingNumber}`
                    : `Delivery Verified for ${shipmentOrder.shipment.trackingNumber}`,
                message: hasDispute
                    ? `Buyer flagged ${shortageKg} kg shortage / ${condition} condition. Payout settlement is temporarily on hold during admin review.`
                    : `Buyer verified full receipt (${receivedWeight} kg). Your carrier payout is now eligible for settlement.`,
                type: hasDispute ? 'DELIVERY_DISPUTED' : 'DELIVERY_VERIFIED',
                metadata: { shipmentId: shipmentOrder.shipmentId, orderId: shipmentOrder.orderId },
            });
        }
        const farmerIds = new Set(shipmentOrder.order.items.map((i) => i.listing.farmerId));
        for (const fid of farmerIds) {
            NotificationService.notifyUserLogisticsEvent({
                userId: fid,
                title: hasDispute ? `Order Delivery Disputed` : `Order Delivered & Verified`,
                message: hasDispute
                    ? `Buyer reported a delivery issue on order #${shipmentOrder.orderId.slice(-6)} (${shortageKg} kg shortage).`
                    : `Buyer verified receipt of your produce on order #${shipmentOrder.orderId.slice(-6)}.`,
                type: hasDispute ? 'ORDER_DISPUTED' : 'ORDER_DELIVERED',
                metadata: { orderId: shipmentOrder.orderId },
            });
        }
        return confirmation;
    },
    /**
     * Regenerate expired or locked-out 6-digit delivery OTP.
     */
    async regenerateDeliveryOtp(orderId, actorUserId, isAdmin = false) {
        const order = await prisma.order.findUnique({ where: { id: orderId } });
        if (!order)
            throw new NotFoundError('Order');
        if (!isAdmin && order.buyerId !== actorUserId) {
            throw new ForbiddenError('Only the buyer or administrator can regenerate the delivery OTP.');
        }
        if (['CANCELLED', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'REFUNDED'].includes(order.status)) {
            throw new BusinessRuleError('Cannot refresh OTP for a completed, disputed, or cancelled order.', 'INVALID_ORDER_STATE', 'orderId', 400);
        }
        const isIntercity = order.tradeType === 'INTERCITY' ||
            order.fulfillmentType === 'INTERCITY_BULK' ||
            order.fulfillmentType === 'INTERCITY_CONSOLIDATED';
        const deliveryOtp = crypto.randomInt(100000, 999999).toString();
        const deliveryOtpExpiresAt = new Date(Date.now() + (isIntercity ? 7 * 24 : 24) * 60 * 60 * 1000);
        await prisma.order.update({
            where: { id: orderId },
            data: {
                deliveryOtp,
                deliveryOtpExpiresAt,
                deliveryOtpAttempts: 0,
            },
        });
        NotificationService.notifyUserLogisticsEvent({
            userId: order.buyerId,
            title: `Refreshed Delivery OTP`,
            message: `Your new 6-digit delivery verification OTP for order #${orderId.slice(-6)} is ${deliveryOtp}.`,
            type: 'OTP_REFRESHED',
            metadata: { orderId },
            sendSms: true,
        });
        return { orderId, deliveryOtp, deliveryOtpExpiresAt };
    },
    /**
     * Report an operational roadside incident or delay during transit/pickup.
     */
    async reportIncident(shipmentId, actor, data) {
        const shipment = await prisma.shipment.findUnique({
            where: { id: shipmentId },
            include: {
                shipmentOrders: { include: { order: { select: { buyerId: true, id: true } } } },
                pickups: { select: { farmerId: true } },
            },
        });
        if (!shipment)
            throw new NotFoundError('Shipment');
        const isAdmin = actor.role === 'ADMIN' || actor.role === 'SUPERADMIN';
        const isCarrier = shipment.assignedWorkerId === actor.userId;
        const isBuyer = shipment.shipmentOrders.some((so) => so.order.buyerId === actor.userId);
        const isFarmer = shipment.pickups.some((p) => p.farmerId === actor.userId);
        if (!isAdmin && !isCarrier && !isBuyer && !isFarmer) {
            throw new ForbiddenError('You are not a participant on this shipment.');
        }
        const incident = await prisma.$transaction(async (tx) => {
            const created = await tx.shipmentIncident.create({
                data: {
                    shipmentId,
                    reportedById: actor.userId,
                    type: (data.type || 'DELAY').toUpperCase(),
                    severity: (data.severity || 'MEDIUM').toUpperCase(),
                    title: data.title.trim(),
                    description: data.description?.trim() || null,
                    latitude: data.latitude ?? null,
                    longitude: data.longitude ?? null,
                    estimatedDelayHours: data.estimatedDelayHours ?? null,
                    photoEvidenceUrl: data.photoEvidenceUrl || null,
                    status: 'OPEN',
                },
            });
            await tx.shipmentEvent.create({
                data: {
                    shipmentId,
                    status: shipment.status,
                    title: `Incident Reported: ${data.title}`,
                    description: `[${(data.type || 'DELAY').toUpperCase()}] ${data.description || ''}${data.estimatedDelayHours ? ` (~${data.estimatedDelayHours}h delay)` : ''}`,
                    latitude: data.latitude ?? null,
                    longitude: data.longitude ?? null,
                    actorId: actor.userId,
                },
            });
            return created;
        });
        for (const so of shipment.shipmentOrders) {
            NotificationService.notifyUserLogisticsEvent({
                userId: so.order.buyerId,
                title: `Shipment ${shipment.trackingNumber} Delay/Incident Alert`,
                message: `${data.title}${data.estimatedDelayHours ? ` (est. ${data.estimatedDelayHours}h delay)` : ''}. Operations team is monitoring.`,
                type: 'SHIPMENT_INCIDENT',
                metadata: { shipmentId, incidentId: incident.id },
                sendSms: true,
            });
        }
        return incident;
    },
    async resolveIncident(incidentId, adminId, data) {
        const existing = await prisma.shipmentIncident.findUnique({ where: { id: incidentId } });
        if (!existing)
            throw new NotFoundError('Shipment incident');
        return prisma.$transaction(async (tx) => {
            const safeAdminId = sanitizeActorId(adminId);
            const updated = await tx.shipmentIncident.update({
                where: { id: incidentId },
                data: {
                    status: (data.status || 'RESOLVED'),
                    resolutionNotes: data.resolutionNotes,
                    resolvedById: safeAdminId,
                    resolvedAt: new Date(),
                },
            });
            await tx.auditLog.create({
                data: {
                    actorId: safeAdminId,
                    action: AuditAction.UPDATE,
                    entityType: 'ShipmentIncident',
                    entityId: incidentId,
                    previousValue: { status: existing.status },
                    newValue: { status: updated.status, resolutionNotes: data.resolutionNotes },
                    reason: data.resolutionNotes,
                },
            });
            return updated;
        });
    },
    /**
     * Admin resolves an inter-city delivery shortage/damage dispute and releases or adjusts financial settlement.
     */
    async resolveDisputeAndSettlement(disputeId, adminId, data) {
        const dispute = await prisma.dispute.findUnique({ where: { id: disputeId } });
        if (!dispute)
            throw new NotFoundError('Dispute');
        return prisma.$transaction(async (tx) => {
            const safeAdminId = sanitizeActorId(adminId);
            const resolved = await tx.dispute.update({
                where: { id: disputeId },
                data: {
                    status: 'RESOLVED',
                    resolution: data.resolutionNotes,
                    resolvedAt: new Date(),
                    resolvedById: safeAdminId,
                },
            });
            const refundAmt = Number(data.refundAmount || 0);
            const confirmation = await tx.deliveryConfirmation.findFirst({ where: { disputeId } });
            if (confirmation) {
                await tx.deliveryConfirmation.update({
                    where: { id: confirmation.id },
                    data: {
                        resolutionStatus: data.decision === 'RELEASE_PAYOUT' ? 'RESOLVED_RELEASED' : 'RESOLVED_REFUND',
                    },
                });
            }
            const settlements = await tx.transportSettlement.findMany({ where: { orderId: dispute.orderId } });
            for (const s of settlements) {
                const nextStatus = data.decision === 'FULL_REFUND' ? 'REFUNDED' : 'ELIGIBLE_FOR_PAYOUT';
                const nextCarrier = data.decision === 'RELEASE_PAYOUT'
                    ? Number(s.netCarrierPayout)
                    : Math.max(0, Number(s.netCarrierPayout) - refundAmt);
                await tx.transportSettlement.update({
                    where: { id: s.id },
                    data: {
                        status: nextStatus,
                        adjustmentAmount: refundAmt,
                        netCarrierPayout: nextCarrier,
                        notes: `Dispute resolved (${data.decision}): ${data.resolutionNotes}`,
                    },
                });
            }
            const isRefundDecision = data.decision === 'FULL_REFUND' || data.decision === 'PARTIAL_REFUND';
            if (isRefundDecision && refundAmt > 0) {
                const targetOrder = await tx.order.findUnique({
                    where: { id: dispute.orderId },
                    include: {
                        items: { include: { listing: { select: { farmerId: true } } } },
                        payment: true,
                        parentOrder: { include: { payment: true } },
                        childOrders: { include: { items: { include: { listing: { select: { farmerId: true } } } } } },
                    },
                });
                const linkedPayment = targetOrder?.payment || targetOrder?.parentOrder?.payment;
                if (linkedPayment && linkedPayment.status !== 'REFUNDED' && targetOrder) {
                    const totalPaid = Number(linkedPayment.amount || 0);
                    const cumulativeRefund = Math.min(totalPaid, Number(linkedPayment.refundAmount || 0) + refundAmt);
                    const nextPayStatus = data.decision === 'FULL_REFUND' || cumulativeRefund + 0.001 >= totalPaid
                        ? 'REFUNDED'
                        : 'PARTIALLY_REFUNDED';
                    await tx.payment.update({
                        where: { id: linkedPayment.id },
                        data: {
                            status: nextPayStatus,
                            refundAmount: cumulativeRefund,
                            refundedAt: new Date(),
                            refundReason: data.resolutionNotes,
                        },
                    });
                    await tx.order.update({
                        where: { id: dispute.orderId },
                        data: {
                            paymentStatus: nextPayStatus,
                            status: data.decision === 'FULL_REFUND' ? 'REFUNDED' : 'DELIVERED',
                        },
                    });
                    const scopedItems = targetOrder.isParentOrder && targetOrder.childOrders.length > 0
                        ? targetOrder.childOrders.flatMap((c) => c.items)
                        : targetOrder.items;
                    const priorScopeRefundChunks = targetOrder.parentOrderId
                        ? await tx.financialLedgerEntry.findMany({
                            where: {
                                orderId: targetOrder.id,
                                paymentId: linkedPayment.id,
                                entryType: { in: ['PARTIAL_REFUND_DEBIT', 'FULL_REFUND_DEBIT'] },
                            },
                            select: { metadata: true },
                        })
                        : [];
                    const priorScopeChunkSum = priorScopeRefundChunks.reduce((sum, row) => sum + Number(row.metadata?.refundChunkAmount || 0), 0);
                    await FinancialLedgerService.recordRefundDebitsInTx(tx, {
                        paymentId: linkedPayment.id,
                        paymentAmount: targetOrder.parentOrderId ? Number(targetOrder.totalAmount) : totalPaid,
                        cumulativeRefundAmount: targetOrder.parentOrderId
                            ? Math.min(Number(targetOrder.totalAmount), priorScopeChunkSum + refundAmt)
                            : cumulativeRefund,
                        refundChunkAmount: refundAmt,
                        isFullRefund: data.decision === 'FULL_REFUND',
                        orderIdsForCreditedCheck: targetOrder.isParentOrder && targetOrder.childOrders.length > 0
                            ? targetOrder.childOrders.map((c) => c.id)
                            : [targetOrder.id],
                        farmerShares: scopedItems.map((it) => ({
                            farmerId: it.listing.farmerId,
                            subtotal: Number(it.subtotal || Number(it.agreedUnitPrice) * Number(it.quantity)),
                        })),
                        targetOrderIdForEntry: targetOrder.id,
                        reason: data.resolutionNotes,
                    });
                    await syncParentOrderStatus(tx, dispute.orderId);
                }
                else {
                    await tx.order.update({
                        where: { id: dispute.orderId },
                        data: {
                            status: data.decision === 'FULL_REFUND' ? 'REFUNDED' : 'DELIVERED',
                        },
                    });
                    await syncParentOrderStatus(tx, dispute.orderId);
                }
            }
            else {
                await tx.order.update({
                    where: { id: dispute.orderId },
                    data: {
                        status: data.decision === 'FULL_REFUND' ? 'REFUNDED' : 'DELIVERED',
                    },
                });
                await syncParentOrderStatus(tx, dispute.orderId);
            }
            await tx.auditLog.create({
                data: {
                    actorId: sanitizeActorId(adminId),
                    action: AuditAction.ADMIN_OVERRIDE,
                    entityType: 'Dispute',
                    entityId: disputeId,
                    newValue: { decision: data.decision, refundAmount: refundAmt },
                    reason: data.resolutionNotes,
                },
            });
            return resolved;
        });
    },
    /**
     * Retrieve shipment details with events, pickups, incidents, and settlements.
     */
    async getShipmentDetails(shipmentId) {
        return prisma.shipment.findUnique({
            where: { id: shipmentId },
            include: {
                worker: { select: { id: true, fullName: true, phone: true, deliveryProfile: true } },
                pickups: { orderBy: { pickupSequence: 'asc' } },
                events: { orderBy: { occurredAt: 'desc' } },
                incidents: { orderBy: { createdAt: 'desc' } },
                settlements: true,
                shipmentOrders: {
                    include: {
                        order: {
                            include: {
                                buyer: { select: { id: true, fullName: true, phone: true } },
                                items: { include: { listing: true } },
                                quotationSnapshot: true,
                            },
                        },
                        deliveryConfirmation: true,
                    },
                },
            },
        });
    },
};
//# sourceMappingURL=shipment.service.js.map
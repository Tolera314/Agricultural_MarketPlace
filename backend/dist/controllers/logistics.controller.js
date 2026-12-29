import { AllocationStrategy, AuditAction } from '@prisma/client';
import prisma from '../config/prisma.js';
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { evaluateFulfillmentEligibility } from '../services/logistics/fulfillment.service.js';
import { calculateTransportQuotation, rateGovernanceService, } from '../services/logistics/pricing.service.js';
import { getActiveLogisticsPolicy, resolveCityByCoordinatesOrName, updateLogisticsPolicy, } from '../services/logistics/policy.service.js';
import { shipmentService } from '../services/logistics/shipment.service.js';
import { consolidationService } from '../services/logistics/consolidation.service.js';
import { uploadToCloudinary, validateFileBuffer } from '../services/cloudinary.service.js';
import { NotificationService } from '../services/notification.service.js';
import { sanitizeActorId } from '../middleware/requireAuth.js';
import { syncParentOrderStatus } from '../services/order-hierarchy.service.js';
function isAdminRole(role) {
    return role === 'ADMIN' || role === 'SUPERADMIN';
}
export const logisticsController = {
    /**
     * GET /api/logistics/policies/public
     * Non-sensitive platform inter-city thresholds for transparent buyer/farmer UI display.
     */
    async getPublicPolicy(_req, res, next) {
        try {
            const policy = await getActiveLogisticsPolicy();
            res.json({
                success: true,
                data: {
                    intercityDistanceThresholdKm: policy.intercityDistanceThresholdKm,
                    enableConsolidatedIntercity: policy.enableConsolidatedIntercity,
                    quotationExpiryMinutes: policy.quotationExpiryMinutes,
                    platformLogisticsCommissionPct: policy.platformLogisticsCommissionPct,
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    async getPublicCorridors(_req, res, next) {
        try {
            const [routes, rates] = await Promise.all([
                prisma.intercityRoute.findMany({
                    where: { status: 'ACTIVE' },
                    include: {
                        originCity: { select: { name: true, regionName: true, latitude: true, longitude: true } },
                        destinationCity: { select: { name: true, regionName: true, latitude: true, longitude: true } },
                        originMarket: { select: { name: true, latitude: true, longitude: true } },
                        destinationMarket: { select: { name: true, latitude: true, longitude: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                }),
                prisma.transportRate.findMany({
                    where: { isActive: true },
                    orderBy: { vehicleCategory: 'asc' },
                }),
            ]);
            const toRad = (d) => (d * Math.PI) / 180;
            const calcKm = (lat1, lon1, lat2, lon2) => {
                const dLat = toRad(lat2 - lat1);
                const dLon = toRad(lon2 - lon1);
                const a = Math.sin(dLat / 2) ** 2 +
                    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
                return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
            };
            const corridors = routes.map((r) => {
                const oLat = r.originMarket?.latitude ?? r.originCity?.latitude ?? 0;
                const oLng = r.originMarket?.longitude ?? r.originCity?.longitude ?? 0;
                const dLat = r.destinationMarket?.latitude ?? r.destinationCity?.latitude ?? 0;
                const dLng = r.destinationMarket?.longitude ?? r.destinationCity?.longitude ?? 0;
                const distanceKm = oLat && dLat ? calcKm(oLat, oLng, dLat, dLng) : 0;
                const cfg = r.configuration || {};
                return {
                    id: r.id,
                    origin: r.originCity?.name ? `${r.originCity.name} (${r.originCity.regionName || 'Hub'})` : 'Origin Hub',
                    destination: r.destinationCity?.name || 'Destination Hub',
                    originMarket: r.originMarket?.name || null,
                    destinationMarket: r.destinationMarket?.name || null,
                    distanceKm,
                    estimatedTransitDays: r.estimatedTransitDays ?? 1,
                    requiresApproval: r.requiresApproval,
                    produceTypes: cfg.produceTypes || r.notes || 'Regional agricultural commodities',
                };
            });
            const rateCards = rates.map((r) => ({
                id: r.id,
                name: r.name,
                vehicleCategory: r.vehicleCategory,
                baseFee: Number(r.basePickupFee),
                ratePerKm: Number(r.ratePerKm),
                multiStopSurcharge: Number(r.additionalPickupFee),
                coldChainMultiplier: Number(r.coldChainMultiplier),
            }));
            res.json({
                success: true,
                data: { corridors, rateCards },
            });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/upload
     * Upload transport license, vehicle registration, farm-gate pickup photo,
     * offloading shortage proof, or incident evidence via Cloudinary memory buffer.
     */
    async uploadLogisticsMedia(req, res, next) {
        try {
            const file = req.file;
            if (!file?.buffer) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'file', message: 'Please attach a valid JPEG, PNG, WebP, or PDF file.' },
                });
            }
            const category = String(req.body?.category || 'evidence').replace(/[^a-zA-Z0-9_-]/g, '');
            validateFileBuffer(file.buffer, file.originalname, file.mimetype, {
                fieldName: 'file',
                maxSizeBytes: 5 * 1024 * 1024,
            });
            const uploaded = await uploadToCloudinary(file.buffer, {
                folder: `agrimarket/logistics/${category}`,
                tags: ['logistics', category, req.auth.sub],
            });
            res.status(201).json({ success: true, data: uploaded });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/fulfillment/evaluate
     * Centralized evaluation of order routing: Local Courier vs Inter-City Bulk Freight.
     */
    async evaluateFulfillment(req, res, next) {
        try {
            const payload = { ...req.body };
            // Resolve real origin from listingId if client only supplied listingId + destination
            if (payload.listingId && (!payload.originCity || payload.originLat === undefined)) {
                const listing = await prisma.productListing.findUnique({
                    where: { id: payload.listingId },
                    include: { farmerProfile: { include: { market: { include: { city: true } } } } },
                });
                if (listing) {
                    const geo = await resolveCityByCoordinatesOrName({
                        cityName: listing.farmerProfile?.market?.city?.name,
                        latitude: listing.pickupLatitude,
                        longitude: listing.pickupLongitude,
                    });
                    payload.originCity = payload.originCity || geo.cityName;
                    payload.originLat = payload.originLat ?? listing.pickupLatitude;
                    payload.originLng = payload.originLng ?? listing.pickupLongitude;
                    payload.intercityEligible = payload.intercityEligible ?? listing.intercityEligible;
                    payload.minBulkOrderQty = payload.minBulkOrderQty ?? (listing.minBulkOrderQty ? Number(listing.minBulkOrderQty) : undefined);
                    payload.handlingRequirement = payload.handlingRequirement ?? listing.handlingRequirement;
                }
            }
            if (payload.destinationLat !== undefined && payload.destinationLng !== undefined && !payload.destinationCity) {
                const destGeo = await resolveCityByCoordinatesOrName({
                    latitude: Number(payload.destinationLat),
                    longitude: Number(payload.destinationLng),
                });
                payload.destinationCity = destGeo.cityName;
            }
            const decision = await evaluateFulfillmentEligibility(payload);
            res.json({ success: true, data: decision });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/quotations/calculate
     * Calculate transparent V1 Fixed-Price transportation quotation with signed token.
     */
    async calculateQuotation(req, res, next) {
        try {
            const breakdown = await calculateTransportQuotation(req.body);
            res.json({ success: true, data: breakdown });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * GET /api/logistics/quotations/:orderId
     * Retrieve immutable quotation snapshot for an order (with optional expired quote recalculation).
     */
    async getOrderQuotation(req, res, next) {
        try {
            const orderId = req.params.orderId;
            const userId = req.auth.sub;
            const order = await prisma.order.findUnique({
                where: { id: orderId },
                include: {
                    quotationSnapshot: true,
                    items: { include: { listing: { select: { farmerId: true, cargoVolumePerUnitM3: true, handlingRequirement: true } } } },
                },
            });
            if (!order)
                throw new NotFoundError('Order');
            const isBuyer = order.buyerId === userId;
            const isFarmer = order.items.some((i) => i.listing.farmerId === userId);
            if (!isAdminRole(req.auth?.role) && !isBuyer && !isFarmer) {
                throw new ForbiddenError('You are not authorized to access this order quotation.');
            }
            if (!order.quotationSnapshot) {
                return res.json({ success: true, data: null });
            }
            const snap = order.quotationSnapshot;
            const isExpired = snap.expiresAt.getTime() < Date.now() && ['DRAFT', 'PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED'].includes(order.status);
            let refreshed = null;
            if (isExpired && req.query.recalculate === 'true') {
                refreshed = await calculateTransportQuotation({
                    originCity: snap.originCity,
                    destinationCity: snap.destinationCity,
                    distanceKm: snap.distanceKm,
                    vehicleCategory: snap.vehicleCategory,
                    totalWeightKg: snap.cargoWeightKg || order.items.reduce((s, i) => s + Number(i.quantity), 0),
                    totalVolumeM3: snap.cargoVolumeM3,
                    handlingRequirement: snap.handlingRequirement,
                    productSubtotal: Number(order.productSubtotal),
                });
            }
            res.json({
                success: true,
                data: {
                    snapshot: snap,
                    isExpired,
                    recalculatedQuote: refreshed,
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * GET /api/logistics/worker/earnings
     * Inter-city freight settlement earnings summary for the authenticated delivery worker.
     */
    async getWorkerEarnings(req, res, next) {
        try {
            const workerId = req.auth.sub;
            const settlements = await prisma.transportSettlement.findMany({
                where: { workerId },
                include: {
                    shipment: {
                        select: {
                            id: true,
                            trackingNumber: true,
                            originCityName: true,
                            destinationCityName: true,
                            status: true,
                        },
                    },
                    order: { select: { id: true, status: true } },
                },
                orderBy: { createdAt: 'desc' },
            });
            const totalEarned = settlements
                .filter((s) => s.status === 'SETTLED')
                .reduce((acc, s) => acc + Number(s.netCarrierPayout), 0);
            const pendingSettlement = settlements
                .filter((s) => s.status === 'PENDING_DELIVERY')
                .reduce((acc, s) => acc + Number(s.netCarrierPayout), 0);
            const eligibleForPayout = settlements
                .filter((s) => s.status === 'ELIGIBLE_FOR_PAYOUT')
                .reduce((acc, s) => acc + Number(s.netCarrierPayout), 0);
            const heldDisputed = settlements
                .filter((s) => s.status === 'ON_HOLD_DISPUTE')
                .reduce((acc, s) => acc + Number(s.netCarrierPayout), 0);
            res.json({
                success: true,
                data: {
                    summary: { totalEarned, pendingSettlement, eligibleForPayout, heldDisputed },
                    settlements,
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * GET /api/logistics/worker/shipments
     * All assigned, active, and completed inter-city freight shipments for the authenticated delivery worker.
     */
    async getWorkerShipments(req, res, next) {
        try {
            const statusFilter = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : undefined;
            const shipments = await prisma.shipment.findMany({
                where: {
                    assignedWorkerId: req.auth.sub,
                    ...(statusFilter ? { status: statusFilter } : {}),
                },
                include: {
                    worker: {
                        select: {
                            id: true,
                            fullName: true,
                            phone: true,
                            deliveryProfile: {
                                select: {
                                    vehicleType: true,
                                    vehiclePlate: true,
                                    vehicleCapacityKg: true,
                                    usableCargoVolumeM3: true,
                                    hasRefrigeration: true,
                                },
                            },
                        },
                    },
                    pickups: { orderBy: { pickupSequence: 'asc' } },
                    events: { orderBy: { occurredAt: 'desc' } },
                    incidents: { orderBy: { createdAt: 'desc' } },
                    settlements: true,
                    shipmentOrders: {
                        include: {
                            order: {
                                select: {
                                    id: true,
                                    status: true,
                                    deliveryAddress: true,
                                    deliveryLatitude: true,
                                    deliveryLongitude: true,
                                    buyer: { select: { fullName: true } },
                                },
                            },
                            deliveryConfirmation: true,
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            res.json({ success: true, data: shipments });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * GET /api/logistics/shipments/available
     * Verified truck delivery workers inspect unassigned fixed-price inter-city shipments matching vehicle capability.
     */
    async getAvailableShipments(req, res, next) {
        try {
            const isAdmin = isAdminRole(req.auth?.role);
            const worker = isAdmin
                ? null
                : await prisma.user.findUnique({
                    where: { id: req.auth.sub },
                    include: { deliveryProfile: true },
                });
            const profile = worker?.deliveryProfile;
            if (!isAdmin && (!worker || !worker.isActive || !profile || profile.verificationStatus !== 'VERIFIED')) {
                return res.json({
                    success: true,
                    data: [],
                    meta: {
                        workerVerified: false,
                        verificationStatus: profile?.verificationStatus || 'UNREGISTERED',
                        message: 'Your delivery worker account must be verified by administrators before claiming inter-city freight shipments.',
                    },
                });
            }
            const isTruckVehicle = profile ? ['PICKUP_TRUCK', 'TRUCK'].includes(profile.vehicleType) : false;
            const maxPayload = Number(profile?.vehicleCapacityKg || 0);
            const effectiveVolume = profile
                ? profile.usableCargoVolumeM3 ?? Math.max(1, Number((maxPayload / 180).toFixed(2)))
                : 0;
            const hasColdChain = Boolean(profile?.hasRefrigeration);
            const shipments = await prisma.shipment.findMany({
                where: {
                    status: { in: ['REQUESTED', 'QUOTATION_PENDING', 'SCHEDULED'] },
                    assignedWorkerId: null,
                },
                include: {
                    shipmentOrders: {
                        select: {
                            id: true,
                            orderId: true,
                            cargoWeightKg: true,
                            allocatedTransportCost: true,
                            order: { select: { deliveryAddress: true, status: true } },
                        },
                    },
                    pickups: {
                        select: {
                            id: true,
                            pickupSequence: true,
                            pickupAddress: true,
                            collectedQuantityKg: true,
                            pickupLatitude: true,
                            pickupLongitude: true,
                            status: true,
                        },
                        orderBy: { pickupSequence: 'asc' },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            const annotated = shipments.map((s) => {
                const compatible = isAdmin ||
                    (isTruckVehicle &&
                        maxPayload >= s.totalCargoWeightKg &&
                        effectiveVolume >= s.totalCargoVolumeM3 &&
                        (!s.requiresColdChain || hasColdChain));
                let hint = null;
                if (!isAdmin && !isTruckVehicle) {
                    hint = `Requires Pickup Truck or Heavy Truck (your vehicle: ${profile?.vehicleType || 'Unset'})`;
                }
                else if (!isAdmin && s.requiresColdChain && !hasColdChain) {
                    hint = 'Requires refrigerated cold-chain truck';
                }
                else if (!isAdmin && s.totalCargoWeightKg > maxPayload) {
                    hint = `Exceeds your registered truck max capacity (${maxPayload} kg)`;
                }
                else if (!isAdmin && s.totalCargoVolumeM3 > effectiveVolume) {
                    hint = `Exceeds your truck cargo volume (${effectiveVolume} m³)`;
                }
                return {
                    ...s,
                    isCompatibleWithVehicle: compatible,
                    vehicleCompatibilityHint: hint,
                };
            });
            res.json({
                success: true,
                data: annotated,
                meta: {
                    workerVerified: true,
                    isTruckVehicle,
                    vehicleType: profile?.vehicleType || null,
                    maxCapacityKg: maxPayload,
                    usableCargoVolumeM3: effectiveVolume,
                    hasRefrigeration: hasColdChain,
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/shipments/:id/accept
     */
    async acceptShipment(req, res, next) {
        try {
            const shipmentId = req.params.id;
            const isAdmin = isAdminRole(req.auth?.role);
            const targetWorkerId = isAdmin && req.body?.workerId ? String(req.body.workerId) : req.auth.sub;
            const updated = await shipmentService.assignShipmentToWorker(shipmentId, targetWorkerId, isAdmin);
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/shipments/:id/reject
     */
    async rejectShipment(req, res, next) {
        try {
            const updated = await shipmentService.rejectOrUnassignShipment(req.params.id, { userId: req.auth.sub, role: req.auth.role }, req.body?.reason || 'Carrier declined/released shipment assignment');
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/shipments/:id/pickups/:pickupId/confirm
     */
    async confirmPickup(req, res, next) {
        try {
            const shipmentId = req.params.id;
            const pickupId = req.params.pickupId;
            const updated = await shipmentService.confirmPickupHandover(pickupId, { ...req.body, shipmentId }, {
                userId: req.auth.sub,
                role: req.auth.role,
            });
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/shipments/:id/milestone
     */
    async updateMilestone(req, res, next) {
        try {
            const shipmentId = req.params.id;
            const { status, title, notes, latitude, longitude } = req.body;
            const updated = await shipmentService.updateMilestone(shipmentId, status, { title, notes, latitude, longitude, actorId: req.auth.sub }, { userId: req.auth.sub, role: req.auth.role });
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/shipments/:id/incidents
     */
    async reportIncident(req, res, next) {
        try {
            const incident = await shipmentService.reportIncident(req.params.id, { userId: req.auth.sub, role: req.auth.role }, req.body);
            res.status(201).json({ success: true, data: incident });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/shipments/deliver | /api/logistics/shipments/:id/deliver
     */
    async verifyDelivery(req, res, next) {
        try {
            const buyerId = req.auth.sub;
            const { shipmentOrderId, otpCode, receivedQuantityKg, cargoCondition, buyerNotes, photoEvidenceUrl, raiseDispute } = req.body;
            let resolvedShipmentOrderId = shipmentOrderId;
            if (!resolvedShipmentOrderId && req.params.id) {
                const so = await prisma.shipmentOrder.findFirst({
                    where: { shipmentId: req.params.id, order: { buyerId } },
                    select: { id: true },
                });
                resolvedShipmentOrderId = so?.id;
            }
            if (!resolvedShipmentOrderId) {
                throw new BusinessRuleError('Shipment order identifier is required.', 'SHIPMENT_ORDER_REQUIRED', 'shipmentOrderId', 400);
            }
            const confirmation = await shipmentService.verifyBuyerDelivery(resolvedShipmentOrderId, buyerId, {
                otpCode,
                receivedQuantityKg: Number(receivedQuantityKg),
                cargoCondition,
                buyerNotes,
                photoEvidenceUrl,
                raiseDispute,
            });
            res.json({ success: true, data: confirmation });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * POST /api/logistics/buyer/orders/:orderId/regenerate-otp
     */
    async regenerateDeliveryOtp(req, res, next) {
        try {
            const result = await shipmentService.regenerateDeliveryOtp(req.params.orderId, req.auth.sub, isAdminRole(req.auth?.role));
            res.json({ success: true, data: result });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * GET /api/logistics/shipments/:id
     * Resource-level ownership check + role-based PII/OTP sanitization.
     */
    async getShipmentDetails(req, res, next) {
        try {
            const shipmentId = req.params.id;
            const userId = req.auth.sub;
            const role = req.auth?.role;
            const shipment = await shipmentService.getShipmentDetails(shipmentId);
            if (!shipment) {
                return res.status(404).json({ success: false, error: { message: 'Shipment not found.' } });
            }
            const isAdmin = isAdminRole(role);
            const isWorkerCarrier = shipment.assignedWorkerId === userId;
            const isBuyer = shipment.shipmentOrders.some((so) => so.order.buyerId === userId);
            const isFarmer = shipment.pickups.some((p) => p.farmerId === userId);
            if (!isAdmin && !isWorkerCarrier && !isBuyer && !isFarmer) {
                throw new ForbiddenError('You do not have permission to view this shipment.');
            }
            // Sanitize private fields strictly per participant role
            const sanitizedOrders = shipment.shipmentOrders
                .filter((so) => isAdmin || isWorkerCarrier || so.order.buyerId === userId)
                .map((so) => {
                const isThisBuyer = so.order.buyerId === userId;
                return {
                    ...so,
                    order: {
                        ...so.order,
                        deliveryOtp: isThisBuyer || isAdmin ? so.order.deliveryOtp : undefined,
                        buyer: isThisBuyer || isAdmin
                            ? so.order.buyer
                            : { fullName: so.order.buyer.fullName }, // hide buyer personal phone from carrier in general view unless needed
                    },
                };
            });
            res.json({
                success: true,
                data: {
                    ...shipment,
                    shipmentOrders: sanitizedOrders,
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * GET /api/logistics/buyer/shipment/:orderId
     * Enforces strict buyer ownership (or admin), never exposes other users' OTP or private shipment.
     */
    async getBuyerShipment(req, res, next) {
        try {
            const orderId = req.params.orderId;
            const userId = req.auth.sub;
            const isAdmin = isAdminRole(req.auth?.role);
            const order = await prisma.order.findUnique({
                where: { id: orderId },
                include: { quotationSnapshot: true, adminApproval: true },
            });
            if (!order) {
                return res.status(404).json({ success: false, error: { message: 'Order not found.' } });
            }
            if (!isAdmin && order.buyerId !== userId) {
                throw new ForbiddenError('You are not authorized to inspect another customer’s shipment tracking or OTP.');
            }
            const shipmentOrder = await prisma.shipmentOrder.findFirst({
                where: { orderId },
                include: {
                    shipment: {
                        include: {
                            worker: {
                                select: {
                                    id: true,
                                    fullName: true,
                                    phone: true,
                                    deliveryProfile: {
                                        select: {
                                            vehicleType: true,
                                            vehiclePlate: true,
                                            vehicleCapacityKg: true,
                                            hasRefrigeration: true,
                                            lastLatitude: true,
                                            lastLongitude: true,
                                        },
                                    },
                                },
                            },
                            pickups: {
                                select: { id: true, pickupSequence: true, pickupAddress: true, status: true, collectedAt: true },
                                orderBy: { pickupSequence: 'asc' },
                            },
                            events: { orderBy: { occurredAt: 'desc' } },
                            incidents: { orderBy: { createdAt: 'desc' } },
                        },
                    },
                    deliveryConfirmation: true,
                },
            });
            if (!shipmentOrder) {
                return res.json({
                    success: true,
                    data: {
                        orderStatus: order.status,
                        adminApproval: order.adminApproval,
                        quotationSnapshot: order.quotationSnapshot,
                        shipmentCreated: false,
                    },
                });
            }
            res.json({
                success: true,
                data: {
                    shipmentCreated: true,
                    shipmentId: shipmentOrder.shipment.id,
                    shipmentOrderId: shipmentOrder.id,
                    trackingNumber: shipmentOrder.shipment.trackingNumber,
                    status: shipmentOrder.shipment.status,
                    orderStatus: shipmentOrder.status,
                    customerOrderStatus: order.status,
                    originCity: shipmentOrder.shipment.originCityName || order.quotationSnapshot?.originCity,
                    destinationCity: shipmentOrder.shipment.destinationCityName || order.quotationSnapshot?.destinationCity,
                    scheduledPickupDate: shipmentOrder.shipment.scheduledPickupDate,
                    estimatedArrivalDate: shipmentOrder.shipment.estimatedArrivalDate,
                    cargoWeightKg: shipmentOrder.cargoWeightKg,
                    allocatedTransportCost: Number(shipmentOrder.allocatedTransportCost),
                    worker: shipmentOrder.shipment.worker,
                    pickups: shipmentOrder.shipment.pickups,
                    events: shipmentOrder.shipment.events,
                    incidents: shipmentOrder.shipment.incidents,
                    deliveryOtp: order.deliveryOtp,
                    deliveryOtpExpiresAt: order.deliveryOtpExpiresAt,
                    quotationSnapshot: order.quotationSnapshot,
                    confirmation: shipmentOrder.deliveryConfirmation,
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * GET /api/logistics/farmer/orders
     * Inter-city farm-gate pickups belonging strictly to the authenticated farmer.
     */
    async getFarmerOrders(req, res, next) {
        try {
            const farmerId = req.auth.sub;
            const pickups = await prisma.shipmentPickup.findMany({
                where: { farmerId },
                include: {
                    shipment: {
                        include: {
                            worker: {
                                select: {
                                    id: true,
                                    fullName: true,
                                    phone: true,
                                    deliveryProfile: {
                                        select: {
                                            vehicleType: true,
                                            vehiclePlate: true,
                                            vehicleCapacityKg: true,
                                            hasRefrigeration: true,
                                        },
                                    },
                                },
                            },
                            events: { orderBy: { occurredAt: 'desc' }, take: 5 },
                            shipmentOrders: {
                                select: {
                                    orderId: true,
                                    cargoWeightKg: true,
                                    status: true,
                                    order: { select: { id: true, status: true, tradeType: true, productSubtotal: true, createdAt: true } },
                                },
                            },
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            res.json({ success: true, data: pickups });
        }
        catch (err) {
            next(err);
        }
    },
    /**
     * PATCH /api/logistics/farmer/orders/:orderId/confirm-availability
     * Farmer confirms produce readiness & harvest stock availability for pickup scheduling.
     */
    async farmerConfirmAvailability(req, res, next) {
        try {
            const farmerId = req.auth.sub;
            const orderId = req.params.orderId;
            const orderItem = await prisma.orderItem.findFirst({
                where: { orderId, listing: { farmerId } },
                include: {
                    order: { include: { shipmentOrders: { include: { shipment: true } } } },
                },
            });
            if (!orderItem)
                throw new ForbiddenError('Order does not contain any produce belonging to your farm.');
            const updated = await prisma.$transaction(async (tx) => {
                const nextOrder = await tx.order.update({
                    where: { id: orderId },
                    data: {
                        status: orderItem.order.status === 'CONFIRMED' ? 'READY_FOR_PICKUP' : orderItem.order.status,
                    },
                });
                await syncParentOrderStatus(tx, orderId);
                await tx.shipmentPickup.updateMany({
                    where: { orderId, farmerId },
                    data: { farmerConfirmed: true, farmerConfirmedAt: new Date() },
                });
                for (const so of orderItem.order.shipmentOrders) {
                    await tx.shipmentEvent.create({
                        data: {
                            shipmentId: so.shipmentId,
                            status: so.shipment.status,
                            title: 'Farmer Confirmed Harvest Readiness',
                            description: `Farmer confirmed bulk produce availability and packaging for order #${orderId.slice(-6).toUpperCase()}.`,
                            actorId: farmerId,
                        },
                    });
                }
                return nextOrder;
            }, { maxWait: 15000, timeout: 30000 });
            NotificationService.notifyUserLogisticsEvent({
                userId: orderItem.order.buyerId,
                title: `Produce Ready for Inter-City Pickup`,
                message: `The farmer has confirmed availability and harvest readiness for your order #${orderId.slice(-6).toUpperCase()}.`,
                type: 'FARMER_AVAILABILITY_CONFIRMED',
                metadata: { orderId },
            });
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    // ─── Administrative Logistics Governance ──────────────────────────────────
    async getAdminOverview(_req, res, next) {
        try {
            const [totalShipments, activeShipments, deliveredShipments, partiallyDeliveredShipments, pendingTruckWorkers, verifiedTruckWorkers, totalIntercityWorkers, openDisputes, openIncidents, policy,] = await Promise.all([
                prisma.shipment.count(),
                prisma.shipment.count({
                    where: { status: { in: ['REQUESTED', 'SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } },
                }),
                prisma.shipment.count({ where: { status: 'DELIVERED' } }),
                prisma.shipment.count({ where: { status: 'PARTIALLY_DELIVERED' } }),
                prisma.deliveryWorkerProfile.count({
                    where: { vehicleType: { in: ['PICKUP_TRUCK', 'TRUCK'] }, verificationStatus: 'PENDING' },
                }),
                prisma.deliveryWorkerProfile.count({
                    where: { vehicleType: { in: ['PICKUP_TRUCK', 'TRUCK'] }, verificationStatus: 'VERIFIED' },
                }),
                prisma.deliveryWorkerProfile.count({
                    where: { vehicleType: { in: ['PICKUP_TRUCK', 'TRUCK'] } },
                }),
                prisma.dispute.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
                prisma.shipmentIncident.count({ where: { status: { in: ['OPEN', 'INVESTIGATING'] } } }),
                getActiveLogisticsPolicy(),
            ]);
            res.json({
                success: true,
                data: {
                    totalShipments,
                    activeShipments,
                    deliveredShipments,
                    partiallyDeliveredShipments,
                    pendingTruckWorkers,
                    verifiedTruckWorkers,
                    totalIntercityWorkers,
                    openDisputes,
                    openIncidents,
                    policy,
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    async getAdminShipments(req, res, next) {
        try {
            const status = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : undefined;
            const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
            const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
            const skip = (page - 1) * limit;
            const where = {
                ...(status ? { status: status } : {}),
                ...(search
                    ? {
                        OR: [
                            { trackingNumber: { contains: search, mode: 'insensitive' } },
                            { originCityName: { contains: search, mode: 'insensitive' } },
                            { destinationCityName: { contains: search, mode: 'insensitive' } },
                        ],
                    }
                    : {}),
            };
            const [shipments, total] = await Promise.all([
                prisma.shipment.findMany({
                    where,
                    include: {
                        worker: {
                            select: {
                                id: true,
                                fullName: true,
                                phone: true,
                                deliveryProfile: {
                                    select: {
                                        vehicleType: true,
                                        vehiclePlate: true,
                                        vehicleCapacityKg: true,
                                        usableCargoVolumeM3: true,
                                        hasRefrigeration: true,
                                    },
                                },
                            },
                        },
                        pickups: { orderBy: { pickupSequence: 'asc' } },
                        incidents: { where: { status: { not: 'RESOLVED' } } },
                        events: { orderBy: { occurredAt: 'desc' }, take: 5 },
                        shipmentOrders: {
                            include: {
                                order: {
                                    select: {
                                        id: true,
                                        totalAmount: true,
                                        status: true,
                                        buyer: { select: { fullName: true } },
                                    },
                                },
                                deliveryConfirmation: true,
                            },
                        },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: limit,
                    skip,
                }),
                prisma.shipment.count({ where }),
            ]);
            res.json({
                success: true,
                data: shipments,
                meta: {
                    page,
                    limit,
                    total,
                    totalPages: Math.max(1, Math.ceil(total / limit)),
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
    async adminAssignShipment(req, res, next) {
        try {
            const shipmentId = req.params.id;
            const { workerId } = req.body;
            if (!workerId) {
                throw new BusinessRuleError('Please select a verified truck delivery worker.', 'WORKER_REQUIRED', 'workerId', 400);
            }
            const updated = await shipmentService.assignShipmentToWorker(shipmentId, String(workerId), true);
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    async adminRescheduleShipment(req, res, next) {
        try {
            const updated = await shipmentService.rescheduleShipment(req.params.id, req.auth.sub, req.body);
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    async getConsolidationCandidates(req, res, next) {
        try {
            const data = await consolidationService.getConsolidationCandidates({
                ...(typeof req.query.destinationCity === 'string' ? { destinationCity: req.query.destinationCity } : {}),
                ...(typeof req.query.originCity === 'string' ? { originCity: req.query.originCity } : {}),
            });
            res.json({ success: true, data });
        }
        catch (err) {
            next(err);
        }
    },
    async adminEvaluateConsolidation(req, res, next) {
        try {
            const { orderIds, strategy } = req.body;
            const evaluation = await consolidationService.evaluateConsolidation(orderIds, strategy);
            res.json({ success: true, data: evaluation });
        }
        catch (err) {
            next(err);
        }
    },
    async adminConsolidate(req, res, next) {
        try {
            const { orderIds, strategy } = req.body;
            const consolidated = await consolidationService.createConsolidatedShipment(orderIds, req.auth.sub, strategy);
            res.status(201).json({ success: true, data: consolidated });
        }
        catch (err) {
            next(err);
        }
    },
    async getAdminWorkers(req, res, next) {
        try {
            const verificationStatus = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : undefined;
            const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
            const workers = await prisma.user.findMany({
                where: {
                    role: 'DELIVERY_WORKER',
                    deliveryProfile: {
                        is: {
                            vehicleType: { in: ['PICKUP_TRUCK', 'TRUCK'] },
                            ...(verificationStatus ? { verificationStatus: verificationStatus } : {}),
                        },
                    },
                    ...(search
                        ? {
                            OR: [
                                { fullName: { contains: search, mode: 'insensitive' } },
                                { phone: { contains: search, mode: 'insensitive' } },
                                { deliveryProfile: { is: { vehiclePlate: { contains: search, mode: 'insensitive' } } } },
                            ],
                        }
                        : {}),
                },
                select: {
                    id: true,
                    fullName: true,
                    phone: true,
                    email: true,
                    isActive: true,
                    isVerified: true,
                    deliveryProfile: true,
                    assignedShipments: {
                        where: {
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
                        select: { id: true, trackingNumber: true, status: true },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            res.json({ success: true, data: workers });
        }
        catch (err) {
            next(err);
        }
    },
    async getAdminRates(_req, res, next) {
        try {
            const rates = await rateGovernanceService.listRatesWithVersions(true);
            res.json({ success: true, data: rates });
        }
        catch (err) {
            next(err);
        }
    },
    async saveAdminRate(req, res, next) {
        try {
            const body = req.body || {};
            const created = await rateGovernanceService.createRate(req.auth.sub, {
                name: body.name,
                description: body.description,
                originCityId: body.originCityId,
                destinationCityId: body.destinationCityId,
                originCityName: body.originCityName,
                destinationCityName: body.destinationCityName,
                minDistanceKm: body.minDistanceKm !== undefined ? Number(body.minDistanceKm) : 0,
                maxDistanceKm: body.maxDistanceKm !== undefined && body.maxDistanceKm !== '' ? Number(body.maxDistanceKm) : null,
                vehicleCategory: body.vehicleCategory,
                basePickupFee: Number(body.basePickupFee ?? body.baseFareETB ?? 0),
                ratePerKm: Number(body.ratePerKm ?? body.perKmRateETB ?? 0),
                ratePerKg: Number(body.ratePerKg ?? body.perKgRateETB ?? 0),
                ratePerM3: Number(body.ratePerM3 ?? 0),
                additionalPickupFee: Number(body.additionalPickupFee ?? body.multiStopSurchargeETB ?? 100),
                loadingUnloadingFee: Number(body.loadingUnloadingFee ?? body.loadingAssistanceFeeETB ?? 150),
                coldChainMultiplier: Number(body.coldChainMultiplier ?? 1.0),
                effectiveFrom: body.effectiveFrom,
                effectiveTo: body.effectiveTo,
                isActive: body.isActive !== false,
                changeReason: body.changeReason,
            });
            res.status(201).json({ success: true, data: created });
        }
        catch (err) {
            next(err);
        }
    },
    async updateAdminRate(req, res, next) {
        try {
            const body = req.body || {};
            const updated = await rateGovernanceService.updateRate(req.auth.sub, req.params.id, {
                ...body,
                ...(body.baseFareETB !== undefined && body.basePickupFee === undefined ? { basePickupFee: Number(body.baseFareETB) } : {}),
                ...(body.perKmRateETB !== undefined && body.ratePerKm === undefined ? { ratePerKm: Number(body.perKmRateETB) } : {}),
                ...(body.perKgRateETB !== undefined && body.ratePerKg === undefined ? { ratePerKg: Number(body.perKgRateETB) } : {}),
            });
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    async getAdminPolicies(_req, res, next) {
        try {
            const policy = await getActiveLogisticsPolicy();
            res.json({ success: true, data: policy });
        }
        catch (err) {
            next(err);
        }
    },
    async updateAdminPolicies(req, res, next) {
        try {
            const updated = await updateLogisticsPolicy(req.auth.sub, req.body);
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    async getAdminDisputesAndIncidents(_req, res, next) {
        try {
            const [disputes, incidents, settlements] = await Promise.all([
                prisma.dispute.findMany({
                    where: { order: { tradeType: 'INTERCITY' } },
                    include: {
                        raisedBy: { select: { id: true, fullName: true, phone: true } },
                        order: {
                            select: {
                                id: true,
                                totalAmount: true,
                                status: true,
                                shipmentOrders: { include: { shipment: { select: { trackingNumber: true } }, deliveryConfirmation: true } },
                            },
                        },
                    },
                    orderBy: { createdAt: 'desc' },
                }),
                prisma.shipmentIncident.findMany({
                    include: {
                        shipment: { select: { id: true, trackingNumber: true, status: true, originCityName: true, destinationCityName: true } },
                        reportedBy: { select: { id: true, fullName: true, role: true, phone: true } },
                    },
                    orderBy: { createdAt: 'desc' },
                }),
                prisma.transportSettlement.findMany({
                    include: {
                        shipment: { select: { id: true, trackingNumber: true, status: true } },
                        worker: { select: { id: true, fullName: true, phone: true } },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 50,
                }),
            ]);
            res.json({ success: true, data: { disputes, incidents, settlements } });
        }
        catch (err) {
            next(err);
        }
    },
    async adminResolveDispute(req, res, next) {
        try {
            const updated = await shipmentService.resolveDisputeAndSettlement(req.params.disputeId, req.auth.sub, req.body);
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    async adminResolveIncident(req, res, next) {
        try {
            const updated = await shipmentService.resolveIncident(req.params.incidentId, req.auth.sub, req.body);
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    async adminSettlePayout(req, res, next) {
        try {
            const settlementId = req.params.id;
            const existing = await prisma.transportSettlement.findUnique({ where: { id: settlementId } });
            if (!existing)
                throw new NotFoundError('Settlement record');
            if (existing.status === 'ON_HOLD_DISPUTE') {
                throw new BusinessRuleError('Cannot settle payout while shortage/dispute is still open.', 'SETTLEMENT_ON_HOLD', 'status', 400);
            }
            if (existing.status === 'SETTLED') {
                throw new BusinessRuleError('This payout settlement has already been marked as settled.', 'SETTLEMENT_ALREADY_SETTLED', 'status', 409);
            }
            if (['PENDING_DELIVERY', 'CANCELLED', 'REFUNDED'].includes(existing.status)) {
                throw new BusinessRuleError(`Cannot settle payout in "${existing.status}" status.`, 'SETTLEMENT_INVALID_STATUS', 'status', 400);
            }
            const referenceValue = req.body?.reference || `SETTLE-${Date.now()}`;
            const updated = await prisma.$transaction(async (tx) => {
                const claimed = await tx.transportSettlement.updateMany({
                    where: {
                        id: settlementId,
                        status: { notIn: ['ON_HOLD_DISPUTE', 'SETTLED', 'PENDING_DELIVERY', 'CANCELLED', 'REFUNDED'] },
                    },
                    data: {
                        status: 'SETTLED',
                        settledAt: new Date(),
                        reference: referenceValue,
                        notes: req.body?.notes || existing.notes,
                    },
                });
                if (claimed.count === 0) {
                    throw new BusinessRuleError('Settlement status changed concurrently and could not be settled.', 'SETTLEMENT_CONFLICT', 'status', 409);
                }
                const resSettlement = await tx.transportSettlement.findUniqueOrThrow({ where: { id: settlementId } });
                await tx.auditLog.create({
                    data: {
                        actorId: sanitizeActorId(req.auth.sub),
                        action: AuditAction.PAYMENT_EVENT,
                        entityType: 'TransportSettlement',
                        entityId: settlementId,
                        previousValue: { status: existing.status },
                        newValue: { status: 'SETTLED', reference: resSettlement.reference },
                        reason: 'Admin settled inter-city freight/produce payout',
                    },
                });
                return resSettlement;
            });
            res.json({ success: true, data: updated });
        }
        catch (err) {
            next(err);
        }
    },
    async getAdminReports(_req, res, next) {
        try {
            const [shipments, settlements, routes, consolidatedLinks] = await Promise.all([
                prisma.shipment.findMany({
                    select: {
                        status: true,
                        totalCargoWeightKg: true,
                        totalTransportCost: true,
                        originCityName: true,
                        destinationCityName: true,
                        requiresColdChain: true,
                        createdAt: true,
                    },
                }),
                prisma.transportSettlement.findMany({
                    select: {
                        produceAmount: true,
                        transportAmount: true,
                        platformCommission: true,
                        adjustmentAmount: true,
                        netCarrierPayout: true,
                        netFarmerPayout: true,
                        status: true,
                    },
                }),
                prisma.intercityRoute.findMany({
                    include: {
                        originCity: { select: { name: true } },
                        destinationCity: { select: { name: true } },
                        _count: { select: { orders: true } },
                    },
                }),
                prisma.shipmentOrder.findMany({
                    where: { shipment: { status: { not: 'CANCELLED' } } },
                    select: { originalTransportCost: true, allocatedTransportCost: true },
                }),
            ]);
            const totalTonnageTons = Number((shipments.reduce((s, x) => s + x.totalCargoWeightKg, 0) / 1000).toFixed(2));
            const totalFreightVolumeETB = Number(shipments.reduce((s, x) => s + Number(x.totalTransportCost), 0).toFixed(2));
            const totalProduceGmvETB = Number(settlements.reduce((s, x) => s + Number(x.produceAmount), 0).toFixed(2));
            const totalPlatformCommissionETB = Number(settlements.reduce((s, x) => s + Number(x.platformCommission), 0).toFixed(2));
            const consolidatedSavingsETB = Number(consolidatedLinks
                .reduce((s, l) => s + Math.max(0, Number(l.originalTransportCost || l.allocatedTransportCost) - Number(l.allocatedTransportCost)), 0)
                .toFixed(2));
            const statusBreakdown = shipments.reduce((acc, s) => {
                acc[s.status] = (acc[s.status] || 0) + 1;
                return acc;
            }, {});
            res.json({
                success: true,
                data: {
                    totalShipments: shipments.length,
                    totalTonnageTons,
                    totalFreightVolumeETB,
                    totalProduceGmvETB,
                    totalPlatformCommissionETB,
                    consolidatedSavingsETB,
                    statusBreakdown,
                    topRoutes: routes.map((r) => ({
                        id: r.id,
                        corridor: `${r.originCity.name} -> ${r.destinationCity.name}`,
                        status: r.status,
                        requiresApproval: r.requiresApproval,
                        ordersCount: r._count.orders,
                    })),
                },
            });
        }
        catch (err) {
            next(err);
        }
    },
};
//# sourceMappingURL=logistics.controller.js.map
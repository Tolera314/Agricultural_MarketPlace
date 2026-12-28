import crypto from 'crypto';
import { AllocationStrategy, AuditAction } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { sanitizeActorId } from '../../middleware/requireAuth.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../utils/errors.js';
import { NotificationService } from '../notification.service.js';
import { selectVehicleCategory } from './fulfillment.service.js';
import { getActiveLogisticsPolicy, haversineDistanceKm, resolveCityByCoordinatesOrName } from './policy.service.js';
import { calculateTransportQuotation } from './pricing.service.js';
export const consolidationService = {
    /**
     * Transport cost allocation with exact penny rounding reconciliation.
     * Supports WEIGHT_PROPORTIONAL (default), VOLUME_PROPORTIONAL, and HYBRID (50/50 weight+volume).
     */
    allocateFreightCost(totalShipmentCost, slices, strategy = AllocationStrategy.WEIGHT_PROPORTIONAL) {
        if (slices.length === 0) {
            return { totalShipmentCost, totalWeightKg: 0, strategy, allocations: [] };
        }
        const totalWeightKg = slices.reduce((acc, s) => acc + s.weightKg, 0);
        const totalVolumeM3 = slices.reduce((acc, s) => acc + (s.volumeM3 ?? s.weightKg * 0.003), 0);
        if (totalWeightKg <= 0) {
            throw new BusinessRuleError('Total shipment weight must be greater than zero for cost allocation.', 'INVALID_WEIGHT', 'slices', 400);
        }
        let allocatedSum = 0;
        const allocations = slices.map((slice) => {
            const vol = slice.volumeM3 ?? slice.weightKg * 0.003;
            const weightRatio = slice.weightKg / totalWeightKg;
            const volumeRatio = totalVolumeM3 > 0 ? vol / totalVolumeM3 : weightRatio;
            let ratio = weightRatio;
            if (strategy === AllocationStrategy.VOLUME_PROPORTIONAL) {
                ratio = volumeRatio;
            }
            else if (strategy === AllocationStrategy.HYBRID) {
                ratio = weightRatio * 0.5 + volumeRatio * 0.5;
            }
            const allocatedCost = Math.round(totalShipmentCost * ratio * 100) / 100;
            allocatedSum += allocatedCost;
            return {
                orderId: slice.orderId,
                weightKg: slice.weightKg,
                volumeM3: Number(vol.toFixed(3)),
                allocatedCost,
                allocationPercentage: Number((ratio * 100).toFixed(1)),
            };
        });
        // Reconcile rounding discrepancy to the heaviest order so sum === totalShipmentCost identically
        const roundingDiff = Number((totalShipmentCost - allocatedSum).toFixed(2));
        if (roundingDiff !== 0 && allocations.length > 0) {
            let maxIdx = 0;
            for (let i = 1; i < allocations.length; i++) {
                if ((allocations[i]?.weightKg ?? 0) > (allocations[maxIdx]?.weightKg ?? 0)) {
                    maxIdx = i;
                }
            }
            if (allocations[maxIdx]) {
                allocations[maxIdx].allocatedCost = Number((allocations[maxIdx].allocatedCost + roundingDiff).toFixed(2));
            }
        }
        return {
            totalShipmentCost,
            totalWeightKg,
            strategy,
            allocations,
        };
    },
    /**
     * Discover confirmed inter-city orders that are waiting for physical dispatch
     * and have not yet been assigned to an active Shipment, grouped by corridor.
     */
    async getConsolidationCandidates(filters) {
        const orders = await prisma.order.findMany({
            where: {
                tradeType: 'INTERCITY',
                status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'] },
                shipmentOrders: {
                    none: {
                        shipment: {
                            status: { notIn: ['CANCELLED', 'FAILED'] },
                        },
                    },
                },
            },
            include: {
                buyer: { select: { id: true, fullName: true } },
                quotationSnapshot: true,
                items: {
                    include: {
                        listing: {
                            include: {
                                farmer: { select: { id: true, fullName: true } },
                                farmerProfile: { select: { farmName: true } },
                            },
                        },
                    },
                },
            },
            orderBy: { createdAt: 'asc' },
        });
        const formatted = await Promise.all(orders.map(async (ord) => {
            const originCity = ord.quotationSnapshot?.originCity ||
                (await resolveCityByCoordinatesOrName({
                    latitude: ord.items[0]?.listing?.pickupLatitude,
                    longitude: ord.items[0]?.listing?.pickupLongitude,
                })).cityName;
            const destinationCity = ord.quotationSnapshot?.destinationCity ||
                (await resolveCityByCoordinatesOrName({
                    latitude: ord.deliveryLatitude,
                    longitude: ord.deliveryLongitude,
                })).cityName;
            const weightKg = ord.items.reduce((sum, i) => sum + Number(i.quantity), 0);
            const volumeM3 = ord.items.reduce((sum, i) => sum + Number(i.quantity) * (i.listing?.cargoVolumePerUnitM3 || 0.003), 0);
            const requiresColdChain = ord.items.some((i) => i.listing?.handlingRequirement === 'COLD_CHAIN_REFRIGERATED');
            return {
                id: ord.id,
                buyerId: ord.buyerId,
                buyerName: ord.buyer?.fullName || 'Buyer',
                originCity,
                destinationCity,
                status: ord.status,
                weightKg,
                volumeM3: Number(volumeM3.toFixed(3)),
                requiresColdChain,
                transportFee: Number(ord.transportFee || ord.quotationSnapshot?.totalTransportCost || 0),
                productSubtotal: Number(ord.productSubtotal || 0),
                farmerNames: Array.from(new Set(ord.items.map((i) => i.listing?.farmerProfile?.farmName || i.listing?.farmer?.fullName || 'Farm'))),
                createdAt: ord.createdAt,
            };
        }));
        const filtered = formatted.filter((o) => {
            if (filters?.destinationCity && !o.destinationCity.toLowerCase().includes(filters.destinationCity.toLowerCase())) {
                return false;
            }
            if (filters?.originCity && !o.originCity.toLowerCase().includes(filters.originCity.toLowerCase())) {
                return false;
            }
            return true;
        });
        // Build suggested corridor batches (groups of 2+ compatible orders)
        const groupsMap = new Map();
        for (const o of filtered) {
            const key = `${o.originCity.toLowerCase()}->${o.destinationCity.toLowerCase()}|${o.requiresColdChain ? 'COLD' : 'AMBIENT'}`;
            const list = groupsMap.get(key) || [];
            list.push(o);
            groupsMap.set(key, list);
        }
        const suggestedCorridors = Array.from(groupsMap.entries())
            .filter(([, groupOrders]) => groupOrders.length >= 2)
            .map(([, groupOrders]) => ({
            originCity: groupOrders[0].originCity,
            destinationCity: groupOrders[0].destinationCity,
            requiresColdChain: groupOrders[0].requiresColdChain,
            orderCount: groupOrders.length,
            totalWeightKg: groupOrders.reduce((s, o) => s + o.weightKg, 0),
            totalVolumeM3: Number(groupOrders.reduce((s, o) => s + o.volumeM3, 0).toFixed(2)),
            orderIds: groupOrders.map((o) => o.id),
        }));
        return { orders: filtered, suggestedCorridors };
    },
    /**
     * Evaluate compatibility of multiple pending orders for consolidated corridor haulage.
     */
    async evaluateConsolidation(orderIds, requestedStrategy) {
        if (orderIds.length < 2) {
            throw new BusinessRuleError('At least two orders are required for shipment consolidation.', 'INSUFFICIENT_ORDERS', 'orderIds', 400);
        }
        const policy = await getActiveLogisticsPolicy();
        if (!policy.enableConsolidatedIntercity) {
            return {
                isEligible: false,
                reason: 'Consolidated inter-city shipments are currently disabled in platform LogisticsPolicy.',
            };
        }
        const strategy = requestedStrategy || policy.defaultAllocationStrategy || AllocationStrategy.WEIGHT_PROPORTIONAL;
        const orders = await prisma.order.findMany({
            where: { id: { in: orderIds } },
            include: {
                items: { include: { listing: { include: { farmer: true, farmerProfile: true } } } },
                quotationSnapshot: true,
                shipmentOrders: {
                    include: { shipment: { select: { status: true, trackingNumber: true } } },
                },
            },
        });
        if (orders.length !== orderIds.length) {
            throw new NotFoundError('One or more selected orders');
        }
        // 0. Ensure none of the selected orders already belong to an active shipment or unconfirmed/cancelled order
        for (const ord of orders) {
            const activeLink = ord.shipmentOrders.find((so) => !['CANCELLED', 'FAILED'].includes(so.shipment.status));
            if (activeLink) {
                return {
                    isEligible: false,
                    reason: `Order #${ord.id.slice(-6)} is already assigned to active shipment #${activeLink.shipment.trackingNumber}.`,
                };
            }
            if (!['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'].includes(ord.status)) {
                return {
                    isEligible: false,
                    reason: `Order #${ord.id.slice(-6)} is in state ${ord.status} and is not yet eligible for dispatch consolidation.`,
                };
            }
        }
        // 1. Verify compatible destination city
        const firstDestCity = orders[0]?.quotationSnapshot?.destinationCity || 'Addis Ababa';
        for (const ord of orders) {
            const dest = ord.quotationSnapshot?.destinationCity || 'Addis Ababa';
            if (dest.trim().toLowerCase() !== firstDestCity.trim().toLowerCase()) {
                return {
                    isEligible: false,
                    reason: `Orders have conflicting destination cities (${firstDestCity} vs ${dest}). Consolidation requires compatible destination hubs.`,
                };
            }
        }
        // 2. Validate cargo handling compatibility
        const hasColdChain = orders.some((o) => o.items.some((i) => i.listing?.handlingRequirement === 'COLD_CHAIN_REFRIGERATED'));
        const hasNonCold = orders.some((o) => o.items.some((i) => i.listing?.handlingRequirement !== 'COLD_CHAIN_REFRIGERATED'));
        const hasFragile = orders.some((o) => o.items.some((i) => i.listing?.handlingRequirement === 'FRAGILE_PERISHABLE'));
        if (hasColdChain && hasNonCold) {
            // Cold-chain agricultural produce and bulk grains should not be mixed unless compatible; warn clearly and block cross-contamination
            const hasDryBulkGrain = orders.some((o) => o.items.some((i) => i.listing?.handlingRequirement === 'BULK_GRAIN_SACK'));
            if (hasDryBulkGrain) {
                return {
                    isEligible: false,
                    reason: 'Cannot consolidate COLD_CHAIN_REFRIGERATED perishables with dry BULK_GRAIN_SACK cargo on the same compartment.',
                };
            }
        }
        // 3. Compute combined weight and volume
        let totalWeightKg = 0;
        let totalVolumeM3 = 0;
        const uniqueFarmers = new Set();
        const slices = orders.map((ord) => {
            let ordWeight = 0;
            let ordVol = 0;
            for (const item of ord.items) {
                const qty = Number(item.quantity);
                ordWeight += qty;
                ordVol += qty * (item.listing?.cargoVolumePerUnitM3 || 0.003);
                uniqueFarmers.add(item.listing.farmerId);
            }
            totalWeightKg += ordWeight;
            totalVolumeM3 += ordVol;
            return {
                orderId: ord.id,
                weightKg: ordWeight,
                volumeM3: ordVol,
            };
        });
        if (totalWeightKg > 30000) {
            return {
                isEligible: false,
                reason: `Combined weight (${totalWeightKg.toLocaleString()} kg) exceeds maximum single-vehicle capacity (30,000 kg). Select fewer orders for this batch.`,
            };
        }
        const handling = hasColdChain ? 'COLD_CHAIN_REFRIGERATED' : hasFragile ? 'FRAGILE_PERISHABLE' : 'STANDARD_DRY';
        const { category } = selectVehicleCategory(totalWeightKg, totalVolumeM3, handling);
        // 4. Calculate consolidated freight quotation
        const originCity = orders[0]?.quotationSnapshot?.originCity || 'Regional Hub';
        const distanceKm = Math.max(...orders.map((o) => o.quotationSnapshot?.distanceKm || 120));
        const quote = await calculateTransportQuotation({
            originCity,
            destinationCity: firstDestCity,
            distanceKm,
            vehicleCategory: category,
            totalWeightKg,
            totalVolumeM3,
            pickupCount: uniqueFarmers.size,
            handlingRequirement: handling,
            needLoadingAssistance: true,
        });
        // 5. Compute allocated cost breakdown
        const allocation = this.allocateFreightCost(quote.totalPayableTransportCost, slices, strategy);
        const separateShipmentsCost = orders.reduce((sum, o) => sum + Number(o.transportFee || o.quotationSnapshot?.totalTransportCost || 0), 0);
        const savings = Math.max(0, separateShipmentsCost - quote.totalPayableTransportCost);
        return {
            isEligible: true,
            reason: `Compatible for consolidated haulage (${originCity} -> ${firstDestCity}) across ${uniqueFarmers.size} farm pickup stop(s).`,
            originCity,
            destinationCity: firstDestCity,
            requiresColdChain: hasColdChain,
            allocationStrategy: strategy,
            requiredVehicleCategory: category,
            totalWeightKg,
            totalVolumeM3: Number(totalVolumeM3.toFixed(2)),
            pickupStopsCount: uniqueFarmers.size,
            consolidatedTotalCost: quote.totalPayableTransportCost,
            separateShipmentsTotalCost: Number(separateShipmentsCost.toFixed(2)),
            estimatedSavings: Number(savings.toFixed(2)),
            allocation,
        };
    },
    /**
     * Create a single consolidated freight shipment from multiple confirmed orders.
     */
    async createConsolidatedShipment(orderIds, adminId, requestedStrategy) {
        const evaluation = await this.evaluateConsolidation(orderIds, requestedStrategy);
        if (!evaluation.isEligible || !evaluation.allocation) {
            throw new BusinessRuleError(evaluation.reason, 'CONSOLIDATION_INELIGIBLE', 'orderIds', 400);
        }
        const orders = await prisma.order.findMany({
            where: { id: { in: orderIds } },
            include: {
                items: { include: { listing: { include: { farmer: true, farmerProfile: true } } } },
                quotationSnapshot: true,
                buyer: { select: { id: true, fullName: true } },
            },
        });
        const originCityName = evaluation.originCity || 'Regional Hub';
        const destCityName = evaluation.destinationCity || 'Addis Ababa';
        const trackingNumber = `SHP-CON-${crypto.randomInt(10000, 99999)}`;
        const deliveryOtpByOrderId = new Map();
        const createdShipment = await prisma.$transaction(async (tx) => {
            // Double-check concurrency inside transaction
            const existingActive = await tx.shipmentOrder.findMany({
                where: {
                    orderId: { in: orderIds },
                    shipment: { status: { notIn: ['CANCELLED', 'FAILED'] } },
                },
            });
            if (existingActive.length > 0) {
                throw new ConflictError('One or more orders were just assigned to another shipment.', 'ORDER_ALREADY_SHIPPED');
            }
            const shipment = await tx.shipment.create({
                data: {
                    trackingNumber,
                    originCityName,
                    destinationCityName: destCityName,
                    requiredCategory: evaluation.requiredVehicleCategory,
                    requiresColdChain: Boolean(evaluation.requiresColdChain),
                    allocationStrategy: evaluation.allocationStrategy,
                    totalCargoWeightKg: evaluation.totalWeightKg,
                    totalCargoVolumeM3: evaluation.totalVolumeM3,
                    totalTransportCost: evaluation.consolidatedTotalCost,
                    status: 'REQUESTED',
                    scheduledPickupDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
                    events: {
                        create: {
                            status: 'REQUESTED',
                            title: 'Consolidated Corridor Shipment Created',
                            description: `Merged ${orders.length} orders into consolidated truckload #${trackingNumber} (${evaluation.totalWeightKg} kg). Combined buyer savings: ETB ${evaluation.estimatedSavings}.`,
                            actorId: sanitizeActorId(adminId),
                        },
                    },
                },
            });
            for (let i = 0; i < orders.length; i++) {
                const ord = orders[i];
                const alloc = evaluation.allocation.allocations.find((a) => a.orderId === ord.id);
                const allocatedCost = alloc ? alloc.allocatedCost : 0;
                const originalCost = Number(ord.transportFee || ord.quotationSnapshot?.totalTransportCost || allocatedCost);
                const adjustmentAmount = Number((originalCost - allocatedCost).toFixed(2));
                const cargoWeight = alloc ? alloc.weightKg : 0;
                const cargoVol = alloc ? alloc.volumeM3 : 0;
                await tx.shipmentOrder.create({
                    data: {
                        shipmentId: shipment.id,
                        orderId: ord.id,
                        allocatedTransportCost: allocatedCost,
                        originalTransportCost: originalCost,
                        adjustmentAmount,
                        cargoWeightKg: cargoWeight,
                        cargoVolumeM3: cargoVol,
                        deliverySequence: i + 1,
                        consolidationApproved: true,
                        status: 'SCHEDULED',
                    },
                });
                const deliveryOtp = ord.deliveryOtp || crypto.randomInt(100000, 999999).toString();
                deliveryOtpByOrderId.set(ord.id, deliveryOtp);
                await tx.order.update({
                    where: { id: ord.id },
                    data: {
                        deliveryOtp,
                        deliveryOtpExpiresAt: ord.deliveryOtpExpiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                        fulfillmentType: 'INTERCITY_CONSOLIDATED',
                    },
                });
                const commission = Number((allocatedCost * 0.05).toFixed(2));
                await tx.transportSettlement.create({
                    data: {
                        shipmentId: shipment.id,
                        orderId: ord.id,
                        farmerId: ord.items[0]?.listing?.farmerId || null,
                        produceAmount: Number(ord.productSubtotal || 0),
                        transportAmount: allocatedCost,
                        loadingFeeAmount: Number(ord.loadingFee || 0),
                        platformCommission: commission,
                        adjustmentAmount: Math.max(0, adjustmentAmount),
                        netCarrierPayout: Math.max(0, Number((allocatedCost - commission).toFixed(2))),
                        netFarmerPayout: Math.max(0, Number(ord.productSubtotal || 0) - Number(ord.platformCommission || 0)),
                        status: 'PENDING_DELIVERY',
                        notes: `Consolidated shipment allocation (${evaluation.allocationStrategy}); original quote ETB ${originalCost}, allocated ETB ${allocatedCost}.`,
                    },
                });
            }
            // Unique farm pickup stops clustered and sequenced via nearest-neighbor corridor sorting
            const pickupsMap = new Map();
            for (const ord of orders) {
                for (const item of ord.items) {
                    const fid = item.listing.farmerId;
                    const qty = Number(item.quantity);
                    const existing = pickupsMap.get(fid);
                    if (existing) {
                        existing.weight += qty;
                    }
                    else {
                        pickupsMap.set(fid, {
                            farmerId: fid,
                            orderId: ord.id,
                            lat: item.listing.pickupLatitude || 9.01,
                            lng: item.listing.pickupLongitude || 38.76,
                            address: item.listing.farmerProfile?.farmName ||
                                `${item.listing.farmer?.fullName || 'Farmer'} Gate`,
                            weight: qty,
                        });
                    }
                }
            }
            const rawPickups = Array.from(pickupsMap.values());
            const orderedStops = [];
            if (rawPickups.length > 0) {
                const pool = [...rawPickups];
                let curLat = pool[0].lat;
                let curLng = pool[0].lng;
                while (pool.length > 0) {
                    let bestIdx = 0;
                    let bestDist = Number.POSITIVE_INFINITY;
                    for (let i = 0; i < pool.length; i++) {
                        const d = haversineDistanceKm(curLat, curLng, pool[i].lat, pool[i].lng);
                        if (d < bestDist) {
                            bestDist = d;
                            bestIdx = i;
                        }
                    }
                    const pick = pool.splice(bestIdx, 1)[0];
                    orderedStops.push(pick);
                    curLat = pick.lat;
                    curLng = pick.lng;
                }
            }
            for (let i = 0; i < orderedStops.length; i++) {
                const p = orderedStops[i];
                await tx.shipmentPickup.create({
                    data: {
                        shipmentId: shipment.id,
                        orderId: p.orderId,
                        farmerId: p.farmerId,
                        pickupSequence: i + 1,
                        pickupLatitude: p.lat,
                        pickupLongitude: p.lng,
                        pickupAddress: p.address,
                        collectedQuantityKg: p.weight,
                        status: 'PENDING',
                    },
                });
            }
            if (adminId) {
                await tx.auditLog.create({
                    data: {
                        actorId: sanitizeActorId(adminId),
                        action: AuditAction.CREATE,
                        entityType: 'Shipment',
                        entityId: shipment.id,
                        newValue: {
                            trackingNumber,
                            orderIds,
                            strategy: evaluation.allocationStrategy,
                            totalWeightKg: evaluation.totalWeightKg,
                            estimatedSavings: evaluation.estimatedSavings,
                        },
                        reason: 'Administrator created consolidated corridor shipment',
                    },
                });
            }
            return shipment;
        }, { maxWait: 15000, timeout: 45000 });
        // Notify buyers of consolidation & savings
        for (const ord of orders) {
            const alloc = evaluation.allocation.allocations.find((a) => a.orderId === ord.id);
            const original = Number(ord.transportFee || 0);
            const savings = alloc ? Math.max(0, Number((original - alloc.allocatedCost).toFixed(2))) : 0;
            const otpCode = deliveryOtpByOrderId.get(ord.id);
            NotificationService.notifyUserLogisticsEvent({
                userId: ord.buyerId,
                title: `Order Consolidated onto Shipment ${createdShipment.trackingNumber}`,
                message: `Your order #${ord.id.slice(-6)} has been batched onto shared corridor truck #${createdShipment.trackingNumber}.${savings > 0 ? ` Estimated transport savings credit: ETB ${savings}.` : ''}${otpCode ? ` Delivery OTP: ${otpCode}. Keep this code private until unloading inspection.` : ''}`,
                type: 'ORDER_CONSOLIDATED',
                metadata: { shipmentId: createdShipment.id, orderId: ord.id, isDeliveryOtp: Boolean(otpCode) },
                sendSms: true,
                sendEmail: true,
            });
        }
        return createdShipment;
    },
};
//# sourceMappingURL=consolidation.service.js.map
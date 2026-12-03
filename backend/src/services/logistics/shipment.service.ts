import crypto from 'crypto';
import { AuditAction, type Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { NotificationService } from '../notification.service.js';
import { getActiveLogisticsPolicy, haversineDistanceKm, resolveCityByCoordinatesOrName } from './policy.service.js';
import { sanitizeActorId } from '../../middleware/requireAuth.js';
import type { ShipmentStatus } from './types.js';

/** Valid state transitions enforced by the shipment finite state machine */
const VALID_SHIPMENT_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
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
function sortPickupsByCorridor<T extends { lat: number; lng: number }>(pickups: T[], startLat?: number, startLng?: number): T[] {
  if (pickups.length <= 1) return pickups;
  const remaining = [...pickups];
  const ordered: T[] = [];
  let curLat = startLat ?? remaining[0]!.lat;
  let curLng = startLng ?? remaining[0]!.lng;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistanceKm(curLat, curLng, remaining[i]!.lat, remaining[i]!.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const nextStop = remaining.splice(bestIdx, 1)[0]!;
    ordered.push(nextStop);
    curLat = nextStop.lat;
    curLng = nextStop.lng;
  }
  return ordered;
}

export interface ShipmentActorContext {
  userId: string;
  role: string;
  isAdminOverride?: boolean;
}

async function assertCarrierOrAdminShipmentAccess(shipmentId: string, actor?: ShipmentActorContext) {
  if (!actor) return;
  if (actor.role === 'ADMIN' || actor.role === 'SUPERADMIN') return;

  const shipment = await prisma.shipment.findUnique({
    where: { id: shipmentId },
    include: {
      provider: { select: { userId: true } },
      driver: { select: { userId: true } },
    },
  });
  if (!shipment) {
    throw new NotFoundError('Shipment');
  }

  const isAssignedProvider = shipment.provider?.userId === actor.userId;
  const isAssignedDriver = shipment.driver?.userId === actor.userId;
  if (!isAssignedProvider && !isAssignedDriver) {
    throw new ForbiddenError('You are not authorized to modify a shipment that is not assigned to your fleet.');
  }
}

export const shipmentService = {
  /**
   * Create a new shipment record linked to a confirmed inter-city order (100% idempotent).
   */
  async createShipmentFromOrder(orderId: string, externalTx?: Prisma.TransactionClient) {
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

    const pickupsMap = new Map<
      string,
      { farmerId: string; lat: number; lng: number; address: string; weight: number }
    >();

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
      } else {
        pickupsMap.set(farmerId, {
          farmerId,
          lat: item.listing.pickupLatitude || item.listing.farmerProfile?.farmLatitude || 9.01,
          lng: item.listing.pickupLongitude || item.listing.farmerProfile?.farmLongitude || 38.76,
          address:
            item.listing.farmerProfile?.farmName ||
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

    const runCreation = async (tx: Prisma.TransactionClient) => {
      // Check again inside tx against race condition
      const dupCheck = await tx.shipmentOrder.findFirst({
        where: { orderId },
        include: { shipment: true },
      });
      if (dupCheck) return dupCheck.shipment;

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
      metadata: { shipmentId: createdShipment.id, orderId, trackingNumber: createdShipment.trackingNumber },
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
   * Assign a verified carrier truck and driver to an available shipment (atomic race-safe).
   */
  async assignShipmentToVehicle(
    shipmentId: string,
    providerId: string,
    vehicleId: string,
    driverId?: string,
    isAdminOverride = false
  ) {
    const [shipment, provider, vehicle, driver] = await Promise.all([
      prisma.shipment.findUnique({
        where: { id: shipmentId },
        include: {
          shipmentOrders: { include: { order: { select: { id: true, buyerId: true } } } },
          pickups: { select: { farmerId: true } },
        },
      }),
      prisma.transportProviderProfile.findUnique({ where: { id: providerId } }),
      prisma.transportVehicle.findFirst({ where: { id: vehicleId, providerId } }),
      driverId ? prisma.transportDriver.findFirst({ where: { id: driverId, providerId, isActive: true } }) : null,
    ]);

    if (!shipment) throw new NotFoundError('Shipment');
    if (!provider) throw new NotFoundError('Transport provider');

    if (provider.verificationStatus !== 'VERIFIED' || !provider.isActive) {
      throw new BusinessRuleError(
        'Your transport provider account must be VERIFIED and active before claiming or receiving shipments.',
        'PROVIDER_UNVERIFIED',
        'providerId',
        403
      );
    }

    if (!vehicle) {
      throw new NotFoundError('Vehicle');
    }
    if (vehicle.verificationStatus !== 'VERIFIED') {
      throw new BusinessRuleError(
        'Selected vehicle is not verified by administrators yet.',
        'VEHICLE_UNVERIFIED',
        'vehicleId',
        400
      );
    }
    if (!isAdminOverride && vehicle.status !== 'AVAILABLE') {
      throw new BusinessRuleError(
        `Vehicle ${vehicle.plateNumber} is currently marked ${vehicle.status} and cannot accept another load.`,
        'VEHICLE_UNAVAILABLE',
        'vehicleId',
        409
      );
    }
    if (driverId && !driver) {
      throw new BusinessRuleError('Selected driver was not found or is inactive in your fleet.', 'INVALID_DRIVER', 'driverId', 400);
    }
    if (shipment.requiresColdChain && !vehicle.hasRefrigeration) {
      throw new BusinessRuleError(
        `Vehicle ${vehicle.plateNumber} lacks cold-chain refrigeration required for this perishable cargo.`,
        'COLD_CHAIN_REQUIRED',
        'vehicleId',
        400
      );
    }
    if (vehicle.payloadCapacityKg < shipment.totalCargoWeightKg) {
      throw new BusinessRuleError(
        `Cargo payload (${shipment.totalCargoWeightKg} kg) exceeds vehicle ${vehicle.plateNumber} limit (${vehicle.payloadCapacityKg} kg).`,
        'CAPACITY_EXCEEDED_WEIGHT',
        'vehicleId',
        400
      );
    }
    if (vehicle.usableCargoVolumeM3 < shipment.totalCargoVolumeM3) {
      throw new BusinessRuleError(
        `Cargo volume (${shipment.totalCargoVolumeM3} m³) exceeds vehicle ${vehicle.plateNumber} usable volume (${vehicle.usableCargoVolumeM3} m³).`,
        'CAPACITY_EXCEEDED_VOLUME',
        'vehicleId',
        400
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Atomic claim check to prevent double-booking race conditions (AWAITING_APPROVAL blocked until approved)
      const claimRes = await tx.shipment.updateMany({
        where: {
          id: shipmentId,
          status: {
            in: isAdminOverride
              ? ['REQUESTED', 'SCHEDULED', 'QUOTATION_PENDING', 'AWAITING_APPROVAL', 'FAILED']
              : ['REQUESTED', 'SCHEDULED', 'QUOTATION_PENDING', 'FAILED'],
          },
          ...(isAdminOverride ? {} : { assignedVehicleId: null }),
        },
        data: {
          assignedProviderId: providerId,
          assignedVehicleId: vehicleId,
          assignedDriverId: driver?.id || null,
          status: 'SCHEDULED',
        },
      });

      if (claimRes.count === 0) {
        throw new ConflictError(
          'This shipment has already been claimed by another carrier or is no longer open for dispatch.',
          'SHIPMENT_ALREADY_ASSIGNED',
          'shipmentId'
        );
      }

      if (shipment.assignedVehicleId && shipment.assignedVehicleId !== vehicleId) {
        await tx.transportVehicle.update({
          where: { id: shipment.assignedVehicleId },
          data: { status: 'AVAILABLE' },
        });
      }

      await tx.transportVehicle.update({
        where: { id: vehicleId },
        data: { status: 'ASSIGNED' },
      });

      await tx.transportSettlement.updateMany({
        where: { shipmentId },
        data: { providerId },
      });

      await tx.shipmentEvent.create({
        data: {
          shipmentId,
          status: 'SCHEDULED',
          title: isAdminOverride ? 'Admin Reassigned Truck & Driver' : 'Verified Carrier Accepted Shipment',
          description: `Assigned to ${provider.companyName} (${vehicle.plateNumber}, ${vehicle.category})${driver ? ` — Driver: ${driver.fullName}` : ''}.`,
        },
      });

      return shipmentId;
    }, { maxWait: 15000, timeout: 45000 });

    const assignedShipment = await prisma.shipment.findUniqueOrThrow({
      where: { id: updated },
      include: { vehicle: true, driver: true, provider: true, pickups: true, events: { orderBy: { occurredAt: 'desc' } } },
    });

    // Non-blocking notifications
    for (const so of shipment.shipmentOrders) {
      NotificationService.notifyUserLogisticsEvent({
        userId: so.order.buyerId,
        title: `Carrier Assigned to Shipment ${shipment.trackingNumber}`,
        message: `${provider.companyName} (${vehicle.plateNumber}) has been scheduled to collect and deliver your inter-city order.`,
        type: 'CARRIER_ASSIGNED',
        metadata: { shipmentId, orderId: so.order.id },
      });
    }
    for (const p of shipment.pickups) {
      NotificationService.notifyUserLogisticsEvent({
        userId: p.farmerId,
        title: `Truck Dispatched for Farm Gate Pickup (${shipment.trackingNumber})`,
        message: `${provider.companyName} vehicle ${vehicle.plateNumber}${driver ? ` (Driver ${driver.fullName})` : ''} is scheduled for your farm gate pickup.`,
        type: 'PICKUP_TRUCK_ASSIGNED',
        metadata: { shipmentId },
      });
    }

    return assignedShipment;
  },

  /**
   * Reassign commercial driver on a shipment already accepted by the verified carrier provider.
   */
  async reassignShipmentDriver(
    shipmentId: string,
    actor: ShipmentActorContext,
    driverId: string
  ) {
    if (!driverId) {
      throw new BusinessRuleError('A valid commercial driver ID is required.', 'DRIVER_REQUIRED', 'driverId', 400);
    }

    const shipment = await prisma.shipment.findUnique({
      where: { id: shipmentId },
      include: {
        provider: true,
        driver: true,
        shipmentOrders: { include: { order: { select: { id: true, buyerId: true } } } },
      },
    });
    if (!shipment) throw new NotFoundError('Shipment');

    const isAdmin = actor.role === 'ADMIN' || actor.role === 'SUPERADMIN';
    if (!isAdmin && shipment.provider?.userId !== actor.userId) {
      throw new ForbiddenError('Only the assigned transport carrier can reassign drivers for this shipment.');
    }

    if (['DELIVERED', 'PARTIALLY_DELIVERED', 'CANCELLED', 'FAILED'].includes(shipment.status)) {
      throw new BusinessRuleError(
        `Cannot reassign driver once shipment is in ${shipment.status} status.`,
        'INVALID_SHIPMENT_STATE',
        'status',
        409
      );
    }

    const driver = await prisma.transportDriver.findUnique({ where: { id: driverId } });
    if (!driver || !driver.isActive) {
      throw new BusinessRuleError('Selected driver is not found or inactive.', 'DRIVER_INVALID', 'driverId', 400);
    }
    if (shipment.assignedProviderId && driver.providerId !== shipment.assignedProviderId) {
      throw new ForbiddenError('Selected driver does not belong to the assigned transport carrier.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.shipment.update({
        where: { id: shipmentId },
        data: { assignedDriverId: driver.id },
      });

      await tx.shipmentEvent.create({
        data: {
          shipmentId,
          status: shipment.status,
          title: 'Commercial Driver Assigned / Reassigned',
          description: `Driver updated to ${driver.fullName} (${driver.phone}).`,
          actorId: actor.userId,
        },
      });
    }, { maxWait: 15000, timeout: 30000 });

    const refreshed = await prisma.shipment.findUniqueOrThrow({
      where: { id: shipmentId },
      include: { vehicle: true, driver: true, provider: true, pickups: true, events: { orderBy: { occurredAt: 'desc' } } },
    });

    for (const so of shipment.shipmentOrders) {
      NotificationService.notifyUserLogisticsEvent({
        userId: so.order.buyerId,
        title: `Driver Updated for Shipment ${shipment.trackingNumber}`,
        message: `Assigned commercial driver updated to ${driver.fullName} (${driver.phone}).`,
        type: 'DRIVER_REASSIGNED',
        metadata: { shipmentId, driverId: driver.id, orderId: so.order.id },
      });
    }

    return refreshed;
  },

  /**
   * Unassign/Reject a shipment assignment before dispatch so another verified carrier can take it.
   */
  async rejectOrUnassignShipment(shipmentId: string, actor: ShipmentActorContext, reason: string) {
    await assertCarrierOrAdminShipmentAccess(shipmentId, actor);

    const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
    if (!shipment) throw new NotFoundError('Shipment');

    if (!['SCHEDULED', 'PICKUP_IN_PROGRESS', 'FAILED'].includes(shipment.status)) {
      throw new BusinessRuleError(
        `Cannot unassign shipment in status ${shipment.status}. Reassignment requires administrator recovery if already loaded/in-transit.`,
        'INVALID_UNASSIGN_STATE',
        'status',
        400
      );
    }

    return prisma.$transaction(async (tx) => {
      if (shipment.assignedVehicleId) {
        await tx.transportVehicle.update({
          where: { id: shipment.assignedVehicleId },
          data: { status: 'AVAILABLE' },
        });
      }

      const updated = await tx.shipment.update({
        where: { id: shipmentId },
        data: {
          assignedProviderId: null,
          assignedVehicleId: null,
          assignedDriverId: null,
          status: 'REQUESTED',
        },
      });

      await tx.transportSettlement.updateMany({
        where: { shipmentId },
        data: { providerId: null },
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

  async rescheduleShipment(
    shipmentId: string,
    adminId: string,
    data: { scheduledPickupDate?: string; estimatedArrivalDate?: string; reason?: string }
  ) {
    const existing = await prisma.shipment.findUnique({ where: { id: shipmentId } });
    if (!existing) throw new NotFoundError('Shipment');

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
  async confirmPickupHandover(
    pickupId: string,
    data: {
      shipmentId?: string | undefined;
      collectedQuantityKg: number;
      packageCount?: number;
      cargoCondition?: string;
      photoEvidenceUrl?: string;
      notes?: string;
      farmerConfirmed?: boolean;
    },
    actor?: ShipmentActorContext
  ) {
    const pickup = await prisma.shipmentPickup.findUnique({
      where: { id: pickupId },
      include: {
        shipment: {
          include: {
            provider: { select: { userId: true } },
            driver: { select: { userId: true } },
            pickups: true,
            shipmentOrders: { select: { orderId: true } },
          },
        },
      },
    });

    if (!pickup) throw new NotFoundError('Pickup stop');

    if (data.shipmentId && pickup.shipmentId !== data.shipmentId) {
      throw new ForbiddenError('Pickup stop does not belong to the specified shipment.');
    }

    if (!['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH'].includes(pickup.shipment.status)) {
      throw new BusinessRuleError(
        `Cannot confirm farm pickup when shipment is in "${pickup.shipment.status}" status.`,
        'INVALID_SHIPMENT_STATE_FOR_PICKUP',
        'status',
        409
      );
    }

    if (actor && actor.role !== 'ADMIN' && actor.role !== 'SUPERADMIN') {
      const isFarmerOwner = pickup.farmerId === actor.userId;
      const isAssignedCarrier =
        pickup.shipment.provider?.userId === actor.userId ||
        pickup.shipment.driver?.userId === actor.userId;
      if (!isFarmerOwner && !isAssignedCarrier) {
        throw new ForbiddenError('Only the farm owner or assigned transport carrier can confirm this pickup handover.');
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
  async updateMilestone(
    shipmentId: string,
    newStatus: ShipmentStatus,
    data: {
      title?: string;
      notes?: string;
      latitude?: number;
      longitude?: number;
      actorId?: string;
    },
    actor?: ShipmentActorContext
  ) {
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
    if (!shipment) throw new NotFoundError('Shipment');

    // SECURITY RULE: Carriers/drivers CANNOT manually set DELIVERED or PARTIALLY_DELIVERED; Buyer OTP is required
    const isAdminOverride = Boolean(actor?.isAdminOverride && (actor.role === 'ADMIN' || actor.role === 'SUPERADMIN'));
    if ((newStatus === 'DELIVERED' || newStatus === 'PARTIALLY_DELIVERED') && !isAdminOverride) {
      throw new ForbiddenError(
        'Delivery completion requires buyer 6-digit OTP verification at destination offloading. Carriers may advance status up to UNLOADING.'
      );
    }

    const allowed = VALID_SHIPMENT_TRANSITIONS[shipment.status];
    if (!allowed || !allowed.includes(newStatus)) {
      throw new BusinessRuleError(
        `Invalid status transition from ${shipment.status} to ${newStatus}. Allowed transitions: ${allowed ? allowed.join(', ') : 'none'}.`,
        'INVALID_TRANSITION',
        'status',
        400
      );
    }

    // Check pickups are loaded before dispatching into IN_TRANSIT
    if ((newStatus === 'IN_TRANSIT' || newStatus === 'READY_FOR_DISPATCH') && !isAdminOverride) {
      const pendingPickups = shipment.pickups.filter((p) => p.status !== 'LOADED');
      if (pendingPickups.length > 0) {
        throw new BusinessRuleError(
          `Cannot mark shipment as ${newStatus} while ${pendingPickups.length} farm pickup stop(s) remain uncollected.`,
          'PICKUPS_INCOMPLETE',
          'status',
          400
        );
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
        }
        if (shipment.assignedVehicleId) {
          await tx.transportVehicle.update({
            where: { id: shipment.assignedVehicleId },
            data: {
              status: 'IN_TRANSIT',
              ...(data.latitude !== undefined ? { currentLatitude: data.latitude } : {}),
              ...(data.longitude !== undefined ? { currentLongitude: data.longitude } : {}),
            },
          });
        }
      }

      if ((newStatus === 'FAILED' || newStatus === 'CANCELLED') && shipment.assignedVehicleId) {
        await tx.transportVehicle.update({
          where: { id: shipment.assignedVehicleId },
          data: { status: 'AVAILABLE' },
        });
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

    if (newStatus === 'IN_TRANSIT' || newStatus === 'ARRIVED' || newStatus === 'UNLOADING') {
      for (const so of shipment.shipmentOrders) {
        const msg =
          newStatus === 'ARRIVED' || newStatus === 'UNLOADING'
            ? `Your shipment ${shipment.trackingNumber} has arrived at destination! Inspect cargo weight & quality, then confirm with your private 6-digit OTP (${so.order.deliveryOtp || 'see order details'}).`
            : `Shipment ${shipment.trackingNumber} is now IN TRANSIT on the highway corridor.`;
        NotificationService.notifyUserLogisticsEvent({
          userId: so.order.buyerId,
          title: `Shipment ${shipment.trackingNumber}: ${newStatus.replace(/_/g, ' ')}`,
          message: msg,
          type: 'SHIPMENT_MILESTONE',
          metadata: { shipmentId, orderId: so.orderId, status: newStatus },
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
  async verifyBuyerDelivery(
    shipmentOrderId: string,
    buyerId: string,
    data: {
      otpCode: string;
      receivedQuantityKg: number;
      cargoCondition?: string;
      buyerNotes?: string;
      photoEvidenceUrl?: string;
      raiseDispute?: boolean;
    }
  ) {
    const policy = await getActiveLogisticsPolicy();
    const maxAttempts = policy.otpMaxAttempts || 5;

    const shipmentOrder = await prisma.shipmentOrder.findUnique({
      where: { id: shipmentOrderId },
      include: {
        order: { include: { items: { include: { listing: { select: { farmerId: true } } } } } },
        shipment: { include: { shipmentOrders: true, provider: { select: { userId: true } } } },
        deliveryConfirmation: true,
      },
    });

    if (!shipmentOrder) throw new NotFoundError('Shipment order');
    if (shipmentOrder.order.buyerId !== buyerId) {
      throw new ForbiddenError('Only the purchasing buyer can submit delivery verification.');
    }
    if (shipmentOrder.deliveryConfirmation) {
      throw new ConflictError('Delivery verification has already been completed for this shipment order.', 'ALREADY_CONFIRMED');
    }

    if ((shipmentOrder.order.deliveryOtpAttempts || 0) >= maxAttempts) {
      throw new BusinessRuleError(
        `Maximum OTP retry limit (${maxAttempts}) reached. Request a fresh OTP before verifying delivery.`,
        'OTP_MAX_ATTEMPTS_EXCEEDED',
        'otpCode',
        429
      );
    }

    if (
      shipmentOrder.order.deliveryOtpExpiresAt &&
      shipmentOrder.order.deliveryOtpExpiresAt.getTime() < Date.now()
    ) {
      throw new BusinessRuleError(
        'Delivery confirmation OTP has expired. Please request a refreshed OTP.',
        'OTP_EXPIRED',
        'otpCode',
        400
      );
    }

    if (!shipmentOrder.order.deliveryOtp || shipmentOrder.order.deliveryOtp !== (data.otpCode || '').trim()) {
      const updatedAttempts = (shipmentOrder.order.deliveryOtpAttempts || 0) + 1;
      await prisma.order.update({
        where: { id: shipmentOrder.orderId },
        data: { deliveryOtpAttempts: { increment: 1 } },
      });
      const remaining = Math.max(0, maxAttempts - updatedAttempts);
      throw new BusinessRuleError(
        `Invalid 6-digit delivery confirmation PIN. ${remaining} attempt(s) remaining.`,
        'INVALID_OTP',
        'otpCode',
        400
      );
    }

    if (!Number.isFinite(data.receivedQuantityKg) || data.receivedQuantityKg < 0) {
      throw new BusinessRuleError('Received cargo weight cannot be negative.', 'INVALID_RECEIVED_WEIGHT', 'receivedQuantityKg', 400);
    }

    const dispatchedWeight = shipmentOrder.cargoWeightKg;
    const receivedWeight = Number(data.receivedQuantityKg);
    const shortageKg = Math.max(0, Number((dispatchedWeight - receivedWeight).toFixed(2)));
    const condition = (data.cargoCondition || 'SATISFACTORY').toUpperCase();
    const hasDispute =
      shortageKg > 0.5 ||
      condition === 'DAMAGED' ||
      condition === 'SPOILED' ||
      Boolean(data.raiseDispute);

    const confirmation = await prisma.$transaction(async (tx) => {
      let createdDisputeId: string | null = null;
      if (hasDispute) {
        const dispute = await tx.dispute.create({
          data: {
            orderId: shipmentOrder.orderId,
            raisedById: buyerId,
            reason:
              shortageKg > 0.5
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
      const anyDisputed = allOrders.some((o) =>
        o.id === shipmentOrderId ? hasDispute : o.status === 'PARTIALLY_DELIVERED' || o.status === 'DISPUTED'
      );
      const allComplete = allOrders.every(
        (o) =>
          o.id === shipmentOrderId ||
          ['DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED'].includes(o.status)
      );

      if (allComplete) {
        const finalShipmentStatus = anyDisputed ? 'PARTIALLY_DELIVERED' : 'DELIVERED';
        await tx.shipment.update({
          where: { id: shipmentOrder.shipmentId },
          data: { status: finalShipmentStatus, actualDeliveryDate: new Date() },
        });

        if (shipmentOrder.shipment.assignedVehicleId) {
          await tx.transportVehicle.update({
            where: { id: shipmentOrder.shipment.assignedVehicleId },
            data: { status: 'AVAILABLE' },
          });
        }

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

    // Notify carrier & farmers
    if (shipmentOrder.shipment.provider?.userId) {
      NotificationService.notifyUserLogisticsEvent({
        userId: shipmentOrder.shipment.provider.userId,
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
  async regenerateDeliveryOtp(orderId: string, actorUserId: string, isAdmin = false) {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundError('Order');
    if (!isAdmin && order.buyerId !== actorUserId) {
      throw new ForbiddenError('Only the buyer or administrator can regenerate the delivery OTP.');
    }

    const deliveryOtp = crypto.randomInt(100000, 999999).toString();
    const deliveryOtpExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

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
  async reportIncident(
    shipmentId: string,
    actor: ShipmentActorContext,
    data: {
      type: string;
      severity?: string;
      title: string;
      description?: string;
      latitude?: number;
      longitude?: number;
      estimatedDelayHours?: number;
      photoEvidenceUrl?: string;
    }
  ) {
    const shipment = await prisma.shipment.findUnique({
      where: { id: shipmentId },
      include: {
        provider: { select: { userId: true } },
        driver: { select: { userId: true } },
        shipmentOrders: { include: { order: { select: { buyerId: true, id: true } } } },
        pickups: { select: { farmerId: true } },
      },
    });
    if (!shipment) throw new NotFoundError('Shipment');

    const isAdmin = actor.role === 'ADMIN' || actor.role === 'SUPERADMIN';
    const isCarrier = shipment.provider?.userId === actor.userId || shipment.driver?.userId === actor.userId;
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

  async resolveIncident(incidentId: string, adminId: string, data: { status?: string; resolutionNotes: string }) {
    const existing = await prisma.shipmentIncident.findUnique({ where: { id: incidentId } });
    if (!existing) throw new NotFoundError('Shipment incident');

    return prisma.$transaction(async (tx) => {
      const safeAdminId = sanitizeActorId(adminId);
      const updated = await tx.shipmentIncident.update({
        where: { id: incidentId },
        data: {
          status: data.status || 'RESOLVED',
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
  async resolveDisputeAndSettlement(
    disputeId: string,
    adminId: string,
    data: {
      decision: 'RELEASE_PAYOUT' | 'PARTIAL_REFUND' | 'FULL_REFUND';
      refundAmount?: number;
      resolutionNotes: string;
    }
  ) {
    const dispute = await prisma.dispute.findUnique({ where: { id: disputeId } });
    if (!dispute) throw new NotFoundError('Dispute');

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
        const nextCarrier =
          data.decision === 'RELEASE_PAYOUT'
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

      await tx.order.update({
        where: { id: dispute.orderId },
        data: {
          status: data.decision === 'FULL_REFUND' ? 'REFUNDED' : 'DELIVERED',
        },
      });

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
  async getShipmentDetails(shipmentId: string) {
    return prisma.shipment.findUnique({
      where: { id: shipmentId },
      include: {
        provider: true,
        vehicle: true,
        driver: true,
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

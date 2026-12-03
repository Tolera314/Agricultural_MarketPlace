import type { Request, Response, NextFunction } from 'express';
import { AllocationStrategy, AuditAction } from '@prisma/client';
import prisma from '../config/prisma.js';
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { evaluateFulfillmentEligibility } from '../services/logistics/fulfillment.service.js';
import {
  calculateTransportQuotation,
  rateGovernanceService,
} from '../services/logistics/pricing.service.js';
import {
  getActiveLogisticsPolicy,
  resolveCityByCoordinatesOrName,
  updateLogisticsPolicy,
} from '../services/logistics/policy.service.js';
import { providerService } from '../services/logistics/provider.service.js';
import { shipmentService } from '../services/logistics/shipment.service.js';
import { consolidationService } from '../services/logistics/consolidation.service.js';
import { uploadToCloudinary, validateFileBuffer } from '../services/cloudinary.service.js';
import { NotificationService } from '../services/notification.service.js';
import { sanitizeActorId } from '../middleware/requireAuth.js';

function isAdminRole(role?: string) {
  return role === 'ADMIN' || role === 'SUPERADMIN';
}

export const logisticsController = {
  /**
   * GET /api/logistics/policies/public
   * Non-sensitive platform inter-city thresholds for transparent buyer/farmer UI display.
   */
  async getPublicPolicy(_req: Request, res: Response, next: NextFunction) {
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
    } catch (err) {
      next(err);
    }
  },

  async getPublicCorridors(_req: Request, res: Response, next: NextFunction) {
    try {
      const [routes, rates] = await Promise.all([
        prisma.intercityRoute.findMany({
          where: { status: 'ACTIVE' },
          include: {
            originCity: { select: { name: true, region: true, latitude: true, longitude: true } },
            destinationCity: { select: { name: true, region: true, latitude: true, longitude: true } },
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

      const toRad = (d: number) => (d * Math.PI) / 180;
      const calcKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
      };

      const corridors = routes.map((r) => {
        const oLat = r.originMarket?.latitude ?? r.originCity?.latitude ?? 0;
        const oLng = r.originMarket?.longitude ?? r.originCity?.longitude ?? 0;
        const dLat = r.destinationMarket?.latitude ?? r.destinationCity?.latitude ?? 0;
        const dLng = r.destinationMarket?.longitude ?? r.destinationCity?.longitude ?? 0;
        const distanceKm = oLat && dLat ? calcKm(oLat, oLng, dLat, dLng) : 0;
        const cfg = (r.configuration as Record<string, any> | null) || {};
        return {
          id: r.id,
          origin: r.originCity?.name ? `${r.originCity.name} (${r.originCity.region || 'Hub'})` : 'Origin Hub',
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
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/upload
   * Upload transport license, vehicle registration, farm-gate pickup photo,
   * offloading shortage proof, or incident evidence via Cloudinary memory buffer.
   */
  async uploadLogisticsMedia(req: Request, res: Response, next: NextFunction) {
    try {
      const file = (req as any).file;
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
        tags: ['logistics', category, req.auth!.sub],
      });

      res.status(201).json({ success: true, data: uploaded });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/fulfillment/evaluate
   * Centralized evaluation of order routing: Local Courier vs Inter-City Bulk Freight.
   */
  async evaluateFulfillment(req: Request, res: Response, next: NextFunction) {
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
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/quotations/calculate
   * Calculate transparent V1 Fixed-Price transportation quotation with signed token.
   */
  async calculateQuotation(req: Request, res: Response, next: NextFunction) {
    try {
      const breakdown = await calculateTransportQuotation(req.body);
      res.json({ success: true, data: breakdown });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/quotations/:orderId
   * Retrieve immutable quotation snapshot for an order (with optional expired quote recalculation).
   */
  async getOrderQuotation(req: Request, res: Response, next: NextFunction) {
    try {
      const orderId = req.params.orderId as string;
      const userId = req.auth!.sub;
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          quotationSnapshot: true,
          items: { include: { listing: { select: { farmerId: true, cargoVolumePerUnitM3: true, handlingRequirement: true } } } },
        },
      });
      if (!order) throw new NotFoundError('Order');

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
          vehicleCategory: snap.vehicleCategory as any,
          totalWeightKg: snap.cargoWeightKg || order.items.reduce((s, i) => s + Number(i.quantity), 0),
          totalVolumeM3: snap.cargoVolumeM3,
          handlingRequirement: snap.handlingRequirement as any,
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
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/providers/profile
   */
  async getProviderProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      res.json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  },

  /**
   * PUT /api/logistics/providers/profile
   */
  async updateProviderProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) throw new NotFoundError('Transport provider profile');
      const updated = await providerService.updateProviderProfile(profile.id, req.body);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/providers/register
   */
  async registerProvider(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.registerProvider(req.auth!.sub, req.body);
      res.status(201).json({ success: true, data: profile });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/providers/vehicles
   */
  async getVehicles(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) return res.json({ success: true, data: [] });
      const vehicles = await providerService.getVehicles(profile.id);
      res.json({ success: true, data: vehicles });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/providers/vehicles
   */
  async addVehicle(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.auth!.sub;
      let providerId: string;
      const existing = await providerService.getProfileByUserId(userId);
      if (existing) {
        providerId = existing.id;
      } else {
        const user = await prisma.user.findUnique({ where: { id: userId } });
        const created = await providerService.registerProvider(userId, {
          companyName: `${user?.fullName || 'Transporter'} Fleet`,
          contactPhone: user?.phone || '+251911000000',
          operatingCities: ['Addis Ababa'],
        });
        providerId = created.id;
      }
      const vehicle = await providerService.addVehicle(providerId, req.body);
      res.status(201).json({ success: true, data: vehicle });
    } catch (err) {
      next(err);
    }
  },

  /**
   * PATCH /api/logistics/providers/vehicles/:vehicleId
   */
  async updateVehicle(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) throw new ForbiddenError('Transport provider profile required.');
      const updated = await providerService.updateVehicle(
        req.params.vehicleId as string,
        profile.id,
        req.body
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/providers/drivers
   */
  async getDrivers(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) return res.json({ success: true, data: [] });
      const drivers = await providerService.getDrivers(profile.id);
      res.json({ success: true, data: drivers });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/providers/drivers
   */
  async addDriver(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) throw new ForbiddenError('Transport provider profile required before adding drivers.');
      const driver = await providerService.addDriver(profile.id, req.body);
      res.status(201).json({ success: true, data: driver });
    } catch (err) {
      next(err);
    }
  },

  /**
   * PATCH /api/logistics/providers/drivers/:driverId
   */
  async updateDriver(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) throw new ForbiddenError('Transport provider profile required.');
      const driver = await providerService.updateDriver(
        req.params.driverId as string,
        profile.id,
        req.body
      );
      res.json({ success: true, data: driver });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/providers/earnings
   */
  async getProviderEarnings(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) return res.json({ success: true, data: { summary: {}, settlements: [] } });
      const data = await providerService.getProviderEarnings(profile.id);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/providers/shipments
   * All assigned, active, and completed freight shipments for the authenticated provider.
   */
  async getProviderShipments(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) return res.json({ success: true, data: [] });

      const statusFilter = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : undefined;
      const shipments = await prisma.shipment.findMany({
        where: {
          assignedProviderId: profile.id,
          ...(statusFilter ? { status: statusFilter as any } : {}),
        },
        include: {
          vehicle: true,
          driver: true,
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
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/shipments/available
   * Verified carriers inspect unassigned fixed-price shipments matching vehicle capability.
   */
  async getAvailableShipments(req: Request, res: Response, next: NextFunction) {
    try {
      const isAdmin = isAdminRole(req.auth?.role);
      const profile = isAdmin ? null : await providerService.getProfileByUserId(req.auth!.sub);

      if (!isAdmin && (!profile || profile.verificationStatus !== 'VERIFIED' || !profile.isActive)) {
        return res.json({
          success: true,
          data: [],
          meta: {
            providerVerified: false,
            verificationStatus: profile?.verificationStatus || 'UNREGISTERED',
            message: 'Account must be verified by administrators before claiming inter-city freight shipments.',
          },
        });
      }

      const verifiedVehicles = profile?.vehicles.filter((v) => v.verificationStatus === 'VERIFIED') || [];
      const maxPayload = verifiedVehicles.reduce((m, v) => Math.max(m, v.payloadCapacityKg), 0);
      const hasColdChain = verifiedVehicles.some((v) => v.hasRefrigeration);

      const shipments = await prisma.shipment.findMany({
        where: {
          status: { in: ['REQUESTED', 'QUOTATION_PENDING', 'SCHEDULED'] },
          assignedVehicleId: null,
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

      // Annotate vehicle compatibility without leaking buyer personal PII/OTP
      const annotated = shipments.map((s) => ({
        ...s,
        isCompatibleWithFleet: isAdmin
          ? true
          : verifiedVehicles.some(
              (v) =>
                v.payloadCapacityKg >= s.totalCargoWeightKg &&
                v.usableCargoVolumeM3 >= s.totalCargoVolumeM3 &&
                (!s.requiresColdChain || v.hasRefrigeration)
            ),
        fleetCompatibilityHint:
          !isAdmin && s.requiresColdChain && !hasColdChain
            ? 'Requires refrigerated cold-chain vehicle'
            : !isAdmin && s.totalCargoWeightKg > maxPayload
            ? `Exceeds your largest verified vehicle payload (${maxPayload} kg)`
            : null,
      }));

      res.json({
        success: true,
        data: annotated,
        meta: { providerVerified: true },
      });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/shipments/:id/accept
   */
  async acceptShipment(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await providerService.getProfileByUserId(req.auth!.sub);
      if (!profile) {
        return res.status(403).json({ success: false, error: { message: 'Transport provider profile required.' } });
      }
      const shipmentId = req.params.id as string;
      const { vehicleId, driverId } = req.body;
      if (!vehicleId) {
        throw new BusinessRuleError('Please select a verified vehicle from your fleet.', 'VEHICLE_REQUIRED', 'vehicleId', 400);
      }

      const updated = await shipmentService.assignShipmentToVehicle(shipmentId, profile.id, vehicleId, driverId);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  /**
   * PATCH /api/logistics/shipments/:id/driver
   */
  async reassignShipmentDriver(req: Request, res: Response, next: NextFunction) {
    try {
      const shipmentId = req.params.id as string;
      const { driverId } = req.body;
      const updated = await shipmentService.reassignShipmentDriver(
        shipmentId,
        { userId: req.auth!.sub, role: req.auth!.role },
        String(driverId || '')
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/shipments/:id/reject
   */
  async rejectShipment(req: Request, res: Response, next: NextFunction) {
    try {
      const updated = await shipmentService.rejectOrUnassignShipment(
        req.params.id as string,
        { userId: req.auth!.sub, role: req.auth!.role },
        req.body?.reason || 'Carrier declined/released shipment assignment'
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/shipments/:id/pickups/:pickupId/confirm
   */
  async confirmPickup(req: Request, res: Response, next: NextFunction) {
    try {
      const shipmentId = req.params.id as string;
      const pickupId = req.params.pickupId as string;
      const updated = await shipmentService.confirmPickupHandover(
        pickupId,
        { ...req.body, shipmentId },
        {
          userId: req.auth!.sub,
          role: req.auth!.role,
        }
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/shipments/:id/milestone
   */
  async updateMilestone(req: Request, res: Response, next: NextFunction) {
    try {
      const shipmentId = req.params.id as string;
      const { status, title, notes, latitude, longitude } = req.body;
      const updated = await shipmentService.updateMilestone(
        shipmentId,
        status,
        { title, notes, latitude, longitude, actorId: req.auth!.sub },
        { userId: req.auth!.sub, role: req.auth!.role }
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/shipments/:id/incidents
   */
  async reportIncident(req: Request, res: Response, next: NextFunction) {
    try {
      const incident = await shipmentService.reportIncident(
        req.params.id as string,
        { userId: req.auth!.sub, role: req.auth!.role },
        req.body
      );
      res.status(201).json({ success: true, data: incident });
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/shipments/deliver | /api/logistics/shipments/:id/deliver
   */
  async verifyDelivery(req: Request, res: Response, next: NextFunction) {
    try {
      const buyerId = req.auth!.sub;
      const { shipmentOrderId, otpCode, receivedQuantityKg, cargoCondition, buyerNotes, photoEvidenceUrl, raiseDispute } =
        req.body;

      let resolvedShipmentOrderId = shipmentOrderId;
      if (!resolvedShipmentOrderId && req.params.id) {
        const so = await prisma.shipmentOrder.findFirst({
          where: { shipmentId: req.params.id as string, order: { buyerId } },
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
    } catch (err) {
      next(err);
    }
  },

  /**
   * POST /api/logistics/buyer/orders/:orderId/regenerate-otp
   */
  async regenerateDeliveryOtp(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await shipmentService.regenerateDeliveryOtp(
        req.params.orderId as string,
        req.auth!.sub,
        isAdminRole(req.auth?.role)
      );
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/shipments/:id
   * Resource-level ownership check + role-based PII/OTP sanitization.
   */
  async getShipmentDetails(req: Request, res: Response, next: NextFunction) {
    try {
      const shipmentId = req.params.id as string;
      const userId = req.auth!.sub;
      const role = req.auth?.role;

      const shipment = await shipmentService.getShipmentDetails(shipmentId);
      if (!shipment) {
        return res.status(404).json({ success: false, error: { message: 'Shipment not found.' } });
      }

      const isAdmin = isAdminRole(role);
      const isProvider = shipment.provider?.userId === userId || shipment.driver?.userId === userId;
      const isBuyer = shipment.shipmentOrders.some((so) => so.order.buyerId === userId);
      const isFarmer = shipment.pickups.some((p) => p.farmerId === userId);

      if (!isAdmin && !isProvider && !isBuyer && !isFarmer) {
        throw new ForbiddenError('You do not have permission to view this shipment.');
      }

      // Sanitize private fields strictly per participant role
      const sanitizedOrders = shipment.shipmentOrders
        .filter((so) => isAdmin || isProvider || so.order.buyerId === userId)
        .map((so) => {
          const isThisBuyer = so.order.buyerId === userId;
          return {
            ...so,
            order: {
              ...so.order,
              deliveryOtp: isThisBuyer || isAdmin ? so.order.deliveryOtp : undefined,
              buyer:
                isThisBuyer || isAdmin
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
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/buyer/shipment/:orderId
   * Enforces strict buyer ownership (or admin), never exposes other users' OTP or private shipment.
   */
  async getBuyerShipment(req: Request, res: Response, next: NextFunction) {
    try {
      const orderId = req.params.orderId as string;
      const userId = req.auth!.sub;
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
              provider: { select: { id: true, companyName: true, contactPhone: true } },
              vehicle: { select: { plateNumber: true, category: true, hasRefrigeration: true, currentLatitude: true, currentLongitude: true } },
              driver: { select: { fullName: true, phone: true } },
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
          provider: shipmentOrder.shipment.provider,
          vehicle: shipmentOrder.shipment.vehicle,
          driver: shipmentOrder.shipment.driver,
          pickups: shipmentOrder.shipment.pickups,
          events: shipmentOrder.shipment.events,
          incidents: shipmentOrder.shipment.incidents,
          deliveryOtp: order.deliveryOtp,
          deliveryOtpExpiresAt: order.deliveryOtpExpiresAt,
          quotationSnapshot: order.quotationSnapshot,
          confirmation: shipmentOrder.deliveryConfirmation,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /api/logistics/farmer/orders
   * Inter-city farm-gate pickups belonging strictly to the authenticated farmer.
   */
  async getFarmerOrders(req: Request, res: Response, next: NextFunction) {
    try {
      const farmerId = req.auth!.sub;
      const pickups = await prisma.shipmentPickup.findMany({
        where: { farmerId },
        include: {
          shipment: {
            include: {
              provider: { select: { id: true, companyName: true, contactPhone: true } },
              vehicle: { select: { id: true, plateNumber: true, category: true, hasRefrigeration: true } },
              driver: { select: { id: true, fullName: true, phone: true } },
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
    } catch (err) {
      next(err);
    }
  },

  /**
   * PATCH /api/logistics/farmer/orders/:orderId/confirm-availability
   * Farmer confirms produce readiness & harvest stock availability for pickup scheduling.
   */
  async farmerConfirmAvailability(req: Request, res: Response, next: NextFunction) {
    try {
      const farmerId = req.auth!.sub;
      const orderId = req.params.orderId as string;

      const orderItem = await prisma.orderItem.findFirst({
        where: { orderId, listing: { farmerId } },
        include: {
          order: { include: { shipmentOrders: { include: { shipment: true } } } },
        },
      });
      if (!orderItem) throw new ForbiddenError('Order does not contain any produce belonging to your farm.');

      const updated = await prisma.$transaction(async (tx) => {
        const nextOrder = await tx.order.update({
          where: { id: orderId },
          data: {
            status: orderItem.order.status === 'CONFIRMED' ? 'READY_FOR_PICKUP' : orderItem.order.status,
          },
        });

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
    } catch (err) {
      next(err);
    }
  },

  // ─── Administrative Logistics Governance ──────────────────────────────────

  async getAdminOverview(_req: Request, res: Response, next: NextFunction) {
    try {
      const [
        totalShipments,
        activeShipments,
        deliveredShipments,
        partiallyDeliveredShipments,
        pendingProviders,
        verifiedProviders,
        totalVehicles,
        openDisputes,
        openIncidents,
        policy,
      ] = await Promise.all([
        prisma.shipment.count(),
        prisma.shipment.count({
          where: { status: { in: ['REQUESTED', 'SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } },
        }),
        prisma.shipment.count({ where: { status: 'DELIVERED' } }),
        prisma.shipment.count({ where: { status: 'PARTIALLY_DELIVERED' } }),
        prisma.transportProviderProfile.count({ where: { verificationStatus: 'PENDING' } }),
        prisma.transportProviderProfile.count({ where: { verificationStatus: 'VERIFIED' } }),
        prisma.transportVehicle.count(),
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
          pendingProviders,
          verifiedProviders,
          totalVehicles,
          openDisputes,
          openIncidents,
          policy,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  async getAdminShipments(req: Request, res: Response, next: NextFunction) {
    try {
      const status = typeof req.query.status === 'string' && req.query.status !== 'ALL' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

      const shipments = await prisma.shipment.findMany({
        where: {
          ...(status ? { status: status as any } : {}),
          ...(search
            ? {
                OR: [
                  { trackingNumber: { contains: search, mode: 'insensitive' } },
                  { originCityName: { contains: search, mode: 'insensitive' } },
                  { destinationCityName: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: {
          provider: true,
          vehicle: true,
          driver: true,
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
        take: 100,
      });
      res.json({ success: true, data: shipments });
    } catch (err) {
      next(err);
    }
  },

  async adminAssignShipment(req: Request, res: Response, next: NextFunction) {
    try {
      const shipmentId = req.params.id as string;
      const { providerId, vehicleId, driverId } = req.body;
      const updated = await shipmentService.assignShipmentToVehicle(shipmentId, providerId, vehicleId, driverId, true);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async adminRescheduleShipment(req: Request, res: Response, next: NextFunction) {
    try {
      const updated = await shipmentService.rescheduleShipment(req.params.id as string, req.auth!.sub, req.body);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async getConsolidationCandidates(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await consolidationService.getConsolidationCandidates({
        ...(typeof req.query.destinationCity === 'string' ? { destinationCity: req.query.destinationCity } : {}),
        ...(typeof req.query.originCity === 'string' ? { originCity: req.query.originCity } : {}),
      });
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async adminEvaluateConsolidation(req: Request, res: Response, next: NextFunction) {
    try {
      const { orderIds, strategy } = req.body;
      const evaluation = await consolidationService.evaluateConsolidation(orderIds, strategy as AllocationStrategy);
      res.json({ success: true, data: evaluation });
    } catch (err) {
      next(err);
    }
  },

  async adminConsolidate(req: Request, res: Response, next: NextFunction) {
    try {
      const { orderIds, strategy } = req.body;
      const consolidated = await consolidationService.createConsolidatedShipment(
        orderIds,
        req.auth!.sub,
        strategy as AllocationStrategy
      );
      res.status(201).json({ success: true, data: consolidated });
    } catch (err) {
      next(err);
    }
  },

  async getAdminProviders(req: Request, res: Response, next: NextFunction) {
    try {
      const providers = await providerService.adminListProviders({
        ...(typeof req.query.status === 'string' ? { status: req.query.status } : {}),
        ...(typeof req.query.search === 'string' ? { search: req.query.search } : {}),
      });
      res.json({ success: true, data: providers });
    } catch (err) {
      next(err);
    }
  },

  async getAdminVehicles(req: Request, res: Response, next: NextFunction) {
    try {
      const vehicles = await providerService.adminListVehicles({
        ...(typeof req.query.status === 'string' ? { verificationStatus: req.query.status } : {}),
        ...(typeof req.query.category === 'string' ? { category: req.query.category } : {}),
      });
      res.json({ success: true, data: vehicles });
    } catch (err) {
      next(err);
    }
  },

  async getAdminRates(_req: Request, res: Response, next: NextFunction) {
    try {
      const rates = await rateGovernanceService.listRatesWithVersions(true);
      res.json({ success: true, data: rates });
    } catch (err) {
      next(err);
    }
  },

  async saveAdminRate(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body || {};
      const created = await rateGovernanceService.createRate(req.auth!.sub, {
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
    } catch (err) {
      next(err);
    }
  },

  async updateAdminRate(req: Request, res: Response, next: NextFunction) {
    try {
      const body = req.body || {};
      const updated = await rateGovernanceService.updateRate(req.auth!.sub, req.params.id as string, {
        ...body,
        ...(body.baseFareETB !== undefined && body.basePickupFee === undefined ? { basePickupFee: Number(body.baseFareETB) } : {}),
        ...(body.perKmRateETB !== undefined && body.ratePerKm === undefined ? { ratePerKm: Number(body.perKmRateETB) } : {}),
        ...(body.perKgRateETB !== undefined && body.ratePerKg === undefined ? { ratePerKg: Number(body.perKgRateETB) } : {}),
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async getAdminPolicies(_req: Request, res: Response, next: NextFunction) {
    try {
      const policy = await getActiveLogisticsPolicy();
      res.json({ success: true, data: policy });
    } catch (err) {
      next(err);
    }
  },

  async updateAdminPolicies(req: Request, res: Response, next: NextFunction) {
    try {
      const updated = await updateLogisticsPolicy(req.auth!.sub, req.body);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async adminVerifyProvider(req: Request, res: Response, next: NextFunction) {
    try {
      const providerId = req.params.id as string;
      const { status, note } = req.body;
      const updated = await providerService.adminVerifyProvider(providerId, status, note, req.auth!.sub);

      if (updated.user?.id) {
        NotificationService.notifyUserLogisticsEvent({
          userId: updated.user.id,
          title: `Transport Provider Status: ${status}`,
          message:
            status === 'VERIFIED'
              ? `Congratulations! ${updated.companyName} is now verified to claim and operate inter-city freight shipments.`
              : `Your commercial carrier verification status changed to ${status}.${note ? ` Note: ${note}` : ''}`,
          type: 'PROVIDER_VERIFICATION_DECISION',
          metadata: { providerId, status },
          sendSms: true,
          sendEmail: true,
        });
      }

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async adminVerifyVehicle(req: Request, res: Response, next: NextFunction) {
    try {
      const vehicleId = req.params.id as string;
      const { status, note } = req.body;
      const updated = await providerService.adminVerifyVehicle(vehicleId, status, req.auth!.sub, note);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async getAdminDisputesAndIncidents(_req: Request, res: Response, next: NextFunction) {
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
            provider: { select: { id: true, companyName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      ]);

      res.json({ success: true, data: { disputes, incidents, settlements } });
    } catch (err) {
      next(err);
    }
  },

  async adminResolveDispute(req: Request, res: Response, next: NextFunction) {
    try {
      const updated = await shipmentService.resolveDisputeAndSettlement(
        req.params.disputeId as string,
        req.auth!.sub,
        req.body
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async adminResolveIncident(req: Request, res: Response, next: NextFunction) {
    try {
      const updated = await shipmentService.resolveIncident(
        req.params.incidentId as string,
        req.auth!.sub,
        req.body
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },

  async adminSettlePayout(req: Request, res: Response, next: NextFunction) {
    try {
      const settlementId = req.params.id as string;
      const existing = await prisma.transportSettlement.findUnique({ where: { id: settlementId } });
      if (!existing) throw new NotFoundError('Settlement record');
      if (existing.status === 'ON_HOLD_DISPUTE') {
        throw new BusinessRuleError('Cannot settle payout while shortage/dispute is still open.', 'SETTLEMENT_ON_HOLD', 'status', 400);
      }

      const updated = await prisma.$transaction(async (tx) => {
        const resSettlement = await tx.transportSettlement.update({
          where: { id: settlementId },
          data: {
            status: 'SETTLED',
            settledAt: new Date(),
            reference: req.body?.reference || `SETTLE-${Date.now()}`,
            notes: req.body?.notes || existing.notes,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: sanitizeActorId(req.auth!.sub),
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
    } catch (err) {
      next(err);
    }
  },

  async getAdminReports(_req: Request, res: Response, next: NextFunction) {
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
      const consolidatedSavingsETB = Number(
        consolidatedLinks
          .reduce(
            (s, l) => s + Math.max(0, Number(l.originalTransportCost || l.allocatedTransportCost) - Number(l.allocatedTransportCost)),
            0
          )
          .toFixed(2)
      );

      const statusBreakdown = shipments.reduce<Record<string, number>>((acc, s) => {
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
    } catch (err) {
      next(err);
    }
  },
};

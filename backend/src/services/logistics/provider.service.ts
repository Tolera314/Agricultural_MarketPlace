import { AuditAction } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { sanitizeActorId } from '../../middleware/requireAuth.js';
import { BusinessRuleError, NotFoundError } from '../../utils/errors.js';
import type { VehicleCategory, CarrierVerificationStatus } from './types.js';

export const providerService = {
  /**
   * Retrieve the transport provider profile for the authenticated user.
   */
  async getProfileByUserId(userId: string) {
    return prisma.transportProviderProfile.findUnique({
      where: { userId },
      include: {
        vehicles: {
          orderBy: { createdAt: 'desc' },
          include: {
            drivers: true,
            assignments: {
              where: { status: { in: ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } },
              select: { id: true, trackingNumber: true, status: true },
            },
          },
        },
        drivers: { orderBy: { createdAt: 'desc' } },
        user: { select: { fullName: true, phone: true, email: true, isVerified: true, onboardingStatus: true } },
      },
    });
  },

  /**
   * Register or upgrade a commercial transport provider profile.
   * Supports both direct provider registration and verified DeliveryWorker fleet upgrades.
   */
  async registerProvider(
    userId: string,
    data: {
      companyName: string;
      businessLicenseNo?: string;
      tinNumber?: string;
      contactPhone: string;
      contactEmail?: string;
      operatingCities: string[];
      verificationDocuments?: any;
    }
  ) {
    const existing = await prisma.transportProviderProfile.findUnique({ where: { userId } });
    if (existing) {
      throw new BusinessRuleError('Transport provider profile already exists for this account.', 'PROVIDER_EXISTS', 'userId', 400);
    }

    if (!data.companyName || data.companyName.trim().length < 2) {
      throw new BusinessRuleError('Company or fleet name is required.', 'INVALID_COMPANY_NAME', 'companyName', 400);
    }
    if (!data.contactPhone || data.contactPhone.trim().length < 7) {
      throw new BusinessRuleError('Valid contact phone number is required.', 'INVALID_CONTACT_PHONE', 'contactPhone', 400);
    }

    return prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundError('User');

      if (user.role !== 'SUPERADMIN' && user.role !== 'ADMIN') {
        await tx.user.update({
          where: { id: userId },
          data: {
            role: 'TRANSPORT_PROVIDER',
            onboardingStatus: 'PENDING_VERIFICATION',
          },
        });
      }

      const created = await tx.transportProviderProfile.create({
        data: {
          userId,
          companyName: data.companyName.trim(),
          businessLicenseNo: data.businessLicenseNo?.trim() || null,
          tinNumber: data.tinNumber?.trim() || null,
          contactPhone: data.contactPhone.trim(),
          contactEmail: data.contactEmail?.trim() || null,
          operatingCities: data.operatingCities?.length ? data.operatingCities : ['Addis Ababa'],
          verificationDocuments: data.verificationDocuments || null,
          verificationStatus: 'PENDING',
          verificationNote: 'Pending administrator commercial fleet & license verification.',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: AuditAction.CREATE,
          entityType: 'TransportProviderProfile',
          entityId: created.id,
          newValue: { companyName: created.companyName, verificationStatus: 'PENDING' },
        },
      });

      return created;
    });
  },

  async updateProviderProfile(
    providerId: string,
    updates: {
      companyName?: string;
      businessLicenseNo?: string;
      tinNumber?: string;
      contactPhone?: string;
      contactEmail?: string;
      operatingCities?: string[];
      verificationDocuments?: any;
    }
  ) {
    const existing = await prisma.transportProviderProfile.findUnique({ where: { id: providerId } });
    if (!existing) throw new NotFoundError('Transport provider profile');

    const licenseChanged =
      updates.businessLicenseNo !== undefined &&
      (updates.businessLicenseNo.trim() || null) !== existing.businessLicenseNo;
    const tinChanged =
      updates.tinNumber !== undefined &&
      (updates.tinNumber.trim() || null) !== existing.tinNumber;
    const docsChanged = updates.verificationDocuments !== undefined;

    const requiresReVerification =
      existing.verificationStatus === 'VERIFIED' && (licenseChanged || tinChanged || docsChanged);

    return prisma.transportProviderProfile.update({
      where: { id: providerId },
      data: {
        ...(updates.companyName !== undefined ? { companyName: updates.companyName.trim() } : {}),
        ...(updates.businessLicenseNo !== undefined ? { businessLicenseNo: updates.businessLicenseNo.trim() || null } : {}),
        ...(updates.tinNumber !== undefined ? { tinNumber: updates.tinNumber.trim() || null } : {}),
        ...(updates.contactPhone !== undefined ? { contactPhone: updates.contactPhone.trim() } : {}),
        ...(updates.contactEmail !== undefined ? { contactEmail: updates.contactEmail.trim() || null } : {}),
        ...(updates.operatingCities !== undefined ? { operatingCities: updates.operatingCities } : {}),
        ...(updates.verificationDocuments !== undefined ? { verificationDocuments: updates.verificationDocuments } : {}),
        ...(requiresReVerification
          ? {
              verificationStatus: 'PENDING',
              verificationNote: 'Compliance license, TIN, or documents modified — pending administrator re-verification.',
            }
          : {}),
      },
    });
  },

  /**
   * Retrieve all vehicles owned by a provider.
   */
  async getVehicles(providerId: string) {
    return prisma.transportVehicle.findMany({
      where: { providerId },
      orderBy: { createdAt: 'desc' },
      include: {
        drivers: true,
        assignments: {
          where: { status: { in: ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } },
          select: { id: true, trackingNumber: true, status: true },
        },
      },
    });
  },

  /**
   * Register a new commercial truck/vehicle.
   */
  async addVehicle(
    providerId: string,
    data: {
      plateNumber: string;
      category: VehicleCategory;
      payloadCapacityKg: number;
      usableCargoVolumeM3: number;
      hasRefrigeration?: boolean;
      makeModel?: string;
      yearOfManufacture?: number;
      registrationDocUrl?: string;
      inspectionExpiryDate?: string;
    }
  ) {
    const normalizedPlate = data.plateNumber.trim().toUpperCase();
    const existing = await prisma.transportVehicle.findUnique({ where: { plateNumber: normalizedPlate } });
    if (existing) {
      throw new BusinessRuleError(`Vehicle with license plate "${normalizedPlate}" is already registered.`, 'DUPLICATE_PLATE', 'plateNumber', 400);
    }

    if (!Number.isFinite(data.payloadCapacityKg) || data.payloadCapacityKg <= 0 || !Number.isFinite(data.usableCargoVolumeM3) || data.usableCargoVolumeM3 <= 0) {
      throw new BusinessRuleError('Payload capacity and cargo volume must be greater than zero.', 'INVALID_CAPACITY', 'payloadCapacityKg', 400);
    }

    const requiresReefer = data.category === 'REEFER_VAN_COLD_CHAIN' || data.category === 'REEFER_TRUCK_COLD_CHAIN';

    return prisma.transportVehicle.create({
      data: {
        providerId,
        plateNumber: normalizedPlate,
        category: data.category,
        payloadCapacityKg: Number(data.payloadCapacityKg),
        usableCargoVolumeM3: Number(data.usableCargoVolumeM3),
        hasRefrigeration: Boolean(data.hasRefrigeration || requiresReefer),
        makeModel: data.makeModel?.trim() || null,
        yearOfManufacture: data.yearOfManufacture ? Number(data.yearOfManufacture) : null,
        registrationDocUrl: data.registrationDocUrl?.trim() || null,
        inspectionExpiryDate: data.inspectionExpiryDate ? new Date(data.inspectionExpiryDate) : null,
        verificationStatus: 'PENDING',
        status: 'AVAILABLE',
      },
    });
  },

  /**
   * Update vehicle operational status, location, or compliance metadata.
   */
  async updateVehicle(
    vehicleId: string,
    providerId: string,
    updates: {
      status?: string;
      currentLatitude?: number;
      currentLongitude?: number;
      hasRefrigeration?: boolean;
      makeModel?: string;
      registrationDocUrl?: string;
      inspectionExpiryDate?: string;
    }
  ) {
    const vehicle = await prisma.transportVehicle.findFirst({
      where: { id: vehicleId, providerId },
    });
    if (!vehicle) {
      throw new NotFoundError('Vehicle');
    }

    if (updates.status && !['AVAILABLE', 'IN_TRANSIT', 'MAINTENANCE', 'RETIRED'].includes(updates.status)) {
      throw new BusinessRuleError('Invalid vehicle operational status.', 'INVALID_VEHICLE_STATUS', 'status', 400);
    }

    if (updates.status === 'AVAILABLE' || updates.status === 'RETIRED') {
      const activeRun = await prisma.shipment.findFirst({
        where: {
          assignedVehicleId: vehicleId,
          status: { in: ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] },
        },
        select: { trackingNumber: true, status: true },
      });
      if (activeRun) {
        throw new BusinessRuleError(
          `Cannot mark vehicle ${updates.status} while assigned to active shipment ${activeRun.trackingNumber} (${activeRun.status}).`,
          'VEHICLE_IN_ACTIVE_SHIPMENT',
          'status',
          409
        );
      }
    }

    return prisma.transportVehicle.update({
      where: { id: vehicleId },
      data: {
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.currentLatitude !== undefined ? { currentLatitude: updates.currentLatitude } : {}),
        ...(updates.currentLongitude !== undefined ? { currentLongitude: updates.currentLongitude } : {}),
        ...(updates.hasRefrigeration !== undefined ? { hasRefrigeration: Boolean(updates.hasRefrigeration) } : {}),
        ...(updates.makeModel !== undefined ? { makeModel: updates.makeModel?.trim() || null } : {}),
        ...(updates.registrationDocUrl !== undefined ? { registrationDocUrl: updates.registrationDocUrl?.trim() || null } : {}),
        ...(updates.inspectionExpiryDate !== undefined
          ? { inspectionExpiryDate: updates.inspectionExpiryDate ? new Date(updates.inspectionExpiryDate) : null }
          : {}),
      },
    });
  },

  /**
   * Retrieve all drivers belonging to a provider.
   */
  async getDrivers(providerId: string) {
    return prisma.transportDriver.findMany({
      where: { providerId },
      orderBy: { createdAt: 'desc' },
      include: {
        vehicle: { select: { id: true, plateNumber: true, category: true } },
        shipments: {
          where: { status: { in: ['SCHEDULED', 'PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } },
          select: { id: true, trackingNumber: true, status: true },
        },
      },
    });
  },

  /**
   * Register a commercial truck driver for the provider.
   */
  async addDriver(
    providerId: string,
    data: {
      fullName: string;
      phone: string;
      licenseNumber: string;
      licenseCategory: string;
      licenseDocUrl?: string;
      vehicleId?: string;
      userId?: string;
    }
  ) {
    if (!data.fullName?.trim() || !data.phone?.trim() || !data.licenseNumber?.trim() || !data.licenseCategory?.trim()) {
      throw new BusinessRuleError('Driver full name, phone, license number, and license category are required.', 'INVALID_DRIVER_INPUT', 'fullName', 400);
    }

    if (data.vehicleId) {
      const veh = await prisma.transportVehicle.findFirst({ where: { id: data.vehicleId, providerId } });
      if (!veh) {
        throw new BusinessRuleError('Selected vehicle does not belong to your fleet.', 'INVALID_VEHICLE', 'vehicleId', 400);
      }
    }

    return prisma.transportDriver.create({
      data: {
        providerId,
        fullName: data.fullName.trim(),
        phone: data.phone.trim(),
        licenseNumber: data.licenseNumber.trim().toUpperCase(),
        licenseCategory: data.licenseCategory.trim(),
        licenseDocUrl: data.licenseDocUrl?.trim() || null,
        vehicleId: data.vehicleId || null,
        userId: data.userId || null,
        isActive: true,
      },
      include: {
        vehicle: { select: { id: true, plateNumber: true, category: true } },
      },
    });
  },

  async updateDriver(
    driverId: string,
    providerId: string,
    updates: {
      fullName?: string;
      phone?: string;
      licenseNumber?: string;
      licenseCategory?: string;
      licenseDocUrl?: string;
      vehicleId?: string | null;
      isActive?: boolean;
    }
  ) {
    const existing = await prisma.transportDriver.findFirst({
      where: { id: driverId, providerId },
    });
    if (!existing) throw new NotFoundError('Driver');

    if (updates.vehicleId) {
      const veh = await prisma.transportVehicle.findFirst({ where: { id: updates.vehicleId, providerId } });
      if (!veh) {
        throw new BusinessRuleError('Selected vehicle does not belong to your fleet.', 'INVALID_VEHICLE', 'vehicleId', 400);
      }
    }

    return prisma.transportDriver.update({
      where: { id: driverId },
      data: {
        ...(updates.fullName !== undefined ? { fullName: updates.fullName.trim() } : {}),
        ...(updates.phone !== undefined ? { phone: updates.phone.trim() } : {}),
        ...(updates.licenseNumber !== undefined ? { licenseNumber: updates.licenseNumber.trim().toUpperCase() } : {}),
        ...(updates.licenseCategory !== undefined ? { licenseCategory: updates.licenseCategory.trim() } : {}),
        ...(updates.licenseDocUrl !== undefined ? { licenseDocUrl: updates.licenseDocUrl?.trim() || null } : {}),
        ...(updates.vehicleId !== undefined ? { vehicleId: updates.vehicleId || null } : {}),
        ...(updates.isActive !== undefined ? { isActive: Boolean(updates.isActive) } : {}),
      },
      include: {
        vehicle: { select: { id: true, plateNumber: true, category: true } },
      },
    });
  },

  /**
   * Provider earnings & separated transport settlement summary.
   */
  async getProviderEarnings(providerId: string) {
    const settlements = await prisma.transportSettlement.findMany({
      where: { providerId },
      include: {
        shipment: {
          select: {
            id: true,
            trackingNumber: true,
            originCityName: true,
            destinationCityName: true,
            status: true,
            totalCargoWeightKg: true,
            createdAt: true,
          },
        },
        order: {
          select: { id: true, status: true, paymentStatus: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const summary = settlements.reduce(
      (acc, s) => {
        const net = Number(s.netCarrierPayout);
        const gross = Number(s.transportAmount) + Number(s.loadingFeeAmount);
        acc.totalGrossFreight += gross;
        if (s.status === 'SETTLED') acc.settledPayout += net;
        else if (s.status === 'ELIGIBLE_FOR_PAYOUT') acc.eligibleForPayout += net;
        else if (s.status === 'ON_HOLD_DISPUTE') acc.onHoldDispute += net;
        else if (s.status === 'PENDING_DELIVERY') acc.pendingDelivery += net;
        return acc;
      },
      {
        totalGrossFreight: 0,
        settledPayout: 0,
        eligibleForPayout: 0,
        pendingDelivery: 0,
        onHoldDispute: 0,
      }
    );

    return { summary, settlements };
  },

  /**
   * Admin: List all transport providers with vehicle/driver counts and search/filter.
   */
  async adminListProviders(filters?: { status?: string; search?: string }) {
    const where: any = {};
    if (filters?.status && filters.status !== 'ALL') {
      where.verificationStatus = filters.status;
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { companyName: { contains: q, mode: 'insensitive' } },
        { contactPhone: { contains: q, mode: 'insensitive' } },
        { tinNumber: { contains: q, mode: 'insensitive' } },
        { businessLicenseNo: { contains: q, mode: 'insensitive' } },
      ];
    }

    return prisma.transportProviderProfile.findMany({
      where,
      include: {
        user: { select: { id: true, fullName: true, phone: true, email: true, onboardingStatus: true, isVerified: true } },
        vehicles: true,
        drivers: true,
        _count: { select: { shipments: true, vehicles: true, drivers: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  /**
   * Admin: List all fleet vehicles across providers.
   */
  async adminListVehicles(filters?: { verificationStatus?: string; category?: string }) {
    return prisma.transportVehicle.findMany({
      where: {
        ...(filters?.verificationStatus && filters.verificationStatus !== 'ALL'
          ? { verificationStatus: filters.verificationStatus as CarrierVerificationStatus }
          : {}),
        ...(filters?.category && filters.category !== 'ALL' ? { category: filters.category as any } : {}),
      },
      include: {
        provider: {
          select: { id: true, companyName: true, contactPhone: true, verificationStatus: true },
        },
        drivers: { select: { id: true, fullName: true, phone: true, licenseNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  /**
   * Admin: Verify, reject, or suspend a transport provider with transactional AuditLog + onboarding sync.
   */
  async adminVerifyProvider(
    providerId: string,
    status: CarrierVerificationStatus,
    note?: string,
    adminId?: string
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.transportProviderProfile.findUnique({ where: { id: providerId } });
      if (!existing) throw new NotFoundError('Transport provider');

      const updated = await tx.transportProviderProfile.update({
        where: { id: providerId },
        data: {
          verificationStatus: status,
          verificationNote: note ?? existing.verificationNote,
          isActive: status !== 'SUSPENDED' && status !== 'REJECTED',
        },
        include: { user: { select: { id: true, fullName: true, phone: true, email: true } } },
      });

      if (status === 'VERIFIED') {
        await tx.user.update({
          where: { id: existing.userId },
          data: { onboardingStatus: 'COMPLETED', isVerified: true },
        });
      } else if (status === 'REJECTED') {
        await tx.user.update({
          where: { id: existing.userId },
          data: { onboardingStatus: 'REJECTED' },
        });
      }

      const safeAdminId = sanitizeActorId(adminId);
      if (safeAdminId || adminId) {
        await tx.auditLog.create({
          data: {
            actorId: safeAdminId,
            action: status === 'VERIFIED' ? AuditAction.APPROVE : AuditAction.REJECT,
            entityType: 'TransportProviderProfile',
            entityId: providerId,
            previousValue: { verificationStatus: existing.verificationStatus },
            newValue: { verificationStatus: status, note: note || null },
            reason: note || `Transport provider verification set to ${status}`,
          },
        });
      }

      return updated;
    });
  },

  /**
   * Admin: Verify commercial truck safety and capacity documents with AuditLog.
   */
  async adminVerifyVehicle(
    vehicleId: string,
    status: CarrierVerificationStatus,
    adminId?: string,
    note?: string
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.transportVehicle.findUnique({ where: { id: vehicleId } });
      if (!existing) throw new NotFoundError('Transport vehicle');

      const updated = await tx.transportVehicle.update({
        where: { id: vehicleId },
        data: { verificationStatus: status },
      });

      const safeAdminId = sanitizeActorId(adminId);
      if (safeAdminId || adminId) {
        await tx.auditLog.create({
          data: {
            actorId: safeAdminId,
            action: status === 'VERIFIED' ? AuditAction.APPROVE : AuditAction.REJECT,
            entityType: 'TransportVehicle',
            entityId: vehicleId,
            previousValue: { verificationStatus: existing.verificationStatus },
            newValue: { verificationStatus: status },
            reason: note || `Transport vehicle ${existing.plateNumber} set to ${status}`,
          },
        });
      }

      return updated;
    });
  },
};

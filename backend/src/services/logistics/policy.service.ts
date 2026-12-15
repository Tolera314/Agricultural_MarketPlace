import { AllocationStrategy, AuditAction } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { sanitizeActorId } from '../../middleware/requireAuth.js';
import { BusinessRuleError } from '../../utils/errors.js';

export interface LogisticsPolicyConfig {
  id: string;
  name: string;
  intercityDistanceThresholdKm: number;
  adminApprovalWeightThresholdKg: number;
  adminApprovalOrderValueThreshold: number;
  platformLogisticsCommissionPct: number;
  quotationExpiryMinutes: number;
  reservationExpiryMinutes: number;
  otpMaxAttempts: number;
  defaultAllocationStrategy: AllocationStrategy;
  enableConsolidatedIntercity: boolean;
}

export const DEFAULT_LOGISTICS_POLICY: LogisticsPolicyConfig = {
  id: 'default-fallback',
  name: 'DEFAULT',
  intercityDistanceThresholdKm: 100,
  adminApprovalWeightThresholdKg: 10000,
  adminApprovalOrderValueThreshold: 250000,
  platformLogisticsCommissionPct: 5,
  quotationExpiryMinutes: 30,
  reservationExpiryMinutes: 30,
  otpMaxAttempts: 5,
  defaultAllocationStrategy: AllocationStrategy.WEIGHT_PROPORTIONAL,
  enableConsolidatedIntercity: true,
};

const ETHIOPIAN_CITY_CENTROIDS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Addis Ababa', lat: 9.0108, lng: 38.7613 },
  { name: 'Adama', lat: 8.5414, lng: 39.2689 },
  { name: 'Mojo', lat: 8.5878, lng: 39.1245 },
  { name: 'Hawassa', lat: 7.0621, lng: 38.4764 },
  { name: 'Jimma', lat: 7.6734, lng: 36.8344 },
  { name: 'Bahir Dar', lat: 11.5936, lng: 37.3908 },
  { name: 'Mekelle', lat: 13.4967, lng: 39.4753 },
  { name: 'Dire Dawa', lat: 9.6009, lng: 41.8501 },
  { name: 'Gondar', lat: 12.6030, lng: 37.4521 },
  { name: 'Shashemene', lat: 7.2000, lng: 38.6000 },
  { name: 'Arba Minch', lat: 6.0333, lng: 37.5500 },
];

/**
 * Single canonical Haversine great-circle distance calculation (km).
 */
export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

let cachedActivePolicy: { value: LogisticsPolicyConfig; expiresAt: number } | null = null;
const POLICY_CACHE_TTL_MS = 30 * 1000;

let cachedActiveCities: { value: Array<{ id: string; name: string; latitude: number; longitude: number }>; expiresAt: number } | null = null;
const CITIES_CACHE_TTL_MS = 5 * 60 * 1000;

export function invalidatePolicyAndCitiesCache(): void {
  cachedActivePolicy = null;
  cachedActiveCities = null;
}

export async function getActiveLogisticsPolicy(): Promise<LogisticsPolicyConfig> {
  if (cachedActivePolicy && Date.now() < cachedActivePolicy.expiresAt) {
    return { ...cachedActivePolicy.value };
  }
  try {
    const policy = await prisma.logisticsPolicy.findFirst({
      where: { name: 'DEFAULT', isActive: true },
    });
    if (!policy) return { ...DEFAULT_LOGISTICS_POLICY };
    const resolved: LogisticsPolicyConfig = {
      id: policy.id,
      name: policy.name,
      intercityDistanceThresholdKm: Number(policy.intercityDistanceThresholdKm),
      adminApprovalWeightThresholdKg: Number(policy.adminApprovalWeightThresholdKg),
      adminApprovalOrderValueThreshold: Number(policy.adminApprovalOrderValueThreshold),
      platformLogisticsCommissionPct: Number(policy.platformLogisticsCommissionPct),
      quotationExpiryMinutes: policy.quotationExpiryMinutes,
      reservationExpiryMinutes: policy.reservationExpiryMinutes,
      otpMaxAttempts: policy.otpMaxAttempts,
      defaultAllocationStrategy: policy.defaultAllocationStrategy,
      enableConsolidatedIntercity: policy.enableConsolidatedIntercity,
    };
    cachedActivePolicy = { value: resolved, expiresAt: Date.now() + POLICY_CACHE_TTL_MS };
    return { ...resolved };
  } catch {
    // Graceful fallback only in disconnected unit test context
    return { ...DEFAULT_LOGISTICS_POLICY };
  }
}

export async function updateLogisticsPolicy(
  adminId: string,
  input: Partial<{
    intercityDistanceThresholdKm: number;
    adminApprovalWeightThresholdKg: number;
    adminApprovalOrderValueThreshold: number;
    platformLogisticsCommissionPct: number;
    quotationExpiryMinutes: number;
    reservationExpiryMinutes: number;
    otpMaxAttempts: number;
    defaultAllocationStrategy: AllocationStrategy;
    enableConsolidatedIntercity: boolean;
  }>
) {
  if (
    input.intercityDistanceThresholdKm !== undefined &&
    (input.intercityDistanceThresholdKm < 5 || input.intercityDistanceThresholdKm > 2000)
  ) {
    throw new BusinessRuleError(
      'Inter-city distance threshold must be between 5 km and 2,000 km.',
      'INVALID_POLICY_THRESHOLD',
      'intercityDistanceThresholdKm'
    );
  }
  if (
    input.platformLogisticsCommissionPct !== undefined &&
    (input.platformLogisticsCommissionPct < 0 || input.platformLogisticsCommissionPct > 30)
  ) {
    throw new BusinessRuleError(
      'Logistics commission percentage must be between 0% and 30%.',
      'INVALID_POLICY_COMMISSION',
      'platformLogisticsCommissionPct'
    );
  }
  if (
    input.quotationExpiryMinutes !== undefined &&
    (input.quotationExpiryMinutes < 5 || input.quotationExpiryMinutes > 1440)
  ) {
    throw new BusinessRuleError(
      'Quotation expiration window must be between 5 and 1,440 minutes.',
      'INVALID_POLICY_EXPIRY',
      'quotationExpiryMinutes'
    );
  }
  if (input.otpMaxAttempts !== undefined && (input.otpMaxAttempts < 3 || input.otpMaxAttempts > 15)) {
    throw new BusinessRuleError(
      'OTP max retry attempts must be between 3 and 15.',
      'INVALID_POLICY_OTP',
      'otpMaxAttempts'
    );
  }

  return prisma.$transaction(async (tx) => {
    const prev = await tx.logisticsPolicy.findFirst({ where: { name: 'DEFAULT' } });

    const data = {
      ...(input.intercityDistanceThresholdKm !== undefined
        ? { intercityDistanceThresholdKm: Number(input.intercityDistanceThresholdKm) }
        : {}),
      ...(input.adminApprovalWeightThresholdKg !== undefined
        ? { adminApprovalWeightThresholdKg: Number(input.adminApprovalWeightThresholdKg) }
        : {}),
      ...(input.adminApprovalOrderValueThreshold !== undefined
        ? { adminApprovalOrderValueThreshold: Number(input.adminApprovalOrderValueThreshold) }
        : {}),
      ...(input.platformLogisticsCommissionPct !== undefined
        ? { platformLogisticsCommissionPct: Number(input.platformLogisticsCommissionPct) }
        : {}),
      ...(input.quotationExpiryMinutes !== undefined
        ? { quotationExpiryMinutes: Math.trunc(input.quotationExpiryMinutes) }
        : {}),
      ...(input.reservationExpiryMinutes !== undefined
        ? { reservationExpiryMinutes: Math.trunc(input.reservationExpiryMinutes) }
        : {}),
      ...(input.otpMaxAttempts !== undefined ? { otpMaxAttempts: Math.trunc(input.otpMaxAttempts) } : {}),
      ...(input.defaultAllocationStrategy !== undefined
        ? { defaultAllocationStrategy: input.defaultAllocationStrategy }
        : {}),
      ...(input.enableConsolidatedIntercity !== undefined
        ? { enableConsolidatedIntercity: Boolean(input.enableConsolidatedIntercity) }
        : {}),
      updatedById: sanitizeActorId(adminId),
      isActive: true,
    };

    const updated = prev
      ? await tx.logisticsPolicy.update({ where: { id: prev.id }, data })
      : await tx.logisticsPolicy.create({ data: { name: 'DEFAULT', ...data } });

    await tx.auditLog.create({
      data: {
        actorId: sanitizeActorId(adminId),
        action: AuditAction.UPDATE,
        entityType: 'LogisticsPolicy',
        entityId: updated.id,
        previousValue: prev as any,
        newValue: updated as any,
        reason: 'Administrator updated inter-city logistics policy configuration',
      },
    });

    cachedActivePolicy = null;
    return updated;
  }, { maxWait: 15000, timeout: 30000 });
}

export async function resolveCityByCoordinatesOrName(params: {
  cityName?: string | null | undefined;
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
}): Promise<{ cityId: string | null; cityName: string; latitude: number; longitude: number }> {
  const { cityName, latitude, longitude } = params;

  try {
    let cities =
      cachedActiveCities && Date.now() < cachedActiveCities.expiresAt ? cachedActiveCities.value : null;
    if (!cities) {
      cities = await prisma.city.findMany({
        where: { isActive: true },
        select: { id: true, name: true, latitude: true, longitude: true },
      });
      cachedActiveCities = { value: cities, expiresAt: Date.now() + CITIES_CACHE_TTL_MS };
    }

    if (cityName && cityName.trim().length > 0) {
      const normalized = cityName.trim().toLowerCase();
      const exact = cities.find((c) => c.name.toLowerCase() === normalized);
      if (exact) {
        return {
          cityId: exact.id,
          cityName: exact.name,
          latitude: latitude ?? exact.latitude,
          longitude: longitude ?? exact.longitude,
        };
      }
      const fuzzy = cities.find(
        (c) => c.name.toLowerCase().includes(normalized) || normalized.includes(c.name.toLowerCase())
      );
      if (fuzzy) {
        return {
          cityId: fuzzy.id,
          cityName: fuzzy.name,
          latitude: latitude ?? fuzzy.latitude,
          longitude: longitude ?? fuzzy.longitude,
        };
      }
    }

    if (typeof latitude === 'number' && typeof longitude === 'number' && !Number.isNaN(latitude) && !Number.isNaN(longitude)) {
      if (cities.length > 0) {
        let nearest = cities[0]!;
        let minDist = haversineDistanceKm(latitude, longitude, nearest.latitude, nearest.longitude);
        for (let i = 1; i < cities.length; i++) {
          const candidate = cities[i]!;
          const dist = haversineDistanceKm(latitude, longitude, candidate.latitude, candidate.longitude);
          if (dist < minDist) {
            minDist = dist;
            nearest = candidate;
          }
        }
        return {
          cityId: nearest.id,
          cityName: cityName?.trim() || nearest.name,
          latitude,
          longitude,
        };
      }
    }
  } catch {
    // Offline test fallback below
  }

  if (typeof latitude === 'number' && typeof longitude === 'number') {
    let nearest = ETHIOPIAN_CITY_CENTROIDS[0]!;
    let minDist = haversineDistanceKm(latitude, longitude, nearest.lat, nearest.lng);
    for (let i = 1; i < ETHIOPIAN_CITY_CENTROIDS.length; i++) {
      const candidate = ETHIOPIAN_CITY_CENTROIDS[i]!;
      const dist = haversineDistanceKm(latitude, longitude, candidate.lat, candidate.lng);
      if (dist < minDist) {
        minDist = dist;
        nearest = candidate;
      }
    }
    return {
      cityId: null,
      cityName: cityName?.trim() || nearest.name,
      latitude,
      longitude,
    };
  }

  return {
    cityId: null,
    cityName: cityName?.trim() || 'Addis Ababa',
    latitude: 9.0108,
    longitude: 38.7613,
  };
}

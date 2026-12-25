import crypto from 'crypto';
import { AuditAction } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { BusinessRuleError, NotFoundError } from '../../utils/errors.js';
import { getActiveLogisticsPolicy } from './policy.service.js';
import { getJwtSecret, sanitizeActorId } from '../../middleware/requireAuth.js';
function getSigningSecret() {
    const explicit = process.env.QUOTATION_SIGNING_SECRET?.trim();
    if (explicit && explicit.length >= 16)
        return explicit;
    return getJwtSecret();
}
/** Fallback default tariffs (aligned with initial V1 seed) used only when DB is unreachable in offline unit tests */
const DEFAULT_RATE_MATRIX = {
    LIGHT_PICKUP_1T: {
        baseFee: 600,
        perKm: 28,
        perKg: 1.5,
        perM3: 90,
        extraStop: 250,
        loadingFee: 200,
        coldMultiplier: 1.0,
    },
    MEDIUM_TRUCK_ISUZU_5T: {
        baseFee: 1400,
        perKm: 42,
        perKg: 1.2,
        perM3: 110,
        extraStop: 450,
        loadingFee: 500,
        coldMultiplier: 1.0,
    },
    HEAVY_TRUCK_15T: {
        baseFee: 2800,
        perKm: 65,
        perKg: 0.9,
        perM3: 140,
        extraStop: 750,
        loadingFee: 900,
        coldMultiplier: 1.0,
    },
    HEAVY_TRUCK_30T: {
        baseFee: 4500,
        perKm: 88,
        perKg: 0.75,
        perM3: 160,
        extraStop: 1200,
        loadingFee: 1500,
        coldMultiplier: 1.0,
    },
    REEFER_VAN_COLD_CHAIN: {
        baseFee: 1200,
        perKm: 45,
        perKg: 2.2,
        perM3: 150,
        extraStop: 400,
        loadingFee: 350,
        coldMultiplier: 1.25,
    },
    REEFER_TRUCK_COLD_CHAIN: {
        baseFee: 3200,
        perKm: 78,
        perKg: 1.6,
        perM3: 180,
        extraStop: 900,
        loadingFee: 1000,
        coldMultiplier: 1.3,
    },
};
/**
 * Generate a cryptographically signed quotation token to prevent client-side freight tampering.
 */
export function signQuotationToken(payload) {
    const rv = payload.rateVersionId || 'default';
    const data = `${payload.originCity}|${payload.destCity}|${payload.totalCost.toFixed(2)}|${payload.expiresAt}|${rv}`;
    const hmac = crypto.createHmac('sha256', getSigningSecret());
    hmac.update(data);
    const sig = hmac.digest('hex').substring(0, 32);
    return `${Buffer.from(data).toString('base64url')}.${sig}`;
}
/**
 * Timing-safe verification of quotation token integrity and expiration.
 */
export function verifyQuotationToken(token) {
    try {
        const parts = token.split('.');
        if (parts.length !== 2)
            return { isValid: false, isExpired: true };
        const [encodedData, signature] = parts;
        if (!encodedData || !signature)
            return { isValid: false, isExpired: true };
        const data = Buffer.from(encodedData, 'base64url').toString('utf8');
        const segments = data.split('|');
        if (segments.length < 4)
            return { isValid: false, isExpired: true };
        const [originCity, destCity, costStr, expiresAtStr, rateVersionId] = segments;
        if (!originCity || !destCity || !costStr || !expiresAtStr)
            return { isValid: false, isExpired: true };
        const hmac = crypto.createHmac('sha256', getSigningSecret());
        hmac.update(data);
        const fullHex = hmac.digest('hex');
        // Accept 16-char legacy token length or 32-char current length safely via constant-time compare
        const expectedSig = fullHex.substring(0, signature.length);
        const a = Buffer.from(signature, 'utf8');
        const b = Buffer.from(expectedSig, 'utf8');
        if (a.length !== b.length || (signature.length !== 16 && signature.length !== 32)) {
            return { isValid: false, isExpired: true };
        }
        if (!crypto.timingSafeEqual(a, b)) {
            return { isValid: false, isExpired: true };
        }
        const expiresAt = new Date(expiresAtStr);
        if (Number.isNaN(expiresAt.getTime())) {
            return { isValid: false, isExpired: true };
        }
        const isExpired = Date.now() > expiresAt.getTime();
        return {
            isValid: true,
            isExpired,
            originCity,
            destCity,
            totalCost: parseFloat(costStr),
            expiresAt: expiresAtStr,
            ...(rateVersionId && rateVersionId !== 'default' ? { rateVersionId } : {}),
        };
    }
    catch {
        return { isValid: false, isExpired: true };
    }
}
/**
 * Active V1: Fixed-Price Transportation Pricing Strategy.
 * Resolves exact corridor rates first, then distance band default rules,
 * computes deterministic charges using active LogisticsPolicy commission and expiration windows.
 */
export class FixedPriceTransportStrategy {
    async calculateQuotation(ctx) {
        const { originCity, destinationCity, originCityId, destinationCityId, distanceKm, vehicleCategory, totalWeightKg, totalVolumeM3 = 0, pickupCount = 1, handlingRequirement = 'STANDARD_DRY', needLoadingAssistance = true, productSubtotal, } = ctx;
        const policy = await getActiveLogisticsPolicy();
        const now = new Date();
        let basePickupFee;
        let ratePerKm;
        let ratePerKg;
        let ratePerM3;
        let extraStopFee;
        let loadingUnloadingFee;
        let coldMultiplier;
        let policyVersion = 'V1-FIXED-DEFAULT';
        let rateVersionId;
        try {
            const candidates = await prisma.transportRate.findMany({
                where: {
                    vehicleCategory: vehicleCategory,
                    isActive: true,
                    effectiveFrom: { lte: now },
                    OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
                    minDistanceKm: { lte: distanceKm },
                },
                include: {
                    versions: {
                        orderBy: { version: 'desc' },
                        take: 1,
                        select: { id: true, version: true },
                    },
                },
                orderBy: [{ version: 'desc' }, { updatedAt: 'desc' }],
            });
            const matchingDistance = candidates.filter((r) => r.maxDistanceKm === null || distanceKm <= r.maxDistanceKm);
            const normOrigin = originCity.trim().toLowerCase();
            const normDest = destinationCity.trim().toLowerCase();
            // Priority 1: Specific corridor match (origin -> destination)
            let selected = matchingDistance.find((r) => {
                const idMatch = originCityId &&
                    destinationCityId &&
                    r.originCityId === originCityId &&
                    r.destinationCityId === destinationCityId;
                const nameMatch = r.originCityName &&
                    r.destinationCityName &&
                    r.originCityName.trim().toLowerCase() === normOrigin &&
                    r.destinationCityName.trim().toLowerCase() === normDest;
                return idMatch || nameMatch;
            });
            // Priority 2: Origin-specific wildcard destination
            if (!selected) {
                selected = matchingDistance.find((r) => !r.destinationCityId &&
                    !r.destinationCityName &&
                    ((originCityId && r.originCityId === originCityId) ||
                        (r.originCityName && r.originCityName.trim().toLowerCase() === normOrigin)));
            }
            // Priority 3: National default tariff for vehicle category & distance band
            if (!selected) {
                selected = matchingDistance.find((r) => !r.originCityId && !r.destinationCityId && !r.originCityName && !r.destinationCityName);
            }
            if (selected) {
                basePickupFee = Number(selected.basePickupFee);
                ratePerKm = Number(selected.ratePerKm);
                ratePerKg = Number(selected.ratePerKg);
                ratePerM3 = Number(selected.ratePerM3);
                extraStopFee = Number(selected.additionalPickupFee);
                loadingUnloadingFee = Number(selected.loadingUnloadingFee);
                coldMultiplier = selected.coldChainMultiplier || 1.0;
                policyVersion = `${selected.pricingPolicyVersion}-R${selected.version}`;
                rateVersionId = selected.versions?.[0]?.id || selected.id;
            }
            else {
                const fallback = DEFAULT_RATE_MATRIX[vehicleCategory];
                basePickupFee = fallback.baseFee;
                ratePerKm = fallback.perKm;
                ratePerKg = fallback.perKg;
                ratePerM3 = fallback.perM3;
                extraStopFee = fallback.extraStop;
                loadingUnloadingFee = fallback.loadingFee;
                coldMultiplier = fallback.coldMultiplier;
            }
        }
        catch {
            const fallback = DEFAULT_RATE_MATRIX[vehicleCategory];
            basePickupFee = fallback.baseFee;
            ratePerKm = fallback.perKm;
            ratePerKg = fallback.perKg;
            ratePerM3 = fallback.perM3;
            extraStopFee = fallback.extraStop;
            loadingUnloadingFee = fallback.loadingFee;
            coldMultiplier = fallback.coldMultiplier;
        }
        const distanceCharge = Number((distanceKm * ratePerKm).toFixed(2));
        const weightCharge = Number((totalWeightKg * ratePerKg).toFixed(2));
        const volumeCharge = Number((totalVolumeM3 * ratePerM3).toFixed(2));
        const multiStopSurcharge = pickupCount > 1 ? Number(((pickupCount - 1) * extraStopFee).toFixed(2)) : 0;
        const handlingSurcharge = needLoadingAssistance ? loadingUnloadingFee : 0;
        let subtotal = Number((basePickupFee +
            distanceCharge +
            weightCharge +
            volumeCharge +
            multiStopSurcharge +
            handlingSurcharge).toFixed(2));
        if (handlingRequirement === 'COLD_CHAIN_REFRIGERATED' && coldMultiplier > 1) {
            subtotal = Number((subtotal * coldMultiplier).toFixed(2));
        }
        const commissionRate = (policy.platformLogisticsCommissionPct ?? 5) / 100;
        const platformLogisticsCommission = Number((subtotal * commissionRate).toFixed(2));
        const totalPayableTransportCost = Number((subtotal + platformLogisticsCommission).toFixed(2));
        const expiryMinutes = policy.quotationExpiryMinutes || 30;
        const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000).toISOString();
        const quotationToken = signQuotationToken({
            originCity,
            destCity: destinationCity,
            totalCost: totalPayableTransportCost,
            expiresAt,
            rateVersionId,
        });
        return {
            ...(rateVersionId ? { rateVersionId } : {}),
            originCity,
            destinationCity,
            distanceKm,
            vehicleCategory,
            basePickupFee,
            distanceCharge,
            weightCharge,
            volumeCharge,
            multiStopSurcharge,
            handlingSurcharge,
            subtotalTransport: subtotal,
            platformLogisticsCommission,
            totalPayableTransportCost,
            ...(productSubtotal !== undefined
                ? {
                    productSubtotal: Number(productSubtotal.toFixed(2)),
                    finalPayableAmount: Number((productSubtotal + totalPayableTransportCost).toFixed(2)),
                }
                : {}),
            pricingPolicyVersion: policyVersion,
            expiresAt,
            quotationToken,
        };
    }
}
/**
 * V2 Competitive Bidding Transport Strategy (Isolated architectural stub for V2 release).
 * Inactive in V1: throws if invoked so V1 remains strictly admin fixed-price governed.
 */
export class CompetitiveBiddingTransportStrategy {
    async calculateQuotation(_ctx) {
        throw new BusinessRuleError('Competitive transport quotations are reserved for Release V2. Release V1 uses Fixed-Price Transportation only.', 'V2_BIDDING_NOT_ACTIVE', 'pricingStrategy', 400);
    }
}
const activeStrategy = new FixedPriceTransportStrategy();
export async function calculateTransportQuotation(ctx) {
    return activeStrategy.calculateQuotation(ctx);
}
/**
 * Validates that a new or updated TransportRate distance range does not overlap
 * an existing active rate for the exact same corridor + vehicle category.
 */
async function ensureNoOverlappingRateRule(params) {
    const existing = await prisma.transportRate.findMany({
        where: {
            ...(params.excludeRateId ? { id: { not: params.excludeRateId } } : {}),
            vehicleCategory: params.vehicleCategory,
            isActive: true,
        },
    });
    const norm = (s) => (s || '').trim().toLowerCase();
    const minA = params.minDistanceKm;
    const maxA = params.maxDistanceKm ?? Number.POSITIVE_INFINITY;
    for (const r of existing) {
        const sameCorridor = (r.originCityId || null) === (params.originCityId || null) &&
            (r.destinationCityId || null) === (params.destinationCityId || null) &&
            norm(r.originCityName) === norm(params.originCityName) &&
            norm(r.destinationCityName) === norm(params.destinationCityName);
        if (!sameCorridor)
            continue;
        const minB = r.minDistanceKm;
        const maxB = r.maxDistanceKm ?? Number.POSITIVE_INFINITY;
        if (minA <= maxB && minB <= maxA) {
            throw new BusinessRuleError(`Distance band (${minA}–${params.maxDistanceKm ?? '∞'} km) overlaps active rule "${r.name}" (${minB}–${r.maxDistanceKm ?? '∞'} km). Deactivate the existing rule or adjust boundaries.`, 'OVERLAPPING_RATE_RULE', 'minDistanceKm', 409);
        }
    }
}
export const rateGovernanceService = {
    async createRate(adminId, input) {
        const minDistanceKm = Number(input.minDistanceKm ?? 0);
        const maxDistanceKm = input.maxDistanceKm !== undefined && input.maxDistanceKm !== null && String(input.maxDistanceKm) !== ''
            ? Number(input.maxDistanceKm)
            : null;
        if (maxDistanceKm !== null && maxDistanceKm < minDistanceKm) {
            throw new BusinessRuleError('maxDistanceKm cannot be less than minDistanceKm.', 'INVALID_DISTANCE_BAND', 'maxDistanceKm');
        }
        if (input.basePickupFee < 0 || input.ratePerKm < 0 || (input.ratePerKg ?? 0) < 0) {
            throw new BusinessRuleError('Transportation tariff rates cannot be negative.', 'NEGATIVE_RATE_VALUE', 'basePickupFee');
        }
        if (input.isActive !== false) {
            await ensureNoOverlappingRateRule({
                vehicleCategory: input.vehicleCategory,
                originCityId: input.originCityId,
                destinationCityId: input.destinationCityId,
                originCityName: input.originCityName,
                destinationCityName: input.destinationCityName,
                minDistanceKm,
                maxDistanceKm,
            });
        }
        return prisma.$transaction(async (tx) => {
            const created = await tx.transportRate.create({
                data: {
                    name: input.name.trim(),
                    description: input.description?.trim() || null,
                    originCityId: input.originCityId || null,
                    destinationCityId: input.destinationCityId || null,
                    originCityName: input.originCityName?.trim() || null,
                    destinationCityName: input.destinationCityName?.trim() || null,
                    minDistanceKm,
                    maxDistanceKm,
                    vehicleCategory: input.vehicleCategory,
                    basePickupFee: Number(input.basePickupFee),
                    ratePerKm: Number(input.ratePerKm),
                    ratePerKg: Number(input.ratePerKg ?? 0),
                    ratePerM3: Number(input.ratePerM3 ?? 0),
                    additionalPickupFee: Number(input.additionalPickupFee ?? 100),
                    loadingUnloadingFee: Number(input.loadingUnloadingFee ?? 150),
                    coldChainMultiplier: Number(input.coldChainMultiplier ?? 1.0),
                    pricingPolicyVersion: 'V1-FIXED',
                    effectiveFrom: input.effectiveFrom ? new Date(input.effectiveFrom) : new Date(),
                    effectiveTo: input.effectiveTo ? new Date(input.effectiveTo) : null,
                    isActive: input.isActive !== false,
                    version: 1,
                },
            });
            const safeAdminId = sanitizeActorId(adminId);
            await tx.transportRateVersion.create({
                data: {
                    rateId: created.id,
                    version: 1,
                    snapshot: created,
                    changedById: safeAdminId,
                    changeReason: input.changeReason || 'Initial transport rate creation',
                },
            });
            await tx.auditLog.create({
                data: {
                    actorId: safeAdminId,
                    action: AuditAction.CREATE,
                    entityType: 'TransportRate',
                    entityId: created.id,
                    newValue: created,
                    reason: input.changeReason || 'Administrator created fixed transport rate rule',
                },
            });
            return created;
        }, { maxWait: 15000, timeout: 30000 });
    },
    async updateRate(adminId, rateId, input) {
        const existing = await prisma.transportRate.findUnique({ where: { id: rateId } });
        if (!existing)
            throw new NotFoundError('TransportRate');
        const nextCategory = (input.vehicleCategory ?? existing.vehicleCategory);
        const nextMin = input.minDistanceKm !== undefined ? Number(input.minDistanceKm) : existing.minDistanceKm;
        const nextMax = input.maxDistanceKm !== undefined
            ? input.maxDistanceKm === null || String(input.maxDistanceKm) === ''
                ? null
                : Number(input.maxDistanceKm)
            : existing.maxDistanceKm;
        if (nextMax !== null && nextMax < nextMin) {
            throw new BusinessRuleError('maxDistanceKm cannot be less than minDistanceKm.', 'INVALID_DISTANCE_BAND', 'maxDistanceKm');
        }
        const willBeActive = input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive;
        if (willBeActive) {
            await ensureNoOverlappingRateRule({
                excludeRateId: rateId,
                vehicleCategory: nextCategory,
                originCityId: input.originCityId !== undefined ? input.originCityId : existing.originCityId,
                destinationCityId: input.destinationCityId !== undefined ? input.destinationCityId : existing.destinationCityId,
                originCityName: input.originCityName !== undefined ? input.originCityName : existing.originCityName,
                destinationCityName: input.destinationCityName !== undefined ? input.destinationCityName : existing.destinationCityName,
                minDistanceKm: nextMin,
                maxDistanceKm: nextMax,
            });
        }
        return prisma.$transaction(async (tx) => {
            const nextVersion = existing.version + 1;
            const updated = await tx.transportRate.update({
                where: { id: rateId },
                data: {
                    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
                    ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
                    ...(input.originCityId !== undefined ? { originCityId: input.originCityId || null } : {}),
                    ...(input.destinationCityId !== undefined ? { destinationCityId: input.destinationCityId || null } : {}),
                    ...(input.originCityName !== undefined ? { originCityName: input.originCityName?.trim() || null } : {}),
                    ...(input.destinationCityName !== undefined ? { destinationCityName: input.destinationCityName?.trim() || null } : {}),
                    minDistanceKm: nextMin,
                    maxDistanceKm: nextMax,
                    vehicleCategory: nextCategory,
                    ...(input.basePickupFee !== undefined ? { basePickupFee: Number(input.basePickupFee) } : {}),
                    ...(input.ratePerKm !== undefined ? { ratePerKm: Number(input.ratePerKm) } : {}),
                    ...(input.ratePerKg !== undefined ? { ratePerKg: Number(input.ratePerKg) } : {}),
                    ...(input.ratePerM3 !== undefined ? { ratePerM3: Number(input.ratePerM3) } : {}),
                    ...(input.additionalPickupFee !== undefined ? { additionalPickupFee: Number(input.additionalPickupFee) } : {}),
                    ...(input.loadingUnloadingFee !== undefined ? { loadingUnloadingFee: Number(input.loadingUnloadingFee) } : {}),
                    ...(input.coldChainMultiplier !== undefined ? { coldChainMultiplier: Number(input.coldChainMultiplier) } : {}),
                    ...(input.effectiveFrom !== undefined ? { effectiveFrom: new Date(input.effectiveFrom) } : {}),
                    ...(input.effectiveTo !== undefined ? { effectiveTo: input.effectiveTo ? new Date(input.effectiveTo) : null } : {}),
                    ...(input.isActive !== undefined ? { isActive: Boolean(input.isActive) } : {}),
                    version: nextVersion,
                },
            });
            const safeAdminId = sanitizeActorId(adminId);
            await tx.transportRateVersion.create({
                data: {
                    rateId: updated.id,
                    version: nextVersion,
                    snapshot: updated,
                    changedById: safeAdminId,
                    changeReason: input.changeReason || 'Administrator updated transport rate tariff',
                },
            });
            await tx.auditLog.create({
                data: {
                    actorId: safeAdminId,
                    action: AuditAction.PRICE_CHANGE,
                    entityType: 'TransportRate',
                    entityId: updated.id,
                    previousValue: existing,
                    newValue: updated,
                    reason: input.changeReason || 'Administrator modified inter-city freight rate',
                },
            });
            return updated;
        }, { maxWait: 15000, timeout: 30000 });
    },
    async listRatesWithVersions(includeInactive = true) {
        return prisma.transportRate.findMany({
            ...(includeInactive ? {} : { where: { isActive: true } }),
            include: {
                versions: {
                    orderBy: { version: 'desc' },
                    take: 5,
                },
            },
            orderBy: [{ isActive: 'desc' }, { vehicleCategory: 'asc' }, { updatedAt: 'desc' }],
        });
    },
};
//# sourceMappingURL=pricing.service.js.map
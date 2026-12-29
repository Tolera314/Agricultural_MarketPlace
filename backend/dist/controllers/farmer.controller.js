import crypto from 'crypto';
import { CargoHandlingRequirement, QualityGrade, RatingTargetRole } from '@prisma/client';
import prisma from '../config/prisma.js';
import { getPlatformSettings } from '../services/governance.service.js';
import { NotificationService } from '../services/notification.service.js';
import { validateFileBuffer, uploadToCloudinary, deleteFromCloudinary, extractCloudinaryPublicId, resolveRealMediaUrl, } from '../services/cloudinary.service.js';
import { assertValidCoordinatePair } from '../services/geospatial.service.js';
import { locationService, ACTIVE_DELIVERY_JOB_STATUSES } from '../services/location.service.js';
import { RatingService } from '../services/rating.service.js';
import { normalizeEthiopianPhone } from '../services/auth.service.js';
import { FinancialLedgerService } from '../services/financial-ledger.service.js';
import { syncParentOrderStatus } from '../services/order-hierarchy.service.js';
const VALID_QUALITY_GRADES = new Set(Object.values(QualityGrade));
const VALID_HANDLING_REQS = new Set(Object.values(CargoHandlingRequirement));
function validateListingTextAndEnums(params) {
    let cleanName;
    if (params.name !== undefined || params.requireName) {
        if (typeof params.name !== 'string' || params.name.trim().length < 2 || params.name.trim().length > 140) {
            return {
                error: { field: 'name', message: 'Product name must be between 2 and 140 characters.' },
            };
        }
        cleanName = params.name.trim();
    }
    let cleanDescription;
    if (params.description !== undefined) {
        if (params.description === null) {
            cleanDescription = null;
        }
        else if (typeof params.description !== 'string' || params.description.trim().length > 2000) {
            return {
                error: { field: 'description', message: 'Description must be text under 2000 characters.' },
            };
        }
        else {
            cleanDescription = params.description.trim() || null;
        }
    }
    let cleanUnit;
    if (params.unit !== undefined) {
        if (typeof params.unit !== 'string' || params.unit.trim().length < 1 || params.unit.trim().length > 24) {
            return {
                error: { field: 'unit', message: 'Unit must be between 1 and 24 characters.' },
            };
        }
        cleanUnit = params.unit.trim();
    }
    let cleanQualityGrade;
    if (params.qualityGrade !== undefined) {
        const normalizedGrade = String(params.qualityGrade).trim().toUpperCase();
        if (!VALID_QUALITY_GRADES.has(normalizedGrade)) {
            return {
                error: {
                    field: 'qualityGrade',
                    message: `Invalid qualityGrade. Allowed: ${Array.from(VALID_QUALITY_GRADES).join(', ')}`,
                },
            };
        }
        cleanQualityGrade = normalizedGrade;
    }
    let cleanHandlingRequirement;
    if (params.handlingRequirement !== undefined) {
        const normalizedReq = String(params.handlingRequirement).trim().toUpperCase();
        if (!VALID_HANDLING_REQS.has(normalizedReq)) {
            return {
                error: {
                    field: 'handlingRequirement',
                    message: `Invalid handlingRequirement. Allowed: ${Array.from(VALID_HANDLING_REQS).join(', ')}`,
                },
            };
        }
        cleanHandlingRequirement = normalizedReq;
    }
    return {
        ...(cleanName !== undefined ? { cleanName } : {}),
        ...(cleanDescription !== undefined ? { cleanDescription } : {}),
        ...(cleanUnit !== undefined ? { cleanUnit } : {}),
        ...(cleanQualityGrade !== undefined ? { cleanQualityGrade } : {}),
        ...(cleanHandlingRequirement !== undefined ? { cleanHandlingRequirement } : {}),
    };
}
/**
 * GET /api/farmer/dashboard
 * Retrieves the authenticated farmer's summary metrics and profile status.
 */
export async function getFarmerDashboard(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const user = await prisma.user.findUnique({
            where: { id: farmerId },
            include: {
                farmerProfile: true,
            },
        });
        if (!user || !user.farmerProfile) {
            return res.status(404).json({
                success: false,
                error: { message: 'Farmer profile not found.' },
            });
        }
        const profile = user.farmerProfile;
        const isVerified = profile.verificationStatus === 'VERIFIED';
        const [totalProducts, activeProducts, totalOrders, pendingOrders, settledOrderItems, ratingSummary] = await Promise.all([
            prisma.productListing.count({
                where: { farmerId },
            }),
            prisma.productListing.count({
                where: { farmerId, status: 'ACTIVE' },
            }),
            prisma.orderItem.count({
                where: {
                    listing: {
                        farmerId,
                    },
                },
            }),
            prisma.orderItem.count({
                where: {
                    listing: {
                        farmerId,
                    },
                    order: {
                        status: {
                            in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'PENDING_APPROVAL', 'APPROVED'],
                        },
                    },
                },
            }),
            prisma.orderItem.aggregate({
                where: {
                    listing: { farmerId },
                    order: { status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'] } },
                },
                _sum: { subtotal: true },
            }),
            RatingService.getRatingSummary(farmerId, RatingTargetRole.FARMER),
        ]);
        const totalRevenue = Number(settledOrderItems._sum?.subtotal || 0);
        return res.json({
            success: true,
            data: {
                farmer: {
                    id: user.id,
                    fullName: user.fullName,
                    email: user.email,
                    phone: user.phone,
                },
                profile: {
                    farmName: profile.farmName,
                    farmDescription: profile.farmDescription,
                    farmSizeHectares: profile.farmSizeHectares,
                    isOrganic: profile.isOrganic,
                    verificationStatus: profile.verificationStatus,
                    verificationNote: profile.verificationNote,
                    isVerified,
                    region: profile.region,
                    woreda: profile.woreda,
                },
                metrics: {
                    totalProducts,
                    activeProducts,
                    totalOrders,
                    pendingOrders,
                    totalRevenue,
                    rating: ratingSummary.averageRating ?? 0,
                    averageRating: ratingSummary.averageRating,
                    reviewsCount: ratingSummary.totalReviews,
                    ratingDistribution: ratingSummary.distribution,
                },
            },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/analytics?period=week|month|year
 * Aggregates real farmer OrderItem revenue into day-of-week, week-of-month, or monthly buckets.
 */
export async function getFarmerAnalytics(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const rawPeriod = String(req.query.period || 'week').toLowerCase();
        const period = rawPeriod === 'month' || rawPeriod === 'year' ? rawPeriod : 'week';
        const now = new Date();
        const start = new Date(now);
        const prevStart = new Date(now);
        if (period === 'week') {
            const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1; // Mon=0
            start.setDate(now.getDate() - dayOfWeek);
            start.setHours(0, 0, 0, 0);
            prevStart.setTime(start.getTime() - 7 * 24 * 60 * 60 * 1000);
        }
        else if (period === 'month') {
            start.setDate(1);
            start.setHours(0, 0, 0, 0);
            prevStart.setMonth(start.getMonth() - 1, 1);
            prevStart.setHours(0, 0, 0, 0);
        }
        else {
            start.setMonth(0, 1);
            start.setHours(0, 0, 0, 0);
            prevStart.setFullYear(start.getFullYear() - 1, 0, 1);
            prevStart.setHours(0, 0, 0, 0);
        }
        const items = await prisma.orderItem.findMany({
            where: {
                listing: { farmerId },
                order: {
                    status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'] },
                    createdAt: { gte: prevStart },
                },
            },
            select: {
                subtotal: true,
                order: { select: { createdAt: true } },
            },
        });
        const buckets = period === 'week'
            ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => ({ label, value: 0 }))
            : period === 'month'
                ? ['W1', 'W2', 'W3', 'W4'].map((label) => ({ label, value: 0 }))
                : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((label) => ({
                    label,
                    value: 0,
                }));
        let currentTotal = 0;
        let previousTotal = 0;
        for (const it of items) {
            const createdAt = it.order.createdAt;
            const amt = Number(it.subtotal || 0);
            if (createdAt < start) {
                previousTotal += amt;
                continue;
            }
            currentTotal += amt;
            if (period === 'week') {
                const idx = createdAt.getDay() === 0 ? 6 : createdAt.getDay() - 1;
                buckets[idx].value += amt;
            }
            else if (period === 'month') {
                const idx = Math.min(3, Math.floor((createdAt.getDate() - 1) / 7));
                buckets[idx].value += amt;
            }
            else {
                const idx = createdAt.getMonth();
                buckets[idx].value += amt;
            }
        }
        const growthPct = previousTotal > 0 ? Number((((currentTotal - previousTotal) / previousTotal) * 100).toFixed(1)) : null;
        return res.json({
            success: true,
            data: {
                period,
                totalRevenue: Number(currentTotal.toFixed(2)),
                previousRevenue: Number(previousTotal.toFixed(2)),
                growthPct,
                series: buckets.map((b) => ({ label: b.label, value: Number(b.value.toFixed(2)) })),
            },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/products
 * Retrieves all product listings belonging to the authenticated farmer.
 */
export async function getMyProducts(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const profile = await prisma.farmerProfile.findFirst({
            where: { userId: farmerId },
            select: { id: true },
        });
        if (!profile) {
            return res.status(404).json({ success: false, error: { message: 'Farmer profile not found.' } });
        }
        const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));
        const skip = (page - 1) * limit;
        const where = { farmerId, status: { not: 'REMOVED' } };
        const [listings, total] = await Promise.all([
            prisma.productListing.findMany({
                where,
                include: {
                    category: true,
                    images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
                },
                orderBy: { createdAt: 'desc' },
                take: limit,
                skip,
            }),
            prisma.productListing.count({ where }),
        ]);
        const formatted = listings.map((l) => ({
            ...l,
            images: (l.images || []).filter((img) => Boolean(resolveRealMediaUrl(img.url))),
            availableStock: Math.max(0, Number(l.stockQuantity) - Number(l.reservedQuantity || 0)),
        }));
        return res.json({
            success: true,
            data: formatted,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/products/:id
 * Retrieves a single product listing owned by the authenticated farmer.
 */
export async function getMyProductById(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const productId = String(req.params.id);
        const listing = await prisma.productListing.findFirst({
            where: { id: productId, farmerId, status: { not: 'REMOVED' } },
            include: {
                category: true,
                images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
            },
        });
        if (!listing) {
            return res.status(404).json({
                success: false,
                error: { message: 'Product listing not found.' },
            });
        }
        return res.json({
            success: true,
            data: {
                ...listing,
                images: (listing.images || []).filter((img) => Boolean(resolveRealMediaUrl(img.url))),
                availableStock: Math.max(0, Number(listing.stockQuantity) - Number(listing.reservedQuantity || 0)),
            },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * POST /api/farmer/products
 * Creates a new product listing.
 * STRICT ENFORCEMENT: Farmer MUST be VERIFIED by an administrator before listing products.
 */
export async function createProduct(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const user = await prisma.user.findUnique({
            where: { id: farmerId },
            include: { farmerProfile: true },
        });
        if (!user || !user.farmerProfile) {
            return res.status(404).json({
                success: false,
                error: { message: 'Farmer profile not found. Please complete onboarding first.' },
            });
        }
        const profile = user.farmerProfile;
        const settings = await getPlatformSettings();
        if (settings.platform.maintenanceMode) {
            return res.status(503).json({
                success: false,
                error: {
                    code: 'MAINTENANCE_MODE',
                    message: 'AgriMarket is undergoing maintenance. Creating product listings is temporarily paused.',
                },
            });
        }
        // Strict Admin Verification or Unverified Quota Enforcement
        if (profile.verificationStatus !== 'VERIFIED') {
            if (settings.policies.requireFarmerVerification) {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'VERIFICATION_REQUIRED',
                        message: 'Account is pending administrator verification. You cannot list or publish products until approved by an administrator.',
                        verificationStatus: profile.verificationStatus,
                    },
                });
            }
            const currentListingsCount = await prisma.productListing.count({
                where: { farmerId, status: { not: 'REMOVED' } },
            });
            if (currentListingsCount >= settings.limits.maxListingsPerUnverifiedFarmer) {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'LISTING_LIMIT_EXCEEDED',
                        message: `Unverified farmers may create at most ${settings.limits.maxListingsPerUnverifiedFarmer} product listing(s). Please complete farm verification for unlimited listings.`,
                    },
                });
            }
        }
        const { name, description, categoryId, pricePerUnit, unit = 'kg', stockQuantity, minOrderQty = 1, maxOrderQty, minBulkOrderQty, qualityGrade = 'UNGRADED', intercityEligible = false, handlingRequirement = 'STANDARD_DRY', cargoVolumePerUnitM3, pickupLatitude, pickupLongitude, status: requestedStatus, imageUrl, imagePublicId, } = req.body;
        if (!name || pricePerUnit === undefined || stockQuantity === undefined) {
            return res.status(400).json({
                success: false,
                error: { message: 'Product name, price per unit, and stock quantity are required.' },
            });
        }
        const parsedPrice = Number(pricePerUnit);
        const parsedStock = Number(stockQuantity);
        const parsedMinQty = Number(minOrderQty ?? 1);
        if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
            return res.status(400).json({
                success: false,
                error: { field: 'pricePerUnit', message: 'Price per unit must be a positive number.' },
            });
        }
        if (!Number.isFinite(parsedStock) || parsedStock < 0) {
            return res.status(400).json({
                success: false,
                error: { field: 'stockQuantity', message: 'Stock quantity cannot be negative.' },
            });
        }
        if (!Number.isFinite(parsedMinQty) || parsedMinQty <= 0) {
            return res.status(400).json({
                success: false,
                error: { field: 'minOrderQty', message: 'Minimum order quantity must be positive.' },
            });
        }
        const ALLOWED_STATUSES = ['ACTIVE', 'PAUSED', 'OUT_OF_STOCK'];
        const targetStatus = requestedStatus ? String(requestedStatus).toUpperCase() : 'ACTIVE';
        if (!ALLOWED_STATUSES.includes(targetStatus)) {
            return res.status(400).json({
                success: false,
                error: { field: 'status', message: `Invalid listing status. Allowed: ${ALLOWED_STATUSES.join(', ')}` },
            });
        }
        const validatedFields = validateListingTextAndEnums({
            name,
            description,
            unit,
            qualityGrade,
            handlingRequirement,
            requireName: true,
        });
        if (validatedFields.error) {
            return res.status(400).json({
                success: false,
                error: validatedFields.error,
            });
        }
        // Reject explicit invalid categoryId rather than silently reassigning; fall back only when omitted
        let resolvedCategoryId;
        if (categoryId && String(categoryId).trim()) {
            const catMatch = await prisma.category.findFirst({
                where: {
                    OR: [
                        { id: String(categoryId).trim() },
                        { slug: String(categoryId).trim().toLowerCase() },
                        { name: { equals: String(categoryId).trim(), mode: 'insensitive' } },
                    ],
                },
            });
            if (!catMatch) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'categoryId', message: 'Selected product category was not found.' },
                });
            }
            resolvedCategoryId = catMatch.id;
        }
        if (!resolvedCategoryId) {
            const defaultCategory = (await prisma.category.findFirst({ where: { isActive: true } })) ||
                (await prisma.category.findFirst());
            if (!defaultCategory) {
                return res.status(400).json({
                    success: false,
                    error: { message: 'No product categories found in the system.' },
                });
            }
            resolvedCategoryId = defaultCategory.id;
        }
        const trimmedImageUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
        const cleanImageUrl = trimmedImageUrl &&
            (trimmedImageUrl.startsWith('https://') ||
                trimmedImageUrl.startsWith('http://') ||
                (trimmedImageUrl.startsWith('/api/onboarding/documents/') && !trimmedImageUrl.includes('..')))
            ? trimmedImageUrl
            : null;
        const hasExplicitPickup = pickupLatitude !== undefined || pickupLongitude !== undefined;
        const validatedPickup = hasExplicitPickup
            ? assertValidCoordinatePair(pickupLatitude, pickupLongitude, 'pickup coordinates')
            : null;
        const newListing = await prisma.productListing.create({
            data: {
                farmerId,
                farmerProfileId: profile.id,
                categoryId: resolvedCategoryId,
                name: validatedFields.cleanName,
                description: validatedFields.cleanDescription ?? null,
                pricePerUnit: parsedPrice,
                unit: validatedFields.cleanUnit || 'kg',
                stockQuantity: parsedStock,
                minOrderQty: parsedMinQty,
                maxOrderQty: maxOrderQty ? Number(maxOrderQty) : null,
                minBulkOrderQty: minBulkOrderQty ? Number(minBulkOrderQty) : null,
                qualityGrade: validatedFields.cleanQualityGrade || QualityGrade.UNGRADED,
                intercityEligible: Boolean(intercityEligible),
                handlingRequirement: validatedFields.cleanHandlingRequirement || CargoHandlingRequirement.STANDARD_DRY,
                cargoVolumePerUnitM3: cargoVolumePerUnitM3 ? Number(cargoVolumePerUnitM3) : null,
                pickupLatitude: validatedPickup ? validatedPickup.latitude : profile.farmLatitude,
                pickupLongitude: validatedPickup ? validatedPickup.longitude : profile.farmLongitude,
                status: targetStatus,
                ...(cleanImageUrl
                    ? {
                        images: {
                            create: [
                                {
                                    url: cleanImageUrl,
                                    publicId: typeof imagePublicId === 'string' && imagePublicId ? imagePublicId : null,
                                    isPrimary: true,
                                    sortOrder: 0,
                                },
                            ],
                        },
                    }
                    : {}),
            },
            include: {
                category: true,
                images: true,
            },
        });
        return res.status(201).json({
            success: true,
            message: 'Product listed successfully.',
            data: newListing,
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * PATCH /api/farmer/products/:id
 * Updates an existing product listing.
 */
export async function updateProduct(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const listingId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        if (!listingId) {
            return res.status(400).json({ success: false, error: { message: 'Listing ID is required.' } });
        }
        const existing = await prisma.productListing.findUnique({
            where: { id: listingId },
            include: { farmerProfile: true },
        });
        if (!existing || existing.farmerId !== farmerId) {
            return res.status(404).json({
                success: false,
                error: { message: 'Product listing not found or unauthorized.' },
            });
        }
        const settings = await getPlatformSettings();
        if (settings.platform.maintenanceMode) {
            return res.status(503).json({
                success: false,
                error: {
                    code: 'MAINTENANCE_MODE',
                    message: 'AgriMarket is undergoing maintenance. Product updates are temporarily paused.',
                },
            });
        }
        // If publishing from draft/paused, enforce farmer verification policy
        if (req.body.status === 'ACTIVE' &&
            settings.policies.requireFarmerVerification &&
            existing.farmerProfile.verificationStatus !== 'VERIFIED') {
            return res.status(403).json({
                success: false,
                error: {
                    code: 'VERIFICATION_REQUIRED',
                    message: 'Account is pending administrator verification. Cannot activate listing.',
                },
            });
        }
        const { name, description, categoryId, pricePerUnit, stockQuantity, unit, status, qualityGrade, intercityEligible, minBulkOrderQty, handlingRequirement, cargoVolumePerUnitM3, pickupLatitude, pickupLongitude, imageUrl, imagePublicId, removeImage, } = req.body;
        const validatedFields = validateListingTextAndEnums({
            ...(name !== undefined ? { name } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(unit !== undefined ? { unit } : {}),
            ...(qualityGrade !== undefined ? { qualityGrade } : {}),
            ...(handlingRequirement !== undefined ? { handlingRequirement } : {}),
            requireName: false,
        });
        if (validatedFields.error) {
            return res.status(400).json({
                success: false,
                error: validatedFields.error,
            });
        }
        const validatedPickup = pickupLatitude !== undefined || pickupLongitude !== undefined
            ? assertValidCoordinatePair(pickupLatitude, pickupLongitude, 'pickup coordinates')
            : null;
        let nextCategoryId;
        if (categoryId && String(categoryId).trim()) {
            const matchedCat = await prisma.category.findFirst({
                where: {
                    OR: [
                        { id: String(categoryId).trim() },
                        { slug: String(categoryId).trim().toLowerCase() },
                        { name: { equals: String(categoryId).trim(), mode: 'insensitive' } },
                    ],
                },
            });
            if (!matchedCat) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'categoryId', message: 'Selected product category was not found.' },
                });
            }
            nextCategoryId = matchedCat.id;
        }
        const trimmedImageUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
        const cleanImageUrl = trimmedImageUrl &&
            (trimmedImageUrl.startsWith('https://') ||
                trimmedImageUrl.startsWith('http://') ||
                (trimmedImageUrl.startsWith('/api/onboarding/documents/') && !trimmedImageUrl.includes('..')))
            ? trimmedImageUrl
            : null;
        const shouldRemoveImage = !cleanImageUrl &&
            (removeImage === true ||
                removeImage === 'true' ||
                imageUrl === null ||
                (typeof imageUrl === 'string' && trimmedImageUrl === ''));
        if (pricePerUnit !== undefined) {
            const p = Number(pricePerUnit);
            if (!Number.isFinite(p) || p <= 0) {
                return res.status(400).json({ success: false, error: { field: 'pricePerUnit', message: 'Price per unit must be a positive number.' } });
            }
        }
        if (stockQuantity !== undefined) {
            const s = Number(stockQuantity);
            if (!Number.isFinite(s) || s < 0) {
                return res.status(400).json({ success: false, error: { field: 'stockQuantity', message: 'Stock quantity cannot be negative.' } });
            }
            const reservedQty = Number(existing.reservedQuantity || 0);
            if (s < reservedQty) {
                return res.status(409).json({
                    success: false,
                    error: {
                        code: 'STOCK_BELOW_RESERVED',
                        field: 'stockQuantity',
                        message: `Stock quantity cannot be reduced below reserved order quantity (${reservedQty}).`,
                    },
                });
            }
        }
        if (status !== undefined && !['ACTIVE', 'PAUSED', 'OUT_OF_STOCK', 'REMOVED'].includes(String(status))) {
            return res.status(400).json({ success: false, error: { field: 'status', message: 'Invalid listing status.' } });
        }
        const existingImages = cleanImageUrl || shouldRemoveImage
            ? await prisma.listingImage.findMany({
                where: { listingId },
                select: { id: true, url: true, publicId: true },
            })
            : [];
        const finalListing = await prisma.$transaction(async (tx) => {
            const updated = await tx.productListing.update({
                where: { id: listingId },
                data: {
                    ...(validatedFields.cleanName !== undefined && { name: validatedFields.cleanName }),
                    ...(validatedFields.cleanDescription !== undefined && { description: validatedFields.cleanDescription }),
                    ...(nextCategoryId && { categoryId: nextCategoryId }),
                    ...(pricePerUnit !== undefined && { pricePerUnit: Number(pricePerUnit) }),
                    ...(stockQuantity !== undefined && { stockQuantity: Number(stockQuantity) }),
                    ...(validatedFields.cleanUnit !== undefined && { unit: validatedFields.cleanUnit }),
                    ...(status && { status }),
                    ...(validatedFields.cleanQualityGrade && { qualityGrade: validatedFields.cleanQualityGrade }),
                    ...(intercityEligible !== undefined && { intercityEligible: Boolean(intercityEligible) }),
                    ...(minBulkOrderQty !== undefined && { minBulkOrderQty: Number(minBulkOrderQty) }),
                    ...(validatedFields.cleanHandlingRequirement && { handlingRequirement: validatedFields.cleanHandlingRequirement }),
                    ...(cargoVolumePerUnitM3 !== undefined && { cargoVolumePerUnitM3: Number(cargoVolumePerUnitM3) }),
                    ...(validatedPickup && {
                        pickupLatitude: validatedPickup.latitude,
                        pickupLongitude: validatedPickup.longitude,
                    }),
                },
                include: { category: true, images: true },
            });
            if (cleanImageUrl) {
                await tx.listingImage.deleteMany({ where: { listingId, isPrimary: true } });
                await tx.listingImage.create({
                    data: {
                        listingId,
                        url: cleanImageUrl,
                        publicId: typeof imagePublicId === 'string' && imagePublicId ? imagePublicId : null,
                        isPrimary: true,
                        sortOrder: 0,
                    },
                });
                return tx.productListing.findUnique({ where: { id: listingId }, include: { category: true, images: true } });
            }
            if (shouldRemoveImage) {
                await tx.listingImage.deleteMany({ where: { listingId } });
                return tx.productListing.findUnique({ where: { id: listingId }, include: { category: true, images: true } });
            }
            return updated;
        });
        if (cleanImageUrl || shouldRemoveImage) {
            const nextPublicId = typeof imagePublicId === 'string' ? imagePublicId : null;
            for (const oldImg of existingImages) {
                const oldPubId = oldImg.publicId || extractCloudinaryPublicId(oldImg.url);
                if (oldPubId && oldPubId !== nextPublicId && oldImg.url !== cleanImageUrl) {
                    deleteFromCloudinary(oldPubId, 'image').catch(() => { });
                }
            }
        }
        return res.json({
            success: true,
            message: 'Product updated successfully.',
            data: finalListing,
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * DELETE /api/farmer/products/:id
 * Deletes a product listing.
 */
export async function deleteProduct(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const listingId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        if (!listingId) {
            return res.status(400).json({ success: false, error: { message: 'Listing ID is required.' } });
        }
        const existing = await prisma.productListing.findUnique({
            where: { id: listingId },
            include: { images: { select: { url: true, publicId: true } } },
        });
        if (!existing || existing.farmerId !== farmerId) {
            return res.status(404).json({
                success: false,
                error: { message: 'Product listing not found or unauthorized.' },
            });
        }
        const [orderItemCount, reviewCount] = await Promise.all([
            prisma.orderItem.count({ where: { listingId } }),
            prisma.review.count({ where: { listingId } }),
        ]);
        if (orderItemCount > 0 || reviewCount > 0 || Number(existing.reservedQuantity || 0) > 0) {
            await prisma.$transaction([
                prisma.buyerCartItem.deleteMany({ where: { listingId } }),
                prisma.productListing.update({
                    where: { id: listingId },
                    data: {
                        status: 'REMOVED',
                        stockQuantity: 0,
                    },
                }),
            ]);
            return res.json({
                success: true,
                softDeleted: true,
                message: 'Product archived from marketplace (historical orders preserved).',
            });
        }
        try {
            await prisma.$transaction([
                prisma.buyerCartItem.deleteMany({ where: { listingId } }),
                prisma.productListing.delete({
                    where: { id: listingId },
                }),
            ]);
            for (const img of existing.images || []) {
                const pubId = img.publicId || extractCloudinaryPublicId(img.url);
                if (pubId) {
                    deleteFromCloudinary(pubId, 'image').catch(() => { });
                }
            }
        }
        catch (delErr) {
            if (delErr?.code === 'P2003') {
                await prisma.$transaction([
                    prisma.buyerCartItem.deleteMany({ where: { listingId } }),
                    prisma.productListing.update({
                        where: { id: listingId },
                        data: { status: 'REMOVED', stockQuantity: 0 },
                    }),
                ]);
                return res.json({
                    success: true,
                    softDeleted: true,
                    message: 'Product archived from marketplace (historical orders preserved).',
                });
            }
            throw delErr;
        }
        return res.json({
            success: true,
            softDeleted: false,
            message: 'Product deleted successfully.',
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/orders
 * Retrieves all order items and orders that contain products from the authenticated farmer.
 */
export async function getFarmerOrders(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const profile = await prisma.farmerProfile.findFirst({
            where: { userId: farmerId },
            select: { id: true },
        });
        if (!profile) {
            return res.status(404).json({ success: false, error: { message: 'Farmer profile not found.' } });
        }
        const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));
        const skip = (page - 1) * limit;
        const where = { listing: { farmerId }, order: { isParentOrder: false } };
        const [orderItems, total] = await Promise.all([
            prisma.orderItem.findMany({
                where,
                include: {
                    listing: {
                        include: {
                            images: true,
                        },
                    },
                    order: {
                        include: {
                            buyer: {
                                select: {
                                    id: true,
                                    fullName: true,
                                    phone: true,
                                    email: true,
                                },
                            },
                            deliveryJob: true,
                            quotationSnapshot: true,
                            shipmentOrders: {
                                include: {
                                    shipment: {
                                        select: {
                                            id: true,
                                            trackingNumber: true,
                                            status: true,
                                            originCityName: true,
                                            destinationCityName: true,
                                            scheduledPickupDate: true,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                orderBy: {
                    createdAt: 'desc',
                },
                take: limit,
                skip,
            }),
            prisma.orderItem.count({ where }),
        ]);
        const formatted = orderItems.map((item) => {
            const activeShipment = item.order.shipmentOrders?.[0]?.shipment;
            return {
                id: item.order.id,
                orderItemId: item.id,
                orderNumber: `#AGRI-${item.order.id.slice(-6).toUpperCase()}`,
                productName: item.listing.name,
                productImage: resolveRealMediaUrl(item.listing.images?.[0]?.url),
                quantity: Number(item.quantity),
                unit: item.listing.unit,
                pricePerUnit: Number(item.agreedUnitPrice),
                totalPrice: Number(item.subtotal),
                status: item.order.status,
                tradeType: item.order.tradeType,
                fulfillmentType: item.order.fulfillmentType,
                transportFee: Number(item.order.transportFee || 0),
                originCity: item.order.quotationSnapshot?.originCity || activeShipment?.originCityName || null,
                destinationCity: item.order.quotationSnapshot?.destinationCity || activeShipment?.destinationCityName || null,
                shipmentId: activeShipment?.id || null,
                shipmentTrackingNumber: activeShipment?.trackingNumber || null,
                shipmentStatus: activeShipment?.status || null,
                scheduledPickupDate: activeShipment?.scheduledPickupDate || null,
                buyerName: item.order.buyer.fullName,
                buyerPhone: item.order.buyer.phone,
                deliveryAddress: item.order.deliveryAddress,
                createdAt: item.order.createdAt,
                deliveryStatus: activeShipment?.status || item.order.deliveryJob?.status || 'PENDING',
            };
        });
        return res.json({
            success: true,
            count: formatted.length,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
            data: formatted,
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/orders/:id
 * Retrieves detailed single order view for the farmer's items in that order.
 */
export async function getFarmerOrderById(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const orderId = String(req.params.id);
        const orderItems = await prisma.orderItem.findMany({
            where: {
                orderId,
                listing: { farmerId },
                order: { isParentOrder: false },
            },
            include: {
                listing: {
                    include: { images: { take: 1 } },
                },
                order: {
                    include: {
                        buyer: {
                            select: { id: true, fullName: true, phone: true, email: true },
                        },
                        deliveryJob: true,
                        quotationSnapshot: true,
                        shipmentOrders: {
                            include: {
                                shipment: {
                                    select: {
                                        id: true,
                                        trackingNumber: true,
                                        status: true,
                                        originCityName: true,
                                        destinationCityName: true,
                                        scheduledPickupDate: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });
        if (orderItems.length === 0) {
            return res.status(404).json({
                success: false,
                error: { message: 'Order not found for your farm.' },
            });
        }
        const order = orderItems[0].order;
        const activeShipment = order.shipmentOrders?.[0]?.shipment;
        const totalPrice = orderItems.reduce((sum, item) => sum + Number(item.subtotal), 0);
        return res.json({
            success: true,
            data: {
                id: order.id,
                orderNumber: `#AGRI-${order.id.slice(-6).toUpperCase()}`,
                status: order.status,
                tradeType: order.tradeType,
                fulfillmentType: order.fulfillmentType,
                paymentMethod: order.paymentMethod,
                paymentStatus: order.paymentStatus,
                transportFee: Number(order.transportFee || 0),
                totalPrice: Number(totalPrice.toFixed(2)),
                originCity: order.quotationSnapshot?.originCity || activeShipment?.originCityName || null,
                destinationCity: order.quotationSnapshot?.destinationCity || activeShipment?.destinationCityName || null,
                shipment: activeShipment || null,
                deliveryJob: order.deliveryJob || null,
                deliveryAddress: order.deliveryAddress,
                buyerName: order.buyer.fullName,
                buyerPhone: order.buyer.phone,
                createdAt: order.createdAt,
                items: orderItems.map((it) => ({
                    id: it.id,
                    listingId: it.listingId,
                    productName: it.listing.name,
                    quantity: Number(it.quantity),
                    unit: it.listing.unit,
                    pricePerUnit: Number(it.agreedUnitPrice),
                    subtotal: Number(it.subtotal),
                    imageUrl: resolveRealMediaUrl(it.listing.images[0]?.url),
                })),
            },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * PATCH /api/farmer/orders/:id/status
 * Updates the order fulfillment status by the farmer (e.g. PREPARING -> READY_FOR_PICKUP).
 */
export async function updateFarmerOrderStatus(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const rawId = req.params.id;
        const orderId = Array.isArray(rawId) ? rawId[0] : rawId;
        const { status } = req.body;
        if (!orderId) {
            return res.status(400).json({ success: false, error: { message: 'Order ID is required.' } });
        }
        const validStatuses = ['PREPARING', 'READY_FOR_PICKUP'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                error: { message: `Invalid status transition. Permitted transitions by farmer: ${validStatuses.join(', ')}` },
            });
        }
        // Verify order contains an item belonging to this farmer and check verification/FSM
        const orderItem = await prisma.orderItem.findFirst({
            where: {
                orderId,
                listing: { farmerId },
                order: { isParentOrder: false },
            },
            include: {
                order: true,
                listing: { include: { farmerProfile: true } },
            },
        });
        if (!orderItem) {
            return res.status(404).json({
                success: false,
                error: { message: 'Order not found or unauthorized.' },
            });
        }
        if (orderItem.listing.farmerProfile.verificationStatus !== 'VERIFIED') {
            return res.status(403).json({
                success: false,
                error: { message: 'Your farm account must be verified before dispatching or fulfilling orders.' },
            });
        }
        const currentStatus = orderItem.order.status;
        if (['PENDING_PAYMENT', 'PENDING_APPROVAL', 'CANCELLED', 'REFUNDED', 'DELIVERED', 'IN_TRANSIT'].includes(currentStatus)) {
            return res.status(409).json({
                success: false,
                error: { message: `Order in status "${currentStatus}" cannot be transitioned to ${status}.` },
            });
        }
        if (status === 'PREPARING' && !['CONFIRMED', 'APPROVED'].includes(currentStatus)) {
            return res.status(409).json({
                success: false,
                error: { message: `Order must be CONFIRMED before marking PREPARING (currently ${currentStatus}).` },
            });
        }
        if (status === 'READY_FOR_PICKUP' && !['CONFIRMED', 'PREPARING'].includes(currentStatus)) {
            return res.status(409).json({
                success: false,
                error: { message: `Order must be CONFIRMED or PREPARING before marking READY_FOR_PICKUP (currently ${currentStatus}).` },
            });
        }
        const updated = await prisma.$transaction(async (tx) => {
            const nextOrder = await tx.order.update({
                where: { id: orderId },
                data: { status: status },
            });
            await syncParentOrderStatus(tx, orderId);
            return nextOrder;
        });
        NotificationService.notifyUserLogisticsEvent({
            userId: orderItem.order.buyerId,
            title: `Order #${orderId.slice(-6).toUpperCase()} ${status.replace(/_/g, ' ')}`,
            message: `Farmer updated your order (${orderItem.listing.name}) to status ${status.replace(/_/g, ' ')}.`,
            type: `ORDER_${status}`,
            metadata: { orderId, status },
            sendSms: true,
        });
        return res.json({
            success: true,
            message: `Order status updated to ${status}.`,
            data: updated,
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/earnings
 * Calculates available balance, pending settlements, refund deductions, and ledger transactions.
 */
export async function getFarmerEarnings(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));
        const [farmerProfile, recentOrderItems, summary] = await Promise.all([
            prisma.farmerProfile.findFirst({
                where: { userId: farmerId },
                include: { user: true },
            }),
            prisma.orderItem.findMany({
                where: {
                    listing: { farmerId },
                    order: { isParentOrder: false },
                },
                include: {
                    order: {
                        include: { deliveryJob: true },
                    },
                    listing: true,
                },
                orderBy: { createdAt: 'desc' },
                take: limit,
            }),
            prisma.$transaction((tx) => FinancialLedgerService.getFarmerFinancialSummary(tx, farmerId, limit), { maxWait: 10000, timeout: 15000 }),
        ]);
        if (!farmerProfile) {
            return res.status(404).json({
                success: false,
                error: { message: 'Farmer profile not found.' },
            });
        }
        const docs = farmerProfile.verificationDocuments || {};
        const useLegacyJsonWithdrawals = process.env.ENABLE_LEGACY_WITHDRAWAL_JSON === 'true';
        const dbRefs = new Set(summary.withdrawals.map((w) => w.reference));
        const legacyWithdrawals = useLegacyJsonWithdrawals && Array.isArray(docs.withdrawals)
            ? docs.withdrawals.filter((lw) => !lw.reference || !dbRefs.has(lw.reference))
            : [];
        const legacyNonRejectedSum = legacyWithdrawals
            .filter((w) => w.rawStatus !== 'REJECTED')
            .reduce((sum, w) => sum + Number(w.amount || 0), 0);
        const withdrawals = [
            ...summary.withdrawals.map((w) => ({
                id: w.id,
                reference: w.reference,
                amount: Number(w.amount),
                destination: w.destination,
                payoutMethod: w.payoutMethod || w.destination,
                accountNumber: w.accountNumber,
                status: w.status === 'COMPLETED'
                    ? 'Completed'
                    : w.status === 'REJECTED' || w.status === 'FAILED'
                        ? 'Rejected'
                        : 'Pending Admin Approval',
                rawStatus: w.status,
                externalTransferRef: w.externalTransferRef || null,
                rejectionReason: w.rejectionReason || null,
                date: w.requestedAt.toISOString(),
                processedAt: w.processedAt ? w.processedAt.toISOString() : null,
            })),
            ...legacyWithdrawals,
        ];
        const transactions = [];
        for (const item of recentOrderItems) {
            const amount = Number(item.subtotal || Number(item.agreedUnitPrice) * Number(item.quantity));
            const isDelivered = item.order?.status === 'DELIVERED';
            transactions.push({
                id: `tx-${item.id}`,
                type: 'Produce Sale',
                orderId: `Order #${item.orderId?.slice(-6).toUpperCase() || 'ETH'} (${item.listing?.name || 'Produce'})`,
                date: new Date(item.createdAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                }),
                sortTime: new Date(item.createdAt).getTime(),
                amount: `+ ETB ${amount.toLocaleString()}`,
                rawAmount: amount,
                status: isDelivered ? 'Completed' : item.order?.deliveryJob?.status || 'Pending Clearance',
            });
        }
        for (const entry of summary.recentEntries) {
            if (entry.entryType === 'PARTIAL_REFUND_DEBIT' || entry.entryType === 'FULL_REFUND_DEBIT') {
                const amt = Number(entry.amount);
                transactions.push({
                    id: `tx-ref-${entry.id}`,
                    type: entry.entryType === 'FULL_REFUND_DEBIT' ? 'Full Refund Adjustment' : 'Partial Refund Adjustment',
                    orderId: entry.orderId
                        ? `Order #${entry.orderId.slice(-6).toUpperCase()}`
                        : 'Order Refund',
                    date: new Date(entry.createdAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                    sortTime: new Date(entry.createdAt).getTime(),
                    amount: `- ETB ${amt.toLocaleString()}`,
                    rawAmount: -amt,
                    status: 'Deducted',
                });
            }
        }
        for (const w of withdrawals) {
            transactions.push({
                id: w.id || `tx-wd-${w.reference}`,
                type: `Payout (${w.destination || 'Telebirr'})`,
                orderId: w.externalTransferRef
                    ? `Ref #${w.reference} (Transfer: ${w.externalTransferRef})`
                    : `Request #${w.reference || 'ETH'}`,
                date: w.date
                    ? new Date(w.date).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                    })
                    : 'Recent',
                sortTime: w.date ? new Date(w.date).getTime() : 0,
                amount: `- ETB ${Number(w.amount).toLocaleString()}`,
                rawAmount: -Number(w.amount),
                status: w.status || 'Pending Admin Approval',
                rawStatus: w.rawStatus,
                externalTransferRef: w.externalTransferRef || null,
                rejectionReason: w.rejectionReason || null,
            });
        }
        transactions.sort((a, b) => (b.sortTime || 0) - (a.sortTime || 0));
        const availableBalance = Math.max(0, Number((summary.availableBalance - legacyNonRejectedSum).toFixed(2)));
        return res.json({
            success: true,
            data: {
                availableBalance,
                pendingSettlement: summary.pendingSettlement,
                lifetimeRevenue: summary.lifetimeRevenue,
                netRevenue: summary.netRevenue,
                refundDeductions: summary.refundDeductions,
                completedWithdrawals: summary.completedWithdrawals,
                pendingWithdrawals: summary.pendingWithdrawals,
                totalWithdrawn: Number((summary.totalWithdrawn + legacyNonRejectedSum).toFixed(2)),
                withdrawals: withdrawals.slice(0, limit),
                transactions: transactions.slice(0, limit).map(({ sortTime: _st, ...rest }) => rest),
                payoutDestination: farmerProfile?.defaultPayoutConfig || docs.settings?.defaultPayout || {
                    type: 'TELEBIRR',
                    account: farmerProfile.user?.phone || null,
                },
            },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * POST /api/farmer/withdraw
 * Submits a manual-verification PENDING farmer withdrawal request backed by FinancialLedgerEntry.
 */
export async function requestFarmerWithdrawal(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const { amount, destination, payoutMethod, accountNumber, notes } = req.body;
        const result = await FinancialLedgerService.createPendingWithdrawal(farmerId, {
            amount: Number(amount),
            destination: String(destination || 'Telebirr'),
            ...(payoutMethod ? { payoutMethod: String(payoutMethod) } : {}),
            ...(accountNumber !== undefined ? { accountNumber: accountNumber ? String(accountNumber) : null } : {}),
            ...(notes !== undefined ? { notes: notes ? String(notes) : null } : {}),
        });
        return res.status(201).json({
            success: true,
            message: `Withdrawal request (${result.reference}) submitted for admin verification. Funds will be transferred once approved.`,
            data: result,
        });
    }
    catch (error) {
        if (error?.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                error: { code: error.code || 'WITHDRAWAL_ERROR', message: error.message },
            });
        }
        if (error?.status) {
            return res.status(error.status).json({
                success: false,
                error: { code: error.code || 'WITHDRAWAL_ERROR', message: error.message },
            });
        }
        next(error);
    }
}
/**
 * GET /api/farmer/deliveries
 * Retrieves deliveries associated with the authenticated farmer's orders.
 */
export async function getFarmerDeliveries(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));
        const skip = (page - 1) * limit;
        const where = {
            order: {
                items: {
                    some: {
                        listing: { farmerId },
                    },
                },
            },
        };
        let jobs = [];
        let total = 0;
        try {
            [jobs, total] = await Promise.all([
                prisma.deliveryJob.findMany({
                    where,
                    include: {
                        order: {
                            include: {
                                items: {
                                    include: { listing: true },
                                },
                                buyer: true,
                            },
                        },
                        worker: {
                            include: {
                                deliveryProfile: true,
                            },
                        },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: limit,
                    skip,
                }),
                prisma.deliveryJob.count({ where }),
            ]);
        }
        catch (err) {
            console.warn('[Prisma getFarmerDeliveries fallback]:', err?.message);
        }
        const activeWorkerIds = Array.from(new Set(jobs
            .filter((j) => ACTIVE_DELIVERY_JOB_STATUSES.includes(j.status) && Boolean(j.assignedWorker))
            .map((j) => String(j.assignedWorker))));
        const workerLocationMap = new Map();
        if (activeWorkerIds.length > 0) {
            await Promise.all(activeWorkerIds.map(async (workerId) => {
                const wLoc = await locationService.getLatestUserLocation(workerId, 'DELIVERY_WORKER').catch(() => null);
                if (wLoc?.latestLocation) {
                    workerLocationMap.set(workerId, {
                        latitude: wLoc.latestLocation.latitude,
                        longitude: wLoc.latestLocation.longitude,
                        recordedAt: wLoc.latestLocation.capturedAt,
                        isStale: wLoc.isStale,
                        freshness: wLoc.freshness,
                    });
                }
            }));
        }
        const formatted = jobs.map((j) => {
            const farmerItem = j.order.items.find((i) => i.listing?.farmerId === farmerId) || j.order.items[0];
            const isActive = ACTIVE_DELIVERY_JOB_STATUSES.includes(j.status);
            const workerLocation = isActive && j.assignedWorker ? (workerLocationMap.get(j.assignedWorker) ?? null) : null;
            return {
                id: j.id,
                orderId: j.orderId,
                orderNumber: `#AG-${j.orderId.slice(-4).toUpperCase()}`,
                product: farmerItem?.listing?.name
                    ? `${farmerItem.listing.name} (${Number(farmerItem.quantity)} ${farmerItem.listing.unit || 'kg'})`
                    : 'Farm Harvest',
                quantity: `${Number(farmerItem?.quantity || 1)} ${farmerItem?.listing?.unit || 'kg'}`,
                courierName: j.worker?.fullName || 'Assigned Courier',
                courierPhone: j.worker?.phone || null,
                vehicle: j.worker?.deliveryProfile
                    ? `${j.worker.deliveryProfile.vehicleType} (${j.worker.deliveryProfile.vehicleCapacityKg || 50} kg)`
                    : 'Courier Vehicle',
                origin: j.pickupAddress || 'Farm Gate',
                destination: j.dropoffAddress || 'Customer Address',
                pickupLatitude: j.pickupLatitude,
                pickupLongitude: j.pickupLongitude,
                dropoffLatitude: j.dropoffLatitude,
                dropoffLongitude: j.dropoffLongitude,
                workerLocation,
                trackingActive: isActive,
                status: j.status,
                eta: j.status === 'DELIVERED' ? 'Completed' : isActive ? 'Live tracking active' : 'Pending dispatch',
            };
        });
        return res.json({
            success: true,
            count: formatted.length,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
            data: formatted,
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/reviews
 * Retrieves reviews received by the farmer.
 */
export async function getFarmerReviews(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '15'), 10) || 15));
        const ratingData = await RatingService.listUserRatings(farmerId, RatingTargetRole.FARMER, {
            page,
            limit,
        });
        const formatted = ratingData.reviews.map((r) => {
            const comment = r.review || '';
            let reply = r.reply || null;
            let cleanComment = comment;
            if (comment.includes('[Farmer Reply]:')) {
                const parts = comment.split('[Farmer Reply]:');
                cleanComment = (parts[0] ?? '').trim();
                if (!reply)
                    reply = (parts[1] ?? '').trim();
            }
            return {
                id: r.id,
                buyer: r.reviewer?.fullName || 'Verified Buyer',
                product: r.productName || 'Farm Order',
                rating: r.rating,
                date: new Date(r.createdAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                }),
                comment: cleanComment || null,
                reply,
                repliedAt: r.repliedAt,
            };
        });
        const total = Number(ratingData.summary?.totalReviews ?? formatted.length);
        return res.json({
            success: true,
            count: formatted.length,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
            summary: ratingData.summary,
            data: formatted,
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * POST /api/farmer/reviews/:id/reply
 * Submits a public farmer response to a buyer review.
 */
export async function replyFarmerReview(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const rawId = req.params.id;
        const reviewId = Array.isArray(rawId) ? rawId[0] : rawId;
        const { reply } = req.body;
        if (!reviewId || !reply?.trim()) {
            return res.status(400).json({ success: false, error: { message: 'Review ID and non-empty reply are required.' } });
        }
        const review = await prisma.review.findFirst({
            where: {
                id: reviewId,
                OR: [
                    { targetUserId: farmerId },
                    { listing: { farmerId } },
                ],
            },
        });
        if (!review) {
            return res.status(404).json({ success: false, error: { message: 'Review not found or unauthorized.' } });
        }
        await prisma.review.update({
            where: { id: reviewId },
            data: {
                reply: reply.trim(),
                repliedAt: new Date(),
            },
        });
        await RatingService.invalidateRatingCache(farmerId, RatingTargetRole.FARMER);
        return res.json({
            success: true,
            message: 'Reply submitted successfully.',
            data: { id: reviewId, reply: reply.trim() },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * PUT /api/farmer/profile
 * Updates the farmer profile, farm name, and location metadata.
 */
export async function updateFarmerProfile(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const { farmName, farmDescription, fullName, phone, region, woreda, specialties, farmLatitude, farmLongitude } = req.body;
        const validatedFarmCoords = farmLatitude !== undefined || farmLongitude !== undefined
            ? assertValidCoordinatePair(farmLatitude, farmLongitude, 'farm coordinates')
            : null;
        const farmerProfile = await prisma.farmerProfile.findFirst({ where: { userId: farmerId } });
        if (!farmerProfile) {
            return res.status(404).json({ success: false, error: { message: 'Farmer profile not found.' } });
        }
        let normalizedPhone;
        if (typeof phone === 'string' && phone.trim().length > 0) {
            const candidate = normalizeEthiopianPhone(phone.trim());
            if (!/^\+251[97]\d{8}$/.test(candidate)) {
                return res.status(400).json({
                    success: false,
                    error: { field: 'phone', message: 'Enter a valid Ethiopian phone number (+2519... or +2517...).' },
                });
            }
            normalizedPhone = candidate;
        }
        await prisma.$transaction([
            prisma.user.update({
                where: { id: farmerId },
                data: {
                    fullName: fullName?.trim() || undefined,
                    ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
                },
            }),
            prisma.farmerProfile.update({
                where: { id: farmerProfile.id },
                data: {
                    farmName: farmName?.trim() || undefined,
                    farmDescription: farmDescription?.trim() || undefined,
                    ...(region !== undefined ? { region: String(region).trim() || null } : {}),
                    ...(woreda !== undefined ? { woreda: String(woreda).trim() || null } : {}),
                    ...(Array.isArray(specialties) ? { specialties: specialties.map((s) => String(s).trim()).filter(Boolean) } : {}),
                    ...(validatedFarmCoords
                        ? {
                            farmLatitude: validatedFarmCoords.latitude,
                            farmLongitude: validatedFarmCoords.longitude,
                        }
                        : {}),
                },
            }),
        ]);
        return res.json({
            success: true,
            message: 'Farm profile updated successfully.',
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/settings
 * Retrieves farmer notification and default payout preferences.
 */
export async function getFarmerSettings(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const [farmerProfile, user] = await Promise.all([
            prisma.farmerProfile.findFirst({ where: { userId: farmerId } }),
            prisma.user.findUnique({ where: { id: farmerId }, select: { phone: true, isActive: true } }),
        ]);
        const docs = farmerProfile?.verificationDocuments || {};
        const notifPrefs = farmerProfile?.notificationPreferences || docs.settings || {};
        const defaultPayout = farmerProfile?.defaultPayoutConfig || docs.settings?.defaultPayout || {
            method: 'TELEBIRR',
            account: user?.phone || '+251 911 234 567',
        };
        const settings = {
            smsOnNewOrder: notifPrefs.smsOnNewOrder ?? true,
            courierArrivalNotice: notifPrefs.courierArrivalNotice ?? true,
            marketIntelligenceUpdates: notifPrefs.marketIntelligenceUpdates ?? true,
            defaultPayout,
            accountStatus: {
                isActive: user?.isActive ?? true,
                verificationStatus: farmerProfile?.verificationStatus || 'PENDING',
            },
        };
        return res.json({
            success: true,
            data: settings,
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * PUT /api/farmer/settings
 * Saves farmer notification and default payout preferences.
 */
export async function updateFarmerSettings(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const { smsOnNewOrder, courierArrivalNotice, marketIntelligenceUpdates, defaultPayout } = req.body;
        const [farmerProfile, user] = await Promise.all([
            prisma.farmerProfile.findFirst({ where: { userId: farmerId } }),
            prisma.user.findUnique({ where: { id: farmerId }, select: { phone: true } }),
        ]);
        if (!farmerProfile) {
            return res.status(404).json({ success: false, error: { message: 'Farmer profile not found.' } });
        }
        const docs = farmerProfile.verificationDocuments || {};
        const existingPrefs = farmerProfile.notificationPreferences || docs.settings || {};
        const notificationPreferences = {
            smsOnNewOrder: typeof smsOnNewOrder === 'boolean' ? smsOnNewOrder : existingPrefs.smsOnNewOrder ?? true,
            courierArrivalNotice: typeof courierArrivalNotice === 'boolean' ? courierArrivalNotice : existingPrefs.courierArrivalNotice ?? true,
            marketIntelligenceUpdates: typeof marketIntelligenceUpdates === 'boolean' ? marketIntelligenceUpdates : existingPrefs.marketIntelligenceUpdates ?? true,
        };
        const nextDefaultPayout = defaultPayout ||
            farmerProfile.defaultPayoutConfig ||
            docs.settings?.defaultPayout || {
            method: 'TELEBIRR',
            account: user?.phone || '',
        };
        await prisma.farmerProfile.update({
            where: { id: farmerProfile.id },
            data: {
                notificationPreferences,
                defaultPayoutConfig: nextDefaultPayout,
            },
        });
        return res.json({
            success: true,
            message: 'Preferences saved successfully.',
            data: { ...notificationPreferences, defaultPayout: nextDefaultPayout },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * POST /api/farmer/upload-image
 * Uploads a verified farmer product image to Cloudinary.
 */
export async function uploadProductImage(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({
                success: false,
                error: { field: 'file', message: 'Please select an image file to upload.' },
            });
        }
        validateFileBuffer(req.file.buffer, req.file.originalname, req.file.mimetype, {
            allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
            maxSizeBytes: 5 * 1024 * 1024,
            fieldName: 'file',
        });
        const uploaded = await uploadToCloudinary(req.file.buffer, {
            folder: 'agrimarket/products',
            resourceType: 'image',
            tags: ['product_listing', `farmer_${farmerId}`],
        });
        return res.status(201).json({
            success: true,
            message: 'Product image uploaded successfully.',
            data: {
                secureUrl: uploaded.secureUrl,
                publicId: uploaded.publicId,
                format: uploaded.format,
                bytes: uploaded.bytes,
            },
        });
    }
    catch (error) {
        next(error);
    }
}
/**
 * GET /api/farmer/notifications
 */
export async function getFarmerNotifications(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const notifications = await prisma.notification.findMany({
            where: { userId: farmerId },
            orderBy: { createdAt: 'desc' },
            take: 25,
        });
        return res.json({ success: true, data: notifications });
    }
    catch (error) {
        next(error);
    }
}
/**
 * PATCH /api/farmer/notifications/:id/read
 */
export async function markFarmerNotificationRead(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const notifId = String(req.params.id || '');
        const existing = await prisma.notification.findUnique({ where: { id: notifId } });
        if (!existing) {
            return res.status(404).json({ success: false, error: { message: 'Notification not found.' } });
        }
        if (existing.userId !== farmerId) {
            return res.status(403).json({ success: false, error: { message: 'Access denied.' } });
        }
        const updated = await prisma.notification.update({
            where: { id: notifId },
            data: { readAt: existing.readAt || new Date(), status: 'READ' },
        });
        return res.json({ success: true, data: updated });
    }
    catch (error) {
        next(error);
    }
}
/**
 * POST /api/farmer/support
 */
export async function submitFarmerSupportTicket(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const { subject, message, category, orderId } = req.body;
        if (!subject || !message || !String(subject).trim() || !String(message).trim()) {
            return res.status(400).json({
                success: false,
                error: { message: 'Subject and message are required.' },
            });
        }
        let verifiedOrderId = null;
        if (orderId !== undefined && orderId !== null && String(orderId).trim() !== '') {
            const targetOrderId = String(orderId).trim();
            const ownsOrder = await prisma.orderItem.findFirst({
                where: { orderId: targetOrderId, listing: { farmerId } },
                select: { id: true },
            });
            if (!ownsOrder) {
                return res.status(403).json({
                    success: false,
                    error: { field: 'orderId', message: 'You can only attach orders containing your farm listings.' },
                });
            }
            verifiedOrderId = targetOrderId;
        }
        const ticket = await prisma.supportTicket.create({
            data: {
                buyerId: farmerId,
                orderId: verifiedOrderId,
                subject: String(subject).trim(),
                message: String(message).trim(),
                category: String(category || 'FARMER_SUPPORT').trim(),
                status: 'OPEN',
            },
        });
        return res.status(201).json({
            success: true,
            message: 'Support ticket submitted successfully.',
            data: ticket,
        });
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=farmer.controller.js.map
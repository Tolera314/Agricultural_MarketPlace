import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import prisma from '../config/prisma.js';
import { getPlatformSettings } from '../services/governance.service.js';
import { NotificationService } from '../services/notification.service.js';
import cloudinary, { isCloudinaryConfigured } from '../config/cloudinary.js';
import {
  validateFileBuffer,
  uploadToCloudinary,
  inMemoryAssetStore,
  readLocalFallbackAsset,
} from '../services/cloudinary.service.js';

function sanitizeListingImageUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/api/farmer/products/images/') ||
    trimmed.startsWith('/images/')
  ) {
    return trimmed;
  }
  return null;
}

function buildSanitizedFarmerProfilePayload(user: any, profile: any) {
  const docs = (profile?.verificationDocuments as Record<string, any> | null) || {};
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email || '',
    phone: user.phone,
    avatarUrl: user.userProfile?.avatarUrl || null,
    role: user.role,
    isVerified: Boolean(user.isVerified),
    onboardingStatus: user.onboardingStatus,
    createdAt: user.createdAt,
    farmerProfileId: profile.id,
    farmName: profile.farmName || '',
    farmDescription: profile.farmDescription || '',
    farmSizeHectares: profile.farmSizeHectares != null ? Number(profile.farmSizeHectares) : null,
    isOrganic: Boolean(profile.isOrganic),
    certifications: Array.isArray(profile.certifications) ? profile.certifications : [],
    productCategories:
      Array.isArray(profile.productCategories) && profile.productCategories.length > 0
        ? profile.productCategories
        : Array.isArray(docs.categories)
        ? docs.categories
        : [],
    specialties: Array.isArray(profile.specialties) ? profile.specialties : [],
    verificationStatus: profile.verificationStatus,
    verificationNote: profile.verificationNote || null,
    farmLatitude: profile.farmLatitude ?? null,
    farmLongitude: profile.farmLongitude ?? null,
    region: profile.region || docs.region || '',
    zone: profile.zone || docs.zone || '',
    woreda: profile.woreda || docs.woreda || '',
    kebele: profile.kebele || docs.kebele || '',
    farmAddress: profile.farmAddress || docs.farmAddress || '',
    termsVersion: profile.termsVersion || docs.termsVersion || null,
    termsAcceptedAt: profile.termsAcceptedAt || docs.termsAcceptedAt || null,
    hasVerificationDocs: Boolean(docs.identityDocUrl || docs.faydaDocUrl || docs.landCertificateUrl),
    market: profile.market
      ? { id: profile.market.id, name: profile.market.name }
      : null,
  };
}

/**
 * GET /api/farmer/dashboard
 * Retrieves the authenticated farmer's summary metrics and profile status.
 */
export async function getFarmerDashboard(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;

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

    const [totalProducts, activeProducts, totalOrders, pendingOrders, settledOrderItems, ratingAgg] = await Promise.all([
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
      prisma.review.aggregate({
        where: { targetUserId: farmerId },
        _avg: { rating: true },
        _count: { rating: true },
      }),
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
        },
        metrics: {
          totalProducts,
          activeProducts,
          totalOrders,
          pendingOrders,
          totalRevenue,
          rating: ratingAgg._avg.rating ? Number(ratingAgg._avg.rating.toFixed(1)) : 0,
          reviewsCount: ratingAgg._count.rating || 0,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/analytics?period=week|month|year
 * Aggregates real farmer OrderItem revenue into day-of-week, week-of-month, or monthly buckets.
 */
export async function getFarmerAnalytics(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const rawPeriod = String(req.query.period || 'week').toLowerCase();
    const period: 'week' | 'month' | 'year' =
      rawPeriod === 'month' || rawPeriod === 'year' ? rawPeriod : 'week';

    const now = new Date();
    const start = new Date(now);
    const prevStart = new Date(now);

    if (period === 'week') {
      const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1; // Mon=0
      start.setDate(now.getDate() - dayOfWeek);
      start.setHours(0, 0, 0, 0);
      prevStart.setTime(start.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (period === 'month') {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      prevStart.setMonth(start.getMonth() - 1, 1);
      prevStart.setHours(0, 0, 0, 0);
    } else {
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

    const buckets =
      period === 'week'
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
        buckets[idx]!.value += amt;
      } else if (period === 'month') {
        const idx = Math.min(3, Math.floor((createdAt.getDate() - 1) / 7));
        buckets[idx]!.value += amt;
      } else {
        const idx = createdAt.getMonth();
        buckets[idx]!.value += amt;
      }
    }

    const growthPct =
      previousTotal > 0 ? Number((((currentTotal - previousTotal) / previousTotal) * 100).toFixed(1)) : null;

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
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/products
 * Retrieves all product listings belonging to the authenticated farmer.
 */
export async function getMyProducts(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;

    const listings = await prisma.productListing.findMany({
      where: { farmerId, status: { not: 'REMOVED' } },
      include: {
        category: true,
        images: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const formatted = listings.map((l) => ({
      ...l,
      imageUrl: l.images?.[0]?.url || null,
      availableStock: Math.max(0, Number(l.stockQuantity) - Number(l.reservedQuantity || 0)),
    }));

    return res.json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/farmer/products
 * Creates a new product listing.
 * STRICT ENFORCEMENT: Farmer MUST be VERIFIED by an administrator before listing products.
 */
export async function createProduct(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;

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

    const requestedStatusRaw = req.body?.status ? String(req.body.status).toUpperCase() : 'ACTIVE';
    const ALLOWED_STATUSES = ['ACTIVE', 'PAUSED', 'OUT_OF_STOCK', 'DRAFT'];
    if (!ALLOWED_STATUSES.includes(requestedStatusRaw)) {
      return res.status(400).json({
        success: false,
        error: { field: 'status', message: `Invalid listing status. Allowed: ${ALLOWED_STATUSES.join(', ')}` },
      });
    }

    // Strict Admin Verification or Unverified Quota Enforcement
    if (profile.verificationStatus !== 'VERIFIED') {
      if (settings.policies.requireFarmerVerification && requestedStatusRaw !== 'DRAFT') {
        return res.status(403).json({
          success: false,
          error: {
            code: 'VERIFICATION_REQUIRED',
            message:
              'Account is pending administrator verification. Only verified farmers can publish public produce listings; save as a draft until approved.',
            verificationStatus: profile.verificationStatus,
          },
        });
      }

      const currentListingsCount = await prisma.productListing.count({
        where: { farmerId, status: { not: 'REMOVED' } },
      });
      const unverifiedCap =
        settings.policies.requireFarmerVerification
          ? Math.max(10, settings.limits.maxListingsPerUnverifiedFarmer || 0)
          : settings.limits.maxListingsPerUnverifiedFarmer;
      if (currentListingsCount >= unverifiedCap) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'LISTING_LIMIT_EXCEEDED',
            message: `Unverified farmers may keep at most ${unverifiedCap} draft/listing record(s). Please complete farm verification for unlimited listings.`,
          },
        });
      }
    }

    const {
      name,
      description,
      categoryId,
      pricePerUnit,
      unit = 'kg',
      stockQuantity,
      minOrderQty = 1,
      maxOrderQty,
      minBulkOrderQty,
      qualityGrade = 'UNGRADED',
      intercityEligible = false,
      handlingRequirement = 'STANDARD_DRY',
      cargoVolumePerUnitM3,
      pickupLatitude,
      pickupLongitude,
      status: requestedStatus,
      imageUrl,
      imagePublicId,
    } = req.body;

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
    const targetStatus = requestedStatusRaw;

    // Resolve category by exact id, slug, or name; fallback to first active category
    let resolvedCategoryId: string | undefined;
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
      resolvedCategoryId = catMatch?.id;
    }
    if (!resolvedCategoryId) {
      const defaultCategory = await prisma.category.findFirst();
      if (!defaultCategory) {
        return res.status(400).json({
          success: false,
          error: { message: 'No product categories found in the system.' },
        });
      }
      resolvedCategoryId = defaultCategory.id;
    }

    const cleanImageUrl = sanitizeListingImageUrl(imageUrl);

    const newListing = await prisma.productListing.create({
      data: {
        farmerId,
        farmerProfileId: profile.id,
        categoryId: resolvedCategoryId,
        name: String(name).trim(),
        description: description || null,
        pricePerUnit: parsedPrice,
        unit,
        stockQuantity: parsedStock,
        minOrderQty: parsedMinQty,
        maxOrderQty: maxOrderQty ? Number(maxOrderQty) : null,
        minBulkOrderQty: minBulkOrderQty ? Number(minBulkOrderQty) : null,
        qualityGrade,
        intercityEligible: Boolean(intercityEligible),
        handlingRequirement: handlingRequirement as any,
        cargoVolumePerUnitM3: cargoVolumePerUnitM3 ? Number(cargoVolumePerUnitM3) : null,
        pickupLatitude: pickupLatitude ?? profile.farmLatitude,
        pickupLongitude: pickupLongitude ?? profile.farmLongitude,
        status: targetStatus as any,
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
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/farmer/products/:id
 * Updates an existing product listing.
 */
export async function updateProduct(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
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
    const nextStatusUpper = req.body.status ? String(req.body.status).toUpperCase() : undefined;
    if (
      nextStatusUpper === 'ACTIVE' &&
      settings.policies.requireFarmerVerification &&
      existing.farmerProfile.verificationStatus !== 'VERIFIED'
    ) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'VERIFICATION_REQUIRED',
          message: 'Account is pending administrator verification. Cannot activate listing.',
        },
      });
    }

    const {
      name,
      description,
      categoryId,
      pricePerUnit,
      stockQuantity,
      unit,
      status,
      qualityGrade,
      intercityEligible,
      minBulkOrderQty,
      handlingRequirement,
      cargoVolumePerUnitM3,
      imageUrl,
      imagePublicId,
    } = req.body;

    let nextCategoryId: string | undefined;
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
      if (matchedCat) nextCategoryId = matchedCat.id;
    }

    const cleanImageUrl = sanitizeListingImageUrl(imageUrl);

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
    }
    if (status !== undefined && !['ACTIVE', 'PAUSED', 'OUT_OF_STOCK', 'REMOVED', 'DRAFT'].includes(String(status).toUpperCase())) {
      return res.status(400).json({ success: false, error: { field: 'status', message: 'Invalid listing status.' } });
    }

    const updated = await prisma.productListing.update({
      where: { id: listingId },
      data: {
        ...(name && { name: String(name).trim() }),
        ...(description !== undefined && { description }),
        ...(nextCategoryId && { categoryId: nextCategoryId }),
        ...(pricePerUnit !== undefined && { pricePerUnit: Number(pricePerUnit) }),
        ...(stockQuantity !== undefined && { stockQuantity: Number(stockQuantity) }),
        ...(unit && { unit }),
        ...(status && { status: String(status).toUpperCase() as any }),
        ...(qualityGrade && { qualityGrade }),
        ...(intercityEligible !== undefined && { intercityEligible: Boolean(intercityEligible) }),
        ...(minBulkOrderQty !== undefined && { minBulkOrderQty: Number(minBulkOrderQty) }),
        ...(handlingRequirement && { handlingRequirement: handlingRequirement as any }),
        ...(cargoVolumePerUnitM3 !== undefined && { cargoVolumePerUnitM3: Number(cargoVolumePerUnitM3) }),
      },
      include: { category: true, images: true },
    });

    if (cleanImageUrl) {
      await prisma.listingImage.deleteMany({ where: { listingId, isPrimary: true } });
      await prisma.listingImage.create({
        data: {
          listingId,
          url: cleanImageUrl,
          publicId: typeof imagePublicId === 'string' && imagePublicId ? imagePublicId : null,
          isPrimary: true,
          sortOrder: 0,
        },
      });
    }

    const finalListing = cleanImageUrl
      ? await prisma.productListing.findUnique({ where: { id: listingId }, include: { category: true, images: true } })
      : updated;

    return res.json({
      success: true,
      message: 'Product updated successfully.',
      data: finalListing || updated,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/farmer/products/:id
 * Deletes a product listing.
 */
export async function deleteProduct(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const listingId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    if (!listingId) {
      return res.status(400).json({ success: false, error: { message: 'Listing ID is required.' } });
    }

    const existing = await prisma.productListing.findUnique({
      where: { id: listingId },
    });

    if (!existing || existing.farmerId !== farmerId) {
      return res.status(404).json({
        success: false,
        error: { message: 'Product listing not found or unauthorized.' },
      });
    }

    await prisma.productListing.delete({
      where: { id: listingId },
    });

    return res.json({
      success: true,
      message: 'Product deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/orders
 * Retrieves all order items and orders that contain products from the authenticated farmer.
 */
export async function getFarmerOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;

    const orderItems = await prisma.orderItem.findMany({
      where: {
        listing: {
          farmerId,
        },
      },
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
    });

    const formatted = orderItems.map((item) => {
      const activeShipment = item.order.shipmentOrders?.[0]?.shipment;
      return {
        id: item.order.id,
        orderItemId: item.id,
        orderNumber: `#AGRI-${item.order.id.slice(-6).toUpperCase()}`,
        productName: item.listing.name,
        productImage: item.listing.images?.[0]?.url || null,
        quantity: Number(item.quantity),
        unit: item.listing.unit,
        pricePerUnit: Number(item.agreedUnitPrice),
        totalPrice: Number(item.subtotal),
        status: item.order.status,
        paymentStatus: item.order.paymentStatus,
        paymentMethod: item.order.paymentMethod,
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
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/farmer/orders/:id/status
 * Updates the order fulfillment status by the farmer (e.g. PREPARING -> READY_FOR_PICKUP).
 */
export async function updateFarmerOrderStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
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

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { status: status as any },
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
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/earnings
 * Calculates available balance, pending settlements, lifetime revenue and transactions.
 */
export async function getFarmerEarnings(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;

    const [orderItems, farmerProfile, dbWithdrawals] = await Promise.all([
      prisma.orderItem.findMany({
        where: { listing: { farmerId } },
        include: {
          order: {
            include: { deliveryJob: true },
          },
          listing: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.farmerProfile.findFirst({
        where: { userId: farmerId },
        include: { user: true },
      }),
      prisma.farmerWithdrawal.findMany({
        where: { farmerId },
        orderBy: { requestedAt: 'desc' },
      }),
    ]);

    const docs = (farmerProfile?.verificationDocuments as any) || {};
    const dbRefs = new Set(dbWithdrawals.map((w) => w.reference));
    const legacyWithdrawals: any[] = (Array.isArray(docs.withdrawals) ? docs.withdrawals : []).filter(
      (lw: any) => !lw.reference || !dbRefs.has(lw.reference)
    );
    const withdrawals: any[] = [
      ...dbWithdrawals.map((w) => ({
        id: w.id,
        reference: w.reference,
        amount: Number(w.amount),
        destination: w.destination,
        status: w.status === 'COMPLETED' ? 'Transferred' : w.status,
        rawStatus: w.status,
        date: w.requestedAt.toISOString(),
      })),
      ...legacyWithdrawals,
    ];

    let completedRevenue = 0;
    let pendingRevenue = 0;
    const transactions: any[] = [];

    for (const item of orderItems) {
      const amount = Number(item.subtotal || Number(item.agreedUnitPrice) * Number(item.quantity));
      const isDelivered = item.order?.status === 'DELIVERED';
      const isPending = ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT'].includes(item.order?.status);

      if (isDelivered) {
        completedRevenue += amount;
      } else if (isPending) {
        pendingRevenue += amount;
      }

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
        amount: `+ ETB ${amount.toLocaleString()}`,
        rawAmount: amount,
        status: isDelivered ? 'Completed' : (item.order?.deliveryJob?.status || 'Pending Clearance'),
      });
    }

    let totalWithdrawn = 0;
    for (const w of withdrawals) {
      if (w.rawStatus !== 'REJECTED') {
        totalWithdrawn += Number(w.amount || 0);
      }
      transactions.unshift({
        id: w.id || `tx-wd-${Date.now()}`,
        type: `Payout (${w.destination || 'Telebirr'})`,
        orderId: `Settlement Ref #${w.reference || 'ETH'}`,
        date: w.date
          ? new Date(w.date).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Recent',
        amount: `- ETB ${Number(w.amount).toLocaleString()}`,
        rawAmount: -Number(w.amount),
        status: w.status || 'Transferred',
      });
    }

    const availableBalance = Math.max(0, Number((completedRevenue - totalWithdrawn).toFixed(2)));

    return res.json({
      success: true,
      data: {
        availableBalance,
        pendingSettlement: Number(pendingRevenue.toFixed(2)),
        lifetimeRevenue: Number(completedRevenue.toFixed(2)),
        totalWithdrawn: Number(totalWithdrawn.toFixed(2)),
        transactions,
        payoutDestination: (farmerProfile as any)?.defaultPayoutConfig || docs.settings?.defaultPayout || {
          type: 'TELEBIRR',
          account: farmerProfile?.user?.phone || '+251 911 234 567',
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/farmer/withdraw
 * Submits an atomic, balance-verified farmer withdrawal request persisted in FarmerWithdrawal.
 */
export async function requestFarmerWithdrawal(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const { amount, destination, accountNumber } = req.body;

    const withdrawAmount = Number(amount);
    if (!Number.isFinite(withdrawAmount) || withdrawAmount <= 0) {
      return res.status(400).json({
        success: false,
        error: { field: 'amount', message: 'A valid positive withdrawal amount is required.' },
      });
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const farmerProfile = await tx.farmerProfile.findFirst({ where: { userId: farmerId } });
        if (!farmerProfile) {
          throw Object.assign(new Error('Farmer profile not found.'), { status: 404 });
        }
        if (farmerProfile.verificationStatus !== 'VERIFIED') {
          throw Object.assign(
            new Error('Your farm account must be verified before requesting payouts.'),
            { status: 403 }
          );
        }

        const [deliveredItems, existingWithdrawals] = await Promise.all([
          tx.orderItem.findMany({
            where: { listing: { farmerId }, order: { status: 'DELIVERED' } },
            select: { subtotal: true, agreedUnitPrice: true, quantity: true },
          }),
          tx.farmerWithdrawal.findMany({
            where: { farmerId, status: { not: 'REJECTED' } },
            select: { reference: true, amount: true },
          }),
        ]);

        const docs = (farmerProfile.verificationDocuments as any) || {};
        const dbRefs = new Set(existingWithdrawals.map((w) => w.reference));
        const legacyWithdrawals: any[] = (Array.isArray(docs.withdrawals) ? docs.withdrawals : []).filter(
          (lw: any) => !lw.reference || !dbRefs.has(lw.reference)
        );

        const completedRevenue = deliveredItems.reduce(
          (sum, it) => sum + Number(it.subtotal || Number(it.agreedUnitPrice) * Number(it.quantity)),
          0
        );
        const totalWithdrawn =
          existingWithdrawals.reduce((sum, w) => sum + Number(w.amount), 0) +
          legacyWithdrawals.reduce((sum, w) => sum + Number(w.amount || 0), 0);

        const availableBalance = Math.max(0, Number((completedRevenue - totalWithdrawn).toFixed(2)));
        if (withdrawAmount > availableBalance + 0.001) {
          throw Object.assign(
            new Error(
              `Insufficient settled balance for withdrawal. Requested ETB ${withdrawAmount.toLocaleString()}, available ETB ${availableBalance.toLocaleString()}.`
            ),
            { status: 400, code: 'INSUFFICIENT_BALANCE' }
          );
        }

        const reference = `WD-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
        const created = await tx.farmerWithdrawal.create({
          data: {
            farmerId,
            reference,
            amount: withdrawAmount,
            destination: String(destination || 'Telebirr').trim(),
            accountNumber: accountNumber ? String(accountNumber).trim() : null,
            status: 'COMPLETED',
            processedAt: new Date(),
          },
        });

        return {
          id: created.id,
          reference: created.reference,
          amount: Number(created.amount),
          destination: created.destination,
          status: 'Transferred',
          date: created.requestedAt.toISOString(),
          remainingBalance: Number((availableBalance - withdrawAmount).toFixed(2)),
        };
      },
      { isolationLevel: 'Serializable', maxWait: 10000, timeout: 15000 }
    );

    NotificationService.notifyUserLogisticsEvent({
      userId: farmerId,
      title: 'Withdrawal Processed',
      message: `ETB ${withdrawAmount.toLocaleString()} payout (${result.reference}) to ${result.destination} has been initiated.`,
      type: 'FARMER_WITHDRAWAL',
      metadata: { withdrawalId: result.id, reference: result.reference, amount: withdrawAmount },
      sendSms: true,
    });

    return res.json({
      success: true,
      message: `ETB ${withdrawAmount.toLocaleString()} successfully transferred to ${result.destination}.`,
      data: result,
    });
  } catch (error: any) {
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
export async function getFarmerDeliveries(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;

    let jobs: any[] = [];
    try {
      jobs = await prisma.deliveryJob.findMany({
        where: {
          order: {
            items: {
              some: {
                listing: { farmerId },
              },
            },
          },
        },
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
      });
    } catch (err: any) {
      console.warn('[Prisma getFarmerDeliveries fallback]:', err?.message);
    }

    const formatted = jobs.map((j) => {
      const farmerItem = j.order.items.find((i: any) => i.listing?.farmerId === farmerId) || j.order.items[0];
      return {
        id: j.id,
        orderNumber: `#AG-${j.orderId.slice(-4).toUpperCase()}`,
        product: farmerItem?.listing?.name
          ? `${farmerItem.listing.name} (${Number(farmerItem.quantity)} ${farmerItem.listing.unit || 'kg'})`
          : 'Farm Harvest',
        quantity: `${Number(farmerItem?.quantity || 1)} ${farmerItem?.listing?.unit || 'kg'}`,
        courierName: j.worker?.fullName || 'Assigned Courier',
        courierPhone: j.worker?.phone || '+251 911 000 000',
        vehicle: j.worker?.deliveryProfile
          ? `${j.worker.deliveryProfile.vehicleType} (${j.worker.deliveryProfile.capacityKg || 50} kg)`
          : 'Courier Vehicle',
        origin: j.pickupAddress || 'Farm Gate',
        destination: j.dropoffAddress || 'Customer Address',
        status: j.status,
        eta: j.status === 'DELIVERED' ? 'Completed' : '30 mins',
      };
    });

    return res.json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/reviews
 * Retrieves reviews received by the farmer.
 */
export async function getFarmerReviews(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;

    let reviews: any[] = [];
    try {
      reviews = await prisma.review.findMany({
        where: {
          OR: [
            { targetUserId: farmerId },
            { listing: { farmerId } },
          ],
        },
        include: {
          reviewer: true,
          listing: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    } catch (err: any) {
      console.warn('[Prisma getFarmerReviews fallback]:', err?.message);
    }

    const formatted = reviews.map((r) => {
      const comment = r.comment || '';
      let reply: string | null = r.reply || null;
      let cleanComment = comment;

      if (comment.includes('[Farmer Reply]:')) {
        const parts = comment.split('[Farmer Reply]:');
        cleanComment = (parts[0] ?? '').trim();
        if (!reply) reply = (parts[1] ?? '').trim();
      }

      return {
        id: r.id,
        buyer: r.reviewer?.fullName || 'Valued Buyer',
        product: r.listing?.name || 'Produce Harvest',
        rating: r.rating || 5,
        date: new Date(r.createdAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        comment: cleanComment || 'High quality fresh farm produce.',
        reply,
        repliedAt: r.repliedAt,
      };
    });

    const distribution: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let ratingSum = 0;
    for (const item of formatted) {
      const clamped = Math.min(5, Math.max(1, Math.round(Number(item.rating) || 5)));
      distribution[clamped] = (distribution[clamped] || 0) + 1;
      ratingSum += Number(item.rating) || 5;
    }
    const averageRating =
      formatted.length > 0 ? Number((ratingSum / formatted.length).toFixed(2)) : 0;

    return res.json({
      success: true,
      count: formatted.length,
      summary: {
        averageRating,
        totalReviews: formatted.length,
        distribution,
      },
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/farmer/reviews/:id/reply
 * Submits a single public farmer response to a buyer review.
 * Duplicate replies are strictly rejected on the backend.
 */
export async function replyFarmerReview(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const rawId = req.params.id;
    const reviewId = Array.isArray(rawId) ? rawId[0] : rawId;
    const { reply } = req.body;

    if (!reviewId || !reply?.trim()) {
      return res.status(400).json({
        success: false,
        error: { message: 'Review ID and non-empty reply are required.' },
      });
    }

    const cleanReply = reply.trim();
    if (cleanReply.length > 1500) {
      return res.status(400).json({
        success: false,
        error: { field: 'reply', message: 'Reply cannot exceed 1,500 characters.' },
      });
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

    const hasLegacyReply = Boolean(review.comment && review.comment.includes('[Farmer Reply]:'));
    if ((review.reply && review.reply.trim().length > 0) || hasLegacyReply) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'REPLY_ALREADY_EXISTS',
          message: 'You have already replied to this review. Only one reply per review is permitted.',
        },
      });
    }

    const repliedAt = new Date();
    const atomicUpdate = await prisma.review.updateMany({
      where: {
        id: reviewId,
        reply: null,
      },
      data: {
        reply: cleanReply,
        repliedAt,
      },
    });

    if (atomicUpdate.count === 0) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'REPLY_ALREADY_EXISTS',
          message: 'You have already replied to this review. Only one reply per review is permitted.',
        },
      });
    }

    return res.json({
      success: true,
      message: 'Reply submitted successfully.',
      data: { id: reviewId, reply: cleanReply, repliedAt },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/profile
 * Retrieves the complete authenticated farmer profile without exposing private verification documents.
 */
export async function getFarmerProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const [user, profile] = await Promise.all([
      prisma.user.findUnique({
        where: { id: farmerId },
        include: { userProfile: { select: { avatarUrl: true } } },
      }),
      prisma.farmerProfile.findFirst({
        where: { userId: farmerId },
        include: { market: { select: { id: true, name: true } } },
      }),
    ]);

    if (!user || !profile) {
      return res.status(404).json({ success: false, error: { message: 'Farmer profile not found.' } });
    }

    return res.json({
      success: true,
      data: buildSanitizedFarmerProfilePayload(user, profile),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/farmer/profile
 * Updates allowed farmer identity, farm, location, and product category metadata.
 */
export async function updateFarmerProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const {
      farmName,
      farmDescription,
      fullName,
      email,
      phone,
      region,
      zone,
      woreda,
      kebele,
      farmAddress,
      farmSizeHectares,
      isOrganic,
      productCategories,
      specialties,
      certifications,
      farmLatitude,
      farmLongitude,
    } = req.body;

    const farmerProfile = await prisma.farmerProfile.findFirst({ where: { userId: farmerId } });
    if (!farmerProfile) {
      return res.status(404).json({ success: false, error: { message: 'Farmer profile not found.' } });
    }

    if (fullName !== undefined && (!String(fullName).trim() || String(fullName).trim().length < 2)) {
      return res.status(400).json({ success: false, error: { field: 'fullName', message: 'Full name must be at least 2 characters.' } });
    }

    if (farmName !== undefined && (!String(farmName).trim() || String(farmName).trim().length < 2)) {
      return res.status(400).json({ success: false, error: { field: 'farmName', message: 'Farm name must be at least 2 characters.' } });
    }

    let cleanEmail: string | null | undefined;
    if (email !== undefined) {
      const trimmed = String(email).trim().toLowerCase();
      if (trimmed) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
          return res.status(400).json({ success: false, error: { field: 'email', message: 'Please enter a valid email address.' } });
        }
        const dupEmail = await prisma.user.findFirst({ where: { email: trimmed, id: { not: farmerId } }, select: { id: true } });
        if (dupEmail) {
          return res.status(409).json({ success: false, error: { field: 'email', message: 'That email address is already registered to another account.' } });
        }
        cleanEmail = trimmed;
      } else {
        cleanEmail = null;
      }
    }

    let cleanPhone: string | undefined;
    if (phone !== undefined) {
      const trimmed = String(phone).trim();
      if (!/^\+?[\d\s\-()]{8,20}$/.test(trimmed)) {
        return res.status(400).json({ success: false, error: { field: 'phone', message: 'Please enter a valid phone number.' } });
      }
      const dupPhone = await prisma.user.findFirst({ where: { phone: trimmed, id: { not: farmerId } }, select: { id: true } });
      if (dupPhone) {
        return res.status(409).json({ success: false, error: { field: 'phone', message: 'That phone number is already associated with another account.' } });
      }
      cleanPhone = trimmed;
    }

    let parsedFarmSize: number | undefined;
    if (farmSizeHectares !== undefined && farmSizeHectares !== null && farmSizeHectares !== '') {
      const num = Number(farmSizeHectares);
      if (!Number.isFinite(num) || num <= 0 || num > 100000) {
        return res.status(400).json({ success: false, error: { field: 'farmSizeHectares', message: 'Farm size must be a positive number of hectares.' } });
      }
      parsedFarmSize = num;
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: farmerId },
        data: {
          ...(fullName !== undefined ? { fullName: String(fullName).trim() } : {}),
          ...(cleanPhone !== undefined ? { phone: cleanPhone } : {}),
          ...(cleanEmail !== undefined ? { email: cleanEmail } : {}),
        },
      }),
      prisma.farmerProfile.update({
        where: { id: farmerProfile.id },
        data: {
          ...(farmName !== undefined ? { farmName: String(farmName).trim() } : {}),
          ...(farmDescription !== undefined ? { farmDescription: String(farmDescription).trim() || null } : {}),
          ...(region !== undefined ? { region: String(region).trim() || null } : {}),
          ...(zone !== undefined ? { zone: String(zone).trim() || null } : {}),
          ...(woreda !== undefined ? { woreda: String(woreda).trim() || null } : {}),
          ...(kebele !== undefined ? { kebele: String(kebele).trim() || null } : {}),
          ...(farmAddress !== undefined ? { farmAddress: String(farmAddress).trim() || null } : {}),
          ...(parsedFarmSize !== undefined ? { farmSizeHectares: parsedFarmSize } : {}),
          ...(isOrganic !== undefined ? { isOrganic: Boolean(isOrganic) } : {}),
          ...(farmLatitude !== undefined && Number.isFinite(Number(farmLatitude)) ? { farmLatitude: Number(farmLatitude) } : {}),
          ...(farmLongitude !== undefined && Number.isFinite(Number(farmLongitude)) ? { farmLongitude: Number(farmLongitude) } : {}),
          ...(Array.isArray(productCategories)
            ? { productCategories: productCategories.map((c: any) => String(c).trim()).filter(Boolean) }
            : {}),
          ...(Array.isArray(specialties)
            ? { specialties: specialties.map((s: any) => String(s).trim()).filter(Boolean) }
            : {}),
          ...(Array.isArray(certifications)
            ? { certifications: certifications.map((c: any) => String(c).trim()).filter(Boolean) }
            : {}),
        },
      }),
    ]);

    const [updatedUser, updatedProfile] = await Promise.all([
      prisma.user.findUnique({
        where: { id: farmerId },
        include: { userProfile: { select: { avatarUrl: true } } },
      }),
      prisma.farmerProfile.findFirst({
        where: { userId: farmerId },
        include: { market: { select: { id: true, name: true } } },
      }),
    ]);

    return res.json({
      success: true,
      message: 'Farm profile updated successfully.',
      data: buildSanitizedFarmerProfilePayload(updatedUser, updatedProfile),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/settings
 * Retrieves farmer notification and default payout preferences.
 */
export async function getFarmerSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const [farmerProfile, user] = await Promise.all([
      prisma.farmerProfile.findFirst({ where: { userId: farmerId } }),
      prisma.user.findUnique({ where: { id: farmerId }, select: { phone: true } }),
    ]);

    const docs = (farmerProfile?.verificationDocuments as any) || {};
    const notifPrefs = (farmerProfile?.notificationPreferences as any) || docs.settings || {};
    const defaultPayout = (farmerProfile?.defaultPayoutConfig as any) || docs.settings?.defaultPayout || {
      method: 'TELEBIRR',
      account: user?.phone || '+251 911 234 567',
    };

    const settings = {
      smsOnNewOrder: notifPrefs.smsOnNewOrder ?? true,
      courierArrivalNotice: notifPrefs.courierArrivalNotice ?? true,
      marketIntelligenceUpdates: notifPrefs.marketIntelligenceUpdates ?? true,
      defaultPayout,
    };

    return res.json({
      success: true,
      data: settings,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/farmer/settings
 * Saves farmer notification and default payout preferences.
 */
export async function updateFarmerSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const { smsOnNewOrder, courierArrivalNotice, marketIntelligenceUpdates, defaultPayout } = req.body;

    const [farmerProfile, user] = await Promise.all([
      prisma.farmerProfile.findFirst({ where: { userId: farmerId } }),
      prisma.user.findUnique({ where: { id: farmerId }, select: { phone: true } }),
    ]);

    if (!farmerProfile) {
      return res.status(404).json({ success: false, error: { message: 'Farmer profile not found.' } });
    }

    const docs = (farmerProfile.verificationDocuments as any) || {};
    const existingPrefs = (farmerProfile.notificationPreferences as any) || docs.settings || {};
    const notificationPreferences = {
      smsOnNewOrder: typeof smsOnNewOrder === 'boolean' ? smsOnNewOrder : existingPrefs.smsOnNewOrder ?? true,
      courierArrivalNotice: typeof courierArrivalNotice === 'boolean' ? courierArrivalNotice : existingPrefs.courierArrivalNotice ?? true,
      marketIntelligenceUpdates: typeof marketIntelligenceUpdates === 'boolean' ? marketIntelligenceUpdates : existingPrefs.marketIntelligenceUpdates ?? true,
    };
    const nextDefaultPayout =
      defaultPayout ||
      (farmerProfile.defaultPayoutConfig as any) ||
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
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/farmer/upload-image
 * Uploads a verified farmer product image to Cloudinary.
 */
export async function uploadProductImage(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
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
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/products/images/:filename
 * Public read-only endpoint to serve persisted product catalog images from memory, disk, or Cloudinary.
 */
export async function serveProductImage(req: Request, res: Response, next: NextFunction) {
  try {
    const rawFilename = req.params.filename;
    const filename = Array.isArray(rawFilename) ? rawFilename[0] : rawFilename;
    if (!filename || typeof filename !== 'string' || filename.includes('..') || filename.includes('/')) {
      return res.status(400).json({ success: false, error: { message: 'Invalid image filename.' } });
    }

    const nameWithoutExt = filename.replace(/\.[^/.]+$/, '');
    const publicId = `agrimarket/products/${nameWithoutExt}`;

    const memoryAsset = inMemoryAssetStore.get(publicId);
    if (memoryAsset) {
      res.setHeader('Content-Type', memoryAsset.mime);
      res.setHeader('Content-Length', memoryAsset.bytes);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.end(memoryAsset.buffer);
    }

    const localAsset = readLocalFallbackAsset(filename, ['products']);
    if (localAsset) {
      res.setHeader('Content-Type', localAsset.mime);
      res.setHeader('Content-Length', localAsset.bytes);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.end(localAsset.buffer);
    }

    if (isCloudinaryConfigured()) {
      const redirectUrl = cloudinary.url(publicId, { secure: true, resource_type: 'image' });
      return res.redirect(302, redirectUrl);
    }

    return res.status(404).json({
      success: false,
      error: { field: 'filename', message: 'Product image could not be found.' },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/farmer/notifications
 */
export async function getFarmerNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const notifications = await prisma.notification.findMany({
      where: { userId: farmerId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    return res.json({ success: true, data: notifications });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/farmer/notifications/:id/read
 */
export async function markFarmerNotificationRead(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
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
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/farmer/support
 */
export async function submitFarmerSupportTicket(req: Request, res: Response, next: NextFunction) {
  try {
    const farmerId = req.auth!.sub;
    const { subject, message, category, orderId } = req.body;
    if (!subject || !message || !String(subject).trim() || !String(message).trim()) {
      return res.status(400).json({
        success: false,
        error: { message: 'Subject and message are required.' },
      });
    }
    const ticket = await prisma.supportTicket.create({
      data: {
        buyerId: farmerId,
        orderId: orderId ? String(orderId) : null,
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
  } catch (error) {
    next(error);
  }
}

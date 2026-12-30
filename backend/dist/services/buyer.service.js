import { RatingTargetRole } from '@prisma/client';
import prisma from '../config/prisma.js';
import { RatingService } from './rating.service.js';
import { ValidationError, ForbiddenError, NotFoundError, BusinessRuleError, ConflictError, } from '../utils/errors.js';
import { dispatchOrder } from './dispatch.service.js';
import { shipmentService } from './logistics/shipment.service.js';
import { evaluateFulfillmentEligibility } from './logistics/fulfillment.service.js';
import { calculateTransportQuotation, verifyQuotationToken } from './logistics/pricing.service.js';
import { inventoryService } from './logistics/inventory.service.js';
import { getActiveLogisticsPolicy, resolveCityByCoordinatesOrName } from './logistics/policy.service.js';
import { calculateOrderPricingBreakdown, getPlatformSettings } from './governance.service.js';
import { allocateChildOrderShares } from './financial-ledger.service.js';
import { syncParentOrderStatus } from './order-hierarchy.service.js';
import { NotificationService } from './notification.service.js';
import { geospatialService } from './geospatial.service.js';
import { haversineMeters, locationService } from './location.service.js';
import { resolveCategoryImage, resolveRealMediaUrl } from './category.service.js';
import { estimateItemWeightKg } from '../utils/cargoWeight.js';
import crypto from 'crypto';
// ─── Mathematical Helpers ─────────────────────────────────────
/** Haversine formula: calculate straight-line distance in km between two lat/lng coordinates */
export function haversineKm(lat1, lon1, lat2, lon2) {
    return Number((haversineMeters(lat1, lon1, lat2, lon2) / 1000).toFixed(1));
}
/**
 * Formats an exact kilometer measurement as an approximate range between two bounds
 * so public product and farmer discovery communicates proximity without exposing exact GPS locations.
 */
export function formatDistanceRangeKm(distanceKm) {
    if (!Number.isFinite(distanceKm) || distanceKm < 0)
        return 'Distance unavailable';
    if (distanceKm < 1)
        return '0–1 km';
    if (distanceKm < 2)
        return '1–2 km';
    if (distanceKm < 5)
        return '2–5 km';
    if (distanceKm < 10)
        return '5–10 km';
    if (distanceKm < 25)
        return '10–25 km';
    if (distanceKm < 50)
        return '25–50 km';
    if (distanceKm < 100)
        return '50–100 km';
    const bandStart = Math.floor(distanceKm / 50) * 50;
    return `${bandStart}–${bandStart + 50} km`;
}
/** 1. Get Buyer Dashboard Overview */
export async function getBuyerDashboardOverview(ctx, userLat, userLng) {
    let lat = userLat;
    let lng = userLng;
    if (lat === undefined || lng === undefined) {
        const live = await locationService.getLatestUserLocation(ctx.userId, 'BUYER').catch(() => null);
        if (live?.latestLocation) {
            lat = live.latestLocation.latitude;
            lng = live.latestLocation.longitude;
        }
        else {
            const buyerPref = await prisma.buyerProfile.findUnique({
                where: { userId: ctx.userId },
                select: { preferredLatitude: true, preferredLongitude: true },
            });
            if (buyerPref?.preferredLatitude != null && buyerPref?.preferredLongitude != null) {
                lat = buyerPref.preferredLatitude;
                lng = buyerPref.preferredLongitude;
            }
        }
    }
    const resolvedLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : 9.0125;
    const resolvedLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : 38.7636;
    const [buyerUser, dbOrders, dbSaved, dbNotifs, nearbyFarmers, categories] = await Promise.all([
        prisma.user.findUnique({
            where: { id: ctx.userId },
            select: {
                fullName: true,
                role: true,
                userProfile: { select: { avatarUrl: true, preferredLanguage: true, orderSmsUpdates: true } },
            },
        }),
        prisma.order.findMany({
            where: { buyerId: ctx.userId },
            include: {
                items: true,
                deliveryJob: true,
                payment: true,
            },
            orderBy: { createdAt: 'desc' },
        }),
        prisma.savedFarmer.count({ where: { buyerId: ctx.userId } }),
        prisma.notification.count({ where: { userId: ctx.userId, readAt: null } }),
        getNearbyFarmers(resolvedLat, resolvedLng, undefined, ctx.userId),
        getCategories(),
    ]);
    const totalOrders = dbOrders.length;
    const ongoingDeliveries = dbOrders.filter((o) => ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT'].includes(o.status)).length;
    const totalSpent = dbOrders
        .filter((o) => o.status !== 'CANCELLED' && o.status !== 'REFUNDED')
        .reduce((sum, o) => sum + Number(o.totalAmount), 0);
    const recentOrders = dbOrders.slice(0, 3).map((o) => ({
        id: o.id,
        orderNumber: `#AGRI-${o.id.slice(-6).toUpperCase()}`,
        status: o.status,
        deliveryAddress: o.deliveryAddress,
        totalAmount: Number(o.totalAmount),
        createdAt: o.createdAt,
        items: o.items.map((i) => ({
            id: i.id,
            listingId: i.listingId,
            productName: i.listingSnapshot?.name || 'Farm Produce',
            quantity: Number(i.quantity),
            agreedUnitPrice: Number(i.agreedUnitPrice),
            subtotal: Number(i.subtotal),
            imageUrl: i.listingSnapshot?.imageUrl || null,
        })),
    }));
    const fullName = buyerUser?.fullName || 'Customer';
    const firstName = fullName.split(' ')[0] || 'Customer';
    return {
        metrics: {
            totalOrders,
            totalOrdersChange: null,
            ongoingDeliveries,
            ongoingStatus: 'in progress',
            savedFarmers: dbSaved,
            savedFarmersStatus: 'near you',
            totalSpent: `ETB ${totalSpent.toLocaleString()}`,
            totalSpentNumeric: totalSpent,
            totalSpentChange: null,
        },
        nearbyFarmers: nearbyFarmers.slice(0, 3),
        popularCategories: categories.filter((c) => c.id !== 'all'),
        recentOrders,
        unreadNotificationsCount: dbNotifs,
        buyerProfile: {
            fullName,
            role: buyerUser?.role || 'BUYER',
            avatarUrl: buyerUser?.userProfile?.avatarUrl ?? null,
            preferredLanguage: buyerUser?.userProfile?.preferredLanguage ?? 'en',
            orderSmsUpdates: typeof buyerUser?.userProfile?.orderSmsUpdates === 'boolean'
                ? buyerUser.userProfile.orderSmsUpdates
                : true,
            greeting: `Good day, ${firstName}!`,
            subtitle: 'Fresh products. Local farmers. Better food.',
        },
    };
}
/** 2. Core Business Rule: Nearest Eligible Farmer First (PostGIS ST_DWithin + ST_Distance) */
export async function getNearbyFarmers(userLat, userLng, maxRadiusKm, buyerId) {
    const radiusKm = typeof maxRadiusKm === 'number' && Number.isFinite(maxRadiusKm) && maxRadiusKm > 0
        ? maxRadiusKm
        : 2000;
    const nearbyResult = await geospatialService.findNearbyFarmers({
        latitude: userLat,
        longitude: userLng,
        radiusKm,
        limit: 200,
        verifiedOnly: true,
        bypassCache: true,
        bypassMaxRadiusClamp: true,
    });
    if (nearbyResult.farmers.length === 0)
        return [];
    const matchedProfileIds = nearbyResult.farmers.map((f) => f.farmerProfileId);
    const farmers = await prisma.farmerProfile.findMany({
        where: { id: { in: matchedProfileIds } },
        include: {
            user: { select: { id: true, fullName: true, userProfile: { select: { avatarUrl: true } } } },
            productListings: {
                where: { status: 'ACTIVE', stockQuantity: { gt: 0 }, category: { isActive: true } },
                orderBy: { createdAt: 'desc' },
                select: {
                    id: true,
                    name: true,
                    pricePerUnit: true,
                    unit: true,
                    images: {
                        orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
                        take: 1,
                        select: { url: true },
                    },
                    category: { select: { slug: true, iconUrl: true } },
                },
            },
            market: { include: { city: true } },
        },
    });
    if (farmers.length === 0)
        return [];
    const profileMap = new Map(farmers.map((f) => [f.id, f]));
    const farmerUserIds = farmers.map((f) => f.userId);
    const [ratingMap, savedRows] = await Promise.all([
        RatingService.getFarmerSummariesBatch(farmerUserIds),
        buyerId
            ? prisma.savedFarmer.findMany({
                where: { buyerId, farmerId: { in: farmerUserIds } },
                select: { farmerId: true },
            })
            : Promise.resolve([]),
    ]);
    const savedSet = new Set(savedRows.map((s) => s.farmerId));
    return nearbyResult.farmers
        .map((match) => {
        const f = profileMap.get(match.farmerProfileId);
        if (!f)
            return null;
        const dist = Number(match.straightLineDistanceKm.toFixed(1));
        const distanceRange = formatDistanceRangeKm(dist);
        const prices = f.productListings.map((p) => Number(p.pricePerUnit));
        const units = Array.from(new Set(f.productListings.map((p) => (p.unit || '').trim()).filter(Boolean)));
        const unitSuffix = units.length === 1 ? `/${units[0]}` : '';
        const minPrice = prices.length ? Math.min(...prices) : 0;
        const maxPrice = prices.length ? Math.max(...prices) : 0;
        const productsList = f.productListings.map((p) => p.name);
        const productThumbnails = f.productListings.slice(0, 6).map((p) => ({
            id: p.id,
            name: p.name,
            imageUrl: resolveRealMediaUrl(p.images[0]?.url),
        }));
        const cityLabel = f.market?.city?.name || f.region || 'Ethiopia';
        const ratingStats = ratingMap.get(f.userId);
        const reviewsCount = ratingStats?.totalReviews || 0;
        const rating = ratingStats?.averageRating ?? 0;
        return {
            id: f.userId,
            profileId: f.id,
            name: f.user.fullName,
            farmName: f.farmName || f.user.fullName,
            isVerified: f.verificationStatus === 'VERIFIED',
            locationName: cityLabel,
            distanceKm: dist,
            distanceDisplay: `${dist} km`,
            distanceRangeDisplay: distanceRange,
            locationSubtitle: `${distanceRange} · ${cityLabel}`,
            rating,
            averageRating: ratingStats?.averageRating ?? null,
            reviewsCount,
            productsList,
            productThumbnails,
            activeProductsCount: f.productListings.length,
            productsSummary: productsList.length ? productsList.join(', ') : 'No active produce listings',
            minPrice,
            maxPrice,
            priceRangeDisplay: prices.length === 0
                ? 'Price unavailable'
                : minPrice === maxPrice
                    ? `ETB ${minPrice}${unitSuffix}`
                    : `ETB ${minPrice} - ${maxPrice}${unitSuffix}`,
            isSaved: savedSet.has(f.userId),
            avatarUrl: resolveRealMediaUrl(f.user.userProfile?.avatarUrl),
        };
    })
        .filter((f) => f !== null);
}
/** 3. Browse Products: Nearest-First by default with optional sorting */
function buildProductSearchWhere(options) {
    const query = options.search?.toLowerCase().trim();
    const cat = options.category?.toLowerCase().trim();
    const andFilters = [
        { status: 'ACTIVE' },
        { stockQuantity: { gt: 0 } },
        { category: { isActive: true } },
        { farmerProfile: { verificationStatus: 'VERIFIED' } },
    ];
    if (cat && cat !== 'all') {
        andFilters.push({
            OR: [
                { categoryId: options.category },
                { category: { slug: cat } },
                { category: { name: { contains: options.category, mode: 'insensitive' } } },
            ],
        });
    }
    if (query) {
        andFilters.push({
            OR: [
                { name: { contains: query, mode: 'insensitive' } },
                { description: { contains: query, mode: 'insensitive' } },
                { farmer: { fullName: { contains: query, mode: 'insensitive' } } },
            ],
        });
    }
    if (options.minPrice !== undefined || options.maxPrice !== undefined) {
        const priceRange = {};
        if (options.minPrice !== undefined)
            priceRange.gte = options.minPrice;
        if (options.maxPrice !== undefined)
            priceRange.lte = options.maxPrice;
        andFilters.push({ pricePerUnit: priceRange });
    }
    return { AND: andFilters };
}
export async function countSearchProducts(options) {
    return prisma.productListing.count({ where: buildProductSearchWhere(options) });
}
export async function searchProducts(options) {
    const userLat = typeof options.userLat === 'number' && Number.isFinite(options.userLat) ? options.userLat : 9.0125;
    const userLng = typeof options.userLng === 'number' && Number.isFinite(options.userLng) ? options.userLng : 38.7636;
    const page = typeof options.page === 'number' && Number.isFinite(options.page) && options.page > 0 ? Math.floor(options.page) : 1;
    const limit = typeof options.limit === 'number' && Number.isFinite(options.limit) && options.limit > 0
        ? Math.min(100, Math.floor(options.limit))
        : undefined;
    const isPriceSqlSort = options.sortBy === 'price_asc' || options.sortBy === 'price_desc';
    const dbQueryArgs = {
        where: buildProductSearchWhere(options),
        include: {
            images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
            category: true,
            farmer: { select: { id: true, fullName: true } },
            farmerProfile: { include: { market: { include: { city: true } } } },
        },
    };
    if (isPriceSqlSort) {
        dbQueryArgs.orderBy = { pricePerUnit: options.sortBy === 'price_asc' ? 'asc' : 'desc' };
        if (limit) {
            dbQueryArgs.take = limit;
            dbQueryArgs.skip = (page - 1) * limit;
        }
        else {
            dbQueryArgs.take = 100;
        }
    }
    else {
        // Bounded query cap when in-process Haversine distance or composite rating sort is active
        dbQueryArgs.orderBy = { createdAt: 'desc' };
        dbQueryArgs.take = limit ? Math.min(250, Math.max(limit * page, 100)) : 250;
    }
    const dbListings = (await prisma.productListing.findMany(dbQueryArgs));
    if (dbListings.length === 0)
        return [];
    const farmerIds = Array.from(new Set(dbListings.map((l) => l.farmerId)));
    const ratingMap = await RatingService.getFarmerSummariesBatch(farmerIds);
    const geoCache = new Map();
    const mapped = await Promise.all(dbListings.map(async (l) => {
        const dist = haversineKm(userLat, userLng, l.pickupLatitude, l.pickupLongitude);
        const distanceRange = formatDistanceRangeKm(dist);
        const explicitCity = l.farmerProfile?.market?.city?.name;
        const geoKey = explicitCity || `${l.pickupLatitude.toFixed(3)}:${l.pickupLongitude.toFixed(3)}`;
        let geoPromise = geoCache.get(geoKey);
        if (!geoPromise) {
            geoPromise = explicitCity
                ? Promise.resolve({ cityName: explicitCity })
                : resolveCityByCoordinatesOrName({
                    latitude: l.pickupLatitude,
                    longitude: l.pickupLongitude,
                });
            geoCache.set(geoKey, geoPromise);
        }
        const geo = await geoPromise;
        const stockQty = Number(l.stockQuantity);
        const reservedQty = Number(l.reservedQuantity || 0);
        const rSummary = ratingMap.get(l.farmerId);
        const ratingStats = {
            rating: rSummary?.averageRating ?? 0,
            reviewsCount: rSummary?.totalReviews || 0,
        };
        return {
            id: l.id,
            name: l.name,
            cropName: l.name,
            farmerId: l.farmerId,
            farmerName: l.farmer.fullName,
            farmName: l.farmerProfile?.farmName || l.farmer.fullName,
            categoryId: l.categoryId,
            categoryName: l.category?.name || 'Produce',
            categorySlug: l.category?.slug || null,
            description: l.description || '',
            pricePerUnit: Number(l.pricePerUnit),
            price: Number(l.pricePerUnit),
            unit: l.unit,
            stockQuantity: stockQty,
            reservedQuantity: reservedQty,
            availableStock: Math.max(0, stockQty - reservedQty),
            minOrderQty: Number(l.minOrderQty),
            minBulkOrderQty: l.minBulkOrderQty ? Number(l.minBulkOrderQty) : null,
            cargoVolumePerUnitM3: l.cargoVolumePerUnitM3 || 0.003,
            handlingRequirement: l.handlingRequirement,
            originCity: geo.cityName,
            qualityGrade: l.qualityGrade,
            harvestDate: l.harvestDate ? l.harvestDate.toISOString() : null,
            farmerVerified: l.farmerProfile?.verificationStatus === 'VERIFIED',
            distanceKm: dist,
            distanceDisplay: distanceRange,
            distanceRangeDisplay: distanceRange,
            locationRangeDisplay: `${geo.cityName} (${distanceRange})`,
            rating: ratingStats.rating,
            averageRating: rSummary?.averageRating ?? null,
            reviewsCount: ratingStats.reviewsCount,
            imageUrl: resolveRealMediaUrl(l.images[0]?.url),
            images: l.images
                .map((img) => ({
                url: resolveRealMediaUrl(img.url),
                isPrimary: img.isPrimary,
            }))
                .filter((img) => Boolean(img.url)),
            intercityEligible: l.intercityEligible,
            status: l.status,
        };
    }));
    if (options.sortBy === 'price_asc')
        mapped.sort((a, b) => a.pricePerUnit - b.pricePerUnit);
    else if (options.sortBy === 'price_desc')
        mapped.sort((a, b) => b.pricePerUnit - a.pricePerUnit);
    else if (options.sortBy === 'rating') {
        mapped.sort((a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount || a.distanceKm - b.distanceKm);
    }
    else
        mapped.sort((a, b) => a.distanceKm - b.distanceKm);
    if (limit) {
        if (isPriceSqlSort)
            return mapped;
        const offset = (page - 1) * limit;
        return mapped.slice(offset, offset + limit);
    }
    return mapped;
}
/** 3b. Single Product Details */
export async function getProductDetails(productId, userLat = 9.0125, userLng = 38.7636) {
    const safeLat = typeof userLat === 'number' && Number.isFinite(userLat) ? userLat : 9.0125;
    const safeLng = typeof userLng === 'number' && Number.isFinite(userLng) ? userLng : 38.7636;
    const listing = await prisma.productListing.findFirst({
        where: {
            id: productId,
            status: 'ACTIVE',
            category: { isActive: true },
            farmer: { isActive: true },
            farmerProfile: { verificationStatus: 'VERIFIED' },
        },
        include: {
            images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
            category: true,
            farmer: { select: { id: true, fullName: true } },
            farmerProfile: { include: { market: { include: { city: true } } } },
        },
    });
    if (!listing)
        return null;
    const [geo, ratingSummary, otherListings] = await Promise.all([
        resolveCityByCoordinatesOrName({
            cityName: listing.farmerProfile?.market?.city?.name,
            latitude: listing.pickupLatitude,
            longitude: listing.pickupLongitude,
        }),
        RatingService.getRatingSummary(listing.farmerId, RatingTargetRole.FARMER),
        prisma.productListing.findMany({
            where: {
                farmerId: listing.farmerId,
                id: { not: listing.id },
                status: 'ACTIVE',
                category: { isActive: true },
            },
            take: 4,
            include: {
                images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
                category: true,
            },
        }),
    ]);
    const dist = haversineKm(safeLat, safeLng, listing.pickupLatitude, listing.pickupLongitude);
    const distanceRange = formatDistanceRangeKm(dist);
    const stockQty = Number(listing.stockQuantity);
    const reservedQty = Number(listing.reservedQuantity || 0);
    return {
        id: listing.id,
        name: listing.name,
        cropName: listing.name,
        farmerId: listing.farmerId,
        farmerName: listing.farmer.fullName,
        farmName: listing.farmerProfile?.farmName || listing.farmer.fullName,
        farmer: {
            id: listing.farmerId,
            name: listing.farmer.fullName,
            farmName: listing.farmerProfile?.farmName || listing.farmer.fullName,
        },
        categoryId: listing.categoryId,
        categoryName: listing.category?.name || 'Produce',
        categorySlug: listing.category?.slug || null,
        description: listing.description || '',
        pricePerUnit: Number(listing.pricePerUnit),
        price: Number(listing.pricePerUnit),
        unit: listing.unit,
        stockQuantity: stockQty,
        reservedQuantity: reservedQty,
        availableStock: Math.max(0, stockQty - reservedQty),
        minOrderQty: Number(listing.minOrderQty),
        minBulkOrderQty: listing.minBulkOrderQty ? Number(listing.minBulkOrderQty) : null,
        cargoVolumePerUnitM3: listing.cargoVolumePerUnitM3 || 0.003,
        handlingRequirement: listing.handlingRequirement,
        qualityGrade: listing.qualityGrade,
        harvestDate: listing.harvestDate ? listing.harvestDate.toISOString() : null,
        farmerVerified: listing.farmerProfile?.verificationStatus === 'VERIFIED',
        originCity: geo.cityName,
        distanceKm: dist,
        distanceDisplay: distanceRange,
        distanceRangeDisplay: distanceRange,
        locationRangeDisplay: `${geo.cityName} (${distanceRange})`,
        rating: ratingSummary.averageRating ?? 0,
        averageRating: ratingSummary.averageRating,
        reviewsCount: ratingSummary.totalReviews,
        imageUrl: resolveRealMediaUrl(listing.images[0]?.url),
        images: listing.images
            .map((img) => ({ url: resolveRealMediaUrl(img.url), isPrimary: img.isPrimary }))
            .filter((img) => Boolean(img.url)),
        intercityEligible: listing.intercityEligible,
        status: listing.status,
        otherProductsFromFarmer: otherListings.map((ol) => ({
            id: ol.id,
            name: ol.name,
            pricePerUnit: Number(ol.pricePerUnit),
            unit: ol.unit,
            imageUrl: resolveRealMediaUrl(ol.images[0]?.url),
            categoryName: ol.category?.name || 'Produce',
        })),
    };
}
/** 3c. Public Farmer Profile with Listings */
export async function getFarmerProfile(farmerId, userLat = 9.0125, userLng = 38.7636, buyerId) {
    const safeLat = typeof userLat === 'number' && Number.isFinite(userLat) ? userLat : 9.0125;
    const safeLng = typeof userLng === 'number' && Number.isFinite(userLng) ? userLng : 38.7636;
    const profile = await prisma.farmerProfile.findFirst({
        where: {
            OR: [{ userId: farmerId }, { id: farmerId }],
            verificationStatus: 'VERIFIED',
            user: { isActive: true },
        },
        include: {
            user: { select: { id: true, fullName: true, userProfile: { select: { avatarUrl: true } } } },
            market: { include: { city: true } },
            productListings: {
                where: { status: 'ACTIVE', category: { isActive: true } },
                include: { images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] }, category: true },
            },
        },
    });
    if (!profile)
        return null;
    const [ratingSummary, savedRecord] = await Promise.all([
        RatingService.getRatingSummary(profile.userId, RatingTargetRole.FARMER),
        buyerId
            ? prisma.savedFarmer.findUnique({
                where: { buyerId_farmerId: { buyerId, farmerId: profile.userId } },
                select: { id: true },
            })
            : Promise.resolve(null),
    ]);
    const dist = haversineKm(safeLat, safeLng, profile.farmLatitude, profile.farmLongitude);
    const distRange = formatDistanceRangeKm(dist);
    const originCityName = profile.market?.city?.name || profile.region || 'Ethiopia';
    const products = profile.productListings.map((l) => {
        const stockQty = Number(l.stockQuantity);
        const reservedQty = Number(l.reservedQuantity || 0);
        return {
            id: l.id,
            name: l.name,
            pricePerUnit: Number(l.pricePerUnit),
            unit: l.unit,
            stockQuantity: stockQty,
            availableStock: Math.max(0, stockQty - reservedQty),
            minOrderQty: Number(l.minOrderQty),
            qualityGrade: l.qualityGrade,
            harvestDate: l.harvestDate ? l.harvestDate.toISOString() : null,
            description: l.description || '',
            intercityEligible: l.intercityEligible,
            originCity: originCityName,
            farmerVerified: profile.verificationStatus === 'VERIFIED',
            imageUrl: resolveRealMediaUrl(l.images[0]?.url),
            categoryName: l.category?.name || 'Produce',
            distanceKm: dist,
            distanceDisplay: distRange,
            distanceRangeDisplay: distRange,
        };
    });
    return {
        id: profile.userId,
        name: profile.user.fullName,
        farmName: profile.farmName,
        bio: profile.farmDescription || 'Verified agricultural producer on AgriMarket.',
        locationName: profile.market?.city?.name || profile.region || 'Ethiopia',
        region: profile.region,
        woreda: profile.woreda,
        specialties: profile.specialties || [],
        isVerified: profile.verificationStatus === 'VERIFIED',
        verificationStatus: profile.verificationStatus,
        distanceKm: dist,
        distanceDisplay: `${dist} km`,
        distanceRangeDisplay: distRange,
        rating: ratingSummary.averageRating ?? 0,
        averageRating: ratingSummary.averageRating,
        reviewsCount: ratingSummary.totalReviews,
        ratingDistribution: ratingSummary.distribution,
        isSaved: Boolean(savedRecord),
        avatarUrl: resolveRealMediaUrl(profile.user.userProfile?.avatarUrl),
        activeProductsCount: products.length,
        products,
    };
}
/** 3d. Public Categories */
export async function getCategories() {
    const categories = await prisma.category.findMany({
        where: { isActive: true },
        include: {
            _count: {
                select: {
                    productListings: {
                        where: {
                            status: 'ACTIVE',
                            stockQuantity: { gt: 0 },
                            farmerProfile: { verificationStatus: 'VERIFIED' },
                        },
                    },
                },
            },
        },
        orderBy: { name: 'asc' },
    });
    const totalCount = categories.reduce((sum, c) => sum + c._count.productListings, 0);
    return [
        {
            id: 'all',
            name: 'All Products',
            slug: 'all',
            description: 'Browse every verified farm harvest across Ethiopia.',
            count: `${totalCount} Items`,
            itemCount: totalCount,
            image: null,
        },
        ...categories.map((c) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            description: c.description,
            count: `${c._count.productListings} Items`,
            itemCount: c._count.productListings,
            image: resolveCategoryImage(c.slug, c.iconUrl),
        })),
    ];
}
/** 4. Checkout Calculation & Verification (Farmer-Controlled Pricing & Intercity Freight) */
export async function calculateCheckout(items, deliveryAddressId, destinationInfo, buyerId) {
    if (!Array.isArray(items) || items.length === 0) {
        throw new ValidationError('At least one product item is required to calculate checkout.', 'items');
    }
    let productSubtotal = 0;
    const verifiedItems = [];
    let firstListingOrigin = null;
    let totalVolumeM3 = 0;
    let dominantHandling = 'STANDARD_DRY';
    const uniqueListingIds = Array.from(new Set(items
        .map((it) => (it && typeof it.listingId === 'string' ? it.listingId.trim() : ''))
        .filter(Boolean)));
    const fetchedListings = uniqueListingIds.length > 0
        ? await prisma.productListing.findMany({
            where: { id: { in: uniqueListingIds } },
            include: {
                farmer: true,
                farmerProfile: {
                    include: {
                        market: { include: { city: true } },
                    },
                },
                images: true,
            },
        })
        : [];
    const listingById = new Map(fetchedListings.map((l) => [l.id, l]));
    const requestedQtyByListing = new Map();
    for (const item of items) {
        if (!item || !item.listingId || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0) {
            throw new ValidationError('Every cart item must have a valid positive quantity.', 'quantity');
        }
        const listing = listingById.get(item.listingId);
        if (!listing) {
            throw new NotFoundError(`product with ID ${item.listingId}`, 'PRODUCT_NOT_FOUND', 'listingId');
        }
        if (listing.status !== 'ACTIVE') {
            throw new BusinessRuleError(`Product "${listing.name}" is currently not active. Please choose another product.`, 'PRODUCT_INACTIVE', 'listingId', 400);
        }
        const cumulativeQty = (requestedQtyByListing.get(listing.id) || 0) + Number(item.quantity);
        requestedQtyByListing.set(listing.id, cumulativeQty);
        const availableStock = Math.max(0, Number(listing.stockQuantity) - Number(listing.reservedQuantity || 0));
        if (cumulativeQty > availableStock) {
            throw new BusinessRuleError(`Insufficient stock for "${listing.name}". Available unreserved: ${availableStock} ${listing.unit}`, 'INSUFFICIENT_STOCK', 'quantity', 400);
        }
        if (listing.maxOrderQty !== null && cumulativeQty > Number(listing.maxOrderQty)) {
            throw new BusinessRuleError(`Maximum allowed order quantity for "${listing.name}" is ${Number(listing.maxOrderQty)} ${listing.unit}.`, 'MAX_ORDER_QTY_EXCEEDED', 'quantity', 400);
        }
        const price = Number(listing.pricePerUnit);
        const itemSubtotal = price * item.quantity;
        productSubtotal += itemSubtotal;
        const volPerUnit = Number(listing.cargoVolumePerUnitM3 || 0.003);
        totalVolumeM3 += item.quantity * volPerUnit;
        if (listing.handlingRequirement === 'COLD_CHAIN_REFRIGERATED') {
            dominantHandling = 'COLD_CHAIN_REFRIGERATED';
        }
        else if (listing.handlingRequirement === 'FRAGILE_PERISHABLE' &&
            dominantHandling !== 'COLD_CHAIN_REFRIGERATED') {
            dominantHandling = 'FRAGILE_PERISHABLE';
        }
        if (!firstListingOrigin) {
            const originCityFromMarket = listing.farmerProfile?.market?.city?.name || listing.farmerProfile?.region || undefined;
            const originLat = listing.pickupLatitude || listing.farmerProfile?.farmLatitude || 9.0108;
            const originLng = listing.pickupLongitude || listing.farmerProfile?.farmLongitude || 38.7613;
            const resolvedOrigin = await resolveCityByCoordinatesOrName({
                cityName: originCityFromMarket,
                latitude: originLat,
                longitude: originLng,
            });
            firstListingOrigin = {
                cityName: resolvedOrigin.cityName,
                cityId: listing.farmerProfile?.market?.city?.id || resolvedOrigin.cityId,
                lat: originLat,
                lng: originLng,
            };
        }
        verifiedItems.push({
            listingId: listing.id,
            name: listing.name,
            farmerId: listing.farmerId,
            farmerName: listing.farmer?.fullName || 'Local Farmer',
            categoryId: listing.categoryId || null,
            marketId: listing.farmerProfile?.marketId || null,
            unit: listing.unit,
            pricePerUnit: price,
            quantity: item.quantity,
            subtotal: itemSubtotal,
            imageUrl: resolveRealMediaUrl(listing.images?.[0]?.url),
            intercityEligible: Boolean(listing.intercityEligible),
            minBulkOrderQty: listing.minBulkOrderQty ? Number(listing.minBulkOrderQty) : undefined,
            handlingRequirement: listing.handlingRequirement || 'STANDARD_DRY',
            cargoVolumePerUnitM3: volPerUnit,
        });
    }
    // Resolve buyer destination city and coordinates from BuyerAddress or explicit input
    let resolvedDestLat = destinationInfo?.destinationLat;
    let resolvedDestLng = destinationInfo?.destinationLng;
    let resolvedDestCity = destinationInfo?.destinationCity;
    if (deliveryAddressId) {
        const addr = await prisma.buyerAddress.findUnique({ where: { id: deliveryAddressId } });
        if (!addr) {
            throw new NotFoundError('delivery address', 'ADDRESS_NOT_FOUND', 'deliveryAddressId');
        }
        if (buyerId && addr.buyerId !== buyerId) {
            throw new ForbiddenError('You are not authorized to use this delivery address.', 'FORBIDDEN_ADDRESS');
        }
        resolvedDestCity = resolvedDestCity || addr.city;
        resolvedDestLat = resolvedDestLat ?? addr.latitude;
        resolvedDestLng = resolvedDestLng ?? addr.longitude;
    }
    const destGeo = await resolveCityByCoordinatesOrName({
        cityName: resolvedDestCity,
        latitude: resolvedDestLat ?? 9.0125,
        longitude: resolvedDestLng ?? 38.7636,
    });
    const originGeo = firstListingOrigin || {
        cityName: 'Addis Ababa',
        cityId: null,
        lat: 9.0108,
        lng: 38.7613,
    };
    const totalWeightKg = verifiedItems.reduce((acc, i) => acc + estimateItemWeightKg(i.quantity, i.unit, i.cargoVolumePerUnitM3), 0);
    const allIntercityEligible = verifiedItems.every((i) => i.intercityEligible);
    const maxMinBulkQty = verifiedItems.reduce((max, i) => Math.max(max, i.minBulkOrderQty || 0), 0) || undefined;
    const uniqueFarmerPickups = new Set(verifiedItems.map((i) => i.farmerId)).size || 1;
    let fulfillmentType = 'LOCAL_DELIVERY';
    let transportFee = 0;
    let loadingFee = 0;
    let logisticsCommission = 0;
    let transportBreakdown = null;
    let requiresAdminApproval = false;
    let intercityRouteId;
    let unfulfillableReason;
    let suggestedAction;
    const isSameCity = originGeo.cityName.trim().toLowerCase() === destGeo.cityName.trim().toLowerCase();
    const estDistKm = haversineKm(originGeo.lat, originGeo.lng, destGeo.latitude, destGeo.longitude);
    // Trigger centralized fulfillment engine when cross-city, bulk (>300kg), or distance significant
    if (!isSameCity || totalWeightKg > 300 || estDistKm >= 50 || (verifiedItems.some((i) => i.intercityEligible) && !isSameCity)) {
        const decision = await evaluateFulfillmentEligibility({
            originCity: originGeo.cityName,
            destinationCity: destGeo.cityName,
            originLat: originGeo.lat,
            originLng: originGeo.lng,
            destinationLat: destGeo.latitude,
            destinationLng: destGeo.longitude,
            totalWeightKg,
            totalVolumeM3: Number(totalVolumeM3.toFixed(3)),
            handlingRequirement: dominantHandling,
            intercityEligible: allIntercityEligible,
            minBulkOrderQty: maxMinBulkQty,
            totalOrderValue: productSubtotal,
        });
        if (decision.fulfillmentType === 'UNFULFILLABLE') {
            fulfillmentType = 'UNFULFILLABLE';
            unfulfillableReason = decision.reason;
            suggestedAction = decision.suggestedAction;
        }
        else if (decision.fulfillmentType === 'INTERCITY_BULK') {
            fulfillmentType = 'INTERCITY_BULK';
            requiresAdminApproval = decision.requiresAdminApproval;
            intercityRouteId = decision.intercityRouteId;
            const quote = await calculateTransportQuotation({
                originCity: originGeo.cityName,
                destinationCity: destGeo.cityName,
                ...(originGeo.cityId ? { originCityId: originGeo.cityId } : {}),
                ...(destGeo.cityId ? { destinationCityId: destGeo.cityId } : {}),
                distanceKm: decision.roadDistanceKm,
                vehicleCategory: decision.requiredVehicleCategory,
                totalWeightKg,
                totalVolumeM3: Number(totalVolumeM3.toFixed(3)),
                pickupCount: uniqueFarmerPickups,
                handlingRequirement: dominantHandling,
                needLoadingAssistance: true,
                productSubtotal,
            });
            transportBreakdown = {
                ...quote,
                originLat: originGeo.lat,
                originLng: originGeo.lng,
                destinationLat: destGeo.latitude,
                destinationLng: destGeo.longitude,
                cargoWeightKg: totalWeightKg,
                cargoVolumeM3: Number(totalVolumeM3.toFixed(3)),
                handlingRequirement: dominantHandling,
            };
            transportFee = quote.totalPayableTransportCost;
            loadingFee = quote.handlingSurcharge;
            logisticsCommission = quote.platformLogisticsCommission;
        }
    }
    const [pricingBreakdown, settings] = await Promise.all([
        calculateOrderPricingBreakdown({
            items: verifiedItems.map((i) => ({
                subtotal: i.subtotal,
                categoryId: i.categoryId,
                marketId: i.marketId,
            })),
            fulfillmentType: fulfillmentType === 'INTERCITY_BULK' ? 'INTERCITY_BULK' : 'LOCAL_DELIVERY',
            intercityRouteId,
            intercityTransportFee: transportFee,
        }),
        getPlatformSettings(),
    ]);
    const deliveryFee = pricingBreakdown.deliveryFee;
    const platformCommission = pricingBreakdown.platformCommission;
    const taxAmount = pricingBreakdown.taxAmount;
    const discountAmount = pricingBreakdown.discountAmount;
    const totalAmount = pricingBreakdown.totalAmount;
    return {
        items: verifiedItems,
        productSubtotal,
        deliveryFee,
        transportFee,
        loadingFee,
        logisticsCommission,
        platformCommission,
        taxAmount,
        discountAmount,
        totalAmount,
        commissionRatePct: pricingBreakdown.commissionRatePct,
        appliedRuleIds: pricingBreakdown.appliedRuleIds,
        fulfillmentType,
        isFulfillable: fulfillmentType !== 'UNFULFILLABLE',
        unfulfillableReason,
        suggestedAction,
        requiresAdminApproval,
        intercityRouteId,
        originCity: originGeo.cityName,
        destinationCity: destGeo.cityName,
        transportBreakdown,
        currency: settings.platform.currency || 'ETB',
    };
}
/** 5. Create Order with Immutable Snapshots, Reservation Locking, & Idempotency */
export async function createBuyerOrder(ctx, data) {
    if (data.idempotencyKey) {
        const existing = await prisma.order.findUnique({
            where: { idempotencyKey: data.idempotencyKey },
            include: {
                items: true,
                deliveryJob: true,
                quotationSnapshot: true,
                adminApproval: true,
                childOrders: {
                    include: {
                        items: true,
                        deliveryJob: true,
                    },
                },
            },
        });
        if (existing) {
            if (existing.buyerId !== ctx.userId) {
                throw new BusinessRuleError('Idempotency key is already bound to another account order.', 'IDEMPOTENCY_CONFLICT', 'idempotencyKey', 409);
            }
            return { order: existing, duplicatePrevented: true };
        }
    }
    const VALID_PAYMENT_METHODS = [
        'CASH_ON_DELIVERY',
        'CHAPA',
        'TELEBIRR',
        'CBEBIRR',
        'BANK_TRANSFER',
        'OTHER_DIGITAL',
    ];
    const requestedMethod = String(data.paymentMethod || 'CHAPA').trim().toUpperCase();
    if (!VALID_PAYMENT_METHODS.includes(requestedMethod)) {
        throw new BusinessRuleError('Unsupported payment method. Please pay via Chapa or Cash on Delivery.', 'INVALID_PAYMENT_METHOD', 'paymentMethod', 400);
    }
    const canonicalPaymentMethod = requestedMethod === 'CASH_ON_DELIVERY' ? 'CASH_ON_DELIVERY' : 'CHAPA';
    const calc = await calculateCheckout(data.items, data.deliveryAddressId, {
        ...(data.destinationCity !== undefined ? { destinationCity: data.destinationCity } : {}),
        destinationLat: data.deliveryLatitude,
        destinationLng: data.deliveryLongitude,
    }, ctx.userId);
    if (!calc.isFulfillable || calc.fulfillmentType === 'UNFULFILLABLE') {
        throw new BusinessRuleError(calc.unfulfillableReason || 'Order cannot be fulfilled along the selected route or quantity.', 'FULFILLMENT_INELIGIBLE', 'items', 400);
    }
    const settings = await getPlatformSettings();
    if (settings.platform.maintenanceMode) {
        throw new BusinessRuleError('AgriMarket is currently undergoing scheduled maintenance. Order checkout is temporarily paused.', 'MAINTENANCE_MODE', undefined, 503);
    }
    const maxOrderValueLimit = calc.fulfillmentType === 'INTERCITY_BULK'
        ? settings.limits.intercityMaxOrderValue
        : settings.limits.localMaxOrderValue;
    if (maxOrderValueLimit > 0 && calc.totalAmount > maxOrderValueLimit) {
        throw new BusinessRuleError(`Order total (ETB ${calc.totalAmount.toLocaleString()}) exceeds the configured ${calc.fulfillmentType === 'INTERCITY_BULK' ? 'inter-city' : 'local'} transaction limit of ETB ${maxOrderValueLimit.toLocaleString()}.`, 'ORDER_LIMIT_EXCEEDED', 'items', 400);
    }
    // Require & validate signed quotation token for inter-city bulk orders
    if (calc.fulfillmentType === 'INTERCITY_BULK') {
        if (!data.quotationToken) {
            throw new BusinessRuleError('A valid transport quotation token is required for inter-city bulk orders. Please calculate checkout preview first.', 'QUOTATION_REQUIRED', 'quotationToken', 400);
        }
        const tokenStatus = verifyQuotationToken(data.quotationToken);
        if (!tokenStatus.isValid) {
            throw new BusinessRuleError('Transport quotation signature is invalid or tampered. Please refresh your quote.', 'QUOTATION_TAMPERED', 'quotationToken', 400);
        }
        if (tokenStatus.isExpired) {
            throw new BusinessRuleError(`Your transportation quotation has expired. Refreshed freight charge is ETB ${calc.transportFee.toLocaleString()}. Please review and confirm again.`, 'QUOTATION_EXPIRED', 'quotationToken', 409);
        }
        if (typeof tokenStatus.totalCost === 'number' &&
            Math.abs(tokenStatus.totalCost - calc.transportFee) > 1.0) {
            throw new BusinessRuleError(`Transport tariff changed from ETB ${tokenStatus.totalCost} to ETB ${calc.transportFee}. Please review the updated quotation before confirming.`, 'QUOTATION_STALE', 'quotationToken', 409);
        }
    }
    const policy = await getActiveLogisticsPolicy();
    // Group verified cart items by distinct farmer to determine standalone vs multi-farmer parent-child checkout
    const itemsByFarmerMap = new Map();
    for (const item of calc.items) {
        const existing = itemsByFarmerMap.get(item.farmerId);
        if (existing) {
            existing.subtotal = Number((existing.subtotal + Number(item.subtotal)).toFixed(2));
            existing.items.push(item);
        }
        else {
            itemsByFarmerMap.set(item.farmerId, {
                farmerId: item.farmerId,
                subtotal: Number(item.subtotal),
                items: [item],
            });
        }
    }
    const farmerGroups = Array.from(itemsByFarmerMap.values());
    const isMultiFarmerCheckout = farmerGroups.length > 1;
    const singleFarmerId = farmerGroups.length === 1 ? farmerGroups[0].farmerId : null;
    const childShares = isMultiFarmerCheckout
        ? allocateChildOrderShares({
            totalProductSubtotal: calc.productSubtotal,
            deliveryFee: calc.deliveryFee,
            transportFee: calc.transportFee || 0,
            loadingFee: calc.loadingFee || 0,
            platformCommission: calc.platformCommission,
            logisticsCommission: calc.logisticsCommission || 0,
            taxAmount: calc.taxAmount,
            discountAmount: calc.discountAmount || 0,
            farmerSubtotals: farmerGroups.map((g) => ({ farmerId: g.farmerId, subtotal: g.subtotal })),
        })
        : [];
    // Attempt transactional PostgreSQL persistence
    const createdOrderId = await prisma.$transaction(async (tx) => {
        const isCod = canonicalPaymentMethod === 'CASH_ON_DELIVERY';
        const isDigitalUnpaid = !isCod;
        const isIntercity = calc.fulfillmentType === 'INTERCITY_BULK';
        const needsApproval = isIntercity && calc.requiresAdminApproval;
        const initialOrderStatus = needsApproval
            ? 'PENDING_APPROVAL'
            : isDigitalUnpaid
                ? 'PENDING_PAYMENT'
                : 'CONFIRMED';
        const initialPaymentStatus = isDigitalUnpaid || isCod || needsApproval ? 'PENDING' : 'COMPLETED';
        const initialConfirmedAt = initialOrderStatus === 'CONFIRMED' ? new Date() : null;
        const initialPaidAt = initialPaymentStatus === 'COMPLETED' ? new Date() : null;
        const reservationExpiresAt = initialOrderStatus !== 'CONFIRMED'
            ? new Date(Date.now() + (policy.reservationExpiryMinutes || 30) * 60 * 1000)
            : null;
        // 1. Concurrency-safe atomic stock reservation (and commit immediately if instant CONFIRMED)
        for (const item of calc.items) {
            await inventoryService.reserveStock(tx, item.listingId, item.quantity, item.name);
            if (initialOrderStatus === 'CONFIRMED') {
                await inventoryService.commitReservation(tx, item.listingId, item.quantity);
            }
        }
        const otpValidityMs = (isIntercity ? 7 * 24 : 24) * 60 * 60 * 1000;
        const parentDeliveryOtp = isMultiFarmerCheckout
            ? null
            : crypto.randomInt(100000, 999999).toString();
        const deliveryOtpExpiresAt = new Date(Date.now() + otpValidityMs);
        // 2. Create Standalone Order OR Multi-Farmer Parent Coordinator + Per-Farmer Child Orders
        const newDbOrder = await tx.order.create({
            data: {
                buyerId: ctx.userId,
                farmerId: singleFarmerId,
                isParentOrder: isMultiFarmerCheckout,
                tradeType: isIntercity ? 'INTERCITY' : 'LOCAL',
                fulfillmentType: isIntercity ? 'INTERCITY_BULK' : 'LOCAL_DELIVERY',
                status: initialOrderStatus,
                intercityRouteId: calc.intercityRouteId || null,
                deliveryAddress: data.deliveryAddress,
                deliveryLatitude: data.deliveryLatitude,
                deliveryLongitude: data.deliveryLongitude,
                productSubtotal: calc.productSubtotal,
                deliveryFee: calc.deliveryFee,
                transportFee: calc.transportFee || 0,
                loadingFee: calc.loadingFee || 0,
                logisticsCommission: calc.logisticsCommission || 0,
                platformCommission: calc.platformCommission,
                taxAmount: calc.taxAmount,
                discountAmount: calc.discountAmount || 0,
                totalAmount: calc.totalAmount,
                paymentMethod: canonicalPaymentMethod,
                paymentStatus: initialPaymentStatus,
                idempotencyKey: data.idempotencyKey || null,
                buyerNotes: data.buyerNotes || null,
                confirmedAt: initialConfirmedAt,
                reservationExpiresAt,
                deliveryOtp: parentDeliveryOtp,
                deliveryOtpExpiresAt: parentDeliveryOtp ? deliveryOtpExpiresAt : null,
                deliveryOtpAttempts: 0,
                ...(!isMultiFarmerCheckout
                    ? {
                        items: {
                            create: calc.items.map((i) => ({
                                listingId: i.listingId,
                                listingSnapshot: i,
                                quantity: i.quantity,
                                agreedUnitPrice: i.pricePerUnit,
                                subtotal: i.subtotal,
                            })),
                        },
                    }
                    : {}),
                payment: {
                    create: {
                        amount: calc.totalAmount,
                        status: initialPaymentStatus,
                        paymentMethod: canonicalPaymentMethod,
                        idempotencyKey: data.idempotencyKey || null,
                        paidAt: initialPaidAt,
                    },
                },
                ...(needsApproval
                    ? {
                        adminApproval: {
                            create: {
                                status: 'PENDING',
                            },
                        },
                    }
                    : {}),
                ...(calc.transportBreakdown
                    ? {
                        quotationSnapshot: {
                            create: {
                                rateVersionId: calc.transportBreakdown.rateVersionId || null,
                                originCity: calc.transportBreakdown.originCity,
                                destinationCity: calc.transportBreakdown.destinationCity,
                                originLat: calc.transportBreakdown.originLat ?? null,
                                originLng: calc.transportBreakdown.originLng ?? null,
                                destinationLat: calc.transportBreakdown.destinationLat ?? null,
                                destinationLng: calc.transportBreakdown.destinationLng ?? null,
                                distanceKm: calc.transportBreakdown.distanceKm,
                                cargoWeightKg: calc.transportBreakdown.cargoWeightKg || 0,
                                cargoVolumeM3: calc.transportBreakdown.cargoVolumeM3 || 0,
                                handlingRequirement: (calc.transportBreakdown.handlingRequirement || 'STANDARD_DRY'),
                                vehicleCategory: calc.transportBreakdown.vehicleCategory,
                                productSubtotal: calc.productSubtotal,
                                baseFee: calc.transportBreakdown.basePickupFee,
                                distanceCharge: calc.transportBreakdown.distanceCharge,
                                weightCharge: calc.transportBreakdown.weightCharge,
                                volumeCharge: calc.transportBreakdown.volumeCharge,
                                multiStopSurcharge: calc.transportBreakdown.multiStopSurcharge,
                                handlingSurcharge: calc.transportBreakdown.handlingSurcharge,
                                commissionAmount: calc.transportBreakdown.platformLogisticsCommission || 0,
                                totalTransportCost: calc.transportBreakdown.totalPayableTransportCost,
                                finalPayableAmount: calc.totalAmount,
                                breakdown: calc.transportBreakdown,
                                pricingPolicyVersion: calc.transportBreakdown.pricingPolicyVersion,
                                expiresAt: new Date(calc.transportBreakdown.expiresAt),
                            },
                        },
                    }
                    : {}),
            },
            select: {
                id: true,
            },
        });
        if (isMultiFarmerCheckout) {
            for (const share of childShares) {
                const group = itemsByFarmerMap.get(share.farmerId);
                const childOtp = crypto.randomInt(100000, 999999).toString();
                await tx.order.create({
                    data: {
                        buyerId: ctx.userId,
                        parentOrderId: newDbOrder.id,
                        farmerId: share.farmerId,
                        isParentOrder: false,
                        tradeType: isIntercity ? 'INTERCITY' : 'LOCAL',
                        fulfillmentType: isIntercity ? 'INTERCITY_BULK' : 'LOCAL_DELIVERY',
                        status: initialOrderStatus,
                        intercityRouteId: calc.intercityRouteId || null,
                        deliveryAddress: data.deliveryAddress,
                        deliveryLatitude: data.deliveryLatitude,
                        deliveryLongitude: data.deliveryLongitude,
                        productSubtotal: share.productSubtotal,
                        deliveryFee: share.deliveryFee,
                        transportFee: share.transportFee,
                        loadingFee: share.loadingFee,
                        logisticsCommission: share.logisticsCommission,
                        platformCommission: share.platformCommission,
                        taxAmount: share.taxAmount,
                        discountAmount: share.discountAmount,
                        totalAmount: share.totalAmount,
                        paymentMethod: canonicalPaymentMethod,
                        paymentStatus: initialPaymentStatus,
                        buyerNotes: data.buyerNotes || null,
                        confirmedAt: initialConfirmedAt,
                        reservationExpiresAt,
                        deliveryOtp: childOtp,
                        deliveryOtpExpiresAt,
                        deliveryOtpAttempts: 0,
                        items: {
                            create: group.items.map((i) => ({
                                listingId: i.listingId,
                                listingSnapshot: i,
                                quantity: i.quantity,
                                agreedUnitPrice: i.pricePerUnit,
                                subtotal: i.subtotal,
                            })),
                        },
                    },
                    select: { id: true },
                });
            }
        }
        await tx.buyerCartItem.deleteMany({
            where: {
                buyerId: ctx.userId,
                listingId: { in: calc.items.map((i) => i.listingId) },
            },
        });
        return newDbOrder.id;
    }, { maxWait: 15000, timeout: 45000 });
    const createdOrder = await prisma.order.findUniqueOrThrow({
        where: { id: createdOrderId },
        include: {
            items: true,
            payment: true,
            quotationSnapshot: true,
            adminApproval: true,
            childOrders: {
                orderBy: { createdAt: 'asc' },
                include: {
                    items: true,
                    farmer: {
                        select: {
                            id: true,
                            fullName: true,
                            farmerProfile: { select: { farmName: true } },
                        },
                    },
                },
            },
        },
    });
    // 3. Trigger Shipment or Local Courier Dispatch independently per fulfillment order if immediately CONFIRMED
    if (createdOrder.status === 'CONFIRMED') {
        const fulfillmentOrders = createdOrder.isParentOrder && createdOrder.childOrders.length > 0
            ? createdOrder.childOrders
            : [createdOrder];
        for (const targetOrder of fulfillmentOrders) {
            if (targetOrder.tradeType === 'INTERCITY' || targetOrder.fulfillmentType === 'INTERCITY_BULK') {
                try {
                    await shipmentService.createShipmentFromOrder(targetOrder.id);
                }
                catch (err) {
                    console.warn('[Intercity shipment creation non-blocking error]:', err?.message);
                }
            }
            else {
                dispatchOrder(targetOrder.id).catch((err) => {
                    console.warn('[Dispatch broadcast non-blocking error]:', err?.message);
                });
                if (targetOrder.deliveryOtp) {
                    NotificationService.notifyUserLogisticsEvent({
                        userId: ctx.userId,
                        title: `Order Confirmed (#${targetOrder.id.slice(-6).toUpperCase()})`,
                        message: `Your Cash-on-Delivery order #${targetOrder.id.slice(-6).toUpperCase()} is confirmed. Delivery OTP: ${targetOrder.deliveryOtp}. Share this code with your courier only after inspecting your produce.`,
                        type: 'ORDER_CONFIRMED_OTP',
                        metadata: { orderId: targetOrder.id, isDeliveryOtp: true },
                        sendSms: true,
                        sendEmail: true,
                    });
                }
            }
        }
        for (const fg of farmerGroups) {
            NotificationService.notifyUserLogisticsEvent({
                userId: fg.farmerId,
                title: `New Confirmed Order (#${createdOrder.id.slice(-6).toUpperCase()})`,
                message: `A buyer placed a confirmed Cash-on-Delivery order (#${createdOrder.id.slice(-6).toUpperCase()}). Please prepare produce for courier pickup.`,
                type: 'ORDER_NEW_COD',
                metadata: { orderId: createdOrder.id },
                sendSms: true,
            });
        }
    }
    if (createdOrder.status === 'PENDING_APPROVAL') {
        NotificationService.notifyUserLogisticsEvent({
            userId: ctx.userId,
            title: 'Inter-City Order Submitted for Admin Review',
            message: `Your inter-city order #${createdOrder.id.slice(-6).toUpperCase()} has been submitted for route/volume verification. Inventory is temporarily reserved.`,
            type: 'ORDER_PENDING_APPROVAL',
            metadata: { orderId: createdOrder.id },
        });
    }
    return { order: createdOrder, duplicatePrevented: false };
}
function formatBuyerDeliveryJob(deliveryJob) {
    if (!deliveryJob)
        return null;
    return {
        id: deliveryJob.id,
        status: deliveryJob.status,
        workerId: deliveryJob.assignedWorker || null,
        assignedWorkerName: deliveryJob.worker?.fullName || null,
        workerPhone: deliveryJob.worker?.phone || null,
        vehicleType: deliveryJob.worker?.deliveryProfile?.vehicleType || null,
        pickupAddress: deliveryJob.pickupAddress,
        dropoffAddress: deliveryJob.dropoffAddress,
        estimatedDeliveryTime: deliveryJob.status === 'DELIVERED'
            ? 'Delivered'
            : deliveryJob.worker?.fullName
                ? `Assigned to ${deliveryJob.worker.fullName}`
                : 'Broadcasting to nearby verified couriers',
    };
}
function formatBuyerOrderItem(it, extras) {
    return {
        id: it.id,
        listingId: it.listingId,
        productName: it.listingSnapshot?.name || 'Farm Produce',
        unit: it.listingSnapshot?.unit || 'kg',
        agreedUnitPrice: Number(it.agreedUnitPrice),
        quantity: it.quantity,
        subtotal: Number(it.subtotal),
        imageUrl: resolveRealMediaUrl(it.listingSnapshot?.imageUrl),
        farmerName: it.listingSnapshot?.farmerName || 'Local Farmer',
        ...(extras?.childOrderId ? { childOrderId: extras.childOrderId } : {}),
        ...(extras?.childOrderStatus ? { childOrderStatus: extras.childOrderStatus } : {}),
    };
}
function formatBuyerOrderRecord(o) {
    const formattedChildren = Array.isArray(o.childOrders)
        ? o.childOrders.map((c) => ({
            id: c.id,
            parentOrderId: c.parentOrderId,
            farmerId: c.farmerId || null,
            farmerName: c.farmer?.farmerProfile?.farmName ||
                c.farmer?.fullName ||
                c.items?.[0]?.listingSnapshot?.farmerName ||
                'Local Farmer',
            orderNumber: `#AGRI-${c.id.slice(-6).toUpperCase()}`,
            status: c.status,
            paymentStatus: c.paymentStatus,
            productSubtotal: Number(c.productSubtotal),
            deliveryFee: Number(c.deliveryFee),
            platformCommission: Number(c.platformCommission),
            taxAmount: Number(c.taxAmount),
            discountAmount: Number(c.discountAmount),
            totalAmount: Number(c.totalAmount),
            deliveryOtp: c.deliveryOtp,
            deliveryOtpExpiresAt: c.deliveryOtpExpiresAt,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
            items: (c.items || []).map((it) => formatBuyerOrderItem(it, { childOrderId: c.id, childOrderStatus: c.status })),
            deliveryJob: formatBuyerDeliveryJob(c.deliveryJob),
        }))
        : [];
    const flattenedItems = o.isParentOrder && formattedChildren.length > 0
        ? formattedChildren.flatMap((c) => c.items)
        : (o.items || []).map((it) => formatBuyerOrderItem(it));
    return {
        id: o.id,
        buyerId: o.buyerId,
        parentOrderId: o.parentOrderId || null,
        isParentOrder: Boolean(o.isParentOrder),
        farmerId: o.farmerId || null,
        orderNumber: `#AGRI-${o.id.slice(-6).toUpperCase()}`,
        status: o.status,
        deliveryAddress: o.deliveryAddress,
        deliveryLatitude: o.deliveryLatitude,
        deliveryLongitude: o.deliveryLongitude,
        productSubtotal: Number(o.productSubtotal),
        deliveryFee: Number(o.deliveryFee),
        platformCommission: Number(o.platformCommission),
        taxAmount: Number(o.taxAmount),
        discountAmount: Number(o.discountAmount),
        totalAmount: Number(o.totalAmount),
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        fulfillmentType: o.fulfillmentType,
        transportFee: Number(o.transportFee || 0),
        loadingFee: Number(o.loadingFee || 0),
        deliveryOtp: o.deliveryOtp,
        deliveryOtpExpiresAt: o.deliveryOtpExpiresAt,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        items: flattenedItems,
        childOrders: formattedChildren,
        deliveryJob: formatBuyerDeliveryJob(o.deliveryJob),
    };
}
/** 5b. Get Buyer Orders (PostgreSQL only, returns top-level orders with nested per-farmer childOrders) */
export async function countBuyerOrders(ctx, options = {}) {
    const where = {
        buyerId: ctx.userId,
        parentOrderId: null,
    };
    if (options.status && options.status !== 'ALL') {
        where.status = options.status.toUpperCase();
    }
    return prisma.order.count({ where });
}
export async function getBuyerOrders(ctx, options = {}) {
    const where = {
        buyerId: ctx.userId,
        parentOrderId: null,
    };
    if (options.status && options.status !== 'ALL') {
        where.status = options.status.toUpperCase();
    }
    const limit = typeof options.limit === 'number' && Number.isFinite(options.limit) && options.limit > 0
        ? Math.min(100, Math.floor(options.limit))
        : undefined;
    const page = typeof options.page === 'number' && Number.isFinite(options.page) && options.page > 0 ? Math.floor(options.page) : 1;
    const orders = await prisma.order.findMany({
        where,
        include: {
            items: true,
            deliveryJob: {
                include: {
                    worker: {
                        select: {
                            fullName: true,
                            phone: true,
                            deliveryProfile: { select: { vehicleType: true } },
                        },
                    },
                },
            },
            childOrders: {
                orderBy: { createdAt: 'asc' },
                include: {
                    items: true,
                    farmer: {
                        select: {
                            id: true,
                            fullName: true,
                            farmerProfile: { select: { farmName: true } },
                        },
                    },
                    deliveryJob: {
                        include: {
                            worker: {
                                select: {
                                    fullName: true,
                                    phone: true,
                                    deliveryProfile: { select: { vehicleType: true } },
                                },
                            },
                        },
                    },
                },
            },
        },
        orderBy: { createdAt: 'desc' },
        take: limit || 50,
        skip: limit ? (page - 1) * limit : 0,
    });
    return orders.map(formatBuyerOrderRecord);
}
/** 5c. Get Buyer Single Order Details (supports standalone, parent, or child order ID) */
export async function getBuyerOrderDetails(orderId, ctx) {
    const o = await prisma.order.findFirst({
        where: {
            id: orderId,
            buyerId: ctx.userId,
        },
        include: {
            items: true,
            deliveryJob: {
                include: {
                    worker: {
                        select: {
                            fullName: true,
                            phone: true,
                            deliveryProfile: { select: { vehicleType: true } },
                        },
                    },
                },
            },
            childOrders: {
                orderBy: { createdAt: 'asc' },
                include: {
                    items: true,
                    farmer: {
                        select: {
                            id: true,
                            fullName: true,
                            farmerProfile: { select: { farmName: true } },
                        },
                    },
                    deliveryJob: {
                        include: {
                            worker: {
                                select: {
                                    fullName: true,
                                    phone: true,
                                    deliveryProfile: { select: { vehicleType: true } },
                                },
                            },
                        },
                    },
                },
            },
        },
    });
    if (!o)
        return null;
    return formatBuyerOrderRecord(o);
}
/** 6. Cancel Order (supports standalone, individual child order, or multi-farmer parent order) */
export async function cancelBuyerOrder(ctx, orderId, reason) {
    const order = await prisma.order.findFirst({
        where: {
            id: orderId,
            buyerId: ctx.userId,
        },
        include: {
            items: true,
            shipmentOrders: { include: { shipment: true } },
            childOrders: {
                include: {
                    items: true,
                    shipmentOrders: { include: { shipment: true } },
                },
            },
        },
    });
    if (!order) {
        throw new NotFoundError('order', 'ORDER_NOT_FOUND');
    }
    const targetOrdersToCancel = order.isParentOrder && order.childOrders.length > 0
        ? order.childOrders.filter((c) => !['CANCELLED', 'REFUNDED'].includes(c.status))
        : [order];
    if (targetOrdersToCancel.length === 0) {
        throw new BusinessRuleError(`Order is already in "${order.status}" status.`, 'ORDER_CANCELLATION_FORBIDDEN', undefined, 400);
    }
    for (const target of targetOrdersToCancel) {
        if (['IN_TRANSIT', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'CANCELLED', 'REFUNDED'].includes(target.status)) {
            throw new BusinessRuleError(`Cannot cancel order #${target.id.slice(-6).toUpperCase()} in "${target.status}" status. Once transit has begun, please raise a support ticket or dispute.`, 'ORDER_CANCELLATION_FORBIDDEN', undefined, 400);
        }
        const activeShipment = target.shipmentOrders.find((so) => ['PICKUP_IN_PROGRESS', 'LOADING', 'READY_FOR_DISPATCH', 'IN_TRANSIT', 'ARRIVED', 'UNLOADING'].includes(so.shipment.status));
        if (activeShipment) {
            throw new BusinessRuleError(`Cannot cancel order while shipment #${activeShipment.shipment.trackingNumber} is in status ${activeShipment.shipment.status}.`, 'ORDER_CANCELLATION_FORBIDDEN', undefined, 400);
        }
    }
    await prisma.$transaction(async (tx) => {
        const cancelTarget = async (target) => {
            const wasReservedOnly = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PENDING_PAYMENT'].includes(target.status);
            const claimed = await tx.order.updateMany({
                where: {
                    id: target.id,
                    status: {
                        notIn: ['IN_TRANSIT', 'DELIVERED', 'PARTIALLY_DELIVERED', 'DISPUTED', 'CANCELLED', 'REFUNDED'],
                    },
                },
                data: {
                    status: 'CANCELLED',
                    cancelledAt: new Date(),
                    cancellationReason: reason || 'Cancelled by buyer',
                },
            });
            if (claimed.count === 0) {
                throw new ConflictError('Order has already been cancelled or moved into fulfillment concurrently.', 'ORDER_CANCELLATION_CONFLICT');
            }
            for (const item of target.items) {
                if (wasReservedOnly) {
                    await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
                }
                else {
                    await tx.productListing.update({
                        where: { id: item.listingId },
                        data: {
                            stockQuantity: { increment: item.quantity },
                            status: 'ACTIVE',
                        },
                    });
                }
            }
            const localJob = await tx.deliveryJob.findUnique({ where: { orderId: target.id } });
            if (localJob && !['DELIVERED', 'CANCELLED', 'FAILED'].includes(localJob.status)) {
                await tx.deliveryJob.update({
                    where: { id: localJob.id },
                    data: { status: 'CANCELLED', failedAt: new Date() },
                });
                await tx.deliveryOffer.updateMany({
                    where: { jobId: localJob.id, status: 'PENDING' },
                    data: { status: 'WITHDRAWN' },
                });
                if (localJob.assignedWorker) {
                    await tx.deliveryWorkerProfile.updateMany({
                        where: { userId: localJob.assignedWorker, activeJobCount: { gt: 0 } },
                        data: { activeJobCount: { decrement: 1 } },
                    });
                }
            }
            for (const so of target.shipmentOrders) {
                if (['REQUESTED', 'QUOTATION_PENDING', 'AWAITING_APPROVAL', 'SCHEDULED'].includes(so.shipment.status)) {
                    await tx.shipmentOrder.update({ where: { id: so.id }, data: { status: 'CANCELLED' } });
                    await tx.shipment.update({
                        where: { id: so.shipmentId },
                        data: { status: 'CANCELLED', assignedWorkerId: null },
                    });
                }
            }
            await tx.transportSettlement.updateMany({
                where: { orderId: target.id },
                data: { status: 'CANCELLED', notes: reason || 'Cancelled by buyer' },
            });
        };
        if (order.isParentOrder && order.childOrders.length > 0) {
            for (const child of targetOrdersToCancel) {
                await cancelTarget(child);
            }
            await tx.order.update({
                where: { id: order.id },
                data: {
                    status: 'CANCELLED',
                    cancelledAt: new Date(),
                    cancellationReason: reason || 'Cancelled by buyer',
                },
            });
        }
        else {
            await cancelTarget(order);
        }
        await tx.adminApproval.updateMany({
            where: { orderId: order.parentOrderId || order.id, status: 'PENDING' },
            data: { status: 'CANCELLED', decisionNotes: reason || 'Order cancelled by buyer' },
        });
        if (order.parentOrderId) {
            await syncParentOrderStatus(tx, order.parentOrderId);
        }
    }, { maxWait: 15000, timeout: 30000 });
    return {
        success: true,
        orderId: order.id,
        order: {
            id: order.id,
            status: 'CANCELLED',
            cancellationReason: reason || 'Cancelled by buyer',
        },
    };
}
/** 7. Address Management with Active Order Deletion Protection */
export async function getBuyerAddresses(ctx) {
    return prisma.buyerAddress.findMany({
        where: { buyerId: ctx.userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
}
export async function createBuyerAddress(ctx, data) {
    if (data.latitude < -90 || data.latitude > 90)
        throw new ValidationError('Latitude must be between -90 and 90 degrees.', 'latitude');
    if (data.longitude < -180 || data.longitude > 180)
        throw new ValidationError('Longitude must be between -180 and 180 degrees.', 'longitude');
    if (data.isDefault) {
        await prisma.buyerAddress.updateMany({
            where: { buyerId: ctx.userId },
            data: { isDefault: false },
        });
    }
    return prisma.buyerAddress.create({
        data: {
            buyerId: ctx.userId,
            label: data.label.trim(),
            streetAddress: data.streetAddress.trim(),
            city: data.city.trim(),
            subcity: data.subcity?.trim() || null,
            latitude: data.latitude,
            longitude: data.longitude,
            isDefault: Boolean(data.isDefault),
            deliveryNotes: data.deliveryNotes?.trim() || null,
        },
    });
}
export async function updateBuyerAddress(ctx, addressId, data) {
    const existing = await prisma.buyerAddress.findUnique({ where: { id: addressId } });
    if (!existing) {
        throw new NotFoundError('address', 'ADDRESS_NOT_FOUND');
    }
    if (existing.buyerId !== ctx.userId) {
        throw new ForbiddenError('You are not authorized to modify this address.', 'FORBIDDEN_ADDRESS');
    }
    if ((data.latitude !== undefined && (!Number.isFinite(data.latitude) || data.latitude < -90 || data.latitude > 90)) ||
        (data.longitude !== undefined && (!Number.isFinite(data.longitude) || data.longitude < -180 || data.longitude > 180))) {
        throw new BusinessRuleError('Invalid geographic coordinates supplied for delivery address.', 'INVALID_COORDINATES', 'latitude', 400);
    }
    if (data.isDefault) {
        await prisma.buyerAddress.updateMany({
            where: { buyerId: ctx.userId, id: { not: addressId } },
            data: { isDefault: false },
        });
    }
    return prisma.buyerAddress.update({
        where: { id: addressId },
        data: {
            ...(data.label && { label: data.label.trim() }),
            ...(data.streetAddress && { streetAddress: data.streetAddress.trim() }),
            ...(data.city && { city: data.city.trim() }),
            ...(data.subcity !== undefined && { subcity: data.subcity }),
            ...(data.latitude !== undefined && { latitude: data.latitude }),
            ...(data.longitude !== undefined && { longitude: data.longitude }),
            ...(data.isDefault !== undefined && { isDefault: data.isDefault }),
            ...(data.deliveryNotes !== undefined && { deliveryNotes: data.deliveryNotes }),
        },
    });
}
export async function deleteBuyerAddress(ctx, addressId) {
    const existing = await prisma.buyerAddress.findUnique({ where: { id: addressId } });
    if (!existing) {
        throw new NotFoundError('address', 'ADDRESS_NOT_FOUND');
    }
    if (existing.buyerId !== ctx.userId) {
        throw new ForbiddenError('You are not authorized to delete this address.', 'FORBIDDEN_ADDRESS');
    }
    const activeLinkedOrder = await prisma.order.findFirst({
        where: {
            buyerId: ctx.userId,
            status: { in: ['PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT'] },
            deliveryAddress: { contains: existing.streetAddress },
        },
        select: { id: true },
    });
    if (activeLinkedOrder) {
        throw new BusinessRuleError('Cannot delete address linked to an active in-transit delivery or open order.', 'ADDRESS_IN_USE', 'addressId', 400);
    }
    await prisma.buyerAddress.delete({ where: { id: addressId } });
    return { success: true };
}
/** 8. Saved Farmers Toggle & List */
export async function toggleSavedFarmer(ctx, farmerId) {
    const farmerUser = await prisma.user.findFirst({
        where: { id: farmerId, role: 'FARMER' },
        select: { id: true },
    });
    if (!farmerUser) {
        throw new NotFoundError('farmer account', 'FARMER_NOT_FOUND');
    }
    const existing = await prisma.savedFarmer.findUnique({
        where: { buyerId_farmerId: { buyerId: ctx.userId, farmerId } },
    });
    if (existing) {
        await prisma.savedFarmer.delete({ where: { id: existing.id } });
        const count = await prisma.savedFarmer.count({ where: { buyerId: ctx.userId } });
        return { farmerId, isSaved: false, count };
    }
    await prisma.savedFarmer.create({
        data: { buyerId: ctx.userId, farmerId },
    });
    const count = await prisma.savedFarmer.count({ where: { buyerId: ctx.userId } });
    return { farmerId, isSaved: true, count };
}
export async function getSavedFarmers(ctx, userLat = 9.0125, userLng = 38.7636) {
    const saved = await prisma.savedFarmer.findMany({
        where: { buyerId: ctx.userId },
        include: {
            farmer: {
                include: {
                    userProfile: { select: { avatarUrl: true } },
                    farmerProfile: { include: { market: { include: { city: true } } } },
                    productListings: { where: { status: 'ACTIVE' } },
                },
            },
        },
    });
    if (saved.length === 0)
        return [];
    const farmerIds = saved.map((s) => s.farmerId);
    const ratingMap = await RatingService.getFarmerSummariesBatch(farmerIds);
    return saved.map((s) => {
        const f = s.farmer;
        const profile = f.farmerProfile;
        const dist = profile ? haversineKm(userLat, userLng, profile.farmLatitude, profile.farmLongitude) : 0;
        const productsList = f.productListings.map((p) => p.name);
        const rSummary = ratingMap.get(f.id);
        const rStats = {
            rating: rSummary?.averageRating ?? 0,
            reviewsCount: rSummary?.totalReviews || 0,
        };
        return {
            id: f.id,
            name: f.fullName,
            farmName: profile?.farmName || f.fullName,
            locationName: profile?.market?.city?.name || profile?.region || 'Ethiopia',
            distanceKm: dist,
            distanceDisplay: `${dist} km`,
            rating: rStats.rating,
            reviewsCount: rStats.reviewsCount,
            productsList,
            productsSummary: productsList.join(', ') || 'No active listings',
            priceRangeDisplay: 'Farm Gate Pricing',
            isSaved: true,
            avatarUrl: f.userProfile?.avatarUrl ?? null,
        };
    });
}
/** 9. Product Favorites Toggle & List */
export async function toggleProductFavorite(ctx, listingId) {
    const listing = await prisma.productListing.findUnique({
        where: { id: listingId },
        select: { id: true },
    });
    if (!listing) {
        throw new NotFoundError('product listing', 'PRODUCT_NOT_FOUND');
    }
    const existing = await prisma.productFavorite.findUnique({
        where: { buyerId_listingId: { buyerId: ctx.userId, listingId } },
    });
    if (existing) {
        await prisma.productFavorite.delete({ where: { id: existing.id } });
        const count = await prisma.productFavorite.count({ where: { buyerId: ctx.userId } });
        return { listingId, isFavorite: false, count };
    }
    await prisma.productFavorite.create({
        data: { buyerId: ctx.userId, listingId },
    });
    const count = await prisma.productFavorite.count({ where: { buyerId: ctx.userId } });
    return { listingId, isFavorite: true, count };
}
export async function getProductFavorites(ctx, userLat = 9.0125, userLng = 38.7636) {
    const favs = await prisma.productFavorite.findMany({
        where: { buyerId: ctx.userId },
        include: {
            listing: {
                include: { images: true, category: true, farmer: true, farmerProfile: true },
            },
        },
    });
    return favs.map((fv) => {
        const l = fv.listing;
        const dist = haversineKm(userLat, userLng, l.pickupLatitude, l.pickupLongitude);
        return {
            id: l.id,
            name: l.name,
            pricePerUnit: Number(l.pricePerUnit),
            unit: l.unit,
            stockQuantity: Number(l.stockQuantity),
            imageUrl: resolveRealMediaUrl(l.images[0]?.url),
            categoryName: l.category?.name || 'Produce',
            farmerName: l.farmer.fullName,
            farmName: l.farmerProfile?.farmName || l.farmer.fullName,
            distanceKm: dist,
            distanceDisplay: `${dist} km`,
            isFavorite: true,
        };
    });
}
/** 10. Notifications & Support */
export async function getBuyerNotifications(ctx) {
    return prisma.notification.findMany({
        where: { userId: ctx.userId },
        orderBy: { createdAt: 'desc' },
    });
}
export async function markNotificationAsRead(ctx, notifId) {
    const existing = await prisma.notification.findUnique({ where: { id: notifId } });
    if (!existing) {
        throw new NotFoundError('notification', 'NOTIFICATION_NOT_FOUND');
    }
    if (existing.userId !== ctx.userId) {
        throw new ForbiddenError('You are not authorized to modify another user’s notification.', 'FORBIDDEN_NOTIFICATION');
    }
    const updated = await prisma.notification.update({
        where: { id: notifId },
        data: { readAt: new Date(), status: 'READ' },
    });
    return { success: true, notif: updated };
}
export async function createSupportTicket(ctx, data) {
    const cleanSubject = (data.subject || '').trim();
    const cleanMessage = (data.message || '').trim();
    if (!cleanSubject || !cleanMessage) {
        throw new BusinessRuleError('Subject and message cannot be empty.', 'VALIDATION_ERROR', 'subject', 400);
    }
    let validatedOrderId = null;
    if (data.orderId && typeof data.orderId === 'string' && data.orderId.trim()) {
        const order = await prisma.order.findUnique({
            where: { id: data.orderId.trim() },
            select: { id: true, buyerId: true },
        });
        if (!order) {
            throw new NotFoundError('order', 'ORDER_NOT_FOUND', 'orderId');
        }
        if (order.buyerId !== ctx.userId && ctx.role !== 'ADMIN' && ctx.role !== 'SUPERADMIN') {
            throw new ForbiddenError('You cannot attach another buyer’s order to this support request.', 'FORBIDDEN_ORDER');
        }
        validatedOrderId = order.id;
    }
    return prisma.supportTicket.create({
        data: {
            buyerId: ctx.userId,
            orderId: validatedOrderId,
            subject: cleanSubject,
            message: cleanMessage,
            category: data.category || 'ORDER_ISSUE',
            status: 'OPEN',
        },
    });
}
/** Persistent Cross-Device Cart & Guest Cart Synchronization */
function mapCartRows(rows, warnings = []) {
    const items = rows.map((row) => {
        const l = row.listing;
        const stockQty = Number(l.stockQuantity || 0);
        const reservedQty = Number(l.reservedQuantity || 0);
        const availableStock = Math.max(0, stockQty - reservedQty);
        const minOrderQty = Number(l.minOrderQty || 1);
        return {
            listingId: l.id,
            id: l.id,
            name: l.name,
            categoryId: l.categoryId,
            categoryName: l.category?.name || 'Produce',
            pricePerUnit: Number(l.pricePerUnit),
            price: Number(l.pricePerUnit),
            unit: l.unit || 'kg',
            stockQuantity: stockQty,
            availableStock,
            minOrderQty,
            minBulkOrderQty: l.minBulkOrderQty ? Number(l.minBulkOrderQty) : null,
            intercityEligible: Boolean(l.intercityEligible),
            cargoVolumePerUnitM3: l.cargoVolumePerUnitM3 || 0.003,
            handlingRequirement: l.handlingRequirement,
            pickupLatitude: l.pickupLatitude,
            pickupLongitude: l.pickupLongitude,
            originCity: l.farmerProfile?.market?.city?.name || l.farmerProfile?.region || 'Ethiopia',
            farmerId: l.farmerId,
            farmerName: l.farmer?.fullName || 'Local Farmer',
            farmName: l.farmerProfile?.farmName || l.farmer?.fullName || 'Family Farm',
            imageUrl: resolveRealMediaUrl(l.images?.[0]?.url),
            images: (l.images || [])
                .map((img) => ({ url: resolveRealMediaUrl(img.url), isPrimary: img.isPrimary }))
                .filter((img) => Boolean(img.url)),
            quantity: Number(row.quantity),
        };
    });
    return {
        items,
        warnings,
        count: items.reduce((sum, item) => sum + item.quantity, 0),
    };
}
export async function getBuyerCart(ctx) {
    const rows = await prisma.buyerCartItem.findMany({
        where: { buyerId: ctx.userId },
        orderBy: { createdAt: 'asc' },
        include: {
            listing: {
                include: {
                    images: true,
                    category: true,
                    farmer: { select: { id: true, fullName: true } },
                    farmerProfile: { include: { market: { include: { city: true } } } },
                },
            },
        },
    });
    const warnings = [];
    const validRows = [];
    const staleIds = [];
    for (const row of rows) {
        const avail = Math.max(0, Number(row.listing.stockQuantity || 0) - Number(row.listing.reservedQuantity || 0));
        if (row.listing.status !== 'ACTIVE' || avail <= 0) {
            staleIds.push(row.id);
            warnings.push(`"${row.listing.name}" was removed from your bag because it is no longer available.`);
            continue;
        }
        if (Number(row.quantity) > avail) {
            await prisma.buyerCartItem.update({
                where: { id: row.id },
                data: { quantity: avail },
            });
            validRows.push({ listingId: row.listingId, quantity: avail, listing: row.listing });
            warnings.push(`Adjusted "${row.listing.name}" quantity to ${avail} ${row.listing.unit} based on available stock.`);
        }
        else {
            validRows.push(row);
        }
    }
    if (staleIds.length > 0) {
        await prisma.buyerCartItem.deleteMany({ where: { id: { in: staleIds } } });
    }
    return mapCartRows(validRows, warnings);
}
async function normalizeAndValidateCartInputs(rawItems, existingByListing) {
    const warnings = [];
    const aggregated = new Map();
    if (existingByListing) {
        for (const [lid, qty] of existingByListing.entries()) {
            aggregated.set(lid, qty);
        }
    }
    for (const entry of rawItems) {
        const lid = typeof entry?.listingId === 'string' ? entry.listingId.trim() : '';
        const qty = Number(entry?.quantity);
        if (!lid || !Number.isFinite(qty) || qty <= 0)
            continue;
        if (qty > 100000) {
            warnings.push(`Capped unusually large cart quantity for item (${lid}).`);
        }
        const cleanQty = Number(Math.min(100000, qty).toFixed(2));
        aggregated.set(lid, Number(((aggregated.get(lid) || 0) + cleanQty).toFixed(2)));
    }
    if (aggregated.size === 0) {
        return { validEntries: [], warnings };
    }
    const listings = await prisma.productListing.findMany({
        where: { id: { in: Array.from(aggregated.keys()) } },
        select: {
            id: true,
            name: true,
            unit: true,
            status: true,
            stockQuantity: true,
            reservedQuantity: true,
            minOrderQty: true,
            farmerId: true,
        },
    });
    const listingMap = new Map(listings.map((l) => [l.id, l]));
    const validEntries = [];
    for (const [lid, rawQty] of aggregated.entries()) {
        const l = listingMap.get(lid);
        if (!l || l.status !== 'ACTIVE') {
            warnings.push(`Skipped unavailable product (${l?.name || lid}).`);
            continue;
        }
        const avail = Math.max(0, Number(l.stockQuantity) - Number(l.reservedQuantity || 0));
        if (avail <= 0) {
            warnings.push(`"${l.name}" is currently out of stock.`);
            continue;
        }
        const minQty = Number(l.minOrderQty || 1);
        const clampedQty = Math.min(avail, Math.max(minQty <= avail ? minQty : avail, rawQty));
        if (clampedQty < rawQty) {
            warnings.push(`Reduced "${l.name}" to ${clampedQty} ${l.unit} (maximum available stock).`);
        }
        validEntries.push({ listingId: lid, quantity: clampedQty });
    }
    return { validEntries, warnings };
}
export async function replaceBuyerCart(ctx, rawItems) {
    const { validEntries, warnings } = await normalizeAndValidateCartInputs(rawItems);
    await prisma.$transaction(async (tx) => {
        await tx.buyerCartItem.deleteMany({ where: { buyerId: ctx.userId } });
        if (validEntries.length > 0) {
            await tx.buyerCartItem.createMany({
                data: validEntries.map((e) => ({
                    buyerId: ctx.userId,
                    listingId: e.listingId,
                    quantity: e.quantity,
                })),
            });
        }
    });
    const refreshed = await getBuyerCart(ctx);
    return {
        ...refreshed,
        warnings: [...warnings, ...refreshed.warnings],
    };
}
export async function syncBuyerCart(ctx, guestItems) {
    const existingRows = await prisma.buyerCartItem.findMany({
        where: { buyerId: ctx.userId },
        select: { listingId: true, quantity: true },
    });
    const existingMap = new Map(existingRows.map((r) => [r.listingId, Number(r.quantity)]));
    const { validEntries, warnings } = await normalizeAndValidateCartInputs(guestItems, existingMap);
    await prisma.$transaction(async (tx) => {
        await tx.buyerCartItem.deleteMany({ where: { buyerId: ctx.userId } });
        if (validEntries.length > 0) {
            await tx.buyerCartItem.createMany({
                data: validEntries.map((e) => ({
                    buyerId: ctx.userId,
                    listingId: e.listingId,
                    quantity: e.quantity,
                })),
            });
        }
    });
    const refreshed = await getBuyerCart(ctx);
    return {
        ...refreshed,
        warnings: [...warnings, ...refreshed.warnings],
    };
}
export async function clearBuyerCart(ctx) {
    await prisma.buyerCartItem.deleteMany({ where: { buyerId: ctx.userId } });
    return { success: true };
}
/** 11. Public Landing & Marketplace Overview (100% real database aggregates) */
export async function getPublicMarketplaceOverview() {
    const [verifiedFarmersCount, activeBuyersCount, activeCities, totalProductsCount, finishedDeliveriesCount, deliveredCount, activeListings, rawReviews, reviewStatsAgg, verifiedReviewsCount,] = await Promise.all([
        prisma.farmerProfile.count({ where: { verificationStatus: 'VERIFIED' } }),
        prisma.user.count({ where: { role: 'BUYER', isActive: true } }),
        prisma.city.findMany({
            where: { isActive: true },
            orderBy: { name: 'asc' },
            take: 25,
            select: {
                id: true,
                name: true,
                regionName: true,
                latitude: true,
                longitude: true,
                markets: {
                    where: { isActive: true },
                    select: {
                        _count: {
                            select: {
                                farmerProfiles: {
                                    where: { verificationStatus: 'VERIFIED' },
                                },
                            },
                        },
                    },
                },
            },
        }),
        prisma.productListing.count({ where: { status: 'ACTIVE', stockQuantity: { gt: 0 } } }),
        prisma.deliveryJob.count({ where: { status: { in: ['DELIVERED', 'FAILED', 'CANCELLED'] } } }),
        prisma.deliveryJob.count({ where: { status: 'DELIVERED' } }),
        prisma.productListing.findMany({
            where: {
                status: 'ACTIVE',
                stockQuantity: { gt: 0 },
                farmerProfile: { verificationStatus: 'VERIFIED' },
            },
            orderBy: { createdAt: 'desc' },
            take: 60,
            select: {
                id: true,
                name: true,
                pricePerUnit: true,
                unit: true,
                qualityGrade: true,
                createdAt: true,
                category: { select: { name: true } },
                images: {
                    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
                    take: 1,
                    select: { url: true },
                },
                farmerProfile: {
                    select: {
                        region: true,
                        market: { select: { city: { select: { name: true } } } },
                    },
                },
            },
        }),
        prisma.review.findMany({
            where: { status: 'PUBLISHED', comment: { not: null } },
            orderBy: [{ isVerified: 'desc' }, { rating: 'desc' }, { createdAt: 'desc' }],
            take: 24,
            select: PUBLIC_TESTIMONIAL_SELECT,
        }),
        prisma.review.aggregate({
            where: { status: 'PUBLISHED', comment: { not: null } },
            _avg: { rating: true },
            _count: { _all: true },
        }),
        prisma.review.count({
            where: { status: 'PUBLISHED', comment: { not: null }, isVerified: true },
        }),
    ]);
    const cities = activeCities.map((c) => ({
        id: c.id,
        name: c.name,
        region: c.regionName || 'Ethiopia',
        latitude: c.latitude,
        longitude: c.longitude,
        activeFarmersCount: c.markets.reduce((sum, m) => sum + m._count.farmerProfiles, 0),
    }));
    const nowMs = Date.now();
    const sevenDaysAgo = new Date(nowMs - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(nowMs - 30 * 24 * 60 * 60 * 1000);
    const listingIds = activeListings.map((l) => l.id);
    const validOrderStats = new Map();
    if (listingIds.length > 0) {
        const validItems = await prisma.orderItem.findMany({
            where: {
                listingId: { in: listingIds },
                order: {
                    status: { notIn: ['DRAFT', 'CANCELLED', 'REFUNDED'] },
                    paymentStatus: { notIn: ['FAILED', 'REFUNDED'] },
                },
            },
            select: {
                listingId: true,
                order: { select: { createdAt: true } },
            },
        });
        for (const oi of validItems) {
            const cur = validOrderStats.get(oi.listingId) ?? { total: 0, orders30d: 0, recent7d: 0 };
            cur.total += 1;
            if (oi.order.createdAt >= thirtyDaysAgo) {
                cur.orders30d += 1;
            }
            if (oi.order.createdAt >= sevenDaysAgo) {
                cur.recent7d += 1;
            }
            validOrderStats.set(oi.listingId, cur);
        }
    }
    const buckets = new Map();
    for (const item of activeListings) {
        const cleanName = item.name.trim();
        if (cleanName.length < 3)
            continue;
        const key = `${cleanName.toLowerCase()}__${item.unit.trim().toLowerCase()}`;
        const price = Number(item.pricePerUnit);
        const hubCity = item.farmerProfile?.market?.city?.name?.trim() || null;
        const regionCity = item.farmerProfile?.region?.trim() || null;
        const cityName = hubCity || regionCity || 'Ethiopia';
        const imageUrl = item.images?.[0]?.url ?? null;
        const itemStats = validOrderStats.get(item.id) ?? { total: 0, orders30d: 0, recent7d: 0 };
        const createdAtMs = item.createdAt ? new Date(item.createdAt).getTime() : 0;
        const existing = buckets.get(key);
        if (!existing) {
            buckets.set(key, {
                listingId: item.id,
                productName: cleanName,
                categoryName: item.category?.name || 'Produce',
                unit: item.unit,
                prices: Number.isFinite(price) ? [price] : [],
                listingsCount: 1,
                totalOrders: itemStats.total,
                orderCount: itemStats.orders30d,
                recent7dOrders: itemStats.recent7d,
                cityName,
                cityFromHub: Boolean(hubCity),
                qualityGrade: item.qualityGrade,
                imageUrl,
                latestAtMs: createdAtMs,
            });
        }
        else {
            if (Number.isFinite(price))
                existing.prices.push(price);
            existing.listingsCount += 1;
            existing.totalOrders += itemStats.total;
            existing.orderCount += itemStats.orders30d;
            existing.recent7dOrders += itemStats.recent7d;
            if (!existing.cityFromHub && hubCity) {
                existing.cityName = hubCity;
                existing.cityFromHub = true;
            }
            else if (existing.cityName === 'Ethiopia' && cityName !== 'Ethiopia') {
                existing.cityName = cityName;
            }
            if (!existing.imageUrl && imageUrl)
                existing.imageUrl = imageUrl;
            if (createdAtMs > existing.latestAtMs)
                existing.latestAtMs = createdAtMs;
        }
    }
    const trendingProducts = Array.from(buckets.values())
        .filter((b) => b.prices.length > 0)
        .sort((a, b) => {
        const scoreA = a.recent7dOrders * 5 + a.orderCount * 2 + a.totalOrders + a.listingsCount * 3;
        const scoreB = b.recent7dOrders * 5 + b.orderCount * 2 + b.totalOrders + b.listingsCount * 3;
        if (scoreB !== scoreA)
            return scoreB - scoreA;
        return b.latestAtMs - a.latestAtMs;
    })
        .slice(0, 6)
        .map((b) => {
        const minPrice = Math.min(...b.prices);
        const maxPrice = Math.max(...b.prices);
        const avgPrice = Math.round(b.prices.reduce((s, p) => s + p, 0) / b.prices.length);
        const effectiveOrders = b.orderCount > 0 ? b.orderCount : b.totalOrders;
        const trendSignal = b.recent7dOrders >= 3
            ? 'High Demand'
            : effectiveOrders > 0
                ? 'Popular Harvest'
                : b.listingsCount >= 2
                    ? 'Multi-Farm Supply'
                    : 'Fresh Harvest';
        return {
            listingId: b.listingId,
            productName: b.productName,
            categoryName: b.categoryName,
            unit: b.unit,
            minPrice,
            maxPrice,
            avgPrice,
            listingsCount: b.listingsCount,
            orderCount: effectiveOrders,
            recent7dOrders: b.recent7dOrders,
            trendSignal,
            cityName: b.cityName,
            qualityGrade: b.qualityGrade,
            imageUrl: b.imageUrl,
        };
    });
    const hasActiveDemandTrends = trendingProducts.some((t) => t.orderCount > 0);
    const featuredMarketPrice = trendingProducts[0] ?? null;
    const testimonials = mapPublicTestimonials(rawReviews, 9);
    const totalPublishedTestimonials = reviewStatsAgg._count._all;
    const averageRating = totalPublishedTestimonials > 0 && reviewStatsAgg._avg.rating !== null
        ? Number(reviewStatsAgg._avg.rating.toFixed(1))
        : null;
    return {
        stats: {
            verifiedFarmersCount,
            activeBuyersCount,
            activeCitiesCount: cities.length,
            totalProductsCount,
            deliverySuccessRatePct: finishedDeliveriesCount > 0 ? Math.round((deliveredCount / finishedDeliveriesCount) * 100) : null,
            finishedDeliveriesCount,
        },
        cities,
        hasActiveDemandTrends,
        featuredMarketPrice,
        trendingProducts,
        testimonials,
        testimonialSummary: {
            averageRating,
            totalReviews: totalPublishedTestimonials,
            verifiedCount: verifiedReviewsCount,
        },
    };
}
const PUBLIC_TESTIMONIAL_SELECT = {
    id: true,
    rating: true,
    comment: true,
    reply: true,
    isVerified: true,
    targetRole: true,
    createdAt: true,
    order: { select: { tradeType: true } },
    listing: { select: { name: true } },
    targetUser: {
        select: {
            fullName: true,
            farmerProfile: { select: { farmName: true } },
        },
    },
    reviewer: {
        select: {
            id: true,
            fullName: true,
            role: true,
            userProfile: { select: { avatarUrl: true } },
            buyerProfile: { select: { preferredDeliveryAddress: true } },
            farmerProfile: {
                select: {
                    region: true,
                    farmName: true,
                    market: { select: { city: { select: { name: true } } } },
                },
            },
            deliveryProfile: {
                select: {
                    vehicleType: true,
                    deliveryZone: { select: { city: { select: { name: true } } } },
                },
            },
        },
    },
};
function mapPublicTestimonials(rawReviews, maxItems = 9) {
    const seenReviewers = new Set();
    const results = [];
    for (const r of rawReviews) {
        const quote = typeof r.comment === 'string' ? r.comment.trim() : '';
        if (quote.length < 8)
            continue;
        const reviewerId = r.reviewer?.id || r.id;
        if (seenReviewers.has(reviewerId))
            continue;
        seenReviewers.add(reviewerId);
        const role = r.reviewer?.role || 'BUYER';
        const roleLabel = role === 'FARMER'
            ? r.reviewer?.farmerProfile?.farmName || 'Verified Farmer'
            : role === 'DELIVERY_WORKER'
                ? 'Logistics Partner'
                : r.order?.tradeType === 'INTERCITY'
                    ? 'Wholesale Buyer'
                    : 'Verified Buyer';
        const buyerCity = r.reviewer?.buyerProfile?.preferredDeliveryAddress?.split(',').pop()?.trim();
        const farmerCity = r.reviewer?.farmerProfile?.region || r.reviewer?.farmerProfile?.market?.city?.name;
        const workerCity = r.reviewer?.deliveryProfile?.deliveryZone?.city?.name;
        const location = buyerCity || farmerCity || workerCity || 'Ethiopia';
        const targetName = r.targetUser?.farmerProfile?.farmName || r.targetUser?.fullName || null;
        const contextLabel = r.listing?.name ||
            (r.targetRole === 'DELIVERY_WORKER'
                ? 'Delivery Service'
                : targetName
                    ? `From ${targetName}`
                    : r.order?.tradeType === 'INTERCITY'
                        ? 'Intercity Wholesale'
                        : 'Direct Farm Order');
        results.push({
            id: r.id,
            name: r.reviewer?.fullName || 'AgriMarket Member',
            role: roleLabel,
            reviewerRole: role,
            location,
            rating: r.rating,
            quote,
            avatarUrl: resolveRealMediaUrl(r.reviewer?.userProfile?.avatarUrl ?? null),
            isVerified: Boolean(r.isVerified),
            tradeType: r.order?.tradeType ?? null,
            contextLabel,
            targetName,
            farmerReply: typeof r.reply === 'string' && r.reply.trim() ? r.reply.trim() : null,
            createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt || ''),
        });
        if (results.length >= maxItems)
            break;
    }
    return results;
}
export async function getPublicTestimonials(options = {}) {
    const limit = Math.min(24, Math.max(1, Number(options.limit || 9)));
    const normalizedRole = options.role?.trim().toUpperCase();
    const validRole = normalizedRole === 'BUYER' || normalizedRole === 'FARMER' || normalizedRole === 'DELIVERY_WORKER'
        ? normalizedRole
        : undefined;
    const where = {
        status: 'PUBLISHED',
        comment: { not: null },
        ...(validRole ? { reviewer: { role: validRole } } : {}),
    };
    const [rawReviews, reviewStatsAgg, verifiedReviewsCount] = await Promise.all([
        prisma.review.findMany({
            where,
            orderBy: [{ isVerified: 'desc' }, { rating: 'desc' }, { createdAt: 'desc' }],
            take: limit * 2,
            select: PUBLIC_TESTIMONIAL_SELECT,
        }),
        prisma.review.aggregate({
            where: { status: 'PUBLISHED', comment: { not: null } },
            _avg: { rating: true },
            _count: { _all: true },
        }),
        prisma.review.count({
            where: { status: 'PUBLISHED', comment: { not: null }, isVerified: true },
        }),
    ]);
    const totalPublishedTestimonials = reviewStatsAgg._count._all;
    const averageRating = totalPublishedTestimonials > 0 && reviewStatsAgg._avg.rating !== null
        ? Number(reviewStatsAgg._avg.rating.toFixed(1))
        : null;
    return {
        items: mapPublicTestimonials(rawReviews, limit),
        summary: {
            averageRating,
            totalReviews: totalPublishedTestimonials,
            verifiedCount: verifiedReviewsCount,
        },
    };
}
//# sourceMappingURL=buyer.service.js.map
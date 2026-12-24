import prisma from '../../config/prisma.js';
import * as buyerService from '../buyer.service.js';
import { asBoundedFloat, asBoundedInt, asOptionalString, } from './types.js';
async function resolveCoordinates(cityName, userId) {
    if (cityName) {
        const city = await prisma.city.findFirst({
            where: {
                isActive: true,
                name: { contains: cityName, mode: 'insensitive' },
            },
            select: { name: true, latitude: true, longitude: true },
        });
        if (city) {
            return {
                lat: city.latitude,
                lng: city.longitude,
                resolvedLocationLabel: city.name,
            };
        }
    }
    if (userId) {
        const [addr, liveLoc, buyerProfile] = await Promise.all([
            prisma.buyerAddress.findFirst({
                where: { buyerId: userId },
                orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
                select: { city: true, latitude: true, longitude: true },
            }),
            prisma.userLocation.findUnique({
                where: { userId },
                select: { latitude: true, longitude: true },
            }),
            prisma.buyerProfile.findUnique({
                where: { userId },
                select: { preferredDeliveryAddress: true, preferredLatitude: true, preferredLongitude: true },
            }),
        ]);
        if (addr && Number.isFinite(addr.latitude) && Number.isFinite(addr.longitude)) {
            return {
                lat: addr.latitude,
                lng: addr.longitude,
                resolvedLocationLabel: addr.city || 'Saved delivery address',
            };
        }
        if (liveLoc) {
            return {
                lat: liveLoc.latitude,
                lng: liveLoc.longitude,
                resolvedLocationLabel: 'Current saved GPS location',
            };
        }
        if (buyerProfile?.preferredLatitude && buyerProfile?.preferredLongitude) {
            return {
                lat: buyerProfile.preferredLatitude,
                lng: buyerProfile.preferredLongitude,
                resolvedLocationLabel: buyerProfile.preferredDeliveryAddress || 'Saved location',
            };
        }
    }
    // Default regional marketplace hub (Addis Ababa)
    return { lat: 9.0125, lng: 38.7636, resolvedLocationLabel: 'Addis Ababa (Default Hub)' };
}
const ALL_ROLES = ['GUEST', 'BUYER', 'FARMER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'];
export const productTools = [
    {
        name: 'getAvailableProducts',
        allowedRoles: ALL_ROLES,
        definition: {
            type: 'function',
            function: {
                name: 'getAvailableProducts',
                description: 'Search active available agricultural products in the marketplace by keyword, category, city/location, or sort order (nearest, price ascending/descending, top rated). Read-only.',
                parameters: {
                    type: 'object',
                    properties: {
                        search: { type: 'string', description: 'Product name or keyword, e.g. tomatoes, potatoes, teff.' },
                        category: { type: 'string', description: 'Category slug or name, e.g. vegetables, grains.' },
                        city: { type: 'string', description: 'Ethiopian city name to center search around, e.g. Addis Ababa, Adama, Hawassa.' },
                        sortBy: { type: 'string', enum: ['distance', 'price_asc', 'price_desc', 'rating'] },
                        limit: { type: 'integer', description: 'Maximum results (1-10).' },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            const search = asOptionalString(args.search, 80);
            const category = asOptionalString(args.category, 60);
            const city = asOptionalString(args.city, 60);
            const sortRaw = asOptionalString(args.sortBy, 20);
            const sortBy = sortRaw === 'price_asc' || sortRaw === 'price_desc' || sortRaw === 'rating'
                ? sortRaw
                : 'distance';
            const limit = asBoundedInt(args.limit, 6, 1, 10);
            const coords = await resolveCoordinates(city, actor.userId);
            const products = await buyerService.searchProducts({
                ...(search ? { search } : {}),
                ...(category ? { category } : {}),
                sortBy,
                limit,
                userLat: coords.lat,
                userLng: coords.lng,
            });
            return {
                locationUsed: coords.resolvedLocationLabel,
                totalMatches: products.length,
                products: products.slice(0, limit).map((p) => ({
                    id: p.id,
                    name: p.name,
                    category: p.categoryName || 'Produce',
                    pricePerUnitEtb: p.pricePerUnit,
                    unit: p.unit,
                    availableStock: p.availableStock ?? p.stockQuantity,
                    minOrderQty: p.minOrderQty,
                    qualityGrade: p.qualityGrade,
                    intercityEligible: Boolean(p.intercityEligible),
                    originCity: p.originCity || null,
                    distanceKm: p.distanceKm ?? null,
                    farmerName: p.farmName || p.farmerName || 'Verified Grower',
                    farmerRating: p.averageRating ?? null,
                })),
            };
        },
    },
    {
        name: 'getProductPriceInfo',
        allowedRoles: ALL_ROLES,
        definition: {
            type: 'function',
            function: {
                name: 'getProductPriceInfo',
                description: 'Look up live current prices, minimum/maximum price range, units, and availability for a named agricultural product in a city or across active farms.',
                parameters: {
                    type: 'object',
                    properties: {
                        productName: { type: 'string', description: 'Produce name such as tomatoes, onions, teff, potatoes.' },
                        city: { type: 'string', description: 'Optional city filter or proximity reference.' },
                    },
                    required: ['productName'],
                },
            },
        },
        execute: async (args, actor) => {
            const productName = asOptionalString(args.productName, 80);
            if (!productName) {
                return { matches: [], note: 'Please specify a product name to check live pricing.' };
            }
            const city = asOptionalString(args.city, 60);
            const coords = await resolveCoordinates(city, actor.userId);
            const list = await buyerService.searchProducts({
                search: productName,
                sortBy: 'price_asc',
                limit: 8,
                userLat: coords.lat,
                userLng: coords.lng,
            });
            const prices = list.map((p) => Number(p.pricePerUnit)).filter((n) => Number.isFinite(n));
            const minPriceEtb = prices.length ? Math.min(...prices) : null;
            const maxPriceEtb = prices.length ? Math.max(...prices) : null;
            return {
                productQuery: productName,
                locationUsed: coords.resolvedLocationLabel,
                listingCount: list.length,
                minPriceEtb,
                maxPriceEtb,
                listings: list.slice(0, 6).map((p) => ({
                    id: p.id,
                    name: p.name,
                    pricePerUnitEtb: p.pricePerUnit,
                    unit: p.unit,
                    availableStock: p.availableStock ?? p.stockQuantity,
                    originCity: p.originCity || null,
                    distanceKm: p.distanceKm ?? null,
                    farmName: p.farmName || p.farmerName || 'Verified Grower',
                })),
            };
        },
    },
    {
        name: 'getNearbyFarmers',
        allowedRoles: ALL_ROLES,
        definition: {
            type: 'function',
            function: {
                name: 'getNearbyFarmers',
                description: 'Discover verified farmers near a city or the buyer location, optionally filtered by what produce they sell (e.g., tomatoes).',
                parameters: {
                    type: 'object',
                    properties: {
                        city: { type: 'string', description: 'City name such as Addis Ababa, Adama, Hawassa, Bahir Dar.' },
                        productKeyword: { type: 'string', description: 'Optional produce keyword to filter farmers offering that crop.' },
                        radiusKm: { type: 'number', description: 'Search radius in kilometers (5-150).' },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            const city = asOptionalString(args.city, 60);
            const productKeyword = asOptionalString(args.productKeyword, 60)?.toLowerCase();
            const radiusKm = asBoundedFloat(args.radiusKm, 50, 5, 150);
            const coords = await resolveCoordinates(city, actor.userId);
            let farmers = await buyerService.getNearbyFarmers(coords.lat, coords.lng, radiusKm);
            if (productKeyword) {
                farmers = farmers.filter((f) => {
                    const text = [
                        f.farmName,
                        f.name,
                        f.locationName,
                        ...(Array.isArray(f.productsList) ? f.productsList : []),
                    ]
                        .filter(Boolean)
                        .join(' ')
                        .toLowerCase();
                    return text.includes(productKeyword);
                });
            }
            return {
                locationUsed: coords.resolvedLocationLabel,
                radiusKm,
                farmerCount: farmers.length,
                farmers: farmers.slice(0, 6).map((f) => ({
                    farmerId: f.id,
                    farmName: f.farmName,
                    fullName: f.name,
                    location: f.locationName,
                    distanceKm: f.distanceKm,
                    rating: f.averageRating ?? null,
                    reviewsCount: f.reviewsCount ?? 0,
                    activeProducts: Array.isArray(f.productsList) ? f.productsList.slice(0, 4) : [],
                    priceRange: f.priceRangeDisplay,
                })),
            };
        },
    },
    {
        name: 'getMarketplaceCategories',
        allowedRoles: ALL_ROLES,
        definition: {
            type: 'function',
            function: {
                name: 'getMarketplaceCategories',
                description: 'List active product categories and current active product listing counts across AgriMarket.',
                parameters: { type: 'object', properties: {} },
            },
        },
        execute: async () => {
            const categories = await buyerService.getCategories();
            return {
                categories: categories.map((c) => ({
                    id: c.id,
                    name: c.name,
                    slug: c.slug,
                    activeListingsCount: c.productCount ?? c.count ?? 0,
                })),
            };
        },
    },
];
//# sourceMappingURL=product-tools.js.map
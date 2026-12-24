import { RatingTargetRole } from '@prisma/client';
import prisma from '../../config/prisma.js';
import { ForbiddenError } from '../../utils/errors.js';
import { RatingService } from '../rating.service.js';
import { asBoundedFloat, asBoundedInt, asOptionalString } from './types.js';
export const farmerTools = [
    {
        name: 'getMyProducts',
        allowedRoles: ['FARMER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyProducts',
                description: 'List the authenticated farmer own product listings with live prices, stock, reserved quantities, status, and low-stock flags.',
                parameters: {
                    type: 'object',
                    properties: {
                        status: { type: 'string', enum: ['ALL', 'ACTIVE', 'PAUSED', 'OUT_OF_STOCK'] },
                        limit: { type: 'integer', description: 'Max items (1-15).' },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const status = asOptionalString(args.status, 20)?.toUpperCase();
            const limit = asBoundedInt(args.limit, 10, 1, 15);
            const listings = await prisma.productListing.findMany({
                where: {
                    farmerId: actor.userId,
                    status: status && ['ACTIVE', 'PAUSED', 'OUT_OF_STOCK'].includes(status)
                        ? status
                        : { not: 'REMOVED' },
                },
                include: { category: { select: { name: true } } },
                orderBy: { updatedAt: 'desc' },
                take: limit,
            });
            return {
                totalReturned: listings.length,
                products: listings.map((p) => {
                    const stock = Number(p.stockQuantity);
                    const reserved = Number(p.reservedQuantity || 0);
                    const available = Math.max(0, Number((stock - reserved).toFixed(3)));
                    return {
                        id: p.id,
                        name: p.name,
                        category: p.category?.name || null,
                        pricePerUnitEtb: Number(p.pricePerUnit),
                        unit: p.unit,
                        stockQuantity: stock,
                        reservedQuantity: reserved,
                        availableStock: available,
                        status: p.status,
                        isLowStock: available <= 15,
                        intercityEligible: p.intercityEligible,
                    };
                }),
            };
        },
    },
    {
        name: 'getMyInventorySummary',
        allowedRoles: ['FARMER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyInventorySummary',
                description: 'Summarize the authenticated farmer inventory health: total products, active listings, out-of-stock items, and products running low on available stock.',
                parameters: {
                    type: 'object',
                    properties: {
                        lowStockThreshold: { type: 'number', description: 'Optional low-stock threshold (default 15).' },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const threshold = asBoundedFloat(args.lowStockThreshold, 15, 1, 500);
            const listings = await prisma.productListing.findMany({
                where: { farmerId: actor.userId, status: { not: 'REMOVED' } },
                select: {
                    id: true,
                    name: true,
                    unit: true,
                    status: true,
                    stockQuantity: true,
                    reservedQuantity: true,
                    pricePerUnit: true,
                },
            });
            const active = listings.filter((l) => l.status === 'ACTIVE');
            const outOfStock = listings.filter((l) => l.status === 'OUT_OF_STOCK' || Math.max(0, Number(l.stockQuantity) - Number(l.reservedQuantity || 0)) <= 0);
            const lowStock = listings
                .map((l) => {
                const available = Math.max(0, Number(l.stockQuantity) - Number(l.reservedQuantity || 0));
                return {
                    id: l.id,
                    name: l.name,
                    unit: l.unit,
                    status: l.status,
                    availableStock: Number(available.toFixed(3)),
                    pricePerUnitEtb: Number(l.pricePerUnit),
                };
            })
                .filter((l) => l.availableStock <= threshold);
            return {
                totalProducts: listings.length,
                activeProducts: active.length,
                pausedProducts: listings.filter((l) => l.status === 'PAUSED').length,
                outOfStockCount: outOfStock.length,
                lowStockThreshold: threshold,
                lowStockProducts: lowStock.slice(0, 10),
            };
        },
    },
    {
        name: 'getMyFarmerOrders',
        allowedRoles: ['FARMER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyFarmerOrders',
                description: 'Check orders received by the authenticated farmer, including counts awaiting confirmation/preparation and latest order statuses.',
                parameters: {
                    type: 'object',
                    properties: {
                        limit: { type: 'integer', description: 'Number of recent orders to inspect (1-10).' },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const limit = asBoundedInt(args.limit, 6, 1, 10);
            const items = await prisma.orderItem.findMany({
                where: { listing: { farmerId: actor.userId } },
                include: {
                    listing: { select: { name: true, unit: true } },
                    order: {
                        select: {
                            id: true,
                            status: true,
                            tradeType: true,
                            fulfillmentType: true,
                            paymentStatus: true,
                            createdAt: true,
                            buyer: { select: { fullName: true } },
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
                take: 40,
            });
            const seenOrders = new Set();
            const distinctOrders = [];
            for (const it of items) {
                if (seenOrders.has(it.order.id))
                    continue;
                seenOrders.add(it.order.id);
                distinctOrders.push({
                    orderId: it.order.id,
                    orderNumber: `#AGRI-${it.order.id.slice(-6).toUpperCase()}`,
                    status: it.order.status,
                    tradeType: it.order.tradeType,
                    paymentStatus: it.order.paymentStatus,
                    productName: it.listing.name,
                    quantity: Number(it.quantity),
                    unit: it.listing.unit,
                    subtotalEtb: Number(it.subtotal),
                    buyerFirstName: (it.order.buyer.fullName || 'Customer').split(' ')[0] || 'Customer',
                    createdAt: it.order.createdAt,
                });
            }
            const awaitingConfirmationStatuses = new Set([
                'PENDING_APPROVAL',
                'APPROVED',
                'CONFIRMED',
            ]);
            const awaitingPreparationStatuses = new Set(['CONFIRMED', 'PREPARING']);
            return {
                totalRecentOrders: distinctOrders.length,
                awaitingConfirmationOrActionCount: distinctOrders.filter((o) => awaitingConfirmationStatuses.has(o.status)).length,
                inPreparationCount: distinctOrders.filter((o) => awaitingPreparationStatuses.has(o.status)).length,
                latestOrder: distinctOrders[0] || null,
                recentOrders: distinctOrders.slice(0, limit),
            };
        },
    },
    {
        name: 'getMyFarmerRatings',
        allowedRoles: ['FARMER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyFarmerRatings',
                description: 'Get the authenticated farmer verified rating average, review count, and star distribution.',
                parameters: { type: 'object', properties: {} },
            },
        },
        execute: async (_args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const summary = await RatingService.getRatingSummary(actor.userId, RatingTargetRole.FARMER);
            return {
                averageRating: summary.averageRating,
                totalReviews: summary.totalReviews,
                distribution: summary.distribution,
            };
        },
    },
];
//# sourceMappingURL=farmer-tools.js.map
import prisma from '../../config/prisma.js';
import * as buyerService from '../buyer.service.js';
import { ForbiddenError } from '../../utils/errors.js';
import { asBoundedInt, asOptionalString } from './types.js';
export const orderTools = [
    {
        name: 'getMyOrders',
        allowedRoles: ['BUYER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyOrders',
                description: 'Retrieve the authenticated customer/buyer own recent orders, statuses, payment states, totals, and item summaries (newest first). Never exposes OTPs or payment secrets.',
                parameters: {
                    type: 'object',
                    properties: {
                        status: {
                            type: 'string',
                            description: 'Optional status filter: PENDING_PAYMENT, CONFIRMED, PREPARING, IN_TRANSIT, DELIVERED, CANCELLED.',
                        },
                        limit: { type: 'integer', description: 'Number of recent orders to return (1-10).' },
                    },
                },
            },
        },
        execute: async (args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const status = asOptionalString(args.status, 32)?.toUpperCase();
            const limit = asBoundedInt(args.limit, 5, 1, 10);
            const rawOrders = await buyerService.getBuyerOrders({ userId: actor.userId, role: actor.role }, status ? { status } : {});
            const orders = rawOrders.slice(0, limit).map((o) => ({
                orderId: o.id,
                orderNumber: o.orderNumber,
                status: o.status,
                fulfillmentType: o.fulfillmentType,
                paymentMethod: o.paymentMethod,
                paymentStatus: o.paymentStatus,
                totalAmountEtb: o.totalAmount,
                deliveryCityOrAddress: o.deliveryAddress,
                createdAt: o.createdAt,
                items: Array.isArray(o.items)
                    ? o.items.map((it) => ({
                        name: it.productName,
                        quantity: Number(it.quantity),
                        unit: it.unit,
                        subtotalEtb: it.subtotal,
                    }))
                    : [],
                canRateAfterDelivery: o.status === 'DELIVERED',
                otpNote: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT'].includes(o.status)
                    ? 'Your 6-digit delivery PIN is visible inside the My Orders screen for handover security.'
                    : undefined,
            }));
            return {
                totalOrders: rawOrders.length,
                orders,
            };
        },
    },
    {
        name: 'getOrderDetails',
        allowedRoles: ['BUYER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getOrderDetails',
                description: 'Retrieve details for a specific order owned by the authenticated buyer (using order UUID or short #AGRI suffix). Rejects access if the order does not belong to the caller.',
                parameters: {
                    type: 'object',
                    properties: {
                        orderId: { type: 'string', description: 'Exact order ID or short order suffix.' },
                    },
                    required: ['orderId'],
                },
            },
        },
        execute: async (args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const rawRef = asOptionalString(args.orderId, 80);
            if (!rawRef) {
                return { found: false, message: 'No matching order was found in your account.' };
            }
            const normalizedSuffix = rawRef.replace(/^#?AGRI-/i, '').trim().toLowerCase();
            // Strictly filter by caller's buyerId so another user's order existence is never leaked
            const matched = await prisma.order.findFirst({
                where: {
                    buyerId: actor.userId,
                    ...(rawRef.length >= 20
                        ? { id: rawRef }
                        : { id: { endsWith: normalizedSuffix, mode: 'insensitive' } }),
                },
                select: { id: true },
            });
            if (!matched) {
                return {
                    found: false,
                    message: 'No matching order was found for your account.',
                };
            }
            const ord = await buyerService.getBuyerOrderDetails(matched.id, {
                userId: actor.userId,
                role: actor.role,
            });
            if (!ord) {
                return {
                    found: false,
                    message: 'No matching order was found for your account.',
                };
            }
            return {
                found: true,
                order: {
                    orderId: ord.id,
                    orderNumber: ord.orderNumber || `#AGRI-${String(ord.id).slice(-6).toUpperCase()}`,
                    status: ord.status,
                    fulfillmentType: ord.fulfillmentType,
                    paymentMethod: ord.paymentMethod,
                    paymentStatus: ord.paymentStatus,
                    productSubtotalEtb: ord.productSubtotal,
                    deliveryFeeEtb: ord.deliveryFee,
                    platformCommissionEtb: ord.platformCommission,
                    totalAmountEtb: ord.totalAmount,
                    deliveryAddress: ord.deliveryAddress,
                    createdAt: ord.createdAt,
                    items: (ord.items || []).map((it) => ({
                        name: it.productName,
                        quantity: Number(it.quantity),
                        unit: it.unit,
                        subtotalEtb: it.subtotal,
                        farmerName: it.farmerName,
                    })),
                },
            };
        },
    },
    {
        name: 'getMyAccountInformation',
        allowedRoles: ['BUYER', 'FARMER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getMyAccountInformation',
                description: 'Retrieve the authenticated user profile summary, verified status, role, language preference, SMS alert setting, and role-specific onboarding state.',
                parameters: { type: 'object', properties: {} },
            },
        },
        execute: async (_args, actor) => {
            if (!actor.userId)
                throw new ForbiddenError('Authentication required.');
            const user = await prisma.user.findUnique({
                where: { id: actor.userId },
                select: {
                    id: true,
                    fullName: true,
                    role: true,
                    isVerified: true,
                    isActive: true,
                    onboardingStatus: true,
                    createdAt: true,
                    userProfile: {
                        select: {
                            preferredLanguage: true,
                            orderSmsUpdates: true,
                        },
                    },
                    farmerProfile: {
                        select: {
                            farmName: true,
                            verificationStatus: true,
                            region: true,
                            woreda: true,
                        },
                    },
                    deliveryProfile: {
                        select: {
                            vehicleType: true,
                            availability: true,
                            verificationStatus: true,
                            vehicleCapacityKg: true,
                            hasRefrigeration: true,
                            activeJobCount: true,
                        },
                    },
                },
            });
            if (!user) {
                return { found: false };
            }
            return {
                found: true,
                account: {
                    userId: user.id,
                    fullName: user.fullName,
                    role: user.role,
                    isVerified: user.isVerified,
                    onboardingStatus: user.onboardingStatus,
                    preferredLanguage: user.userProfile?.preferredLanguage || 'en',
                    orderSmsUpdates: user.userProfile?.orderSmsUpdates ?? true,
                    memberSince: user.createdAt,
                    ...(user.farmerProfile ? { farmerProfile: user.farmerProfile } : {}),
                    ...(user.deliveryProfile ? { deliveryProfile: user.deliveryProfile } : {}),
                },
            };
        },
    },
];
//# sourceMappingURL=order-tools.js.map
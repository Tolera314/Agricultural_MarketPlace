import prisma from '../config/prisma.js';
import { AuditAction, VerificationStatus, ListingStatus, OrderStatus, PaymentMethod, PaymentStatus, ApprovalStatus, ReconciliationStatus } from '@prisma/client';
import { NotificationService } from './notification.service.js';
import { inventoryService } from './logistics/inventory.service.js';
import { shipmentService } from './logistics/shipment.service.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../utils/errors.js';
import { sanitizeActorId } from '../middleware/requireAuth.js';
import { getPlatformSettings } from './governance.service.js';
import { FinancialLedgerService } from './financial-ledger.service.js';
import { syncParentOrderStatus } from './order-hierarchy.service.js';
import { resolveRealMediaUrl } from './cloudinary.service.js';
const PAYMENT_METHOD_FILTER_ALIASES = {
    COD: PaymentMethod.CASH_ON_DELIVERY,
    CASH: PaymentMethod.CASH_ON_DELIVERY,
    CASH_ON_DELIVERY: PaymentMethod.CASH_ON_DELIVERY,
    CHAPA: PaymentMethod.CHAPA,
    TELEBIRR: PaymentMethod.TELEBIRR,
    CBEBIRR: PaymentMethod.CBEBIRR,
    CBE_BIRR: PaymentMethod.CBEBIRR,
    BANK_TRANSFER: PaymentMethod.BANK_TRANSFER,
    BANK: PaymentMethod.BANK_TRANSFER,
    OTHER_DIGITAL: PaymentMethod.OTHER_DIGITAL,
};
function normalizePaymentMethodFilter(raw) {
    if (!raw)
        return undefined;
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed || trimmed === 'ALL')
        return undefined;
    const mapped = PAYMENT_METHOD_FILTER_ALIASES[trimmed];
    if (!mapped) {
        throw new ValidationError(`Unsupported payment method filter: ${raw}`, 'method');
    }
    return mapped;
}
const VALID_PAYMENT_STATUS_FILTERS = new Set(Object.values(PaymentStatus));
function calculateDateRange(options) {
    const now = new Date();
    const period = options?.period || '7d';
    if (options?.startDate && options?.endDate) {
        return {
            gte: new Date(options.startDate),
            lte: new Date(options.endDate),
        };
    }
    if (period === 'today') {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
        return { gte: start, lte: now };
    }
    if (period === '7d') {
        const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        return { gte: start, lte: now };
    }
    if (period === '30d') {
        const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        return { gte: start, lte: now };
    }
    if (period === 'month') {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        return { gte: start, lte: now };
    }
    return null; // 'all'
}
function calculateTrendRanges(options) {
    const bounded = calculateDateRange(options);
    if (!bounded) {
        const now = new Date();
        const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
        return {
            current: { gte: new Date(now.getTime() - thirtyDaysMs), lte: now },
            previous: { gte: new Date(now.getTime() - 2 * thirtyDaysMs), lte: new Date(now.getTime() - thirtyDaysMs) },
            suffix: 'last 30d',
        };
    }
    const spanMs = Math.max(24 * 60 * 60 * 1000, bounded.lte.getTime() - bounded.gte.getTime());
    return {
        current: bounded,
        previous: { gte: new Date(bounded.gte.getTime() - spanMs), lte: bounded.gte },
        suffix: options?.period === 'today' ? 'vs yesterday' : 'vs prev period',
    };
}
function formatPeriodTrend(currentVal, prevVal, suffix) {
    if (prevVal <= 0 && currentVal <= 0) {
        return `No new activity (${suffix})`;
    }
    if (prevVal <= 0) {
        return `+${currentVal.toLocaleString()} new (${suffix})`;
    }
    const pct = ((currentVal - prevVal) / prevVal) * 100;
    const rounded = Math.round(pct * 10) / 10;
    const sign = rounded > 0 ? '+' : '';
    return `${sign}${rounded}% ${suffix}`;
}
function normalizeVerificationStatus(status) {
    const upper = String(status || '').trim().toUpperCase();
    if (upper === 'APPROVED' || upper === 'VERIFIED')
        return VerificationStatus.VERIFIED;
    if (upper === 'REJECTED' || upper === 'REJECT')
        return VerificationStatus.REJECTED;
    if (upper === 'SUSPENDED' || upper === 'SUSPEND')
        return VerificationStatus.SUSPENDED;
    if (upper === 'PENDING')
        return VerificationStatus.PENDING;
    throw new BusinessRuleError(`Invalid verification status "${status}". Allowed values: VERIFIED, REJECTED, SUSPENDED, PENDING.`, 'INVALID_VERIFICATION_STATUS', 'status', 400);
}
async function resolveDbActorId(db, actorId) {
    const safe = sanitizeActorId(actorId);
    if (!safe)
        return null;
    const user = await db.user.findUnique({ where: { id: safe }, select: { id: true } });
    return user?.id || null;
}
function parsePagination(pageInput, limitInput, defaultLimit = 100) {
    const page = Math.max(1, Number(pageInput) || 1);
    const limit = Math.min(200, Math.max(1, Number(limitInput) || defaultLimit));
    return { page, limit, skip: (page - 1) * limit };
}
/**
 * Administrative order-status override whitelist.
 * Admins may correct orders forward through fulfilment, cancel non-terminal
 * orders, or resolve disputes — but may never skip payment, fabricate a
 * refund, or resurrect terminal orders. REFUNDED is intentionally absent:
 * refunds must be processed through the payment provider workflow.
 */
const ADMIN_ORDER_STATUS_TRANSITIONS = {
    [OrderStatus.DRAFT]: [OrderStatus.CANCELLED],
    [OrderStatus.PENDING_APPROVAL]: [OrderStatus.APPROVED, OrderStatus.CANCELLED],
    [OrderStatus.APPROVED]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
    [OrderStatus.PENDING_PAYMENT]: [OrderStatus.CANCELLED],
    [OrderStatus.CONFIRMED]: [OrderStatus.PREPARING, OrderStatus.DISPUTED, OrderStatus.CANCELLED],
    [OrderStatus.PREPARING]: [OrderStatus.READY_FOR_PICKUP, OrderStatus.DISPUTED, OrderStatus.CANCELLED],
    [OrderStatus.READY_FOR_PICKUP]: [OrderStatus.IN_TRANSIT, OrderStatus.DISPUTED, OrderStatus.CANCELLED],
    [OrderStatus.IN_TRANSIT]: [OrderStatus.DELIVERED, OrderStatus.PARTIALLY_DELIVERED, OrderStatus.DISPUTED],
    [OrderStatus.DELIVERED]: [],
    [OrderStatus.PARTIALLY_DELIVERED]: [OrderStatus.DELIVERED, OrderStatus.DISPUTED],
    [OrderStatus.DISPUTED]: [
        OrderStatus.CONFIRMED,
        OrderStatus.PREPARING,
        OrderStatus.READY_FOR_PICKUP,
        OrderStatus.IN_TRANSIT,
        OrderStatus.DELIVERED,
        OrderStatus.PARTIALLY_DELIVERED,
        OrderStatus.CANCELLED,
    ],
    [OrderStatus.CANCELLED]: [],
    [OrderStatus.REFUNDED]: [],
};
/** Statuses that represent goods/services already committed to fulfilment. */
const POST_PAYMENT_ORDER_STATUSES = [
    OrderStatus.CONFIRMED,
    OrderStatus.PREPARING,
    OrderStatus.READY_FOR_PICKUP,
    OrderStatus.IN_TRANSIT,
    OrderStatus.DELIVERED,
    OrderStatus.PARTIALLY_DELIVERED,
];
export class AdminService {
    /**
     * Helper to write an immutable audit log entry
     */
    static async logAction(data) {
        try {
            let validActorId = null;
            if (data.actorId && !data.actorId.startsWith('dev-')) {
                const userExists = await prisma.user.findUnique({
                    where: { id: data.actorId },
                    select: { id: true },
                });
                if (userExists)
                    validActorId = userExists.id;
            }
            await prisma.auditLog.create({
                data: {
                    actorId: validActorId,
                    action: data.action,
                    entityType: data.entityType,
                    entityId: data.entityId,
                    previousValue: data.previousValue ? JSON.parse(JSON.stringify(data.previousValue)) : undefined,
                    newValue: data.newValue ? JSON.parse(JSON.stringify(data.newValue)) : undefined,
                    reason: data.reason || null,
                    ipAddress: data.ipAddress || null,
                    userAgent: data.userAgent || null,
                },
            });
        }
        catch (e) {
            console.error('Failed to record audit log:', e);
        }
    }
    /**
     * Main Admin Dashboard Overview Metrics
     */
    static async getDashboardOverview(filter) {
        try {
            const dateRange = calculateDateRange(filter);
            const orderDateFilter = dateRange
                ? { isParentOrder: false, createdAt: { gte: dateRange.gte, lte: dateRange.lte } }
                : { isParentOrder: false };
            // 1. Core Summary Metrics + Period-over-Period Trend Queries
            const trendWindow = calculateTrendRanges(filter);
            const activeRevenueStatuses = [
                OrderStatus.CONFIRMED,
                OrderStatus.PREPARING,
                OrderStatus.READY_FOR_PICKUP,
                OrderStatus.IN_TRANSIT,
                OrderStatus.DELIVERED,
            ];
            const [farmerStatusGroups, totalBuyers, totalOrders, completedOrderSums, pendingApprovalCount, lowStockCount,] = await Promise.all([
                prisma.farmerProfile.groupBy({
                    by: ['verificationStatus'],
                    _count: { _all: true },
                }),
                prisma.buyerProfile.count(),
                prisma.order.count({
                    where: orderDateFilter,
                }),
                prisma.order.aggregate({
                    where: {
                        status: { in: activeRevenueStatuses },
                        ...orderDateFilter,
                    },
                    _sum: {
                        totalAmount: true,
                        platformCommission: true,
                    },
                }),
                prisma.adminApproval.count({ where: { status: 'PENDING' } }),
                prisma.productListing.count({
                    where: {
                        status: 'ACTIVE',
                        stockQuantity: { lte: 10 },
                    },
                }),
            ]);
            const totalFarmers = farmerStatusGroups.reduce((sum, g) => sum + g._count._all, 0);
            const verifiedFarmers = farmerStatusGroups.find((g) => g.verificationStatus === 'VERIFIED')?._count._all ?? 0;
            const pendingFarmers = farmerStatusGroups.find((g) => g.verificationStatus === 'PENDING')?._count._all ?? 0;
            const [currFarmersInWindow, prevFarmersInWindow, currBuyersInWindow, prevBuyersInWindow,] = await Promise.all([
                prisma.farmerProfile.count({ where: { createdAt: { gte: trendWindow.current.gte, lte: trendWindow.current.lte } } }),
                prisma.farmerProfile.count({ where: { createdAt: { gte: trendWindow.previous.gte, lt: trendWindow.previous.lte } } }),
                prisma.buyerProfile.count({ where: { createdAt: { gte: trendWindow.current.gte, lte: trendWindow.current.lte } } }),
                prisma.buyerProfile.count({ where: { createdAt: { gte: trendWindow.previous.gte, lt: trendWindow.previous.lte } } }),
            ]);
            const [currOrdersInWindow, prevOrdersInWindow, currRevInWindow, prevRevInWindow,] = await Promise.all([
                prisma.order.count({ where: { isParentOrder: false, createdAt: { gte: trendWindow.current.gte, lte: trendWindow.current.lte } } }),
                prisma.order.count({ where: { isParentOrder: false, createdAt: { gte: trendWindow.previous.gte, lt: trendWindow.previous.lte } } }),
                prisma.order.aggregate({
                    where: { isParentOrder: false, status: { in: activeRevenueStatuses }, createdAt: { gte: trendWindow.current.gte, lte: trendWindow.current.lte } },
                    _sum: { totalAmount: true },
                }),
                prisma.order.aggregate({
                    where: { isParentOrder: false, status: { in: activeRevenueStatuses }, createdAt: { gte: trendWindow.previous.gte, lt: trendWindow.previous.lte } },
                    _sum: { totalAmount: true },
                }),
            ]);
            // Financial revenue calculations pushed down to PostgreSQL aggregate
            const grossOrderValue = Number(completedOrderSums._sum?.totalAmount || 0);
            const platformCommission = Number(completedOrderSums._sum?.platformCommission || 0);
            // 2. Order Overview Chart (Local vs Intercity over past 7 days — single batched query)
            const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
            const now = new Date();
            const firstWindowDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
            const windowStart = new Date(firstWindowDate.getFullYear(), firstWindowDate.getMonth(), firstWindowDate.getDate(), 0, 0, 0);
            const windowEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
            const weekOrders = await prisma.order.findMany({
                where: { isParentOrder: false, createdAt: { gte: windowStart, lte: windowEnd } },
                select: { createdAt: true, tradeType: true },
            });
            const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
            const countsByDay = new Map();
            for (const ord of weekOrders) {
                const k = dayKey(new Date(ord.createdAt));
                const entry = countsByDay.get(k) || { local: 0, intercity: 0 };
                if (ord.tradeType === 'LOCAL')
                    entry.local += 1;
                else if (ord.tradeType === 'INTERCITY')
                    entry.intercity += 1;
                countsByDay.set(k, entry);
            }
            const chartData = [];
            for (let i = 6; i >= 0; i--) {
                const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
                const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
                const dayLabel = days[dayStart.getDay() === 0 ? 6 : dayStart.getDay() - 1];
                const bucket = countsByDay.get(dayKey(dayStart)) || { local: 0, intercity: 0 };
                chartData.push({
                    day: dayLabel,
                    date: dayStart.toISOString().split('T')[0],
                    local: bucket.local,
                    intercity: bucket.intercity,
                });
            }
            // 3. Top Products (aggregated from real non-cancelled order items)
            const soldGroups = await prisma.orderItem.groupBy({
                by: ['listingId'],
                where: {
                    order: { status: { notIn: ['CANCELLED', 'REFUNDED'] } },
                },
                _sum: { quantity: true },
                orderBy: { _sum: { quantity: 'desc' } },
                take: 5,
            });
            const topIds = soldGroups.map((g) => g.listingId);
            const topListingsMap = new Map();
            if (topIds.length > 0) {
                const topListings = await prisma.productListing.findMany({
                    where: { id: { in: topIds } },
                    include: { images: { where: { isPrimary: true }, take: 1 } },
                });
                for (const l of topListings) {
                    topListingsMap.set(l.id, l);
                }
            }
            const topProducts = soldGroups
                .map((g) => {
                const prod = topListingsMap.get(g.listingId);
                if (!prod)
                    return null;
                return {
                    id: prod.id,
                    name: prod.name,
                    soldCount: Number(g._sum.quantity || 0),
                    image: resolveRealMediaUrl(prod.images[0]?.url),
                };
            })
                .filter(Boolean);
            // 4. Recent Orders
            const recentOrdersRaw = await prisma.order.findMany({
                take: 6,
                orderBy: { createdAt: 'desc' },
                include: {
                    items: true,
                    buyer: { select: { fullName: true } },
                },
            });
            const recentOrders = recentOrdersRaw.map((o) => {
                const firstItem = o.items[0];
                const snapshot = firstItem?.listingSnapshot || {};
                const itemName = snapshot.name || 'Produce Item';
                const qty = firstItem ? `${Number(firstItem.quantity)} ${snapshot.unit || 'kg'}` : '';
                const displayTitle = qty ? `${itemName} (${qty})` : itemName;
                const route = snapshot.route || o.deliveryAddress || 'Local Market';
                let statusDisplay = 'Processing';
                if (o.status === 'DELIVERED')
                    statusDisplay = 'Delivered';
                else if (o.status === 'IN_TRANSIT')
                    statusDisplay = 'Shipped';
                else if (o.status === 'APPROVED')
                    statusDisplay = 'Approved';
                else if (o.status === 'CONFIRMED' || o.status === 'PREPARING')
                    statusDisplay = 'Processing';
                const d = new Date(o.createdAt);
                const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                const dateFormatted = `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
                return {
                    id: o.id,
                    title: displayTitle,
                    route,
                    priceFormatted: `ETB ${Number(o.totalAmount).toLocaleString()}`,
                    status: statusDisplay,
                    rawStatus: o.status,
                    date: dateFormatted,
                    tradeType: o.tradeType,
                    image: resolveRealMediaUrl(snapshot.image || snapshot.imageUrl),
                };
            });
            // 5. System Alerts (real pending operational alerts only)
            const systemAlerts = [];
            if (pendingFarmers > 0) {
                systemAlerts.push({
                    id: 'alert-pending-farmer',
                    type: 'warning',
                    message: `${pendingFarmers} farmer registration(s) pending approval`,
                    time: 'Active',
                    link: '/dashboard/admin/farmers?status=PENDING',
                });
            }
            if (pendingApprovalCount > 0) {
                systemAlerts.push({
                    id: 'alert-intercity-approval',
                    type: 'warning',
                    message: `${pendingApprovalCount} intercity trade(s) require admin approval`,
                    time: 'Active',
                    link: '/dashboard/admin/intercity',
                });
            }
            if (lowStockCount > 0) {
                systemAlerts.push({
                    id: 'alert-low-stock',
                    type: 'warning',
                    message: `${lowStockCount} active listing(s) running low on stock`,
                    time: 'Active',
                    link: '/dashboard/admin/products?stock=low',
                });
            }
            return {
                metrics: {
                    totalFarmers,
                    totalFarmersTrend: formatPeriodTrend(currFarmersInWindow, prevFarmersInWindow, trendWindow.suffix),
                    verifiedFarmers,
                    pendingFarmers,
                    totalBuyers,
                    totalBuyersTrend: formatPeriodTrend(currBuyersInWindow, prevBuyersInWindow, trendWindow.suffix),
                    totalOrders,
                    totalOrdersTrend: formatPeriodTrend(currOrdersInWindow, prevOrdersInWindow, trendWindow.suffix),
                    totalRevenue: grossOrderValue,
                    totalRevenueFormatted: `ETB ${grossOrderValue.toLocaleString()}`,
                    totalRevenueTrend: formatPeriodTrend(Number(currRevInWindow._sum?.totalAmount || 0), Number(prevRevInWindow._sum?.totalAmount || 0), trendWindow.suffix),
                    platformCommission,
                },
                chartData,
                topProducts,
                recentOrders,
                systemAlerts,
            };
        }
        catch (err) {
            throw err;
        }
    }
    /**
     * Product Management
     */
    static async getProducts(query) {
        const where = {};
        if (query.categoryId)
            where.categoryId = query.categoryId;
        if (query.status)
            where.status = query.status;
        if (query.stock === 'low')
            where.stockQuantity = { lte: 10 };
        if (query.search) {
            where.OR = [
                { name: { contains: query.search, mode: 'insensitive' } },
                { farmer: { fullName: { contains: query.search, mode: 'insensitive' } } },
            ];
        }
        const { page, limit, skip } = parsePagination(query.page, query.limit);
        const [products, total] = await Promise.all([
            prisma.productListing.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: {
                    category: { select: { id: true, name: true } },
                    farmer: { select: { id: true, fullName: true, phone: true } },
                    images: true,
                },
            }),
            prisma.productListing.count({ where }),
        ]);
        return {
            items: products.map((p) => ({
                id: p.id,
                name: p.name,
                category: p.category.name,
                farmerName: p.farmer.fullName,
                farmerPhone: p.farmer.phone,
                pricePerUnit: Number(p.pricePerUnit),
                unit: p.unit,
                stockQuantity: Number(p.stockQuantity),
                status: p.status,
                qualityGrade: p.qualityGrade,
                intercityEligible: p.intercityEligible,
                images: p.images.map((i) => resolveRealMediaUrl(i.url)).filter((u) => Boolean(u)),
                createdAt: p.createdAt,
            })),
            meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        };
    }
    static async updateProductStatus(productId, status, reason, adminId) {
        const validStatuses = ['ACTIVE', 'PAUSED', 'OUT_OF_STOCK', 'REMOVED'];
        if (!validStatuses.includes(status)) {
            throw new ValidationError(`Invalid listing status "${status}".`, 'status');
        }
        const prev = await prisma.productListing.findUnique({ where: { id: productId } });
        if (!prev)
            throw new NotFoundError('Product listing');
        const updated = await prisma.productListing.update({
            where: { id: productId },
            data: { status },
        });
        await this.logAction({
            actorId: adminId,
            action: AuditAction.UPDATE,
            entityType: 'ProductListing',
            entityId: productId,
            previousValue: { status: prev.status },
            newValue: { status },
            reason,
        });
        return updated;
    }
    /**
     * Farmers Management
     */
    static async getFarmers(query) {
        const where = {};
        if (query.status)
            where.verificationStatus = query.status;
        if (query.search) {
            where.OR = [
                { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
                { user: { phone: { contains: query.search } } },
            ];
        }
        const { page, limit, skip } = parsePagination(query.page, query.limit);
        const [farmers, total] = await Promise.all([
            prisma.farmerProfile.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                select: {
                    id: true,
                    userId: true,
                    verificationStatus: true,
                    verificationNote: true,
                    verificationDocuments: true,
                    farmLatitude: true,
                    farmLongitude: true,
                    createdAt: true,
                    user: { select: { id: true, fullName: true, phone: true, email: true, isVerified: true, isActive: true } },
                    market: { select: { id: true, name: true } },
                    _count: { select: { productListings: true } },
                },
            }),
            prisma.farmerProfile.count({ where }),
        ]);
        return {
            items: farmers.map((f) => ({
                id: f.id,
                userId: f.userId,
                farmerName: f.user.fullName,
                phone: f.user.phone,
                email: f.user.email,
                verificationStatus: f.verificationStatus,
                verificationNote: f.verificationNote,
                verificationDocuments: f.verificationDocuments,
                marketName: f.market?.name || 'Local Agro Hub',
                coordinates: { latitude: f.farmLatitude, longitude: f.farmLongitude },
                listingsCount: f._count.productListings,
                createdAt: f.createdAt,
            })),
            meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        };
    }
    static async verifyFarmer(farmerIdentifier, statusInput, note, adminId) {
        const status = normalizeVerificationStatus(statusInput);
        let prev = await prisma.farmerProfile.findFirst({
            where: {
                OR: [
                    { id: farmerIdentifier },
                    { userId: farmerIdentifier },
                ],
            },
        });
        if (!prev) {
            const user = await prisma.user.findUnique({ where: { id: farmerIdentifier } });
            if (user && user.role === 'FARMER') {
                prev = await prisma.farmerProfile.create({
                    data: {
                        userId: user.id,
                        farmName: `${user.fullName}'s Farm`,
                        farmLatitude: 9.0320,
                        farmLongitude: 38.7482,
                        verificationStatus: 'PENDING',
                    },
                });
            }
        }
        if (!prev)
            throw Object.assign(new Error(`Farmer profile not found for identifier: ${farmerIdentifier}`), { status: 404 });
        const isVerified = status === VerificationStatus.VERIFIED;
        const [updated] = await prisma.$transaction([
            prisma.farmerProfile.update({
                where: { id: prev.id },
                data: { verificationStatus: status, verificationNote: note },
            }),
            prisma.user.update({
                where: { id: prev.userId },
                data: {
                    isVerified,
                    onboardingStatus: isVerified ? 'COMPLETED' : status === VerificationStatus.REJECTED ? 'REJECTED' : 'PENDING_VERIFICATION',
                    ...(status === VerificationStatus.SUSPENDED ? { isActive: false, tokenVersion: { increment: 1 } } : isVerified ? { isActive: true } : {}),
                },
            }),
            ...(status === VerificationStatus.SUSPENDED
                ? [
                    prisma.refreshToken.updateMany({
                        where: { userId: prev.userId, isRevoked: false },
                        data: { isRevoked: true, revokedAt: new Date() },
                    }),
                ]
                : []),
            ...(status === VerificationStatus.SUSPENDED || status === VerificationStatus.REJECTED
                ? [
                    prisma.productListing.updateMany({
                        where: { farmerId: prev.userId, status: 'ACTIVE' },
                        data: { status: 'PAUSED' },
                    }),
                ]
                : isVerified &&
                    (prev.verificationStatus === VerificationStatus.SUSPENDED ||
                        prev.verificationStatus === VerificationStatus.REJECTED)
                    ? [
                        prisma.productListing.updateMany({
                            where: { farmerId: prev.userId, status: 'PAUSED' },
                            data: { status: 'ACTIVE' },
                        }),
                    ]
                    : []),
        ]);
        await this.logAction({
            actorId: adminId,
            action: status === VerificationStatus.VERIFIED ? AuditAction.APPROVE : AuditAction.REJECT,
            entityType: 'FarmerProfile',
            entityId: prev.id,
            previousValue: { verificationStatus: prev.verificationStatus },
            newValue: { verificationStatus: status },
            reason: note,
        });
        // Real-Time Admin Verification Notification (IN_APP, SMS & Email)
        const farmerUser = await prisma.user.findUnique({ where: { id: prev.userId } });
        if (farmerUser && (status === VerificationStatus.VERIFIED || status === VerificationStatus.REJECTED)) {
            NotificationService.sendVerificationStatusNotification({
                userId: prev.userId,
                phone: farmerUser.phone || "",
                email: farmerUser.email,
                fullName: farmerUser.fullName,
                role: 'FARMER',
                status: status === VerificationStatus.VERIFIED ? 'VERIFIED' : 'REJECTED',
                reason: note,
            }).catch((err) => console.warn('[Farmer Verification Notification Failed]', err));
        }
        return updated;
    }
    /**
     * Buyers Management
     */
    static async getBuyers(query) {
        const where = { role: 'BUYER' };
        if (query.search) {
            where.OR = [
                { fullName: { contains: query.search, mode: 'insensitive' } },
                { phone: { contains: query.search } },
                { email: { contains: query.search, mode: 'insensitive' } },
            ];
        }
        const { page, limit, skip } = parsePagination(query.page, query.limit);
        const [buyers, total] = await Promise.all([
            prisma.user.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: {
                    buyerProfile: true,
                    buyerOrders: { select: { id: true, totalAmount: true } },
                },
            }),
            prisma.user.count({ where }),
        ]);
        return {
            items: buyers.map((b) => {
                const orderCount = b.buyerOrders.length;
                const totalSpend = b.buyerOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0);
                return {
                    id: b.id,
                    fullName: b.fullName,
                    phone: b.phone,
                    email: b.email,
                    isActive: b.isActive,
                    address: b.buyerProfile?.preferredDeliveryAddress || 'Addis Ababa',
                    orderCount,
                    totalSpendFormatted: `ETB ${totalSpend.toLocaleString()}`,
                    createdAt: b.createdAt,
                };
            }),
            meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        };
    }
    static async updateBuyerStatus(userId, isActive, reason, adminId) {
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new BusinessRuleError('Buyer account not found.', 'USER_NOT_FOUND', 'userId', 404);
        if (user.role !== 'BUYER') {
            throw new BusinessRuleError('Target user is not a buyer account.', 'INVALID_USER_ROLE', 'userId', 400);
        }
        const updated = await prisma.$transaction(async (tx) => {
            const nextUser = await tx.user.update({
                where: { id: userId },
                data: {
                    isActive,
                    ...(!isActive ? { tokenVersion: { increment: 1 } } : {}),
                },
            });
            if (!isActive) {
                await tx.refreshToken.updateMany({
                    where: { userId, isRevoked: false },
                    data: { isRevoked: true, revokedAt: new Date() },
                });
            }
            return nextUser;
        });
        await this.logAction({
            actorId: adminId,
            action: AuditAction.UPDATE,
            entityType: 'User',
            entityId: userId,
            previousValue: { isActive: user.isActive },
            newValue: { isActive },
            reason,
        });
        return updated;
    }
    /**
     * Delivery Workers Management
     */
    static async getWorkers(query) {
        const where = {};
        if (query.status)
            where.verificationStatus = query.status;
        if (query.availability)
            where.availability = query.availability;
        if (query.search) {
            where.OR = [
                { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
                { user: { phone: { contains: query.search } } },
                { vehiclePlate: { contains: query.search, mode: 'insensitive' } },
            ];
        }
        const { page, limit, skip } = parsePagination(query.page, query.limit);
        const [workers, total] = await Promise.all([
            prisma.deliveryWorkerProfile.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: {
                    user: { select: { id: true, fullName: true, phone: true, email: true, isActive: true } },
                },
            }),
            prisma.deliveryWorkerProfile.count({ where }),
        ]);
        const maxAgeSeconds = parseInt(process.env.WORKER_LOCATION_MAX_AGE_SECONDS || '300', 10);
        return {
            items: workers.map((w) => {
                const locationAgeSeconds = w.lastLocationAt
                    ? Math.max(0, Math.floor((Date.now() - new Date(w.lastLocationAt).getTime()) / 1000))
                    : null;
                const isLocationRecent = locationAgeSeconds !== null ? locationAgeSeconds <= maxAgeSeconds : false;
                return {
                    id: w.id,
                    userId: w.userId,
                    fullName: w.user.fullName,
                    phone: w.user.phone,
                    email: w.user.email,
                    vehicleType: w.vehicleType,
                    vehiclePlate: w.vehiclePlate || 'Not Registered',
                    vehicleCapacityKg: w.vehicleCapacityKg,
                    availability: w.availability,
                    verificationStatus: w.verificationStatus,
                    verificationNote: w.verificationNote,
                    verificationDocuments: w.verificationDocuments,
                    activeJobCount: w.activeJobCount,
                    lastLocation: w.lastLatitude && w.lastLongitude ? {
                        latitude: w.lastLatitude,
                        longitude: w.lastLongitude,
                        accuracy: w.lastAccuracy,
                        lastLocationAt: w.lastLocationAt,
                        locationAgeSeconds,
                        isLocationRecent,
                        stalenessStatus: isLocationRecent ? 'RECENT' : 'OUTDATED',
                    } : null,
                    createdAt: w.createdAt,
                };
            }),
            meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        };
    }
    static async verifyWorker(workerIdentifier, statusInput, reason, adminId) {
        const status = normalizeVerificationStatus(statusInput);
        let prev = await prisma.deliveryWorkerProfile.findFirst({
            where: {
                OR: [
                    { id: workerIdentifier },
                    { userId: workerIdentifier },
                ],
            },
        });
        if (!prev) {
            const user = await prisma.user.findUnique({ where: { id: workerIdentifier } });
            if (user && user.role === 'DELIVERY_WORKER') {
                prev = await prisma.deliveryWorkerProfile.create({
                    data: {
                        userId: user.id,
                        verificationStatus: 'PENDING',
                        vehicleType: 'MOTORCYCLE',
                    },
                });
            }
        }
        if (!prev)
            throw Object.assign(new Error(`Worker profile not found for identifier: ${workerIdentifier}`), { status: 404 });
        const isVerified = status === VerificationStatus.VERIFIED;
        const [updated] = await prisma.$transaction([
            prisma.deliveryWorkerProfile.update({
                where: { id: prev.id },
                data: { verificationStatus: status, verificationNote: reason },
            }),
            prisma.user.update({
                where: { id: prev.userId },
                data: {
                    isVerified,
                    onboardingStatus: isVerified ? 'COMPLETED' : status === VerificationStatus.REJECTED ? 'REJECTED' : 'PENDING_VERIFICATION',
                    ...(status === VerificationStatus.SUSPENDED ? { isActive: false, tokenVersion: { increment: 1 } } : isVerified ? { isActive: true } : {}),
                },
            }),
            ...(status === VerificationStatus.SUSPENDED
                ? [
                    prisma.refreshToken.updateMany({
                        where: { userId: prev.userId, isRevoked: false },
                        data: { isRevoked: true, revokedAt: new Date() },
                    }),
                ]
                : []),
        ]);
        await this.logAction({
            actorId: adminId,
            action: status === VerificationStatus.VERIFIED ? AuditAction.APPROVE : AuditAction.REJECT,
            entityType: 'DeliveryWorkerProfile',
            entityId: prev.id,
            previousValue: { verificationStatus: prev.verificationStatus },
            newValue: { verificationStatus: status },
            reason,
        });
        // Real-Time Admin Verification Notification (IN_APP, SMS & Email)
        const workerUser = await prisma.user.findUnique({ where: { id: prev.userId } });
        if (workerUser && (status === VerificationStatus.VERIFIED || status === VerificationStatus.REJECTED)) {
            NotificationService.sendVerificationStatusNotification({
                userId: prev.userId,
                phone: workerUser.phone || "",
                email: workerUser.email,
                fullName: workerUser.fullName,
                role: 'DELIVERY_WORKER',
                status: status === VerificationStatus.VERIFIED ? 'VERIFIED' : 'REJECTED',
                reason,
            }).catch((err) => console.warn('[Worker Verification Notification Failed]', err));
        }
        return updated;
    }
    /**
     * Orders Management
     */
    static async getOrders(query) {
        const where = {};
        if (query.tradeType && query.tradeType !== 'ALL')
            where.tradeType = query.tradeType;
        if (query.status)
            where.status = query.status;
        if (query.search) {
            where.OR = [
                { id: { contains: query.search } },
                { buyer: { fullName: { contains: query.search, mode: 'insensitive' } } },
                { deliveryAddress: { contains: query.search, mode: 'insensitive' } },
            ];
        }
        const { page, limit, skip } = parsePagination(query.page, query.limit);
        const [orders, total] = await Promise.all([
            prisma.order.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: {
                    buyer: { select: { id: true, fullName: true, phone: true } },
                    items: true,
                    childOrders: { include: { items: true } },
                    deliveryJob: {
                        select: {
                            id: true,
                            status: true,
                            worker: { select: { fullName: true, phone: true } },
                        },
                    },
                    payment: { select: { status: true, paymentMethod: true } },
                },
            }),
            prisma.order.count({ where }),
        ]);
        return {
            items: orders.map((o) => {
                const effectiveItems = o.isParentOrder && o.childOrders.length > 0
                    ? o.childOrders.flatMap((c) => c.items)
                    : o.items;
                const firstItem = effectiveItems[0];
                const snapshot = firstItem?.listingSnapshot || {};
                return {
                    id: o.id,
                    isParentOrder: o.isParentOrder,
                    parentOrderId: o.parentOrderId,
                    childOrdersCount: o.childOrders.length,
                    buyerName: o.buyer.fullName,
                    buyerPhone: o.buyer.phone,
                    tradeType: o.tradeType,
                    status: o.status,
                    deliveryAddress: o.deliveryAddress,
                    itemCount: effectiveItems.length,
                    itemSummary: snapshot.name ? `${snapshot.name} (${Number(firstItem?.quantity || 1)} ${snapshot.unit || 'kg'})` : `${effectiveItems.length} Items`,
                    totalAmount: Number(o.totalAmount),
                    productSubtotal: Number(o.productSubtotal),
                    deliveryFee: Number(o.deliveryFee),
                    platformCommission: Number(o.platformCommission),
                    paymentMethod: o.paymentMethod,
                    paymentStatus: o.paymentStatus,
                    assignedWorker: o.deliveryJob?.worker?.fullName || null,
                    deliveryStatus: o.deliveryJob?.status || 'UNASSIGNED',
                    createdAt: o.createdAt,
                };
            }),
            meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        };
    }
    static async getOrderById(orderId) {
        const order = await prisma.order.findUnique({
            where: { id: orderId },
            include: {
                buyer: { select: { id: true, fullName: true, phone: true, email: true } },
                items: true,
                deliveryJob: {
                    include: {
                        worker: { select: { id: true, fullName: true, phone: true } },
                        events: { orderBy: { occurredAt: 'desc' } },
                    },
                },
                payment: true,
                adminApproval: {
                    include: { admin: { select: { fullName: true } } },
                },
            },
        });
        if (!order)
            throw new Error('Order not found.');
        return order;
    }
    /**
     * Transactional Admin Refund Workflow (`POST /api/admin/orders/:id/refund`).
     * Atomically updates Payment, Order, TransportSettlement, reserved stock (if pre-commit),
     * and optional open Dispute state while notifying buyer and affected farmers.
     */
    static async refundOrder(orderId, adminId, params) {
        const cleanReason = String(params.reason || '').trim();
        if (cleanReason.length < 3) {
            throw new BusinessRuleError('Refund reason of at least 3 characters is required.', 'INVALID_REFUND_REASON', 'reason', 400);
        }
        const order = await prisma.order.findUnique({
            where: { id: orderId },
            include: {
                payment: true,
                parentOrder: {
                    include: {
                        payment: true,
                    },
                },
                childOrders: {
                    include: {
                        items: {
                            include: {
                                listing: { select: { farmerId: true, name: true } },
                            },
                        },
                    },
                },
                items: {
                    include: {
                        listing: { select: { farmerId: true, name: true } },
                    },
                },
                disputes: { where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } },
                settlements: true,
            },
        });
        if (!order) {
            throw new BusinessRuleError('Order not found.', 'ORDER_NOT_FOUND', 'orderId', 404);
        }
        const effectivePayment = order.payment || order.parentOrder?.payment;
        if (!effectivePayment) {
            throw new BusinessRuleError('Order has no recorded payment transaction to refund.', 'PAYMENT_NOT_FOUND', 'orderId', 400);
        }
        if (effectivePayment.status === PaymentStatus.REFUNDED || order.status === OrderStatus.REFUNDED) {
            throw new BusinessRuleError('Order has already been fully refunded.', 'ALREADY_REFUNDED', 'orderId', 409);
        }
        if (effectivePayment.status !== PaymentStatus.COMPLETED &&
            effectivePayment.status !== PaymentStatus.PARTIALLY_REFUNDED) {
            throw new BusinessRuleError(`Cannot issue refund while payment status is ${effectivePayment.status}.`, 'PAYMENT_NOT_REFUNDABLE', 'status', 409);
        }
        const paidTotal = Number(effectivePayment.amount ?? order.totalAmount);
        const alreadyRefunded = Number(effectivePayment.refundAmount ?? 0);
        const paymentRemainingRefundable = Math.max(0, Number((paidTotal - alreadyRefunded).toFixed(4)));
        const scopeRemainingRefundable = order.parentOrderId
            ? Math.min(paymentRemainingRefundable, Number(order.totalAmount))
            : paymentRemainingRefundable;
        if (scopeRemainingRefundable <= 0) {
            throw new BusinessRuleError('No refundable balance remaining on this order.', 'ZERO_REFUNDABLE_BALANCE', 'amount', 409);
        }
        const requestedAmount = params.amount !== undefined && params.amount !== null ? Number(params.amount) : scopeRemainingRefundable;
        if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > scopeRemainingRefundable + 0.001) {
            throw new BusinessRuleError(`Refund amount must be between 0.01 and ${scopeRemainingRefundable.toFixed(2)} ETB.`, 'INVALID_REFUND_AMOUNT', 'amount', 400);
        }
        const clampedRefund = Math.min(requestedAmount, scopeRemainingRefundable);
        const cumulativeRefund = Number((alreadyRefunded + clampedRefund).toFixed(4));
        const isFullPaymentRefund = cumulativeRefund + 0.001 >= paidTotal;
        const nextPaymentStatus = isFullPaymentRefund ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED;
        const isFullTargetOrderRefund = isFullPaymentRefund || (order.parentOrderId !== null && clampedRefund + 0.001 >= Number(order.totalAmount));
        const scopedItems = order.isParentOrder && order.childOrders.length > 0
            ? order.childOrders.flatMap((c) => c.items)
            : order.items;
        const targetOrderIdsForLedger = order.isParentOrder && order.childOrders.length > 0
            ? order.childOrders.map((c) => c.id)
            : [order.id];
        const result = await prisma.$transaction(async (tx) => {
            const updatedPayment = await tx.payment.update({
                where: { id: effectivePayment.id },
                data: {
                    status: nextPaymentStatus,
                    refundAmount: cumulativeRefund,
                    refundedAt: new Date(),
                    refundReason: cleanReason,
                },
            });
            const updatedOrder = await tx.order.update({
                where: { id: orderId },
                data: {
                    paymentStatus: isFullTargetOrderRefund ? PaymentStatus.REFUNDED : nextPaymentStatus,
                    ...(isFullTargetOrderRefund ? { status: OrderStatus.REFUNDED } : {}),
                },
            });
            if (order.isParentOrder && order.childOrders.length > 0) {
                await tx.order.updateMany({
                    where: { parentOrderId: orderId },
                    data: {
                        paymentStatus: nextPaymentStatus,
                        ...(isFullPaymentRefund ? { status: OrderStatus.REFUNDED } : {}),
                    },
                });
            }
            // Record proportional farmer ledger refund debits idempotently (zero double-deduction)
            const farmerShares = scopedItems
                .filter((it) => Boolean(it.listing?.farmerId))
                .map((it) => ({
                farmerId: it.listing.farmerId,
                subtotal: Number(it.subtotal || Number(it.agreedUnitPrice) * Number(it.quantity)),
            }));
            const priorScopeRefundChunks = order.parentOrderId
                ? await tx.financialLedgerEntry.findMany({
                    where: {
                        orderId: order.id,
                        paymentId: effectivePayment.id,
                        entryType: { in: ['PARTIAL_REFUND_DEBIT', 'FULL_REFUND_DEBIT'] },
                    },
                    select: { metadata: true },
                })
                : [];
            const priorScopeChunkSum = priorScopeRefundChunks.reduce((sum, row) => sum + Number(row.metadata?.refundChunkAmount || 0), 0);
            await FinancialLedgerService.recordRefundDebitsInTx(tx, {
                paymentId: effectivePayment.id,
                paymentAmount: order.parentOrderId ? Number(order.totalAmount) : paidTotal,
                cumulativeRefundAmount: order.parentOrderId
                    ? Math.min(Number(order.totalAmount), priorScopeChunkSum + clampedRefund)
                    : cumulativeRefund,
                refundChunkAmount: clampedRefund,
                isFullRefund: isFullTargetOrderRefund,
                orderIdsForCreditedCheck: targetOrderIdsForLedger,
                farmerShares,
                targetOrderIdForEntry: order.id,
                reason: cleanReason,
            });
            // If order was pre-confirmation (`PENDING_APPROVAL`) with active stock reservation, release it on full refund
            if (isFullTargetOrderRefund && order.status === OrderStatus.PENDING_APPROVAL) {
                for (const item of scopedItems) {
                    await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
                }
                await tx.adminApproval.updateMany({
                    where: { orderId: order.parentOrderId || orderId, status: ApprovalStatus.PENDING },
                    data: {
                        status: ApprovalStatus.REJECTED,
                        decisionAt: new Date(),
                        decisionNotes: `Refund issued: ${cleanReason}`,
                    },
                });
            }
            for (const s of order.settlements) {
                const nextSettlementStatus = isFullTargetOrderRefund
                    ? 'REFUNDED'
                    : s.status === 'ON_HOLD_DISPUTE'
                        ? 'ELIGIBLE_FOR_PAYOUT'
                        : s.status;
                const nextAdjustment = Number(s.adjustmentAmount || 0) + clampedRefund;
                const nextCarrierPayout = Math.max(0, Number(s.netCarrierPayout) - clampedRefund);
                await tx.transportSettlement.update({
                    where: { id: s.id },
                    data: {
                        status: nextSettlementStatus,
                        adjustmentAmount: nextAdjustment,
                        netCarrierPayout: nextCarrierPayout,
                        notes: `Refund processed (ETB ${clampedRefund.toFixed(2)}): ${cleanReason}`,
                    },
                });
            }
            if (params.disputeId || (isFullTargetOrderRefund && order.disputes.length > 0)) {
                await tx.dispute.updateMany({
                    where: params.disputeId
                        ? { id: params.disputeId, orderId }
                        : { orderId, status: { in: ['OPEN', 'UNDER_REVIEW'] } },
                    data: {
                        status: 'RESOLVED',
                        resolution: `Refund issued (ETB ${clampedRefund.toFixed(2)}): ${cleanReason}`,
                        resolvedAt: new Date(),
                        resolvedById: sanitizeActorId(adminId),
                    },
                });
            }
            await tx.auditLog.create({
                data: {
                    actorId: sanitizeActorId(adminId),
                    action: AuditAction.PAYMENT_EVENT,
                    entityType: 'Order',
                    entityId: orderId,
                    previousValue: {
                        orderStatus: order.status,
                        paymentStatus: effectivePayment.status,
                        refundAmount: alreadyRefunded,
                    },
                    newValue: {
                        orderStatus: updatedOrder.status,
                        paymentStatus: updatedPayment.status,
                        refundAmount: cumulativeRefund,
                    },
                    reason: cleanReason,
                },
            });
            return { order: updatedOrder, payment: updatedPayment };
        });
        const shortId = orderId.slice(-6).toUpperCase();
        NotificationService.notifyUserLogisticsEvent({
            userId: order.buyerId,
            title: isFullTargetOrderRefund ? `Refund Issued for Order #${shortId}` : `Partial Refund Issued for Order #${shortId}`,
            message: `A refund of ETB ${clampedRefund.toLocaleString()} has been recorded for order #${shortId}. Reason: ${cleanReason}`,
            type: 'ORDER_REFUNDED',
            metadata: { orderId, refundAmount: clampedRefund, isFullRefund: isFullTargetOrderRefund },
            sendEmail: true,
        });
        const farmerIds = Array.from(new Set(scopedItems.map((it) => it.listing?.farmerId).filter(Boolean)));
        for (const farmerId of farmerIds) {
            NotificationService.notifyUserLogisticsEvent({
                userId: farmerId,
                title: `Order #${shortId} Refund Adjustment`,
                message: `An administrator recorded a ${isFullTargetOrderRefund ? 'full' : 'partial'} refund (ETB ${clampedRefund.toLocaleString()}) on order #${shortId}.`,
                type: 'ORDER_REFUNDED',
                metadata: { orderId, refundAmount: clampedRefund, isFullRefund: isFullTargetOrderRefund },
            });
        }
        return result;
    }
    static async updateOrderStatus(orderId, status, reason, adminId) {
        const prev = await prisma.order.findUnique({
            where: { id: orderId },
            include: { items: true },
        });
        if (!prev)
            throw new BusinessRuleError('Order not found.', 'ORDER_NOT_FOUND', 'orderId', 404);
        if (status === OrderStatus.REFUNDED) {
            throw new BusinessRuleError('Order refunds cannot be issued by changing the order status. Refunds must be processed through the payment provider refund workflow.', 'REFUND_REQUIRES_PAYMENT_WORKFLOW', 'status', 400);
        }
        if (status !== prev.status) {
            if (prev.status === OrderStatus.DELIVERED ||
                prev.status === OrderStatus.CANCELLED ||
                prev.status === OrderStatus.REFUNDED) {
                throw new BusinessRuleError(`Cannot transition order from terminal status ${prev.status} to ${status}.`, 'INVALID_ORDER_TRANSITION', 'status', 409);
            }
            const allowedTargets = ADMIN_ORDER_STATUS_TRANSITIONS[prev.status] || [];
            if (!allowedTargets.includes(status)) {
                throw new BusinessRuleError(`Cannot transition order from ${prev.status} to ${status}.`, 'INVALID_ORDER_TRANSITION', 'status', 409);
            }
            // Payment-state consistency: orders cannot enter fulfilment states while
            // digital payment is still pending. Cash-on-delivery orders legitimately
            // progress with paymentStatus PENDING (settled on handover).
            if (POST_PAYMENT_ORDER_STATUSES.includes(status)) {
                const isCod = prev.paymentMethod === 'CASH_ON_DELIVERY';
                if (!isCod && prev.paymentStatus !== 'COMPLETED') {
                    throw new BusinessRuleError(`Cannot move order to ${status}: digital payment has not been completed (paymentStatus=${prev.paymentStatus}). Complete payment via the payment provider first.`, 'PAYMENT_NOT_COMPLETED', 'status', 409);
                }
            }
        }
        const updated = await prisma.$transaction(async (tx) => {
            const claimed = await tx.order.updateMany({
                where: { id: orderId, status: prev.status },
                data: {
                    status,
                    ...(status === OrderStatus.CANCELLED
                        ? { cancelledAt: prev.cancelledAt || new Date(), cancellationReason: reason || prev.cancellationReason }
                        : {}),
                    ...(status === OrderStatus.CONFIRMED && !prev.confirmedAt
                        ? { confirmedAt: new Date(), reservationExpiresAt: null }
                        : {}),
                },
            });
            if (claimed.count === 0) {
                throw new BusinessRuleError('Order status changed concurrently. Please refresh and retry.', 'ORDER_CONFLICT', 'status', 409);
            }
            const nextOrder = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
            if (status === OrderStatus.CANCELLED && prev.status !== OrderStatus.CANCELLED) {
                const hadReservedStock = (prev.status === OrderStatus.PENDING_PAYMENT ||
                    prev.status === OrderStatus.PENDING_APPROVAL ||
                    prev.status === OrderStatus.APPROVED) &&
                    prev.paymentStatus !== 'COMPLETED';
                const hadCommittedStock = prev.status === OrderStatus.CONFIRMED ||
                    prev.status === OrderStatus.PREPARING ||
                    prev.status === OrderStatus.READY_FOR_PICKUP;
                if (hadReservedStock) {
                    for (const item of prev.items) {
                        await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
                    }
                }
                else if (hadCommittedStock) {
                    for (const item of prev.items) {
                        await tx.productListing.update({
                            where: { id: item.listingId },
                            data: { stockQuantity: { increment: item.quantity }, status: ListingStatus.ACTIVE },
                        });
                    }
                }
                const localJob = await tx.deliveryJob.findUnique({ where: { orderId } });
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
                const linkedShipments = await tx.shipmentOrder.findMany({
                    where: { orderId },
                    include: { shipment: true },
                });
                for (const so of linkedShipments) {
                    if (['REQUESTED', 'QUOTATION_PENDING', 'AWAITING_APPROVAL', 'SCHEDULED'].includes(so.shipment.status)) {
                        await tx.shipmentOrder.update({ where: { id: so.id }, data: { status: 'CANCELLED' } });
                        await tx.shipment.update({
                            where: { id: so.shipmentId },
                            data: { status: 'CANCELLED', assignedWorkerId: null },
                        });
                    }
                }
                await tx.transportSettlement.updateMany({
                    where: { orderId, status: { notIn: ['SETTLED', 'CANCELLED', 'REFUNDED'] } },
                    data: { status: 'CANCELLED', notes: reason || 'Cancelled by administrator' },
                });
                await tx.adminApproval.updateMany({
                    where: { orderId, status: ApprovalStatus.PENDING },
                    data: {
                        status: ApprovalStatus.REJECTED,
                        decisionAt: new Date(),
                        decisionNotes: reason || 'Cancelled by administrator',
                    },
                });
            }
            await syncParentOrderStatus(tx, orderId);
            return nextOrder;
        });
        await this.logAction({
            actorId: adminId,
            action: AuditAction.STATUS_CHANGE,
            entityType: 'Order',
            entityId: orderId,
            previousValue: { status: prev.status },
            newValue: { status },
            reason,
        });
        NotificationService.notifyUserLogisticsEvent({
            userId: prev.buyerId,
            title: `Order #${orderId.slice(-6).toUpperCase()} Status Updated`,
            message: `Your order status changed from ${prev.status} to ${status}.${reason ? ` Note: ${reason}` : ''}`,
            type: `ORDER_${status}`,
            metadata: { orderId, status },
            sendSms: true,
        });
        return updated;
    }
    /**
     * Intercity Trade & Approvals
     */
    static async getIntercityRoutes() {
        const routes = await prisma.intercityRoute.findMany({
            orderBy: { createdAt: 'desc' },
            include: {
                originCity: { select: { name: true } },
                destinationCity: { select: { name: true } },
                originMarket: { select: { name: true } },
                destinationMarket: { select: { name: true } },
            },
        });
        return routes.map((r) => ({
            id: r.id,
            origin: `${r.originCity.name} (${r.originMarket.name})`,
            destination: `${r.destinationCity.name} (${r.destinationMarket.name})`,
            status: r.status,
            requiresApproval: r.requiresApproval,
            minTransactionLimit: r.minTransactionLimit ? Number(r.minTransactionLimit) : 0,
            maxTransactionLimit: r.maxTransactionLimit ? Number(r.maxTransactionLimit) : null,
            estimatedTransitDays: r.estimatedTransitDays,
            createdAt: r.createdAt,
        }));
    }
    static async getIntercityApprovals() {
        const approvals = await prisma.adminApproval.findMany({
            orderBy: { requestedAt: 'desc' },
            include: {
                order: {
                    include: {
                        buyer: { select: { fullName: true, phone: true } },
                        items: true,
                        intercityRoute: {
                            include: {
                                originCity: { select: { name: true } },
                                destinationCity: { select: { name: true } },
                            },
                        },
                    },
                },
                admin: { select: { fullName: true } },
            },
        });
        return approvals.map((a) => {
            const order = a.order;
            const firstItem = order.items[0];
            const snapshot = firstItem?.listingSnapshot || {};
            return {
                id: a.id,
                orderId: a.orderId,
                buyerName: order.buyer.fullName,
                productSummary: snapshot.name ? `${snapshot.name} (${Number(firstItem?.quantity || 1)} kg)` : 'Agricultural Goods',
                originCity: order.intercityRoute?.originCity.name || 'Origin City',
                destinationCity: order.intercityRoute?.destinationCity.name || 'Destination City',
                totalAmountFormatted: `ETB ${Number(order.totalAmount).toLocaleString()}`,
                status: a.status,
                requestedAt: a.requestedAt,
                decisionAt: a.decisionAt,
                decisionNotes: a.decisionNotes,
                reviewedBy: a.admin?.fullName || null,
            };
        });
    }
    static async decideIntercityApproval(approvalId, decision, notes, adminId) {
        const approval = await prisma.adminApproval.findUnique({
            where: { id: approvalId },
            include: {
                order: {
                    include: {
                        items: true,
                        childOrders: { include: { items: true } },
                    },
                },
            },
        });
        if (!approval)
            throw new BusinessRuleError('Approval request not found.', 'NOT_FOUND', 'approvalId', 404);
        if (approval.status !== ApprovalStatus.PENDING) {
            throw new BusinessRuleError(`Approval request has already been ${approval.status.toLowerCase()}.`, 'ALREADY_DECIDED', 'status', 409);
        }
        const safeAdminId = await resolveDbActorId(prisma, adminId);
        const isChapaUnpaid = approval.order.paymentMethod === 'CHAPA' && approval.order.paymentStatus !== 'COMPLETED';
        const newOrderStatus = decision === 'REJECTED'
            ? OrderStatus.CANCELLED
            : isChapaUnpaid
                ? OrderStatus.APPROVED
                : OrderStatus.CONFIRMED;
        const effectiveApprovalItems = approval.order.isParentOrder && approval.order.childOrders.length > 0
            ? approval.order.childOrders.flatMap((c) => c.items)
            : approval.order.items;
        const updatedApproval = await prisma.$transaction(async (tx) => {
            const app = await tx.adminApproval.update({
                where: { id: approvalId },
                data: {
                    status: decision === 'APPROVED' ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED,
                    decisionAt: new Date(),
                    decisionNotes: notes,
                    adminId: safeAdminId,
                },
            });
            await tx.order.update({
                where: { id: approval.orderId },
                data: {
                    status: newOrderStatus,
                    ...(decision === 'REJECTED' ? { cancelledAt: new Date(), cancellationReason: notes || 'Rejected by admin review' } : {}),
                    ...(newOrderStatus === OrderStatus.CONFIRMED ? { confirmedAt: new Date(), reservationExpiresAt: null } : {}),
                },
            });
            if (approval.order.isParentOrder && approval.order.childOrders.length > 0) {
                await tx.order.updateMany({
                    where: { parentOrderId: approval.orderId, status: { not: OrderStatus.CANCELLED } },
                    data: {
                        status: newOrderStatus,
                        ...(decision === 'REJECTED' ? { cancelledAt: new Date(), cancellationReason: notes || 'Rejected by admin review' } : {}),
                        ...(newOrderStatus === OrderStatus.CONFIRMED ? { confirmedAt: new Date(), reservationExpiresAt: null } : {}),
                    },
                });
            }
            if (decision === 'REJECTED') {
                for (const item of effectiveApprovalItems) {
                    await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
                }
            }
            else if (newOrderStatus === OrderStatus.CONFIRMED) {
                for (const item of effectiveApprovalItems) {
                    await inventoryService.commitReservation(tx, item.listingId, Number(item.quantity));
                }
            }
            await tx.auditLog.create({
                data: {
                    actorId: safeAdminId,
                    action: decision === 'APPROVED' ? AuditAction.APPROVE : AuditAction.REJECT,
                    entityType: 'AdminApproval',
                    entityId: approvalId,
                    previousValue: { status: approval.status },
                    newValue: { status: app.status, orderStatus: newOrderStatus },
                    reason: notes,
                },
            });
            return app;
        });
        if (newOrderStatus === OrderStatus.CONFIRMED) {
            const dispatchTargets = approval.order.isParentOrder && approval.order.childOrders.length > 0
                ? approval.order.childOrders.filter((c) => c.status !== OrderStatus.CANCELLED).map((c) => c.id)
                : [approval.orderId];
            for (const oid of dispatchTargets) {
                try {
                    await shipmentService.createShipmentFromOrder(oid);
                }
                catch (err) {
                    console.warn('[Shipment creation after admin approval]:', err?.message);
                }
            }
        }
        NotificationService.notifyUserLogisticsEvent({
            userId: approval.order.buyerId,
            title: `Inter-City Order ${decision === 'APPROVED' ? 'Approved' : 'Declined'}`,
            message: decision === 'APPROVED'
                ? isChapaUnpaid
                    ? `Your inter-city order #${approval.orderId.slice(-6).toUpperCase()} is approved! Please complete Chapa payment to trigger freight pickup.`
                    : `Your inter-city order #${approval.orderId.slice(-6).toUpperCase()} has been approved and queued for commercial truck dispatch.`
                : `Your inter-city order #${approval.orderId.slice(-6).toUpperCase()} was declined (${notes || 'see details'}). Reserved stock has been released.`,
            type: `INTERCITY_APPROVAL_${decision}`,
            metadata: { orderId: approval.orderId, approvalId },
            sendSms: true,
        });
        return updatedApproval;
    }
    /**
     * Markets & Geographic Regions
     */
    static async getMarketsAndCities() {
        const [cities, markets] = await Promise.all([
            prisma.city.findMany({
                orderBy: { name: 'asc' },
                include: { markets: true },
            }),
            prisma.market.findMany({
                orderBy: { name: 'asc' },
                include: { city: { select: { name: true } } },
            }),
        ]);
        return {
            cities: cities.map((c) => ({
                id: c.id,
                name: c.name,
                regionName: c.regionName,
                coordinates: { latitude: c.latitude, longitude: c.longitude },
                marketsCount: c.markets.length,
                isActive: c.isActive,
            })),
            markets: markets.map((m) => ({
                id: m.id,
                name: m.name,
                cityName: m.city.name,
                serviceRadiusKm: m.serviceRadiusKm,
                coordinates: { latitude: m.latitude, longitude: m.longitude },
                isActive: m.isActive,
            })),
        };
    }
    /**
     * Transactions, Financial Ledger, Farmer Withdrawals & COD Reconciliation
     */
    static async getTransactions(query = {}) {
        const page = Math.max(1, Number(query.page || 1));
        const limit = Math.min(100, Math.max(1, Number(query.limit || 50)));
        const skip = (page - 1) * limit;
        const orderWhere = {
            parentOrderId: null,
            paymentStatus: { in: ['COMPLETED', 'PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
        };
        const withdrawalWhere = query.withdrawalStatus && query.withdrawalStatus !== 'ALL'
            ? { status: query.withdrawalStatus }
            : {};
        const [orders, totalTransactions, reconciliations, withdrawals] = await Promise.all([
            prisma.order.findMany({
                where: orderWhere,
                orderBy: { createdAt: 'desc' },
                take: limit,
                skip,
                include: {
                    buyer: { select: { fullName: true } },
                    payment: true,
                },
            }),
            prisma.order.count({ where: orderWhere }),
            prisma.cashReconciliation.findMany({
                orderBy: { createdAt: 'desc' },
                take: limit,
                include: {
                    worker: { select: { fullName: true, phone: true } },
                },
            }),
            prisma.farmerWithdrawal.findMany({
                where: withdrawalWhere,
                orderBy: [{ status: 'asc' }, { requestedAt: 'desc' }],
                take: limit,
                include: {
                    farmer: {
                        select: {
                            id: true,
                            fullName: true,
                            phone: true,
                            farmerProfile: { select: { farmName: true, verificationStatus: true } },
                        },
                    },
                    reviewedBy: { select: { id: true, fullName: true } },
                },
            }),
        ]);
        return {
            transactions: orders.map((o) => ({
                id: o.payment?.id || `txn-${o.id}`,
                orderId: o.id,
                buyerName: o.buyer.fullName,
                amount: Number(o.totalAmount),
                amountFormatted: `ETB ${Number(o.totalAmount).toLocaleString()}`,
                refundAmount: Number(o.payment?.refundAmount || 0),
                commission: Number(o.platformCommission),
                deliveryFee: Number(o.deliveryFee),
                paymentMethod: o.paymentMethod,
                paymentStatus: o.paymentStatus,
                date: o.createdAt,
            })),
            reconciliations: reconciliations.map((r) => ({
                id: r.id,
                workerName: r.worker.fullName,
                workerPhone: r.worker.phone,
                amountFormatted: `ETB ${Number(r.amount).toLocaleString()}`,
                status: r.status,
                submittedAt: r.submittedAt,
                notes: r.notes,
            })),
            withdrawals: withdrawals.map((w) => ({
                id: w.id,
                reference: w.reference,
                farmerId: w.farmerId,
                farmerName: w.farmer.fullName,
                farmerPhone: w.farmer.phone,
                farmName: w.farmer.farmerProfile?.farmName || null,
                amount: Number(w.amount),
                amountFormatted: `ETB ${Number(w.amount).toLocaleString()}`,
                destination: w.destination,
                payoutMethod: w.payoutMethod || w.destination,
                accountNumber: w.accountNumber,
                status: w.status,
                externalTransferRef: w.externalTransferRef,
                rejectionReason: w.rejectionReason,
                notes: w.notes,
                reviewedBy: w.reviewedBy?.fullName || null,
                requestedAt: w.requestedAt,
                reviewedAt: w.reviewedAt,
                processedAt: w.processedAt,
            })),
            meta: {
                total: totalTransactions,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(totalTransactions / limit)),
            },
        };
    }
    static async getFarmerWithdrawals(query = {}) {
        const page = Math.max(1, Number(query.page || 1));
        const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
        const skip = (page - 1) * limit;
        const where = {};
        if (query.status && query.status !== 'ALL') {
            where.status = query.status;
        }
        if (query.search && query.search.trim()) {
            const s = query.search.trim();
            where.OR = [
                { reference: { contains: s, mode: 'insensitive' } },
                { destination: { contains: s, mode: 'insensitive' } },
                { accountNumber: { contains: s, mode: 'insensitive' } },
                { externalTransferRef: { contains: s, mode: 'insensitive' } },
                { farmer: { fullName: { contains: s, mode: 'insensitive' } } },
                { farmer: { phone: { contains: s, mode: 'insensitive' } } },
            ];
        }
        const [rows, total, pendingAgg, completedAgg, rejectedCount] = await Promise.all([
            prisma.farmerWithdrawal.findMany({
                where,
                orderBy: [{ status: 'asc' }, { requestedAt: 'desc' }],
                take: limit,
                skip,
                include: {
                    farmer: {
                        select: {
                            id: true,
                            fullName: true,
                            phone: true,
                            farmerProfile: { select: { farmName: true, verificationStatus: true } },
                        },
                    },
                    reviewedBy: { select: { id: true, fullName: true } },
                },
            }),
            prisma.farmerWithdrawal.count({ where }),
            prisma.farmerWithdrawal.aggregate({ where: { status: 'PENDING' }, _count: { _all: true }, _sum: { amount: true } }),
            prisma.farmerWithdrawal.aggregate({ where: { status: 'COMPLETED' }, _count: { _all: true }, _sum: { amount: true } }),
            prisma.farmerWithdrawal.count({ where: { status: 'REJECTED' } }),
        ]);
        return {
            withdrawals: rows.map((w) => ({
                id: w.id,
                reference: w.reference,
                farmerId: w.farmerId,
                farmerName: w.farmer.fullName,
                farmerPhone: w.farmer.phone,
                farmName: w.farmer.farmerProfile?.farmName || null,
                amount: Number(w.amount),
                amountFormatted: `ETB ${Number(w.amount).toLocaleString()}`,
                destination: w.destination,
                payoutMethod: w.payoutMethod || w.destination,
                accountNumber: w.accountNumber,
                status: w.status,
                externalTransferRef: w.externalTransferRef,
                rejectionReason: w.rejectionReason,
                notes: w.notes,
                reviewedBy: w.reviewedBy?.fullName || null,
                requestedAt: w.requestedAt,
                reviewedAt: w.reviewedAt,
                processedAt: w.processedAt,
            })),
            summary: {
                pendingCount: pendingAgg._count._all,
                pendingAmount: Number(pendingAgg._sum.amount || 0),
                completedCount: completedAgg._count._all,
                completedAmount: Number(completedAgg._sum.amount || 0),
                rejectedCount,
            },
            meta: {
                total,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        };
    }
    static async getPaymentTransactions(query = {}) {
        const page = Math.max(1, Number(query.page || 1));
        const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
        const skip = (page - 1) * limit;
        const normalizedStatus = query.status?.trim().toUpperCase();
        if (normalizedStatus && normalizedStatus !== 'ALL' && !VALID_PAYMENT_STATUS_FILTERS.has(normalizedStatus)) {
            throw new ValidationError(`Unsupported payment status filter: ${query.status}`, 'status');
        }
        const where = {
            parentOrderId: null,
            paymentStatus: normalizedStatus && normalizedStatus !== 'ALL'
                ? normalizedStatus
                : { in: ['COMPLETED', 'PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
        };
        const normalizedMethod = normalizePaymentMethodFilter(query.method);
        if (normalizedMethod) {
            where.paymentMethod = normalizedMethod;
        }
        if (query.search && query.search.trim()) {
            const s = query.search.trim();
            where.OR = [
                { id: { contains: s, mode: 'insensitive' } },
                { buyer: { fullName: { contains: s, mode: 'insensitive' } } },
                { buyer: { phone: { contains: s, mode: 'insensitive' } } },
            ];
        }
        const [orders, total, completedAgg, pendingCount, refundedAgg] = await Promise.all([
            prisma.order.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                take: limit,
                skip,
                include: {
                    buyer: { select: { fullName: true, phone: true } },
                    payment: true,
                },
            }),
            prisma.order.count({ where }),
            prisma.order.aggregate({
                where: { parentOrderId: null, paymentStatus: 'COMPLETED' },
                _count: { _all: true },
                _sum: { totalAmount: true, platformCommission: true },
            }),
            prisma.order.count({ where: { parentOrderId: null, paymentStatus: 'PENDING' } }),
            prisma.payment.aggregate({ _sum: { refundAmount: true } }),
        ]);
        return {
            items: orders.map((o) => ({
                id: o.payment?.id || `txn-${o.id}`,
                orderId: o.id,
                buyerName: o.buyer.fullName,
                buyerPhone: o.buyer.phone,
                amount: Number(o.totalAmount),
                amountFormatted: `ETB ${Number(o.totalAmount).toLocaleString()}`,
                refundAmount: Number(o.payment?.refundAmount || 0),
                commission: Number(o.platformCommission),
                deliveryFee: Number(o.deliveryFee),
                paymentMethod: o.paymentMethod,
                paymentStatus: o.paymentStatus,
                date: o.createdAt,
            })),
            summary: {
                completedCount: completedAgg._count._all,
                grossVolume: Number(completedAgg._sum.totalAmount || 0),
                platformCommission: Number(completedAgg._sum.platformCommission || 0),
                pendingCount,
                totalRefunded: Number(refundedAgg._sum.refundAmount || 0),
            },
            meta: {
                total,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        };
    }
    static async getCashReconciliations(query = {}) {
        const page = Math.max(1, Number(query.page || 1));
        const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
        const skip = (page - 1) * limit;
        const where = {};
        if (query.status && query.status !== 'ALL') {
            where.status = query.status;
        }
        if (query.search && query.search.trim()) {
            const s = query.search.trim();
            where.OR = [
                { id: { contains: s, mode: 'insensitive' } },
                { notes: { contains: s, mode: 'insensitive' } },
                { worker: { fullName: { contains: s, mode: 'insensitive' } } },
                { worker: { phone: { contains: s, mode: 'insensitive' } } },
            ];
        }
        const [rows, total, pendingAgg, approvedAgg, rejectedCount] = await Promise.all([
            prisma.cashReconciliation.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                take: limit,
                skip,
                include: {
                    worker: { select: { fullName: true, phone: true } },
                },
            }),
            prisma.cashReconciliation.count({ where }),
            prisma.cashReconciliation.aggregate({
                where: { status: ReconciliationStatus.PENDING },
                _count: { _all: true },
                _sum: { amount: true },
            }),
            prisma.cashReconciliation.aggregate({
                where: { status: ReconciliationStatus.APPROVED },
                _count: { _all: true },
                _sum: { amount: true },
            }),
            prisma.cashReconciliation.count({ where: { status: ReconciliationStatus.REJECTED } }),
        ]);
        return {
            items: rows.map((r) => ({
                id: r.id,
                workerName: r.worker.fullName,
                workerPhone: r.worker.phone,
                amount: Number(r.amount),
                amountFormatted: `ETB ${Number(r.amount).toLocaleString()}`,
                status: r.status,
                submittedAt: r.submittedAt,
                reviewedAt: r.reviewedAt,
                notes: r.notes,
            })),
            summary: {
                pendingCount: pendingAgg._count._all,
                pendingAmount: Number(pendingAgg._sum.amount || 0),
                approvedCount: approvedAgg._count._all,
                approvedAmount: Number(approvedAgg._sum.amount || 0),
                rejectedCount,
            },
            meta: {
                total,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        };
    }
    static async decideFarmerWithdrawal(withdrawalId, decision, params) {
        return FinancialLedgerService.decideFarmerWithdrawal({
            withdrawalId,
            decision,
            adminId: params.adminId,
            ...(params.externalTransferRef !== undefined
                ? { externalTransferRef: params.externalTransferRef }
                : {}),
            ...(params.notes !== undefined ? { notes: params.notes } : {}),
        });
    }
    static async decideCashReconciliation(reconciliationId, decision, notes, adminId) {
        const existing = await prisma.cashReconciliation.findUnique({
            where: { id: reconciliationId },
            include: { worker: { select: { id: true, fullName: true } } },
        });
        if (!existing) {
            throw new BusinessRuleError('COD reconciliation record not found.', 'RECONCILIATION_NOT_FOUND', 'id', 404);
        }
        if (existing.status === ReconciliationStatus.APPROVED || existing.status === ReconciliationStatus.REJECTED) {
            throw new BusinessRuleError(`COD reconciliation record is already ${existing.status.toLowerCase()}.`, 'ALREADY_DECIDED', 'status', 409);
        }
        const nextStatus = decision === 'APPROVED' ? ReconciliationStatus.APPROVED : ReconciliationStatus.REJECTED;
        const safeAdminId = await resolveDbActorId(prisma, adminId);
        const updated = await prisma.$transaction(async (tx) => {
            const rec = await tx.cashReconciliation.update({
                where: { id: reconciliationId },
                data: {
                    status: nextStatus,
                    reviewedAt: new Date(),
                    reviewedBy: safeAdminId,
                    notes: notes?.trim() || existing.notes,
                },
            });
            await tx.auditLog.create({
                data: {
                    actorId: safeAdminId,
                    action: decision === 'APPROVED' ? AuditAction.APPROVE : AuditAction.REJECT,
                    entityType: 'CashReconciliation',
                    entityId: reconciliationId,
                    previousValue: { status: existing.status, amount: Number(existing.amount) },
                    newValue: { status: nextStatus, reviewedBy: safeAdminId },
                    reason: notes?.trim() || `Admin ${decision.toLowerCase()} COD remittance`,
                },
            });
            return rec;
        }, { maxWait: 15000, timeout: 30000 });
        NotificationService.notifyUserLogisticsEvent({
            userId: existing.workerId,
            title: `COD Reconciliation ${decision === 'APPROVED' ? 'Approved' : 'Rejected'}`,
            message: decision === 'APPROVED'
                ? `Your Cash-on-Delivery remittance of ETB ${Number(existing.amount).toLocaleString()} has been approved by administration.`
                : `Your Cash-on-Delivery remittance of ETB ${Number(existing.amount).toLocaleString()} was rejected (${notes || 'please contact finance support'}).`,
            type: `COD_RECONCILIATION_${decision}`,
            metadata: { reconciliationId, amount: Number(existing.amount) },
            sendSms: true,
        });
        return updated;
    }
    /**
     * Reports & Analytics
     */
    static async getReports(period) {
        const dateRange = calculateDateRange(period ? { period } : undefined);
        const orderDateFilter = dateRange
            ? { isParentOrder: false, createdAt: { gte: dateRange.gte, lte: dateRange.lte } }
            : { isParentOrder: false };
        const [orderAggregates, tradeGroups, paymentMethodGroups, farmers, buyers] = await Promise.all([
            prisma.order.aggregate({
                where: orderDateFilter,
                _count: { _all: true },
                _sum: {
                    totalAmount: true,
                    platformCommission: true,
                    deliveryFee: true,
                },
            }),
            prisma.order.groupBy({
                by: ['tradeType'],
                where: orderDateFilter,
                _count: { _all: true },
            }),
            prisma.order.groupBy({
                by: ['paymentMethod'],
                where: orderDateFilter,
                _count: { _all: true },
            }),
            prisma.farmerProfile.groupBy({
                by: ['verificationStatus'],
                _count: true,
            }),
            prisma.buyerProfile.count(),
        ]);
        const totalOrders = orderAggregates._count._all;
        const grossVolume = Number(orderAggregates._sum?.totalAmount || 0);
        const platformCommission = Number(orderAggregates._sum?.platformCommission || 0);
        const deliveryFees = Number(orderAggregates._sum?.deliveryFee || 0);
        const localOrders = tradeGroups.find((g) => g.tradeType === 'LOCAL')?._count._all ?? 0;
        const intercityOrders = tradeGroups.find((g) => g.tradeType === 'INTERCITY')?._count._all ?? 0;
        const paymentMethodBreakdown = paymentMethodGroups.reduce((acc, g) => {
            acc[g.paymentMethod] = g._count._all;
            return acc;
        }, {});
        return {
            period: period || '7d',
            summary: {
                totalOrders,
                grossVolume,
                grossVolumeFormatted: `ETB ${grossVolume.toLocaleString()}`,
                platformCommission,
                platformCommissionFormatted: `ETB ${platformCommission.toLocaleString()}`,
                deliveryFees,
                localOrders,
                intercityOrders,
                registeredBuyers: buyers,
            },
            farmerStatusCounts: farmers,
            paymentMethodBreakdown,
        };
    }
    /**
     * Platform Settings & Pricing Rules
     */
    static async getSettings() {
        const [pricingRules, platformConfig] = await Promise.all([
            prisma.pricingRule.findMany({
                orderBy: { createdAt: 'desc' },
            }),
            getPlatformSettings(),
        ]);
        return {
            pricingRules: pricingRules.map((r) => ({
                id: r.id,
                name: r.name,
                description: r.description,
                type: r.type,
                scope: r.scope,
                value: Number(r.value),
                isActive: r.isActive,
            })),
            platform: {
                name: platformConfig.platform.name,
                tagline: platformConfig.platform.tagline,
                currency: platformConfig.platform.currency,
                supportedLanguages: platformConfig.platform.supportedLanguages,
                supportContact: platformConfig.platform.supportContact,
            },
        };
    }
    static async updatePricingRule(ruleId, value, isActive, adminId) {
        if (!Number.isFinite(value) || value < 0) {
            throw new ValidationError('Pricing rule value must be a valid non-negative number.', 'value');
        }
        const prev = await prisma.pricingRule.findUnique({ where: { id: ruleId } });
        if (!prev)
            throw new NotFoundError('Pricing rule');
        if (prev.type === 'COMMISSION_PERCENTAGE' && value > 100) {
            throw new ValidationError('Percentage commission rule cannot exceed 100%.', 'value');
        }
        const updated = await prisma.pricingRule.update({
            where: { id: ruleId },
            data: { value, isActive },
        });
        await this.logAction({
            actorId: adminId,
            action: AuditAction.UPDATE,
            entityType: 'PricingRule',
            entityId: ruleId,
            previousValue: { value: Number(prev.value), isActive: prev.isActive },
            newValue: { value, isActive },
            reason: 'Administrative fee policy update',
        });
        return updated;
    }
    /**
     * Audit Logs
     */
    static async getAuditLogs(query) {
        const page = Math.max(1, Number(query.page) || 1);
        const take = Math.min(Number(query.limit) || 50, 100);
        const skip = (page - 1) * take;
        const where = {};
        if (query.entityType && query.entityType !== 'ALL')
            where.entityType = query.entityType;
        if (query.search && query.search.trim()) {
            const s = query.search.trim();
            where.OR = [
                { entityId: { contains: s, mode: 'insensitive' } },
                { reason: { contains: s, mode: 'insensitive' } },
                { actor: { fullName: { contains: s, mode: 'insensitive' } } },
            ];
        }
        const [logs, total] = await Promise.all([
            prisma.auditLog.findMany({
                where,
                take,
                skip,
                orderBy: { occurredAt: 'desc' },
                include: {
                    actor: { select: { fullName: true, role: true, phone: true } },
                },
            }),
            prisma.auditLog.count({ where }),
        ]);
        return {
            items: logs.map((l) => ({
                id: l.id,
                actorName: l.actor?.fullName || 'System',
                actorRole: l.actor?.role || 'SYSTEM',
                action: l.action,
                entityType: l.entityType,
                entityId: l.entityId,
                reason: l.reason,
                occurredAt: l.occurredAt,
                previousValue: l.previousValue,
                newValue: l.newValue,
            })),
            meta: {
                total,
                page,
                limit: take,
                totalPages: Math.max(1, Math.ceil(total / take)),
            },
        };
    }
    /**
     * Support Ticket Triage & Resolution Queue
     */
    static async getSupportTickets(query = {}) {
        const page = Math.max(1, Number(query.page || 1));
        const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
        const skip = (page - 1) * limit;
        const where = {};
        if (query.status && query.status !== 'ALL') {
            where.status = String(query.status).toUpperCase();
        }
        if (query.category && query.category !== 'ALL') {
            where.category = String(query.category).toUpperCase();
        }
        if (query.search && query.search.trim()) {
            const s = query.search.trim();
            where.OR = [
                { subject: { contains: s, mode: 'insensitive' } },
                { message: { contains: s, mode: 'insensitive' } },
                { buyer: { fullName: { contains: s, mode: 'insensitive' } } },
                { buyer: { phone: { contains: s, mode: 'insensitive' } } },
            ];
        }
        const [items, total] = await Promise.all([
            prisma.supportTicket.findMany({
                where,
                take: limit,
                skip,
                orderBy: { createdAt: 'desc' },
                include: {
                    buyer: { select: { id: true, fullName: true, phone: true, email: true, role: true } },
                    order: { select: { id: true, status: true, totalAmount: true } },
                },
            }),
            prisma.supportTicket.count({ where }),
        ]);
        return {
            items,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        };
    }
    static async updateSupportTicket(ticketId, data, adminId) {
        const existing = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
        if (!existing) {
            throw new NotFoundError('Support ticket', 'SUPPORT_TICKET_NOT_FOUND');
        }
        const nextStatus = data.status ? String(data.status).trim().toUpperCase() : existing.status;
        if (!['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(nextStatus)) {
            throw new ValidationError('Invalid support ticket status. Allowed: OPEN, IN_PROGRESS, RESOLVED, CLOSED.');
        }
        const cleanReply = typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : existing.reply;
        const updated = await prisma.supportTicket.update({
            where: { id: ticketId },
            data: {
                status: nextStatus,
                ...(cleanReply !== null && cleanReply !== undefined ? { reply: cleanReply } : {}),
            },
        });
        await AdminService.logAction({
            actorId: adminId,
            action: AuditAction.UPDATE,
            entityType: 'SupportTicket',
            entityId: ticketId,
            previousValue: { status: existing.status, reply: existing.reply },
            newValue: { status: updated.status, reply: updated.reply },
            reason: cleanReply || `Support ticket updated to ${updated.status}`,
        });
        await prisma.notification
            .create({
            data: {
                userId: existing.buyerId,
                type: 'SYSTEM_ALERT',
                title: `Support Ticket Updated: ${existing.subject}`,
                message: cleanReply
                    ? `Support response (${updated.status}): ${cleanReply.slice(0, 180)}`
                    : `Your support request status changed to ${updated.status}.`,
                metadata: {
                    ticketId,
                    status: updated.status,
                    actionPath: '/support',
                },
                sentAt: new Date(),
            },
        })
            .catch(() => { });
        return updated;
    }
}
//# sourceMappingURL=admin.service.js.map
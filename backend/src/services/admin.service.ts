import prisma from '../config/prisma.js';
import {
  AuditAction,
  DisputeStatus,
  VerificationStatus,
  ListingStatus,
  OrderStatus,
  PaymentStatus,
  ApprovalStatus,
  ReconciliationStatus,
} from '@prisma/client';
import { NotificationService } from './notification.service.js';
import { inventoryService } from './logistics/inventory.service.js';
import { shipmentService } from './logistics/shipment.service.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { sanitizeActorId } from '../middleware/requireAuth.js';
import { getRequestMeta } from '../utils/requestMeta.js';
import { getPlatformSettings } from './governance.service.js';
import { emitUserNotification } from '../socket.js';

export interface DateFilterOptions {
  period?: 'today' | '7d' | '30d' | 'month' | 'all' | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
}

function parseEndDate(raw: string): Date {
  const trimmed = raw.trim();
  const d = new Date(trimmed);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    d.setHours(23, 59, 59, 999);
  }
  return d;
}

function calculateDateRange(options?: DateFilterOptions): { gte: Date; lte: Date } | null {
  const now = new Date();
  const period = options?.period || '7d';

  if (options?.startDate && options?.endDate) {
    const start = new Date(options.startDate);
    const end = parseEndDate(options.endDate);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      return { gte: start, lte: end };
    }
  } else if (options?.startDate) {
    const start = new Date(options.startDate);
    if (!Number.isNaN(start.getTime())) {
      return { gte: start, lte: now };
    }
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

function calculatePreviousRange(range: { gte: Date; lte: Date } | null): { gte: Date; lte: Date } | null {
  if (!range) return null;
  const spanMs = Math.max(24 * 60 * 60 * 1000, range.lte.getTime() - range.gte.getTime());
  return {
    gte: new Date(range.gte.getTime() - spanMs),
    lte: new Date(range.gte.getTime() - 1),
  };
}

function formatTrendPct(current: number, previous: number | null): string | null {
  if (previous === null) return null;
  if (previous === 0 && current === 0) return '0%';
  if (previous === 0 && current > 0) return '+100%';
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.abs(pct) >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded}%`;
}

function normalizeVerificationStatus(status: any): VerificationStatus {
  const upper = String(status || '').trim().toUpperCase();
  if (upper === 'APPROVED' || upper === 'VERIFIED') return VerificationStatus.VERIFIED;
  if (upper === 'REJECTED' || upper === 'REJECT') return VerificationStatus.REJECTED;
  if (upper === 'SUSPENDED' || upper === 'SUSPEND') return VerificationStatus.SUSPENDED;
  if (upper === 'PENDING') return VerificationStatus.PENDING;
  throw new BusinessRuleError(
    `Invalid verification status "${status}". Allowed values: VERIFIED, REJECTED, SUSPENDED, PENDING.`,
    'INVALID_VERIFICATION_STATUS',
    'status',
    400
  );
}

async function resolveDbActorId(db: Pick<typeof prisma, 'user'>, actorId?: string | null): Promise<string | null> {
  const safe = sanitizeActorId(actorId);
  if (!safe) return null;
  const user = await db.user.findUnique({ where: { id: safe }, select: { id: true } });
  return user?.id || null;
}

function parsePagination(pageInput?: unknown, limitInput?: unknown, defaultLimit = 100) {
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
const ADMIN_ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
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
const POST_PAYMENT_ORDER_STATUSES: OrderStatus[] = [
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
  static async logAction(data: {
    actorId?: string | undefined;
    action: AuditAction;
    entityType: string;
    entityId: string;
    previousValue?: any;
    newValue?: any;
    reason?: string | undefined;
    ipAddress?: string | undefined;
    userAgent?: string | undefined;
  }) {
    try {
      let validActorId: string | null = null;
      if (data.actorId && !data.actorId.startsWith('dev-')) {
        const userExists = await prisma.user.findUnique({
          where: { id: data.actorId },
          select: { id: true },
        });
        if (userExists) validActorId = userExists.id;
      }

      const reqMeta = getRequestMeta();
      await prisma.auditLog.create({
        data: {
          actorId: validActorId,
          action: data.action,
          entityType: data.entityType,
          entityId: data.entityId,
          previousValue: data.previousValue ? JSON.parse(JSON.stringify(data.previousValue)) : undefined,
          newValue: data.newValue ? JSON.parse(JSON.stringify(data.newValue)) : undefined,
          reason: data.reason || null,
          ipAddress: data.ipAddress ?? reqMeta.ipAddress ?? null,
          userAgent: data.userAgent ?? reqMeta.userAgent ?? null,
        },
      });
    } catch (e) {
      console.error('Failed to record audit log:', e);
    }
  }

  /**
   * Main Admin Dashboard Overview Metrics
   */
  static async getDashboardOverview(filter?: DateFilterOptions) {
    try {
      const dateRange = calculateDateRange(filter);
      const prevRange = calculatePreviousRange(dateRange);
      const orderDateFilter: any = dateRange ? { createdAt: { gte: dateRange.gte, lte: dateRange.lte } } : {};
      const prevOrderDateFilter: any = prevRange ? { createdAt: { gte: prevRange.gte, lte: prevRange.lte } } : null;

      // 1. Core Summary Metrics
      const [
        totalUsers,
        activeUsers,
        suspendedUsers,
        totalFarmers,
        verifiedFarmers,
        pendingFarmers,
        totalBuyers,
        totalWorkers,
        verifiedWorkers,
        pendingWorkers,
        availableWorkers,
        totalProducts,
        activeProducts,
        lowStockCount,
        totalOrders,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        completedOrderSums,
        refundedOrderSums,
        totalDeliveries,
        activeDeliveries,
        completedDeliveries,
        pendingApprovalCount,
        pendingCashReconciliations,
        openDisputes,
        openReportsCount,
        openSupportTicketsCount,
        currentNewFarmers,
        prevNewFarmers,
        currentNewBuyers,
        prevNewBuyers,
        prevPeriodOrders,
        prevPeriodRevenueSums,
      ] = await Promise.all([
        prisma.user.count({ where: { role: { in: ['FARMER', 'BUYER', 'DELIVERY_WORKER'] } } }),
        prisma.user.count({ where: { role: { in: ['FARMER', 'BUYER', 'DELIVERY_WORKER'] }, isActive: true } }),
        prisma.user.count({ where: { role: { in: ['FARMER', 'BUYER', 'DELIVERY_WORKER'] }, isActive: false } }),
        prisma.farmerProfile.count(),
        prisma.farmerProfile.count({ where: { verificationStatus: 'VERIFIED' } }),
        prisma.farmerProfile.count({ where: { verificationStatus: 'PENDING' } }),
        prisma.buyerProfile.count(),
        prisma.deliveryWorkerProfile.count(),
        prisma.deliveryWorkerProfile.count({ where: { verificationStatus: 'VERIFIED' } }),
        prisma.deliveryWorkerProfile.count({ where: { verificationStatus: 'PENDING' } }),
        prisma.deliveryWorkerProfile.count({ where: { verificationStatus: 'VERIFIED', availability: 'ONLINE' } }),
        prisma.productListing.count(),
        prisma.productListing.count({ where: { status: 'ACTIVE' } }),
        prisma.productListing.count({
          where: {
            status: 'ACTIVE',
            stockQuantity: { lte: 10 },
          },
        }),
        prisma.order.count({ where: orderDateFilter }),
        prisma.order.count({
          where: { status: { in: ['PENDING_APPROVAL', 'APPROVED', 'PENDING_PAYMENT'] }, ...orderDateFilter },
        }),
        prisma.order.count({ where: { status: 'DELIVERED', ...orderDateFilter } }),
        prisma.order.count({ where: { status: { in: ['CANCELLED', 'REFUNDED'] }, ...orderDateFilter } }),
        prisma.order.aggregate({
          where: {
            status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'] },
            ...orderDateFilter,
          },
          _sum: {
            totalAmount: true,
            platformCommission: true,
          },
        }),
        prisma.order.aggregate({
          where: {
            status: 'REFUNDED',
            ...orderDateFilter,
          },
          _sum: {
            totalAmount: true,
          },
        }),
        prisma.deliveryJob.count(),
        prisma.deliveryJob.count({
          where: { status: { in: ['ASSIGNED', 'HEADING_TO_PICKUP', 'PICKED_UP', 'EN_ROUTE'] } },
        }),
        prisma.deliveryJob.count({ where: { status: 'DELIVERED' } }),
        prisma.adminApproval.count({ where: { status: 'PENDING' } }),
        prisma.cashReconciliation.count({ where: { status: { in: ['PENDING', 'SUBMITTED'] } } }),
        prisma.dispute.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
        prisma.report.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } } }),
        prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
        dateRange
          ? prisma.farmerProfile.count({ where: { createdAt: { gte: dateRange.gte, lte: dateRange.lte } } })
          : Promise.resolve(0),
        prevRange
          ? prisma.farmerProfile.count({ where: { createdAt: { gte: prevRange.gte, lte: prevRange.lte } } })
          : Promise.resolve(0),
        dateRange
          ? prisma.buyerProfile.count({ where: { createdAt: { gte: dateRange.gte, lte: dateRange.lte } } })
          : Promise.resolve(0),
        prevRange
          ? prisma.buyerProfile.count({ where: { createdAt: { gte: prevRange.gte, lte: prevRange.lte } } })
          : Promise.resolve(0),
        prevOrderDateFilter
          ? prisma.order.count({ where: prevOrderDateFilter })
          : Promise.resolve(0),
        prevOrderDateFilter
          ? prisma.order.aggregate({
              where: {
                status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED'] },
                ...prevOrderDateFilter,
              },
              _sum: { totalAmount: true },
            })
          : Promise.resolve(null),
      ]);

      // Financial revenue calculations pushed down to PostgreSQL aggregate
      const grossOrderValue = Number(completedOrderSums._sum?.totalAmount || 0);
      const refundedTotal = Number(refundedOrderSums._sum?.totalAmount || 0);
      const platformCommission = Number(completedOrderSums._sum?.platformCommission || 0);
      const prevRevenue = prevPeriodRevenueSums ? Number(prevPeriodRevenueSums._sum?.totalAmount || 0) : null;

      // 2. Order Overview Chart (Local vs Intercity across active window or last 7 days)
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const now = new Date();
      let bucketDays = 7;
      let windowEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      let windowStart = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
      windowStart = new Date(windowStart.getFullYear(), windowStart.getMonth(), windowStart.getDate(), 0, 0, 0);

      if (dateRange && filter?.period !== 'today' && filter?.period !== '7d') {
        const diffDays = Math.max(
          7,
          Math.min(31, Math.ceil((dateRange.lte.getTime() - dateRange.gte.getTime()) / (24 * 60 * 60 * 1000)) + 1)
        );
        bucketDays = diffDays;
        windowEnd = new Date(dateRange.lte.getFullYear(), dateRange.lte.getMonth(), dateRange.lte.getDate(), 23, 59, 59, 999);
        const startCandidate = new Date(windowEnd.getTime() - (bucketDays - 1) * 24 * 60 * 60 * 1000);
        windowStart = new Date(startCandidate.getFullYear(), startCandidate.getMonth(), startCandidate.getDate(), 0, 0, 0);
      }

      const weekOrders = await prisma.order.findMany({
        where: { createdAt: { gte: windowStart, lte: windowEnd } },
        select: { createdAt: true, tradeType: true },
      });

      const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const countsByDay = new Map<string, { local: number; intercity: number }>();
      for (const ord of weekOrders) {
        const k = dayKey(new Date(ord.createdAt));
        const entry = countsByDay.get(k) || { local: 0, intercity: 0 };
        if (ord.tradeType === 'LOCAL') entry.local += 1;
        else if (ord.tradeType === 'INTERCITY') entry.intercity += 1;
        countsByDay.set(k, entry);
      }

      const chartData = [];
      for (let i = bucketDays - 1; i >= 0; i--) {
        const d = new Date(windowEnd.getTime() - i * 24 * 60 * 60 * 1000);
        const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
        const dayLabel =
          bucketDays <= 7
            ? days[dayStart.getDay() === 0 ? 6 : dayStart.getDay() - 1]
            : `${dayStart.getMonth() + 1}/${dayStart.getDate()}`;
        const bucket = countsByDay.get(dayKey(dayStart)) || { local: 0, intercity: 0 };

        chartData.push({
          day: dayLabel,
          date: dayStart.toISOString().split('T')[0],
          local: bucket.local,
          intercity: bucket.intercity,
        });
      }

      // 3. Top Products (aggregated from real non-cancelled order items in selected period)
      const soldGroups = await prisma.orderItem.groupBy({
        by: ['listingId'],
        where: {
          order: { status: { notIn: ['CANCELLED', 'REFUNDED'] }, ...orderDateFilter },
        },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      });
      const topIds = soldGroups.map((g) => g.listingId);
      const topListingsMap = new Map<string, any>();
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
          if (!prod) return null;
          return {
            id: prod.id,
            name: prod.name,
            soldCount: Number(g._sum.quantity || 0),
            image: prod.images[0]?.url || null,
          };
        })
        .filter(Boolean);

      // 4. Recent Orders
      const recentOrdersRaw = await prisma.order.findMany({
        where: orderDateFilter,
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: {
          items: true,
          buyer: { select: { fullName: true } },
        },
      });

      const recentOrders = recentOrdersRaw.map((o) => {
        const firstItem = o.items[0];
        const snapshot: any = firstItem?.listingSnapshot || {};
        const itemName = snapshot.name || 'Produce Item';
        const qty = firstItem ? `${Number(firstItem.quantity)} ${snapshot.unit || 'kg'}` : '';
        const displayTitle = qty ? `${itemName} (${qty})` : itemName;
        const route = snapshot.route || o.deliveryAddress || 'Local Market';

        let statusDisplay = 'Processing';
        if (o.status === 'DELIVERED') statusDisplay = 'Delivered';
        else if (o.status === 'IN_TRANSIT') statusDisplay = 'Shipped';
        else if (o.status === 'APPROVED') statusDisplay = 'Approved';
        else if (o.status === 'CONFIRMED' || o.status === 'PREPARING') statusDisplay = 'Processing';
        else if (o.status === 'CANCELLED') statusDisplay = 'Cancelled';
        else if (o.status === 'REFUNDED') statusDisplay = 'Refunded';
        else if (o.status === 'DISPUTED') statusDisplay = 'Disputed';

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
          image: snapshot.image || null,
        };
      });

      // 5. Recent Platform Activities (real AuditLog tail)
      const recentAuditRows = await prisma.auditLog.findMany({
        take: 8,
        orderBy: { occurredAt: 'desc' },
        include: {
          actor: { select: { id: true, fullName: true, role: true } },
        },
      });
      const recentActivity = recentAuditRows.map((row) => ({
        id: row.id,
        actorName: row.actor?.fullName || 'System',
        actorRole: row.actor?.role || 'SYSTEM',
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        reason: row.reason,
        occurredAt: row.occurredAt,
      }));

      // 6. System Alerts (real pending operational alerts only)
      const systemAlerts = [];
      if (pendingFarmers > 0) {
        systemAlerts.push({
          id: 'alert-pending-farmer',
          type: 'warning',
          message: `${pendingFarmers} farmer registration(s) pending verification`,
          time: 'Active',
          link: '/dashboard/admin/farmers?status=PENDING',
        });
      }
      if (pendingWorkers > 0) {
        systemAlerts.push({
          id: 'alert-pending-worker',
          type: 'warning',
          message: `${pendingWorkers} delivery driver(s) awaiting KYC approval`,
          time: 'Active',
          link: '/dashboard/admin/workers?status=PENDING',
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
      if (openDisputes > 0) {
        systemAlerts.push({
          id: 'alert-open-disputes',
          type: 'warning',
          message: `${openDisputes} open order dispute(s) await resolution`,
          time: 'Active',
          link: '/dashboard/admin/support',
        });
      }
      if (openReportsCount > 0) {
        systemAlerts.push({
          id: 'alert-open-reports',
          type: 'warning',
          message: `${openReportsCount} safety/moderation report(s) pending review`,
          time: 'Active',
          link: '/dashboard/admin/moderation',
        });
      }
      if (openSupportTicketsCount > 0) {
        systemAlerts.push({
          id: 'alert-open-tickets',
          type: 'info',
          message: `${openSupportTicketsCount} support ticket(s) waiting for reply`,
          time: 'Active',
          link: '/dashboard/admin/support',
        });
      }
      if (pendingCashReconciliations > 0) {
        systemAlerts.push({
          id: 'alert-cash-recon',
          type: 'warning',
          message: `${pendingCashReconciliations} COD cash reconciliation(s) pending`,
          time: 'Active',
          link: '/dashboard/admin/transactions',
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
          totalUsers,
          activeUsers,
          suspendedUsers,
          totalFarmers,
          totalFarmersTrend: dateRange ? formatTrendPct(currentNewFarmers, prevNewFarmers) : null,
          verifiedFarmers,
          pendingFarmers,
          totalBuyers,
          totalBuyersTrend: dateRange ? formatTrendPct(currentNewBuyers, prevNewBuyers) : null,
          totalWorkers,
          verifiedWorkers,
          pendingWorkers,
          availableWorkers,
          totalProducts,
          activeProducts,
          lowStockProducts: lowStockCount,
          totalOrders,
          pendingOrders,
          completedOrders,
          cancelledOrders,
          totalOrdersTrend: prevOrderDateFilter ? formatTrendPct(totalOrders, prevPeriodOrders) : null,
          totalDeliveries,
          activeDeliveries,
          completedDeliveries,
          totalRevenue: grossOrderValue,
          totalRevenueFormatted: `ETB ${grossOrderValue.toLocaleString()}`,
          totalRevenueTrend: formatTrendPct(grossOrderValue, prevRevenue),
          refundedTotal,
          platformCommission,
          pendingApprovalCount,
          pendingCashReconciliations,
          openDisputes,
          openReportsCount,
          openSupportTicketsCount,
        },
        chartData,
        topProducts,
        recentOrders,
        recentActivity,
        systemAlerts,
      };
    } catch (err: any) {
      throw err;
    }
  }

  /**
   * Product Management
   */
  /**
   * Unified User Directory & Governance (Protects Admin & SuperAdmin accounts from ordinary Admins)
   */
  static async getUsers(
    query: {
      role?: string;
      status?: string;
      verified?: string;
      search?: string;
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
    },
    callerRole = 'ADMIN'
  ) {
    const isSuperAdmin = callerRole === 'SUPERADMIN';
    const allowedRoles = isSuperAdmin
      ? ['FARMER', 'BUYER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN']
      : ['FARMER', 'BUYER', 'DELIVERY_WORKER'];

    const where: any = {};
    const requestedRole = query.role ? String(query.role).trim().toUpperCase() : '';
    if (requestedRole && requestedRole !== 'ALL') {
      if (!allowedRoles.includes(requestedRole)) {
        // Ordinary Admins must not list ADMIN / SUPERADMIN accounts
        return {
          items: [],
          meta: { page: 1, limit: 25, total: 0, totalPages: 1 },
        };
      }
      where.role = requestedRole;
    } else if (!isSuperAdmin) {
      where.role = { in: ['FARMER', 'BUYER', 'DELIVERY_WORKER'] };
    }

    if (query.status === 'ACTIVE') where.isActive = true;
    else if (query.status === 'SUSPENDED') where.isActive = false;

    if (query.verified === 'VERIFIED') where.isVerified = true;
    else if (query.verified === 'UNVERIFIED') where.isVerified = false;

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.lte = d;
      }
    }

    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const { page, limit, skip } = parsePagination(query.page, query.limit, 25);

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          role: true,
          isActive: true,
          isVerified: true,
          onboardingStatus: true,
          createdAt: true,
          farmerProfile: { select: { id: true, farmName: true, verificationStatus: true } },
          buyerProfile: { select: { id: true, preferredDeliveryAddress: true } },
          deliveryProfile: { select: { id: true, vehicleType: true, verificationStatus: true, availability: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      items: users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        phone: u.phone,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        isVerified: u.isVerified,
        onboardingStatus: u.onboardingStatus,
        verificationStatus:
          u.farmerProfile?.verificationStatus ||
          u.deliveryProfile?.verificationStatus ||
          (u.isVerified ? 'VERIFIED' : 'PENDING'),
        summaryLabel:
          u.farmerProfile?.farmName ||
          u.deliveryProfile?.vehicleType ||
          u.buyerProfile?.preferredDeliveryAddress ||
          null,
        createdAt: u.createdAt,
      })),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  static async getUserById(userId: string, callerRole = 'ADMIN') {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        role: true,
        isActive: true,
        isVerified: true,
        onboardingStatus: true,
        tokenVersion: true,
        createdAt: true,
        updatedAt: true,
        userProfile: { select: { avatarUrl: true, preferredLanguage: true, orderSmsUpdates: true } },
        farmerProfile: {
          include: {
            market: { select: { id: true, name: true } },
            _count: { select: { productListings: true } },
          },
        },
        buyerProfile: true,
        deliveryProfile: true,
      },
    });

    if (!user) throw new NotFoundError('User account not found.', 'USER_NOT_FOUND');

    if (callerRole !== 'SUPERADMIN' && (user.role === 'ADMIN' || user.role === 'SUPERADMIN')) {
      throw new ForbiddenError('Ordinary Administrators cannot inspect Admin or SuperAdmin accounts.');
    }

    const [ordersCount, recentOrders, reportsReceived, reportsSubmitted, activityHistory] = await Promise.all([
      prisma.order.count({ where: { buyerId: userId } }),
      prisma.order.findMany({
        where: { buyerId: userId },
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, paymentStatus: true, totalAmount: true, createdAt: true },
      }),
      prisma.report.findMany({
        where: { reportedUserId: userId },
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { id: true, reason: true, status: true, targetType: true, createdAt: true },
      }),
      prisma.report.findMany({
        where: { reporterId: userId },
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { id: true, reason: true, status: true, targetType: true, createdAt: true },
      }),
      prisma.auditLog.findMany({
        where: { OR: [{ actorId: userId }, { entityId: userId }] },
        take: 15,
        orderBy: { occurredAt: 'desc' },
        include: { actor: { select: { id: true, fullName: true, role: true } } },
      }),
    ]);

    return {
      user,
      stats: { ordersCount },
      recentOrders,
      reportsReceived,
      reportsSubmitted,
      activityHistory,
    };
  }

  static async updateUserStatus(
    userId: string,
    isActive: boolean,
    reason: string,
    adminId: string,
    callerRole = 'ADMIN'
  ) {
    const cleanReason = String(reason || '').trim();
    if (cleanReason.length < 3) {
      throw new ValidationError('A clear administrative reason (at least 3 characters) is required.', 'reason');
    }
    if (userId === adminId) {
      throw new ForbiddenError('Administrators cannot suspend or deactivate their own account.');
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User account not found.', 'USER_NOT_FOUND');

    if (user.role === 'SUPERADMIN') {
      throw new ForbiddenError('SuperAdmin accounts cannot be suspended or modified through user administration.');
    }
    if (callerRole !== 'SUPERADMIN' && user.role === 'ADMIN') {
      throw new ForbiddenError('Ordinary Administrators cannot suspend or modify Admin accounts.');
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
      if (user.role === 'FARMER') {
        await tx.farmerProfile.updateMany({
          where: { userId },
          data: {
            verificationStatus: isActive ? VerificationStatus.VERIFIED : VerificationStatus.SUSPENDED,
            verificationNote: cleanReason,
          },
        });
        if (!isActive) {
          await tx.productListing.updateMany({
            where: { farmerId: userId, status: ListingStatus.ACTIVE },
            data: { status: ListingStatus.PAUSED },
          });
        }
      } else if (user.role === 'DELIVERY_WORKER') {
        await tx.deliveryWorkerProfile.updateMany({
          where: { userId },
          data: {
            verificationStatus: isActive ? VerificationStatus.VERIFIED : VerificationStatus.SUSPENDED,
            verificationNote: cleanReason,
          },
        });
      }
      return nextUser;
    });

    await this.logAction({
      actorId: adminId,
      action: AuditAction.STATUS_CHANGE,
      entityType: 'User',
      entityId: userId,
      previousValue: { isActive: user.isActive },
      newValue: { isActive },
      reason: cleanReason,
    });

    const title = isActive ? 'Account Reactivated' : 'Account Suspended';
    const message = isActive
      ? `Your AgriMarketET account has been reactivated. Note: ${cleanReason}`
      : `Your AgriMarketET account has been suspended. Reason: ${cleanReason}`;

    const notif = await prisma.notification
      .create({
        data: {
          userId,
          title,
          message,
          type: 'ACCOUNT_STATUS',
          channel: 'IN_APP',
          status: 'SENT',
          metadata: { isActive, reason: cleanReason },
          sentAt: new Date(),
        },
      })
      .catch(() => null);

    if (notif) {
      emitUserNotification({
        userId,
        notification: {
          id: notif.id,
          title: notif.title,
          message: notif.message,
          type: notif.type,
          metadata: { isActive, reason: cleanReason },
          createdAt: notif.createdAt,
        },
      });
    }

    return {
      id: updated.id,
      fullName: updated.fullName,
      role: updated.role,
      isActive: updated.isActive,
      isVerified: updated.isVerified,
    };
  }

  /**
   * Product Management
   */
  static async getProducts(query: {
    categoryId?: string;
    status?: ListingStatus;
    search?: string;
    stock?: string;
    intercityEligible?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = {};
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.status) where.status = query.status;
    if (query.stock === 'low') where.stockQuantity = { lte: 10 };
    if (query.intercityEligible === 'true') where.intercityEligible = true;
    else if (query.intercityEligible === 'false') where.intercityEligible = false;
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.lte = d;
      }
    }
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
        description: p.description,
        category: p.category.name,
        categoryId: p.categoryId,
        farmerId: p.farmerId,
        farmerName: p.farmer.fullName,
        farmerPhone: p.farmer.phone,
        pricePerUnit: Number(p.pricePerUnit),
        unit: p.unit,
        stockQuantity: Number(p.stockQuantity),
        status: p.status,
        qualityGrade: p.qualityGrade,
        intercityEligible: p.intercityEligible,
        images: p.images.map((i) => i.url),
        createdAt: p.createdAt,
      })),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  static async getProductById(productId: string) {
    const product = await prisma.productListing.findUnique({
      where: { id: productId },
      include: {
        category: true,
        farmer: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            isActive: true,
            isVerified: true,
            farmerProfile: { include: { market: { select: { id: true, name: true } } } },
          },
        },
        images: true,
        reports: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: { reporter: { select: { id: true, fullName: true } } },
        },
        _count: { select: { orderItems: true } },
      },
    });
    if (!product) throw new NotFoundError('Product listing not found.', 'PRODUCT_NOT_FOUND');

    const auditHistory = await prisma.auditLog.findMany({
      where: { entityType: 'ProductListing', entityId: productId },
      orderBy: { occurredAt: 'desc' },
      take: 15,
      include: { actor: { select: { id: true, fullName: true, role: true } } },
    });

    return { product, auditHistory };
  }

  static async updateProductStatus(productId: string, status: ListingStatus, reason: string, adminId: string) {
    if (!Object.values(ListingStatus).includes(status)) {
      throw new ValidationError(
        `Invalid listing status "${String(status)}". Expected one of: ${Object.values(ListingStatus).join(', ')}.`
      );
    }

    const prev = await prisma.productListing.findUnique({ where: { id: productId } });
    if (!prev) throw new NotFoundError('Product not found.');

    const updated = await prisma.productListing.update({
      where: { id: productId },
      data: { status },
    });

    await this.logAction({
      actorId: adminId,
      action: AuditAction.MODERATE,
      entityType: 'ProductListing',
      entityId: productId,
      previousValue: { status: prev.status },
      newValue: { status },
      reason,
    });

    const notif = await prisma.notification
      .create({
        data: {
          userId: prev.farmerId,
          title: `Listing Status Updated: ${prev.name}`,
          message: `Your listing "${prev.name}" status was changed to ${status}. Reason: ${reason}`,
          type: 'LISTING_MODERATION',
          channel: 'IN_APP',
          status: 'SENT',
          metadata: { productId, status, reason },
          sentAt: new Date(),
        },
      })
      .catch(() => null);

    if (notif) {
      emitUserNotification({
        userId: prev.farmerId,
        notification: {
          id: notif.id,
          title: notif.title,
          message: notif.message,
          type: notif.type,
          metadata: { productId, status, reason },
          createdAt: notif.createdAt,
        },
      });
    }

    return updated;
  }

  /**
   * Farmers Management
   */
  static async getFarmers(query: {
    status?: VerificationStatus;
    search?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = {};
    if (query.status) where.verificationStatus = query.status;
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.lte = d;
      }
    }
    if (query.search) {
      where.OR = [
        { farmName: { contains: query.search, mode: 'insensitive' } },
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
        include: {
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
        isActive: f.user.isActive,
        farmName: f.farmName,
        description: f.farmDescription,
        verificationStatus: f.verificationStatus,
        verificationNote: f.verificationNote,
        verificationDocuments: (f as any).verificationDocuments,
        isOrganic: f.isOrganic,
        marketName: f.market?.name || 'Local Agro Hub',
        coordinates: { latitude: f.farmLatitude, longitude: f.farmLongitude },
        listingsCount: f._count.productListings,
        createdAt: f.createdAt,
      })),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  static async getFarmerById(farmerIdentifier: string) {
    const profile = await prisma.farmerProfile.findFirst({
      where: { OR: [{ id: farmerIdentifier }, { userId: farmerIdentifier }] },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            isActive: true,
            isVerified: true,
            onboardingStatus: true,
            createdAt: true,
          },
        },
        market: true,
        productListings: {
          take: 15,
          orderBy: { createdAt: 'desc' },
          include: { category: { select: { id: true, name: true } }, images: { take: 1 } },
        },
      },
    });
    if (!profile) throw new NotFoundError('Farmer profile not found.', 'FARMER_NOT_FOUND');

    const [ordersCount, reportsAgainst, documents, auditHistory] = await Promise.all([
      prisma.orderItem.count({ where: { listing: { farmerId: profile.userId } } }),
      prisma.report.findMany({
        where: { reportedUserId: profile.userId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { reporter: { select: { id: true, fullName: true } } },
      }),
      prisma.onboardingDocument.findMany({
        where: { userId: profile.userId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        where: { OR: [{ entityId: profile.id }, { entityId: profile.userId }] },
        orderBy: { occurredAt: 'desc' },
        take: 15,
        include: { actor: { select: { id: true, fullName: true, role: true } } },
      }),
    ]);

    return {
      farmer: profile,
      ordersCount,
      reportsAgainst,
      documents,
      auditHistory,
    };
  }

  static async verifyFarmer(farmerIdentifier: string, statusInput: any, note: string, adminId: string) {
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

    if (!prev) throw Object.assign(new Error(`Farmer profile not found for identifier: ${farmerIdentifier}`), { status: 404 });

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
        : isVerified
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
  static async getBuyers(query: {
    search?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = { role: 'BUYER' };
    if (query.status === 'ACTIVE') where.isActive = true;
    else if (query.status === 'SUSPENDED') where.isActive = false;
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.lte = d;
      }
    }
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
          buyerOrders: { select: { id: true, totalAmount: true, status: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      items: buyers.map((b) => {
        const orderCount = b.buyerOrders.length;
        const totalSpend = b.buyerOrders
          .filter((o) => o.status !== 'CANCELLED' && o.status !== 'REFUNDED')
          .reduce((sum, o) => sum + Number(o.totalAmount), 0);
        return {
          id: b.id,
          fullName: b.fullName,
          phone: b.phone,
          email: b.email,
          isActive: b.isActive,
          isVerified: b.isVerified,
          address: b.buyerProfile?.preferredDeliveryAddress || 'Addis Ababa',
          orderCount,
          totalSpend,
          totalSpendFormatted: `ETB ${totalSpend.toLocaleString()}`,
          createdAt: b.createdAt,
        };
      }),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  static async getBuyerById(buyerId: string) {
    const buyer = await prisma.user.findFirst({
      where: { id: buyerId, role: 'BUYER' },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        isActive: true,
        isVerified: true,
        createdAt: true,
        buyerProfile: true,
        buyerAddresses: { take: 5 },
      },
    });
    if (!buyer) throw new NotFoundError('Buyer account not found.', 'BUYER_NOT_FOUND');

    const [recentOrders, disputesRaised, reportsAgainst, reportsSubmitted, auditHistory] = await Promise.all([
      prisma.order.findMany({
        where: { buyerId },
        take: 15,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          tradeType: true,
          totalAmount: true,
          deliveryAddress: true,
          createdAt: true,
        },
      }),
      prisma.dispute.findMany({
        where: { raisedById: buyerId },
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.report.findMany({
        where: { reportedUserId: buyerId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { reporter: { select: { id: true, fullName: true } } },
      }),
      prisma.report.findMany({
        where: { reporterId: buyerId },
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        where: { entityId: buyerId },
        take: 15,
        orderBy: { occurredAt: 'desc' },
        include: { actor: { select: { id: true, fullName: true, role: true } } },
      }),
    ]);

    return { buyer, recentOrders, disputesRaised, reportsAgainst, reportsSubmitted, auditHistory };
  }

  static async updateBuyerStatus(userId: string, isActive: boolean, reason: string, adminId: string) {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      throw new ValidationError('A reason is required when updating buyer account status.', 'reason');
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BusinessRuleError('Buyer account not found.', 'USER_NOT_FOUND', 'userId', 404);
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
      action: AuditAction.STATUS_CHANGE,
      entityType: 'User',
      entityId: userId,
      previousValue: { isActive: user.isActive },
      newValue: { isActive },
      reason: cleanReason,
    });

    const title = isActive ? 'Account Reactivated' : 'Account Restricted';
    const message = isActive
      ? `Your buyer account is now active. Note: ${cleanReason}`
      : `Your buyer account has been restricted. Reason: ${cleanReason}`;
    const notif = await prisma.notification
      .create({
        data: {
          userId,
          title,
          message,
          type: 'ACCOUNT_STATUS',
          channel: 'IN_APP',
          status: 'SENT',
          metadata: { isActive, reason: cleanReason },
          sentAt: new Date(),
        },
      })
      .catch(() => null);
    if (notif) {
      emitUserNotification({
        userId,
        notification: {
          id: notif.id,
          title: notif.title,
          message: notif.message,
          type: notif.type,
          metadata: { isActive, reason: cleanReason },
          createdAt: notif.createdAt,
        },
      });
    }

    return updated;
  }

  /**
   * Delivery Workers Management
   */
  static async getWorkers(query: {
    status?: VerificationStatus;
    availability?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = {};
    if (query.status) where.verificationStatus = query.status;
    if (query.availability) where.availability = query.availability;
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.lte = d;
      }
    }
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
          isActive: w.user.isActive,
          vehicleType: w.vehicleType,
          vehiclePlate: w.vehiclePlate || 'Not Registered',
          vehicleCapacityKg: w.vehicleCapacityKg,
          availability: w.availability,
          verificationStatus: w.verificationStatus,
          verificationNote: (w as any).verificationNote,
          verificationDocuments: (w as any).verificationDocuments,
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

  static async getWorkerById(workerIdentifier: string) {
    const profile = await prisma.deliveryWorkerProfile.findFirst({
      where: { OR: [{ id: workerIdentifier }, { userId: workerIdentifier }] },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            isActive: true,
            isVerified: true,
            onboardingStatus: true,
            createdAt: true,
          },
        },
        deliveryZones: { include: { city: true } },
      },
    });
    if (!profile) throw new NotFoundError('Delivery worker profile not found.', 'WORKER_NOT_FOUND');

    const [
      recentJobs,
      deliveredCount,
      failedCount,
      reconciliations,
      reportsAgainst,
      documents,
      auditHistory,
    ] = await Promise.all([
      prisma.deliveryJob.findMany({
        where: { assignedWorker: profile.userId },
        take: 15,
        orderBy: { createdAt: 'desc' },
        include: {
          order: { select: { id: true, totalAmount: true, deliveryAddress: true, status: true } },
        },
      }),
      prisma.deliveryJob.count({ where: { assignedWorker: profile.userId, status: 'DELIVERED' } }),
      prisma.deliveryJob.count({ where: { assignedWorker: profile.userId, status: 'FAILED' } }),
      prisma.cashReconciliation.findMany({
        where: { workerId: profile.userId },
        take: 10,
        orderBy: { submittedAt: 'desc' },
      }),
      prisma.report.findMany({
        where: { reportedUserId: profile.userId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { reporter: { select: { id: true, fullName: true } } },
      }),
      prisma.onboardingDocument.findMany({
        where: { userId: profile.userId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        where: { OR: [{ entityId: profile.id }, { entityId: profile.userId }] },
        take: 15,
        orderBy: { occurredAt: 'desc' },
        include: { actor: { select: { id: true, fullName: true, role: true } } },
      }),
    ]);

    const totalFinished = deliveredCount + failedCount;
    const completionRate = totalFinished > 0 ? Math.round((deliveredCount / totalFinished) * 100) : null;

    return {
      worker: profile,
      performance: {
        deliveredCount,
        failedCount,
        completionRate,
        activeJobCount: profile.activeJobCount,
      },
      recentJobs,
      reconciliations,
      reportsAgainst,
      documents,
      auditHistory,
    };
  }

  static async verifyWorker(workerIdentifier: string, statusInput: any, reason: string, adminId: string) {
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

    if (!prev) throw Object.assign(new Error(`Worker profile not found for identifier: ${workerIdentifier}`), { status: 404 });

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
  static async getOrders(query: {
    tradeType?: string;
    status?: OrderStatus;
    paymentStatus?: PaymentStatus;
    startDate?: string;
    endDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = {};
    if (query.tradeType && query.tradeType !== 'ALL') where.tradeType = query.tradeType;
    if (query.status) where.status = query.status;
    if (query.paymentStatus) where.paymentStatus = query.paymentStatus;
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) where.createdAt.lte = d;
      }
    }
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
        const firstItem = o.items[0];
        const snapshot: any = firstItem?.listingSnapshot || {};
        return {
          id: o.id,
          buyerName: o.buyer.fullName,
          buyerPhone: o.buyer.phone,
          tradeType: o.tradeType,
          status: o.status,
          deliveryAddress: o.deliveryAddress,
          itemCount: o.items.length,
          itemSummary: snapshot.name ? `${snapshot.name} (${Number(firstItem?.quantity || 1)} ${snapshot.unit || 'kg'})` : `${o.items.length} Items`,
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

  static async getOrderById(orderId: string) {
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

    if (!order) throw new Error('Order not found.');
    return order;
  }

  /**
   * Transactional Admin Refund Workflow (`POST /api/admin/orders/:id/refund`).
   * Atomically updates Payment, Order, TransportSettlement, reserved stock (if pre-commit),
   * and optional open Dispute state while notifying buyer and affected farmers.
   */
  static async refundOrder(
    orderId: string,
    adminId: string,
    params: { amount?: number; reason: string; disputeId?: string }
  ) {
    const cleanReason = String(params.reason || '').trim();
    if (cleanReason.length < 3) {
      throw new BusinessRuleError(
        'Refund reason of at least 3 characters is required.',
        'INVALID_REFUND_REASON',
        'reason',
        400
      );
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payment: true,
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

    if (!order.payment) {
      throw new BusinessRuleError(
        'Order has no recorded payment transaction to refund.',
        'PAYMENT_NOT_FOUND',
        'orderId',
        400
      );
    }

    if (order.payment.status === PaymentStatus.REFUNDED || order.status === OrderStatus.REFUNDED) {
      throw new BusinessRuleError(
        'Order has already been fully refunded.',
        'ALREADY_REFUNDED',
        'orderId',
        409
      );
    }

    if (
      order.payment.status !== PaymentStatus.COMPLETED &&
      order.payment.status !== PaymentStatus.PARTIALLY_REFUNDED
    ) {
      throw new BusinessRuleError(
        `Cannot issue refund while payment status is ${order.payment.status}.`,
        'PAYMENT_NOT_REFUNDABLE',
        'status',
        409
      );
    }

    const paidTotal = Number(order.payment.amount ?? order.totalAmount);
    const alreadyRefunded = Number(order.payment.refundAmount ?? 0);
    const remainingRefundable = Math.max(0, Number((paidTotal - alreadyRefunded).toFixed(4)));
    if (remainingRefundable <= 0) {
      throw new BusinessRuleError('No refundable balance remaining on this order.', 'ZERO_REFUNDABLE_BALANCE', 'amount', 409);
    }

    const requestedAmount =
      params.amount !== undefined && params.amount !== null ? Number(params.amount) : remainingRefundable;
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > remainingRefundable + 0.001) {
      throw new BusinessRuleError(
        `Refund amount must be between 0.01 and ${remainingRefundable.toFixed(2)} ETB.`,
        'INVALID_REFUND_AMOUNT',
        'amount',
        400
      );
    }

    const clampedRefund = Math.min(requestedAmount, remainingRefundable);
    const cumulativeRefund = Number((alreadyRefunded + clampedRefund).toFixed(4));
    const isFullRefund = cumulativeRefund + 0.001 >= paidTotal;
    const nextPaymentStatus = isFullRefund ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED;

    const result = await prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.payment.update({
        where: { id: order.payment!.id },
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
          paymentStatus: nextPaymentStatus,
          ...(isFullRefund ? { status: OrderStatus.REFUNDED } : {}),
        },
      });

      // If inter-city order was still pre-confirmation (`PENDING_APPROVAL`) with active stock reservation, release it on full refund
      if (isFullRefund && order.status === OrderStatus.PENDING_APPROVAL) {
        for (const item of order.items) {
          await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
        }
        await tx.adminApproval.updateMany({
          where: { orderId, status: ApprovalStatus.PENDING },
          data: {
            status: ApprovalStatus.REJECTED,
            decisionAt: new Date(),
            decisionNotes: `Refund issued: ${cleanReason}`,
          },
        });
      }

      for (const s of order.settlements) {
        const nextSettlementStatus = isFullRefund ? 'REFUNDED' : s.status === 'ON_HOLD_DISPUTE' ? 'ELIGIBLE_FOR_PAYOUT' : s.status;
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

      if (params.disputeId || (isFullRefund && order.disputes.length > 0)) {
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
            paymentStatus: order.payment!.status,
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
      title: isFullRefund ? `Refund Issued for Order #${shortId}` : `Partial Refund Issued for Order #${shortId}`,
      message: `A refund of ETB ${clampedRefund.toLocaleString()} has been recorded for order #${shortId}. Reason: ${cleanReason}`,
      type: 'ORDER_REFUNDED',
      metadata: { orderId, refundAmount: clampedRefund, isFullRefund },
      sendEmail: true,
    });

    const farmerIds = Array.from(
      new Set(order.items.map((it) => it.listing?.farmerId).filter(Boolean) as string[])
    );
    for (const farmerId of farmerIds) {
      NotificationService.notifyUserLogisticsEvent({
        userId: farmerId,
        title: `Order #${shortId} Refund Adjustment`,
        message: `An administrator recorded a ${isFullRefund ? 'full' : 'partial'} refund (ETB ${clampedRefund.toLocaleString()}) on order #${shortId}.`,
        type: 'ORDER_REFUNDED',
        metadata: { orderId, refundAmount: clampedRefund, isFullRefund },
      });
    }

    return result;
  }

  static async updateOrderStatus(orderId: string, status: OrderStatus, reason: string, adminId: string) {
    const prev = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!prev) throw new BusinessRuleError('Order not found.', 'ORDER_NOT_FOUND', 'orderId', 404);

    if (status === OrderStatus.REFUNDED) {
      throw new BusinessRuleError(
        'Order refunds cannot be issued by changing the order status. Refunds must be processed through the payment provider refund workflow.',
        'REFUND_REQUIRES_PAYMENT_WORKFLOW',
        'status',
        400
      );
    }

    if (status !== prev.status) {
      if (
        prev.status === OrderStatus.DELIVERED ||
        prev.status === OrderStatus.CANCELLED ||
        prev.status === OrderStatus.REFUNDED
      ) {
        throw new BusinessRuleError(
          `Cannot transition order from terminal status ${prev.status} to ${status}.`,
          'INVALID_ORDER_TRANSITION',
          'status',
          409
        );
      }

      const allowedTargets = ADMIN_ORDER_STATUS_TRANSITIONS[prev.status] || [];
      if (!allowedTargets.includes(status)) {
        throw new BusinessRuleError(
          `Cannot transition order from ${prev.status} to ${status}.`,
          'INVALID_ORDER_TRANSITION',
          'status',
          409
        );
      }

      // Payment-state consistency: orders cannot enter fulfilment states while
      // digital payment is still pending. Cash-on-delivery orders legitimately
      // progress with paymentStatus PENDING (settled on handover).
      if (POST_PAYMENT_ORDER_STATUSES.includes(status)) {
        const isCod = prev.paymentMethod === 'CASH_ON_DELIVERY';
        if (!isCod && prev.paymentStatus !== 'COMPLETED') {
          throw new BusinessRuleError(
            `Cannot move order to ${status}: digital payment has not been completed (paymentStatus=${prev.paymentStatus}). Complete payment via the payment provider first.`,
            'PAYMENT_NOT_COMPLETED',
            'status',
            409
          );
        }
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextOrder = await tx.order.update({
        where: { id: orderId },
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

      if (status === OrderStatus.CANCELLED && prev.status !== OrderStatus.CANCELLED) {
        const hadReservedStock =
          (prev.status === OrderStatus.PENDING_PAYMENT ||
            prev.status === OrderStatus.PENDING_APPROVAL ||
            prev.status === OrderStatus.APPROVED) &&
          prev.paymentStatus !== 'COMPLETED';

        if (hadReservedStock) {
          for (const item of prev.items) {
            await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
          }
        }

        await tx.adminApproval.updateMany({
          where: { orderId, status: ApprovalStatus.PENDING },
          data: {
            status: ApprovalStatus.REJECTED,
            decisionAt: new Date(),
            decisionNotes: reason || 'Cancelled by administrator',
          },
        });
      }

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
      const snapshot: any = firstItem?.listingSnapshot || {};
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

  static async decideIntercityApproval(approvalId: string, decision: 'APPROVED' | 'REJECTED', notes: string, adminId: string) {
    const approval = await prisma.adminApproval.findUnique({
      where: { id: approvalId },
      include: { order: { include: { items: true } } },
    });
    if (!approval) throw new BusinessRuleError('Approval request not found.', 'NOT_FOUND', 'approvalId', 404);
    if (approval.status !== ApprovalStatus.PENDING) {
      throw new BusinessRuleError(
        `Approval request has already been ${approval.status.toLowerCase()}.`,
        'ALREADY_DECIDED',
        'status',
        409
      );
    }

    const safeAdminId = await resolveDbActorId(prisma, adminId);
    const isChapaUnpaid = approval.order.paymentMethod === 'CHAPA' && approval.order.paymentStatus !== 'COMPLETED';
    const newOrderStatus =
      decision === 'REJECTED'
        ? OrderStatus.CANCELLED
        : isChapaUnpaid
        ? OrderStatus.APPROVED
        : OrderStatus.CONFIRMED;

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

      if (decision === 'REJECTED') {
        for (const item of approval.order.items) {
          await inventoryService.releaseReservation(tx, item.listingId, Number(item.quantity));
        }
      } else if (newOrderStatus === OrderStatus.CONFIRMED) {
        for (const item of approval.order.items) {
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
      try {
        await shipmentService.createShipmentFromOrder(approval.orderId);
      } catch (err: any) {
        console.warn('[Shipment creation after admin approval]:', err?.message);
      }
    }

    NotificationService.notifyUserLogisticsEvent({
      userId: approval.order.buyerId,
      title: `Inter-City Order ${decision === 'APPROVED' ? 'Approved' : 'Declined'}`,
      message:
        decision === 'APPROVED'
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
   * Transactions, Financial Ledger & Reconciliation
   */
  static async getTransactions(
    query: {
      page?: number;
      limit?: number;
      status?: string;
      method?: string;
      search?: string;
      startDate?: string;
      endDate?: string;
    } = {}
  ) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 50)));
    const skip = (page - 1) * limit;

    const allowedStatuses: PaymentStatus[] = [
      'COMPLETED',
      'PENDING',
      'PROCESSING',
      'FAILED',
      'REFUNDED',
      'PARTIALLY_REFUNDED',
    ];
    const requestedStatus = query.status ? String(query.status).trim().toUpperCase() : '';
    const orderWhere: any =
      requestedStatus && requestedStatus !== 'ALL' && allowedStatuses.includes(requestedStatus as PaymentStatus)
        ? { paymentStatus: requestedStatus as PaymentStatus }
        : { paymentStatus: { in: allowedStatuses } };

    if (query.method && query.method !== 'ALL') {
      orderWhere.paymentMethod = String(query.method).trim().toUpperCase();
    }
    if (query.startDate || query.endDate) {
      orderWhere.createdAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) orderWhere.createdAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) orderWhere.createdAt.lte = d;
      }
    }
    if (query.search) {
      orderWhere.OR = [
        { id: { contains: query.search } },
        { buyer: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { payment: { gatewayReference: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [orders, totalTransactions, reconciliations, completedAgg, refundedAgg, pendingAgg, failedCount] =
      await Promise.all([
        prisma.order.findMany({
          where: orderWhere,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip,
          include: {
            buyer: { select: { id: true, fullName: true, phone: true } },
            payment: true,
          },
        }),
        prisma.order.count({ where: orderWhere }),
        prisma.cashReconciliation.findMany({
          orderBy: { createdAt: 'desc' },
          take: limit,
          include: {
            worker: { select: { id: true, fullName: true, phone: true } },
          },
        }),
        prisma.order.aggregate({
          where: { ...orderWhere, paymentStatus: 'COMPLETED' },
          _sum: { totalAmount: true, platformCommission: true },
        }),
        prisma.order.aggregate({
          where: { ...orderWhere, paymentStatus: { in: ['REFUNDED', 'PARTIALLY_REFUNDED'] } },
          _sum: { totalAmount: true },
        }),
        prisma.order.aggregate({
          where: { ...orderWhere, paymentStatus: { in: ['PENDING', 'PROCESSING'] } },
          _sum: { totalAmount: true },
        }),
        prisma.order.count({ where: { ...orderWhere, paymentStatus: 'FAILED' } }),
      ]);

    return {
      summary: {
        completedVolume: Number(completedAgg._sum?.totalAmount || 0),
        totalCommission: Number(completedAgg._sum?.platformCommission || 0),
        refundedVolume: Number(refundedAgg._sum?.totalAmount || 0),
        pendingVolume: Number(pendingAgg._sum?.totalAmount || 0),
        failedCount,
      },
      transactions: orders.map((o) => ({
        id: o.payment?.id || `txn-${o.id}`,
        orderId: o.id,
        buyerId: o.buyer.id,
        buyerName: o.buyer.fullName,
        transactionRef: o.payment?.gatewayReference || null,
        amount: Number(o.totalAmount),
        amountFormatted: `ETB ${Number(o.totalAmount).toLocaleString()}`,
        commission: Number(o.platformCommission),
        deliveryFee: Number(o.deliveryFee),
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        orderStatus: o.status,
        paidAt: o.payment?.paidAt || null,
        refundedAt: o.payment?.refundedAt || null,
        date: o.createdAt,
      })),
      reconciliations: reconciliations.map((r) => ({
        id: r.id,
        workerId: r.workerId,
        workerName: r.worker.fullName,
        workerPhone: r.worker.phone,
        amount: Number(r.amount),
        amountFormatted: `ETB ${Number(r.amount).toLocaleString()}`,
        status: r.status,
        submittedAt: r.submittedAt,
        notes: r.notes,
      })),
      meta: {
        total: totalTransactions,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(totalTransactions / limit)),
      },
    };
  }

  static async decideCashReconciliation(
    reconciliationId: string,
    decision: 'APPROVED' | 'REJECTED',
    notes: string,
    adminId: string
  ) {
    const existing = await prisma.cashReconciliation.findUnique({
      where: { id: reconciliationId },
      include: { worker: { select: { id: true, fullName: true } } },
    });
    if (!existing) {
      throw new BusinessRuleError('COD reconciliation record not found.', 'RECONCILIATION_NOT_FOUND', 'id', 404);
    }
    if (existing.status === ReconciliationStatus.APPROVED || existing.status === ReconciliationStatus.REJECTED) {
      throw new BusinessRuleError(
        `COD reconciliation record is already ${existing.status.toLowerCase()}.`,
        'ALREADY_DECIDED',
        'status',
        409
      );
    }

    const nextStatus =
      decision === 'APPROVED' ? ReconciliationStatus.APPROVED : ReconciliationStatus.REJECTED;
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
      message:
        decision === 'APPROVED'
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
  static async getReports(filter?: DateFilterOptions | '7d' | '30d' | 'month' | 'all') {
    const normalizedFilter: DateFilterOptions | undefined =
      typeof filter === 'string' ? { period: filter } : filter;
    const dateRange = calculateDateRange(normalizedFilter);
    const orderDateFilter: any = dateRange ? { createdAt: { gte: dateRange.gte, lte: dateRange.lte } } : {};

    const [
      orderAggregates,
      netOrderAggregates,
      refundedAggregates,
      statusGroups,
      tradeGroups,
      paymentMethodGroups,
      farmers,
      workers,
      buyers,
      userRoleCounts,
      deliveryJobGroups,
      disputeGroups,
      reportGroups,
      supportTicketGroups,
      orderItemsInPeriod,
    ] = await Promise.all([
      prisma.order.aggregate({
        where: orderDateFilter,
        _count: { _all: true },
        _sum: {
          totalAmount: true,
          platformCommission: true,
          deliveryFee: true,
        },
      }),
      prisma.order.aggregate({
        where: {
          ...orderDateFilter,
          status: { notIn: ['CANCELLED', 'REFUNDED'] },
        },
        _count: { _all: true },
        _sum: {
          totalAmount: true,
          platformCommission: true,
          deliveryFee: true,
        },
      }),
      prisma.order.aggregate({
        where: {
          ...orderDateFilter,
          status: 'REFUNDED',
        },
        _count: { _all: true },
        _sum: {
          totalAmount: true,
        },
      }),
      prisma.order.groupBy({
        by: ['status'],
        where: orderDateFilter,
        _count: { _all: true },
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
      prisma.deliveryWorkerProfile.groupBy({
        by: ['verificationStatus'],
        _count: true,
      }),
      prisma.buyerProfile.count(),
      prisma.user.groupBy({
        by: ['role'],
        where: {
          role: { in: ['FARMER', 'BUYER', 'DELIVERY_WORKER'] },
          ...(dateRange ? { createdAt: { gte: dateRange.gte, lte: dateRange.lte } } : {}),
        },
        _count: { _all: true },
      }),
      prisma.deliveryJob.groupBy({
        by: ['status'],
        where: orderDateFilter,
        _count: { _all: true },
      }),
      prisma.dispute.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.report.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.supportTicket.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.orderItem.findMany({
        where: {
          order: { ...orderDateFilter, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
        },
        select: {
          quantity: true,
          subtotal: true,
          listing: { select: { category: { select: { id: true, name: true } } } },
        },
      }),
    ]);

    const totalOrders = orderAggregates._count._all;
    const grossVolume = Number(netOrderAggregates._sum?.totalAmount || 0);
    const refundedVolume = Number(refundedAggregates._sum?.totalAmount || 0);
    const netRevenue = Math.max(0, grossVolume - refundedVolume);
    const platformCommission = Number(netOrderAggregates._sum?.platformCommission || 0);
    const deliveryFees = Number(netOrderAggregates._sum?.deliveryFee || 0);

    const localOrders = tradeGroups.find((g) => g.tradeType === 'LOCAL')?._count._all ?? 0;
    const intercityOrders = tradeGroups.find((g) => g.tradeType === 'INTERCITY')?._count._all ?? 0;

    const paymentMethodBreakdown = paymentMethodGroups.reduce((acc: Record<string, number>, g) => {
      acc[g.paymentMethod] = g._count._all;
      return acc;
    }, {});

    const categoryMap = new Map<string, { name: string; revenue: number; quantity: number; itemCount: number }>();
    for (const item of orderItemsInPeriod) {
      const catName = item.listing?.category?.name || 'Uncategorized';
      const entry = categoryMap.get(catName) || { name: catName, revenue: 0, quantity: 0, itemCount: 0 };
      entry.revenue += Number(item.subtotal || 0);
      entry.quantity += Number(item.quantity || 0);
      entry.itemCount += 1;
      categoryMap.set(catName, entry);
    }
    const categoryStats = Array.from(categoryMap.values()).sort((a, b) => b.revenue - a.revenue);

    const deliveryTotal = deliveryJobGroups.reduce((acc, g) => acc + g._count._all, 0);
    const deliveryCompleted = deliveryJobGroups.find((g) => g.status === 'DELIVERED')?._count._all ?? 0;

    return {
      period: normalizedFilter?.period || '7d',
      summary: {
        totalOrders,
        activeNonCancelledOrders: netOrderAggregates._count._all,
        refundedOrders: refundedAggregates._count._all,
        grossVolume,
        grossVolumeFormatted: `ETB ${grossVolume.toLocaleString()}`,
        refundedVolume,
        netRevenue,
        netRevenueFormatted: `ETB ${netRevenue.toLocaleString()}`,
        platformCommission,
        platformCommissionFormatted: `ETB ${platformCommission.toLocaleString()}`,
        deliveryFees,
        avgOrderValue:
          netOrderAggregates._count._all > 0 ? Math.round(grossVolume / netOrderAggregates._count._all) : 0,
        localOrders,
        intercityOrders,
        registeredBuyers: buyers,
        newUsersInPeriod: userRoleCounts.reduce((sum, g) => sum + g._count._all, 0),
        deliveryCompletionRate: deliveryTotal > 0 ? Math.round((deliveryCompleted / deliveryTotal) * 100) : null,
      },
      orderStatusBreakdown: statusGroups.map((g) => ({ status: g.status, count: g._count._all })),
      farmerStatusCounts: farmers,
      workerStatusCounts: workers,
      userGrowthByRole: userRoleCounts.map((g) => ({ role: g.role, count: g._count._all })),
      categoryStats,
      deliveryStats: deliveryJobGroups.map((g) => ({ status: g.status, count: g._count._all })),
      moderationStats: {
        disputes: disputeGroups.map((g) => ({ status: g.status, count: g._count._all })),
        reports: reportGroups.map((g) => ({ status: g.status, count: g._count._all })),
        supportTickets: supportTicketGroups.map((g) => ({ status: g.status, count: g._count._all })),
      },
      paymentMethodBreakdown,
    };
  }

  /**
   * Platform Settings & Pricing Rules
   */
  static async getSettings() {
    const [pricingRules, settings] = await Promise.all([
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
      platform: settings.platform,
      policies: settings.policies,
      notifications: settings.notifications,
      limits: settings.limits,
    };
  }

  static async updatePricingRule(ruleId: string, value: number, isActive: boolean, adminId: string) {
    if (!Number.isFinite(value) || value < 0) {
      throw new ValidationError('Pricing rule value must be a non-negative finite number.');
    }

    const prev = await prisma.pricingRule.findUnique({ where: { id: ruleId } });
    if (!prev) throw new NotFoundError('Pricing rule not found.');

    if (
      (prev.type === 'COMMISSION_PERCENTAGE' ||
        prev.type === 'TAX_PERCENTAGE' ||
        prev.type === 'DISCOUNT_PERCENTAGE') &&
      value > 100
    ) {
      throw new ValidationError('Percentage pricing rule cannot exceed 100%.');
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
      reason: 'SuperAdmin pricing policy update',
    });

    return updated;
  }

  /**
   * Order Disputes Management
   */
  static async getDisputes(query: { status?: string; search?: string; page?: number; limit?: number } = {}) {
    const { page, limit, skip } = parsePagination(query.page, query.limit, 25);
    const where: any = {};

    if (query.status && query.status !== 'ALL') {
      where.status = String(query.status).trim().toUpperCase();
    }
    if (query.search) {
      where.OR = [
        { orderId: { contains: query.search } },
        { reason: { contains: query.search, mode: 'insensitive' } },
        { raisedBy: { fullName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [items, total, openCount, underReviewCount, resolvedCount] = await Promise.all([
      prisma.dispute.findMany({
        where,
        take: limit,
        skip,
        orderBy: { createdAt: 'desc' },
        include: {
          raisedBy: { select: { id: true, fullName: true, phone: true, role: true } },
          order: {
            select: {
              id: true,
              status: true,
              paymentStatus: true,
              paymentMethod: true,
              tradeType: true,
              totalAmount: true,
              deliveryAddress: true,
              buyer: { select: { id: true, fullName: true, phone: true } },
              items: {
                take: 3,
                select: {
                  id: true,
                  quantity: true,
                  agreedUnitPrice: true,
                  listingSnapshot: true,
                },
              },
            },
          },
        },
      }),
      prisma.dispute.count({ where }),
      prisma.dispute.count({ where: { status: DisputeStatus.OPEN } }),
      prisma.dispute.count({ where: { status: DisputeStatus.UNDER_REVIEW } }),
      prisma.dispute.count({ where: { status: DisputeStatus.RESOLVED } }),
    ]);

    return {
      items: items.map((d) => ({
        ...d,
        order: d.order
          ? { ...d.order, totalAmount: Number(d.order.totalAmount) }
          : null,
      })),
      counts: { open: openCount, underReview: underReviewCount, resolved: resolvedCount },
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  static async resolveDispute(
    disputeId: string,
    data: { status?: string; resolution?: string; orderAction?: string },
    adminId: string
  ) {
    const existing = await prisma.dispute.findUnique({
      where: { id: disputeId },
      include: { order: { select: { id: true, buyerId: true, status: true } } },
    });
    if (!existing) {
      throw new NotFoundError('Dispute not found.', 'DISPUTE_NOT_FOUND');
    }

    const nextStatusStr = data.status ? String(data.status).trim().toUpperCase() : 'RESOLVED';
    if (!Object.values(DisputeStatus).includes(nextStatusStr as DisputeStatus)) {
      throw new ValidationError(
        `Invalid dispute status "${nextStatusStr}". Allowed: ${Object.values(DisputeStatus).join(', ')}.`,
        'status'
      );
    }
    const nextStatus = nextStatusStr as DisputeStatus;
    const cleanResolution = String(data.resolution || '').trim();
    if ((nextStatus === DisputeStatus.RESOLVED || nextStatus === DisputeStatus.CLOSED) && cleanResolution.length < 3) {
      throw new ValidationError('Resolution notes (minimum 3 characters) are required to close a dispute.', 'resolution');
    }

    const updated = await prisma.dispute.update({
      where: { id: disputeId },
      data: {
        status: nextStatus,
        ...(cleanResolution ? { resolution: cleanResolution } : {}),
        ...(nextStatus === DisputeStatus.RESOLVED || nextStatus === DisputeStatus.CLOSED
          ? { resolvedAt: new Date(), resolvedById: await resolveDbActorId(prisma, adminId) }
          : {}),
      },
    });

    await this.logAction({
      actorId: adminId,
      action: AuditAction.MODERATE,
      entityType: 'Dispute',
      entityId: disputeId,
      previousValue: { status: existing.status, resolution: existing.resolution },
      newValue: { status: updated.status, resolution: updated.resolution },
      reason: cleanResolution || `Dispute moved to ${updated.status}`,
    });

    const recipientIds = Array.from(
      new Set([existing.raisedById, existing.order?.buyerId].filter((x): x is string => Boolean(x)))
    );
    for (const uid of recipientIds) {
      const notif = await prisma.notification
        .create({
          data: {
            userId: uid,
            type: 'DISPUTE_UPDATE',
            channel: 'IN_APP',
            status: 'SENT',
            title: `Order Dispute Updated (${updated.status})`,
            message: cleanResolution
              ? `Order dispute update: ${cleanResolution.slice(0, 180)}`
              : `Your order dispute status changed to ${updated.status}.`,
            metadata: { disputeId, orderId: existing.orderId, status: updated.status },
            sentAt: new Date(),
          },
        })
        .catch(() => null);
      if (notif) {
        emitUserNotification({
          userId: uid,
          notification: {
            id: notif.id,
            title: notif.title,
            message: notif.message,
            type: notif.type,
            metadata: { disputeId, orderId: existing.orderId, status: updated.status },
            createdAt: notif.createdAt,
          },
        });
      }
    }

    return updated;
  }

  /**
   * Administrative Notifications Inbox & Announcements
   */
  static async getAdminNotifications(
    userId: string,
    query: { unreadOnly?: boolean; page?: number; limit?: number } = {}
  ) {
    const { page, limit, skip } = parsePagination(query.page, query.limit, 25);
    const where: any = { userId };
    if (query.unreadOnly) {
      where.readAt = null;
    }

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);

    return {
      items,
      unreadCount,
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  static async markAdminNotificationRead(notificationId: string, userId: string) {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) throw new NotFoundError('Notification not found.', 'NOTIFICATION_NOT_FOUND');

    return prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: existing.readAt ?? new Date() },
    });
  }

  static async markAllAdminNotificationsRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updatedCount: result.count };
  }

  static async sendAnnouncement(
    input: { title: string; message: string; targetRole?: string; type?: string },
    adminId: string
  ) {
    const title = String(input.title || '').trim();
    const message = String(input.message || '').trim();
    if (title.length < 3 || title.length > 150) {
      throw new ValidationError('Announcement title must be between 3 and 150 characters.', 'title');
    }
    if (message.length < 5 || message.length > 1000) {
      throw new ValidationError('Announcement message must be between 5 and 1,000 characters.', 'message');
    }

    const normalizedRole = input.targetRole ? String(input.targetRole).trim().toUpperCase() : 'ALL_USERS';
    const allowedTargetRoles = ['ALL_USERS', 'FARMER', 'BUYER', 'DELIVERY_WORKER'];
    if (!allowedTargetRoles.includes(normalizedRole)) {
      throw new ValidationError('Target role must be ALL_USERS, FARMER, BUYER, or DELIVERY_WORKER.', 'targetRole');
    }

    const recipients = await prisma.user.findMany({
      where: {
        isActive: true,
        role:
          normalizedRole === 'ALL_USERS'
            ? { in: ['FARMER', 'BUYER', 'DELIVERY_WORKER'] }
            : (normalizedRole as any),
      },
      select: { id: true },
    });

    if (recipients.length > 0) {
      const createdAt = new Date();
      await prisma.notification.createMany({
        data: recipients.map((r) => ({
          userId: r.id,
          title,
          message,
          type: input.type || 'PLATFORM_ANNOUNCEMENT',
          channel: 'IN_APP',
          status: 'SENT',
          metadata: { targetRole: normalizedRole, sentBy: adminId },
          sentAt: createdAt,
        })),
      });

      for (const r of recipients) {
        emitUserNotification({
          userId: r.id,
          notification: {
            id: `announce-${createdAt.getTime()}-${r.id.slice(0, 6)}`,
            title,
            message,
            type: input.type || 'PLATFORM_ANNOUNCEMENT',
            metadata: { targetRole: normalizedRole },
            createdAt,
          },
        });
      }
    }

    await this.logAction({
      actorId: adminId,
      action: AuditAction.CREATE,
      entityType: 'Announcement',
      entityId: normalizedRole,
      newValue: { title, targetRole: normalizedRole, recipientCount: recipients.length },
      reason: message.slice(0, 200),
    });

    return {
      recipientCount: recipients.length,
      targetRole: normalizedRole,
      title,
    };
  }

  /**
   * Audit Logs
   */
  static async getAuditLogs(query: {
    limit?: number;
    page?: number;
    entityType?: string;
    action?: string;
    startDate?: string;
    endDate?: string;
  }) {
    const { page, limit, skip } = parsePagination(query.page, query.limit, 50);
    const where: any = {};
    if (query.entityType && query.entityType !== 'ALL') where.entityType = query.entityType;
    if (query.action && query.action !== 'ALL') where.action = String(query.action).toUpperCase();
    if (query.startDate || query.endDate) {
      where.occurredAt = {};
      if (query.startDate) {
        const d = new Date(query.startDate);
        if (!Number.isNaN(d.getTime())) where.occurredAt.gte = d;
      }
      if (query.endDate) {
        const d = parseEndDate(query.endDate);
        if (!Number.isNaN(d.getTime())) where.occurredAt.lte = d;
      }
    }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        take: limit,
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
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /**
   * Support Ticket Triage & Resolution Queue
   */
  static async getSupportTickets(query: { status?: string; category?: string; page?: number; limit?: number } = {}) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
    const skip = (page - 1) * limit;
    const where: any = {};

    if (query.status && query.status !== 'ALL') {
      where.status = String(query.status).toUpperCase();
    }
    if (query.category && query.category !== 'ALL') {
      where.category = String(query.category).toUpperCase();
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

  static async updateSupportTicket(
    ticketId: string,
    data: { status?: string; reply?: string },
    adminId: string
  ) {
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
        status: nextStatus as any,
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
      .catch(() => {});

    return updated;
  }
}

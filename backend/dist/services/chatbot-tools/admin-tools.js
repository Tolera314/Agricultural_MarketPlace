import prisma from '../../config/prisma.js';
import { AdminService } from '../admin.service.js';
import { asBoundedInt } from './types.js';
export const adminTools = [
    {
        name: 'getAdminStatistics',
        allowedRoles: ['ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getAdminStatistics',
                description: 'Retrieve authoritative platform-wide operational statistics (registered users by role, farmer verifications, orders, GMV, and open reports/disputes). Reserved exclusively for ADMIN / SUPERADMIN.',
                parameters: { type: 'object', properties: {} },
            },
        },
        execute: async () => {
            const [overview, totalUsers, usersByRole, pendingReports, openDisputes, pendingWorkers, pendingIntercityApprovals, lowStockListings,] = await Promise.all([
                AdminService.getDashboardOverview(),
                prisma.user.count(),
                prisma.user.groupBy({
                    by: ['role'],
                    _count: { role: true },
                }),
                prisma.report.count({ where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } } }),
                prisma.dispute.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
                prisma.deliveryWorkerProfile.count({ where: { verificationStatus: 'PENDING' } }),
                prisma.adminApproval.count({ where: { status: 'PENDING' } }),
                prisma.productListing.count({ where: { status: 'ACTIVE', stockQuantity: { lte: 10 } } }),
            ]);
            return {
                totalRegisteredUsers: totalUsers,
                usersByRole: Object.fromEntries(usersByRole.map((g) => [g.role, g._count.role])),
                farmers: {
                    total: overview.metrics.totalFarmers,
                    verified: overview.metrics.verifiedFarmers,
                    pendingVerification: overview.metrics.pendingFarmers,
                },
                workersPendingVerification: pendingWorkers,
                totalOrders: overview.metrics.totalOrders,
                pendingIntercityApprovals,
                lowStockListings,
                grossOrderValueEtb: overview.metrics.totalRevenue,
                platformCommissionEtb: overview.metrics.platformCommission,
                openDisputes,
                pendingModerationReports: pendingReports,
            };
        },
    },
    {
        name: 'getPendingFarmerApprovals',
        allowedRoles: ['ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getPendingFarmerApprovals',
                description: 'List pending farmer KYC verification requests awaiting administrator approval.',
                parameters: {
                    type: 'object',
                    properties: {
                        limit: { type: 'integer', description: 'Max records to return (1-15).' },
                    },
                },
            },
        },
        execute: async (args) => {
            const limit = asBoundedInt(args.limit, 10, 1, 15);
            const [totalPending, pendingList] = await Promise.all([
                prisma.farmerProfile.count({ where: { verificationStatus: 'PENDING' } }),
                prisma.farmerProfile.findMany({
                    where: { verificationStatus: 'PENDING' },
                    select: {
                        id: true,
                        farmName: true,
                        region: true,
                        woreda: true,
                        createdAt: true,
                        user: { select: { fullName: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                    take: limit,
                }),
            ]);
            return {
                totalPendingFarmers: totalPending,
                pendingFarmers: pendingList.map((f) => ({
                    farmerProfileId: f.id,
                    farmName: f.farmName,
                    ownerName: f.user.fullName,
                    region: f.region,
                    woreda: f.woreda,
                    submittedAt: f.createdAt,
                })),
            };
        },
    },
    {
        name: 'getDeliveryAndOrderOperationsStats',
        allowedRoles: ['ADMIN', 'SUPERADMIN'],
        definition: {
            type: 'function',
            function: {
                name: 'getDeliveryAndOrderOperationsStats',
                description: 'Retrieve live pending order counts, active local delivery jobs, and active intercity freight shipment statistics.',
                parameters: { type: 'object', properties: {} },
            },
        },
        execute: async () => {
            const [orderGroups, jobGroups, shipmentGroups] = await Promise.all([
                prisma.order.groupBy({ by: ['status'], _count: { status: true } }),
                prisma.deliveryJob.groupBy({ by: ['status'], _count: { status: true } }),
                prisma.shipment.groupBy({ by: ['status'], _count: { status: true } }),
            ]);
            return {
                ordersByStatus: Object.fromEntries(orderGroups.map((g) => [g.status, g._count.status])),
                deliveryJobsByStatus: Object.fromEntries(jobGroups.map((g) => [g.status, g._count.status])),
                intercityShipmentsByStatus: Object.fromEntries(shipmentGroups.map((g) => [g.status, g._count.status])),
            };
        },
    },
];
//# sourceMappingURL=admin-tools.js.map
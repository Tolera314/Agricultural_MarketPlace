import { Role, AuditAction, PricingRuleType, PricingRuleScope, RouteStatus } from '@prisma/client';
import { type SystemSettingsConfig } from './governance.service.js';
export type { SystemSettingsConfig } from './governance.service.js';
export declare class SuperadminService {
    /**
     * Helper to write an immutable audit log entry
     */
    static logAction(data: {
        actorId?: string | null | undefined;
        action: AuditAction;
        entityType: string;
        entityId: string;
        previousValue?: any;
        newValue?: any;
        reason?: string | null | undefined;
        ipAddress?: string | null | undefined;
        userAgent?: string | null | undefined;
    }): Promise<void>;
    static getDashboardOverview(period?: string): Promise<{
        metrics: {
            totalUsers: number;
            totalUsersTrend: string | undefined;
            totalFarmers: number;
            totalFarmersTrend: string | undefined;
            totalBuyers: number;
            totalBuyersTrend: string | undefined;
            totalDeliveries: number;
            totalDeliveriesTrend: string | undefined;
            totalOrders: number;
        };
        platformGrowth: {
            label: string;
            users: number;
            orders: number;
            startDate: string | undefined;
            endDate: string | undefined;
        }[];
        cityTradeOverview: {
            id: string;
            origin: string;
            destination: string;
            routeLabel: string;
            ordersCount: number;
            tradeValue: number;
            tradeValueFormatted: string;
            status: string;
            rawStatus: import("@prisma/client").$Enums.RouteStatus;
        }[];
        recentActivities: {
            id: string;
            title: string;
            actor: string;
            role: import("@prisma/client").$Enums.Role;
            timestamp: string;
            formattedDate: string;
        }[];
        settings: SystemSettingsConfig;
    }>;
    static getUsers(options: {
        search?: string;
        role?: Role | 'ALL';
        status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
        verificationStatus?: 'ALL' | 'PENDING' | 'VERIFIED' | 'REJECTED';
        page?: number;
        limit?: number;
    }): Promise<{
        users: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            isActive: boolean;
            email: string | null;
            phone: string | null;
            fullName: string;
            role: import("@prisma/client").$Enums.Role;
            isVerified: boolean;
            onboardingStatus: string;
            tokenVersion: number;
            farmerProfile: {
                id: string;
                verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                verificationNote: string | null;
                verificationDocuments: import("@prisma/client/runtime/client").JsonValue;
                farmName: string;
                farmDescription: string | null;
                isOrganic: boolean;
                farmLatitude: number;
                farmLongitude: number;
            } | null;
            deliveryProfile: {
                id: string;
                vehiclePlate: string | null;
                vehicleType: import("@prisma/client").$Enums.VehicleType;
                vehicleCapacityKg: number | null;
                availability: import("@prisma/client").$Enums.WorkerAvailability;
                verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                verificationNote: string | null;
                verificationDocuments: import("@prisma/client/runtime/client").JsonValue;
            } | null;
        }[];
        pagination: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    static provisionAdministrator(data: {
        fullName: string;
        phone: string;
        email?: string;
        role: 'ADMIN' | 'SUPERADMIN';
        password?: string;
    }, actorId?: string): Promise<{
        id: string;
        createdAt: Date;
        isActive: boolean;
        email: string | null;
        phone: string | null;
        fullName: string;
        role: import("@prisma/client").$Enums.Role;
        isVerified: boolean;
    }>;
    static updateUserRole(userId: string, newRole: Role, reason: string, actorId: string): Promise<{
        id: string;
        isActive: boolean;
        fullName: string;
        role: import("@prisma/client").$Enums.Role;
    }>;
    static updateUserStatus(userId: string, isActive: boolean, reason: string, actorId: string): Promise<{
        id: string;
        isActive: boolean;
        fullName: string;
        role: import("@prisma/client").$Enums.Role;
    }>;
    static revokeUserSessions(userId: string, reason: string, actorId: string): Promise<{
        success: boolean;
        message: string;
    }>;
    static getSettings(): Promise<SystemSettingsConfig>;
    static updateSettings(patch: Partial<SystemSettingsConfig>, reason: string, actorId: string): Promise<SystemSettingsConfig>;
    static getMarketsAndCities(): Promise<{
        cities: ({
            markets: {
                id: string;
                name: string;
                isActive: boolean;
            }[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            name: string;
            isActive: boolean;
            latitude: number;
            longitude: number;
            boundaryGeoJson: string | null;
            regionName: string | null;
            countryCode: string;
        })[];
        markets: {
            id: string;
            name: string;
            description: string | null;
            cityId: string;
            cityName: string;
            regionName: string | null;
            latitude: number;
            longitude: number;
            serviceRadiusKm: number;
            isActive: boolean;
            farmerCount: number;
            deliveryZoneCount: number;
            createdAt: Date;
        }[];
    }>;
    static createCity(data: {
        name: string;
        regionName?: string;
        latitude: number;
        longitude: number;
    }, actorId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        isActive: boolean;
        latitude: number;
        longitude: number;
        boundaryGeoJson: string | null;
        regionName: string | null;
        countryCode: string;
    }>;
    static createMarket(data: {
        cityId: string;
        name: string;
        description?: string;
        latitude: number;
        longitude: number;
        serviceRadiusKm?: number;
    }, actorId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        isActive: boolean;
        latitude: number;
        longitude: number;
        cityId: string;
        serviceRadiusKm: number;
        boundaryGeoJson: string | null;
        configuration: import("@prisma/client/runtime/client").JsonValue | null;
    }>;
    static updateMarket(marketId: string, data: {
        serviceRadiusKm?: number;
        isActive?: boolean;
        description?: string;
    }, actorId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        isActive: boolean;
        latitude: number;
        longitude: number;
        cityId: string;
        serviceRadiusKm: number;
        boundaryGeoJson: string | null;
        configuration: import("@prisma/client/runtime/client").JsonValue | null;
    }>;
    static getIntercityRoutes(): Promise<{
        routes: {
            id: string;
            originCityId: string;
            originCityName: string;
            originMarketName: string;
            destinationCityId: string;
            destinationCityName: string;
            destinationMarketName: string;
            status: import("@prisma/client").$Enums.RouteStatus;
            requiresApproval: boolean;
            maxTransactionLimit: number | null;
            minTransactionLimit: number | null;
            estimatedTransitDays: number | null;
            notes: string | null;
            orderCount: number;
            totalValue: number;
            totalValueFormatted: string;
        }[];
        pendingApprovals: ({
            order: {
                id: string;
                createdAt: Date;
                totalAmount: import("@prisma/client-runtime-utils").Decimal;
                buyer: {
                    phone: string | null;
                    fullName: string;
                };
                tradeType: import("@prisma/client").$Enums.TradeType;
            };
        } & {
            id: string;
            orderId: string;
            status: import("@prisma/client").$Enums.ApprovalStatus;
            requestedAt: Date;
            adminId: string | null;
            decisionAt: Date | null;
            decisionNotes: string | null;
        })[];
    }>;
    static createIntercityRoute(data: {
        originCityId: string;
        destinationCityId: string;
        originMarketId: string;
        destinationMarketId: string;
        transitDays?: number;
        requiresApproval?: boolean;
        minLimit?: number;
        maxLimit?: number;
        notes?: string;
    }, actorId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.RouteStatus;
        originCityId: string;
        destinationCityId: string;
        originMarketId: string;
        destinationMarketId: string;
        notes: string | null;
        configuration: import("@prisma/client/runtime/client").JsonValue | null;
        requiresApproval: boolean;
        maxTransactionLimit: import("@prisma/client-runtime-utils").Decimal | null;
        minTransactionLimit: import("@prisma/client-runtime-utils").Decimal | null;
        estimatedTransitDays: number | null;
    }>;
    static updateIntercityRoute(routeId: string, data: {
        status?: RouteStatus;
        requiresApproval?: boolean;
        minLimit?: number;
        maxLimit?: number;
        notes?: string;
        estimatedTransitDays?: number;
    }, actorId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.RouteStatus;
        originCityId: string;
        destinationCityId: string;
        originMarketId: string;
        destinationMarketId: string;
        notes: string | null;
        configuration: import("@prisma/client/runtime/client").JsonValue | null;
        requiresApproval: boolean;
        maxTransactionLimit: import("@prisma/client-runtime-utils").Decimal | null;
        minTransactionLimit: import("@prisma/client-runtime-utils").Decimal | null;
        estimatedTransitDays: number | null;
    }>;
    static getPricingRules(): Promise<{
        id: string;
        name: string;
        description: string | null;
        type: import("@prisma/client").$Enums.PricingRuleType;
        scope: import("@prisma/client").$Enums.PricingRuleScope;
        value: number;
        isActive: boolean;
        categoryName: string | null;
        marketName: string | null;
        intercityRouteLabel: string | null;
        effectiveFrom: Date;
        createdAt: Date;
    }[]>;
    static createPricingRule(data: {
        name: string;
        description?: string;
        type: PricingRuleType;
        scope?: PricingRuleScope;
        value: number;
        categoryId?: string;
        marketId?: string;
        intercityRouteId?: string;
    }, actorId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        value: import("@prisma/client-runtime-utils").Decimal;
        intercityRouteId: string | null;
        type: import("@prisma/client").$Enums.PricingRuleType;
        scope: import("@prisma/client").$Enums.PricingRuleScope;
        categoryId: string | null;
        marketId: string | null;
        isActive: boolean;
        effectiveFrom: Date;
        effectiveTo: Date | null;
    }>;
    static updatePricingRule(ruleId: string, data: {
        value?: number;
        isActive?: boolean;
        description?: string;
        name?: string;
    }, actorId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        value: import("@prisma/client-runtime-utils").Decimal;
        intercityRouteId: string | null;
        type: import("@prisma/client").$Enums.PricingRuleType;
        scope: import("@prisma/client").$Enums.PricingRuleScope;
        categoryId: string | null;
        marketId: string | null;
        isActive: boolean;
        effectiveFrom: Date;
        effectiveTo: Date | null;
    }>;
    static getReports(period?: string): Promise<{
        period: string;
        financials: {
            grossVolume: number;
            grossVolumeFormatted: string;
            platformCommission: number;
            platformCommissionFormatted: string;
            deliveryFees: number;
            deliveryFeesFormatted: string;
            farmerPayouts: number;
            farmerPayoutsFormatted: string;
        };
        ordersBreakdown: {
            totalCompleted: number;
            localOrders: number;
            intercityOrders: number;
        };
        userDistribution: {
            role: import("@prisma/client").$Enums.Role;
            count: number;
        }[];
        exportAvailable: boolean;
    }>;
    static getAuditLogs(options: {
        page?: number;
        limit?: number;
        action?: AuditAction;
        entityType?: string;
        search?: string;
    }): Promise<{
        logs: ({
            actor: {
                phone: string | null;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            } | null;
        } & {
            id: string;
            ipAddress: string | null;
            userAgent: string | null;
            action: import("@prisma/client").$Enums.AuditAction;
            entityType: string;
            entityId: string;
            previousValue: import("@prisma/client/runtime/client").JsonValue | null;
            newValue: import("@prisma/client/runtime/client").JsonValue | null;
            reason: string | null;
            occurredAt: Date;
            actorId: string | null;
        })[];
        pagination: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    static getSecurityOverview(): Promise<{
        posture: {
            status: string;
            superadminCount: number;
            adminCount: number;
            activeSessionsCount: number;
            mfaEnforced: boolean;
            rateLimiterActive: boolean;
            csrfProtected: boolean;
        };
        policies: {
            requireFarmerVerification: boolean;
            requireDriverInspection: boolean;
            autoCancelUnpaidOrdersMinutes: number;
            defaultServiceRadiusKm: number;
        };
        limits: {
            localMaxOrderValue: number;
            intercityMaxOrderValue: number;
            adminApprovalThreshold: number;
            dailyCodLimitPerWorker: number;
            maxListingsPerUnverifiedFarmer: number;
        };
        recentSecurityEvents: ({
            actor: {
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            } | null;
        } & {
            id: string;
            ipAddress: string | null;
            userAgent: string | null;
            action: import("@prisma/client").$Enums.AuditAction;
            entityType: string;
            entityId: string;
            previousValue: import("@prisma/client/runtime/client").JsonValue | null;
            newValue: import("@prisma/client/runtime/client").JsonValue | null;
            reason: string | null;
            occurredAt: Date;
            actorId: string | null;
        })[];
    }>;
    static getDatabaseHealth(): Promise<{
        status: string;
        provider: string;
        connectionLatencyMs: number;
        timestamp: string;
        tables: {
            users: number;
            orders: number;
            productListings: number;
            deliveryJobs: number;
            markets: number;
            pricingRules: number;
            auditLogs: number;
        };
        backups: {
            automatedFrequency: string;
            retentionDays: number;
            lastBackupAt: string | null;
            backupStatus: string;
        };
    }>;
    static triggerBackupSnapshot(actorId: string): Promise<{
        success: boolean;
        snapshotId: string;
        status: string;
        timestamp: string;
        recordsCaptured: number;
    }>;
}
//# sourceMappingURL=superadmin.service.d.ts.map
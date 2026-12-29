import { AuditAction, VerificationStatus, ListingStatus, OrderStatus } from '@prisma/client';
export interface DateFilterOptions {
    period?: 'today' | '7d' | '30d' | 'month' | 'all' | undefined;
    startDate?: string | undefined;
    endDate?: string | undefined;
}
export declare class AdminService {
    /**
     * Helper to write an immutable audit log entry
     */
    static logAction(data: {
        actorId?: string | undefined;
        action: AuditAction;
        entityType: string;
        entityId: string;
        previousValue?: any;
        newValue?: any;
        reason?: string | undefined;
        ipAddress?: string | undefined;
        userAgent?: string | undefined;
    }): Promise<void>;
    /**
     * Main Admin Dashboard Overview Metrics
     */
    static getDashboardOverview(filter?: DateFilterOptions): Promise<{
        metrics: {
            totalFarmers: number;
            totalFarmersTrend: string;
            verifiedFarmers: number;
            pendingFarmers: number;
            totalBuyers: number;
            totalBuyersTrend: string;
            totalOrders: number;
            totalOrdersTrend: string;
            totalRevenue: number;
            totalRevenueFormatted: string;
            totalRevenueTrend: string;
            platformCommission: number;
        };
        chartData: {
            day: string | undefined;
            date: string | undefined;
            local: number;
            intercity: number;
        }[];
        topProducts: ({
            id: any;
            name: any;
            soldCount: number;
            image: string | null;
        } | null)[];
        recentOrders: {
            id: string;
            title: any;
            route: any;
            priceFormatted: string;
            status: string;
            rawStatus: import("@prisma/client").$Enums.OrderStatus;
            date: string;
            tradeType: import("@prisma/client").$Enums.TradeType;
            image: string | null;
        }[];
        systemAlerts: {
            id: string;
            type: string;
            message: string;
            time: string;
            link: string;
        }[];
    }>;
    /**
     * Product Management
     */
    static getProducts(query: {
        categoryId?: string;
        status?: ListingStatus;
        search?: string;
        stock?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        items: {
            id: string;
            name: string;
            category: string;
            farmerName: string;
            farmerPhone: string | null;
            pricePerUnit: number;
            unit: string;
            stockQuantity: number;
            status: import("@prisma/client").$Enums.ListingStatus;
            qualityGrade: import("@prisma/client").$Enums.QualityGrade;
            intercityEligible: boolean;
            images: string[];
            createdAt: Date;
        }[];
        meta: {
            page: number;
            limit: number;
            total: number;
            totalPages: number;
        };
    }>;
    static updateProductStatus(productId: string, status: ListingStatus, reason: string, adminId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        categoryId: string;
        status: import("@prisma/client").$Enums.ListingStatus;
        pickupLatitude: number;
        pickupLongitude: number;
        farmerId: string;
        farmerProfileId: string;
        qualityGrade: import("@prisma/client").$Enums.QualityGrade;
        pricePerUnit: import("@prisma/client-runtime-utils").Decimal;
        unit: string;
        stockQuantity: import("@prisma/client-runtime-utils").Decimal;
        minOrderQty: import("@prisma/client-runtime-utils").Decimal;
        maxOrderQty: import("@prisma/client-runtime-utils").Decimal | null;
        harvestDate: Date | null;
        productionDate: Date | null;
        expiryDate: Date | null;
        intercityEligible: boolean;
        minBulkOrderQty: import("@prisma/client-runtime-utils").Decimal | null;
        reservedQuantity: import("@prisma/client-runtime-utils").Decimal;
        cargoVolumePerUnitM3: number | null;
        handlingRequirement: import("@prisma/client").$Enums.CargoHandlingRequirement;
    }>;
    /**
     * Farmers Management
     */
    static getFarmers(query: {
        status?: VerificationStatus;
        search?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        items: {
            id: string;
            userId: string;
            farmerName: string;
            phone: string | null;
            email: string | null;
            farmName: string;
            description: string | null;
            verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
            verificationNote: string | null;
            verificationDocuments: any;
            isOrganic: boolean;
            marketName: string;
            coordinates: {
                latitude: number;
                longitude: number;
            };
            listingsCount: number;
            createdAt: Date;
        }[];
        meta: {
            page: number;
            limit: number;
            total: number;
            totalPages: number;
        };
    }>;
    static verifyFarmer(farmerIdentifier: string, statusInput: any, note: string, adminId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        marketId: string | null;
        woreda: string | null;
        userId: string;
        verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
        verificationNote: string | null;
        verificationDocuments: import("@prisma/client/runtime/client").JsonValue | null;
        farmName: string;
        farmDescription: string | null;
        farmSizeHectares: number | null;
        isOrganic: boolean;
        certifications: string[];
        farmLatitude: number;
        farmLongitude: number;
        region: string | null;
        specialties: string[];
        notificationPreferences: import("@prisma/client/runtime/client").JsonValue | null;
        defaultPayoutConfig: import("@prisma/client/runtime/client").JsonValue | null;
    }>;
    /**
     * Buyers Management
     */
    static getBuyers(query: {
        search?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        items: {
            id: string;
            fullName: string;
            phone: string | null;
            email: string | null;
            isActive: boolean;
            address: string;
            orderCount: number;
            totalSpendFormatted: string;
            createdAt: Date;
        }[];
        meta: {
            page: number;
            limit: number;
            total: number;
            totalPages: number;
        };
    }>;
    static updateBuyerStatus(userId: string, isActive: boolean, reason: string, adminId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        isActive: boolean;
        email: string | null;
        phone: string | null;
        passwordHash: string | null;
        fullName: string;
        role: import("@prisma/client").$Enums.Role;
        isVerified: boolean;
        onboardingStatus: string;
        onboardingDraft: import("@prisma/client/runtime/client").JsonValue | null;
        otpCode: string | null;
        otpExpiresAt: Date | null;
        otpFailedAttempts: number;
        otpLockedUntil: Date | null;
        tokenVersion: number;
    }>;
    /**
     * Delivery Workers Management
     */
    static getWorkers(query: {
        status?: VerificationStatus;
        availability?: string;
        search?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        items: {
            id: string;
            userId: string;
            fullName: string;
            phone: string | null;
            email: string | null;
            vehicleType: import("@prisma/client").$Enums.VehicleType;
            vehiclePlate: string;
            vehicleCapacityKg: number | null;
            availability: import("@prisma/client").$Enums.WorkerAvailability;
            verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
            verificationNote: any;
            verificationDocuments: any;
            activeJobCount: number;
            lastLocation: {
                latitude: number;
                longitude: number;
                accuracy: number | null;
                lastLocationAt: Date | null;
                locationAgeSeconds: number | null;
                isLocationRecent: boolean;
                stalenessStatus: string;
            } | null;
            createdAt: Date;
        }[];
        meta: {
            page: number;
            limit: number;
            total: number;
            totalPages: number;
        };
    }>;
    static verifyWorker(workerIdentifier: string, statusInput: any, reason: string, adminId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        vehiclePlate: string | null;
        userId: string;
        vehicleType: import("@prisma/client").$Enums.VehicleType;
        vehicleCapacityKg: number | null;
        usableCargoVolumeM3: number | null;
        hasRefrigeration: boolean;
        operatingCities: string[];
        availability: import("@prisma/client").$Enums.WorkerAvailability;
        verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
        verificationNote: string | null;
        verificationDocuments: import("@prisma/client/runtime/client").JsonValue | null;
        lastLatitude: number | null;
        lastLongitude: number | null;
        lastAccuracy: number | null;
        lastLocationAt: Date | null;
        locationConsentGranted: boolean;
        locationConsentAt: Date | null;
        deliveryZoneId: string | null;
        activeJobCount: number;
    }>;
    /**
     * Orders Management
     */
    static getOrders(query: {
        tradeType?: string;
        status?: OrderStatus;
        search?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        items: {
            id: string;
            isParentOrder: boolean;
            parentOrderId: string | null;
            childOrdersCount: number;
            buyerName: string;
            buyerPhone: string | null;
            tradeType: import("@prisma/client").$Enums.TradeType;
            status: import("@prisma/client").$Enums.OrderStatus;
            deliveryAddress: string;
            itemCount: number;
            itemSummary: string;
            totalAmount: number;
            productSubtotal: number;
            deliveryFee: number;
            platformCommission: number;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            assignedWorker: string | null;
            deliveryStatus: import("@prisma/client").$Enums.DeliveryStatus;
            createdAt: Date;
        }[];
        meta: {
            page: number;
            limit: number;
            total: number;
            totalPages: number;
        };
    }>;
    static getOrderById(orderId: string): Promise<{
        items: {
            id: string;
            createdAt: Date;
            orderId: string;
            listingId: string;
            listingSnapshot: import("@prisma/client/runtime/client").JsonValue;
            quantity: import("@prisma/client-runtime-utils").Decimal;
            agreedUnitPrice: import("@prisma/client-runtime-utils").Decimal;
            subtotal: import("@prisma/client-runtime-utils").Decimal;
        }[];
        deliveryJob: ({
            worker: {
                id: string;
                phone: string | null;
                fullName: string;
            } | null;
            events: {
                id: string;
                latitude: number | null;
                longitude: number | null;
                status: import("@prisma/client").$Enums.DeliveryStatus;
                notes: string | null;
                occurredAt: Date;
                jobId: string;
                imageUrl: string | null;
            }[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            orderId: string;
            assignedWorker: string | null;
            status: import("@prisma/client").$Enums.DeliveryStatus;
            pickupAddress: string | null;
            pickupLatitude: number;
            pickupLongitude: number;
            dropoffAddress: string | null;
            dropoffLatitude: number;
            dropoffLongitude: number;
            requiredVehicleType: import("@prisma/client").$Enums.VehicleType | null;
            requiredCapacityKg: number | null;
            broadcastRadiusKm: number;
            offerExpirySeconds: number;
            acceptedAt: Date | null;
            pickedUpAt: Date | null;
            deliveredAt: Date | null;
            failedAt: Date | null;
            proofOfDeliveryUrl: string | null;
            proofOfDeliveryPublicId: string | null;
            cashCollected: import("@prisma/client-runtime-utils").Decimal | null;
        }) | null;
        buyer: {
            id: string;
            email: string | null;
            phone: string | null;
            fullName: string;
        };
        payment: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            orderId: string;
            status: import("@prisma/client").$Enums.PaymentStatus;
            idempotencyKey: string | null;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            amount: import("@prisma/client-runtime-utils").Decimal;
            gatewayReference: string | null;
            gatewayResponse: import("@prisma/client/runtime/client").JsonValue | null;
            paidAt: Date | null;
            refundedAt: Date | null;
            refundAmount: import("@prisma/client-runtime-utils").Decimal | null;
            refundReason: string | null;
        } | null;
        adminApproval: ({
            admin: {
                fullName: string;
            } | null;
        } & {
            id: string;
            orderId: string;
            status: import("@prisma/client").$Enums.ApprovalStatus;
            requestedAt: Date;
            adminId: string | null;
            decisionAt: Date | null;
            decisionNotes: string | null;
        }) | null;
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        fulfillmentType: import("@prisma/client").$Enums.FulfillmentType;
        intercityRouteId: string | null;
        productSubtotal: import("@prisma/client-runtime-utils").Decimal;
        deliveryFee: import("@prisma/client-runtime-utils").Decimal;
        platformCommission: import("@prisma/client-runtime-utils").Decimal;
        taxAmount: import("@prisma/client-runtime-utils").Decimal;
        discountAmount: import("@prisma/client-runtime-utils").Decimal;
        totalAmount: import("@prisma/client-runtime-utils").Decimal;
        status: import("@prisma/client").$Enums.OrderStatus;
        buyerId: string;
        farmerId: string | null;
        parentOrderId: string | null;
        isParentOrder: boolean;
        tradeType: import("@prisma/client").$Enums.TradeType;
        deliveryAddress: string;
        deliveryLatitude: number;
        deliveryLongitude: number;
        idempotencyKey: string | null;
        paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
        paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
        buyerNotes: string | null;
        transportFee: import("@prisma/client-runtime-utils").Decimal;
        loadingFee: import("@prisma/client-runtime-utils").Decimal;
        logisticsCommission: import("@prisma/client-runtime-utils").Decimal;
        deliveryOtp: string | null;
        deliveryOtpExpiresAt: Date | null;
        deliveryOtpAttempts: number;
        reservationExpiresAt: Date | null;
        cancellationReason: string | null;
        confirmedAt: Date | null;
        cancelledAt: Date | null;
    }>;
    /**
     * Transactional Admin Refund Workflow (`POST /api/admin/orders/:id/refund`).
     * Atomically updates Payment, Order, TransportSettlement, reserved stock (if pre-commit),
     * and optional open Dispute state while notifying buyer and affected farmers.
     */
    static refundOrder(orderId: string, adminId: string, params: {
        amount?: number;
        reason: string;
        disputeId?: string;
    }): Promise<{
        order: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            fulfillmentType: import("@prisma/client").$Enums.FulfillmentType;
            intercityRouteId: string | null;
            productSubtotal: import("@prisma/client-runtime-utils").Decimal;
            deliveryFee: import("@prisma/client-runtime-utils").Decimal;
            platformCommission: import("@prisma/client-runtime-utils").Decimal;
            taxAmount: import("@prisma/client-runtime-utils").Decimal;
            discountAmount: import("@prisma/client-runtime-utils").Decimal;
            totalAmount: import("@prisma/client-runtime-utils").Decimal;
            status: import("@prisma/client").$Enums.OrderStatus;
            buyerId: string;
            farmerId: string | null;
            parentOrderId: string | null;
            isParentOrder: boolean;
            tradeType: import("@prisma/client").$Enums.TradeType;
            deliveryAddress: string;
            deliveryLatitude: number;
            deliveryLongitude: number;
            idempotencyKey: string | null;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            buyerNotes: string | null;
            transportFee: import("@prisma/client-runtime-utils").Decimal;
            loadingFee: import("@prisma/client-runtime-utils").Decimal;
            logisticsCommission: import("@prisma/client-runtime-utils").Decimal;
            deliveryOtp: string | null;
            deliveryOtpExpiresAt: Date | null;
            deliveryOtpAttempts: number;
            reservationExpiresAt: Date | null;
            cancellationReason: string | null;
            confirmedAt: Date | null;
            cancelledAt: Date | null;
        };
        payment: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            orderId: string;
            status: import("@prisma/client").$Enums.PaymentStatus;
            idempotencyKey: string | null;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            amount: import("@prisma/client-runtime-utils").Decimal;
            gatewayReference: string | null;
            gatewayResponse: import("@prisma/client/runtime/client").JsonValue | null;
            paidAt: Date | null;
            refundedAt: Date | null;
            refundAmount: import("@prisma/client-runtime-utils").Decimal | null;
            refundReason: string | null;
        };
    }>;
    static updateOrderStatus(orderId: string, status: OrderStatus, reason: string, adminId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        fulfillmentType: import("@prisma/client").$Enums.FulfillmentType;
        intercityRouteId: string | null;
        productSubtotal: import("@prisma/client-runtime-utils").Decimal;
        deliveryFee: import("@prisma/client-runtime-utils").Decimal;
        platformCommission: import("@prisma/client-runtime-utils").Decimal;
        taxAmount: import("@prisma/client-runtime-utils").Decimal;
        discountAmount: import("@prisma/client-runtime-utils").Decimal;
        totalAmount: import("@prisma/client-runtime-utils").Decimal;
        status: import("@prisma/client").$Enums.OrderStatus;
        buyerId: string;
        farmerId: string | null;
        parentOrderId: string | null;
        isParentOrder: boolean;
        tradeType: import("@prisma/client").$Enums.TradeType;
        deliveryAddress: string;
        deliveryLatitude: number;
        deliveryLongitude: number;
        idempotencyKey: string | null;
        paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
        paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
        buyerNotes: string | null;
        transportFee: import("@prisma/client-runtime-utils").Decimal;
        loadingFee: import("@prisma/client-runtime-utils").Decimal;
        logisticsCommission: import("@prisma/client-runtime-utils").Decimal;
        deliveryOtp: string | null;
        deliveryOtpExpiresAt: Date | null;
        deliveryOtpAttempts: number;
        reservationExpiresAt: Date | null;
        cancellationReason: string | null;
        confirmedAt: Date | null;
        cancelledAt: Date | null;
    }>;
    /**
     * Intercity Trade & Approvals
     */
    static getIntercityRoutes(): Promise<{
        id: string;
        origin: string;
        destination: string;
        status: import("@prisma/client").$Enums.RouteStatus;
        requiresApproval: boolean;
        minTransactionLimit: number;
        maxTransactionLimit: number | null;
        estimatedTransitDays: number | null;
        createdAt: Date;
    }[]>;
    static getIntercityApprovals(): Promise<{
        id: string;
        orderId: string;
        buyerName: string;
        productSummary: string;
        originCity: string;
        destinationCity: string;
        totalAmountFormatted: string;
        status: import("@prisma/client").$Enums.ApprovalStatus;
        requestedAt: Date;
        decisionAt: Date | null;
        decisionNotes: string | null;
        reviewedBy: string | null;
    }[]>;
    static decideIntercityApproval(approvalId: string, decision: 'APPROVED' | 'REJECTED', notes: string, adminId: string): Promise<{
        id: string;
        orderId: string;
        status: import("@prisma/client").$Enums.ApprovalStatus;
        requestedAt: Date;
        adminId: string | null;
        decisionAt: Date | null;
        decisionNotes: string | null;
    }>;
    /**
     * Markets & Geographic Regions
     */
    static getMarketsAndCities(): Promise<{
        cities: {
            id: string;
            name: string;
            regionName: string | null;
            coordinates: {
                latitude: number;
                longitude: number;
            };
            marketsCount: number;
            isActive: boolean;
        }[];
        markets: {
            id: string;
            name: string;
            cityName: string;
            serviceRadiusKm: number;
            coordinates: {
                latitude: number;
                longitude: number;
            };
            isActive: boolean;
        }[];
    }>;
    /**
     * Transactions, Financial Ledger, Farmer Withdrawals & COD Reconciliation
     */
    static getTransactions(query?: {
        page?: number;
        limit?: number;
        withdrawalStatus?: string;
    }): Promise<{
        transactions: {
            id: string;
            orderId: string;
            buyerName: string;
            amount: number;
            amountFormatted: string;
            refundAmount: number;
            commission: number;
            deliveryFee: number;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            date: Date;
        }[];
        reconciliations: {
            id: string;
            workerName: string;
            workerPhone: string | null;
            amountFormatted: string;
            status: import("@prisma/client").$Enums.ReconciliationStatus;
            submittedAt: Date | null;
            notes: string | null;
        }[];
        withdrawals: {
            id: string;
            reference: string;
            farmerId: string;
            farmerName: string;
            farmerPhone: string | null;
            farmName: string | null;
            amount: number;
            amountFormatted: string;
            destination: string;
            payoutMethod: string;
            accountNumber: string | null;
            status: import("@prisma/client").$Enums.FarmerWithdrawalStatus;
            externalTransferRef: string | null;
            rejectionReason: string | null;
            notes: string | null;
            reviewedBy: string | null;
            requestedAt: Date;
            reviewedAt: Date | null;
            processedAt: Date | null;
        }[];
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    static getFarmerWithdrawals(query?: {
        page?: number;
        limit?: number;
        status?: string;
        search?: string;
    }): Promise<{
        withdrawals: {
            id: string;
            reference: string;
            farmerId: string;
            farmerName: string;
            farmerPhone: string | null;
            farmName: string | null;
            amount: number;
            amountFormatted: string;
            destination: string;
            payoutMethod: string;
            accountNumber: string | null;
            status: import("@prisma/client").$Enums.FarmerWithdrawalStatus;
            externalTransferRef: string | null;
            rejectionReason: string | null;
            notes: string | null;
            reviewedBy: string | null;
            requestedAt: Date;
            reviewedAt: Date | null;
            processedAt: Date | null;
        }[];
        summary: {
            pendingCount: number;
            pendingAmount: number;
            completedCount: number;
            completedAmount: number;
            rejectedCount: number;
        };
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    static getPaymentTransactions(query?: {
        page?: number;
        limit?: number;
        status?: string;
        method?: string;
        search?: string;
    }): Promise<{
        items: {
            id: string;
            orderId: string;
            buyerName: string;
            buyerPhone: string | null;
            amount: number;
            amountFormatted: string;
            refundAmount: number;
            commission: number;
            deliveryFee: number;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            date: Date;
        }[];
        summary: {
            completedCount: number;
            grossVolume: number;
            platformCommission: number;
            pendingCount: number;
            totalRefunded: number;
        };
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    static getCashReconciliations(query?: {
        page?: number;
        limit?: number;
        status?: string;
        search?: string;
    }): Promise<{
        items: {
            id: string;
            workerName: string;
            workerPhone: string | null;
            amount: number;
            amountFormatted: string;
            status: import("@prisma/client").$Enums.ReconciliationStatus;
            submittedAt: Date | null;
            reviewedAt: Date | null;
            notes: string | null;
        }[];
        summary: {
            pendingCount: number;
            pendingAmount: number;
            approvedCount: number;
            approvedAmount: number;
            rejectedCount: number;
        };
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    static decideFarmerWithdrawal(withdrawalId: string, decision: 'APPROVE' | 'REJECT', params: {
        externalTransferRef?: string;
        notes?: string;
        adminId: string;
    }): Promise<{
        id: string;
        reference: string;
        farmerId: string;
        farmerName: string;
        farmerPhone: string | null;
        amount: number;
        destination: string;
        payoutMethod: string | null;
        accountNumber: string | null;
        status: import("@prisma/client").$Enums.FarmerWithdrawalStatus;
        externalTransferRef: string | null;
        rejectionReason: string | null;
        notes: string | null;
        reviewedBy: string | null;
        requestedAt: Date;
        reviewedAt: Date | null;
        processedAt: Date | null;
    }>;
    static decideCashReconciliation(reconciliationId: string, decision: 'APPROVED' | 'REJECTED', notes: string, adminId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        status: import("@prisma/client").$Enums.ReconciliationStatus;
        notes: string | null;
        workerId: string;
        jobId: string | null;
        amount: import("@prisma/client-runtime-utils").Decimal;
        submittedAt: Date | null;
        reviewedAt: Date | null;
        reviewedBy: string | null;
    }>;
    /**
     * Reports & Analytics
     */
    static getReports(period?: 'today' | '7d' | '30d' | 'month' | 'all'): Promise<{
        period: "today" | "month" | "7d" | "30d" | "all";
        summary: {
            totalOrders: number;
            grossVolume: number;
            grossVolumeFormatted: string;
            platformCommission: number;
            platformCommissionFormatted: string;
            deliveryFees: number;
            localOrders: number;
            intercityOrders: number;
            registeredBuyers: number;
        };
        farmerStatusCounts: (import("@prisma/client").Prisma.PickEnumerable<import("@prisma/client").Prisma.FarmerProfileGroupByOutputType, "verificationStatus"[]> & {
            _count: number;
        })[];
        paymentMethodBreakdown: Record<string, number>;
    }>;
    /**
     * Platform Settings & Pricing Rules
     */
    static getSettings(): Promise<{
        pricingRules: {
            id: string;
            name: string;
            description: string | null;
            type: import("@prisma/client").$Enums.PricingRuleType;
            scope: import("@prisma/client").$Enums.PricingRuleScope;
            value: number;
            isActive: boolean;
        }[];
        platform: {
            name: string;
            tagline: string;
            currency: string;
            supportedLanguages: string[];
            supportContact: string;
        };
    }>;
    static updatePricingRule(ruleId: string, value: number, isActive: boolean, adminId: string): Promise<{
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
    /**
     * Audit Logs
     */
    static getAuditLogs(query: {
        page?: number;
        limit?: number;
        entityType?: string;
        search?: string;
    }): Promise<{
        items: {
            id: string;
            actorName: string;
            actorRole: string;
            action: import("@prisma/client").$Enums.AuditAction;
            entityType: string;
            entityId: string;
            reason: string | null;
            occurredAt: Date;
            previousValue: import("@prisma/client/runtime/client").JsonValue;
            newValue: import("@prisma/client/runtime/client").JsonValue;
        }[];
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    /**
     * Support Ticket Triage & Resolution Queue
     */
    static getSupportTickets(query?: {
        status?: string;
        category?: string;
        search?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        items: ({
            order: {
                id: string;
                totalAmount: import("@prisma/client-runtime-utils").Decimal;
                status: import("@prisma/client").$Enums.OrderStatus;
            } | null;
            buyer: {
                id: string;
                email: string | null;
                phone: string | null;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            };
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            category: string;
            orderId: string | null;
            status: import("@prisma/client").$Enums.SupportTicketStatus;
            buyerId: string;
            message: string;
            subject: string;
            reply: string | null;
        })[];
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    static updateSupportTicket(ticketId: string, data: {
        status?: string;
        reply?: string;
    }, adminId: string): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        category: string;
        orderId: string | null;
        status: import("@prisma/client").$Enums.SupportTicketStatus;
        buyerId: string;
        message: string;
        subject: string;
        reply: string | null;
    }>;
}
//# sourceMappingURL=admin.service.d.ts.map
/** Haversine formula: calculate straight-line distance in km between two lat/lng coordinates */
export declare function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number;
/**
 * Formats an exact kilometer measurement as an approximate range between two bounds
 * so public product and farmer discovery communicates proximity without exposing exact GPS locations.
 */
export declare function formatDistanceRangeKm(distanceKm: number): string;
export interface BuyerAddressInput {
    label: string;
    streetAddress: string;
    city: string;
    subcity?: string | undefined;
    latitude: number;
    longitude: number;
    isDefault?: boolean | undefined;
    deliveryNotes?: string | undefined;
}
export interface BuyerContext {
    userId: string;
    role: string;
}
/** 1. Get Buyer Dashboard Overview */
export declare function getBuyerDashboardOverview(ctx: BuyerContext, userLat?: number, userLng?: number): Promise<{
    metrics: {
        totalOrders: number;
        totalOrdersChange: null;
        ongoingDeliveries: number;
        ongoingStatus: string;
        savedFarmers: number;
        savedFarmersStatus: string;
        totalSpent: string;
        totalSpentNumeric: number;
        totalSpentChange: null;
    };
    nearbyFarmers: {
        id: string;
        profileId: string;
        name: string;
        farmName: string;
        isVerified: boolean;
        locationName: string;
        distanceKm: number;
        distanceDisplay: string;
        distanceRangeDisplay: string;
        locationSubtitle: string;
        rating: number;
        averageRating: number | null;
        reviewsCount: number;
        productsList: string[];
        productThumbnails: {
            id: string;
            name: string;
            imageUrl: string | null;
        }[];
        activeProductsCount: number;
        productsSummary: string;
        minPrice: number;
        maxPrice: number;
        priceRangeDisplay: string;
        isSaved: boolean;
        avatarUrl: string | null;
    }[];
    popularCategories: {
        id: string;
        name: string;
        slug: string;
        description: string | null;
        count: string;
        itemCount: number;
        image: string | null;
    }[];
    recentOrders: {
        id: string;
        orderNumber: string;
        status: import("@prisma/client").$Enums.OrderStatus;
        deliveryAddress: string;
        totalAmount: number;
        createdAt: Date;
        items: {
            id: string;
            listingId: string;
            productName: any;
            quantity: number;
            agreedUnitPrice: number;
            subtotal: number;
            imageUrl: any;
        }[];
    }[];
    unreadNotificationsCount: number;
    buyerProfile: {
        fullName: string;
        role: import("@prisma/client").$Enums.Role;
        avatarUrl: string | null;
        preferredLanguage: string;
        orderSmsUpdates: boolean;
        greeting: string;
        subtitle: string;
    };
}>;
/** 2. Core Business Rule: Nearest Eligible Farmer First (PostGIS ST_DWithin + ST_Distance) */
export declare function getNearbyFarmers(userLat: number, userLng: number, maxRadiusKm?: number, buyerId?: string): Promise<{
    id: string;
    profileId: string;
    name: string;
    farmName: string;
    isVerified: boolean;
    locationName: string;
    distanceKm: number;
    distanceDisplay: string;
    distanceRangeDisplay: string;
    locationSubtitle: string;
    rating: number;
    averageRating: number | null;
    reviewsCount: number;
    productsList: string[];
    productThumbnails: {
        id: string;
        name: string;
        imageUrl: string | null;
    }[];
    activeProductsCount: number;
    productsSummary: string;
    minPrice: number;
    maxPrice: number;
    priceRangeDisplay: string;
    isSaved: boolean;
    avatarUrl: string | null;
}[]>;
export declare function countSearchProducts(options: {
    search?: string;
    category?: string;
    minPrice?: number;
    maxPrice?: number;
}): Promise<number>;
export declare function searchProducts(options: {
    search?: string;
    category?: string;
    sortBy?: 'distance' | 'price_asc' | 'price_desc' | 'rating';
    userLat?: number;
    userLng?: number;
    minPrice?: number;
    maxPrice?: number;
    page?: number;
    limit?: number;
}): Promise<{
    id: any;
    name: any;
    cropName: any;
    farmerId: any;
    farmerName: any;
    farmName: any;
    categoryId: any;
    categoryName: any;
    categorySlug: any;
    description: any;
    pricePerUnit: number;
    price: number;
    unit: any;
    stockQuantity: number;
    reservedQuantity: number;
    availableStock: number;
    minOrderQty: number;
    minBulkOrderQty: number | null;
    cargoVolumePerUnitM3: any;
    handlingRequirement: any;
    originCity: string;
    qualityGrade: any;
    harvestDate: any;
    farmerVerified: boolean;
    distanceKm: number;
    distanceDisplay: string;
    distanceRangeDisplay: string;
    locationRangeDisplay: string;
    rating: number;
    averageRating: number | null;
    reviewsCount: number;
    imageUrl: string | null;
    images: {
        url: string;
        isPrimary: boolean;
    }[];
    intercityEligible: any;
    status: any;
}[]>;
/** 3b. Single Product Details */
export declare function getProductDetails(productId: string, userLat?: number, userLng?: number): Promise<{
    id: string;
    name: string;
    cropName: string;
    farmerId: string;
    farmerName: string;
    farmName: string;
    farmer: {
        id: string;
        name: string;
        farmName: string;
    };
    categoryId: string;
    categoryName: string;
    categorySlug: string | null;
    description: string;
    pricePerUnit: number;
    price: number;
    unit: string;
    stockQuantity: number;
    reservedQuantity: number;
    availableStock: number;
    minOrderQty: number;
    minBulkOrderQty: number | null;
    cargoVolumePerUnitM3: number;
    handlingRequirement: import("@prisma/client").$Enums.CargoHandlingRequirement;
    qualityGrade: import("@prisma/client").$Enums.QualityGrade;
    harvestDate: string | null;
    farmerVerified: boolean;
    originCity: string;
    distanceKm: number;
    distanceDisplay: string;
    distanceRangeDisplay: string;
    locationRangeDisplay: string;
    rating: number;
    averageRating: number | null;
    reviewsCount: number;
    imageUrl: string | null;
    images: {
        url: string;
        isPrimary: boolean;
    }[];
    intercityEligible: boolean;
    status: import("@prisma/client").$Enums.ListingStatus;
    otherProductsFromFarmer: {
        id: string;
        name: string;
        pricePerUnit: number;
        unit: string;
        imageUrl: string | null;
        categoryName: string;
    }[];
} | null>;
/** 3c. Public Farmer Profile with Listings */
export declare function getFarmerProfile(farmerId: string, userLat?: number, userLng?: number, buyerId?: string): Promise<{
    id: string;
    name: string;
    farmName: string;
    bio: string;
    locationName: string;
    region: string | null;
    woreda: string | null;
    specialties: string[];
    isVerified: boolean;
    verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
    distanceKm: number;
    distanceDisplay: string;
    distanceRangeDisplay: string;
    rating: number;
    averageRating: number | null;
    reviewsCount: number;
    ratingDistribution: import("./rating.service.js").RatingDistribution;
    isSaved: boolean;
    avatarUrl: string | null;
    activeProductsCount: number;
    products: {
        id: string;
        name: string;
        pricePerUnit: number;
        unit: string;
        stockQuantity: number;
        availableStock: number;
        minOrderQty: number;
        qualityGrade: import("@prisma/client").$Enums.QualityGrade;
        harvestDate: string | null;
        description: string;
        intercityEligible: boolean;
        originCity: string;
        farmerVerified: boolean;
        imageUrl: string | null;
        categoryName: string;
        distanceKm: number;
        distanceDisplay: string;
        distanceRangeDisplay: string;
    }[];
} | null>;
/** 3d. Public Categories */
export declare function getCategories(): Promise<{
    id: string;
    name: string;
    slug: string;
    description: string | null;
    count: string;
    itemCount: number;
    image: string | null;
}[]>;
/** 4. Checkout Calculation & Verification (Farmer-Controlled Pricing & Intercity Freight) */
export declare function calculateCheckout(items: {
    listingId: string;
    quantity: number;
}[], deliveryAddressId?: string, destinationInfo?: {
    destinationCity?: string | undefined;
    destinationLat?: number | undefined;
    destinationLng?: number | undefined;
}, buyerId?: string): Promise<{
    items: any[];
    productSubtotal: number;
    deliveryFee: number;
    transportFee: number;
    loadingFee: number;
    logisticsCommission: number;
    platformCommission: number;
    taxAmount: number;
    discountAmount: number;
    totalAmount: number;
    commissionRatePct: number;
    appliedRuleIds: string[];
    fulfillmentType: "LOCAL_DELIVERY" | "INTERCITY_BULK" | "UNFULFILLABLE";
    isFulfillable: boolean;
    unfulfillableReason: string | undefined;
    suggestedAction: string | undefined;
    requiresAdminApproval: boolean;
    intercityRouteId: string | undefined;
    originCity: string;
    destinationCity: string;
    transportBreakdown: any;
    currency: string;
}>;
/** 5. Create Order with Immutable Snapshots, Reservation Locking, & Idempotency */
export declare function createBuyerOrder(ctx: BuyerContext, data: {
    items: {
        listingId: string;
        quantity: number;
    }[];
    deliveryAddress: string;
    deliveryLatitude: number;
    deliveryLongitude: number;
    paymentMethod: string;
    idempotencyKey?: string;
    buyerNotes?: string;
    deliveryAddressId?: string;
    destinationCity?: string;
    quotationToken?: string;
}): Promise<{
    order: {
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
        deliveryJob: {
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
        } | null;
        childOrders: ({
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
            deliveryJob: {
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
            } | null;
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
        })[];
        adminApproval: {
            id: string;
            orderId: string;
            status: import("@prisma/client").$Enums.ApprovalStatus;
            requestedAt: Date;
            adminId: string | null;
            decisionAt: Date | null;
            decisionNotes: string | null;
        } | null;
        quotationSnapshot: {
            expiresAt: Date;
            id: string;
            createdAt: Date;
            productSubtotal: import("@prisma/client-runtime-utils").Decimal;
            orderId: string;
            totalTransportCost: import("@prisma/client-runtime-utils").Decimal;
            handlingRequirement: import("@prisma/client").$Enums.CargoHandlingRequirement;
            cargoWeightKg: number;
            cargoVolumeM3: number;
            originCity: string;
            destinationCity: string;
            distanceKm: number;
            rateVersionId: string | null;
            originLat: number | null;
            originLng: number | null;
            destinationLat: number | null;
            destinationLng: number | null;
            vehicleCategory: import("@prisma/client").$Enums.VehicleCategory;
            baseFee: import("@prisma/client-runtime-utils").Decimal;
            distanceCharge: import("@prisma/client-runtime-utils").Decimal;
            weightCharge: import("@prisma/client-runtime-utils").Decimal;
            volumeCharge: import("@prisma/client-runtime-utils").Decimal;
            multiStopSurcharge: import("@prisma/client-runtime-utils").Decimal;
            handlingSurcharge: import("@prisma/client-runtime-utils").Decimal;
            commissionAmount: import("@prisma/client-runtime-utils").Decimal;
            finalPayableAmount: import("@prisma/client-runtime-utils").Decimal;
            breakdown: import("@prisma/client/runtime/client").JsonValue | null;
            pricingPolicyVersion: string;
        } | null;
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
    };
    duplicatePrevented: boolean;
} | {
    order: {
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
        childOrders: ({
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
            farmer: {
                id: string;
                fullName: string;
                farmerProfile: {
                    farmName: string;
                } | null;
            } | null;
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
        })[];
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
        adminApproval: {
            id: string;
            orderId: string;
            status: import("@prisma/client").$Enums.ApprovalStatus;
            requestedAt: Date;
            adminId: string | null;
            decisionAt: Date | null;
            decisionNotes: string | null;
        } | null;
        quotationSnapshot: {
            expiresAt: Date;
            id: string;
            createdAt: Date;
            productSubtotal: import("@prisma/client-runtime-utils").Decimal;
            orderId: string;
            totalTransportCost: import("@prisma/client-runtime-utils").Decimal;
            handlingRequirement: import("@prisma/client").$Enums.CargoHandlingRequirement;
            cargoWeightKg: number;
            cargoVolumeM3: number;
            originCity: string;
            destinationCity: string;
            distanceKm: number;
            rateVersionId: string | null;
            originLat: number | null;
            originLng: number | null;
            destinationLat: number | null;
            destinationLng: number | null;
            vehicleCategory: import("@prisma/client").$Enums.VehicleCategory;
            baseFee: import("@prisma/client-runtime-utils").Decimal;
            distanceCharge: import("@prisma/client-runtime-utils").Decimal;
            weightCharge: import("@prisma/client-runtime-utils").Decimal;
            volumeCharge: import("@prisma/client-runtime-utils").Decimal;
            multiStopSurcharge: import("@prisma/client-runtime-utils").Decimal;
            handlingSurcharge: import("@prisma/client-runtime-utils").Decimal;
            commissionAmount: import("@prisma/client-runtime-utils").Decimal;
            finalPayableAmount: import("@prisma/client-runtime-utils").Decimal;
            breakdown: import("@prisma/client/runtime/client").JsonValue | null;
            pricingPolicyVersion: string;
        } | null;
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
    };
    duplicatePrevented: boolean;
}>;
/** 5b. Get Buyer Orders (PostgreSQL only, returns top-level orders with nested per-farmer childOrders) */
export declare function countBuyerOrders(ctx: BuyerContext, options?: {
    status?: string | undefined;
}): Promise<number>;
export declare function getBuyerOrders(ctx: BuyerContext, options?: {
    status?: string | undefined;
    page?: number;
    limit?: number;
}): Promise<{
    id: any;
    buyerId: any;
    parentOrderId: any;
    isParentOrder: boolean;
    farmerId: any;
    orderNumber: string;
    status: any;
    deliveryAddress: any;
    deliveryLatitude: any;
    deliveryLongitude: any;
    productSubtotal: number;
    deliveryFee: number;
    platformCommission: number;
    taxAmount: number;
    discountAmount: number;
    totalAmount: number;
    paymentMethod: any;
    paymentStatus: any;
    fulfillmentType: any;
    transportFee: number;
    loadingFee: number;
    deliveryOtp: any;
    deliveryOtpExpiresAt: any;
    createdAt: any;
    updatedAt: any;
    items: any;
    childOrders: any;
    deliveryJob: {
        id: any;
        status: any;
        workerId: any;
        assignedWorkerName: any;
        workerPhone: any;
        vehicleType: any;
        pickupAddress: any;
        dropoffAddress: any;
        estimatedDeliveryTime: string;
    } | null;
}[]>;
/** 5c. Get Buyer Single Order Details (supports standalone, parent, or child order ID) */
export declare function getBuyerOrderDetails(orderId: string, ctx: BuyerContext): Promise<{
    id: any;
    buyerId: any;
    parentOrderId: any;
    isParentOrder: boolean;
    farmerId: any;
    orderNumber: string;
    status: any;
    deliveryAddress: any;
    deliveryLatitude: any;
    deliveryLongitude: any;
    productSubtotal: number;
    deliveryFee: number;
    platformCommission: number;
    taxAmount: number;
    discountAmount: number;
    totalAmount: number;
    paymentMethod: any;
    paymentStatus: any;
    fulfillmentType: any;
    transportFee: number;
    loadingFee: number;
    deliveryOtp: any;
    deliveryOtpExpiresAt: any;
    createdAt: any;
    updatedAt: any;
    items: any;
    childOrders: any;
    deliveryJob: {
        id: any;
        status: any;
        workerId: any;
        assignedWorkerName: any;
        workerPhone: any;
        vehicleType: any;
        pickupAddress: any;
        dropoffAddress: any;
        estimatedDeliveryTime: string;
    } | null;
} | null>;
/** 6. Cancel Order (supports standalone, individual child order, or multi-farmer parent order) */
export declare function cancelBuyerOrder(ctx: BuyerContext, orderId: string, reason?: string): Promise<{
    success: boolean;
    orderId: string;
    order: {
        id: string;
        status: "CANCELLED";
        cancellationReason: string;
    };
}>;
/** 7. Address Management with Active Order Deletion Protection */
export declare function getBuyerAddresses(ctx: BuyerContext): Promise<{
    id: string;
    createdAt: Date;
    updatedAt: Date;
    city: string;
    latitude: number;
    longitude: number;
    buyerId: string;
    label: string;
    streetAddress: string;
    subcity: string | null;
    isDefault: boolean;
    deliveryNotes: string | null;
}[]>;
export declare function createBuyerAddress(ctx: BuyerContext, data: {
    label: string;
    streetAddress: string;
    city: string;
    subcity?: string;
    latitude: number;
    longitude: number;
    isDefault?: boolean;
    deliveryNotes?: string;
}): Promise<{
    id: string;
    createdAt: Date;
    updatedAt: Date;
    city: string;
    latitude: number;
    longitude: number;
    buyerId: string;
    label: string;
    streetAddress: string;
    subcity: string | null;
    isDefault: boolean;
    deliveryNotes: string | null;
}>;
export declare function updateBuyerAddress(ctx: BuyerContext, addressId: string, data: Partial<BuyerAddressInput>): Promise<{
    id: string;
    createdAt: Date;
    updatedAt: Date;
    city: string;
    latitude: number;
    longitude: number;
    buyerId: string;
    label: string;
    streetAddress: string;
    subcity: string | null;
    isDefault: boolean;
    deliveryNotes: string | null;
}>;
export declare function deleteBuyerAddress(ctx: BuyerContext, addressId: string): Promise<{
    success: boolean;
}>;
/** 8. Saved Farmers Toggle & List */
export declare function toggleSavedFarmer(ctx: BuyerContext, farmerId: string): Promise<{
    farmerId: string;
    isSaved: boolean;
    count: number;
}>;
export declare function getSavedFarmers(ctx: BuyerContext, userLat?: number, userLng?: number): Promise<{
    id: string;
    name: string;
    farmName: string;
    locationName: string;
    distanceKm: number;
    distanceDisplay: string;
    rating: number;
    reviewsCount: number;
    productsList: string[];
    productsSummary: string;
    priceRangeDisplay: string;
    isSaved: boolean;
    avatarUrl: string | null;
}[]>;
/** 9. Product Favorites Toggle & List */
export declare function toggleProductFavorite(ctx: BuyerContext, listingId: string): Promise<{
    listingId: string;
    isFavorite: boolean;
    count: number;
}>;
export declare function getProductFavorites(ctx: BuyerContext, userLat?: number, userLng?: number): Promise<{
    id: string;
    name: string;
    pricePerUnit: number;
    unit: string;
    stockQuantity: number;
    imageUrl: string | null;
    categoryName: string;
    farmerName: string;
    farmName: string;
    distanceKm: number;
    distanceDisplay: string;
    isFavorite: boolean;
}[]>;
/** 10. Notifications & Support */
export declare function getBuyerNotifications(ctx: BuyerContext): Promise<{
    id: string;
    createdAt: Date;
    type: string;
    status: import("@prisma/client").$Enums.NotificationStatus;
    userId: string;
    readAt: Date | null;
    title: string;
    message: string;
    channel: import("@prisma/client").$Enums.NotificationChannel;
    metadata: import("@prisma/client/runtime/client").JsonValue | null;
    sentAt: Date | null;
}[]>;
export declare function markNotificationAsRead(ctx: BuyerContext, notifId: string): Promise<{
    success: boolean;
    notif: {
        id: string;
        createdAt: Date;
        type: string;
        status: import("@prisma/client").$Enums.NotificationStatus;
        userId: string;
        readAt: Date | null;
        title: string;
        message: string;
        channel: import("@prisma/client").$Enums.NotificationChannel;
        metadata: import("@prisma/client/runtime/client").JsonValue | null;
        sentAt: Date | null;
    };
}>;
export declare function createSupportTicket(ctx: BuyerContext, data: {
    orderId?: string;
    subject: string;
    message: string;
    category?: string;
}): Promise<{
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
export declare function getBuyerCart(ctx: BuyerContext): Promise<{
    items: {
        listingId: any;
        id: any;
        name: any;
        categoryId: any;
        categoryName: any;
        pricePerUnit: number;
        price: number;
        unit: any;
        stockQuantity: number;
        availableStock: number;
        minOrderQty: number;
        minBulkOrderQty: number | null;
        intercityEligible: boolean;
        cargoVolumePerUnitM3: any;
        handlingRequirement: any;
        pickupLatitude: any;
        pickupLongitude: any;
        originCity: any;
        farmerId: any;
        farmerName: any;
        farmName: any;
        imageUrl: string | null;
        images: any;
        quantity: number;
    }[];
    warnings: string[];
    count: number;
}>;
export declare function replaceBuyerCart(ctx: BuyerContext, rawItems: Array<{
    listingId: string;
    quantity: number;
}>): Promise<{
    warnings: string[];
    items: {
        listingId: any;
        id: any;
        name: any;
        categoryId: any;
        categoryName: any;
        pricePerUnit: number;
        price: number;
        unit: any;
        stockQuantity: number;
        availableStock: number;
        minOrderQty: number;
        minBulkOrderQty: number | null;
        intercityEligible: boolean;
        cargoVolumePerUnitM3: any;
        handlingRequirement: any;
        pickupLatitude: any;
        pickupLongitude: any;
        originCity: any;
        farmerId: any;
        farmerName: any;
        farmName: any;
        imageUrl: string | null;
        images: any;
        quantity: number;
    }[];
    count: number;
}>;
export declare function syncBuyerCart(ctx: BuyerContext, guestItems: Array<{
    listingId: string;
    quantity: number;
}>): Promise<{
    warnings: string[];
    items: {
        listingId: any;
        id: any;
        name: any;
        categoryId: any;
        categoryName: any;
        pricePerUnit: number;
        price: number;
        unit: any;
        stockQuantity: number;
        availableStock: number;
        minOrderQty: number;
        minBulkOrderQty: number | null;
        intercityEligible: boolean;
        cargoVolumePerUnitM3: any;
        handlingRequirement: any;
        pickupLatitude: any;
        pickupLongitude: any;
        originCity: any;
        farmerId: any;
        farmerName: any;
        farmName: any;
        imageUrl: string | null;
        images: any;
        quantity: number;
    }[];
    count: number;
}>;
export declare function clearBuyerCart(ctx: BuyerContext): Promise<{
    success: boolean;
}>;
/** 11. Public Landing & Marketplace Overview (100% real database aggregates) */
export declare function getPublicMarketplaceOverview(): Promise<{
    stats: {
        verifiedFarmersCount: number;
        activeBuyersCount: number;
        activeCitiesCount: number;
        totalProductsCount: number;
        deliverySuccessRatePct: number | null;
        finishedDeliveriesCount: number;
    };
    cities: {
        id: string;
        name: string;
        region: string;
        latitude: number;
        longitude: number;
        activeFarmersCount: number;
    }[];
    hasActiveDemandTrends: boolean;
    featuredMarketPrice: {
        listingId: string;
        productName: string;
        categoryName: string;
        unit: string;
        minPrice: number;
        maxPrice: number;
        avgPrice: number;
        listingsCount: number;
        orderCount: number;
        recent7dOrders: number;
        trendSignal: string;
        cityName: string;
        qualityGrade: string;
        imageUrl: string | null;
    } | null;
    trendingProducts: {
        listingId: string;
        productName: string;
        categoryName: string;
        unit: string;
        minPrice: number;
        maxPrice: number;
        avgPrice: number;
        listingsCount: number;
        orderCount: number;
        recent7dOrders: number;
        trendSignal: string;
        cityName: string;
        qualityGrade: string;
        imageUrl: string | null;
    }[];
    testimonials: {
        id: any;
        name: any;
        role: any;
        reviewerRole: any;
        location: any;
        rating: any;
        quote: any;
        avatarUrl: string | null;
        isVerified: boolean;
        tradeType: any;
        contextLabel: any;
        targetName: any;
        farmerReply: any;
        createdAt: any;
    }[];
    testimonialSummary: {
        averageRating: number | null;
        totalReviews: number;
        verifiedCount: number;
    };
}>;
export declare function getPublicTestimonials(options?: {
    role?: string;
    limit?: number;
}): Promise<{
    items: {
        id: any;
        name: any;
        role: any;
        reviewerRole: any;
        location: any;
        rating: any;
        quote: any;
        avatarUrl: string | null;
        isVerified: boolean;
        tradeType: any;
        contextLabel: any;
        targetName: any;
        farmerReply: any;
        createdAt: any;
    }[];
    summary: {
        averageRating: number | null;
        totalReviews: number;
        verifiedCount: number;
    };
}>;
//# sourceMappingURL=buyer.service.d.ts.map
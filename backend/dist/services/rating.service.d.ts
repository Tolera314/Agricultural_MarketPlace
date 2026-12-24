import { RatingTargetRole } from '@prisma/client';
export interface RatingDistribution {
    5: number;
    4: number;
    3: number;
    2: number;
    1: number;
}
export interface RatingSummary {
    averageRating: number | null;
    totalReviews: number;
    distribution: RatingDistribution;
}
export declare class RatingService {
    /** Invalidate cached rating summary for a farmer or delivery worker */
    static invalidateRatingCache(targetUserId?: string | null, targetRole?: RatingTargetRole | null): Promise<void>;
    /** Single source of truth: aggregate average + 5★..1★ breakdown from PUBLISHED reviews only (Redis cached) */
    static getRatingSummary(targetUserId: string, targetRole: RatingTargetRole): Promise<RatingSummary>;
    /** Batch farmer summary lookup for directory/search endpoints (Upstash cached + single DB miss query) */
    static getFarmerSummariesBatch(farmerUserIds: string[]): Promise<Map<string, RatingSummary>>;
    /** Submit verified customer rating for a farmer or delivery worker on a completed order */
    static submitTransactionRating(params: {
        customerId: string;
        orderId: string;
        targetUserId: string;
        targetRole: RatingTargetRole;
        rating: unknown;
        review?: string | null;
        listingId?: string | null;
    }): Promise<{
        review: {
            id: any;
            orderId: any;
            targetUserId: any;
            targetRole: any;
            rating: any;
            review: any;
            status: any;
            isVerified: any;
            createdAt: any;
            updatedAt: any;
            reviewer: {
                id: any;
                fullName: any;
                avatarUrl: any;
            };
            productName: any;
        };
        summary: RatingSummary;
    }>;
    /** Allow customer to edit their published rating within the allowed edit window */
    static updateMyRating(customerId: string, reviewId: string, input: {
        rating?: unknown;
        review?: string | null;
    }): Promise<{
        review: {
            id: string;
            orderId: string | null;
            targetUserId: string | null;
            targetRole: import("@prisma/client").$Enums.RatingTargetRole;
            rating: number;
            review: string | null;
            status: import("@prisma/client").$Enums.ReviewStatus;
            createdAt: Date;
            updatedAt: Date;
        };
        summary: RatingSummary | null;
    }>;
    /** Determine rating eligibility for farmers and assigned delivery worker on a buyer order */
    static getOrderRatingEligibility(customerId: string, orderId: string): Promise<{
        orderId: string;
        orderStatus: import("@prisma/client").$Enums.OrderStatus;
        orderCompleted: boolean;
        farmers: any[];
        deliveryWorker: any;
    }>;
    /** Retrieve published rating summary, star distribution & paginated reviews for a Farmer */
    static getFarmerRatings(farmerIdOrProfileId: string, options?: {
        page?: number;
        limit?: number;
    }): Promise<{
        summary: RatingSummary;
        reviews: {
            id: string;
            orderId: string | null;
            targetUserId: string | null;
            targetRole: import("@prisma/client").$Enums.RatingTargetRole;
            rating: number;
            review: string | null;
            reply: string | null;
            repliedAt: Date | null;
            isVerified: boolean;
            createdAt: Date;
            updatedAt: Date;
            productName: string | null;
            reviewer: {
                id: string;
                fullName: string;
                avatarUrl: string | null;
            };
        }[];
        page: number;
        limit: number;
        totalPages: number;
    }>;
    /** Retrieve privacy-safe public profile metadata + rating summary & paginated reviews for a Delivery Worker */
    static getDeliveryWorkerRatings(workerId: string, options?: {
        page?: number;
        limit?: number;
    }): Promise<{
        summary: RatingSummary;
        reviews: {
            id: string;
            orderId: string | null;
            targetUserId: string | null;
            targetRole: import("@prisma/client").$Enums.RatingTargetRole;
            rating: number;
            review: string | null;
            reply: string | null;
            repliedAt: Date | null;
            isVerified: boolean;
            createdAt: Date;
            updatedAt: Date;
            productName: string | null;
            reviewer: {
                id: string;
                fullName: string;
                avatarUrl: string | null;
            };
        }[];
        page: number;
        limit: number;
        totalPages: number;
        worker: {
            id: string;
            fullName: string;
            avatarUrl: string | null;
            vehicleType: import("@prisma/client").$Enums.VehicleType;
            isVerified: boolean;
            verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
            operatingCities: string[];
            completedDeliveries: number;
        };
    }>;
    /** Shared paginated published-review query + aggregation */
    static listUserRatings(targetUserId: string, targetRole: RatingTargetRole, options?: {
        page?: number;
        limit?: number;
    }): Promise<{
        summary: RatingSummary;
        reviews: {
            id: string;
            orderId: string | null;
            targetUserId: string | null;
            targetRole: import("@prisma/client").$Enums.RatingTargetRole;
            rating: number;
            review: string | null;
            reply: string | null;
            repliedAt: Date | null;
            isVerified: boolean;
            createdAt: Date;
            updatedAt: Date;
            productName: string | null;
            reviewer: {
                id: string;
                fullName: string;
                avatarUrl: string | null;
            };
        }[];
        page: number;
        limit: number;
        totalPages: number;
    }>;
}
//# sourceMappingURL=rating.service.d.ts.map
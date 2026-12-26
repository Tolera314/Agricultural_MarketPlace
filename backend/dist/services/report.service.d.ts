import { Prisma } from "@prisma/client";
export declare const ALLOWED_REPORT_TARGET_TYPES: readonly ["FARMER", "BUYER", "DELIVERY_WORKER", "LISTING", "POST", "COMMENT"];
export declare const ALLOWED_REPORT_REASONS: readonly ["FRAUD_OR_SUSPICIOUS", "MISLEADING_INFO", "UNPROFESSIONAL_BEHAVIOR", "HARASSMENT_OR_ABUSE", "FAKE_PRODUCE", "DELIVERY_MISCONDUCT", "INAPPROPRIATE_CONTENT", "OTHER"];
export type ModerationActionType = "NONE" | "DISMISS" | "HIDE_LISTING" | "RESTORE_LISTING" | "HIDE_POST" | "RESTORE_POST" | "HIDE_COMMENT" | "RESTORE_COMMENT" | "HIDE_REVIEW" | "RESTORE_REVIEW" | "SUSPEND_FARMER" | "SUSPEND_WORKER" | "DEACTIVATE_BUYER";
export declare class ReportService {
    /**
     * Submit a private customer/user report targeting a farmer, delivery worker, post, or comment.
     * Never exposes reporter identity to the reported user, never auto-suspends, and never impacts ratings.
     */
    static submitReport(reporterId: string, input: {
        targetType: unknown;
        targetId?: string;
        reportedUserId?: string | null;
        reportedListingId?: string | null;
        reportedPostId?: string | null;
        reportedCommentId?: string | null;
        relatedOrderId?: string | null;
        reasonCategory?: unknown;
        reason?: string | null;
        description?: string | null;
    }): Promise<{
        id: string;
        targetType: import("@prisma/client").$Enums.ReportTargetType;
        reasonCategory: import("@prisma/client").$Enums.ReportReason;
        reason: string;
        status: import("@prisma/client").$Enums.ReportStatus;
        createdAt: Date;
        reportedListingId: string | null;
        reportedUserId: string | null;
    }>;
    /** Lets a reporter view status of only their own submitted reports */
    static listMyReports(reporterId: string): Promise<{
        id: string;
        createdAt: Date;
        status: import("@prisma/client").$Enums.ReportStatus;
        reason: string;
        targetType: import("@prisma/client").$Enums.ReportTargetType;
        reasonCategory: import("@prisma/client").$Enums.ReportReason;
        resolvedAt: Date | null;
    }[]>;
    /** Admin Moderation Queue with filtering (never exposed to non-admin roles) */
    static listAdminReports(query: {
        status?: string;
        targetType?: string;
        reasonCategory?: string;
        fromDate?: string;
        toDate?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        items: ({
            reviewedBy: {
                id: string;
                fullName: string;
            } | null;
            reporter: {
                id: string;
                email: string | null;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            };
            reportedUser: {
                id: string;
                isActive: boolean;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
                farmerProfile: {
                    id: string;
                    verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                    farmName: string;
                } | null;
                deliveryProfile: {
                    id: string;
                    vehicleType: import("@prisma/client").$Enums.VehicleType;
                    verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                } | null;
            } | null;
            assignedTo: {
                id: string;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            } | null;
            relatedOrder: {
                id: string;
                createdAt: Date;
                totalAmount: Prisma.Decimal;
                status: import("@prisma/client").$Enums.OrderStatus;
            } | null;
            reportedListing: {
                id: string;
                name: string;
                status: import("@prisma/client").$Enums.ListingStatus;
                pricePerUnit: Prisma.Decimal;
                unit: string;
            } | null;
            reportedPost: {
                id: string;
                createdAt: Date;
                status: import("@prisma/client").$Enums.PostStatus;
                textContent: string | null;
                imageUrl: string | null;
                contentType: import("@prisma/client").$Enums.PostContentType;
            } | null;
            reportedComment: {
                id: string;
                createdAt: Date;
                status: import("@prisma/client").$Enums.CommentStatus;
                content: string;
                postId: string;
            } | null;
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            description: string | null;
            status: import("@prisma/client").$Enums.ReportStatus;
            reason: string;
            reporterId: string;
            reviewedAt: Date | null;
            targetType: import("@prisma/client").$Enums.ReportTargetType;
            reasonCategory: import("@prisma/client").$Enums.ReportReason;
            resolution: string | null;
            moderationAction: string | null;
            investigationNotes: string | null;
            resolvedAt: Date | null;
            reportedUserId: string | null;
            relatedOrderId: string | null;
            reportedListingId: string | null;
            reportedPostId: string | null;
            reportedCommentId: string | null;
            assignedToId: string | null;
            reviewedById: string | null;
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        counts: {
            pending: number;
            underReview: number;
        };
    }>;
    /** Admin report inspection with entity context + moderation audit history */
    static getAdminReportDetail(reportId: string): Promise<{
        report: {
            reviewedBy: {
                id: string;
                fullName: string;
            } | null;
            reporter: {
                id: string;
                email: string | null;
                phone: string | null;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            };
            reportedUser: {
                id: string;
                isActive: boolean;
                email: string | null;
                phone: string | null;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
                farmerProfile: {
                    id: string;
                    verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                    farmName: string;
                } | null;
                deliveryProfile: {
                    id: string;
                    vehicleType: import("@prisma/client").$Enums.VehicleType;
                    verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                } | null;
            } | null;
            assignedTo: {
                id: string;
                fullName: string;
                role: import("@prisma/client").$Enums.Role;
            } | null;
            relatedOrder: {
                id: string;
                createdAt: Date;
                items: {
                    id: string;
                    quantity: Prisma.Decimal;
                    agreedUnitPrice: Prisma.Decimal;
                    listing: {
                        id: string;
                        name: string;
                    };
                }[];
                totalAmount: Prisma.Decimal;
                status: import("@prisma/client").$Enums.OrderStatus;
                tradeType: import("@prisma/client").$Enums.TradeType;
                deliveryAddress: string;
            } | null;
            reportedListing: {
                id: string;
                name: string;
                status: import("@prisma/client").$Enums.ListingStatus;
                pricePerUnit: Prisma.Decimal;
                unit: string;
                farmer: {
                    id: string;
                    fullName: string;
                };
            } | null;
            reportedPost: {
                id: string;
                createdAt: Date;
                status: import("@prisma/client").$Enums.PostStatus;
                farmerId: string;
                textContent: string | null;
                imageUrl: string | null;
                moderationReason: string | null;
                contentType: import("@prisma/client").$Enums.PostContentType;
            } | null;
            reportedComment: {
                id: string;
                createdAt: Date;
                status: import("@prisma/client").$Enums.CommentStatus;
                content: string;
                moderationReason: string | null;
                postId: string;
                authorId: string;
            } | null;
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            description: string | null;
            status: import("@prisma/client").$Enums.ReportStatus;
            reason: string;
            reporterId: string;
            reviewedAt: Date | null;
            targetType: import("@prisma/client").$Enums.ReportTargetType;
            reasonCategory: import("@prisma/client").$Enums.ReportReason;
            resolution: string | null;
            moderationAction: string | null;
            investigationNotes: string | null;
            resolvedAt: Date | null;
            reportedUserId: string | null;
            relatedOrderId: string | null;
            reportedListingId: string | null;
            reportedPostId: string | null;
            reportedCommentId: string | null;
            assignedToId: string | null;
            reviewedById: string | null;
        };
        auditHistory: ({
            actor: {
                id: string;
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
            previousValue: Prisma.JsonValue | null;
            newValue: Prisma.JsonValue | null;
            reason: string | null;
            occurredAt: Date;
            actorId: string | null;
        })[];
    }>;
    /** Admin Moderation Decision: status update, hide/restore content, or suspend account with AuditLog */
    static moderateReport(adminId: string, reportId: string, input: {
        status?: string;
        action?: ModerationActionType;
        resolution?: string | null;
        investigationNotes?: string | null;
        assignedToId?: string | null;
        reviewId?: string | null;
    }): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        description: string | null;
        status: import("@prisma/client").$Enums.ReportStatus;
        reason: string;
        reporterId: string;
        reviewedAt: Date | null;
        targetType: import("@prisma/client").$Enums.ReportTargetType;
        reasonCategory: import("@prisma/client").$Enums.ReportReason;
        resolution: string | null;
        moderationAction: string | null;
        investigationNotes: string | null;
        resolvedAt: Date | null;
        reportedUserId: string | null;
        relatedOrderId: string | null;
        reportedListingId: string | null;
        reportedPostId: string | null;
        reportedCommentId: string | null;
        assignedToId: string | null;
        reviewedById: string | null;
    }>;
    /** Direct admin review visibility moderation (for published review cleanup) */
    static moderateReview(adminId: string, reviewId: string, status: "PUBLISHED" | "HIDDEN" | "MODERATED", reason?: string | null): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        isVerified: boolean;
        orderId: string | null;
        status: import("@prisma/client").$Enums.ReviewStatus;
        listingId: string | null;
        rating: number;
        reviewerId: string;
        targetUserId: string | null;
        targetRole: import("@prisma/client").$Enums.RatingTargetRole;
        comment: string | null;
        reply: string | null;
        repliedAt: Date | null;
        moderationReason: string | null;
        moderatedById: string | null;
        moderatedAt: Date | null;
    }>;
}
//# sourceMappingURL=report.service.d.ts.map
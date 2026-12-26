import { AuditAction, ListingStatus, PostStatus, CommentStatus, ReviewStatus, ReportReason, ReportStatus, ReportTargetType, VerificationStatus, Prisma, } from "@prisma/client";
import prisma from "../config/prisma.js";
import { ValidationError, ForbiddenError, NotFoundError, ConflictError, BusinessRuleError, } from "../utils/errors.js";
import { AdminService } from "./admin.service.js";
import { RatingService } from "./rating.service.js";
function getReportEscalationThreshold() {
    const raw = Number(process.env.REPORT_ESCALATION_THRESHOLD);
    return Number.isInteger(raw) && raw >= 2 ? raw : 3;
}
export const ALLOWED_REPORT_TARGET_TYPES = [
    "FARMER",
    "BUYER",
    "DELIVERY_WORKER",
    "LISTING",
    "POST",
    "COMMENT",
];
export const ALLOWED_REPORT_REASONS = [
    "FRAUD_OR_SUSPICIOUS",
    "MISLEADING_INFO",
    "UNPROFESSIONAL_BEHAVIOR",
    "HARASSMENT_OR_ABUSE",
    "FAKE_PRODUCE",
    "DELIVERY_MISCONDUCT",
    "INAPPROPRIATE_CONTENT",
    "OTHER",
];
function parseTargetType(raw) {
    const upper = String(raw || "")
        .trim()
        .toUpperCase();
    if (!ALLOWED_REPORT_TARGET_TYPES.includes(upper)) {
        throw new ValidationError("Report targetType must be FARMER, BUYER, DELIVERY_WORKER, LISTING, POST, or COMMENT.", "targetType", undefined, "INVALID_REPORT_TARGET");
    }
    return upper;
}
function parseReasonCategory(raw) {
    const upper = String(raw || "")
        .trim()
        .toUpperCase();
    if (!ALLOWED_REPORT_REASONS.includes(upper)) {
        throw new ValidationError("Please select a valid reporting reason.", "reasonCategory", undefined, "INVALID_REPORT_REASON");
    }
    return upper;
}
function sanitizeDescription(raw) {
    if (raw === undefined || raw === null)
        return null;
    const cleaned = String(raw)
        .replace(/\u0000/g, "")
        .trim();
    if (!cleaned)
        return null;
    if (cleaned.length > 1000) {
        throw new ValidationError("Report details must be 1,000 characters or fewer.", "description", undefined, "REPORT_DESCRIPTION_TOO_LONG");
    }
    return cleaned;
}
function formatReasonLabel(reason) {
    switch (reason) {
        case ReportReason.FRAUD_OR_SUSPICIOUS:
            return "Fraud or suspicious activity";
        case ReportReason.MISLEADING_INFO:
            return "Misleading information";
        case ReportReason.UNPROFESSIONAL_BEHAVIOR:
            return "Unprofessional behavior";
        case ReportReason.HARASSMENT_OR_ABUSE:
            return "Harassment or abusive communication";
        case ReportReason.FAKE_PRODUCE:
            return "Fake or misleading agricultural products";
        case ReportReason.DELIVERY_MISCONDUCT:
            return "Delivery misconduct";
        case ReportReason.INAPPROPRIATE_CONTENT:
            return "Inappropriate content";
        case ReportReason.OTHER:
            return "Other";
    }
}
export class ReportService {
    /**
     * Submit a private customer/user report targeting a farmer, delivery worker, post, or comment.
     * Never exposes reporter identity to the reported user, never auto-suspends, and never impacts ratings.
     */
    static async submitReport(reporterId, input) {
        const targetType = parseTargetType(input.targetType);
        const reasonCategory = parseReasonCategory(input.reasonCategory || input.reason || "OTHER");
        const description = sanitizeDescription(input.description);
        const reasonLabel = formatReasonLabel(reasonCategory);
        let resolvedUserId = null;
        let resolvedListingId = null;
        let resolvedPostId = null;
        let resolvedCommentId = null;
        if (targetType === ReportTargetType.FARMER) {
            const targetKey = String(input.reportedUserId || input.targetId || "").trim();
            if (!targetKey) {
                throw new ValidationError("Farmer target ID is required.", "targetId");
            }
            const farmer = await prisma.user.findFirst({
                where: {
                    role: "FARMER",
                    OR: [{ id: targetKey }, { farmerProfile: { id: targetKey } }],
                },
                select: { id: true },
            });
            if (!farmer) {
                throw new NotFoundError("farmer", "REPORT_TARGET_NOT_FOUND");
            }
            resolvedUserId = farmer.id;
        }
        else if (targetType === ReportTargetType.BUYER) {
            const targetKey = String(input.reportedUserId || input.targetId || "").trim();
            if (!targetKey) {
                throw new ValidationError("Buyer target ID is required.", "targetId");
            }
            const buyer = await prisma.user.findFirst({
                where: {
                    role: "BUYER",
                    OR: [{ id: targetKey }, { buyerProfile: { id: targetKey } }],
                },
                select: { id: true },
            });
            if (!buyer) {
                throw new NotFoundError("buyer", "REPORT_TARGET_NOT_FOUND");
            }
            resolvedUserId = buyer.id;
        }
        else if (targetType === ReportTargetType.LISTING) {
            const listingKey = String(input.reportedListingId || input.targetId || "").trim();
            if (!listingKey) {
                throw new ValidationError("Product listing ID is required.", "targetId");
            }
            const listing = await prisma.productListing.findUnique({
                where: { id: listingKey },
                select: { id: true, farmerId: true },
            });
            if (!listing) {
                throw new NotFoundError("listing", "REPORT_TARGET_NOT_FOUND");
            }
            resolvedListingId = listing.id;
            resolvedUserId = listing.farmerId;
        }
        else if (targetType === ReportTargetType.DELIVERY_WORKER) {
            const targetKey = String(input.reportedUserId || input.targetId || "").trim();
            if (!targetKey) {
                throw new ValidationError("Delivery worker target ID is required.", "targetId");
            }
            const worker = await prisma.user.findFirst({
                where: {
                    role: "DELIVERY_WORKER",
                    OR: [{ id: targetKey }, { deliveryProfile: { id: targetKey } }],
                },
                select: { id: true },
            });
            if (!worker) {
                throw new NotFoundError("delivery worker", "REPORT_TARGET_NOT_FOUND");
            }
            resolvedUserId = worker.id;
        }
        else if (targetType === ReportTargetType.POST) {
            const postKey = String(input.reportedPostId || input.targetId || "").trim();
            if (!postKey) {
                throw new ValidationError("Post ID is required.", "targetId");
            }
            const post = await prisma.farmerPost.findUnique({
                where: { id: postKey },
                select: { id: true, farmerId: true, status: true },
            });
            if (!post || post.status === PostStatus.DELETED) {
                throw new NotFoundError("post", "REPORT_TARGET_NOT_FOUND");
            }
            resolvedPostId = post.id;
            resolvedUserId = post.farmerId;
        }
        else if (targetType === ReportTargetType.COMMENT) {
            const commentKey = String(input.reportedCommentId || input.targetId || "").trim();
            if (!commentKey) {
                throw new ValidationError("Comment ID is required.", "targetId");
            }
            const comment = await prisma.postComment.findUnique({
                where: { id: commentKey },
                select: { id: true, authorId: true, status: true },
            });
            if (!comment || comment.status === CommentStatus.DELETED) {
                throw new NotFoundError("comment", "REPORT_TARGET_NOT_FOUND");
            }
            resolvedCommentId = comment.id;
            resolvedUserId = comment.authorId;
        }
        if (resolvedUserId === reporterId) {
            throw new BusinessRuleError("You cannot submit a report against yourself.", "SELF_REPORT_FORBIDDEN", undefined, 400);
        }
        // Optional relatedOrderId verification: validate order exists and involves the reporter
        let verifiedOrderId = null;
        if (input.relatedOrderId) {
            const ord = await prisma.order.findUnique({
                where: { id: String(input.relatedOrderId) },
                select: { id: true, buyerId: true },
            });
            if (!ord || ord.buyerId !== reporterId) {
                throw new ForbiddenError("Related order does not belong to your account.", "INVALID_RELATED_ORDER");
            }
            verifiedOrderId = ord.id;
        }
        // Prevent duplicate unresolved spam reports from same reporter on exact same target
        const duplicateWhere = {
            reporterId,
            targetType,
            status: { in: [ReportStatus.PENDING, ReportStatus.UNDER_REVIEW] },
            ...(resolvedListingId
                ? { reportedListingId: resolvedListingId }
                : resolvedPostId
                    ? { reportedPostId: resolvedPostId }
                    : resolvedCommentId
                        ? { reportedCommentId: resolvedCommentId }
                        : { reportedUserId: resolvedUserId }),
        };
        const existingActive = await prisma.report.findFirst({
            where: duplicateWhere,
            select: { id: true },
        });
        if (existingActive) {
            throw new ConflictError("You already have an active report under review for this item.", "DUPLICATE_ACTIVE_REPORT");
        }
        const report = await prisma.report.create({
            data: {
                reporterId,
                reportedUserId: resolvedUserId,
                relatedOrderId: verifiedOrderId,
                reportedListingId: resolvedListingId,
                reportedPostId: resolvedPostId,
                reportedCommentId: resolvedCommentId,
                targetType,
                reasonCategory,
                reason: reasonLabel,
                description,
                status: ReportStatus.PENDING,
            },
        });
        // Notify Admins & SuperAdmins privately (NEVER notify the reported user)
        const admins = await prisma.user.findMany({
            where: { role: { in: ["ADMIN", "SUPERADMIN"] }, isActive: true },
            select: { id: true },
        });
        if (admins.length > 0) {
            await prisma.notification
                .createMany({
                data: admins.map((adm) => ({
                    userId: adm.id,
                    type: "ADMIN_REPORT_SUBMITTED",
                    channel: "IN_APP",
                    status: "SENT",
                    title: `New ${targetType.replace("_", " ")} Moderation Report`,
                    message: `A report (${reasonLabel}) requires administrative review.`,
                    metadata: {
                        reportId: report.id,
                        targetType,
                        reasonCategory,
                    },
                })),
            })
                .catch(() => undefined);
            // Multi-reporter escalation alert (non-punitive alert; zero auto-suspension or rating change)
            if (resolvedUserId) {
                const threshold = getReportEscalationThreshold();
                const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
                const distinctReporters = await prisma.report.findMany({
                    where: {
                        reportedUserId: resolvedUserId,
                        status: { in: [ReportStatus.PENDING, ReportStatus.UNDER_REVIEW] },
                        createdAt: { gte: since24h },
                    },
                    select: { reporterId: true },
                    distinct: ["reporterId"],
                });
                if (distinctReporters.length >= threshold) {
                    const alreadyEscalated = await prisma.notification.findFirst({
                        where: {
                            type: "REPORT_ESCALATION",
                            createdAt: { gte: since24h },
                            metadata: { path: ["reportedUserId"], equals: resolvedUserId },
                        },
                        select: { id: true },
                    });
                    if (!alreadyEscalated) {
                        await prisma.notification
                            .createMany({
                            data: admins.map((adm) => ({
                                userId: adm.id,
                                type: "REPORT_ESCALATION",
                                channel: "IN_APP",
                                status: "SENT",
                                title: "Priority Escalation: Multiple Reports Received",
                                message: `${distinctReporters.length} distinct buyers submitted safety reports regarding the same account in the past 24 hours.`,
                                metadata: {
                                    reportedUserId: resolvedUserId,
                                    distinctReporterCount: distinctReporters.length,
                                    latestReportId: report.id,
                                },
                            })),
                        })
                            .catch(() => undefined);
                    }
                }
            }
        }
        return {
            id: report.id,
            targetType: report.targetType,
            reasonCategory: report.reasonCategory,
            reason: report.reason,
            status: report.status,
            createdAt: report.createdAt,
            reportedListingId: report.reportedListingId ?? null,
            reportedUserId: report.reportedUserId ?? null,
        };
    }
    /** Lets a reporter view status of only their own submitted reports */
    static async listMyReports(reporterId) {
        const reports = await prisma.report.findMany({
            where: { reporterId },
            orderBy: { createdAt: "desc" },
            take: 50,
            select: {
                id: true,
                targetType: true,
                reasonCategory: true,
                reason: true,
                status: true,
                resolvedAt: true,
                createdAt: true,
            },
        });
        return reports;
    }
    /** Admin Moderation Queue with filtering (never exposed to non-admin roles) */
    static async listAdminReports(query) {
        const page = Math.max(1, Number(query.page) || 1);
        const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
        const skip = (page - 1) * limit;
        const where = {};
        if (query.status && query.status !== "ALL") {
            where.status = String(query.status).toUpperCase();
        }
        if (query.targetType && query.targetType !== "ALL") {
            where.targetType = String(query.targetType).toUpperCase();
        }
        if (query.reasonCategory && query.reasonCategory !== "ALL") {
            where.reasonCategory = String(query.reasonCategory).toUpperCase();
        }
        if (query.fromDate || query.toDate) {
            where.createdAt = {};
            if (query.fromDate) {
                const d = new Date(query.fromDate);
                if (!Number.isNaN(d.getTime()))
                    where.createdAt.gte = d;
            }
            if (query.toDate) {
                const d = new Date(query.toDate);
                if (!Number.isNaN(d.getTime())) {
                    d.setHours(23, 59, 59, 999);
                    where.createdAt.lte = d;
                }
            }
        }
        const [items, total, pendingCount, underReviewCount] = await Promise.all([
            prisma.report.findMany({
                where,
                orderBy: { createdAt: "desc" },
                take: limit,
                skip,
                include: {
                    reporter: {
                        select: { id: true, fullName: true, role: true, email: true },
                    },
                    reportedUser: {
                        select: {
                            id: true,
                            fullName: true,
                            role: true,
                            isActive: true,
                            farmerProfile: {
                                select: { id: true, farmName: true, verificationStatus: true },
                            },
                            deliveryProfile: {
                                select: {
                                    id: true,
                                    vehicleType: true,
                                    verificationStatus: true,
                                },
                            },
                        },
                    },
                    assignedTo: { select: { id: true, fullName: true, role: true } },
                    reviewedBy: { select: { id: true, fullName: true } },
                    reportedListing: {
                        select: {
                            id: true,
                            name: true,
                            status: true,
                            pricePerUnit: true,
                            unit: true,
                        },
                    },
                    reportedPost: {
                        select: {
                            id: true,
                            contentType: true,
                            textContent: true,
                            imageUrl: true,
                            status: true,
                            createdAt: true,
                        },
                    },
                    reportedComment: {
                        select: {
                            id: true,
                            postId: true,
                            content: true,
                            status: true,
                            createdAt: true,
                        },
                    },
                    relatedOrder: {
                        select: {
                            id: true,
                            status: true,
                            totalAmount: true,
                            createdAt: true,
                        },
                    },
                },
            }),
            prisma.report.count({ where }),
            prisma.report.count({ where: { status: ReportStatus.PENDING } }),
            prisma.report.count({ where: { status: ReportStatus.UNDER_REVIEW } }),
        ]);
        return {
            items,
            total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit)),
            counts: {
                pending: pendingCount,
                underReview: underReviewCount,
            },
        };
    }
    /** Admin report inspection with entity context + moderation audit history */
    static async getAdminReportDetail(reportId) {
        const report = await prisma.report.findUnique({
            where: { id: reportId },
            include: {
                reporter: {
                    select: {
                        id: true,
                        fullName: true,
                        role: true,
                        phone: true,
                        email: true,
                    },
                },
                reportedUser: {
                    select: {
                        id: true,
                        fullName: true,
                        role: true,
                        phone: true,
                        email: true,
                        isActive: true,
                        farmerProfile: {
                            select: { id: true, farmName: true, verificationStatus: true },
                        },
                        deliveryProfile: {
                            select: { id: true, vehicleType: true, verificationStatus: true },
                        },
                    },
                },
                assignedTo: { select: { id: true, fullName: true, role: true } },
                reviewedBy: { select: { id: true, fullName: true } },
                reportedListing: {
                    select: {
                        id: true,
                        name: true,
                        status: true,
                        pricePerUnit: true,
                        unit: true,
                        farmer: { select: { id: true, fullName: true } },
                    },
                },
                reportedPost: {
                    select: {
                        id: true,
                        farmerId: true,
                        contentType: true,
                        textContent: true,
                        imageUrl: true,
                        status: true,
                        moderationReason: true,
                        createdAt: true,
                    },
                },
                reportedComment: {
                    select: {
                        id: true,
                        postId: true,
                        authorId: true,
                        content: true,
                        status: true,
                        moderationReason: true,
                        createdAt: true,
                    },
                },
                relatedOrder: {
                    select: {
                        id: true,
                        status: true,
                        tradeType: true,
                        totalAmount: true,
                        createdAt: true,
                        deliveryAddress: true,
                        items: {
                            select: {
                                id: true,
                                quantity: true,
                                agreedUnitPrice: true,
                                listing: { select: { id: true, name: true } },
                            },
                        },
                    },
                },
            },
        });
        if (!report) {
            throw new NotFoundError("report", "REPORT_NOT_FOUND");
        }
        const auditHistory = await prisma.auditLog.findMany({
            where: { entityType: "Report", entityId: report.id },
            orderBy: { occurredAt: "desc" },
            include: { actor: { select: { id: true, fullName: true, role: true } } },
        });
        return {
            report,
            auditHistory,
        };
    }
    /** Admin Moderation Decision: status update, hide/restore content, or suspend account with AuditLog */
    static async moderateReport(adminId, reportId, input) {
        const existing = await prisma.report.findUnique({
            where: { id: reportId },
            include: {
                reportedUser: {
                    select: {
                        id: true,
                        role: true,
                        farmerProfile: { select: { id: true } },
                        deliveryProfile: { select: { id: true } },
                    },
                },
            },
        });
        if (!existing) {
            throw new NotFoundError("report", "REPORT_NOT_FOUND");
        }
        const action = (input.action ||
            "NONE");
        const resolutionText = sanitizeDescription(input.resolution);
        const notesText = sanitizeDescription(input.investigationNotes);
        let verifiedAssigneeId = undefined;
        if (input.assignedToId !== undefined) {
            if (input.assignedToId === null || input.assignedToId === "") {
                verifiedAssigneeId = null;
            }
            else {
                const assignee = await prisma.user.findFirst({
                    where: {
                        id: String(input.assignedToId),
                        role: { in: ["ADMIN", "SUPERADMIN"] },
                        isActive: true,
                    },
                    select: { id: true },
                });
                if (!assignee) {
                    throw new ValidationError("Assignee must be an active administrator.", "assignedToId");
                }
                verifiedAssigneeId = assignee.id;
            }
        }
        let nextStatus = existing.status;
        if (input.status) {
            const upper = String(input.status).trim().toUpperCase();
            if (!["PENDING", "UNDER_REVIEW", "RESOLVED", "DISMISSED"].includes(upper)) {
                throw new ValidationError("Invalid report status.", "status");
            }
            nextStatus = upper;
        }
        else if (action === "DISMISS") {
            nextStatus = ReportStatus.DISMISSED;
        }
        else if (action !== "NONE") {
            nextStatus = ReportStatus.RESOLVED;
        }
        if (action !== "NONE" &&
            action !== "DISMISS" &&
            nextStatus === ReportStatus.RESOLVED &&
            !resolutionText) {
            throw new ValidationError("Please provide a brief moderation reason when resolving with an enforcement action.", "resolution");
        }
        const updatedReport = await prisma.$transaction(async (tx) => {
            // Execute targeted content moderation atomically
            if (action === "HIDE_LISTING" && existing.reportedListingId) {
                await tx.productListing.update({
                    where: { id: existing.reportedListingId },
                    data: { status: ListingStatus.PAUSED },
                });
            }
            else if (action === "RESTORE_LISTING" && existing.reportedListingId) {
                await tx.productListing.update({
                    where: { id: existing.reportedListingId },
                    data: { status: ListingStatus.ACTIVE },
                });
            }
            else if (action === "HIDE_POST" && existing.reportedPostId) {
                await tx.farmerPost.update({
                    where: { id: existing.reportedPostId },
                    data: {
                        status: PostStatus.MODERATED,
                        moderationReason: resolutionText || "Hidden following moderation review",
                        moderatedById: adminId,
                        moderatedAt: new Date(),
                    },
                });
            }
            else if (action === "RESTORE_POST" && existing.reportedPostId) {
                await tx.farmerPost.update({
                    where: { id: existing.reportedPostId },
                    data: {
                        status: PostStatus.ACTIVE,
                        moderationReason: null,
                        moderatedById: adminId,
                        moderatedAt: new Date(),
                    },
                });
            }
            else if (action === "HIDE_COMMENT" && existing.reportedCommentId) {
                const comment = await tx.postComment.update({
                    where: { id: existing.reportedCommentId },
                    data: {
                        status: CommentStatus.MODERATED,
                        moderationReason: resolutionText || "Hidden following moderation review",
                        moderatedById: adminId,
                        moderatedAt: new Date(),
                    },
                    select: { postId: true },
                });
                const count = await tx.postComment.count({
                    where: { postId: comment.postId, status: CommentStatus.ACTIVE },
                });
                await tx.farmerPost.update({
                    where: { id: comment.postId },
                    data: { commentCount: count },
                });
            }
            else if (action === "RESTORE_COMMENT" && existing.reportedCommentId) {
                const comment = await tx.postComment.update({
                    where: { id: existing.reportedCommentId },
                    data: {
                        status: CommentStatus.ACTIVE,
                        moderationReason: null,
                        moderatedById: adminId,
                        moderatedAt: new Date(),
                    },
                    select: { postId: true },
                });
                const count = await tx.postComment.count({
                    where: { postId: comment.postId, status: CommentStatus.ACTIVE },
                });
                await tx.farmerPost.update({
                    where: { id: comment.postId },
                    data: { commentCount: count },
                });
            }
            else if ((action === "HIDE_REVIEW" || action === "RESTORE_REVIEW") &&
                input.reviewId) {
                await tx.review.update({
                    where: { id: String(input.reviewId) },
                    data: {
                        status: action === "HIDE_REVIEW"
                            ? ReviewStatus.MODERATED
                            : ReviewStatus.PUBLISHED,
                        moderationReason: action === "HIDE_REVIEW"
                            ? resolutionText || "Moderated by administrator"
                            : null,
                        moderatedById: adminId,
                        moderatedAt: new Date(),
                    },
                });
            }
            const rep = await tx.report.update({
                where: { id: reportId },
                data: {
                    status: nextStatus,
                    moderationAction: action !== "NONE" ? action : existing.moderationAction,
                    ...(resolutionText !== null ? { resolution: resolutionText } : {}),
                    ...(notesText !== null ? { investigationNotes: notesText } : {}),
                    ...(verifiedAssigneeId !== undefined
                        ? { assignedToId: verifiedAssigneeId }
                        : {}),
                    reviewedById: adminId,
                    reviewedAt: new Date(),
                    ...(nextStatus === ReportStatus.RESOLVED ||
                        nextStatus === ReportStatus.DISMISSED
                        ? { resolvedAt: new Date() }
                        : {}),
                },
            });
            await tx.auditLog.create({
                data: {
                    actorId: adminId,
                    action: AuditAction.MODERATE,
                    entityType: "Report",
                    entityId: reportId,
                    previousValue: {
                        status: existing.status,
                        moderationAction: existing.moderationAction,
                    },
                    newValue: { status: nextStatus, moderationAction: action },
                    reason: resolutionText ||
                        `Report moderation status updated to ${nextStatus}`,
                },
            });
            return rep;
        });
        // Account-level suspension delegates to authoritative AdminService policies cleanly
        if (action === "SUSPEND_FARMER" && existing.reportedUserId) {
            await AdminService.verifyFarmer(existing.reportedUserId, VerificationStatus.SUSPENDED, resolutionText || "Suspended following safety report investigation", adminId);
        }
        else if (action === "SUSPEND_WORKER" && existing.reportedUserId) {
            await AdminService.verifyWorker(existing.reportedUserId, VerificationStatus.SUSPENDED, resolutionText || "Suspended following safety report investigation", adminId);
        }
        else if (action === "DEACTIVATE_BUYER" && existing.reportedUserId) {
            await AdminService.updateBuyerStatus(existing.reportedUserId, false, resolutionText || "Deactivated following safety report investigation", adminId);
        }
        if ((action === "HIDE_REVIEW" || action === "RESTORE_REVIEW") &&
            input.reviewId) {
            const moderatedRev = await prisma.review.findUnique({
                where: { id: String(input.reviewId) },
                select: { targetUserId: true, targetRole: true },
            });
            if (moderatedRev?.targetUserId) {
                await RatingService.invalidateRatingCache(moderatedRev.targetUserId, moderatedRev.targetRole);
            }
        }
        return updatedReport;
    }
    /** Direct admin review visibility moderation (for published review cleanup) */
    static async moderateReview(adminId, reviewId, status, reason) {
        const existing = await prisma.review.findUnique({
            where: { id: reviewId },
        });
        if (!existing) {
            throw new NotFoundError("review", "RATING_NOT_FOUND");
        }
        const updated = await prisma.$transaction(async (tx) => {
            const r = await tx.review.update({
                where: { id: reviewId },
                data: {
                    status: status,
                    moderationReason: status === "PUBLISHED"
                        ? null
                        : sanitizeDescription(reason) || "Moderated by administrator",
                    moderatedById: adminId,
                    moderatedAt: new Date(),
                },
            });
            await tx.auditLog.create({
                data: {
                    actorId: adminId,
                    action: AuditAction.MODERATE,
                    entityType: "Review",
                    entityId: reviewId,
                    previousValue: { status: existing.status },
                    newValue: { status },
                    reason: sanitizeDescription(reason) || `Review status set to ${status}`,
                },
            });
            return r;
        });
        await RatingService.invalidateRatingCache(existing.targetUserId, existing.targetRole);
        return updated;
    }
}
//# sourceMappingURL=report.service.js.map
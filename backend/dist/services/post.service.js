import { PostContentType, PostStatus, CommentStatus, Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import { ValidationError, ForbiddenError, NotFoundError, ConflictError, BusinessRuleError, } from '../utils/errors.js';
import { uploadToCloudinary, validateFileBuffer, inMemoryAssetStore, } from './cloudinary.service.js';
export const ALLOWED_ACTIVITY_CATEGORIES = [
    'LAND_PREPARATION',
    'PLANTING',
    'IRRIGATION',
    'FERTILIZING',
    'CROP_MANAGEMENT',
    'HARVESTING',
    'PRODUCT_PREPARATION',
    'PROGRESS',
    'GENERAL',
];
function encodeCursor(createdAt, id) {
    return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id }), 'utf8').toString('base64url');
}
function decodeCursor(raw) {
    if (!raw || typeof raw !== 'string')
        return null;
    try {
        const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
        if (typeof parsed?.createdAt === 'string' &&
            typeof parsed?.id === 'string' &&
            !Number.isNaN(new Date(parsed.createdAt).getTime()) &&
            parsed.id.length > 0) {
            return { createdAt: parsed.createdAt, id: parsed.id };
        }
    }
    catch {
        // Malformed cursor treated cleanly below
    }
    throw new ValidationError('Invalid pagination cursor provided.', 'cursor', undefined, 'INVALID_CURSOR');
}
function sanitizeImageUrl(raw) {
    if (raw === undefined || raw === null)
        return null;
    const trimmed = String(raw).trim();
    if (!trimmed)
        return null;
    if (trimmed.startsWith('https://') ||
        trimmed.startsWith('http://') ||
        trimmed.startsWith('/api/posts/media/') ||
        trimmed.startsWith('/images/')) {
        return trimmed;
    }
    throw new ValidationError('Invalid post image URL. Upload an image through the post uploader.', 'imageUrl', undefined, 'INVALID_IMAGE_URL');
}
function sanitizePostText(raw) {
    if (raw === undefined || raw === null)
        return null;
    const cleaned = String(raw).replace(/\u0000/g, '').trim();
    if (!cleaned)
        return null;
    if (cleaned.length > 1500) {
        throw new ValidationError('Post text must be 1,500 characters or fewer.', 'textContent', undefined, 'POST_TEXT_TOO_LONG');
    }
    return cleaned;
}
function sanitizeActivityCategory(raw) {
    if (!raw)
        return null;
    const upper = String(raw).trim().toUpperCase();
    if (!upper)
        return null;
    if (!ALLOWED_ACTIVITY_CATEGORIES.includes(upper)) {
        throw new ValidationError(`Invalid activity category "${raw}".`, 'activityCategory', undefined, 'INVALID_ACTIVITY_CATEGORY');
    }
    return upper;
}
async function assertApprovedFarmer(farmerUserId) {
    const user = await prisma.user.findUnique({
        where: { id: farmerUserId },
        include: { farmerProfile: true },
    });
    if (!user || user.role !== 'FARMER' || !user.farmerProfile) {
        throw new ForbiddenError('Only registered farmer accounts can publish agricultural activity posts.', 'FARMER_REQUIRED');
    }
    if (!user.isActive || user.farmerProfile.verificationStatus === 'SUSPENDED') {
        throw new ForbiddenError('Your farmer account is currently suspended and cannot publish activity updates.', 'FARMER_SUSPENDED');
    }
    if (user.farmerProfile.verificationStatus !== 'VERIFIED') {
        throw new ForbiddenError('Only verified farmers can publish activity posts. Your farm verification is currently ' +
            user.farmerProfile.verificationStatus.toLowerCase() +
            '.', 'FARMER_NOT_VERIFIED');
    }
    return user;
}
async function resolveFarmerUserId(farmerIdOrProfileId) {
    const profile = await prisma.farmerProfile.findFirst({
        where: {
            OR: [{ userId: farmerIdOrProfileId }, { id: farmerIdOrProfileId }],
        },
        select: { userId: true },
    });
    return profile?.userId ?? null;
}
function formatPostResponse(post, viewerHasLiked, previewComments = []) {
    return {
        id: post.id,
        farmerId: post.farmerId,
        contentType: post.contentType,
        activityCategory: post.activityCategory ?? null,
        textContent: post.textContent ?? null,
        imageUrl: post.imageUrl ?? null,
        status: post.status,
        likeCount: post.likeCount ?? 0,
        commentCount: post.commentCount ?? 0,
        viewerHasLiked,
        moderationReason: post.moderationReason ?? null,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        farmer: {
            id: post.farmer.id,
            fullName: post.farmer.fullName,
            farmName: post.farmer.farmerProfile?.farmName || post.farmer.fullName,
            avatarUrl: post.farmer.userProfile?.avatarUrl ?? null,
            isVerified: post.farmer.farmerProfile?.verificationStatus === 'VERIFIED',
        },
        recentComments: previewComments.map(formatCommentResponse),
    };
}
function formatCommentResponse(c) {
    return {
        id: c.id,
        postId: c.postId,
        authorId: c.authorId,
        content: c.content,
        status: c.status,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        author: {
            id: c.author.id,
            fullName: c.author.fullName,
            role: c.author.role,
            avatarUrl: c.author.userProfile?.avatarUrl ?? null,
            isVerifiedFarmer: c.author.farmerProfile?.verificationStatus === 'VERIFIED',
        },
    };
}
export class PostService {
    /** Upload & validate a single activity image via memory buffer + Cloudinary */
    static async uploadPostImage(farmerId, file) {
        await assertApprovedFarmer(farmerId);
        if (!file || !file.buffer) {
            throw new ValidationError('Please select an image file to upload.', 'file', undefined, 'MISSING_FILE');
        }
        validateFileBuffer(file.buffer, file.originalname, file.mimetype, {
            allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
            maxSizeBytes: 5 * 1024 * 1024,
            fieldName: 'file',
        });
        const uploaded = await uploadToCloudinary(file.buffer, {
            folder: 'agrimarket/posts',
            resourceType: 'image',
            tags: ['farmer_post', `farmer_${farmerId}`],
        });
        let imageUrl = uploaded.secureUrl;
        if (imageUrl.startsWith('/api/onboarding/documents/')) {
            const filename = imageUrl.replace('/api/onboarding/documents/', '');
            imageUrl = `/api/posts/media/${filename}`;
        }
        return {
            imageUrl,
            imagePublicId: uploaded.publicId,
            format: uploaded.format,
            bytes: uploaded.bytes,
        };
    }
    /** Serves fallback in-memory post media for offline/CI test runs only (disabled in production) */
    static getFallbackMediaAsset(filename) {
        if (process.env.NODE_ENV === 'production' || process.env.ALLOW_MEMORY_MEDIA_FALLBACK === 'false') {
            return null;
        }
        if (!filename || !/^[A-Za-z0-9._-]+$/.test(filename) || filename.includes('..')) {
            return null;
        }
        const baseName = filename.replace(/\.[^.]+$/, '');
        return inMemoryAssetStore.get(`agrimarket/posts/${baseName}`) ?? null;
    }
    /** Create a verified farmer TEXT or single-IMAGE post */
    static async createPost(farmerId, input) {
        await assertApprovedFarmer(farmerId);
        const rawType = String(input.contentType || (input.imageUrl ? 'IMAGE' : 'TEXT')).toUpperCase();
        if (rawType !== 'TEXT' && rawType !== 'IMAGE') {
            throw new ValidationError('Post type must be TEXT or IMAGE.', 'contentType', undefined, 'INVALID_CONTENT_TYPE');
        }
        const contentType = rawType;
        const textContent = sanitizePostText(input.textContent);
        const imageUrl = sanitizeImageUrl(input.imageUrl);
        const activityCategory = sanitizeActivityCategory(input.activityCategory);
        if (contentType === 'TEXT') {
            if (!textContent) {
                throw new ValidationError('Please write a farming update before publishing your post.', 'textContent', undefined, 'EMPTY_POST_CONTENT');
            }
            if (imageUrl) {
                throw new ValidationError('Text-only posts cannot include an image URL. Switch contentType to IMAGE.', 'contentType', undefined, 'INVALID_TEXT_POST_COMBINATION');
            }
        }
        if (contentType === 'IMAGE' && !imageUrl) {
            throw new ValidationError('Please upload an image for an image post.', 'imageUrl', undefined, 'MISSING_POST_IMAGE');
        }
        // Duplicate-submission guard inside 20-second window
        const duplicateCutoff = new Date(Date.now() - 20 * 1000);
        const recentDuplicate = await prisma.farmerPost.findFirst({
            where: {
                farmerId,
                contentType,
                textContent,
                imageUrl: contentType === 'IMAGE' ? imageUrl : null,
                status: { not: PostStatus.DELETED },
                createdAt: { gte: duplicateCutoff },
            },
            select: { id: true },
        });
        if (recentDuplicate) {
            throw new ConflictError('This post was just published. Please avoid submitting the same update twice.', 'DUPLICATE_POST');
        }
        const created = await prisma.farmerPost.create({
            data: {
                farmerId,
                contentType,
                activityCategory,
                textContent,
                imageUrl: contentType === 'IMAGE' ? imageUrl : null,
                imagePublicId: contentType === 'IMAGE' ? (input.imagePublicId ? String(input.imagePublicId).trim() : null) : null,
                status: PostStatus.ACTIVE,
            },
            include: {
                farmer: {
                    select: {
                        id: true,
                        fullName: true,
                        userProfile: { select: { avatarUrl: true } },
                        farmerProfile: { select: { farmName: true, verificationStatus: true } },
                    },
                },
            },
        });
        return formatPostResponse(created, false, []);
    }
    /** Cursor-paginated newest-first posts for a farmer profile */
    static async listFarmerPosts(farmerIdOrProfileId, viewerId, options = {}) {
        const farmerUserId = await resolveFarmerUserId(farmerIdOrProfileId);
        if (!farmerUserId) {
            throw new NotFoundError('farmer', 'FARMER_NOT_FOUND');
        }
        const limit = Math.min(25, Math.max(1, Number(options.limit) || 10));
        const cursor = decodeCursor(options.cursor);
        const isOwner = Boolean(viewerId && viewerId === farmerUserId && options.includeModerationForOwner);
        const statusFilter = isOwner
            ? { status: { in: [PostStatus.ACTIVE, PostStatus.HIDDEN, PostStatus.MODERATED] } }
            : { status: PostStatus.ACTIVE, farmer: { isActive: true } };
        const cursorWhere = cursor
            ? {
                OR: [
                    { createdAt: { lt: new Date(cursor.createdAt) } },
                    { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
                ],
            }
            : {};
        const rows = await prisma.farmerPost.findMany({
            where: {
                farmerId: farmerUserId,
                ...statusFilter,
                ...cursorWhere,
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: limit + 1,
            include: {
                farmer: {
                    select: {
                        id: true,
                        fullName: true,
                        userProfile: { select: { avatarUrl: true } },
                        farmerProfile: { select: { farmName: true, verificationStatus: true } },
                    },
                },
                comments: {
                    where: { status: CommentStatus.ACTIVE },
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                    take: 2,
                    include: {
                        author: {
                            select: {
                                id: true,
                                fullName: true,
                                role: true,
                                userProfile: { select: { avatarUrl: true } },
                                farmerProfile: { select: { verificationStatus: true } },
                            },
                        },
                    },
                },
            },
        });
        const hasMore = rows.length > limit;
        const pageRows = hasMore ? rows.slice(0, limit) : rows;
        const lastRow = pageRows[pageRows.length - 1];
        const nextCursor = hasMore && lastRow ? encodeCursor(lastRow.createdAt, lastRow.id) : null;
        // Batch check viewer likes cleanly (zero N+1)
        let likedPostIds = new Set();
        if (viewerId && pageRows.length > 0) {
            const likes = await prisma.postLike.findMany({
                where: {
                    userId: viewerId,
                    postId: { in: pageRows.map((p) => p.id) },
                },
                select: { postId: true },
            });
            likedPostIds = new Set(likes.map((l) => l.postId));
        }
        return {
            items: pageRows.map((p) => formatPostResponse(p, likedPostIds.has(p.id), [...p.comments].reverse())),
            nextCursor,
            hasMore,
        };
    }
    /** Retrieve single active post (or owned post) details */
    static async getPostById(postId, viewerId, viewerRole) {
        const post = await prisma.farmerPost.findUnique({
            where: { id: postId },
            include: {
                farmer: {
                    select: {
                        id: true,
                        fullName: true,
                        isActive: true,
                        userProfile: { select: { avatarUrl: true } },
                        farmerProfile: { select: { farmName: true, verificationStatus: true } },
                    },
                },
                comments: {
                    where: { status: CommentStatus.ACTIVE },
                    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                    take: 5,
                    include: {
                        author: {
                            select: {
                                id: true,
                                fullName: true,
                                role: true,
                                userProfile: { select: { avatarUrl: true } },
                                farmerProfile: { select: { verificationStatus: true } },
                            },
                        },
                    },
                },
            },
        });
        if (!post) {
            throw new NotFoundError('post', 'POST_NOT_FOUND');
        }
        const isAdmin = viewerRole === 'ADMIN' || viewerRole === 'SUPERADMIN';
        const isOwner = Boolean(viewerId && viewerId === post.farmerId);
        if (post.status !== PostStatus.ACTIVE && !isAdmin && !(isOwner && post.status !== PostStatus.DELETED)) {
            throw new NotFoundError('post', 'POST_NOT_FOUND');
        }
        const viewerLike = viewerId
            ? await prisma.postLike.findUnique({
                where: { postId_userId: { postId, userId: viewerId } },
                select: { id: true },
            })
            : null;
        return formatPostResponse(post, Boolean(viewerLike), post.comments);
    }
    /** Edit own post (strict owner authorization; blocks deleted/moderated posts) */
    static async updatePost(farmerId, postId, input) {
        const existing = await prisma.farmerPost.findUnique({ where: { id: postId } });
        if (!existing || existing.status === PostStatus.DELETED) {
            throw new NotFoundError('post', 'POST_NOT_FOUND');
        }
        if (existing.farmerId !== farmerId) {
            throw new ForbiddenError('You can only edit your own agricultural posts.', 'POST_OWNERSHIP_REQUIRED');
        }
        if (existing.status === PostStatus.MODERATED) {
            throw new BusinessRuleError('This post was moderated by an administrator and cannot be edited.', 'POST_MODERATED', undefined, 403);
        }
        const nextText = input.textContent !== undefined ? sanitizePostText(input.textContent) : existing.textContent;
        const nextImageUrl = existing.contentType === PostContentType.IMAGE
            ? input.imageUrl !== undefined
                ? sanitizeImageUrl(input.imageUrl)
                : existing.imageUrl
            : null;
        const nextActivity = input.activityCategory !== undefined
            ? sanitizeActivityCategory(input.activityCategory)
            : existing.activityCategory;
        if (existing.contentType === PostContentType.TEXT && !nextText) {
            throw new ValidationError('Text post content cannot be empty.', 'textContent', undefined, 'EMPTY_POST_CONTENT');
        }
        if (existing.contentType === PostContentType.IMAGE && !nextImageUrl) {
            throw new ValidationError('Image post must keep a valid image.', 'imageUrl', undefined, 'MISSING_POST_IMAGE');
        }
        const updated = await prisma.farmerPost.update({
            where: { id: postId },
            data: {
                textContent: nextText,
                imageUrl: nextImageUrl,
                ...(input.imagePublicId !== undefined ? { imagePublicId: input.imagePublicId } : {}),
                activityCategory: nextActivity,
            },
            include: {
                farmer: {
                    select: {
                        id: true,
                        fullName: true,
                        userProfile: { select: { avatarUrl: true } },
                        farmerProfile: { select: { farmName: true, verificationStatus: true } },
                    },
                },
            },
        });
        const liked = await prisma.postLike.findUnique({
            where: { postId_userId: { postId, userId: farmerId } },
            select: { id: true },
        });
        return formatPostResponse(updated, Boolean(liked), []);
    }
    /** Soft delete own post preserving moderation/report audit trail */
    static async deletePost(farmerId, postId) {
        const existing = await prisma.farmerPost.findUnique({ where: { id: postId } });
        if (!existing || existing.status === PostStatus.DELETED) {
            throw new NotFoundError('post', 'POST_NOT_FOUND');
        }
        if (existing.farmerId !== farmerId) {
            throw new ForbiddenError('You can only delete your own agricultural posts.', 'POST_OWNERSHIP_REQUIRED');
        }
        await prisma.farmerPost.update({
            where: { id: postId },
            data: {
                status: PostStatus.DELETED,
                deletedAt: new Date(),
            },
        });
        return { id: postId, deleted: true };
    }
    /** Idempotent or toggle like on an active post with transactional count sync */
    static async setLikeState(userId, postId, mode = 'toggle') {
        const post = await prisma.farmerPost.findUnique({
            where: { id: postId },
            select: { id: true, farmerId: true, status: true, textContent: true },
        });
        if (!post || post.status !== PostStatus.ACTIVE) {
            throw new NotFoundError('post', 'POST_NOT_FOUND');
        }
        const result = await prisma.$transaction(async (tx) => {
            const existing = await tx.postLike.findUnique({
                where: { postId_userId: { postId, userId } },
                select: { id: true },
            });
            let likedNow = Boolean(existing);
            let newlyCreatedLike = false;
            if (mode === 'like' || (mode === 'toggle' && !existing)) {
                if (!existing) {
                    const inserted = await tx.postLike.createMany({
                        data: [{ postId, userId }],
                        skipDuplicates: true,
                    });
                    newlyCreatedLike = inserted.count > 0;
                }
                likedNow = true;
            }
            else if (mode === 'unlike' || (mode === 'toggle' && existing)) {
                if (existing) {
                    await tx.postLike.deleteMany({ where: { postId, userId } });
                }
                likedNow = false;
            }
            const exactCount = await tx.postLike.count({ where: { postId } });
            await tx.farmerPost.update({
                where: { id: postId },
                data: { likeCount: exactCount },
            });
            return { liked: likedNow, likeCount: exactCount, newlyCreatedLike };
        });
        // Throttled engagement notification (prevents like/unlike spam floods)
        if (result.newlyCreatedLike && userId !== post.farmerId) {
            const dedupeSince = new Date(Date.now() - 12 * 60 * 60 * 1000);
            const [actor, recentNotif] = await Promise.all([
                prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } }),
                prisma.notification.findFirst({
                    where: {
                        userId: post.farmerId,
                        type: 'POST_LIKED',
                        createdAt: { gte: dedupeSince },
                        metadata: { path: ['postId'], equals: postId },
                    },
                    select: { id: true },
                }),
            ]);
            if (!recentNotif) {
                await prisma.notification
                    .create({
                    data: {
                        userId: post.farmerId,
                        type: 'POST_LIKED',
                        channel: 'IN_APP',
                        status: 'SENT',
                        title: 'New Like on Your Farm Update',
                        message: `${actor?.fullName || 'A marketplace member'} liked your farm activity update.`,
                        metadata: { postId, actorId: userId },
                    },
                })
                    .catch(() => undefined);
            }
        }
        return {
            postId,
            liked: result.liked,
            viewerHasLiked: result.liked,
            likeCount: result.likeCount,
        };
    }
    /** Cursor-paginated chronological comments for a post */
    static async listComments(postId, options = {}) {
        const post = await prisma.farmerPost.findUnique({
            where: { id: postId },
            select: { id: true, status: true },
        });
        if (!post || post.status !== PostStatus.ACTIVE) {
            throw new NotFoundError('post', 'POST_NOT_FOUND');
        }
        const limit = Math.min(30, Math.max(1, Number(options.limit) || 10));
        const cursor = decodeCursor(options.cursor);
        const cursorWhere = cursor
            ? {
                OR: [
                    { createdAt: { gt: new Date(cursor.createdAt) } },
                    { createdAt: new Date(cursor.createdAt), id: { gt: cursor.id } },
                ],
            }
            : {};
        const rows = await prisma.postComment.findMany({
            where: {
                postId,
                status: CommentStatus.ACTIVE,
                ...cursorWhere,
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: limit + 1,
            include: {
                author: {
                    select: {
                        id: true,
                        fullName: true,
                        role: true,
                        userProfile: { select: { avatarUrl: true } },
                        farmerProfile: { select: { verificationStatus: true } },
                    },
                },
            },
        });
        const hasMore = rows.length > limit;
        const pageRows = hasMore ? rows.slice(0, limit) : rows;
        const lastRow = pageRows[pageRows.length - 1];
        return {
            items: pageRows.map(formatCommentResponse),
            nextCursor: hasMore && lastRow ? encodeCursor(lastRow.createdAt, lastRow.id) : null,
            hasMore,
        };
    }
    /** Add validated flat comment on an active farmer post */
    static async createComment(userId, postId, rawContent) {
        const content = String(rawContent || '').replace(/\u0000/g, '').trim();
        if (!content) {
            throw new ValidationError('Comment cannot be empty.', 'content', undefined, 'EMPTY_COMMENT');
        }
        if (content.length > 1000) {
            throw new ValidationError('Comment must be 1,000 characters or fewer.', 'content', undefined, 'COMMENT_TOO_LONG');
        }
        const post = await prisma.farmerPost.findUnique({
            where: { id: postId },
            select: { id: true, farmerId: true, status: true },
        });
        if (!post || post.status !== PostStatus.ACTIVE) {
            throw new NotFoundError('post', 'POST_NOT_FOUND');
        }
        const spamWindow = new Date(Date.now() - 30 * 1000);
        const duplicate = await prisma.postComment.findFirst({
            where: {
                postId,
                authorId: userId,
                content,
                status: CommentStatus.ACTIVE,
                createdAt: { gte: spamWindow },
            },
            select: { id: true },
        });
        if (duplicate) {
            throw new ConflictError('Duplicate comment detected. Please wait briefly before reposting.', 'DUPLICATE_COMMENT');
        }
        const created = await prisma.$transaction(async (tx) => {
            const comment = await tx.postComment.create({
                data: {
                    postId,
                    authorId: userId,
                    content,
                    status: CommentStatus.ACTIVE,
                },
                include: {
                    author: {
                        select: {
                            id: true,
                            fullName: true,
                            role: true,
                            userProfile: { select: { avatarUrl: true } },
                            farmerProfile: { select: { verificationStatus: true } },
                        },
                    },
                },
            });
            const exactCount = await tx.postComment.count({
                where: { postId, status: CommentStatus.ACTIVE },
            });
            await tx.farmerPost.update({
                where: { id: postId },
                data: { commentCount: exactCount },
            });
            return { comment, commentCount: exactCount };
        });
        // Notify post farmer cleanly when another user comments
        if (userId !== post.farmerId) {
            const recentWindow = new Date(Date.now() - 2 * 60 * 1000);
            const recentNotif = await prisma.notification.findFirst({
                where: {
                    userId: post.farmerId,
                    type: 'POST_COMMENTED',
                    createdAt: { gte: recentWindow },
                    metadata: { path: ['postId'], equals: postId },
                },
                select: { id: true },
            });
            if (!recentNotif) {
                await prisma.notification
                    .create({
                    data: {
                        userId: post.farmerId,
                        type: 'POST_COMMENTED',
                        channel: 'IN_APP',
                        status: 'SENT',
                        title: 'New Comment on Your Farm Post',
                        message: `${created.comment.author.fullName} commented on your activity post: "${content.slice(0, 70)}${content.length > 70 ? '...' : ''}"`,
                        metadata: { postId, commentId: created.comment.id, actorId: userId },
                    },
                })
                    .catch(() => undefined);
            }
        }
        return {
            comment: formatCommentResponse(created.comment),
            commentCount: created.commentCount,
        };
    }
    /** Delete own comment, or allow post owner farmer / admin to moderate inappropriate comment */
    static async deleteComment(actorId, actorRole, commentId) {
        const comment = await prisma.postComment.findUnique({
            where: { id: commentId },
            include: { post: { select: { id: true, farmerId: true } } },
        });
        if (!comment || comment.status === CommentStatus.DELETED) {
            throw new NotFoundError('comment', 'COMMENT_NOT_FOUND');
        }
        const isCommentAuthor = comment.authorId === actorId;
        const isPostFarmer = comment.post.farmerId === actorId;
        const isAdmin = actorRole === 'ADMIN' || actorRole === 'SUPERADMIN';
        if (!isCommentAuthor && !isPostFarmer && !isAdmin) {
            throw new ForbiddenError('You are not authorized to remove or moderate this comment.', 'COMMENT_FORBIDDEN');
        }
        const nextStatus = isCommentAuthor
            ? CommentStatus.DELETED
            : isAdmin
                ? CommentStatus.MODERATED
                : CommentStatus.HIDDEN;
        const result = await prisma.$transaction(async (tx) => {
            await tx.postComment.update({
                where: { id: commentId },
                data: {
                    status: nextStatus,
                    ...(isCommentAuthor
                        ? { deletedAt: new Date() }
                        : {
                            moderatedById: actorId,
                            moderatedAt: new Date(),
                            moderationReason: isAdmin ? 'Removed by administrator moderation' : 'Hidden by farm post owner',
                        }),
                },
            });
            const exactCount = await tx.postComment.count({
                where: { postId: comment.postId, status: CommentStatus.ACTIVE },
            });
            await tx.farmerPost.update({
                where: { id: comment.postId },
                data: { commentCount: exactCount },
            });
            return { id: commentId, postId: comment.postId, status: nextStatus, commentCount: exactCount };
        });
        return result;
    }
}
//# sourceMappingURL=post.service.js.map
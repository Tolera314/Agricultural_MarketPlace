export declare const ALLOWED_ACTIVITY_CATEGORIES: readonly ["LAND_PREPARATION", "PLANTING", "IRRIGATION", "FERTILIZING", "CROP_MANAGEMENT", "HARVESTING", "PRODUCT_PREPARATION", "PROGRESS", "GENERAL"];
export type ActivityCategory = (typeof ALLOWED_ACTIVITY_CATEGORIES)[number];
export declare class PostService {
    /** Upload & validate a single activity image via memory buffer + Cloudinary */
    static uploadPostImage(farmerId: string, file?: {
        buffer: Buffer;
        originalname: string;
        mimetype: string;
    }): Promise<{
        imageUrl: string;
        imagePublicId: string;
        format: string;
        bytes: number;
    }>;
    /** Serves fallback in-memory post media for offline/CI test runs only (disabled in production) */
    static getFallbackMediaAsset(filename: string): {
        buffer: Buffer;
        mime: string;
        bytes: number;
        createdAt: string;
    } | null;
    /** Create a verified farmer TEXT or single-IMAGE post */
    static createPost(farmerId: string, input: {
        contentType?: string;
        textContent?: string | null;
        imageUrl?: string | null;
        imagePublicId?: string | null;
        activityCategory?: string | null;
    }): Promise<{
        id: any;
        farmerId: any;
        contentType: any;
        activityCategory: any;
        textContent: any;
        imageUrl: any;
        status: any;
        likeCount: any;
        commentCount: any;
        viewerHasLiked: boolean;
        moderationReason: any;
        createdAt: any;
        updatedAt: any;
        farmer: {
            id: any;
            fullName: any;
            farmName: any;
            avatarUrl: any;
            isVerified: boolean;
        };
        recentComments: {
            id: any;
            postId: any;
            authorId: any;
            content: any;
            status: any;
            createdAt: any;
            updatedAt: any;
            author: {
                id: any;
                fullName: any;
                role: any;
                avatarUrl: any;
                isVerifiedFarmer: boolean;
            };
        }[];
    }>;
    /** Cursor-paginated newest-first posts for a farmer profile */
    static listFarmerPosts(farmerIdOrProfileId: string, viewerId: string | null, options?: {
        cursor?: string | null;
        limit?: number;
        includeModerationForOwner?: boolean;
    }): Promise<{
        items: {
            id: any;
            farmerId: any;
            contentType: any;
            activityCategory: any;
            textContent: any;
            imageUrl: any;
            status: any;
            likeCount: any;
            commentCount: any;
            viewerHasLiked: boolean;
            moderationReason: any;
            createdAt: any;
            updatedAt: any;
            farmer: {
                id: any;
                fullName: any;
                farmName: any;
                avatarUrl: any;
                isVerified: boolean;
            };
            recentComments: {
                id: any;
                postId: any;
                authorId: any;
                content: any;
                status: any;
                createdAt: any;
                updatedAt: any;
                author: {
                    id: any;
                    fullName: any;
                    role: any;
                    avatarUrl: any;
                    isVerifiedFarmer: boolean;
                };
            }[];
        }[];
        nextCursor: string | null;
        hasMore: boolean;
    }>;
    /** Retrieve single active post (or owned post) details */
    static getPostById(postId: string, viewerId: string | null, viewerRole?: string): Promise<{
        id: any;
        farmerId: any;
        contentType: any;
        activityCategory: any;
        textContent: any;
        imageUrl: any;
        status: any;
        likeCount: any;
        commentCount: any;
        viewerHasLiked: boolean;
        moderationReason: any;
        createdAt: any;
        updatedAt: any;
        farmer: {
            id: any;
            fullName: any;
            farmName: any;
            avatarUrl: any;
            isVerified: boolean;
        };
        recentComments: {
            id: any;
            postId: any;
            authorId: any;
            content: any;
            status: any;
            createdAt: any;
            updatedAt: any;
            author: {
                id: any;
                fullName: any;
                role: any;
                avatarUrl: any;
                isVerifiedFarmer: boolean;
            };
        }[];
    }>;
    /** Edit own post (strict owner authorization; blocks deleted/moderated posts) */
    static updatePost(farmerId: string, postId: string, input: {
        textContent?: string | null;
        imageUrl?: string | null;
        imagePublicId?: string | null;
        activityCategory?: string | null;
    }): Promise<{
        id: any;
        farmerId: any;
        contentType: any;
        activityCategory: any;
        textContent: any;
        imageUrl: any;
        status: any;
        likeCount: any;
        commentCount: any;
        viewerHasLiked: boolean;
        moderationReason: any;
        createdAt: any;
        updatedAt: any;
        farmer: {
            id: any;
            fullName: any;
            farmName: any;
            avatarUrl: any;
            isVerified: boolean;
        };
        recentComments: {
            id: any;
            postId: any;
            authorId: any;
            content: any;
            status: any;
            createdAt: any;
            updatedAt: any;
            author: {
                id: any;
                fullName: any;
                role: any;
                avatarUrl: any;
                isVerifiedFarmer: boolean;
            };
        }[];
    }>;
    /** Soft delete own post preserving moderation/report audit trail */
    static deletePost(farmerId: string, postId: string): Promise<{
        id: string;
        deleted: boolean;
    }>;
    /** Idempotent or toggle like on an active post with transactional count sync */
    static setLikeState(userId: string, postId: string, mode?: 'toggle' | 'like' | 'unlike'): Promise<{
        postId: string;
        liked: boolean;
        viewerHasLiked: boolean;
        likeCount: number;
    }>;
    /** Cursor-paginated chronological comments for a post */
    static listComments(postId: string, options?: {
        cursor?: string | null;
        limit?: number;
    }): Promise<{
        items: {
            id: any;
            postId: any;
            authorId: any;
            content: any;
            status: any;
            createdAt: any;
            updatedAt: any;
            author: {
                id: any;
                fullName: any;
                role: any;
                avatarUrl: any;
                isVerifiedFarmer: boolean;
            };
        }[];
        nextCursor: string | null;
        hasMore: boolean;
    }>;
    /** Add validated flat comment on an active farmer post */
    static createComment(userId: string, postId: string, rawContent: string): Promise<{
        comment: {
            id: any;
            postId: any;
            authorId: any;
            content: any;
            status: any;
            createdAt: any;
            updatedAt: any;
            author: {
                id: any;
                fullName: any;
                role: any;
                avatarUrl: any;
                isVerifiedFarmer: boolean;
            };
        };
        commentCount: number;
    }>;
    /** Delete own comment, or allow post owner farmer / admin to moderate inappropriate comment */
    static deleteComment(actorId: string, actorRole: string, commentId: string): Promise<{
        id: string;
        postId: string;
        status: "HIDDEN" | "MODERATED" | "DELETED";
        commentCount: number;
    }>;
}
//# sourceMappingURL=post.service.d.ts.map
import { PostService } from '../services/post.service.js';
export async function uploadPostImage(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const data = await PostService.uploadPostImage(farmerId, req.file);
        return res.status(201).json({
            success: true,
            message: 'Activity image uploaded successfully.',
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function servePostFallbackMedia(req, res, next) {
    try {
        const filename = String(req.params.filename || '');
        const asset = PostService.getFallbackMediaAsset(filename);
        if (!asset) {
            return res.status(404).json({
                success: false,
                error: { message: 'Image asset not found.' },
            });
        }
        res.setHeader('Content-Type', asset.mime);
        res.setHeader('Content-Length', asset.bytes);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        return res.end(asset.buffer);
    }
    catch (err) {
        return next(err);
    }
}
export async function createPost(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const { contentType, textContent, imageUrl, imagePublicId, activityCategory } = req.body || {};
        const post = await PostService.createPost(farmerId, {
            contentType,
            textContent,
            imageUrl,
            imagePublicId,
            activityCategory,
        });
        return res.status(201).json({
            success: true,
            message: 'Your post was published successfully.',
            data: post,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function getFarmerPosts(req, res, next) {
    try {
        const farmerId = String(req.params.farmerId || '');
        const viewerId = req.auth?.sub || null;
        const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : null;
        const limit = req.query.limit ? Number(req.query.limit) : 10;
        const data = await PostService.listFarmerPosts(farmerId, viewerId, {
            cursor,
            limit,
        });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function getMyPosts(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : null;
        const limit = req.query.limit ? Number(req.query.limit) : 10;
        const data = await PostService.listFarmerPosts(farmerId, farmerId, {
            cursor,
            limit,
            includeModerationForOwner: true,
        });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function getPostDetails(req, res, next) {
    try {
        const postId = String(req.params.postId || '');
        const viewerId = req.auth?.sub || null;
        const viewerRole = req.auth?.role;
        const post = await PostService.getPostById(postId, viewerId, viewerRole);
        return res.json({ success: true, data: post });
    }
    catch (err) {
        return next(err);
    }
}
export async function updatePost(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const postId = String(req.params.postId || '');
        const { textContent, imageUrl, imagePublicId, activityCategory } = req.body || {};
        const updated = await PostService.updatePost(farmerId, postId, {
            textContent,
            imageUrl,
            imagePublicId,
            activityCategory,
        });
        return res.json({
            success: true,
            message: 'Your post was updated successfully.',
            data: updated,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function deletePost(req, res, next) {
    try {
        const farmerId = req.auth.sub;
        const postId = String(req.params.postId || '');
        const result = await PostService.deletePost(farmerId, postId);
        return res.json({
            success: true,
            message: 'Post deleted successfully.',
            data: result,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function togglePostLike(req, res, next) {
    try {
        const userId = req.auth.sub;
        const postId = String(req.params.postId || '');
        const data = await PostService.setLikeState(userId, postId, 'toggle');
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function likePost(req, res, next) {
    try {
        const userId = req.auth.sub;
        const postId = String(req.params.postId || '');
        const data = await PostService.setLikeState(userId, postId, 'like');
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function unlikePost(req, res, next) {
    try {
        const userId = req.auth.sub;
        const postId = String(req.params.postId || '');
        const data = await PostService.setLikeState(userId, postId, 'unlike');
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function getPostComments(req, res, next) {
    try {
        const postId = String(req.params.postId || '');
        const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : null;
        const limit = req.query.limit ? Number(req.query.limit) : 10;
        const data = await PostService.listComments(postId, { cursor, limit });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function createPostComment(req, res, next) {
    try {
        const userId = req.auth.sub;
        const postId = String(req.params.postId || '');
        const content = req.body?.content;
        const data = await PostService.createComment(userId, postId, content);
        return res.status(201).json({
            success: true,
            message: 'Comment added successfully.',
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
export async function deletePostComment(req, res, next) {
    try {
        const actorId = req.auth.sub;
        const actorRole = req.auth.role;
        const commentId = String(req.params.commentId || '');
        const data = await PostService.deleteComment(actorId, actorRole, commentId);
        return res.json({
            success: true,
            message: data.status === 'DELETED' ? 'Comment deleted.' : 'Comment removed by moderation.',
            data,
        });
    }
    catch (err) {
        return next(err);
    }
}
//# sourceMappingURL=post.controller.js.map
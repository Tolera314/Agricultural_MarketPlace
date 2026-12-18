import { Router } from 'express';
import { requireAuth, requireRole, optionalAuth } from '../middleware/requireAuth.js';
import { handleSingleUpload, uploadMemoryImage } from '../middleware/upload.js';
import {
  postRateLimiter,
  socialInteractionRateLimiter,
} from '../middleware/rateLimiter.js';
import {
  uploadPostImage,
  servePostFallbackMedia,
  createPost,
  getFarmerPosts,
  getMyPosts,
  getPostDetails,
  updatePost,
  deletePost,
  togglePostLike,
  likePost,
  unlikePost,
  getPostComments,
  createPostComment,
  deletePostComment,
} from '../controllers/post.controller.js';

const router = Router();

// Public fallback asset download for local/CI post uploads
router.get('/media/:filename', servePostFallbackMedia);

// Farmer activity authoring & management
router.get('/my', requireAuth, requireRole('FARMER'), getMyPosts);
router.post(
  '/upload-image',
  requireAuth,
  requireRole('FARMER'),
  postRateLimiter,
  handleSingleUpload('file', uploadMemoryImage),
  uploadPostImage
);
router.post('/', requireAuth, requireRole('FARMER'), postRateLimiter, createPost);
router.patch('/:postId', requireAuth, requireRole('FARMER'), postRateLimiter, updatePost);
router.delete('/:postId', requireAuth, requireRole('FARMER'), deletePost);

// Public / optionalAuth reading of farmer posts & comments
router.get('/farmer/:farmerId', optionalAuth, getFarmerPosts);
router.get('/:postId', optionalAuth, getPostDetails);
router.get('/:postId/comments', optionalAuth, getPostComments);

// Authenticated engagement (likes & flat comments)
router.post('/:postId/toggle-like', requireAuth, socialInteractionRateLimiter, togglePostLike);
router.post('/:postId/like', requireAuth, socialInteractionRateLimiter, likePost);
router.delete('/:postId/like', requireAuth, socialInteractionRateLimiter, unlikePost);
router.post('/:postId/comments', requireAuth, socialInteractionRateLimiter, createPostComment);
router.delete('/comments/:commentId', requireAuth, socialInteractionRateLimiter, deletePostComment);

export default router;

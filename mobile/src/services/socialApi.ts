import { ApiResponse } from '../types';
import { apiFetch, appendUploadFile } from './api';

export interface FarmerPostItem {
  id: string;
  farmerId: string;
  contentType: 'TEXT' | 'IMAGE';
  textContent?: string | null;
  imageUrl?: string | null;
  likesCount?: number;
  commentsCount?: number;
  likedByMe?: boolean;
  isLiked?: boolean;
  activityCategory?: string | null;
  createdAt: string;
}

export interface RatingSummaryPayload {
  averageRating: number | null;
  totalReviews: number;
  distribution?: Record<string, number>;
}

export interface RatingReviewItem {
  id: string;
  rating: number;
  review?: string | null;
  createdAt: string;
  customer?: { fullName?: string | null } | null;
}

export interface OrderRatingEligibility {
  eligible: boolean;
  farmer?: {
    targetUserId: string;
    name?: string;
    canRate: boolean;
    alreadyRated?: boolean;
  } | null;
  deliveryWorker?: {
    targetUserId: string;
    name?: string;
    canRate: boolean;
    alreadyRated?: boolean;
  } | null;
}

export interface FarmerPostComment {
  id: string;
  postId: string;
  authorId: string;
  content: string;
  createdAt: string;
  author?: { id?: string; fullName?: string | null; role?: string | null } | null;
}

export type ReportTargetType = 'FARMER' | 'DELIVERY_WORKER' | 'POST' | 'COMMENT';

export const ACTIVITY_CATEGORIES = [
  'LAND_PREPARATION',
  'PLANTING',
  'IRRIGATION',
  'FERTILIZING',
  'CROP_MANAGEMENT',
  'HARVESTING',
  'PRODUCT_PREPARATION',
  'PROGRESS',
  'GENERAL',
] as const;

export type FarmerPostPayload = {
  contentType?: 'TEXT' | 'IMAGE';
  textContent?: string | null;
  imageUrl?: string | null;
  imagePublicId?: string | null;
  activityCategory?: string | null;
};

export const socialApi = {
  uploadPostImage: async (fileUri: string, fileName: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    appendUploadFile(form, 'file', { uri: fileUri, name: fileName, type: mimeType });
    return apiFetch<ApiResponse<{ imageUrl?: string; imagePublicId?: string }>>(
      '/api/posts/upload-image',
      { method: 'POST', body: form }
    );
  },

  createPost: (payload: FarmerPostPayload) =>
    apiFetch<ApiResponse<FarmerPostItem>>('/api/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyPosts: (cursor?: string | null, limit = 20) => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (cursor) q.set('cursor', cursor);
    return apiFetch<ApiResponse<{ posts?: FarmerPostItem[]; items?: FarmerPostItem[]; nextCursor?: string | null }>>(
      `/api/posts/my?${q.toString()}`
    );
  },

  updatePost: (postId: string, payload: FarmerPostPayload) =>
    apiFetch<ApiResponse<FarmerPostItem>>(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deletePost: (postId: string) =>
    apiFetch<ApiResponse<{ id?: string; status?: string }>>(
      `/api/posts/${encodeURIComponent(postId)}`,
      { method: 'DELETE' }
    ),

  getFarmerPosts: (farmerId: string, cursor?: string, limit = 10) => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (cursor) q.set('cursor', cursor);
    return apiFetch<ApiResponse<{ posts?: FarmerPostItem[]; items?: FarmerPostItem[]; nextCursor?: string | null }>>(
      `/api/posts/farmer/${encodeURIComponent(farmerId)}?${q.toString()}`,
      {},
      { auth: false }
    );
  },

  togglePostLike: (postId: string) =>
    apiFetch<ApiResponse<{ liked?: boolean; likesCount?: number }>>(
      `/api/posts/${encodeURIComponent(postId)}/toggle-like`,
      { method: 'POST' }
    ),

  getPostComments: (postId: string, limit = 20) =>
    apiFetch<ApiResponse<{ comments?: FarmerPostComment[]; items?: FarmerPostComment[]; nextCursor?: string | null }>>(
      `/api/posts/${encodeURIComponent(postId)}/comments?limit=${limit}`,
      {},
      { auth: false }
    ),

  createPostComment: (postId: string, content: string) =>
    apiFetch<ApiResponse<{ comment?: FarmerPostComment } & Partial<FarmerPostComment>>>(
      `/api/posts/${encodeURIComponent(postId)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      }
    ),

  deletePostComment: (commentId: string) =>
    apiFetch<ApiResponse<null>>(
      `/api/posts/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    ),

  getFarmerRatings: (farmerId: string, page = 1, limit = 10) =>
    apiFetch<ApiResponse<{ summary?: RatingSummaryPayload; reviews?: RatingReviewItem[] }>>(
      `/api/ratings/farmers/${encodeURIComponent(farmerId)}?page=${page}&limit=${limit}`,
      {},
      { auth: false }
    ),

  getOrderRatingEligibility: (orderId: string) =>
    apiFetch<ApiResponse<OrderRatingEligibility>>(
      `/api/ratings/eligibility/${encodeURIComponent(orderId)}`
    ),

  submitFarmerRating: (payload: { orderId: string; targetUserId: string; rating: number; review?: string }) =>
    apiFetch<ApiResponse<{ id: string }>>('/api/ratings/farmer', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitDeliveryWorkerRating: (payload: { orderId: string; targetUserId: string; rating: number; review?: string }) =>
    apiFetch<ApiResponse<{ id: string }>>('/api/ratings/delivery-worker', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitReport: (payload: {
    targetType: ReportTargetType;
    targetId: string;
    reason: string;
    explanation?: string;
    relatedOrderId?: string;
  }) =>
    apiFetch<ApiResponse<{ id: string }>>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

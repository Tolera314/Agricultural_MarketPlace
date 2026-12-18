'use client';

import { requestApi, resolveBackendMediaUrl } from './apiClient';
import { compressDocumentImage } from './imageCompressor';

export type ActivityCategory =
  | 'LAND_PREPARATION'
  | 'PLANTING'
  | 'IRRIGATION'
  | 'FERTILIZING'
  | 'CROP_MANAGEMENT'
  | 'HARVESTING'
  | 'PRODUCT_PREPARATION'
  | 'PROGRESS'
  | 'GENERAL';

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  LAND_PREPARATION: 'Land Preparation',
  PLANTING: 'Planting & Sowing',
  IRRIGATION: 'Irrigation',
  FERTILIZING: 'Fertilizer Application',
  CROP_MANAGEMENT: 'Crop Management',
  HARVESTING: 'Harvesting',
  PRODUCT_PREPARATION: 'Product Preparation',
  PROGRESS: 'Production Progress',
  GENERAL: 'Farm Update',
};

export interface PostCommentItem {
  id: string;
  postId: string;
  authorId: string;
  content: string;
  status: 'ACTIVE' | 'DELETED' | 'MODERATED';
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    fullName: string;
    role: string;
    avatarUrl: string | null;
    isVerifiedFarmer?: boolean;
  };
}

export interface FarmerPostItem {
  id: string;
  farmerId: string;
  contentType: 'TEXT' | 'IMAGE';
  activityCategory: ActivityCategory | null;
  textContent: string | null;
  imageUrl: string | null;
  status: 'ACTIVE' | 'HIDDEN' | 'DELETED' | 'MODERATED';
  likeCount: number;
  commentCount: number;
  viewerHasLiked: boolean;
  moderationReason?: string | null;
  createdAt: string;
  updatedAt: string;
  farmer: {
    id: string;
    fullName: string;
    farmName: string;
    avatarUrl: string | null;
    isVerified: boolean;
  };
  recentComments: PostCommentItem[];
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export { resolveBackendMediaUrl };

export const socialApi = {
  async uploadPostImage(file: File): Promise<{ imageUrl: string; imagePublicId: string; format: string; bytes: number }> {
    const compressed = await compressDocumentImage(file, 1600, 0.82);
    const fd = new FormData();
    fd.append('file', compressed.file);
    return requestApi('/api/posts/upload-image', {
      method: 'POST',
      body: fd,
    });
  },

  createPost(payload: {
    contentType: 'TEXT' | 'IMAGE';
    textContent?: string | null;
    imageUrl?: string | null;
    imagePublicId?: string | null;
    activityCategory?: ActivityCategory | null;
  }): Promise<FarmerPostItem> {
    return requestApi('/api/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMyPosts(params?: { cursor?: string | null; limit?: number }): Promise<CursorPage<FarmerPostItem>> {
    const q = new URLSearchParams();
    if (params?.cursor) q.set('cursor', params.cursor);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return requestApi(`/api/posts/my${qs}`);
  },

  getFarmerPosts(farmerId: string, params?: { cursor?: string | null; limit?: number }): Promise<CursorPage<FarmerPostItem>> {
    const q = new URLSearchParams();
    if (params?.cursor) q.set('cursor', params.cursor);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return requestApi(`/api/posts/farmer/${encodeURIComponent(farmerId)}${qs}`);
  },

  getPostDetails(postId: string): Promise<FarmerPostItem> {
    return requestApi(`/api/posts/${encodeURIComponent(postId)}`);
  },

  updatePost(
    postId: string,
    payload: {
      textContent?: string | null;
      imageUrl?: string | null;
      imagePublicId?: string | null;
      activityCategory?: ActivityCategory | null;
    }
  ): Promise<FarmerPostItem> {
    return requestApi(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deletePost(postId: string): Promise<{ id: string; status: string }> {
    return requestApi(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    });
  },

  toggleLike(postId: string): Promise<{ postId: string; liked: boolean; likeCount: number }> {
    return requestApi(`/api/posts/${encodeURIComponent(postId)}/toggle-like`, {
      method: 'POST',
    });
  },

  getComments(postId: string, params?: { cursor?: string | null; limit?: number }): Promise<CursorPage<PostCommentItem>> {
    const q = new URLSearchParams();
    if (params?.cursor) q.set('cursor', params.cursor);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return requestApi(`/api/posts/${encodeURIComponent(postId)}/comments${qs}`);
  },

  addComment(postId: string, content: string): Promise<{ comment: PostCommentItem; commentCount: number }> {
    return requestApi(`/api/posts/${encodeURIComponent(postId)}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },

  deleteComment(commentId: string): Promise<{ id: string; postId: string; status: string; commentCount: number }> {
    return requestApi(`/api/posts/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
    });
  },
};

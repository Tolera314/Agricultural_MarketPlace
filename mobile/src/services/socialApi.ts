import {
  ActivityCategory,
  ApiResponse,
  ReportReasonCategory,
  ReportTargetType,
} from '../types';
import { apiFetch, appendUploadFile } from './api';

export type { ReportReasonCategory, ReportTargetType };

export const REPORT_REASON_OPTIONS: readonly {
  value: ReportReasonCategory;
  label: string;
  description: string;
}[] = [
  {
    value: 'FRAUD_OR_SUSPICIOUS',
    label: 'Fraud or suspicious activity',
    description: 'Requests for off-platform payments, fake listings, or deceptive conduct.',
  },
  {
    value: 'FAKE_PRODUCE',
    label: 'Misrepresented or fake produce',
    description: 'Produce quality, weight, or origin does not match what was advertised.',
  },
  {
    value: 'DELIVERY_MISCONDUCT',
    label: 'Delivery misconduct',
    description: 'Improper cargo handling, skipped stops, or OTP/COD violation.',
  },
  {
    value: 'MISLEADING_INFO',
    label: 'Misleading farm or pricing information',
    description: 'Inaccurate harvest photos, location claims, or hidden charges.',
  },
  {
    value: 'UNPROFESSIONAL_BEHAVIOR',
    label: 'Unprofessional behavior',
    description: 'Rude, uncooperative, or unsafe conduct during pickup or delivery.',
  },
  {
    value: 'HARASSMENT_OR_ABUSE',
    label: 'Harassment or abusive language',
    description: 'Threats, insults, or unwanted messages in chats, comments, or reviews.',
  },
  {
    value: 'INAPPROPRIATE_CONTENT',
    label: 'Inappropriate post or media',
    description: 'Spam, unrelated advertising, or offensive images.',
  },
  {
    value: 'OTHER',
    label: 'Other issue',
    description: 'Any other policy concern requiring moderation review.',
  },
];

export interface FarmerPostItem {
  id: string;
  farmerId: string;
  contentType: 'TEXT' | 'IMAGE';
  activityCategory?: ActivityCategory | string | null;
  textContent?: string | null;
  imageUrl?: string | null;
  imagePublicId?: string | null;
  status?: string;
  moderationReason?: string | null;
  likeCount?: number;
  commentCount?: number;
  viewerHasLiked?: boolean;
  likesCount?: number;
  commentsCount?: number;
  likedByMe?: boolean;
  isLiked?: boolean;
  createdAt: string;
  updatedAt?: string;
  recentComments?: FarmerPostComment[];
  farmer?: {
    id?: string;
    fullName?: string;
    farmName?: string;
    avatarUrl?: string | null;
    isVerified?: boolean;
  };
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
  reply?: string | null;
  repliedAt?: string | null;
  createdAt: string;
  customer?: { fullName?: string | null } | null;
  reviewer?: { fullName?: string | null; avatarUrl?: string | null } | null;
}

export interface WorkerPublicRatingsResponse {
  worker: {
    id: string;
    fullName: string;
    avatarUrl?: string | null;
    isVerified?: boolean;
    vehicleType: string;
    completedDeliveries: number;
    operatingCities?: string[];
  };
  summary: RatingSummaryPayload;
  reviews: RatingReviewItem[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface OrderRatingEligibility {
  eligible: boolean;
  farmer?: {
    targetUserId: string;
    name?: string;
    canRate: boolean;
    alreadyRated?: boolean;
    listingId?: string | null;
    existingRating?: { id: string; rating: number; comment?: string | null } | null;
  } | null;
  deliveryWorker?: {
    targetUserId: string;
    name?: string;
    canRate: boolean;
    alreadyRated?: boolean;
    existingRating?: { id: string; rating: number; comment?: string | null } | null;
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

export interface SubmitReportPayload {
  targetType: ReportTargetType;
  targetId: string;
  reasonCategory?: ReportReasonCategory | string;
  reason?: string;
  description?: string | null;
  explanation?: string | null;
  relatedOrderId?: string;
}

function normalizeReportReasonCategory(raw?: string): ReportReasonCategory {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'FRAUD_OR_SUSPICIOUS_ACTIVITY') return 'FRAUD_OR_SUSPICIOUS';
  const match = REPORT_REASON_OPTIONS.find((opt) => opt.value === upper);
  return match ? match.value : 'OTHER';
}

export const socialApi = {
  getFarmerPosts: (farmerId: string, cursor?: string, limit = 10) => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (cursor) q.set('cursor', cursor);
    return apiFetch<ApiResponse<{ posts?: FarmerPostItem[]; items?: FarmerPostItem[]; nextCursor?: string | null }>>(
      `/api/posts/farmer/${encodeURIComponent(farmerId)}?${q.toString()}`,
      {},
      { auth: false }
    );
  },

  getMyPosts: (cursor?: string, limit = 15) => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (cursor) q.set('cursor', cursor);
    return apiFetch<ApiResponse<{ posts?: FarmerPostItem[]; items?: FarmerPostItem[]; nextCursor?: string | null }>>(
      `/api/posts/my?${q.toString()}`
    );
  },

  uploadPostImage: (file: { uri: string; name: string; type: string }) => {
    const form = new FormData();
    appendUploadFile(form, 'file', file);
    return apiFetch<ApiResponse<{ imageUrl: string; imagePublicId?: string; secureUrl?: string; publicId?: string }>>(
      '/api/posts/upload-image',
      { method: 'POST', body: form },
      { timeoutMs: 45_000 }
    );
  },

  createPost: (payload: {
    contentType: 'TEXT' | 'IMAGE';
    activityCategory?: ActivityCategory | string;
    textContent?: string | null;
    imageUrl?: string;
    imagePublicId?: string;
  }) =>
    apiFetch<ApiResponse<FarmerPostItem>>('/api/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePost: (
    postId: string,
    payload: { activityCategory?: ActivityCategory | string; textContent?: string | null }
  ) =>
    apiFetch<ApiResponse<FarmerPostItem>>(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deletePost: (postId: string) =>
    apiFetch<ApiResponse<null>>(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    }),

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

  getWorkerRatings: (workerId: string, page = 1, limit = 10) =>
    apiFetch<ApiResponse<WorkerPublicRatingsResponse>>(
      `/api/ratings/workers/${encodeURIComponent(workerId)}?page=${page}&limit=${limit}`,
      {},
      { auth: false }
    ),

  getOrderRatingEligibility: (orderId: string) =>
    apiFetch<ApiResponse<OrderRatingEligibility>>(
      `/api/ratings/eligibility/${encodeURIComponent(orderId)}`
    ),

  submitFarmerRating: (payload: {
    orderId: string;
    targetUserId: string;
    rating: number;
    review?: string | null;
    listingId?: string | null;
  }) =>
    apiFetch<ApiResponse<{ id: string }>>('/api/ratings/farmer', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitDeliveryWorkerRating: (payload: {
    orderId: string;
    targetUserId: string;
    rating: number;
    review?: string | null;
  }) =>
    apiFetch<ApiResponse<{ id: string }>>('/api/ratings/delivery-worker', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMyRating: (reviewId: string, payload: { rating?: number; review?: string | null }) =>
    apiFetch<ApiResponse<{ id: string; rating: number; review?: string | null }>>(
      `/api/ratings/${encodeURIComponent(reviewId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  submitReport: (payload: SubmitReportPayload) => {
    const reasonCategory = normalizeReportReasonCategory(
      payload.reasonCategory || payload.reason
    );
    const description = (payload.description ?? payload.explanation)?.trim() || undefined;
    return apiFetch<ApiResponse<{ id: string }>>('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: payload.targetType,
        targetId: payload.targetId,
        reasonCategory,
        ...(description ? { description } : {}),
        ...(payload.relatedOrderId ? { relatedOrderId: payload.relatedOrderId } : {}),
      }),
    });
  },

  getMyReports: () =>
    apiFetch<ApiResponse<Record<string, unknown>[]>>('/api/reports/my'),
};

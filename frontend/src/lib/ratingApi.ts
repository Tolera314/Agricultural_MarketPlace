'use client';

import { requestApi } from './apiClient';

export interface RatingDistribution {
  5: number;
  4: number;
  3: number;
  2: number;
  1: number;
}

export interface RatingSummaryData {
  averageRating: number | null;
  totalReviews: number;
  distribution: RatingDistribution;
}

export interface ReviewItemData {
  id: string;
  orderId: string | null;
  targetUserId: string | null;
  targetRole: 'FARMER' | 'DELIVERY_WORKER';
  rating: number;
  review: string | null;
  reply: string | null;
  repliedAt: string | null;
  isVerified: boolean;
  createdAt: string;
  updatedAt: string;
  productName: string | null;
  reviewer: {
    id: string;
    fullName: string;
    avatarUrl: string | null;
  };
}

export interface PaginatedRatingsResponse {
  summary: RatingSummaryData;
  reviews: ReviewItemData[];
  page: number;
  limit: number;
  totalPages: number;
}

export interface WorkerPublicRatingsResponse extends PaginatedRatingsResponse {
  worker: {
    id: string;
    fullName: string;
    avatarUrl: string | null;
    vehicleType: string;
    isVerified: boolean;
    verificationStatus: string;
    operatingCities: string[];
    completedDeliveries: number;
  };
}

export interface ExistingOrderRating {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  editableUntil: string;
}

export interface OrderRatingEligibilityResponse {
  orderId: string;
  orderStatus: string;
  orderCompleted: boolean;
  farmers: Array<{
    userId: string;
    fullName: string;
    farmName: string;
    avatarUrl: string | null;
    primaryListingId: string;
    canRate: boolean;
    existingRating: ExistingOrderRating | null;
  }>;
  deliveryWorker: {
    userId: string;
    fullName: string;
    vehicleType: string | null;
    avatarUrl: string | null;
    deliveryCompleted: boolean;
    canRate: boolean;
    existingRating: ExistingOrderRating | null;
  } | null;
}

export const ratingApi = {
  getFarmerRatings(farmerId: string, page = 1, limit = 10): Promise<PaginatedRatingsResponse> {
    return requestApi(
      `/api/ratings/farmers/${encodeURIComponent(farmerId)}?page=${page}&limit=${limit}`
    );
  },

  getWorkerRatings(workerId: string, page = 1, limit = 10): Promise<WorkerPublicRatingsResponse> {
    return requestApi(
      `/api/ratings/workers/${encodeURIComponent(workerId)}?page=${page}&limit=${limit}`
    );
  },

  getOrderEligibility(orderId: string): Promise<OrderRatingEligibilityResponse> {
    return requestApi(`/api/ratings/eligibility/${encodeURIComponent(orderId)}`);
  },

  submitFarmerRating(payload: {
    orderId: string;
    farmerId: string;
    rating: number;
    review?: string | null;
    listingId?: string | null;
  }): Promise<any> {
    return requestApi('/api/ratings/farmer', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitDeliveryWorkerRating(payload: {
    orderId: string;
    workerId: string;
    rating: number;
    review?: string | null;
  }): Promise<any> {
    return requestApi('/api/ratings/delivery-worker', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateRating(reviewId: string, payload: { rating?: number; review?: string | null }): Promise<any> {
    return requestApi(`/api/ratings/${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};

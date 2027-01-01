'use client';

import { authFetch } from './auth';
import { safeParseApiResponse, ApiClientError, getHumanReadableErrorMessage } from './errorHandler';

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await authFetch(path, options);
  } catch (netErr: any) {
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      message: getHumanReadableErrorMessage(netErr),
      status: 0,
    });
  }

  const parsed = await safeParseApiResponse<T>(res);

  if (!parsed.ok) {
    throw new ApiClientError(parsed.error || {
      message: getHumanReadableErrorMessage(res.status),
      status: res.status,
    });
  }

  return {
    success: true,
    data: parsed.data,
    ...(parsed.meta !== undefined ? { meta: parsed.meta } : {}),
    ...(typeof parsed.data === 'object' && parsed.data !== null && !Array.isArray(parsed.data) ? parsed.data : {}),
  } as T;
}

export interface FarmerDashboardData {
  farmer: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string;
  };
  profile: {
    farmName: string;
    farmDescription?: string | null;
    farmSizeHectares?: number | null;
    isOrganic: boolean;
    verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
    verificationNote?: string | null;
    isVerified: boolean;
  };
  metrics: {
    totalProducts: number;
    activeProducts: number;
    totalOrders: number;
    pendingOrders?: number;
  };
}

export const farmerApi = {
  getDashboard(): Promise<{ data: FarmerDashboardData }> {
    return apiFetch<{ data: FarmerDashboardData }>('/api/farmer/dashboard');
  },

  getAnalytics(period: 'week' | 'month' | 'year' = 'month'): Promise<{
    data: {
      period: string;
      prevLabel: string;
      growth: number;
      bars: Array<{ label: string; value: number }>;
    };
  }> {
    return apiFetch(`/api/farmer/analytics?period=${period}`);
  },

  getMyProducts(): Promise<any> {
    return apiFetch('/api/farmer/products');
  },

  uploadImage: async (file: File): Promise<{ secureUrl: string; publicId: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await authFetch('/api/farmer/upload-image', {
      method: 'POST',
      body: fd,
    });
    const parsed = await safeParseApiResponse<{ secureUrl: string; publicId: string }>(res);
    if (!parsed.ok) {
      throw new ApiClientError(parsed.error || {
        message: getHumanReadableErrorMessage(res.status),
        status: res.status,
      });
    }
    return parsed.data as { secureUrl: string; publicId: string };
  },

  createProduct(data: {
    name: string;
    description?: string;
    categoryId?: string;
    pricePerUnit: number;
    unit?: string;
    stockQuantity: number;
    minOrderQty?: number;
    maxOrderQty?: number;
    qualityGrade?: string;
    intercityEligible?: boolean;
    minBulkOrderQty?: number;
    cargoVolumePerUnitM3?: number;
    handlingRequirement?: string;
    pickupLatitude?: number;
    pickupLongitude?: number;
    status?: string;
    imageUrl?: string;
    imagePublicId?: string;
  }): Promise<any> {
    return apiFetch('/api/farmer/products', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateProduct(id: string, data: Partial<{
    name: string;
    description: string;
    categoryId: string;
    pricePerUnit: number;
    stockQuantity: number;
    unit: string;
    status: string;
    qualityGrade: string;
    intercityEligible: boolean;
    minBulkOrderQty: number;
    cargoVolumePerUnitM3: number;
    handlingRequirement: string;
    imageUrl: string;
    imagePublicId: string;
    removeImage: boolean;
  }>): Promise<any> {
    return apiFetch(`/api/farmer/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  deleteProduct(id: string): Promise<any> {
    return apiFetch(`/api/farmer/products/${id}`, {
      method: 'DELETE',
    });
  },

  getOrders(): Promise<any> {
    return apiFetch('/api/farmer/orders');
  },

  updateOrderStatus(orderId: string, status: string, otpCode?: string): Promise<any> {
    return apiFetch(`/api/farmer/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...(otpCode ? { otpCode } : {}) }),
    });
  },

  getEarnings(): Promise<any> {
    return apiFetch('/api/farmer/earnings');
  },

  requestWithdrawal(
    amount: number,
    destination: string,
    options?: { payoutMethod?: string; accountNumber?: string | null; notes?: string }
  ): Promise<any> {
    return apiFetch('/api/farmer/withdraw', {
      method: 'POST',
      body: JSON.stringify({
        amount,
        destination,
        ...(options?.payoutMethod ? { payoutMethod: options.payoutMethod } : {}),
        ...(options?.accountNumber ? { accountNumber: options.accountNumber } : {}),
        ...(options?.notes ? { notes: options.notes } : {}),
      }),
    });
  },

  getDeliveries(): Promise<any> {
    return apiFetch('/api/farmer/deliveries');
  },

  getReviews(): Promise<any> {
    return apiFetch('/api/farmer/reviews');
  },

  replyReview(reviewId: string, reply: string): Promise<any> {
    return apiFetch(`/api/farmer/reviews/${reviewId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ reply }),
    });
  },

  updateProfile(data: {
    farmName?: string;
    farmDescription?: string;
    fullName?: string;
    phone?: string;
    region?: string;
    woreda?: string;
    specialties?: string[];
    farmLatitude?: number;
    farmLongitude?: number;
  }): Promise<any> {
    return apiFetch('/api/farmer/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getSettings(): Promise<any> {
    return apiFetch('/api/farmer/settings');
  },

  updateSettings(data: {
    smsOnNewOrder?: boolean;
    courierArrivalNotice?: boolean;
    marketIntelligenceUpdates?: boolean;
    defaultPayout?: any;
  }): Promise<any> {
    return apiFetch('/api/farmer/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getNotifications(): Promise<{ data: any[] }> {
    return apiFetch('/api/farmer/notifications');
  },

  markNotificationRead(id: string): Promise<any> {
    return apiFetch(`/api/farmer/notifications/${id}/read`, { method: 'PATCH' });
  },

  submitSupportTicket(payload: { subject: string; message: string; category?: string; orderId?: string }): Promise<any> {
    return apiFetch('/api/farmer/support', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};


'use client';

import { authFetch, getAccessToken, setAccessToken, setCurrentUser } from './auth';
import { API_BASE_URL } from './apiConfig';
import { safeParseApiResponse, ApiClientError, getHumanReadableErrorMessage } from './errorHandler';

const API = API_BASE_URL;

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!getAccessToken()) {
    throw new ApiClientError({
      code: 'AUTH_REQUIRED',
      message: 'Please sign in with a Delivery Courier account to view your deliveries.',
      status: 401,
    });
  }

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
  } as T;
}

export const workerApi = {
  /** Explicitly restricted to non-production demo mode when NEXT_PUBLIC_ENABLE_DEMO_AUTH === 'true'. */
  demoAuth: async () => {
    if (process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_ENABLE_DEMO_AUTH !== 'true') {
      throw new ApiClientError({
        code: 'DEMO_DISABLED',
        message: 'Automatic demo login is disabled. Please sign in with your courier credentials.',
        status: 403,
      });
    }
    let res: Response;
    try {
      res = await fetch(`${API}/api/auth/demo-worker`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
    } catch (netErr: any) {
      throw new ApiClientError({
        code: 'NETWORK_ERROR',
        message: getHumanReadableErrorMessage(netErr),
        status: 0,
      });
    }

    const parsed = await safeParseApiResponse<any>(res);
    if (!parsed.ok) {
      throw new ApiClientError(parsed.error || {
        message: 'Unable to start demo courier session. Please try again shortly.',
        status: res.status,
      });
    }

    const payload = parsed.data?.data ?? parsed.data;
    if (payload?.accessToken || payload?.token) {
      setAccessToken(payload.accessToken || payload.token);
      if (payload.user) setCurrentUser(payload.user);
    }
    return { success: true, data: payload };
  },

  dashboard: () => apiFetch<any>('/api/worker/dashboard'),
  offers: () => apiFetch<any>('/api/worker/offers'),
  acceptOffer: (offerId: string) =>
    apiFetch<any>(`/api/worker/offers/${offerId}/accept`, { method: 'POST' }),
  rejectOffer: (offerId: string, reason?: string) =>
    apiFetch<any>(`/api/worker/offers/${offerId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  deliveries: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    return apiFetch<any>(`/api/worker/deliveries?${q}`);
  },
  activeDelivery: () => apiFetch<any>('/api/worker/deliveries/active'),
  updateStatus: (
    jobId: string,
    status: string,
    opts?: {
      notes?: string;
      latitude?: number;
      longitude?: number;
      proofOfDeliveryCode?: string;
      proofOfDeliveryUrl?: string;
    }
  ) =>
    apiFetch<any>(`/api/worker/deliveries/${jobId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...opts }),
    }),
  reportIncident: (
    jobId: string,
    payload: {
      reasonCode: string;
      description: string;
      evidenceUrl?: string;
      latitude?: number;
      longitude?: number;
      terminateJob?: boolean;
    }
  ) =>
    apiFetch<any>(`/api/worker/deliveries/${jobId}/incident`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  earnings: (period: 'today' | 'week' | 'month') =>
    apiFetch<any>(`/api/worker/earnings?period=${period}`),
  reconciliations: () => apiFetch<any>('/api/worker/reconciliations'),
  submitReconciliation: (payload: {
    reconciliationIds: string[];
    paymentService?: string;
    referenceNumber?: string;
    notes?: string;
  }) =>
    apiFetch<any>('/api/worker/reconciliations/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  profile: () => apiFetch<any>('/api/worker/profile'),
  updateProfile: (data: object) =>
    apiFetch<any>('/api/worker/profile', { method: 'PATCH', body: JSON.stringify(data) }),
  notifications: () => apiFetch<any>('/api/worker/notifications'),
  markNotificationRead: (notifId: string) =>
    apiFetch<any>(`/api/worker/notifications/${notifId}/read`, { method: 'PATCH' }),
  submitSupportTicket: (payload: { subject: string; message: string; category?: string; orderId?: string }) =>
    apiFetch<any>('/api/worker/support', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  seedDemoOrder: () => apiFetch<any>('/api/worker/seed-demo-order', { method: 'POST' }),

  // Dynamic Multi-Stop Batching & Farm Corridor Clustering
  corridorBatches: () => apiFetch<any>('/api/worker/corridors/batches'),
  acceptCorridorBatch: (jobIds: string[]) =>
    apiFetch<any>('/api/worker/corridors/batches/accept', {
      method: 'POST',
      body: JSON.stringify({ jobIds }),
    }),

  // Multi-Factor Proof-of-Delivery Photo Upload
  uploadProof: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await authFetch('/api/worker/deliveries/upload-proof', {
      method: 'POST',
      body: formData,
    });
    const parsed = await safeParseApiResponse<any>(res);
    if (!parsed.ok) {
      throw new ApiClientError(parsed.error || { message: 'Failed to upload proof photo.', status: res.status });
    }
    return { success: true, data: parsed.data };
  },
};

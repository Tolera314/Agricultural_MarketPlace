import {
  Envelope,
  FarmerDashboard,
  FarmerLocalDelivery,
  FarmerProductInput,
  FarmerProfileUpdateInput,
  FarmerSettings,
  FarmerWithdrawalInput,
  FarmerWithdrawalResult,
  Notification,
  Order,
  ProductListing,
  Review,
  SupportTicketInput,
} from '../types';
import { apiFetch, appendUploadFile } from './api';

export interface UploadedImageResponse {
  url?: string;
  secureUrl?: string;
  publicId?: string;
}

export const farmerApi = {
  dashboard: () => apiFetch<Envelope<FarmerDashboard>>('/api/farmer/dashboard'),

  analytics: (period = 'week') =>
    apiFetch<Envelope<Record<string, unknown>>>(
      `/api/farmer/analytics?period=${encodeURIComponent(period)}`
    ),

  products: () =>
    apiFetch<Envelope<ProductListing[] | { products?: ProductListing[]; items?: ProductListing[] }>>(
      '/api/farmer/products'
    ),

  productById: (id: string) =>
    apiFetch<Envelope<ProductListing>>(`/api/farmer/products/${encodeURIComponent(id)}`),

  createProduct: (data: FarmerProductInput) =>
    apiFetch<Envelope<ProductListing>>('/api/farmer/products', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateProduct: (id: string, data: Partial<FarmerProductInput>) =>
    apiFetch<Envelope<ProductListing>>(`/api/farmer/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteProduct: (id: string) =>
    apiFetch<Envelope<null>>(`/api/farmer/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  uploadProductImage: async (fileUri: string, fileName: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    appendUploadFile(form, 'file', { uri: fileUri, name: fileName, type: mimeType });
    return apiFetch<Envelope<UploadedImageResponse>>(
      '/api/farmer/upload-image',
      { method: 'POST', body: form },
      { timeoutMs: 45_000 }
    );
  },

  orders: () =>
    apiFetch<Envelope<Order[] | { orders?: Order[]; items?: Order[] }>>('/api/farmer/orders'),

  orderById: (orderId: string) =>
    apiFetch<Envelope<Order>>(`/api/farmer/orders/${encodeURIComponent(orderId)}`),

  updateOrderStatus: (orderId: string, status: 'PREPARING' | 'READY_FOR_PICKUP') =>
    apiFetch<Envelope<Order>>(`/api/farmer/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  earnings: () => apiFetch<Envelope<Record<string, unknown>>>('/api/farmer/earnings'),

  requestWithdrawal: (payload: FarmerWithdrawalInput) =>
    apiFetch<Envelope<FarmerWithdrawalResult>>('/api/farmer/withdraw', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deliveries: () => apiFetch<Envelope<FarmerLocalDelivery[]>>('/api/farmer/deliveries'),

  reviews: () =>
    apiFetch<
      Envelope<Review[]> & {
        summary?: {
          averageRating?: number | null;
          totalReviews?: number;
          distribution?: Record<string, number>;
        };
      }
    >('/api/farmer/reviews'),

  replyReview: (reviewId: string, reply: string) =>
    apiFetch<Envelope<Review>>(`/api/farmer/reviews/${encodeURIComponent(reviewId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ reply }),
    }),

  profile: () => apiFetch<Envelope<FarmerDashboard>>('/api/farmer/dashboard'),

  updateProfile: (data: FarmerProfileUpdateInput) =>
    apiFetch<Envelope<Record<string, unknown>>>('/api/farmer/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getSettings: () => apiFetch<Envelope<FarmerSettings>>('/api/farmer/settings'),

  updateSettings: (payload: Partial<FarmerSettings>) =>
    apiFetch<Envelope<FarmerSettings>>('/api/farmer/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  verificationStatus: () =>
    apiFetch<Envelope<Record<string, unknown>>>('/api/onboarding/status').catch(() => null),

  notifications: () =>
    apiFetch<Envelope<Notification[] | { notifications?: Notification[]; items?: Notification[] }>>(
      '/api/farmer/notifications'
    ),

  markNotificationRead: (id: string) =>
    apiFetch<Envelope<null>>(`/api/farmer/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),

  support: (payload: SupportTicketInput) =>
    apiFetch<Envelope<{ id?: string }>>('/api/farmer/support', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

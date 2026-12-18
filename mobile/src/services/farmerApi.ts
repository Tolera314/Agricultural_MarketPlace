import { apiFetch } from './api';

export const farmerApi = {
  dashboard: () => apiFetch('/api/farmer/dashboard'),
  analytics: (period = '30d') => apiFetch(`/api/farmer/analytics?period=${period}`),

  products: () => apiFetch('/api/farmer/products'),
  createProduct: (data: any) =>
    apiFetch('/api/farmer/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (id: string, data: any) =>
    apiFetch(`/api/farmer/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteProduct: (id: string) =>
    apiFetch(`/api/farmer/products/${id}`, { method: 'DELETE' }),
  uploadProductImage: async (fileUri: string, fileName: string, mimeType = 'image/jpeg') => {
    const form = new FormData();
    form.append('file', { uri: fileUri, name: fileName, type: mimeType } as any);
    return apiFetch('/api/farmer/upload-image', { method: 'POST', body: form });
  },

  orders: () => apiFetch('/api/farmer/orders'),
  updateOrderStatus: (orderId: string, status: string) =>
    apiFetch(`/api/farmer/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  earnings: () => apiFetch('/api/farmer/earnings'),
  deliveries: () => apiFetch('/api/farmer/deliveries'),

  reviews: () => apiFetch('/api/farmer/reviews'),
  replyReview: (reviewId: string, reply: string) =>
    apiFetch(`/api/farmer/reviews/${reviewId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ reply }),
    }),

  profile: () => apiFetch('/api/farmer/profile'),
  updateProfile: (data: any) =>
    apiFetch('/api/farmer/profile', { method: 'PUT', body: JSON.stringify(data) }),
  verificationStatus: () => apiFetch('/api/farmer/verification-status').catch(() => null),

  notifications: () => apiFetch('/api/farmer/notifications'),
  markNotificationRead: (id: string) =>
    apiFetch(`/api/farmer/notifications/${id}/read`, { method: 'PATCH' }),

  support: (payload: { subject: string; message: string; category?: string }) =>
    apiFetch('/api/farmer/support', { method: 'POST', body: JSON.stringify(payload) }),
};

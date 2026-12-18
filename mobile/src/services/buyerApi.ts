import { apiFetch } from './api';

export const buyerApi = {
  // Public / guest-browsable
  publicOverview: () => apiFetch('/api/buyer/public-overview', {}, { auth: false }),
  products: (params?: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') q.set(k, String(v));
      });
    }
    const qs = q.toString();
    return apiFetch(`/api/buyer/products${qs ? `?${qs}` : ''}`, {}, { auth: false });
  },
  productDetails: (id: string) =>
    apiFetch(`/api/buyer/products/${encodeURIComponent(id)}`, {}, { auth: false }),
  categories: () => apiFetch('/api/buyer/categories', {}, { auth: false }),
  farmers: (lat?: number, lng?: number, radius?: number) => {
    const q = new URLSearchParams();
    if (lat !== undefined) q.set('lat', String(lat));
    if (lng !== undefined) q.set('lng', String(lng));
    if (radius !== undefined) q.set('radius', String(radius));
    const qs = q.toString();
    return apiFetch(`/api/buyer/farmers/nearby${qs ? `?${qs}` : ''}`, {}, { auth: false });
  },
  farmerProfile: (farmerId: string, lat?: number, lng?: number) => {
    const q = new URLSearchParams();
    if (lat !== undefined) q.set('lat', String(lat));
    if (lng !== undefined) q.set('lng', String(lng));
    const qs = q.toString();
    return apiFetch(`/api/buyer/farmers/${encodeURIComponent(farmerId)}${qs ? `?${qs}` : ''}`, {}, { auth: false });
  },
  checkoutCalculate: (items: any[], deliveryAddressId?: string) =>
    apiFetch('/api/buyer/checkout/calculate', {
      method: 'POST',
      body: JSON.stringify({ items, deliveryAddressId }),
    }),

  // Authenticated
  dashboard: (lat?: number, lng?: number) => {
    const q = new URLSearchParams();
    if (lat !== undefined) q.set('lat', String(lat));
    if (lng !== undefined) q.set('lng', String(lng));
    const qs = q.toString();
    return apiFetch(`/api/buyer/dashboard${qs ? `?${qs}` : ''}`);
  },

  createOrder: (payload: any) =>
    apiFetch('/api/buyer/orders', { method: 'POST', body: JSON.stringify(payload) }),
  orders: (status?: string) =>
    apiFetch(`/api/buyer/orders${status ? `?status=${status}` : ''}`),
  orderDetails: (orderId: string) =>
    apiFetch(`/api/buyer/orders/${encodeURIComponent(orderId)}`),
  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch(`/api/buyer/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  orderTracking: (orderId: string) =>
    apiFetch(`/api/buyer/orders/${encodeURIComponent(orderId)}/tracking`),

  addresses: () => apiFetch('/api/buyer/addresses'),
  createAddress: (data: any) =>
    apiFetch('/api/buyer/addresses', { method: 'POST', body: JSON.stringify(data) }),
  updateAddress: (id: string, data: any) =>
    apiFetch(`/api/buyer/addresses/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteAddress: (id: string) =>
    apiFetch(`/api/buyer/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  savedFarmers: () => apiFetch('/api/buyer/saved-farmers'),
  toggleSavedFarmer: (farmerId: string) =>
    apiFetch(`/api/buyer/saved-farmers/${encodeURIComponent(farmerId)}/toggle`, { method: 'POST' }),

  favorites: () => apiFetch('/api/buyer/favorites'),
  toggleFavorite: (listingId: string) =>
    apiFetch(`/api/buyer/favorites/${encodeURIComponent(listingId)}/toggle`, { method: 'POST' }),

  notifications: () => apiFetch('/api/buyer/notifications'),
  markNotificationRead: (id: string) =>
    apiFetch(`/api/buyer/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),

  support: (data: { subject: string; message: string; category?: string; orderId?: string }) =>
    apiFetch('/api/buyer/support', { method: 'POST', body: JSON.stringify(data) }),

  // Payments
  paymentStatus: (orderId: string) =>
    apiFetch(`/api/payment/status/${encodeURIComponent(orderId)}`),
  initializeChapa: (orderId: string) =>
    apiFetch('/api/payment/chapa/initialize', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    }),
};

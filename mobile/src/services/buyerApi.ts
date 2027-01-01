import {
  BuyerAddress,
  BuyerDashboard,
  CategoryItem,
  ChapaInitResponse,
  CheckoutCalculation,
  CheckoutLineItem,
  CreateAddressInput,
  CreateOrderInput,
  DeliveryTrackingSnapshot,
  Envelope,
  FarmerDetailResponse,
  FarmerSummary,
  FavoriteRecord,
  Notification,
  Order,
  ProductListing,
  SupportTicketInput,
} from '../types';
import { apiFetch } from './api';

export const buyerApi = {
  publicOverview: () =>
    apiFetch<Envelope<Record<string, unknown>>>('/api/buyer/public-overview', {}, { auth: false }),

  products: (params?: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') q.set(k, String(v));
      });
    }
    const qs = q.toString();
    return apiFetch<Envelope<ProductListing[] | { products?: ProductListing[]; items?: ProductListing[] }>>(
      `/api/buyer/products${qs ? `?${qs}` : ''}`,
      {},
      { auth: false }
    );
  },

  productDetails: (id: string) =>
    apiFetch<Envelope<ProductListing>>(`/api/buyer/products/${encodeURIComponent(id)}`, {}, { auth: false }),

  categories: () =>
    apiFetch<Envelope<CategoryItem[] | string[]>>('/api/buyer/categories', {}, { auth: false }),

  farmers: (lat?: number, lng?: number, radius?: number) => {
    const q = new URLSearchParams();
    if (lat !== undefined) q.set('lat', String(lat));
    if (lng !== undefined) q.set('lng', String(lng));
    if (radius !== undefined) q.set('radius', String(radius));
    const qs = q.toString();
    return apiFetch<Envelope<FarmerSummary[] | { farmers?: FarmerSummary[] }>>(
      `/api/buyer/farmers/nearby${qs ? `?${qs}` : ''}`,
      {},
      { auth: false }
    );
  },

  farmerProfile: (farmerId: string, lat?: number, lng?: number) => {
    const q = new URLSearchParams();
    if (lat !== undefined) q.set('lat', String(lat));
    if (lng !== undefined) q.set('lng', String(lng));
    const qs = q.toString();
    return apiFetch<Envelope<FarmerDetailResponse>>(
      `/api/buyer/farmers/${encodeURIComponent(farmerId)}${qs ? `?${qs}` : ''}`,
      {},
      { auth: false }
    );
  },

  checkoutCalculate: (
    items: CheckoutLineItem[],
    deliveryAddressId?: string,
    destination?: {
      destinationCity?: string;
      destinationLat?: number;
      destinationLng?: number;
      requiresDelivery?: boolean;
    }
  ) =>
    apiFetch<Envelope<CheckoutCalculation>>(
      '/api/buyer/checkout/calculate',
      {
        method: 'POST',
        body: JSON.stringify({
          items,
          deliveryAddressId,
          ...(destination?.destinationCity ? { destinationCity: destination.destinationCity } : {}),
          ...(destination?.destinationLat !== undefined ? { destinationLat: destination.destinationLat } : {}),
          ...(destination?.destinationLng !== undefined ? { destinationLng: destination.destinationLng } : {}),
          ...(destination?.requiresDelivery !== undefined
            ? { requiresDelivery: destination.requiresDelivery }
            : {}),
        }),
      },
      { auth: false }
    ),

  getCart: () =>
    apiFetch<Envelope<{ items: Record<string, unknown>[]; warnings?: string[]; count?: number }>>(
      '/api/buyer/cart'
    ),

  replaceCart: (items: { listingId: string; quantity: number }[]) =>
    apiFetch<Envelope<{ items: Record<string, unknown>[]; warnings?: string[]; count?: number }>>(
      '/api/buyer/cart',
      {
        method: 'PUT',
        body: JSON.stringify({ items }),
      }
    ),

  syncCart: (items: { listingId: string; quantity: number }[]) =>
    apiFetch<Envelope<{ items: Record<string, unknown>[]; warnings?: string[]; count?: number }>>(
      '/api/buyer/cart/sync',
      {
        method: 'POST',
        body: JSON.stringify({ items }),
      }
    ),

  clearServerCart: () =>
    apiFetch<Envelope<{ items: []; warnings: []; count: number }>>('/api/buyer/cart', {
      method: 'DELETE',
    }),

  dashboard: (lat?: number, lng?: number) => {
    const q = new URLSearchParams();
    if (lat !== undefined) q.set('lat', String(lat));
    if (lng !== undefined) q.set('lng', String(lng));
    const qs = q.toString();
    return apiFetch<Envelope<BuyerDashboard>>(`/api/buyer/dashboard${qs ? `?${qs}` : ''}`);
  },

  createOrder: (payload: CreateOrderInput) =>
    apiFetch<Envelope<Order>>('/api/buyer/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  orders: (status?: string) =>
    apiFetch<Envelope<Order[] | { orders?: Order[] }>>(
      `/api/buyer/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  orderDetails: (orderId: string) =>
    apiFetch<Envelope<Order>>(`/api/buyer/orders/${encodeURIComponent(orderId)}`),

  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<Envelope<Order>>(`/api/buyer/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  orderTracking: (orderId: string) =>
    apiFetch<Envelope<DeliveryTrackingSnapshot>>(
      `/api/buyer/orders/${encodeURIComponent(orderId)}/tracking`
    ),

  addresses: () =>
    apiFetch<Envelope<BuyerAddress[] | { addresses?: BuyerAddress[] }>>('/api/buyer/addresses'),

  createAddress: (data: CreateAddressInput) =>
    apiFetch<Envelope<BuyerAddress>>('/api/buyer/addresses', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateAddress: (id: string, data: Partial<CreateAddressInput>) =>
    apiFetch<Envelope<BuyerAddress>>(`/api/buyer/addresses/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteAddress: (id: string) =>
    apiFetch<Envelope<null>>(`/api/buyer/addresses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  savedFarmers: () =>
    apiFetch<Envelope<FarmerSummary[]>>('/api/buyer/saved-farmers'),

  toggleSavedFarmer: (farmerId: string) =>
    apiFetch<Envelope<{ isSaved?: boolean }>>(
      `/api/buyer/saved-farmers/${encodeURIComponent(farmerId)}/toggle`,
      { method: 'POST' }
    ),

  favorites: () =>
    apiFetch<Envelope<FavoriteRecord[] | { favorites?: FavoriteRecord[]; products?: ProductListing[] }>>(
      '/api/buyer/favorites'
    ),

  toggleFavorite: (listingId: string) =>
    apiFetch<Envelope<{ isFavorite?: boolean }>>(
      `/api/buyer/favorites/${encodeURIComponent(listingId)}/toggle`,
      { method: 'POST' }
    ),

  notifications: () =>
    apiFetch<Envelope<Notification[] | { notifications?: Notification[]; items?: Notification[] }>>(
      '/api/buyer/notifications'
    ),

  markNotificationRead: (id: string) =>
    apiFetch<Envelope<null>>(`/api/buyer/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),

  support: (data: SupportTicketInput) =>
    apiFetch<Envelope<{ id?: string }>>('/api/buyer/support', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  paymentStatus: (orderId: string) =>
    apiFetch<Envelope<{ status?: string }>>(`/api/payment/status/${encodeURIComponent(orderId)}`),

  initializeChapa: (orderId: string, returnUrl?: string) =>
    apiFetch<Envelope<ChapaInitResponse>>('/api/payment/chapa/initialize', {
      method: 'POST',
      body: JSON.stringify({ orderId, ...(returnUrl ? { returnUrl } : {}) }),
    }),

  verifyChapa: (txRef: string) =>
    apiFetch<Envelope<{ success: boolean; orderId?: string; txRef?: string; status?: string }>>(
      `/api/payment/chapa/verify/${encodeURIComponent(txRef)}`
    ),
};

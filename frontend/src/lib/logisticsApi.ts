import { getAccessToken } from './auth';
import { API_BASE_URL } from './apiConfig';
import { safeParseApiResponse, ApiClientError, getHumanReadableErrorMessage } from './errorHandler';

const API = API_BASE_URL;

export const VEHICLE_CATEGORIES = [
  { value: 'LIGHT_PICKUP_1T', label: 'Light Pickup (Up to 1,000 kg)', maxKg: 1000 },
  { value: 'MEDIUM_TRUCK_ISUZU_5T', label: 'Medium Truck — Isuzu (Up to 5,000 kg)', maxKg: 5000 },
  { value: 'HEAVY_TRUCK_15T', label: 'Heavy Cargo Truck (Up to 15,000 kg)', maxKg: 15000 },
  { value: 'HEAVY_TRUCK_30T', label: 'Commercial Trunk Truck (Up to 30,000 kg)', maxKg: 30000 },
  { value: 'REEFER_VAN_COLD_CHAIN', label: 'Refrigerated Cold-Chain Van (1,500 kg)', maxKg: 1500 },
  { value: 'REEFER_TRUCK_COLD_CHAIN', label: 'Refrigerated Heavy Truck (Cold-Chain)', maxKg: 15000 },
] as const;

export const VEHICLE_CATEGORY_LABELS: Record<string, string> = VEHICLE_CATEGORIES.reduce(
  (acc, item) => ({ ...acc, [item.value]: item.label }),
  {}
);

export const CARGO_HANDLING_LABELS: Record<string, string> = {
  STANDARD_DRY: 'Standard Dry Cargo',
  VENTILATED_CRATE: 'Ventilated Crate',
  COLD_CHAIN_REFRIGERATED: 'Cold-Chain Refrigerated',
  FRAGILE_PERISHABLE: 'Fragile Perishable',
  BULK_GRAIN_SACK: 'Bulk Grain / Sack',
};

export const ETHIOPIAN_CITIES = [
  { name: 'Addis Ababa', lat: 9.0108, lng: 38.7613 },
  { name: 'Adama', lat: 8.5414, lng: 39.2689 },
  { name: 'Hawassa', lat: 7.0621, lng: 38.4764 },
  { name: 'Jimma', lat: 7.6734, lng: 36.8344 },
  { name: 'Bahir Dar', lat: 11.5936, lng: 37.3908 },
  { name: 'Mekelle', lat: 13.4967, lng: 39.4753 },
  { name: 'Dire Dawa', lat: 9.6009, lng: 41.8501 },
  { name: 'Mojo', lat: 8.5878, lng: 39.1245 },
];

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    });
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

  // Unwrap backend `{ success, data, meta? }` envelopes cleanly while keeping meta when present
  const body: any = parsed.data;
  if (body && typeof body === 'object' && 'data' in body && body.data !== undefined && !('meta' in body)) {
    return body.data as T;
  }
  return parsed.data as T;
}

export const logisticsApi = {
  // ─── Policy & Media Upload ──────────────────────────────────
  getPublicPolicy: () => apiFetch<any>('/api/logistics/policies/public'),

  uploadMedia: async (file: File, category = 'evidence'): Promise<{ secureUrl: string; publicId: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', category);
    return apiFetch<{ secureUrl: string; publicId: string }>('/api/logistics/upload', {
      method: 'POST',
      body: fd,
    });
  },

  // ─── Fulfillment Evaluation & V1 Fixed-Price Quotations ─────
  evaluateFulfillment: (payload: {
    listingId?: string;
    originCity?: string;
    destinationCity?: string;
    originLat?: number;
    originLng?: number;
    destinationLat: number;
    destinationLng: number;
    totalWeightKg: number;
    totalVolumeM3?: number;
    handlingRequirement?: string;
    intercityEligible?: boolean;
    minBulkOrderQty?: number;
    totalOrderValue?: number;
  }) =>
    apiFetch<any>('/api/logistics/fulfillment/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  calculateQuotation: (payload: {
    originCity: string;
    destinationCity: string;
    distanceKm: number;
    vehicleCategory: string;
    totalWeightKg: number;
    totalVolumeM3?: number;
    pickupCount?: number;
    handlingRequirement?: string;
    needLoadingAssistance?: boolean;
    productSubtotal?: number;
  }) =>
    apiFetch<any>('/api/logistics/quotations/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getOrderQuotation: (orderId: string, recalculate = false) =>
    apiFetch<any>(`/api/logistics/quotations/${orderId}${recalculate ? '?recalculate=true' : ''}`),

  // ─── Transport Provider, Fleet & Driver Operations ──────────
  getProviderProfile: () => apiFetch<any>('/api/logistics/providers/profile'),
  updateProviderProfile: (data: any) =>
    apiFetch<any>('/api/logistics/providers/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  registerProvider: (data: {
    companyName: string;
    businessLicenseNo?: string;
    tinNumber?: string;
    contactPhone: string;
    contactEmail?: string;
    operatingCities: string[];
    verificationDocuments?: any;
  }) =>
    apiFetch<any>('/api/logistics/providers/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getVehicles: () => apiFetch<any[]>('/api/logistics/providers/vehicles'),
  addVehicle: (data: {
    plateNumber: string;
    category: string;
    payloadCapacityKg: number;
    usableCargoVolumeM3: number;
    hasRefrigeration?: boolean;
    makeModel?: string;
    yearOfManufacture?: number;
    registrationDocUrl?: string;
    inspectionExpiryDate?: string;
  }) =>
    apiFetch<any>('/api/logistics/providers/vehicles', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateVehicle: (vehicleId: string, data: any) =>
    apiFetch<any>(`/api/logistics/providers/vehicles/${vehicleId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getDrivers: () => apiFetch<any[]>('/api/logistics/providers/drivers'),
  addDriver: (data: {
    fullName: string;
    phone: string;
    licenseNumber: string;
    licenseCategory: string;
    licenseDocUrl?: string;
    vehicleId?: string;
  }) =>
    apiFetch<any>('/api/logistics/providers/drivers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateDriver: (driverId: string, data: any) =>
    apiFetch<any>(`/api/logistics/providers/drivers/${driverId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getProviderEarnings: () => apiFetch<any>('/api/logistics/providers/earnings'),
  getProviderShipments: (status?: string) =>
    apiFetch<any[]>(`/api/logistics/providers/shipments${status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : ''}`),

  // ─── Shipment Lifecycle & Freight ───────────────────────────
  getAvailableShipments: () => apiFetch<any>('/api/logistics/shipments/available'),
  acceptShipment: (shipmentId: string, vehicleId: string, driverId?: string) =>
    apiFetch<any>(`/api/logistics/shipments/${shipmentId}/accept`, {
      method: 'POST',
      body: JSON.stringify({ vehicleId, driverId }),
    }),
  rejectShipment: (shipmentId: string, reason: string) =>
    apiFetch<any>(`/api/logistics/shipments/${shipmentId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  updateMilestone: (
    shipmentId: string,
    payload: {
      status: string;
      title?: string;
      notes?: string;
      latitude?: number;
      longitude?: number;
    }
  ) =>
    apiFetch<any>(`/api/logistics/shipments/${shipmentId}/milestone`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reportIncident: (
    shipmentId: string,
    payload: {
      type: string;
      severity?: string;
      title: string;
      description?: string;
      latitude?: number;
      longitude?: number;
      estimatedDelayHours?: number;
      photoEvidenceUrl?: string;
    }
  ) =>
    apiFetch<any>(`/api/logistics/shipments/${shipmentId}/incidents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getShipmentDetails: (shipmentId: string) => apiFetch<any>(`/api/logistics/shipments/${shipmentId}`),

  // ─── Farmer Pickup Handover & Availability ──────────────────
  confirmPickup: (
    shipmentId: string,
    pickupId: string,
    payload: {
      collectedQuantityKg: number;
      packageCount?: number;
      cargoCondition?: string;
      photoEvidenceUrl?: string;
      notes?: string;
      farmerConfirmed?: boolean;
    }
  ) =>
    apiFetch<any>(`/api/logistics/shipments/${shipmentId}/pickups/${pickupId}/confirm`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFarmerOrders: () => apiFetch<any[]>('/api/logistics/farmer/orders'),
  confirmFarmerAvailability: (orderId: string) =>
    apiFetch<any>(`/api/logistics/farmer/orders/${orderId}/confirm-availability`, {
      method: 'PATCH',
    }),

  // ─── Buyer Delivery Verification & Tracking ─────────────────
  getBuyerShipment: (orderId: string) => apiFetch<any>(`/api/logistics/buyer/shipment/${orderId}`),
  regenerateOtp: (orderId: string) =>
    apiFetch<any>(`/api/logistics/buyer/orders/${orderId}/regenerate-otp`, {
      method: 'POST',
    }),
  verifyDelivery: (payload: {
    shipmentOrderId: string;
    otpCode: string;
    receivedQuantityKg: number;
    cargoCondition?: string;
    buyerNotes?: string;
    photoEvidenceUrl?: string;
    raiseDispute?: boolean;
  }) =>
    apiFetch<any>('/api/logistics/shipments/deliver', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ─── Administrative Logistics Control ───────────────────────
  getAdminOverview: () => apiFetch<any>('/api/logistics/admin/overview'),
  getAdminShipments: (filters?: { status?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (filters?.status && filters.status !== 'ALL') q.set('status', filters.status);
    if (filters?.search?.trim()) q.set('search', filters.search.trim());
    const qs = q.toString();
    return apiFetch<any[]>(`/api/logistics/admin/shipments${qs ? `?${qs}` : ''}`);
  },
  adminAssignShipment: (shipmentId: string, payload: { providerId: string; vehicleId: string; driverId?: string }) =>
    apiFetch<any>(`/api/logistics/admin/shipments/${shipmentId}/assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminRescheduleShipment: (
    shipmentId: string,
    payload: { scheduledPickupDate?: string; estimatedArrivalDate?: string; reason?: string }
  ) =>
    apiFetch<any>(`/api/logistics/admin/shipments/${shipmentId}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getConsolidationCandidates: (filters?: { originCity?: string; destinationCity?: string }) => {
    const q = new URLSearchParams();
    if (filters?.originCity) q.set('originCity', filters.originCity);
    if (filters?.destinationCity) q.set('destinationCity', filters.destinationCity);
    const qs = q.toString();
    return apiFetch<any>(`/api/logistics/admin/consolidation/candidates${qs ? `?${qs}` : ''}`);
  },
  evaluateConsolidation: (orderIds: string[], strategy?: string) =>
    apiFetch<any>('/api/logistics/admin/consolidate/evaluate', {
      method: 'POST',
      body: JSON.stringify({ orderIds, strategy }),
    }),
  adminConsolidate: (orderIds: string[], strategy?: string) =>
    apiFetch<any>('/api/logistics/admin/consolidate', {
      method: 'POST',
      body: JSON.stringify({ orderIds, strategy }),
    }),

  getAdminProviders: (filters?: { status?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (filters?.status && filters.status !== 'ALL') q.set('status', filters.status);
    if (filters?.search?.trim()) q.set('search', filters.search.trim());
    const qs = q.toString();
    return apiFetch<any[]>(`/api/logistics/admin/providers${qs ? `?${qs}` : ''}`);
  },
  adminVerifyProvider: (providerId: string, status: string, note?: string) =>
    apiFetch<any>(`/api/logistics/admin/providers/${providerId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  getAdminVehicles: (filters?: { status?: string; category?: string }) => {
    const q = new URLSearchParams();
    if (filters?.status && filters.status !== 'ALL') q.set('status', filters.status);
    if (filters?.category && filters.category !== 'ALL') q.set('category', filters.category);
    const qs = q.toString();
    return apiFetch<any[]>(`/api/logistics/admin/vehicles${qs ? `?${qs}` : ''}`);
  },
  adminVerifyVehicle: (vehicleId: string, status: string, note?: string) =>
    apiFetch<any>(`/api/logistics/admin/vehicles/${vehicleId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  getAdminRates: () => apiFetch<any[]>('/api/logistics/admin/rates'),
  saveAdminRate: (data: any) =>
    apiFetch<any>('/api/logistics/admin/rates', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateAdminRate: (rateId: string, data: any) =>
    apiFetch<any>(`/api/logistics/admin/rates/${rateId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getAdminPolicies: () => apiFetch<any>('/api/logistics/admin/policies'),
  updateAdminPolicies: (data: any) =>
    apiFetch<any>('/api/logistics/admin/policies', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getAdminDisputes: () => apiFetch<any>('/api/logistics/admin/disputes'),
  resolveDispute: (
    disputeId: string,
    payload: { decision: 'RELEASE_PAYOUT' | 'PARTIAL_REFUND' | 'FULL_REFUND'; refundAmount?: number; resolutionNotes: string }
  ) =>
    apiFetch<any>(`/api/logistics/admin/disputes/${disputeId}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  resolveIncident: (incidentId: string, payload: { status?: string; resolutionNotes: string }) =>
    apiFetch<any>(`/api/logistics/admin/incidents/${incidentId}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  settlePayout: (settlementId: string, payload?: { reference?: string; notes?: string }) =>
    apiFetch<any>(`/api/logistics/admin/settlements/${settlementId}/settle`, {
      method: 'PATCH',
      body: JSON.stringify(payload || {}),
    }),

  getAdminReports: () => apiFetch<any>('/api/logistics/admin/reports'),
};

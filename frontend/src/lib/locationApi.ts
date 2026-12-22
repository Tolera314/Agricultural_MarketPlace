import { getAccessToken } from './auth';
import { API_BASE_URL } from './apiConfig';
import { safeParseApiResponse } from './errorHandler';

async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  const parsed = await safeParseApiResponse(res);
  if (!parsed.ok) {
    const err: any = new Error(parsed.error?.message || 'Location request failed');
    err.status = parsed.error?.status || parsed.status;
    err.code = parsed.error?.code;
    throw err;
  }
  return parsed.data as T;
}

export interface ShareLocationPayload {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  altitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  consentGranted: boolean;
  consentPurpose?: string;
  consentVersion?: string;
  source?: string;
}

export interface UpdateLocationPayload {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  altitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  recordedAt?: string;
  source?: string;
  deliveryJobId?: string;
  shipmentId?: string;
  strictAccuracy?: boolean;
}

export interface FreshnessMeta {
  locationAgeSeconds: number | null;
  isStale: boolean;
  isLocationRecent: boolean;
  staleThresholdSeconds: number;
  maxAgeSecondsThreshold: number;
  stalenessStatus: 'RECENT' | 'OUTDATED';
  freshness: 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE';
}

export interface NearbyFarmerItem {
  farmerId: string;
  farmerProfileId: string;
  fullName: string;
  farmName: string | null;
  farmLocation: string | null;
  farmLatitude: number;
  farmLongitude: number;
  isVerified: boolean;
  activeProductCount: number;
  market: { id: string; name: string } | null;
  straightLineDistanceKm: number;
  distanceUnit: 'km';
  distanceType: 'STRAIGHT_LINE';
}

export interface RouteResultPayload {
  available: boolean;
  etaAvailable: boolean;
  provider: 'osrm' | 'openrouteservice' | 'none';
  roadDistanceKm: number | null;
  roadDistanceMeters: number | null;
  estimatedDurationMinutes: number | null;
  estimatedDurationSeconds: number | null;
  straightLineDistanceKm: number;
  geometry: {
    type: 'LineString';
    coordinates: Array<[number, number]>;
  };
  isStraightLineFallbackGeometry: boolean;
  cached: boolean;
  unavailableReason: string | null;
}

export interface PlaceSearchResult {
  id: string;
  label: string;
  region: string | null;
  latitude: number;
  longitude: number;
  source: 'database' | 'osm' | 'openrouteservice';
}

export interface PlaceSearchResponse {
  query: string;
  results: PlaceSearchResult[];
  providerAvailable: boolean;
}

export interface DeliveryTrackingPayload {
  deliveryId: string;
  kind: 'DELIVERY_JOB' | 'SHIPMENT';
  orderId?: string;
  orderStatus?: string;
  trackingNumber?: string;
  deliveryStatus: string;
  trackingActive: boolean;
  trackingStopped: boolean;
  socketRoom: string;
  pickup: { latitude: number; longitude: number; address: string } | null;
  dropoff: { latitude: number; longitude: number; address: string } | null;
  courier: {
    id?: string;
    name: string;
    phone: string | null;
    vehicleType: string;
    vehiclePlate?: string | null;
  } | null;
  workerLocation: (FreshnessMeta & {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    heading: number | null;
    speed: number | null;
    recordedAt: string;
  }) | null;
  distances?: {
    farmerToCustomer?: { distanceKm: number; distanceType: 'STRAIGHT_LINE' } | null;
    workerToPickup?: { distanceKm: number; distanceType: 'STRAIGHT_LINE' } | null;
    workerToCustomer?: { distanceKm: number; distanceType: 'STRAIGHT_LINE' } | null;
  } | null;
  route: RouteResultPayload | null;
  events: any[];
}

export interface ShareLocationResponse {
  success?: boolean;
  message?: string;
  recordId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  capturedAt: string;
  locationAgeSeconds: number;
  isLocationRecent: boolean;
  stalenessStatus: 'RECENT' | 'OUTDATED';
}

export interface LatestLocationResponse {
  latestLocation: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    altitude: number | null;
    heading: number | null;
    speed: number | null;
    capturedAt: string;
    source?: string;
    isSharing?: boolean;
  } | null;
  workerProfile: {
    lastLatitude: number | null;
    lastLongitude: number | null;
    lastAccuracy: number | null;
    lastLocationAt: string | null;
    locationConsentGranted: boolean;
    availability: string;
    locationAgeSeconds: number | null;
    isLocationRecent: boolean;
    stalenessStatus: 'RECENT' | 'OUTDATED';
  } | null;
  locationAgeSeconds: number | null;
  isLocationRecent: boolean;
  stalenessStatus: 'RECENT' | 'OUTDATED';
  freshness?: 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE';
  hasConsented: boolean;
}

export interface AdminLocationRecordItem {
  id: string;
  userId: string;
  user: {
    id: string;
    fullName: string;
    phone: string;
    email: string;
    role: string;
  };
  coordinates: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
  };
  consent: {
    granted: boolean;
    purpose: string;
    version: string;
    isRevoked: boolean;
    revokedAt: string | null;
  };
  capturedAt: string;
  createdAt: string;
}

export interface AdminLocationsResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  records: AdminLocationRecordItem[];
  data?: {
    records: AdminLocationRecordItem[];
  };
}

export const locationApi = {
  /** Explicitly share GPS coordinates with consent (consent audit recorded) */
  shareLocation: async (payload: ShareLocationPayload): Promise<ShareLocationResponse> => {
    return apiFetch<ShareLocationResponse>('/api/location/share', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /** High-frequency live GPS update (Redis + throttled Postgres + delivery breadcrumbs) */
  updateLiveLocation: async (payload: UpdateLocationPayload) => {
    return apiFetch('/api/locations/update', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /** Sync offline queued GPS fixes chronologically */
  syncOfflineBatch: async (updates: UpdateLocationPayload[]) => {
    return apiFetch('/api/locations/batch', {
      method: 'POST',
      body: JSON.stringify({ updates }),
    });
  },

  /** Fetch authenticated user's latest GPS & staleness */
  getMyLatest: async (): Promise<LatestLocationResponse> => {
    return apiFetch<LatestLocationResponse>('/api/location/my-latest');
  },

  /** Fetch full user location state (registered addresses + live device GPS + config) */
  getMyState: async () => {
    return apiFetch('/api/locations/me');
  },

  /** Update permanent registered farm or buyer preferred coordinates separately from live GPS */
  updateRegisteredLocation: async (payload: {
    latitude: number;
    longitude: number;
    addressLabel?: string;
    region?: string;
    woreda?: string;
  }) => {
    return apiFetch('/api/locations/registered', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  /** Revoke consent & clear active location state */
  revokeHistory: async () => {
    return apiFetch('/api/location/my-history', { method: 'DELETE' });
  },

  /** PostGIS radius search for nearby farmers (authenticated) */
  getNearbyFarmers: async (params: {
    lat: number;
    lng: number;
    radiusKm?: number;
    limit?: number;
    verifiedOnly?: boolean;
  }): Promise<{ center: { latitude: number; longitude: number }; radiusKm: number; maxAllowedRadiusKm: number; farmers: NearbyFarmerItem[] }> => {
    const q = new URLSearchParams();
    q.set('lat', String(params.lat));
    q.set('lng', String(params.lng));
    if (params.radiusKm !== undefined) q.set('radiusKm', String(params.radiusKm));
    if (params.limit !== undefined) q.set('limit', String(params.limit));
    if (params.verifiedOnly) q.set('verifiedOnly', 'true');
    return apiFetch(`/api/locations/farmers/nearby?${q.toString()}`);
  },

  /** Admin PostGIS nearby available/verified delivery workers */
  getNearbyWorkers: async (params: {
    lat: number;
    lng: number;
    radiusKm?: number;
    expand?: boolean;
    requiredCapacityKg?: number;
    includeUnavailable?: boolean;
  }) => {
    const q = new URLSearchParams();
    q.set('lat', String(params.lat));
    q.set('lng', String(params.lng));
    if (params.radiusKm !== undefined) q.set('radiusKm', String(params.radiusKm));
    if (params.expand !== undefined) q.set('expand', String(params.expand));
    if (params.requiredCapacityKg !== undefined) q.set('requiredCapacityKg', String(params.requiredCapacityKg));
    if (params.includeUnavailable) q.set('includeUnavailable', 'true');
    return apiFetch(`/api/locations/workers/nearby?${q.toString()}`);
  },

  /** Admin operational live fleet overview (active workers, stale alerts, active jobs & shipments) */
  getAdminFleetOverview: async () => {
    return apiFetch('/api/locations/admin/fleet');
  },

  /** Calculate PostGIS straight-line distance */
  calculateDistance: async (params: {
    originLat?: number;
    originLng?: number;
    destLat?: number;
    destLng?: number;
    farmerId?: string;
    workerId?: string;
    customerLat?: number;
    customerLng?: number;
  }) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) q.set(k, String(v));
    });
    return apiFetch(`/api/locations/distance?${q.toString()}`);
  },

  /** Calculate configurable road distance, route GeoJSON, and ETA */
  calculateRoute: async (params: {
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    waypointLat?: number;
    waypointLng?: number;
  }): Promise<RouteResultPayload> => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) q.set(k, String(v));
    });
    return apiFetch(`/api/locations/route?${q.toString()}`);
  },

  /** Fetch live delivery tracking snapshot (works with deliveryJobId, shipmentId, or orderId) */
  getDeliveryTracking: async (deliveryId: string): Promise<DeliveryTrackingPayload> => {
    return apiFetch(`/api/deliveries/${encodeURIComponent(deliveryId)}/tracking`);
  },

  /** Fetch paginated delivery breadcrumb history */
  getDeliveryTrackingHistory: async (deliveryId: string, page = 1, limit = 50) => {
    return apiFetch(`/api/deliveries/${encodeURIComponent(deliveryId)}/tracking/history?page=${page}&limit=${limit}`);
  },

  /** Start tracking on assigned delivery */
  startDeliveryTracking: async (deliveryId: string, coords?: { latitude: number; longitude: number; accuracy?: number }) => {
    return apiFetch(`/api/deliveries/${encodeURIComponent(deliveryId)}/tracking/start`, {
      method: 'POST',
      body: JSON.stringify(coords || {}),
    });
  },

  /** Stop active delivery tracking room */
  stopDeliveryTracking: async (deliveryId: string, reason?: string) => {
    return apiFetch(`/api/deliveries/${encodeURIComponent(deliveryId)}/tracking/stop`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  /** Search Ethiopian cities, agricultural markets, or places by name */
  searchPlaces: async (query: string, limit = 5): Promise<PlaceSearchResponse> => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return { query: trimmed, results: [], providerAvailable: true };
    }
    const q = new URLSearchParams({ q: trimmed, limit: String(limit) });
    return apiFetch<PlaceSearchResponse>(`/api/locations/search?${q.toString()}`);
  },

  /** Reverse-geocode coordinates cleanly via backend */
  reverseGeocode: async (
    lat: number,
    lng: number
  ): Promise<{
    latitude: number;
    longitude: number;
    label: string;
    streetAddress: string | null;
    subcity: string | null;
    city: string | null;
    region: string | null;
  }> => {
    const q = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    return apiFetch(`/api/locations/reverse?${q.toString()}`);
  },

  /** Fetch all consented user location records (Admin/SuperAdmin only) */
  getAdminRecords: async (params: {
    page?: number;
    limit?: number;
    purpose?: string;
    includeRevoked?: boolean;
  } = {}): Promise<AdminLocationsResponse> => {
    const q = new URLSearchParams();
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    if (params.purpose && params.purpose !== 'ALL') q.set('purpose', params.purpose);
    if (params.includeRevoked !== undefined) q.set('isRevoked', params.includeRevoked ? 'ALL' : 'false');
    return apiFetch<AdminLocationsResponse>(`/api/location/admin/records?${q.toString()}`);
  },

  /** Admin deletion of location record */
  deleteAdminRecord: async (id: string) => {
    return apiFetch(`/api/location/admin/records/${id}`, { method: 'DELETE' });
  },
};

export default locationApi;

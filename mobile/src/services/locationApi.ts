import {
  DeliveryTrackingHistoryResponse,
  DeliveryTrackingSnapshot,
  Envelope,
  LatestUserLocation,
  NearbyFarmersGeoResponse,
  PlaceSearchResponse,
  QueuedLocationFix,
  RegisteredLocationsPayload,
  RouteSummary,
  StraightLineDistance,
} from '../types';
import { apiFetch } from './api';

export interface LocationFixInput {
  latitude: number;
  longitude: number;
  accuracy?: number;
  altitude?: number;
  heading?: number;
  speed?: number;
  recordedAt?: string;
  source?: string;
  deliveryJobId?: string;
  shipmentId?: string;
  strictAccuracy?: boolean;
}

export interface BatchSyncResponse {
  total: number;
  accepted: number;
  rejected: number;
}

export const locationApi = {
  getMyLocationState: () =>
    apiFetch<Envelope<RegisteredLocationsPayload>>('/api/locations/me'),

  getMyLatestLocation: () =>
    apiFetch<Envelope<{ latestLocation?: LatestUserLocation | null }>>('/api/locations/my-latest'),

  updateLocation: (payload: LocationFixInput) =>
    apiFetch<Envelope<LatestUserLocation & { activeDeliveryJobIds?: string[]; activeShipmentIds?: string[] }>>(
      '/api/locations/update',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  syncBatchLocations: (updates: QueuedLocationFix[]) =>
    apiFetch<Envelope<BatchSyncResponse>>('/api/locations/batch', {
      method: 'POST',
      body: JSON.stringify({ updates }),
    }),

  updateRegisteredLocation: (payload: {
    latitude: number;
    longitude: number;
    addressLabel?: string;
  }) =>
    apiFetch<Envelope<Record<string, unknown>>>('/api/locations/registered', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  revokeConsent: () =>
    apiFetch<Envelope<{ revokedRecordsCount?: number }>>('/api/locations/my-history', {
      method: 'DELETE',
    }),

  nearbyFarmers: (params: {
    latitude?: number;
    longitude?: number;
    radiusKm?: number;
    limit?: number;
    verifiedOnly?: boolean;
  } = {}) => {
    const q = new URLSearchParams();
    if (params.latitude !== undefined) q.set('lat', String(params.latitude));
    if (params.longitude !== undefined) q.set('lng', String(params.longitude));
    if (params.radiusKm !== undefined) q.set('radiusKm', String(params.radiusKm));
    if (params.limit !== undefined) q.set('limit', String(params.limit));
    if (params.verifiedOnly !== undefined) q.set('verifiedOnly', String(params.verifiedOnly));
    const qs = q.toString();
    return apiFetch<Envelope<NearbyFarmersGeoResponse>>(
      `/api/locations/farmers/nearby${qs ? `?${qs}` : ''}`
    );
  },

  calculateDistance: (originLat: number, originLng: number, destLat: number, destLng: number) => {
    const q = new URLSearchParams({
      originLat: String(originLat),
      originLng: String(originLng),
      destLat: String(destLat),
      destLng: String(destLng),
    });
    return apiFetch<Envelope<StraightLineDistance>>(`/api/locations/distance?${q.toString()}`);
  },

  calculateRoute: (
    originLat: number,
    originLng: number,
    destLat: number,
    destLng: number,
    waypoint?: { latitude: number; longitude: number } | null
  ) => {
    const q = new URLSearchParams({
      originLat: String(originLat),
      originLng: String(originLng),
      destLat: String(destLat),
      destLng: String(destLng),
    });
    if (waypoint) {
      q.set('waypointLat', String(waypoint.latitude));
      q.set('waypointLng', String(waypoint.longitude));
    }
    return apiFetch<Envelope<RouteSummary>>(`/api/locations/route?${q.toString()}`);
  },

  searchPlaces: (query: string, limit = 5) => {
    const q = new URLSearchParams({ q: query.trim(), limit: String(limit) });
    return apiFetch<Envelope<PlaceSearchResponse>>(`/api/locations/search?${q.toString()}`);
  },

  reverseGeocode: (latitude: number, longitude: number) => {
    const q = new URLSearchParams({ lat: String(latitude), lng: String(longitude) });
    return apiFetch<
      Envelope<{
        latitude: number;
        longitude: number;
        label: string;
        streetAddress: string | null;
        subcity: string | null;
        city: string | null;
        region: string | null;
      }>
    >(`/api/locations/reverse?${q.toString()}`);
  },

  getDeliveryTracking: (deliveryId: string) =>
    apiFetch<Envelope<DeliveryTrackingSnapshot>>(
      `/api/deliveries/${encodeURIComponent(deliveryId)}/tracking`
    ),

  getDeliveryTrackingHistory: (deliveryId: string, page = 1, limit = 50) =>
    apiFetch<Envelope<DeliveryTrackingHistoryResponse>>(
      `/api/deliveries/${encodeURIComponent(deliveryId)}/tracking/history?page=${page}&limit=${limit}`
    ),

  startDeliveryTracking: (
    deliveryId: string,
    coords?: { latitude: number; longitude: number; accuracy?: number }
  ) =>
    apiFetch<Envelope<DeliveryTrackingSnapshot>>(
      `/api/deliveries/${encodeURIComponent(deliveryId)}/tracking/start`,
      {
        method: 'POST',
        body: JSON.stringify(coords ?? {}),
      }
    ),

  stopDeliveryTracking: (
    deliveryId: string,
    coords?: { latitude: number; longitude: number; accuracy?: number; reason?: string }
  ) =>
    apiFetch<Envelope<DeliveryTrackingSnapshot>>(
      `/api/deliveries/${encodeURIComponent(deliveryId)}/tracking/stop`,
      {
        method: 'POST',
        body: JSON.stringify(coords ?? {}),
      }
    ),
};

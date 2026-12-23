import {
  ApiResponse,
  Envelope,
  IntercityShipment,
  IntercityShipmentPickup,
  WorkerFreightEarnings,
} from '../types';
import { apiFetch, appendUploadFile } from './api';

export interface ShipmentPickupStop {
  id: string;
  pickupSequence: number;
  pickupAddress: string;
  status: string;
  collectedAt?: string | null;
}

export interface ShipmentEventItem {
  id?: string;
  status: string;
  notes?: string | null;
  occurredAt: string;
}

export interface ShipmentIncidentItem {
  id: string;
  incidentType?: string;
  type?: string;
  severity?: string;
  title?: string;
  description?: string;
  status?: string;
  createdAt?: string;
}

export interface BuyerShipmentResponse {
  shipmentCreated?: boolean;
  shipmentId?: string;
  shipmentOrderId?: string;
  trackingNumber?: string;
  status?: string;
  orderStatus?: string;
  customerOrderStatus?: string;
  originCity?: string;
  destinationCity?: string;
  scheduledPickupDate?: string | null;
  estimatedArrivalDate?: string | null;
  cargoWeightKg?: number | null;
  allocatedTransportCost?: number | null;
  deliveryOtp?: string | null;
  worker?: {
    id: string;
    fullName: string;
    phone?: string | null;
    deliveryProfile?: {
      vehicleType?: string;
      vehiclePlate?: string;
      hasRefrigeration?: boolean;
    } | null;
  } | null;
  pickups?: ShipmentPickupStop[];
  events?: ShipmentEventItem[];
  incidents?: ShipmentIncidentItem[];
  confirmation?: {
    receivedQuantityKg?: number;
    shortageQuantityKg?: number;
    cargoCondition?: string;
    hasDispute?: boolean;
  } | null;
}

export const logisticsApi = {
  getBuyerShipment: (orderId: string) =>
    apiFetch<Envelope<BuyerShipmentResponse>>(
      `/api/logistics/buyer/shipment/${encodeURIComponent(orderId)}`
    ),

  regenerateOtp: (orderId: string) =>
    apiFetch<Envelope<{ deliveryOtp?: string }>>(
      `/api/logistics/buyer/orders/${encodeURIComponent(orderId)}/regenerate-otp`,
      { method: 'POST' }
    ),

  verifyDelivery: (payload: {
    shipmentOrderId: string;
    otpCode: string;
    receivedQuantityKg: number;
    cargoCondition?: string;
    buyerNotes?: string;
    photoEvidenceUrl?: string;
    raiseDispute?: boolean;
  }) =>
    apiFetch<Envelope<Record<string, unknown>>>('/api/logistics/shipments/deliver', {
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
      estimatedDelayHours?: number;
      latitude?: number;
      longitude?: number;
      photoEvidenceUrl?: string;
    }
  ) =>
    apiFetch<ApiResponse<Record<string, unknown>>>(
      `/api/logistics/shipments/${encodeURIComponent(shipmentId)}/incidents`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  uploadMedia: (
    file: { uri: string; name: string; type: string },
    folder = 'delivery_evidence'
  ) => {
    const form = new FormData();
    appendUploadFile(form, 'file', file);
    form.append('folder', folder);
    return apiFetch<ApiResponse<{ secureUrl: string; publicId?: string }>>(
      '/api/logistics/upload',
      {
        method: 'POST',
        body: form,
      },
      { timeoutMs: 45_000 }
    );
  },

  // ─── Worker Inter-City Freight ───────────────────────────────────
  getWorkerEarnings: () =>
    apiFetch<Envelope<WorkerFreightEarnings>>('/api/logistics/worker/earnings'),

  getWorkerShipments: (status?: string) => {
    const qs = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    return apiFetch<Envelope<IntercityShipment[]>>(`/api/logistics/worker/shipments${qs}`);
  },

  getAvailableShipments: () =>
    apiFetch<ApiResponse<IntercityShipment[]> & { meta?: Record<string, unknown> }>(
      '/api/logistics/shipments/available'
    ),

  acceptShipment: (shipmentId: string) =>
    apiFetch<Envelope<IntercityShipment>>(
      `/api/logistics/shipments/${encodeURIComponent(shipmentId)}/accept`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  rejectShipment: (shipmentId: string, reason: string) =>
    apiFetch<Envelope<Record<string, unknown>>>(
      `/api/logistics/shipments/${encodeURIComponent(shipmentId)}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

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
    apiFetch<Envelope<IntercityShipment>>(
      `/api/logistics/shipments/${encodeURIComponent(shipmentId)}/milestone`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getShipmentDetails: (shipmentId: string) =>
    apiFetch<Envelope<IntercityShipment>>(
      `/api/logistics/shipments/${encodeURIComponent(shipmentId)}`
    ),

  // ─── Farmer Bulk Freight Pickups & Handover ──────────────────────
  getFarmerOrders: () =>
    apiFetch<Envelope<IntercityShipmentPickup[]>>('/api/logistics/farmer/orders'),

  confirmFarmerAvailability: (orderId: string) =>
    apiFetch<Envelope<Record<string, unknown>>>(
      `/api/logistics/farmer/orders/${encodeURIComponent(orderId)}/confirm-availability`,
      { method: 'PATCH' }
    ),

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
    apiFetch<Envelope<Record<string, unknown>>>(
      `/api/logistics/shipments/${encodeURIComponent(shipmentId)}/pickups/${encodeURIComponent(pickupId)}/confirm`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
};

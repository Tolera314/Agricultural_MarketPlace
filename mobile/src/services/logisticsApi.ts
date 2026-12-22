import { ApiResponse, Envelope } from '../types';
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
      }
    );
  },
};

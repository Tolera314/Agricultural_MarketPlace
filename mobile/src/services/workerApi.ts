import {
  CashReconciliation,
  CorridorBatch,
  DeliveryJob,
  DeliveryOffer,
  Envelope,
  Notification,
  SupportTicketInput,
  WorkerDashboard,
  WorkerEarningsReport,
  WorkerProfile,
  WorkerProfileUpdateInput,
} from '../types';
import { apiFetch, appendUploadFile } from './api';

export type WorkerEarningsPeriod = 'today' | 'week' | 'month';

export interface DeliveryStatusUpdateExtra {
  notes?: string;
  latitude?: number;
  longitude?: number;
  proofOfDeliveryCode?: string;
  proofOfDeliveryUrl?: string;
}

export const workerApi = {
  dashboard: () => apiFetch<Envelope<WorkerDashboard>>('/api/worker/dashboard'),

  offers: () =>
    apiFetch<Envelope<DeliveryOffer[] | { offers?: DeliveryOffer[] }>>('/api/worker/offers'),

  acceptOffer: (offerId: string) =>
    apiFetch<Envelope<DeliveryJob>>(`/api/worker/offers/${encodeURIComponent(offerId)}/accept`, {
      method: 'POST',
    }),

  rejectOffer: (offerId: string) =>
    apiFetch<Envelope<null>>(`/api/worker/offers/${encodeURIComponent(offerId)}/reject`, {
      method: 'POST',
    }),

  deliveries: (status?: string) =>
    apiFetch<Envelope<DeliveryJob[] | { deliveries?: DeliveryJob[]; jobs?: DeliveryJob[] }>>(
      `/api/worker/deliveries${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  activeDelivery: () =>
    apiFetch<Envelope<DeliveryJob | { delivery?: DeliveryJob; job?: DeliveryJob } | null>>(
      '/api/worker/deliveries/active'
    ),

  updateDeliveryStatus: (
    jobId: string,
    status: string,
    extra: DeliveryStatusUpdateExtra = {}
  ) =>
    apiFetch<Envelope<DeliveryJob>>(`/api/worker/deliveries/${encodeURIComponent(jobId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...extra }),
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
    apiFetch<Envelope<Record<string, unknown>>>(
      `/api/worker/deliveries/${encodeURIComponent(jobId)}/incident`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  uploadProof: async (
    jobId: string,
    fileUri: string,
    fileName: string,
    mimeType = 'image/jpeg',
    otpCode?: string
  ) => {
    const form = new FormData();
    appendUploadFile(form, 'file', { uri: fileUri, name: fileName, type: mimeType });
    if (jobId) form.append('jobId', jobId);
    if (otpCode) form.append('otpCode', otpCode);
    return apiFetch<Envelope<{ url?: string; secureUrl?: string }>>(
      '/api/worker/deliveries/upload-proof',
      { method: 'POST', body: form }
    );
  },

  earnings: (period: WorkerEarningsPeriod = 'month') =>
    apiFetch<Envelope<WorkerEarningsReport>>(
      `/api/worker/earnings?period=${encodeURIComponent(period)}`
    ),

  reconciliations: () =>
    apiFetch<
      Envelope<
        | CashReconciliation[]
        | { reconciliations?: CashReconciliation[]; records?: CashReconciliation[]; pendingTotal?: number }
      >
    >('/api/worker/reconciliations'),

  submitReconciliation: (data: {
    reconciliationIds: string[];
    paymentService?: string;
    referenceNumber?: string;
    notes?: string;
  }) =>
    apiFetch<Envelope<CashReconciliation>>('/api/worker/reconciliations/submit', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  profile: () =>
    apiFetch<Envelope<{ profile?: WorkerProfile } & WorkerProfile>>('/api/worker/profile'),

  updateProfile: (data: WorkerProfileUpdateInput) =>
    apiFetch<Envelope<WorkerProfile>>('/api/worker/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  notifications: () =>
    apiFetch<Envelope<Notification[] | { notifications?: Notification[]; items?: Notification[] }>>(
      '/api/worker/notifications'
    ),

  markNotificationRead: (id: string) =>
    apiFetch<Envelope<null>>(`/api/worker/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),

  support: (payload: SupportTicketInput) =>
    apiFetch<Envelope<{ id?: string }>>('/api/worker/support', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  corridorBatches: () =>
    apiFetch<Envelope<CorridorBatch[] | { batches?: CorridorBatch[] }>>(
      '/api/worker/corridors/batches'
    ),

  acceptCorridorBatch: (jobIds: string[]) =>
    apiFetch<Envelope<{ acceptedCount?: number }>>('/api/worker/corridors/batches/accept', {
      method: 'POST',
      body: JSON.stringify({ jobIds }),
    }),
};

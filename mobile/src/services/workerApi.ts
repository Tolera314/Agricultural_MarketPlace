import { apiFetch } from './api';

export const workerApi = {
  dashboard: () => apiFetch('/api/worker/dashboard'),
  offers: () => apiFetch('/api/worker/offers'),
  acceptOffer: (offerId: string) =>
    apiFetch(`/api/worker/offers/${offerId}/accept`, { method: 'POST' }),
  rejectOffer: (offerId: string) =>
    apiFetch(`/api/worker/offers/${offerId}/reject`, { method: 'POST' }),

  deliveries: (status?: string) =>
    apiFetch(`/api/worker/deliveries${status ? `?status=${status}` : ''}`),
  activeDelivery: () => apiFetch('/api/worker/deliveries/active'),
  updateDeliveryStatus: (jobId: string, status: string, extra?: any) =>
    apiFetch(`/api/worker/deliveries/${jobId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...extra }),
    }),
  reportIncident: (jobId: string, payload: any) =>
    apiFetch(`/api/worker/deliveries/${jobId}/incident`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  uploadProof: async (jobId: string, fileUri: string, fileName: string, mimeType = 'image/jpeg', otpCode?: string) => {
    const form = new FormData();
    form.append('file', { uri: fileUri, name: fileName, type: mimeType } as any);
    if (jobId) form.append('jobId', jobId);
    if (otpCode) form.append('otpCode', otpCode);
    return apiFetch('/api/worker/deliveries/upload-proof', { method: 'POST', body: form });
  },

  earnings: (period = '30d') => apiFetch(`/api/worker/earnings?period=${period}`),
  reconciliations: () => apiFetch('/api/worker/reconciliations'),
  submitReconciliation: (data: any) =>
    apiFetch('/api/worker/reconciliations/submit', { method: 'POST', body: JSON.stringify(data) }),

  profile: () => apiFetch('/api/worker/profile'),
  updateProfile: (data: any) =>
    apiFetch('/api/worker/profile', { method: 'PATCH', body: JSON.stringify(data) }),

  notifications: () => apiFetch('/api/worker/notifications'),
  markNotificationRead: (id: string) =>
    apiFetch(`/api/worker/notifications/${id}/read`, { method: 'PATCH' }),

  support: (payload: { subject: string; message: string; category?: string }) =>
    apiFetch('/api/worker/support', { method: 'POST', body: JSON.stringify(payload) }),

  corridorBatches: () => apiFetch('/api/worker/corridors/batches'),
  acceptCorridorBatch: (jobIds: string[]) =>
    apiFetch('/api/worker/corridors/batches/accept', {
      method: 'POST',
      body: JSON.stringify({ jobIds }),
    }),
};

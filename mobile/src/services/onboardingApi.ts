import {
  ApiResponse,
  AuthTokensPayload,
  OnboardingStatusResponse,
  SubmitFarmerApplicationInput,
  SubmitWorkerApplicationInput,
  UploadedDocumentResult,
} from '../types';
import { apiFetch, appendUploadFile } from './api';

export const onboardingApi = {
  getStatus: () =>
    apiFetch<ApiResponse<OnboardingStatusResponse>>('/api/onboarding/status'),

  selectRole: (role: 'BUYER' | 'FARMER' | 'DELIVERY_WORKER') =>
    apiFetch<ApiResponse<AuthTokensPayload>>('/api/onboarding/select-role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  getDraft: () =>
    apiFetch<ApiResponse<{ draft: Record<string, unknown> | null }>>('/api/onboarding/draft'),

  saveDraft: (draft: Record<string, unknown>) =>
    apiFetch<ApiResponse<{ savedAt: string }>>('/api/onboarding/draft', {
      method: 'POST',
      body: JSON.stringify({ draft }),
    }),

  uploadDocument: (file: { uri: string; name: string; type: string }) => {
    const form = new FormData();
    appendUploadFile(form, 'file', file);
    return apiFetch<ApiResponse<UploadedDocumentResult>>('/api/onboarding/upload', {
      method: 'POST',
      body: form,
    });
  },

  submitFarmer: (input: SubmitFarmerApplicationInput) =>
    apiFetch<ApiResponse<AuthTokensPayload & { profileId?: string; verificationStatus?: string }>>(
      '/api/onboarding/submit-farmer',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    ),

  submitWorker: (input: SubmitWorkerApplicationInput) =>
    apiFetch<ApiResponse<AuthTokensPayload & { profileId?: string; verificationStatus?: string }>>(
      '/api/onboarding/submit-worker',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    ),
};

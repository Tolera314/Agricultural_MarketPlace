import {
  ApiResponse,
  AuthTokensPayload,
  AuthUser,
  ChangePasswordInput,
  GoogleAuthResponsePayload,
  UpdateProfileInput,
} from '../types';
import { apiFetch, appendUploadFile, getRefreshToken } from './api';

export interface LoginInput {
  identifier: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterInput {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
}

export const authApi = {
  login: (input: LoginInput) =>
    apiFetch<ApiResponse<AuthTokensPayload>>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify(input) },
      { auth: false }
    ),

  register: (input: RegisterInput) =>
    apiFetch<ApiResponse<{ user?: AuthUser }>>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { auth: false }
    ),

  verifyOTP: (identifier: string, otpCode: string) =>
    apiFetch<ApiResponse<AuthTokensPayload>>(
      '/api/auth/verify-otp',
      {
        method: 'POST',
        body: JSON.stringify({ identifier, otpCode }),
      },
      { auth: false }
    ),

  resendOTP: (identifier: string) =>
    apiFetch<ApiResponse<null>>(
      '/api/auth/resend-otp',
      {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      },
      { auth: false }
    ),

  forgotPassword: (identifier: string) =>
    apiFetch<ApiResponse<null>>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      },
      { auth: false }
    ),

  verifyResetCode: (identifier: string, code: string) =>
    apiFetch<ApiResponse<{ valid: boolean; resetToken?: string; expiresInMinutes?: number }>>(
      '/api/auth/verify-reset-code',
      {
        method: 'POST',
        body: JSON.stringify({ identifier, code }),
      },
      { auth: false }
    ),

  resetPassword: (identifier: string, codeOrResetToken: string, newPassword: string, resetToken?: string) =>
    apiFetch<ApiResponse<null>>(
      '/api/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({
          identifier,
          ...(resetToken ? { resetToken } : { code: codeOrResetToken }),
          newPassword,
        }),
      },
      { auth: false }
    ),

  me: () => apiFetch<ApiResponse<{ user: AuthUser }>>('/api/auth/me'),

  googleAuth: (credential: string, redirectUri?: string) =>
    apiFetch<ApiResponse<GoogleAuthResponsePayload>>(
      '/api/auth/google',
      {
        method: 'POST',
        body: JSON.stringify({ credential, ...(redirectUri ? { redirectUri } : {}) }),
      },
      { auth: false }
    ),

  googleLink: (credential: string, password: string, redirectUri?: string) =>
    apiFetch<ApiResponse<GoogleAuthResponsePayload>>(
      '/api/auth/google/link',
      {
        method: 'POST',
        body: JSON.stringify({ credential, password, ...(redirectUri ? { redirectUri } : {}) }),
      },
      { auth: false }
    ),

  updateProfile: (input: UpdateProfileInput) =>
    apiFetch<ApiResponse<{ user: AuthUser }>>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  getPreferences: () =>
    apiFetch<ApiResponse<{ preferredLanguage: 'en' | 'am' | 'om'; orderSmsUpdates: boolean }>>(
      '/api/auth/preferences'
    ),

  updatePreferences: (input: {
    preferredLanguage?: 'en' | 'am' | 'om';
    orderSmsUpdates?: boolean;
  }) =>
    apiFetch<
      ApiResponse<{
        preferredLanguage: 'en' | 'am' | 'om';
        orderSmsUpdates: boolean;
        user?: AuthUser;
      }>
    >('/api/auth/preferences', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  changePassword: (input: ChangePasswordInput) =>
    apiFetch<ApiResponse<AuthTokensPayload>>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  uploadAvatar: (file: { uri: string; name: string; type: string }) => {
    const form = new FormData();
    appendUploadFile(form, 'avatar', file);
    return apiFetch<ApiResponse<{ avatarUrl: string; publicId?: string }>>(
      '/api/auth/profile/avatar',
      { method: 'POST', body: form }
    );
  },

  deleteAvatar: () =>
    apiFetch<ApiResponse<null>>('/api/auth/profile/avatar', { method: 'DELETE' }),

  registerPushToken: (token: string, platform: string) =>
    apiFetch<ApiResponse<{ id: string; platform: string; isActive: boolean }>>(
      '/api/auth/push-token',
      {
        method: 'POST',
        body: JSON.stringify({ token, platform }),
      }
    ),

  unregisterPushToken: (token: string) =>
    apiFetch<ApiResponse<null>>('/api/auth/push-token', {
      method: 'DELETE',
      body: JSON.stringify({ token }),
    }),

  logoutAll: () =>
    apiFetch<ApiResponse<null>>('/api/auth/logout-all', { method: 'POST' }, { retry: false }),

  logout: () => {
    const refreshToken = getRefreshToken();
    return apiFetch<ApiResponse<null>>(
      '/api/auth/logout',
      {
        method: 'POST',
        body: refreshToken ? JSON.stringify({ refreshToken }) : undefined,
      },
      { retry: false }
    ).catch(() => null);
  },
};

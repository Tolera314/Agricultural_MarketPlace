import { ApiResponse, AuthTokensPayload, AuthUser } from '../types';
import { apiFetch, getRefreshToken } from './api';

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
    apiFetch<ApiResponse<null>>(
      '/api/auth/verify-reset-code',
      {
        method: 'POST',
        body: JSON.stringify({ identifier, code }),
      },
      { auth: false }
    ),

  resetPassword: (identifier: string, code: string, newPassword: string) =>
    apiFetch<ApiResponse<null>>(
      '/api/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({ identifier, code, newPassword }),
      },
      { auth: false }
    ),

  me: () => apiFetch<ApiResponse<{ user: AuthUser }>>('/api/auth/me'),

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

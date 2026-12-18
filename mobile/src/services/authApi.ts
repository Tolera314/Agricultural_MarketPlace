import { apiFetch } from './api';
import { AuthUser } from '../types';

export interface LoginInput {
  identifier: string; // phone or email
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
    apiFetch<{ data: { accessToken?: string; token?: string; refreshToken?: string; user: AuthUser } }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify(input) },
      { auth: false }
    ),

  register: (input: RegisterInput) =>
    apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }, { auth: false }),

  verifyOTP: (identifier: string, otpCode: string) =>
    apiFetch('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ identifier, otpCode }),
    }, { auth: false }),

  resendOTP: (identifier: string) =>
    apiFetch('/api/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }, { auth: false }),

  forgotPassword: (identifier: string) =>
    apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }, { auth: false }),

  verifyResetCode: (identifier: string, code: string) =>
    apiFetch('/api/auth/verify-reset-code', {
      method: 'POST',
      body: JSON.stringify({ identifier, code }),
    }, { auth: false }),

  resetPassword: (identifier: string, code: string, newPassword: string) =>
    apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ identifier, code, newPassword }),
    }, { auth: false }),

  me: () => apiFetch<{ data: { user: AuthUser } }>('/api/auth/me'),

  logout: () =>
    apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {}),

  updateProfile: (data: { fullName?: string; phone?: string; email?: string }) =>
    apiFetch('/api/auth/profile', { method: 'PUT', body: JSON.stringify(data) }),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};

import { apiFetch } from './api';
import { Envelope } from '../types';
import { unwrapResponse } from '../utils/format';

export interface SupportConfig {
  supportContact: string | null;
  supportEmail: string | null;
  dispatchHotlineShort: string | null;
}

const DEFAULT_ENV_CONFIG: SupportConfig = {
  supportContact: process.env.EXPO_PUBLIC_SUPPORT_PHONE?.trim() || null,
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || 'support@agrimarket.et',
  dispatchHotlineShort: process.env.EXPO_PUBLIC_DISPATCH_SHORT?.trim() || null,
};

let cachedConfig: { value: SupportConfig; expiresAt: number } | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function fetchSupportConfig(): Promise<SupportConfig> {
  if (cachedConfig && cachedConfig.expiresAt > Date.now()) {
    return cachedConfig.value;
  }
  try {
    const res = await apiFetch<Envelope<SupportConfig>>(
      '/api/public/support-config',
      { method: 'GET' },
      { auth: false }
    );
    const data = unwrapResponse<SupportConfig>(res);
    const resolved: SupportConfig = {
      supportContact: data?.supportContact || DEFAULT_ENV_CONFIG.supportContact,
      supportEmail: data?.supportEmail || DEFAULT_ENV_CONFIG.supportEmail,
      dispatchHotlineShort: data?.dispatchHotlineShort || DEFAULT_ENV_CONFIG.dispatchHotlineShort,
    };
    cachedConfig = { value: resolved, expiresAt: Date.now() + CACHE_TTL_MS };
    return resolved;
  } catch {
    return DEFAULT_ENV_CONFIG;
  }
}

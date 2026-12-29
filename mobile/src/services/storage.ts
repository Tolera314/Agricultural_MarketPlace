import * as SecureStore from 'expo-secure-store';
import { AuthUser, Role } from '../types';
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  setAccessToken,
  setRefreshToken,
} from './api';

const USER_KEY = 'agrimarket_user';

let persistSessionEnabled = true;

export function setSessionPersistence(persist: boolean): void {
  persistSessionEnabled = Boolean(persist);
}

export function isSessionPersistenceEnabled(): boolean {
  return persistSessionEnabled;
}

async function clearPersistedStorage(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(USER_KEY),
  ]).catch(() => {});
}

const VALID_ROLES: ReadonlySet<Role> = new Set([
  'FARMER',
  'BUYER',
  'DELIVERY_WORKER',
  'ADMIN',
  'SUPERADMIN',
]);

export function isValidStoredUser(value: unknown): value is AuthUser {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AuthUser>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.fullName === 'string' &&
    typeof candidate.role === 'string' &&
    VALID_ROLES.has(candidate.role as Role)
  );
}

export async function saveSession(
  tokens: {
    accessToken?: string | null;
    token?: string | null;
    refreshToken?: string | null;
  },
  user: AuthUser | null,
  options?: { persist?: boolean }
): Promise<void> {
  const access = tokens.accessToken || tokens.token || null;
  const refresh = tokens.refreshToken || null;
  if (access) {
    setAccessToken(access);
  }
  if (refresh) {
    setRefreshToken(refresh);
  }

  if (options?.persist !== undefined) {
    persistSessionEnabled = Boolean(options.persist);
  }
  if (!persistSessionEnabled) {
    await clearPersistedStorage();
    return;
  }

  if (access) {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, access);
  }
  if (refresh) {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refresh);
  }
  if (user) {
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
  }
}

export async function loadSession(): Promise<{ user: AuthUser | null; hasTokens: boolean }> {
  try {
    const [access, refresh, userRaw] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.getItemAsync(USER_KEY),
    ]);
    if (access) setAccessToken(access);
    if (refresh) setRefreshToken(refresh);

    let parsedUser: AuthUser | null = null;
    if (userRaw) {
      const candidate: unknown = JSON.parse(userRaw);
      if (isValidStoredUser(candidate)) {
        parsedUser = candidate;
      }
    }

    return {
      user: parsedUser,
      hasTokens: Boolean(access || refresh),
    };
  } catch {
    return { user: null, hasTokens: false };
  }
}

export async function clearSession(): Promise<void> {
  persistSessionEnabled = true;
  setAccessToken(null);
  setRefreshToken(null);
  await clearPersistedStorage();
}

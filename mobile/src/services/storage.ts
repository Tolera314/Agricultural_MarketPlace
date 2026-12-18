import * as SecureStore from 'expo-secure-store';
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  setAccessToken,
  setRefreshToken,
} from './api';

const USER_KEY = 'agrimarket_user';

export async function saveSession(tokens: {
  accessToken?: string | null;
  token?: string | null;
  refreshToken?: string | null;
}, user: any) {
  const access = tokens.accessToken || tokens.token || null;
  const refresh = tokens.refreshToken || null;
  if (access) {
    setAccessToken(access);
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, access);
  }
  if (refresh) {
    setRefreshToken(refresh);
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refresh);
  }
  if (user) {
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
  }
}

export async function loadSession(): Promise<{ user: any | null }> {
  try {
    const [access, refresh, userRaw] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.getItemAsync(USER_KEY),
    ]);
    if (access) setAccessToken(access);
    if (refresh) setRefreshToken(refresh);
    return { user: userRaw ? JSON.parse(userRaw) : null };
  } catch {
    return { user: null };
  }
}

export async function clearSession() {
  setAccessToken(null);
  setRefreshToken(null);
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(USER_KEY),
  ]).catch(() => {});
}

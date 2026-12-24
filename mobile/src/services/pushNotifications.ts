import { Platform } from 'react-native';
import { authApi } from './authApi';

let registeredPushToken: string | null = null;

/**
 * Registers the device for remote Expo push notifications when the optional
 * `expo-notifications` native module is present in the build.
 * Degrades cleanly to no-op in Expo Go web/offline/headless test environments.
 */
export async function syncPushTokenForUser(): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  try {
    // Dynamically resolve optional expo-notifications if installed in native build
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Notifications = require('expo-notifications');
    if (!Notifications?.getPermissionsAsync || !Notifications?.getExpoPushTokenAsync) {
      return null;
    }

    const perms = await Notifications.getPermissionsAsync();
    let finalStatus = perms?.status;
    if (finalStatus !== 'granted' && Notifications.requestPermissionsAsync) {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested?.status;
    }
    if (finalStatus !== 'granted') return null;

    const projectId =
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() || undefined;
    const tokenResp = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = typeof tokenResp?.data === 'string' ? tokenResp.data.trim() : '';
    if (!token) return null;

    await authApi.registerPushToken(token, Platform.OS);
    registeredPushToken = token;
    return token;
  } catch {
    // Optional dependency not linked or simulator without push entitlement
    return null;
  }
}

export async function clearPushTokenOnSignOut(): Promise<void> {
  const token = registeredPushToken;
  registeredPushToken = null;
  if (!token) return;
  try {
    await authApi.unregisterPushToken(token);
  } catch {
    // Non-fatal during sign-out
  }
}

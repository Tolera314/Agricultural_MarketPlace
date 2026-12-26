import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { ApiClientError } from '../../services/api';
import {
  GOOGLE_REDIRECT_URI,
  consumePendingGoogleAuthAsync,
  describeGoogleAuthError,
  resolvePostGoogleRoute,
  stashPendingGoogleLinkAsync,
} from '../../services/googleRedirect';
import { Button } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';

/**
 * Deep-link target for the native Google Sign-In flow. Google redirects to the
 * backend callback, which 302s here with `code` + `state`. We verify `state`,
 * exchange the code via the existing /api/auth/google endpoint, and route home.
 * For account linking we stash the credential and return to the previous screen,
 * where GoogleAuthButton picks it up and asks for the account password.
 */
export default function GoogleAuthCallback() {
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { loginWithGoogle } = useAuth();
  const params = useLocalSearchParams<{
    code?: string;
    state?: string;
    error?: string;
    error_description?: string;
  }>();
  const [failed, setFailed] = useState<string | null>(null);
  const handledRef = useRef(false);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(auth)/login');
    }
  };

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    let active = true;

    const fail = (message: string) => {
      if (!active) return;
      setFailed(message);
      Alert.alert('Google Sign-In', message, [{ text: 'OK', onPress: goBack }]);
    };

    void (async () => {
      const pending = await consumePendingGoogleAuthAsync();
      if (!active) return;
      if (!pending) {
        fail('Sign-in session expired. Please try again.');
        return;
      }
      if (params.state !== pending.state) {
        fail('Invalid sign-in response. Please try again.');
        return;
      }
      if (params.error) {
        fail(describeGoogleAuthError(params.error, params.error_description));
        return;
      }

      const code = typeof params.code === 'string' ? params.code : '';
      if (!code) {
        fail('Google did not return an authorization code. Please try again.');
        return;
      }

      if (pending.mode === 'link') {
        await stashPendingGoogleLinkAsync({ credential: code, redirectUri: GOOGLE_REDIRECT_URI });
        goBack();
        return;
      }

      try {
        const user = await loginWithGoogle(code, GOOGLE_REDIRECT_URI);
        if (!active) return;
        router.replace(resolvePostGoogleRoute(user, pending.redirect));
      } catch (err: unknown) {
        if (!active) return;
        if (err instanceof ApiClientError && err.code === 'REQUIRES_LINK_VERIFICATION') {
          await stashPendingGoogleLinkAsync({
            credential: err.linkCredential || '',
            redirectUri: GOOGLE_REDIRECT_URI,
            email: err.email,
            message: err.message,
          });
          goBack();
          return;
        }
        const message = err instanceof Error ? err.message : 'Unable to sign in with Google.';
        setFailed(message);
        Alert.alert('Google Sign-In failed', message, [
          { text: 'OK', onPress: () => router.replace('/(auth)/login') },
        ]);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top + Spacing.xl,
          paddingBottom: insets.bottom + Spacing.xl,
        },
      ]}
    >
      {failed ? (
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={[styles.iconWrap, { backgroundColor: theme.dangerBg }]}>
            <Ionicons name="alert-circle-outline" size={36} color={theme.danger} />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>Sign-in incomplete</Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>{failed}</Text>
          <Button title="Back to Sign In" onPress={goBack} style={{ marginTop: Spacing.lg }} />
        </View>
      ) : (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.textSecondary }]}>Completing Google sign-in…</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  loading: { alignItems: 'center', gap: Spacing.md },
  loadingText: { fontSize: FontSize.sm },
  card: {
    borderRadius: Radius.xxl,
    borderWidth: 1,
    padding: Spacing.xxxl,
    alignItems: 'center',
    maxWidth: 380,
    width: '100%',
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  title: { fontSize: FontSize.xxl, fontWeight: '800' },
  body: {
    fontSize: FontSize.sm,
    textAlign: 'center',
    marginTop: Spacing.sm,
    lineHeight: 20,
  },
});

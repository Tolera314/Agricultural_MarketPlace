import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { ApiClientError } from '../../services/api';
import {
  GOOGLE_CLIENT_ID,
  buildGoogleAuthUrl,
  consumePendingGoogleLinkAsync,
  isGoogleRedirectConfigured,
  resolvePostGoogleRoute,
} from '../../services/googleRedirect';
import { Button, Input } from '../ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

WebBrowser.maybeCompleteAuthSession();

export interface GoogleAuthButtonProps {
  mode?: 'signin' | 'link';
  onLinked?: () => void;
}

interface PendingLinkState {
  credential: string;
  redirectUri?: string;
  email: string;
  message: string;
}

function LinkAccountModal({
  pendingLink,
  linkPassword,
  linkError,
  busy,
  onPasswordChange,
  onCancel,
  onSubmit,
}: {
  pendingLink: PendingLinkState | null;
  linkPassword: string;
  linkError: string | null;
  busy: boolean;
  onPasswordChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal
      visible={Boolean(pendingLink)}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Link Existing Account</Text>
          <Text style={styles.modalDesc}>
            {pendingLink?.message ||
              `An account already exists for ${pendingLink?.email}. Enter your password to link Google securely.`}
          </Text>
          {linkError ? <Text style={styles.modalError}>{linkError}</Text> : null}
          <Input
            label="Account password"
            icon="lock-closed-outline"
            secureTextEntry
            value={linkPassword}
            onChangeText={onPasswordChange}
            placeholder="Enter password"
          />
          <View style={styles.modalActions}>
            <Button title="Cancel" variant="outline" onPress={onCancel} style={{ flex: 1 }} />
            <Button title="Link & Sign In" loading={busy} onPress={onSubmit} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function useLinkSubmission(
  mode: 'signin' | 'link',
  onLinked?: () => void,
  setPendingLink?: (value: PendingLinkState | null) => void
) {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { linkGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [linkPassword, setLinkPassword] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const submitLink = useCallback(
    async (pendingLink: PendingLinkState) => {
      if (!pendingLink.credential) {
        setLinkError(
          'This sign-in session can no longer be used for linking. Please sign in with your password, then link Google from Account Settings.'
        );
        return;
      }
      if (!linkPassword) {
        setLinkError('Enter your existing AgriMarket password to verify account ownership.');
        return;
      }
      setBusy(true);
      setLinkError(null);
      try {
        const user = await linkGoogle(
          pendingLink.credential,
          linkPassword,
          pendingLink.redirectUri
        );
        setPendingLink?.(null);
        if (mode === 'link') {
          onLinked?.();
          Alert.alert('Linked', 'Google account linked successfully.');
        } else {
          router.replace(resolvePostGoogleRoute(user, redirect));
        }
      } catch (err: unknown) {
        setLinkError(err instanceof Error ? err.message : 'Password verification failed.');
      } finally {
        setBusy(false);
      }
    },
    [linkPassword, linkGoogle, mode, onLinked, redirect, router, setPendingLink]
  );

  return { busy, setBusy, linkPassword, setLinkPassword, linkError, setLinkError, submitLink };
}

/**
 * Native flow (Expo Go / dev / production builds): opens the system browser at
 * Google with the backend https callback as redirect_uri. The backend bounces the
 * result back into the app via deep link (app/auth/google), which exchanges the
 * code through POST /api/auth/google.
 */
function NativeGoogleButton({ mode = 'signin', onLinked }: GoogleAuthButtonProps) {
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const [pendingLink, setPendingLink] = useState<PendingLinkState | null>(null);
  const link = useLinkSubmission(mode, onLinked, setPendingLink);
  const { setLinkPassword: resetLinkPassword, setLinkError: resetLinkError } = link;
  const handledLinkRef = useRef<string | null>(null);

  // Pick up link credentials stashed by the /auth/google callback route
  // (explicit "Link Google Account" mode, or a 409 REQUIRES_LINK_VERIFICATION).
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const stashed = await consumePendingGoogleLinkAsync();
        if (!stashed || cancelled) return;
        const key = `${stashed.credential}|${stashed.email || ''}`;
        if (handledLinkRef.current === key) return;
        handledLinkRef.current = key;
        if (!stashed.credential) {
          Alert.alert(
            'Link Google Account',
            'Please sign in with your password first, then link your Google account from Account Settings.'
          );
          return;
        }
        setPendingLink({
          credential: stashed.credential,
          redirectUri: stashed.redirectUri,
          email: stashed.email || 'your account email',
          message: stashed.message || 'Enter your AgriMarket password to verify ownership and link this Google account.',
        });
        resetLinkPassword('');
        resetLinkError(null);
      })();
      return () => {
        cancelled = true;
      };
    }, [resetLinkPassword, resetLinkError])
  );

  const handlePress = async () => {
    link.setBusy(true);
    try {
      const authUrl = await buildGoogleAuthUrl(mode, redirect);
      await WebBrowser.openBrowserAsync(authUrl);
    } catch {
      Alert.alert('Google Sign-In', 'Unable to open Google sign-in. Please try again.');
    } finally {
      link.setBusy(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.btn, link.busy && styles.btnDisabled]}
        disabled={link.busy}
        onPress={() => void handlePress()}
        activeOpacity={0.8}
      >
        {link.busy ? (
          <ActivityIndicator size="small" color={Colors.primary} />
        ) : (
          <Ionicons name="logo-google" size={18} color="#DB4437" />
        )}
        <Text style={styles.btnText}>
          {link.busy
            ? 'Connecting to Google…'
            : mode === 'link'
            ? 'Link Google Account'
            : 'Continue with Google'}
        </Text>
      </TouchableOpacity>
      <LinkAccountModal
        pendingLink={pendingLink}
        linkPassword={link.linkPassword}
        linkError={link.linkError}
        busy={link.busy}
        onPasswordChange={link.setLinkPassword}
        onCancel={() => setPendingLink(null)}
        onSubmit={() => pendingLink && void link.submitLink(pendingLink)}
      />
    </>
  );
}

/**
 * Web flow: GIS-style auth session — unchanged from the previous implementation.
 */
function WebGoogleButton({ mode = 'signin', onLinked }: GoogleAuthButtonProps) {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { user: currentUser, loginWithGoogle, linkGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [pendingLink, setPendingLink] = useState<PendingLinkState | null>(null);
  const [linkPassword, setLinkPassword] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const lastHandledTokenRef = useRef<string | null>(null);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: GOOGLE_CLIENT_ID,
    webClientId: GOOGLE_CLIENT_ID,
  });

  useEffect(() => {
    if (!response) return;

    if (response.type === 'cancel' || response.type === 'dismiss' || response.type === 'error') {
      void Promise.resolve().then(() => {
        setBusy(false);
        if (response.type === 'error') {
          Alert.alert('Google Sign-In', response.error?.message || 'Authentication failed.');
        }
      });
      return;
    }

    if (response.type !== 'success') return;

    const credential =
      response.authentication?.idToken ||
      response.params?.id_token ||
      '';
    if (!credential || lastHandledTokenRef.current === credential) return;
    lastHandledTokenRef.current = credential;

    const redirectUri = request?.redirectUri;

    if (mode === 'link') {
      void Promise.resolve().then(() => {
        setBusy(false);
        setPendingLink({
          credential,
          redirectUri,
          email: currentUser?.email || 'your account email',
          message: 'Enter your AgriMarket password to verify ownership and link this Google account.',
        });
        setLinkPassword('');
        setLinkError(null);
      });
      return;
    }

    let active = true;

    loginWithGoogle(credential, redirectUri)
      .then((user) => {
        if (active) {
          router.replace(resolvePostGoogleRoute(user, redirect));
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.code === 'REQUIRES_LINK_VERIFICATION') {
          setPendingLink({
            credential,
            redirectUri,
            email: err.email || 'your account email',
            message: err.message,
          });
          setLinkPassword('');
          setLinkError(null);
          return;
        }
        Alert.alert(
          'Google Sign-In failed',
          err instanceof Error ? err.message : 'Unable to sign in with Google.'
        );
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [response, request?.redirectUri, mode, currentUser?.email, loginWithGoogle, redirect, router]);

  const handlePress = async () => {
    setBusy(true);
    try {
      await promptAsync();
    } catch {
      setBusy(false);
    }
  };

  const submitLink = async () => {
    if (!pendingLink) return;
    if (!linkPassword) {
      setLinkError('Enter your existing AgriMarket password to verify account ownership.');
      return;
    }
    setBusy(true);
    setLinkError(null);
    try {
      const user = await linkGoogle(pendingLink.credential, linkPassword, pendingLink.redirectUri);
      setPendingLink(null);
      if (mode === 'link') {
        onLinked?.();
        Alert.alert('Linked', 'Google account linked successfully.');
      } else {
        router.replace(resolvePostGoogleRoute(user, redirect));
      }
    } catch (err: unknown) {
      setLinkError(err instanceof Error ? err.message : 'Password verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.btn, (!request || busy) && styles.btnDisabled]}
        disabled={!request || busy}
        onPress={() => void handlePress()}
        activeOpacity={0.8}
      >
        <Ionicons name="logo-google" size={18} color="#DB4437" />
        <Text style={styles.btnText}>
          {busy
            ? 'Connecting to Google…'
            : mode === 'link'
            ? 'Link Google Account'
            : 'Continue with Google'}
        </Text>
      </TouchableOpacity>
      <LinkAccountModal
        pendingLink={pendingLink}
        linkPassword={linkPassword}
        linkError={linkError}
        busy={busy}
        onPasswordChange={setLinkPassword}
        onCancel={() => setPendingLink(null)}
        onSubmit={() => void submitLink()}
      />
    </>
  );
}

function SetupGoogleButton({ mode = 'signin' }: GoogleAuthButtonProps) {
  const missing =
    Platform.OS === 'web'
      ? 'EXPO_PUBLIC_GOOGLE_CLIENT_ID'
      : 'EXPO_PUBLIC_GOOGLE_CLIENT_ID and EXPO_PUBLIC_GOOGLE_REDIRECT_URI';
  return (
    <TouchableOpacity
      style={styles.btn}
      onPress={() =>
        Alert.alert(
          'Google Sign-In setup',
          `Set ${missing} in mobile/.env to enable Google OAuth.`
        )
      }
      activeOpacity={0.8}
    >
      <Ionicons name="logo-google" size={18} color="#DB4437" />
      <Text style={styles.btnText}>
        {mode === 'link' ? 'Link Google Account' : 'Continue with Google'}
      </Text>
    </TouchableOpacity>
  );
}

export function GoogleAuthButton({ mode = 'signin', onLinked }: GoogleAuthButtonProps) {
  const configured =
    Platform.OS === 'web' ? Boolean(GOOGLE_CLIENT_ID) : isGoogleRedirectConfigured();
  if (!configured) return <SetupGoogleButton mode={mode} />;
  return Platform.OS === 'web' ? (
    <WebGoogleButton mode={mode} onLinked={onLinked} />
  ) : (
    <NativeGoogleButton mode={mode} onLinked={onLinked} />
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surface,
    paddingVertical: 12,
    paddingHorizontal: Spacing.lg,
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xxl,
    padding: Spacing.xl,
  },
  modalTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  modalDesc: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 4, marginBottom: Spacing.md },
  modalError: { fontSize: FontSize.xs, color: Colors.danger, fontWeight: '700', marginBottom: Spacing.sm },
  modalActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
});

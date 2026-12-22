import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { ApiClientError } from '../../services/api';
import { homeRouteForRole } from '../../app/index';
import { Button, Input } from '../ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim() || '';

interface PendingLinkState {
  credential: string;
  redirectUri?: string;
  email: string;
  message: string;
}

export interface GoogleAuthButtonProps {
  mode?: 'signin' | 'link';
  onLinked?: () => void;
}

function ConfiguredGoogleButton({ mode = 'signin', onLinked }: GoogleAuthButtonProps) {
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
          const safeRedirect =
            redirect && redirect.startsWith('/') && !redirect.startsWith('//') && user.role === 'BUYER'
              ? (redirect as Href)
              : null;
          router.replace(safeRedirect ?? homeRouteForRole(user.role, user.onboardingStatus));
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
  }, [response, request?.redirectUri, mode, currentUser?.email, loginWithGoogle, router]);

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
        const safeRedirect =
          redirect && redirect.startsWith('/') && !redirect.startsWith('//') && user.role === 'BUYER'
            ? (redirect as Href)
            : null;
        router.replace(safeRedirect ?? homeRouteForRole(user.role, user.onboardingStatus));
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

      <Modal
        visible={Boolean(pendingLink)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingLink(null)}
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
              onChangeText={setLinkPassword}
              placeholder="Enter password"
            />
            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => setPendingLink(null)}
                style={{ flex: 1 }}
              />
              <Button
                title="Link & Sign In"
                loading={busy}
                onPress={() => void submitLink()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

export function GoogleAuthButton({ mode = 'signin', onLinked }: GoogleAuthButtonProps) {
  if (!GOOGLE_CLIENT_ID) {
    return (
      <TouchableOpacity
        style={styles.btn}
        onPress={() =>
          Alert.alert(
            'Google Sign-In setup',
            'Set EXPO_PUBLIC_GOOGLE_CLIENT_ID in mobile/.env to enable Google OAuth.'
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
  return <ConfiguredGoogleButton mode={mode} onLinked={onLinked} />;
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

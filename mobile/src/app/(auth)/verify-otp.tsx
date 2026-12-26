import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Input } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { ApiClientError } from '../../services/api';
import { sanitizeInternalRedirect } from '../../utils/navigation';
import { homeRouteForRole } from '../index';

export default function VerifyOtpScreen() {
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { identifier, redirect } = useLocalSearchParams<{ identifier?: string; redirect?: string }>();
  const { verifyOTP, resendOTP, adoptSession } = useAuth();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const id = identifier || '';

  const submit = async () => {
    if (code.trim().length < 4) {
      setError('Enter the verification code.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await verifyOTP(id, code.trim());
      if (data?.accessToken || data?.token || data?.user) {
        const adopted = await adoptSession(data);
        const nextUser = adopted ?? data.user;
        const safeRedirect =
          nextUser?.role === 'BUYER'
            ? sanitizeInternalRedirect(redirect, ['/(buyer)/', '/shared/'])
            : null;
        router.replace(safeRedirect ?? homeRouteForRole(nextUser?.role, nextUser?.onboardingStatus));
      } else {
        router.replace('/(auth)/login');
      }
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Invalid or expired code.');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    setInfo(null);
    try {
      await resendOTP(id);
      setInfo('A new code has been sent.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Could not resend code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: Math.max(Spacing.xl, insets.top + Spacing.lg), paddingBottom: insets.bottom + Spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Ionicons name="shield-checkmark-outline" size={40} color={theme.primary} />
          <Text style={[styles.title, { color: theme.text }]}>Verify your phone</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Enter the 6-digit code sent to {id || 'your phone'}
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {error ? (
            <View style={[styles.errorBox, { backgroundColor: theme.dangerBg }]}>
              <Ionicons name="alert-circle" size={16} color={theme.danger} />
              <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            </View>
          ) : null}
          {info ? (
            <View style={[styles.infoBox, { backgroundColor: theme.successBg }]}>
              <Ionicons name="checkmark-circle" size={16} color={theme.success} />
              <Text style={[styles.infoText, { color: theme.success }]}>{info}</Text>
            </View>
          ) : null}

          <Input
            label="Verification code"
            icon="keypad-outline"
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="••••••"
            style={undefined}
          />

          <Button title="Verify" onPress={submit} loading={loading} />
          <Button
            title={resending ? 'Sending…' : 'Resend code'}
            variant="ghost"
            onPress={resend}
            disabled={resending}
            style={{ marginTop: Spacing.sm }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
  header: { alignItems: 'center', marginBottom: Spacing.xl },
  title: { fontSize: FontSize.xl, fontWeight: '800', marginTop: Spacing.sm },
  subtitle: { fontSize: FontSize.sm, marginTop: 4, textAlign: 'center' },
  card: {
    borderRadius: Radius.xxl,
    borderWidth: 1,
    padding: Spacing.xxl,
  },
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md,
  },
  errorText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },
  infoBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md,
  },
  infoText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },
});

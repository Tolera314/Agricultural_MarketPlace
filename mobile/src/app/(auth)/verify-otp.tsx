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
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Input } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { ApiClientError } from '../../services/api';
import { sanitizeInternalRedirect } from '../../utils/navigation';
import { homeRouteForRole } from '../index';

export default function VerifyOtpScreen() {
  const router = useRouter();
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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Ionicons name="shield-checkmark-outline" size={40} color={Colors.primary} />
          <Text style={styles.title}>Verify your phone</Text>
          <Text style={styles.subtitle}>
            Enter the 6-digit code sent to {id || 'your phone'}
          </Text>
        </View>

        <View style={styles.card}>
          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={Colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          {info ? (
            <View style={styles.infoBox}>
              <Ionicons name="checkmark-circle" size={16} color={Colors.success} />
              <Text style={styles.infoText}>{info}</Text>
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
  flex: { flex: 1, backgroundColor: Colors.background },
  container: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
  header: { alignItems: 'center', marginBottom: Spacing.xl },
  title: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text, marginTop: Spacing.sm },
  subtitle: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 4, textAlign: 'center' },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
  },
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.dangerBg, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md,
  },
  errorText: { flex: 1, fontSize: FontSize.sm, color: Colors.danger, fontWeight: '600' },
  infoBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.successBg, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md,
  },
  infoText: { flex: 1, fontSize: FontSize.sm, color: Colors.success, fontWeight: '600' },
});

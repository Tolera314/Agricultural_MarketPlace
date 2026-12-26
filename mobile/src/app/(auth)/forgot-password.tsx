import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Button, Input } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { authApi } from '../../services/authApi';
import { getErrorMessage } from '../../utils/format';

export default function ForgotPasswordScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'request' | 'verify' | 'reset'>('request');
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [verifiedResetToken, setVerifiedResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const request = async () => {
    if (!identifier.trim()) {
      setError('Enter your phone or email.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.forgotPassword(identifier.trim());
      setVerifiedResetToken(null);
      setStep('verify');
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Could not send reset code.'));
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    if (!code.trim() || code.trim().length < 6) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await authApi.verifyResetCode(identifier.trim(), code.trim());
      const token = res?.data?.resetToken ?? null;
      setVerifiedResetToken(token);
      setStep('reset');
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Invalid or expired reset code.'));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!verifiedResetToken && !code.trim()) {
      setError('Verify your reset code first.');
      setStep('verify');
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/\d/.test(newPassword) ||
      !/[^A-Za-z0-9]/.test(newPassword)
    ) {
      setError('Password must be 8+ chars with uppercase, lowercase, number, and symbol.');
      return;
    }
    if (newPassword !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.resetPassword(
        identifier.trim(),
        code.trim(),
        newPassword,
        verifiedResetToken ?? undefined
      );
      setDone(true);
      redirectTimerRef.current = setTimeout(() => router.replace('/(auth)/login'), 1500);
    } catch (e: unknown) {
      setError(getErrorMessage(e, 'Reset failed. Check the code and try again.'));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>Password updated</Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>Redirecting you to sign in…</Text>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollCenter} keyboardShouldPersistTaps="handled">
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.text }]}>
          {step === 'request' ? 'Reset Password' : step === 'verify' ? 'Verify Reset Code' : 'Choose New Password'}
        </Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          {step === 'request'
            ? "Enter your phone number or email and we'll send you a reset code."
            : step === 'verify'
              ? `Code sent to ${identifier}. Verify the 6-digit code first.`
              : 'Code verified. Set your new AgriMarket password below.'}
        </Text>

        {step === 'request' ? (
          <>
            <Input
              label="Phone or Email"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="you@example.com or +251…"
            />
            {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
            <Button title="Send Reset Code" onPress={request} loading={busy} />
            <Button title="Back to Sign In" variant="ghost" onPress={() => router.back()} style={{ marginTop: Spacing.sm }} />
          </>
        ) : step === 'verify' ? (
          <>
            <Input label="Reset Code" value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="6-digit code" />
            {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
            <Button title="Verify Code" onPress={verifyCode} loading={busy} />
            <Button title="Resend code" variant="ghost" onPress={request} loading={busy} style={{ marginTop: Spacing.sm }} />
          </>
        ) : (
          <>
            <Input label="New Password" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="8+ chars, upper, lower, digit, symbol" />
            <Input label="Confirm Password" value={confirm} onChangeText={setConfirm} secureTextEntry placeholder="Repeat new password" />
            {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
            <Button title="Reset Password" onPress={reset} loading={busy} />
            <Button title="Back" variant="ghost" onPress={() => setStep('verify')} style={{ marginTop: Spacing.sm }} />
          </>
        )}
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, padding: Spacing.lg },
  scrollCenter: { flexGrow: 1, justifyContent: 'center' },
  card: { backgroundColor: Colors.surface, borderRadius: Radius.xxl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.xxl },
  title: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.sm, marginBottom: Spacing.lg, lineHeight: 20 },
  error: { fontSize: FontSize.xs, color: Colors.danger, marginBottom: Spacing.md },
});

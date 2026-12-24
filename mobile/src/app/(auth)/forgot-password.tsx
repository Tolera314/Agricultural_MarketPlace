import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Input } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { authApi } from '../../services/authApi';
import { getErrorMessage } from '../../utils/format';

export default function ForgotPasswordScreen() {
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
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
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
      <View style={styles.screen}>
        <View style={styles.card}>
          <Text style={styles.title}>Password updated</Text>
          <Text style={styles.sub}>Redirecting you to sign in…</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.title}>
          {step === 'request' ? 'Reset Password' : step === 'verify' ? 'Verify Reset Code' : 'Choose New Password'}
        </Text>
        <Text style={styles.sub}>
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
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button title="Send Reset Code" onPress={request} loading={busy} />
            <Button title="Back to Sign In" variant="ghost" onPress={() => router.back()} style={{ marginTop: Spacing.sm }} />
          </>
        ) : step === 'verify' ? (
          <>
            <Input label="Reset Code" value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="6-digit code" />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button title="Verify Code" onPress={verifyCode} loading={busy} />
            <Button title="Resend code" variant="ghost" onPress={request} loading={busy} style={{ marginTop: Spacing.sm }} />
          </>
        ) : (
          <>
            <Input label="New Password" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="At least 8 characters" />
            <Input label="Confirm Password" value={confirm} onChangeText={setConfirm} secureTextEntry placeholder="Repeat new password" />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button title="Reset Password" onPress={reset} loading={busy} />
            <Button title="Back" variant="ghost" onPress={() => setStep('verify')} style={{ marginTop: Spacing.sm }} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, justifyContent: 'center', padding: Spacing.lg },
  card: { backgroundColor: Colors.surface, borderRadius: Radius.xxl, borderWidth: 1, borderColor: Colors.border, padding: Spacing.xxl },
  title: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.sm, marginBottom: Spacing.lg, lineHeight: 20 },
  error: { fontSize: FontSize.xs, color: Colors.danger, marginBottom: Spacing.md },
});

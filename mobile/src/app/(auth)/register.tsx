import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Input } from '../../components/ui';
import { GoogleAuthButton } from '../../components/auth/GoogleAuthButton';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { ApiClientError } from '../../services/api';

export default function RegisterScreen() {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (fullName.trim().length < 2) return setError('Enter your full name.');
    if (!phone.trim()) return setError('Phone number is required.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    setLoading(true);
    try {
      await register({
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        password,
      });
      router.push({
        pathname: '/(auth)/verify-otp',
        params: { identifier: phone.trim(), ...(redirect ? { redirect } : {}) },
      });
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Ionicons name="leaf" size={36} color={Colors.primary} />
          <Text style={styles.title}>Create account</Text>
          <Text style={styles.subtitle}>Join AgriMarket as a buyer, farmer, or driver</Text>
        </View>

        <View style={styles.card}>
          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={Colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Input label="Full name" icon="person-outline" value={fullName} onChangeText={setFullName} placeholder="Abebe Kebede" />
          <Input
            label="Phone number"
            icon="call-outline"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="+251 9..."
            autoCapitalize="none"
          />
          <Input
            label="Email (optional)"
            icon="mail-outline"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="you@example.com"
          />
          <Input
            label="Password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="At least 8 characters"
          />

          <Button title="Create Account" onPress={submit} loading={loading} />

          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>or</Text>
            <View style={styles.orLine} />
          </View>
          <GoogleAuthButton />

          <Text style={styles.note}>
            After registering you will verify your phone with a one-time code, then choose your role during onboarding.
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: Spacing.md, marginTop: Spacing.md }}>
            <TouchableOpacity onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'terms' } })}>
              <Text style={{ fontSize: FontSize.xs, color: Colors.primary, fontWeight: '700' }}>Terms of Service</Text>
            </TouchableOpacity>
            <Text style={{ fontSize: FontSize.xs, color: Colors.textMuted }}>·</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'privacy' } })}>
              <Text style={{ fontSize: FontSize.xs, color: Colors.primary, fontWeight: '700' }}>Privacy Policy</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.background },
  container: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
  header: { alignItems: 'center', marginBottom: Spacing.xl },
  title: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.text, marginTop: Spacing.sm },
  subtitle: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 4, textAlign: 'center' },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  errorText: { flex: 1, fontSize: FontSize.sm, color: Colors.danger, fontWeight: '600' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginVertical: Spacing.md },
  orLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  orText: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: '700' },
  note: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: Spacing.lg, textAlign: 'center', lineHeight: 18 },
});

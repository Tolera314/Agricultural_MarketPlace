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
import { LanguageSelector } from '../../components/LanguageSelector';
import { GoogleAuthButton } from '../../components/auth/GoogleAuthButton';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { ApiClientError } from '../../services/api';
import { sanitizeInternalRedirect } from '../../utils/navigation';
import { homeRouteForRole } from '../index';

export default function LoginScreen() {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!identifier.trim() || !password) {
      setError('Enter your phone number or email and password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const user = await login({ identifier: identifier.trim(), password, rememberMe });
      const safeRedirect =
        user.role === 'BUYER'
          ? sanitizeInternalRedirect(redirect, ['/(buyer)/', '/shared/'])
          : null;
      router.replace(safeRedirect ?? homeRouteForRole(user.role, user.onboardingStatus));
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <View style={styles.logoBadge}>
            <Ionicons name="leaf" size={30} color="#fff" />
          </View>
          <Text style={styles.brandName}>AgriMarket</Text>
          <Text style={styles.brandTag}>Fresh from Ethiopian farms, to your door</Text>
          <View style={{ marginTop: Spacing.md }}>
            <LanguageSelector variant="compact" />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to your account</Text>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={Colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Input
            label="Phone or Email"
            icon="person-outline"
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="+2519... or you@example.com"
          />
          <Input
            label="Password"
            icon="lock-closed-outline"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••••"
            onSubmitEditing={submit}
          />

          <View style={styles.rowBetween}>
            <TouchableOpacity style={styles.checkRow} onPress={() => setRememberMe((v) => !v)}>
              <Ionicons
                name={rememberMe ? 'checkbox' : 'square-outline'}
                size={18}
                color={rememberMe ? Colors.primary : Colors.textMuted}
              />
              <Text style={styles.checkLabel}>Keep me signed in</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => router.push('/(auth)/forgot-password')}>
              <Text style={styles.link}>Forgot password?</Text>
            </TouchableOpacity>
          </View>

          <Button title="Sign In" onPress={submit} loading={loading} icon="log-in-outline" />

          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>or</Text>
            <View style={styles.orLine} />
          </View>
          <GoogleAuthButton />

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New to AgriMarket?</Text>
            <TouchableOpacity
              onPress={() =>
                router.push(
                  redirect
                    ? { pathname: '/(auth)/register', params: { redirect } }
                    : '/(auth)/register'
                )
              }
            >
              <Text style={styles.link}>Create account</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={{ marginTop: Spacing.md, alignItems: 'center' }}
            onPress={() => router.replace('/(buyer)/home')}
          >
            <Text style={{ fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary }}>
              Browse Marketplace as Guest →
            </Text>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: Spacing.md, marginTop: Spacing.md }}>
            <TouchableOpacity onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'privacy' } })}>
              <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '600' }}>Privacy Policy</Text>
            </TouchableOpacity>
            <Text style={{ fontSize: FontSize.xs, color: Colors.textMuted }}>·</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'terms' } })}>
              <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '600' }}>Terms of Service</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.hint}>
          Farmer, Buyer and Driver accounts use this app. Admin accounts should use the website.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.background },
  container: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
  brand: { alignItems: 'center', marginBottom: Spacing.xxl },
  logoBadge: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  brandName: { fontSize: FontSize.xxxl, fontWeight: '800', color: Colors.primary },
  brandTag: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 4, textAlign: 'center' },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
  },
  title: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  subtitle: { fontSize: FontSize.sm, color: Colors.textSecondary, marginBottom: Spacing.lg },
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.lg },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkLabel: { fontSize: FontSize.sm, color: Colors.textSecondary },
  link: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  footerRow: { flexDirection: 'row', justifyContent: 'center', gap: 4, marginTop: Spacing.lg },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginVertical: Spacing.md },
  orLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  orText: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: '700' },
  footerText: { fontSize: FontSize.sm, color: Colors.textSecondary },
  hint: { textAlign: 'center', fontSize: FontSize.xs, color: Colors.textMuted, marginTop: Spacing.xl },
});

import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { ApiClientError } from '../../services/api';
import { sanitizeInternalRedirect } from '../../utils/navigation';
import { homeRouteForRole } from '../index';
import { GoogleAuthButton } from '../../components/auth/GoogleAuthButton';

export default function LoginScreen() {
  const theme = useThemeColors();
  const { setThemeMode } = useTheme();
  const { language, setLanguage, orderedLanguages } = useLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { login } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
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

  const cycleLanguage = () => {
    const idx = orderedLanguages.findIndex((l) => l.code === language);
    const next = orderedLanguages[(idx + 1) % orderedLanguages.length];
    if (next) void setLanguage(next.code);
  };

  const toggleTheme = () => {
    void setThemeMode(theme.isDark ? 'light' : 'dark');
  };

  const bg = theme.background;
  const cardBg = theme.surface;
  const borderCol = theme.border;
  const inputBg = theme.surfaceAlt;
  const labelCol = theme.text;
  const mutedCol = theme.textSecondary;

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── Top bar ── */}
        <View style={styles.topBar}>
          <View style={styles.logoRow}>
            <Ionicons name="leaf" size={22} color={theme.primary} />
            <Text style={[styles.logoText, { color: theme.text }]}>AgriMarket</Text>
          </View>
          <View style={styles.topActions}>
            <TouchableOpacity
              style={[styles.topBtn, { backgroundColor: cardBg, borderColor: borderCol }]}
              onPress={cycleLanguage}
              accessibilityLabel="Switch language"
            >
              <Ionicons name="globe-outline" size={17} color={theme.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.topBtn, { backgroundColor: cardBg, borderColor: borderCol }]}
              onPress={toggleTheme}
              accessibilityLabel="Toggle color theme"
            >
              <Ionicons name={theme.isDark ? 'sunny-outline' : 'moon-outline'} size={17} color={theme.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Card ── */}
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderCol }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Welcome back</Text>
          <Text style={[styles.cardSub, { color: mutedCol }]}>
            Sign in to your marketplace.
          </Text>

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: theme.dangerBg }]}>
              <Ionicons name="alert-circle" size={15} color={theme.danger} />
              <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            </View>
          ) : null}

          {/* Phone / Email */}
          <Text style={[styles.fieldLabel, { color: labelCol }]}>Phone number or email</Text>
          <View style={[styles.inputWrap, { backgroundColor: inputBg, borderColor: borderCol }]}>
            <Ionicons name="person-outline" size={17} color={mutedCol} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: theme.text }]}
              placeholder="Enter phone number or email"
              placeholderTextColor={mutedCol}
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="next"
            />
          </View>

          {/* Password */}
          <Text style={[styles.fieldLabel, { color: labelCol, marginTop: Spacing.md }]}>Password</Text>
          <View style={[styles.inputWrap, { backgroundColor: inputBg, borderColor: borderCol }]}>
            <Ionicons name="lock-closed-outline" size={17} color={mutedCol} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: theme.text }]}
              placeholder="Enter your password"
              placeholderTextColor={mutedCol}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              returnKeyType="done"
              onSubmitEditing={submit}
            />
            <TouchableOpacity onPress={() => setShowPassword(v => !v)} style={styles.eyeBtn}>
              <Ionicons
                name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                size={18}
                color={mutedCol}
              />
            </TouchableOpacity>
          </View>

          {/* Remember me + Forgot */}
          <View style={styles.rememberRow}>
            <TouchableOpacity
              style={styles.checkRow}
              onPress={() => setRememberMe(v => !v)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: rememberMe ? theme.primary : borderCol,
                    backgroundColor: rememberMe ? theme.primary : 'transparent',
                  },
                ]}
              >
                {rememberMe ? (
                  <Ionicons name="checkmark" size={11} color={theme.primaryOnDarkText} />
                ) : null}
              </View>
              <Text style={[styles.rememberText, { color: mutedCol }]}>Remember me</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => router.push('/(auth)/forgot-password')}>
              <Text style={[styles.linkText, { color: theme.primary }]}>Forgot password?</Text>
            </TouchableOpacity>
          </View>

          {/* Sign in button */}
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              { backgroundColor: loading ? theme.primary + 'AA' : theme.primary },
            ]}
            onPress={submit}
            disabled={loading}
            activeOpacity={0.88}
          >
            <Text style={[styles.primaryBtnText, { color: theme.primaryOnDarkText }]}>
              {loading ? 'Signing in…' : 'Sign in →'}
            </Text>
          </TouchableOpacity>

          {/* Or divider */}
          <View style={styles.orRow}>
            <View style={[styles.orLine, { backgroundColor: borderCol }]} />
            <Text style={[styles.orText, { color: mutedCol }]}>or continue with</Text>
            <View style={[styles.orLine, { backgroundColor: borderCol }]} />
          </View>

          {/* Google */}
          <GoogleAuthButton />

          {/* Footer */}
          <View style={styles.footerRow}>
            <Text style={[styles.footerText, { color: mutedCol }]}>New to AgriMarket?</Text>
            <TouchableOpacity
              onPress={() =>
                router.push(
                  redirect
                    ? { pathname: '/(auth)/register', params: { redirect } }
                    : '/(auth)/register'
                )
              }
            >
              <Text style={[styles.linkText, { color: theme.primary }]}> Create an account</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Guest browse */}
        <TouchableOpacity
          style={styles.guestRow}
          onPress={() => router.replace('/(buyer)/home')}
          activeOpacity={0.7}
        >
          <Text style={[styles.guestText, { color: mutedCol }]}>
            Continue browsing as guest →
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.lg, paddingBottom: 40 },

  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoText: { fontSize: FontSize.lg + 1, fontWeight: '800' },
  topActions: { flexDirection: 'row', gap: 8 },
  topBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  card: {
    borderRadius: Radius.xxl,
    borderWidth: 1,
    padding: Spacing.xl + 4,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cardTitle: { fontSize: FontSize.xxl + 2, fontWeight: '800', marginBottom: 4 },
  cardSub: { fontSize: FontSize.sm + 1, marginBottom: Spacing.lg },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  errorText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },

  fieldLabel: { fontSize: FontSize.sm, fontWeight: '700', marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    height: 52,
    marginBottom: 2,
  },
  inputIcon: { marginRight: 10 },
  textInput: { flex: 1, fontSize: FontSize.md, paddingVertical: 0 },
  eyeBtn: { padding: 4 },

  rememberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.md,
    marginBottom: Spacing.lg,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rememberText: { fontSize: FontSize.sm },
  linkText: { fontSize: FontSize.sm, fontWeight: '700' },

  primaryBtn: {
    height: 52,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: FontSize.md, fontWeight: '800' },

  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginVertical: Spacing.lg,
  },
  orLine: { flex: 1, height: 1 },
  orText: { fontSize: FontSize.xs + 1, fontWeight: '600' },

  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.lg,
  },
  footerText: { fontSize: FontSize.sm + 1 },

  guestRow: { alignItems: 'center', marginTop: Spacing.xl },
  guestText: { fontSize: FontSize.sm, fontWeight: '600' },
});

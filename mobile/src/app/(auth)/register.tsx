import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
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
import { useThemeColors } from '../../constants/theme';
import { FontSize, Radius, Spacing } from '../../constants/theme';
import { ApiClientError } from '../../services/api';
import { GoogleAuthButton } from '../../components/auth/GoogleAuthButton';

export default function RegisterScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { register } = useAuth();
  const { language, setLanguage, orderedLanguages } = useLanguage();
  const { mode, setThemeMode } = useTheme();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (fullName.trim().length < 2) return setError('Enter your full name.');
    if (!phone.trim()) return setError('Phone number is required.');
    if (
      password.length < 8 ||
      !/[A-Z]/.test(password) ||
      !/\d/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      return setError(
        'Password must be at least 8 characters and include an uppercase letter, a number, and a special character.'
      );
    }
    if (!agreedToTerms) return setError('Please accept the Terms of Service and Privacy Policy.');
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

  const bg = theme.isDark ? '#0D1F17' : '#EBF5EE';
  const cardBg = theme.isDark ? '#111F17' : '#FFFFFF';
  const borderCol = theme.isDark ? '#1E3A28' : '#E2EDE6';
  const inputBg = theme.isDark ? '#0A1A11' : '#FFFFFF';
  const labelCol = theme.isDark ? '#C8E6D4' : '#1A2E22';
  const mutedCol = theme.isDark ? '#6B9B80' : '#6B8F76';

  const cycleLanguage = () => {
    const idx = orderedLanguages.findIndex((l) => l.code === language);
    const next = orderedLanguages[(idx + 1) % orderedLanguages.length];
    if (next) void setLanguage(next.code);
  };

  const toggleTheme = () => {
    void setThemeMode(theme.isDark ? 'light' : 'dark');
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16 }]}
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
              onPress={cycleLanguage}
              accessibilityRole="button"
              accessibilityLabel={`Switch language (${language.toUpperCase()})`}
              style={[styles.topBtn, { backgroundColor: cardBg, borderColor: borderCol }]}
            >
              <Ionicons name="globe-outline" size={17} color={theme.text} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={toggleTheme}
              accessibilityRole="button"
              accessibilityLabel="Toggle color theme"
              style={[styles.topBtn, { backgroundColor: cardBg, borderColor: borderCol }]}
            >
              <Ionicons name={mode === 'dark' || theme.isDark ? 'sunny-outline' : 'moon-outline'} size={17} color={theme.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Card ── */}
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderCol }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Create account</Text>
          <Text style={[styles.cardSub, { color: mutedCol }]}>
            Join your trusted farm marketplace.
          </Text>

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: theme.dangerBg }]}>
              <Ionicons name="alert-circle" size={15} color={theme.danger} />
              <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            </View>
          ) : null}

          {/* Full name */}
          <Text style={[styles.fieldLabel, { color: labelCol }]}>Full name</Text>
          <View style={[styles.inputWrap, { backgroundColor: inputBg, borderColor: borderCol }]}>
            <Ionicons name="person-outline" size={17} color={mutedCol} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: theme.text }]}
              placeholder="Enter your full name"
              placeholderTextColor={mutedCol}
              value={fullName}
              onChangeText={setFullName}
              autoCapitalize="words"
              returnKeyType="next"
            />
          </View>

          {/* Phone */}
          <Text style={[styles.fieldLabel, { color: labelCol, marginTop: Spacing.md }]}>Phone number</Text>
          <View style={[styles.inputWrap, { backgroundColor: inputBg, borderColor: borderCol }]}>
            <Ionicons name="call-outline" size={17} color={mutedCol} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: theme.text }]}
              placeholder="+251 9XX XXX XXX"
              placeholderTextColor={mutedCol}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              returnKeyType="next"
            />
          </View>
          <Text style={[styles.hint, { color: mutedCol }]}>
            Ethio Telecom (+251 9…) and Safaricom (+251 7…)
          </Text>

          {/* Email */}
          <Text style={[styles.fieldLabel, { color: labelCol, marginTop: Spacing.md }]}>
            Email (optional)
          </Text>
          <View style={[styles.inputWrap, { backgroundColor: inputBg, borderColor: borderCol }]}>
            <Ionicons name="mail-outline" size={17} color={mutedCol} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: theme.text }]}
              placeholder="name@example.com"
              placeholderTextColor={mutedCol}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              returnKeyType="next"
            />
          </View>

          {/* Password */}
          <Text style={[styles.fieldLabel, { color: labelCol, marginTop: Spacing.md }]}>Password</Text>
          <View style={[styles.inputWrap, { backgroundColor: inputBg, borderColor: borderCol }]}>
            <Ionicons name="lock-closed-outline" size={17} color={mutedCol} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: theme.text }]}
              placeholder="Create a strong password"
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

          {/* Terms checkbox */}
          <TouchableOpacity
            style={styles.termsRow}
            onPress={() => setAgreedToTerms(v => !v)}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: agreedToTerms ? theme.primary : borderCol,
                  backgroundColor: agreedToTerms ? theme.primary : 'transparent',
                },
              ]}
            >
              {agreedToTerms ? (
                <Ionicons name="checkmark" size={11} color="#fff" />
              ) : null}
            </View>
            <Text style={[styles.termsText, { color: mutedCol }]}>
              {'I have read and accept the '}
              <Text
                style={[styles.linkText, { color: theme.primary }]}
                onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'terms' } })}
              >
                Terms of Service
              </Text>
              {' and '}
              <Text
                style={[styles.linkText, { color: theme.primary }]}
                onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'privacy' } })}
              >
                Privacy Policy
              </Text>
              {'\nVersion 1.0, effective December 23, 2026'}
            </Text>
          </TouchableOpacity>

          {/* Create account button */}
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              { backgroundColor: loading ? theme.primary + 'AA' : theme.primary },
            ]}
            onPress={submit}
            disabled={loading}
            activeOpacity={0.88}
          >
            <Text style={[styles.primaryBtnText, { color: theme.isDark ? '#032216' : '#fff' }]}>
              {loading ? 'Creating account…' : 'Create account →'}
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
            <Text style={[styles.footerText, { color: mutedCol }]}>Already have an account?</Text>
            <TouchableOpacity onPress={() => router.push('/(auth)/login')}>
              <Text style={[styles.linkText, { color: theme.primary }]}> Sign in</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ height: 32 }} />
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
  hint: { fontSize: FontSize.xs + 1, marginTop: 4, marginBottom: 2 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    height: 52,
  },
  inputIcon: { marginRight: 10 },
  textInput: { flex: 1, fontSize: FontSize.md, paddingVertical: 0 },
  eyeBtn: { padding: 4 },

  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    flexShrink: 0,
  },
  termsText: { flex: 1, fontSize: FontSize.xs + 1, lineHeight: 18 },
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
});

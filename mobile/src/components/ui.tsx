import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';

// ─── Button ────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: ViewStyle;
}) {
  const isDisabled = disabled || loading;
  const bg =
    variant === 'primary' ? Colors.primary :
    variant === 'danger' ? Colors.danger :
    variant === 'secondary' ? Colors.primaryLight :
    variant === 'outline' ? Colors.surface : 'transparent';
  const fg =
    variant === 'primary' || variant === 'danger' ? '#fff' :
    variant === 'secondary' ? Colors.primary :
    variant === 'outline' ? Colors.primary : Colors.primary;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.85}
      style={[
        styles.button,
        { backgroundColor: bg, borderColor: variant === 'outline' ? Colors.borderStrong : 'transparent' },
        variant === 'outline' && { borderWidth: 1 },
        isDisabled && { opacity: 0.55 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={16} color={fg} style={{ marginRight: 6 }} /> : null}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

// ─── Input ─────────────────────────────────────────────────────────

export function Input({
  label,
  error,
  icon,
  ...props
}: TextInputProps & { label?: string; error?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={{ marginBottom: Spacing.md }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.inputWrap, error ? { borderColor: Colors.danger } : null]}>
        {icon ? <Ionicons name={icon} size={16} color={Colors.textMuted} style={{ marginRight: 8 }} /> : null}
        <TextInput
          placeholderTextColor={Colors.textMuted}
          style={styles.input}
          {...props}
        />
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

// ─── Card ──────────────────────────────────────────────────────────

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// ─── Screen header ─────────────────────────────────────────────────

export function ScreenHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.headerRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

// ─── Status badge ──────────────────────────────────────────────────

const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  ACTIVE: { bg: Colors.successBg, fg: Colors.success },
  VERIFIED: { bg: Colors.successBg, fg: Colors.success },
  APPROVED: { bg: Colors.successBg, fg: Colors.success },
  DELIVERED: { bg: Colors.successBg, fg: Colors.success },
  COMPLETED: { bg: Colors.successBg, fg: Colors.success },
  PAID: { bg: Colors.successBg, fg: Colors.success },
  PENDING: { bg: Colors.warningBg, fg: Colors.warning },
  PENDING_PAYMENT: { bg: Colors.warningBg, fg: Colors.warning },
  PENDING_APPROVAL: { bg: Colors.warningBg, fg: Colors.warning },
  PREPARING: { bg: Colors.infoBg, fg: Colors.info },
  READY_FOR_PICKUP: { bg: Colors.infoBg, fg: Colors.info },
  PENDING_DELIVERY: { bg: Colors.infoBg, fg: Colors.info },
  HEADING_TO_PICKUP: { bg: Colors.infoBg, fg: Colors.info },
  EN_ROUTE: { bg: Colors.infoBg, fg: Colors.info },
  IN_TRANSIT: { bg: Colors.infoBg, fg: Colors.info },
  PARTIALLY_DELIVERED: { bg: Colors.warningBg, fg: Colors.warning },
  ASSIGNED: { bg: Colors.infoBg, fg: Colors.info },
  OUT_FOR_DELIVERY: { bg: Colors.infoBg, fg: Colors.info },
  PICKED_UP: { bg: Colors.infoBg, fg: Colors.info },
  DISPUTED: { bg: Colors.dangerBg, fg: Colors.danger },
  CANCELLED: { bg: Colors.dangerBg, fg: Colors.danger },
  FAILED: { bg: Colors.dangerBg, fg: Colors.danger },
  DRAFT: { bg: '#F3F4F6', fg: '#4B5563' },
  REJECTED: { bg: Colors.dangerBg, fg: Colors.danger },
};

export function StatusBadge({ status }: { status?: string | null }) {
  const key = (status || 'UNKNOWN').toUpperCase();
  const c = STATUS_COLORS[key] || { bg: '#F3F4F6', fg: '#4B5563' };
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <Text style={[styles.badgeText, { color: c.fg }]}>{formatStatus(key)}</Text>
    </View>
  );
}

export function formatStatus(s?: string | null): string {
  if (!s) return '—';
  return s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

// ─── States ────────────────────────────────────────────────────────

export function LoadingView({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={styles.stateBox}>
      <ActivityIndicator size="large" color={Colors.primary} />
      <Text style={styles.stateText}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  icon = 'file-tray-outline',
  title,
  subtitle,
  action,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.stateBox}>
      <Ionicons name={icon} size={44} color={Colors.textMuted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {subtitle ? <Text style={styles.stateText}>{subtitle}</Text> : null}
      {action}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <View style={styles.stateBox}>
      <Ionicons name="cloud-offline-outline" size={44} color={Colors.danger} />
      <Text style={styles.emptyTitle}>Something went wrong</Text>
      <Text style={styles.stateText}>{message || 'Please check your connection and try again.'}</Text>
      {onRetry ? (
        <Button title="Retry" variant="outline" onPress={onRetry} style={{ marginTop: Spacing.md }} />
      ) : null}
    </View>
  );
}

// ─── Avatar ────────────────────────────────────────────────────────

export function Avatar({ uri, name, size = 44 }: { uri?: string | null; name?: string; size?: number }) {
  const initials = (name || '?')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
  }
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={{ color: Colors.primary, fontWeight: '700', fontSize: size * 0.36 }}>{initials}</Text>
    </View>
  );
}

// ─── Misc ──────────────────────────────────────────────────────────

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: Colors.border, marginVertical: Spacing.md }} />;
}

export function PressableRow({
  children,
  onPress,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [style, pressed && { opacity: 0.7 }]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.lg,
    minHeight: 44,
  },
  buttonText: { fontSize: FontSize.md, fontWeight: '700' },
  label: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    minHeight: 46,
  },
  input: { flex: 1, fontSize: FontSize.md, color: Colors.text, paddingVertical: 10 },
  errorText: { fontSize: FontSize.xs, color: Colors.danger, marginTop: 4 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  headerTitle: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.text },
  headerSubtitle: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full, alignSelf: 'flex-start' },
  badgeText: { fontSize: FontSize.xs, fontWeight: '700' },
  stateBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxxl * 2, paddingHorizontal: Spacing.xl },
  stateText: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.sm, textAlign: 'center' },
  emptyTitle: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.text, marginTop: Spacing.md, textAlign: 'center' },
  avatarFallback: {
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

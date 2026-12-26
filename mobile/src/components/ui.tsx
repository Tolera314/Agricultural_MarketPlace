import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { AnimatedPressable } from './AnimatedPressable';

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
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useThemeColors();
  const isDisabled = disabled || loading;
  const bg =
    variant === 'primary'
      ? theme.primary
      : variant === 'danger'
      ? theme.danger
      : variant === 'secondary'
      ? theme.primaryTint
      : variant === 'outline'
      ? theme.surface
      : 'transparent';
  const fg =
    variant === 'primary'
      ? theme.primaryOnDarkText
      : variant === 'danger'
      ? '#fff'
      : theme.primary;

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={isDisabled}
      scaleTo={0.975}
      style={[
        styles.button,
        { backgroundColor: bg, borderColor: variant === 'outline' ? theme.borderStrong : 'transparent' },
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
    </AnimatedPressable>
  );
}

// ─── Input ─────────────────────────────────────────────────────────

export function Input({
  label,
  error,
  icon,
  style,
  ...props
}: TextInputProps & { label?: string; error?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const theme = useThemeColors();
  return (
    <View style={{ marginBottom: Spacing.md }}>
      {label ? <Text style={[styles.label, { color: theme.text }]}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          { backgroundColor: theme.surfaceAlt, borderColor: error ? theme.danger : theme.border },
        ]}
      >
        {icon ? (
          <Ionicons name={icon} size={16} color={theme.textMuted} style={{ marginRight: 8 }} />
        ) : null}
        <TextInput
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }, style]}
          {...props}
        />
      </View>
      {error ? <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text> : null}
    </View>
  );
}

// ─── Card ──────────────────────────────────────────────────────────

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useThemeColors();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
        style,
      ]}
    >
      {children}
    </View>
  );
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
  const theme = useThemeColors();
  return (
    <View style={styles.headerRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

// ─── Status badge ──────────────────────────────────────────────────

export function StatusBadge({ status }: { status?: string | null }) {
  const theme = useThemeColors();
  const key = (status || 'UNKNOWN').toUpperCase();
  const successSet = new Set([
    'ACTIVE',
    'VERIFIED',
    'APPROVED',
    'DELIVERED',
    'COMPLETED',
    'PAID',
    'TRANSFERRED',
    'SETTLED',
    'ELIGIBLE_FOR_PAYOUT',
  ]);
  const warningSet = new Set([
    'PENDING',
    'PENDING_PAYMENT',
    'PENDING_APPROVAL',
    'PENDING ADMIN APPROVAL',
    'PARTIALLY_DELIVERED',
    'PARTIALLY_REFUNDED',
    'SUBMITTED',
  ]);
  const infoSet = new Set([
    'PREPARING',
    'READY_FOR_PICKUP',
    'PENDING_DELIVERY',
    'HEADING_TO_PICKUP',
    'EN_ROUTE',
    'IN_TRANSIT',
    'ASSIGNED',
    'OUT_FOR_DELIVERY',
    'PICKED_UP',
    'REQUESTED',
    'SCHEDULED',
    'PICKUP_IN_PROGRESS',
    'LOADING',
    'READY_FOR_DISPATCH',
    'ARRIVED',
    'UNLOADING',
  ]);
  const dangerSet = new Set([
    'DISPUTED',
    'ON_HOLD_DISPUTE',
    'CANCELLED',
    'FAILED',
    'REJECTED',
    'SUSPENDED',
    'REFUNDED',
    'DEDUCTED',
  ]);

  const badgeColors = successSet.has(key)
    ? { bg: theme.successBg, fg: theme.success }
    : warningSet.has(key)
    ? { bg: theme.warningBg, fg: theme.warning }
    : infoSet.has(key)
    ? { bg: theme.infoBg, fg: theme.info }
    : dangerSet.has(key)
    ? { bg: theme.dangerBg, fg: theme.danger }
    : { bg: theme.surfaceAlt, fg: theme.textSecondary };

  return (
    <View style={[styles.badge, { backgroundColor: badgeColors.bg }]}>
      <Text style={[styles.badgeText, { color: badgeColors.fg }]}>{formatStatus(key)}</Text>
    </View>
  );
}

export function formatStatus(s?: string | null): string {
  if (!s) return '—';
  return s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

// ─── States ────────────────────────────────────────────────────────

export function LoadingView({ label = 'Loading…' }: { label?: string }) {
  const theme = useThemeColors();
  return (
    <View style={styles.stateBox}>
      <ActivityIndicator size="large" color={theme.primary} />
      <Text style={[styles.stateText, { color: theme.textSecondary }]}>{label}</Text>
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
  const theme = useThemeColors();
  return (
    <View style={styles.stateBox}>
      <Ionicons name={icon} size={44} color={theme.textMuted} />
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.stateText, { color: theme.textSecondary }]}>{subtitle}</Text>
      ) : null}
      {action}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const theme = useThemeColors();
  return (
    <View style={styles.stateBox}>
      <Ionicons name="cloud-offline-outline" size={44} color={theme.danger} />
      <Text style={[styles.emptyTitle, { color: theme.text }]}>Something went wrong</Text>
      <Text style={[styles.stateText, { color: theme.textSecondary }]}>
        {message || 'Please check your connection and try again.'}
      </Text>
      {onRetry ? (
        <Button title="Retry" variant="outline" onPress={onRetry} style={{ marginTop: Spacing.md }} />
      ) : null}
    </View>
  );
}

// ─── Avatar ────────────────────────────────────────────────────────

export function Avatar({ uri, name, size = 44 }: { uri?: string | null; name?: string; size?: number }) {
  const theme = useThemeColors();
  const initials = (name || '?')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
      />
    );
  }
  return (
    <View
      style={[
        styles.avatarFallback,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.primaryTint,
        },
      ]}
    >
      <Text style={{ color: theme.primary, fontWeight: '700', fontSize: size * 0.36 }}>
        {initials}
      </Text>
    </View>
  );
}

// ─── Misc ──────────────────────────────────────────────────────────

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

export function Divider() {
  const theme = useThemeColors();
  return <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.md }} />;
}

export function PressableRow({
  children,
  onPress,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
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
  label: { fontSize: FontSize.sm, fontWeight: '600', marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    minHeight: 46,
  },
  input: { flex: 1, fontSize: FontSize.md, paddingVertical: 10 },
  errorText: { fontSize: FontSize.xs, marginTop: 4 },
  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  headerTitle: { fontSize: FontSize.xxl, fontWeight: '800' },
  headerSubtitle: { fontSize: FontSize.sm, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full, alignSelf: 'flex-start' },
  badgeText: { fontSize: FontSize.xs, fontWeight: '700' },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxxl * 2,
    paddingHorizontal: Spacing.xl,
  },
  stateText: { fontSize: FontSize.sm, marginTop: Spacing.sm, textAlign: 'center' },
  emptyTitle: { fontSize: FontSize.lg, fontWeight: '700', marginTop: Spacing.md, textAlign: 'center' },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

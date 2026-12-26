import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { homeRouteForRole } from '../index';
import { onboardingApi } from '../../services/onboardingApi';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, ScreenHeader } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { AuthTokensPayload, OnboardingStatusResponse } from '../../types';

type SelectableRole = 'BUYER' | 'FARMER' | 'DELIVERY_WORKER';

interface RoleCardConfig {
  role: SelectableRole;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  badge: string;
}

const ROLES: RoleCardConfig[] = [
  {
    role: 'BUYER',
    title: 'Buyer / Customer',
    subtitle: 'Shop fresh produce directly from verified farmers nearby and track live deliveries.',
    icon: 'basket-outline',
    badge: 'Instant access',
  },
  {
    role: 'FARMER',
    title: 'Farmer / Grower',
    subtitle: 'List harvests, manage farm location on map, publish updates, and fulfill orders.',
    icon: 'leaf-outline',
    badge: 'KYC verification required',
  },
  {
    role: 'DELIVERY_WORKER',
    title: 'Delivery Worker / Fleet',
    subtitle: 'Accept nearby farm-to-buyer jobs or intercity truck runs with live GPS routing.',
    icon: 'bicycle-outline',
    badge: 'License & vehicle KYC required',
  },
];

export default function SelectRoleScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const insets = useSafeAreaInsets();
  const { adoptSession, logout } = useAuth();
  const [selected, setSelected] = useState<SelectableRole>('BUYER');
  const [busy, setBusy] = useState(false);

  const checkExisting = useCallback(async () => {
    try {
      const res = await onboardingApi.getStatus();
      const status = unwrapResponse<OnboardingStatusResponse>(res);
      if (!status) return;
      if (status.onboardingStatus !== 'PENDING_ROLE') {
        router.replace(homeRouteForRole(status.role, status.onboardingStatus));
      }
    } catch {
      // Allow manual selection if status check fails transiently
    }
  }, [router]);

  useEffect(() => {
    void checkExisting();
  }, [checkExisting]);

  const submitRole = async () => {
    setBusy(true);
    try {
      const res = await onboardingApi.selectRole(selected);
      const data = unwrapResponse<AuthTokensPayload>(res);
      if (data) {
        await adoptSession(data);
      }
      if (selected === 'BUYER') {
        const safeRedirect =
          redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? (redirect as Href) : null;
        router.replace(safeRedirect ?? '/(buyer)/home');
      } else if (selected === 'FARMER') {
        router.replace('/(onboarding)/farmer-kyc');
      } else {
        router.replace('/(onboarding)/worker-kyc');
      }
    } catch (e: unknown) {
      Alert.alert('Role selection failed', getErrorMessage(e, 'Could not assign role.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(insets.top + Spacing.lg, Spacing.xxl),
          paddingBottom: insets.bottom + Spacing.xxl,
        },
      ]}
    >
      <ScreenHeader
        title="Choose Your Account Role"
        subtitle="Select how you will use AgriMarket Ethiopia"
      />

      <View style={styles.list}>
        {ROLES.map((item) => {
          const active = selected === item.role;
          return (
            <TouchableOpacity key={item.role} activeOpacity={0.85} onPress={() => setSelected(item.role)}>
              <Card
                style={[
                  styles.roleCard,
                  { borderColor: active ? theme.primary : theme.border },
                  active ? { backgroundColor: theme.primaryTint } : undefined,
                ]}
              >
                <View style={styles.row}>
                  <View
                    style={[
                      styles.iconCircle,
                      { backgroundColor: active ? theme.primary : theme.primaryTint },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={22}
                      color={active ? theme.primaryOnDarkText : theme.primary}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: Spacing.md }}>
                    <Text style={[styles.roleTitle, { color: theme.text }]}>{item.title}</Text>
                    <Text style={[styles.roleBadge, { color: theme.primary }]}>{item.badge}</Text>
                  </View>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={active ? theme.primary : theme.textMuted}
                  />
                </View>
                <Text style={[styles.roleDesc, { color: theme.textSecondary }]}>{item.subtitle}</Text>
              </Card>
            </TouchableOpacity>
          );
        })}
      </View>

      <Button
        title={busy ? 'Configuring account…' : 'Continue'}
        loading={busy}
        onPress={submitRole}
        style={{ marginTop: Spacing.lg }}
      />

      <TouchableOpacity
        style={styles.signOutBtn}
        onPress={() => void logout().then(() => router.replace('/(auth)/login'))}
      >
        <Text style={[styles.signOutText, { color: theme.textSecondary }]}>Use a different account</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  list: { gap: Spacing.md },
  roleCard: { borderWidth: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleTitle: { fontSize: FontSize.md, fontWeight: '800' },
  roleBadge: { fontSize: FontSize.xs, fontWeight: '700', marginTop: 2 },
  roleDesc: { fontSize: FontSize.sm, lineHeight: 20 },
  signOutBtn: { marginTop: Spacing.lg, alignItems: 'center', paddingVertical: Spacing.sm },
  signOutText: { fontSize: FontSize.sm, fontWeight: '600' },
});

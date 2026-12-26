import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { homeRouteForRole } from '../index';
import { onboardingApi } from '../../services/onboardingApi';
import { unwrapResponse } from '../../utils/format';
import { Button, Card, ScreenHeader, StatusBadge } from '../../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { OnboardingStatusResponse } from '../../types';

export default function VerificationStatusScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, refreshUser, logout } = useAuth();
  const [statusData, setStatusData] = useState<OnboardingStatusResponse | null>(null);
  const [checking, setChecking] = useState(false);

  const checkStatus = useCallback(async () => {
    setChecking(true);
    try {
      const res = await onboardingApi.getStatus();
      const d = unwrapResponse<OnboardingStatusResponse>(res);
      if (d) {
        setStatusData(d);
        if (d.onboardingStatus === 'COMPLETED') {
          await refreshUser();
          router.replace(homeRouteForRole(d.role, d.onboardingStatus));
        }
      }
    } catch {
      // Keep last status visible
    } finally {
      setChecking(false);
    }
  }, [refreshUser, router]);

  useEffect(() => {
    let active = true;
    onboardingApi
      .getStatus()
      .then(async (res) => {
        if (!active) return;
        const d = unwrapResponse<OnboardingStatusResponse>(res);
        if (d) {
          setStatusData(d);
          if (d.onboardingStatus === 'COMPLETED') {
            await refreshUser();
            if (active) router.replace(homeRouteForRole(d.role, d.onboardingStatus));
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshUser, router]);

  const role = statusData?.role || user?.role;
  const onboardingStatus = statusData?.onboardingStatus || user?.onboardingStatus || 'PENDING_VERIFICATION';
  const verificationStatus = statusData?.verificationStatus || (onboardingStatus === 'REJECTED' ? 'REJECTED' : 'PENDING');
  const rejected = verificationStatus === 'REJECTED' || onboardingStatus === 'REJECTED';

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
        title="Application Review"
        subtitle={role ? `${role.replace(/_/g, ' ')} verification` : undefined}
        right={<StatusBadge status={verificationStatus} />}
      />

      <Card style={styles.card}>
        <View style={[styles.badgeCircle, { backgroundColor: rejected ? theme.dangerBg : theme.warningBg }]}>
          <Ionicons
            name={rejected ? 'close-circle-outline' : 'time-outline'}
            size={36}
            color={rejected ? theme.danger : theme.warning}
          />
        </View>

        <Text style={[styles.title, { color: theme.text }]}>
          {rejected ? 'Application Needs Attention' : 'Verification Pending'}
        </Text>
        <Text style={[styles.desc, { color: theme.textSecondary }]}>
          {rejected
            ? statusData?.verificationNote ||
              'Your KYC submission was returned by an administrator. Update your details and resubmit.'
            : 'Our operations team is reviewing your documents and location details. You will be notified as soon as verification finishes.'}
        </Text>

        {statusData?.verificationNote && !rejected ? (
          <View style={[styles.noteBox, { backgroundColor: theme.surfaceAlt }]}>
            <Text style={[styles.noteText, { color: theme.textSecondary }]}>{statusData.verificationNote}</Text>
          </View>
        ) : null}
      </Card>

      <View style={styles.actions}>
        <Button
          title={checking ? 'Checking…' : 'Refresh Verification Status'}
          loading={checking}
          onPress={() => void checkStatus()}
        />

        {role === 'FARMER' && (
          <Button
            title={rejected ? 'Update & Resubmit Farm KYC' : 'Edit Submitted Farm KYC'}
            variant="secondary"
            onPress={() => router.push('/(onboarding)/farmer-kyc')}
          />
        )}

        {role === 'DELIVERY_WORKER' && (
          <Button
            title={rejected ? 'Update & Resubmit Driver KYC' : 'Edit Submitted Driver KYC'}
            variant="secondary"
            onPress={() => router.push('/(onboarding)/worker-kyc')}
          />
        )}

        <Button
          title="Go to My Dashboard"
          variant="outline"
          onPress={() => router.replace(homeRouteForRole(role, onboardingStatus))}
        />

        <Button
          title="Sign Out"
          variant="ghost"
          onPress={() => void logout().then(() => router.replace('/(auth)/login'))}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg, paddingTop: Spacing.xxl },
  card: { alignItems: 'center', paddingVertical: Spacing.xl },
  badgeCircle: {
    width: 72,
    height: 72,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  title: { fontSize: FontSize.xl, fontWeight: '800', textAlign: 'center' },
  desc: {
    fontSize: FontSize.sm,
    textAlign: 'center',
    lineHeight: 21,
    marginTop: Spacing.sm,
  },
  noteBox: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    width: '100%',
  },
  noteText: { fontSize: FontSize.xs, textAlign: 'center' },
  actions: { gap: Spacing.sm, marginTop: Spacing.lg },
});

import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { farmerApi } from '../../services/farmerApi';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { ChipSelector } from '../../components/ChipSelector';
import { Button, Card, Divider, ErrorView, Input, LoadingView, ScreenHeader } from '../../components/ui';
import { FontSize, Radius, Spacing, ThemeMode, useThemeColors } from '../../constants/theme';
import { FarmerSettings } from '../../types';

const PAYOUT_METHOD_CHIPS = [
  { value: 'TELEBIRR', label: 'Telebirr Mobile' },
  { value: 'CBE', label: 'CBE Bank Account' },
] as const;

const THEME_OPTIONS: readonly { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function FarmerSettingsScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { mode, setThemeMode } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();

  const fetchSettings = useCallback(async (): Promise<FarmerSettings | null> => {
    const res = await farmerApi.getSettings();
    return unwrapResponse<FarmerSettings>(res);
  }, []);

  const { data, loading, error, reload } = useAsyncResource(
    fetchSettings,
    'Failed to load farmer settings.'
  );

  const [smsOnOrder, setSmsOnOrder] = useState(true);
  const [courierNotice, setCourierNotice] = useState(true);
  const [marketUpdates, setMarketUpdates] = useState(true);
  const [payoutMethod, setPayoutMethod] = useState<'TELEBIRR' | 'CBE'>('TELEBIRR');
  const [payoutAccount, setPayoutAccount] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) {
      setSmsOnOrder(data.smsOnNewOrder ?? true);
      setCourierNotice(data.courierArrivalNotice ?? true);
      setMarketUpdates(data.marketIntelligenceUpdates ?? true);
      const method = String(data.defaultPayout?.method || 'TELEBIRR').toUpperCase();
      setPayoutMethod(method === 'CBE' ? 'CBE' : 'TELEBIRR');
      setPayoutAccount(data.defaultPayout?.account || user?.phone || '');
    }
  }, [data, user?.phone]);

  if (loading && !data) return <LoadingView label="Loading settings…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const save = async () => {
    setSaving(true);
    try {
      await farmerApi.updateSettings({
        smsOnNewOrder: smsOnOrder,
        courierArrivalNotice: courierNotice,
        marketIntelligenceUpdates: marketUpdates,
        defaultPayout: {
          method: payoutMethod,
          account: payoutAccount.trim(),
        },
      });
      showToast('Farmer preferences saved.', 'success');
      reload();
    } catch (e) {
      showToast(getErrorMessage(e, 'Could not save preferences.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm),
          paddingBottom: insets.bottom + 80,
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <ScreenHeader
        title="Farmer Settings"
        subtitle="SMS alerts, default payout account & appearance"
        right={
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.text} />
          </TouchableOpacity>
        }
      />

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Notifications &amp; SMS</Text>
        <Divider />
        <ToggleRow
          label="SMS on New Produce Order"
          subtitle="Instant SMS alert when a buyer places a produce order"
          value={smsOnOrder}
          onChange={setSmsOnOrder}
        />
        <ToggleRow
          label="Courier Arrival Notice"
          subtitle="Get alerted when a delivery worker approaches your gate"
          value={courierNotice}
          onChange={setCourierNotice}
        />
        <ToggleRow
          label="Market Price Updates"
          subtitle="Regional market intelligence updates for crops you sell"
          value={marketUpdates}
          onChange={setMarketUpdates}
        />
      </Card>

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Default Payout Destination</Text>
        <Divider />
        <View style={{ marginBottom: Spacing.md }}>
          <ChipSelector
            options={PAYOUT_METHOD_CHIPS}
            value={payoutMethod}
            onChange={(next) => setPayoutMethod(next === 'CBE' ? 'CBE' : 'TELEBIRR')}
          />
        </View>
        <Input
          label={payoutMethod === 'TELEBIRR' ? 'Telebirr Phone Number' : '13-Digit CBE Account Number'}
          value={payoutAccount}
          onChangeText={setPayoutAccount}
          placeholder={payoutMethod === 'TELEBIRR' ? '+251 9XX XXX XXX' : '1000XXXXXXXXX'}
          keyboardType={payoutMethod === 'CBE' ? 'number-pad' : 'phone-pad'}
        />
        <Button
          title={saving ? 'Saving Preferences…' : 'Save Preferences'}
          loading={saving}
          onPress={() => void save()}
        />
      </Card>

      <Card style={{ marginBottom: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Appearance</Text>
        <Divider />
        <ChipSelector
          options={THEME_OPTIONS}
          value={mode}
          onChange={(next) => {
            void setThemeMode(next);
            showToast(`Theme switched to ${next}.`, 'info', 2000);
          }}
        />
      </Card>

      <Card>
        <Button
          title="Account Settings, Photo & Language"
          variant="outline"
          icon="settings-outline"
          onPress={() => router.push('/shared/account-settings')}
        />
      </Card>

      <View style={{ height: 100 }} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ToggleRow({
  label,
  subtitle,
  value,
  onChange,
}: {
  label: string;
  subtitle: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  const theme = useThemeColors();
  return (
    <View style={[styles.toggleRow, { borderBottomColor: theme.border }]}>
      <View style={{ flex: 1, paddingRight: Spacing.md }}>
        <Text style={[styles.toggleLabel, { color: theme.text }]}>{label}</Text>
        <Text style={[styles.toggleSub, { color: theme.textSecondary }]}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: theme.borderStrong, true: theme.primary }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
  },
  toggleLabel: { fontSize: FontSize.sm, fontWeight: '700' },
  toggleSub: { fontSize: 11, marginTop: 2 },
});

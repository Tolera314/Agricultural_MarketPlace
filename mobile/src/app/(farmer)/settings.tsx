import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, ErrorView, Input, LoadingView, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Spacing } from '../../constants/theme';

interface FarmerSettings {
  smsOnNewOrder?: boolean;
  courierArrivalNotice?: boolean;
  marketIntelligenceUpdates?: boolean;
  defaultPayout?: { method?: string; account?: string } | null;
}

const PAYOUT_METHODS = ['TELEBIRR', 'CBE'];

function ToggleRow({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleDesc}>{description}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: Colors.primary }} />
    </View>
  );
}

export default function FarmerSettingsScreen() {
  const fetchSettings = useCallback(async () => {
    const res = await farmerApi.getSettings();
    return unwrapResponse<FarmerSettings>(res);
  }, []);

  const { data, loading, error, reload } = useAsyncResource(fetchSettings, 'Failed to load settings.');

  const [smsOnNewOrder, setSmsOnNewOrder] = useState<boolean | null>(null);
  const [courierArrivalNotice, setCourierArrivalNotice] = useState<boolean | null>(null);
  const [marketIntelligenceUpdates, setMarketIntelligenceUpdates] = useState<boolean | null>(null);
  const [payoutMethod, setPayoutMethod] = useState('TELEBIRR');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (data && !hydrated) {
      setSmsOnNewOrder(data.smsOnNewOrder ?? true);
      setCourierArrivalNotice(data.courierArrivalNotice ?? true);
      setMarketIntelligenceUpdates(data.marketIntelligenceUpdates ?? true);
      setPayoutMethod(data.defaultPayout?.method || 'TELEBIRR');
      setPayoutAccount(data.defaultPayout?.account || '');
      setHydrated(true);
    }
  }, [data, hydrated]);

  const save = async () => {
    setSaving(true);
    try {
      await farmerApi.updateSettings({
        smsOnNewOrder: smsOnNewOrder ?? true,
        courierArrivalNotice: courierArrivalNotice ?? true,
        marketIntelligenceUpdates: marketIntelligenceUpdates ?? true,
        defaultPayout: {
          method: payoutMethod,
          account: payoutAccount.trim() || undefined,
        },
      });
      Alert.alert('Saved', 'Farmer settings updated.');
    } catch (e: unknown) {
      Alert.alert('Save failed', getErrorMessage(e, 'Could not save settings.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <LoadingView label="Loading settings…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScreenHeader title="Farmer Settings" subtitle="Notification alerts and payout preferences" />

      <Card>
        <Text style={styles.sectionTitle}>Order & Delivery Alerts</Text>
        <ToggleRow
          label="SMS on new order"
          description="Get notified when a buyer places an order for your produce."
          value={smsOnNewOrder ?? true}
          onChange={setSmsOnNewOrder}
        />
        <ToggleRow
          label="Courier arrival notice"
          description="Be alerted when a delivery worker is heading to your farm."
          value={courierArrivalNotice ?? true}
          onChange={setCourierArrivalNotice}
        />
        <ToggleRow
          label="Market intelligence updates"
          description="Receive updates on prices, demand and marketplace activity."
          value={marketIntelligenceUpdates ?? true}
          onChange={setMarketIntelligenceUpdates}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Default Payout</Text>
        <Text style={styles.fieldLabel}>Payout method</Text>
        <View style={styles.chipRow}>
          {PAYOUT_METHODS.map((m) => (
            <Button
              key={m}
              title={m}
              variant={payoutMethod === m ? 'primary' : 'outline'}
              onPress={() => setPayoutMethod(m)}
              style={styles.chipBtn}
            />
          ))}
        </View>
        <Input
          label={payoutMethod === 'TELEBIRR' ? 'Telebirr phone number' : 'CBE account number'}
          value={payoutAccount}
          onChangeText={setPayoutAccount}
          placeholder={payoutMethod === 'TELEBIRR' ? '+251 9...' : '1000...'}
          keyboardType="phone-pad"
        />
      </Card>

      <Button title="Save Settings" onPress={save} loading={saving} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  toggleLabel: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  toggleDesc: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  fieldLabel: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text, marginBottom: Spacing.xs },
  chipRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  chipBtn: { flex: 1, paddingVertical: 6 },
});

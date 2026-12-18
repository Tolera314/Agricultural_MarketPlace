import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View , TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { buyerApi } from '../../services/buyerApi';
import { Button, Card, EmptyState, ErrorView, Input, LoadingView, ScreenHeader } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';


export default function AddressesScreen() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ label: '', name: '', phone: '', region: '', zone: '', woreda: '', kebele: '', street: '', isDefault: false });

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await buyerApi.addresses();
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.addresses || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load addresses.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading addresses…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  const save = async () => {
    if (!form.name.trim() || !form.phone.trim()) {
      Alert.alert('Missing info', 'Recipient name and phone are required.');
      return;
    }
    setSaving(true);
    try {
      await buyerApi.createAddress({
        label: form.label || undefined,
        recipientName: form.name,
        phone: form.phone,
        region: form.region || undefined,
        zone: form.zone || undefined,
        woreda: form.woreda || undefined,
        kebele: form.kebele || undefined,
        street: form.street || undefined,
        isDefault: form.isDefault,
      });
      setShowForm(false);
      setForm({ label: '', name: '', phone: '', region: '', zone: '', woreda: '', kebele: '', street: '', isDefault: false });
      load();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not save address.');
    } finally { setSaving(false); }
  };

  const remove = (a: any) => {
    Alert.alert('Delete address', 'Remove this delivery address?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try { await buyerApi.deleteAddress(a.id); load(); }
          catch (e: any) { Alert.alert('Error', e?.message || 'Delete failed.'); }
        },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title="Delivery Addresses"
          subtitle={`${items.length} saved`}
          right={
            <TouchableOpacity style={styles.addBtn} onPress={() => setShowForm((v) => !v)}>
              <Ionicons name={showForm ? 'close' : 'add'} size={18} color="#fff" />
            </TouchableOpacity>
          }
        />
      </View>

      {showForm && (
        <Card style={styles.formCard}>
          <Text style={styles.formTitle}>New Address</Text>
          <Input label="Label (Home, Farm, …)" value={form.label} onChangeText={(v) => setForm({ ...form, label: v })} />
          <Input label="Recipient name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} />
          <Input label="Phone" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" />
          <Input label="Region" value={form.region} onChangeText={(v) => setForm({ ...form, region: v })} />
          <Input label="Zone" value={form.zone} onChangeText={(v) => setForm({ ...form, zone: v })} />
          <Input label="Woreda" value={form.woreda} onChangeText={(v) => setForm({ ...form, woreda: v })} />
          <Input label="Kebele" value={form.kebele} onChangeText={(v) => setForm({ ...form, kebele: v })} />
          <Input label="Street / landmark" value={form.street} onChangeText={(v) => setForm({ ...form, street: v })} />
          <TouchableOpacity style={styles.defaultRow} onPress={() => setForm({ ...form, isDefault: !form.isDefault })}>
            <Ionicons name={form.isDefault ? 'checkbox' : 'square-outline'} size={18} color={Colors.primary} />
            <Text style={styles.defaultText}>Set as default</Text>
          </TouchableOpacity>
          <Button title="Save Address" onPress={save} loading={saving} />
        </Card>
      )}

      <FlatList
        data={items}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.sm }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        ListEmptyComponent={<EmptyState icon="map-outline" title="No addresses" subtitle="Add a delivery address to speed up checkout." />}
        renderItem={({ item }) => (
          <Card>
            <View style={styles.addrTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.addrTitle}>{item.label || 'Address'}{item.isDefault ? ' · Default' : ''}</Text>
                <Text style={styles.addrLine}>{item.recipientName || item.name || ''} · {item.phone || ''}</Text>
                <Text style={styles.addrLine}>
                  {[item.kebele, item.woreda, item.zone, item.region].filter(Boolean).join(', ') || item.street || '—'}
                </Text>
                {item.street ? <Text style={styles.addrLine}>{item.street}</Text> : null}
              </View>
              <TouchableOpacity onPress={() => remove(item)} hitSlop={8}>
                <Ionicons name="trash-outline" size={18} color={Colors.danger} />
              </TouchableOpacity>
            </View>
          </Card>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  addBtn: { width: 36, height: 36, borderRadius: Radius.full, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  formCard: { marginHorizontal: Spacing.lg, marginBottom: Spacing.md },
  formTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  defaultRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md },
  defaultText: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text },
  addrTop: { flexDirection: 'row', alignItems: 'flex-start' },
  addrTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  addrLine: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
});

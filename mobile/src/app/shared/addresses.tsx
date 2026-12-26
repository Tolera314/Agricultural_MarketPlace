import React, { useCallback, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { buyerApi } from '../../services/buyerApi';
import { locationApi } from '../../services/locationApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, formatAddress, getErrorMessage, unwrapResponse } from '../../utils/format';
import { Button, Card, EmptyState, ErrorView, Input, LoadingView, ScreenHeader } from '../../components/ui';
import { LocationPickerModal } from '../../components/map/LocationPickerModal';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { BuyerAddress, ReverseGeocodeResponse } from '../../types';

const INITIAL_FORM = {
  label: 'Home',
  streetAddress: '',
  city: 'Addis Ababa',
  subcity: '',
  deliveryNotes: '',
  isDefault: false,
};

export default function AddressesScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pinCoords, setPinCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const fetchAddresses = useCallback(async (): Promise<BuyerAddress[]> => {
    const res = await buyerApi.addresses();
    return extractList<BuyerAddress>(res, 'addresses');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchAddresses,
    'Failed to load addresses.'
  );
  const items = data ?? [];

  if (loading && !data) return <LoadingView label="Loading addresses…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const save = async () => {
    if (!form.streetAddress.trim()) {
      Alert.alert('Missing info', 'Street address is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        label: form.label.trim() || 'Home',
        streetAddress: form.streetAddress.trim(),
        city: form.city.trim() || 'Addis Ababa',
        subcity: form.subcity.trim() || undefined,
        deliveryNotes: form.deliveryNotes.trim() || undefined,
        latitude: pinCoords?.latitude,
        longitude: pinCoords?.longitude,
        isDefault: form.isDefault,
      };
      if (editingId) {
        await buyerApi.updateAddress(editingId, payload);
      } else {
        await buyerApi.createAddress(payload);
      }
      setShowForm(false);
      setEditingId(null);
      setPinCoords(null);
      setForm(INITIAL_FORM);
      reload();
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not save address.'));
    } finally {
      setSaving(false);
    }
  };

  const setDefault = async (a: BuyerAddress) => {
    try {
      await buyerApi.updateAddress(a.id, { isDefault: true });
      reload();
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not set default address.'));
    }
  };

  const remove = (a: BuyerAddress) => {
    Alert.alert('Delete address', 'Remove this delivery address?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await buyerApi.deleteAddress(a.id);
            reload();
          } catch (e: unknown) {
            Alert.alert('Error', getErrorMessage(e, 'Delete failed.'));
          }
        },
      },
    ]);
  };

  const reverseFillAddress = async (latitude: number, longitude: number, labelHint?: string) => {
    try {
      const geo = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
      if (geo && geo.length > 0) {
        const g = geo[0];
        const street = [g.streetNumber, g.street || g.name].filter(Boolean).join(' ') || labelHint || '';
        const city = g.city || g.region || '';
        const subcity = g.district || g.subregion || '';
        setForm((prev) => ({
          ...prev,
          streetAddress: prev.streetAddress.trim() || street,
          city: city || prev.city,
          subcity: subcity || prev.subcity,
        }));
        return;
      }
      const res = await locationApi.reverseGeocode(latitude, longitude).catch(() => null);
      const rev = unwrapResponse<ReverseGeocodeResponse>(res);
      if (rev) {
        setForm((prev) => ({
          ...prev,
          streetAddress: prev.streetAddress.trim() || rev.streetAddress || rev.subcity || rev.label || labelHint || '',
          city: rev.city || prev.city,
          subcity: rev.subcity || prev.subcity,
        }));
      }
    } catch {
      if (labelHint) {
        setForm((prev) => ({
          ...prev,
          streetAddress: prev.streetAddress.trim() || labelHint,
        }));
      }
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.headerPad}>
        <ScreenHeader
          title="Delivery Addresses"
          subtitle={`${items.length} saved`}
          right={
            <TouchableOpacity
              style={[styles.addBtn, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
              accessibilityLabel={showForm ? 'Close address form' : 'Add address'}
              onPress={() =>
                setShowForm((v) => {
                  if (v) {
                    setEditingId(null);
                    setForm(INITIAL_FORM);
                    setPinCoords(null);
                  }
                  return !v;
                })
              }
            >
              <Ionicons name={showForm ? 'close' : 'add'} size={18} color={theme.primaryOnDarkText} />
            </TouchableOpacity>
          }
        />
      </View>

      {showForm && (
        <Card style={styles.formCard}>
          <Text style={[styles.formTitle, { color: theme.text }]}>
            {editingId ? 'Edit Address' : 'New Address'}
          </Text>
          <Input label="Label (Home, Office, …)" value={form.label} onChangeText={(v) => setForm({ ...form, label: v })} />
          <Input label="Street address *" value={form.streetAddress} onChangeText={(v) => setForm({ ...form, streetAddress: v })} placeholder="Street, building, landmark" />
          <Input label="Subcity" value={form.subcity} onChangeText={(v) => setForm({ ...form, subcity: v })} placeholder="e.g. Bole" />
          <Input label="City" value={form.city} onChangeText={(v) => setForm({ ...form, city: v })} placeholder="Addis Ababa" />
          <Input label="Delivery notes (optional)" value={form.deliveryNotes} onChangeText={(v) => setForm({ ...form, deliveryNotes: v })} placeholder="Gate code or drop-off note" />
          <TouchableOpacity
            style={[
              styles.pinBtn,
              { borderColor: theme.primary + '55', backgroundColor: theme.primaryTint },
            ]}
            onPress={() => setPickerOpen(true)}
          >
            <Ionicons name="location-outline" size={16} color={theme.primary} />
            <Text style={[styles.pinText, { color: theme.primary }]}>
              {pinCoords
                ? `Pinned: ${pinCoords.latitude.toFixed(4)}, ${pinCoords.longitude.toFixed(4)}`
                : 'Pin location on map / GPS (recommended)'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.defaultRow} onPress={() => setForm({ ...form, isDefault: !form.isDefault })}>
            <Ionicons name={form.isDefault ? 'checkbox' : 'square-outline'} size={18} color={theme.primary} />
            <Text style={[styles.defaultText, { color: theme.text }]}>Set as default</Text>
          </TouchableOpacity>
          <Button title="Save Address" onPress={save} loading={saving} />
        </Card>
      )}

      <FlatList
        data={items}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 40, gap: Spacing.sm }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        ListEmptyComponent={<EmptyState icon="map-outline" title="No addresses" subtitle="Add a delivery address to speed up checkout." />}
        renderItem={({ item }) => (
          <Card>
            <View style={styles.addrTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.addrTitle, { color: theme.text }]}>
                  {item.label || 'Address'}{item.isDefault ? ' · Default' : ''}
                </Text>
                <Text style={[styles.addrLine, { color: theme.textSecondary }]}>{formatAddress(item)}</Text>
                {item.deliveryNotes ? (
                  <Text style={[styles.addrLine, { color: theme.textSecondary }]}>{item.deliveryNotes}</Text>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }}>
                {!item.isDefault ? (
                  <TouchableOpacity onPress={() => void setDefault(item)} hitSlop={8}>
                    <Text style={{ fontSize: FontSize.xs, color: theme.primary, fontWeight: '700' }}>Default</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  onPress={() => {
                    setEditingId(item.id);
                    setForm({
                      label: item.label || 'Home',
                      streetAddress: item.streetAddress || '',
                      city: item.city || 'Addis Ababa',
                      subcity: item.subcity || '',
                      deliveryNotes: item.deliveryNotes || '',
                      isDefault: Boolean(item.isDefault),
                    });
                    setPinCoords(
                      typeof item.latitude === 'number' && typeof item.longitude === 'number'
                        ? { latitude: item.latitude, longitude: item.longitude }
                        : null
                    );
                    setShowForm(true);
                  }}
                  hitSlop={8}
                >
                  <Ionicons name="create-outline" size={18} color={theme.primary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => remove(item)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                </TouchableOpacity>
              </View>
            </View>
          </Card>
        )}
      />

      <LocationPickerModal
        visible={pickerOpen}
        title="Pin Delivery Address"
        initialCoords={pinCoords}
        onClose={() => setPickerOpen(false)}
        onSelect={(sel) => {
          setPinCoords({ latitude: sel.latitude, longitude: sel.longitude });
          void reverseFillAddress(sel.latitude, sel.longitude, sel.label);
          setPickerOpen(false);
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  addBtn: { width: 36, height: 36, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },
  formCard: { marginHorizontal: Spacing.lg, marginBottom: Spacing.md },
  formTitle: { fontSize: FontSize.md, fontWeight: '800', marginBottom: Spacing.sm },
  defaultRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md },
  defaultText: { fontSize: FontSize.sm, fontWeight: '600' },
  pinBtn: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    paddingHorizontal: Spacing.md, paddingVertical: 10, borderRadius: Radius.lg,
    borderWidth: 1, marginBottom: Spacing.md,
  },
  pinText: { fontSize: FontSize.xs, fontWeight: '700', flex: 1 },
  addrTop: { flexDirection: 'row', alignItems: 'flex-start' },
  addrTitle: { fontSize: FontSize.md, fontWeight: '800' },
  addrLine: { fontSize: FontSize.xs, marginTop: 2 },
});

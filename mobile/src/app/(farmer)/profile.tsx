import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { farmerApi } from '../../services/farmerApi';
import { locationApi } from '../../services/locationApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Avatar, Button, Card, Divider, ErrorView, Input, LoadingView, Row } from '../../components/ui';
import { LocationPickerModal } from '../../components/map/LocationPickerModal';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { FarmerDashboard, FarmerProfileInfo } from '../../types';

export default function FarmerProfileScreen() {
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [form, setForm] = useState({ farmName: '', farmDescription: '', phone: '', region: '', woreda: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fetchProfile = useCallback(async (): Promise<FarmerDashboard | null> => {
    const res = await farmerApi.profile();
    return unwrapResponse<FarmerDashboard>(res);
  }, []);

  const { data, loading, error, reload } = useAsyncResource(
    fetchProfile,
    'Failed to load profile.'
  );

  const p: FarmerProfileInfo = data?.profile ?? {};
  const fUser = data?.farmer ?? user;

  const toggleEdit = () => {
    if (!editing) {
      setForm({
        farmName: p.farmName || '',
        farmDescription: p.farmDescription || '',
        phone: fUser?.phone || user?.phone || '',
        region: p.region || '',
        woreda: p.woreda || '',
      });
    }
    setEditing((v) => !v);
  };

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await farmerApi.updateProfile({
        farmName: form.farmName || undefined,
        farmDescription: form.farmDescription || undefined,
        phone: form.phone || undefined,
        region: form.region || undefined,
        woreda: form.woreda || undefined,
      });
      await Promise.all([refreshUser(), Promise.resolve(reload())]);
      setMsg('Profile updated.');
      setEditing(false);
    } catch (e: unknown) {
      setMsg(getErrorMessage(e, 'Update failed.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <LoadingView label="Loading profile…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
        <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
          <Text style={styles.name}>{user?.fullName || 'Farmer'}</Text>
          <Text style={styles.sub}>{p.farmName || 'Farm'}</Text>
          <Row style={{ marginTop: 4, gap: 6 }}>
            <Ionicons
              name={p.verificationStatus === 'VERIFIED' ? 'checkmark-circle' : 'time'}
              size={14}
              color={p.verificationStatus === 'VERIFIED' ? Colors.success : Colors.warning}
            />
            <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '600' }}>
              {p.verificationStatus ? String(p.verificationStatus).replace(/_/g, ' ') : 'Verification pending'}
            </Text>
          </Row>
        </View>
        <TouchableOpacity style={styles.editBtn} onPress={toggleEdit}>
          <Ionicons name={editing ? 'close' : 'create-outline'} size={18} color={Colors.primary} />
        </TouchableOpacity>
      </View>

      {msg ? <Text style={styles.msg}>{msg}</Text> : null}

      <Card>
        <Text style={styles.sectionTitle}>Contact</Text>
        <Divider />
        <InfoRow icon="call-outline" label="Phone" value={user?.phone || '—'} />
        <InfoRow icon="mail-outline" label="Email" value={user?.email || '—'} />
        <InfoRow icon="location-outline" label="Location" value={[p.woreda, p.region].filter(Boolean).join(', ') || '—'} />
        {p.farmSizeHectares ? <InfoRow icon="resize-outline" label="Farm size" value={`${p.farmSizeHectares} ha`} /> : null}
      </Card>

      {editing ? (
        <Card style={{ marginTop: Spacing.md }}>
          <Text style={styles.sectionTitle}>Edit Farm Profile</Text>
          <Divider />
          <Input label="Farm name" value={form.farmName} onChangeText={(v) => setForm({ ...form, farmName: v })} />
          <Input label="Description" value={form.farmDescription} onChangeText={(v) => setForm({ ...form, farmDescription: v })} multiline />
          <Input label="Phone" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" />
          <Input label="Region" value={form.region} onChangeText={(v) => setForm({ ...form, region: v })} />
          <Input label="Woreda" value={form.woreda} onChangeText={(v) => setForm({ ...form, woreda: v })} />
          <Button title="Save Changes" onPress={save} loading={saving} />
        </Card>
      ) : null}

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={styles.sectionTitle}>Manage Farm</Text>
        <Divider />
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          <Button title="Earnings & Withdrawals" variant="outline" icon="wallet-outline" onPress={() => router.push('/(farmer)/earnings')} />
          <Button title="Deliveries" variant="outline" icon="bicycle-outline" onPress={() => router.push('/(farmer)/deliveries')} />
          <Button title="Customer Reviews" variant="outline" icon="star-outline" onPress={() => router.push('/(farmer)/reviews')} />
          <Button title="Farm Activity Posts" variant="outline" icon="create-outline" onPress={() => router.push('/(farmer)/posts')} />
          <Button title="Farmer Settings" variant="outline" icon="options-outline" onPress={() => router.push('/(farmer)/settings')} />
        </View>
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={styles.sectionTitle}>Account & Farm Location</Text>
        <Divider />
        <InfoRow icon="shield-checkmark-outline" label="Account created" value={user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'} />
        <InfoRow icon="key-outline" label="Role" value={user?.role || 'FARMER'} />
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          <Button
            title="Update Registered Farm GPS / Map Pin"
            variant="secondary"
            icon="location-outline"
            onPress={() => setPickerOpen(true)}
          />
          <Button
            title="Account Settings, Photo & Password"
            variant="outline"
            icon="settings-outline"
            onPress={() => router.push('/shared/account-settings')}
          />
          <Button
            title="AI Assistant & Support"
            variant="outline"
            icon="sparkles-outline"
            onPress={() => router.push('/shared/support')}
          />
        </View>
      </Card>

      <LocationPickerModal
        visible={pickerOpen}
        title="Registered Farm Coordinates"
        onClose={() => setPickerOpen(false)}
        onSelect={async (sel) => {
          setPickerOpen(false);
          try {
            await locationApi.updateRegisteredLocation({
              latitude: sel.latitude,
              longitude: sel.longitude,
              addressLabel: sel.label,
            });
            setMsg('Registered farm coordinates updated.');
            reload();
          } catch (e: unknown) {
            Alert.alert('Update failed', getErrorMessage(e, 'Could not update farm coordinates.'));
          }
        }}
      />

      <Button
        title="Sign Out"
        variant="danger"
        icon="log-out-outline"
        onPress={() => Alert.alert('Sign out', 'Sign out of AgriMarket?', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
        ])}
        style={{ marginTop: Spacing.lg }}
      />
      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

function InfoRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <Row style={{ paddingVertical: 8, gap: Spacing.md }}>
      <Ionicons name={icon} size={16} color={Colors.primary} />
      <Text style={{ flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: FontSize.sm, fontWeight: '600', color: Colors.text, maxWidth: '55%' }} numberOfLines={2}>{value}</Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  name: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary },
  editBtn: {
    width: 38, height: 38, borderRadius: Radius.full, backgroundColor: Colors.primaryLight,
    alignItems: 'center', justifyContent: 'center',
  },
  msg: { fontSize: FontSize.sm, color: Colors.success, fontWeight: '600', marginBottom: Spacing.md },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
});

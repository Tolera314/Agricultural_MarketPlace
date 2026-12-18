import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { farmerApi } from '../../services/farmerApi';
import { authApi } from '../../services/authApi';
import { Avatar, Button, Card, Divider, ErrorView, Input, LoadingView, Row } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

export default function FarmerProfileScreen() {
  const { user, logout, refreshUser } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ farmName: '', farmDescription: '', phone: '', region: '', woreda: '', kebele: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await farmerApi.profile().catch(() => null);
      const d = res?.data ?? res;
      setProfile(d?.profile ?? d ?? {});
      setForm({
        farmName: d?.farmName || d?.profile?.farmName || '',
        farmDescription: d?.farmDescription || d?.profile?.farmDescription || '',
        phone: user?.phone || '',
        region: d?.region || d?.profile?.region || '',
        woreda: d?.woreda || d?.profile?.woreda || '',
        kebele: d?.kebele || d?.profile?.kebele || '',
      });
    } catch (e: any) {
      setError(e?.message || 'Failed to load profile.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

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
        kebele: form.kebele || undefined,
      });
      await authApi.updateProfile({ phone: form.phone || undefined }).catch(() => {});
      await refreshUser();
      setMsg('Profile updated.');
      setEditing(false);
      load();
    } catch (e: any) {
      setMsg(e?.message || 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingView label="Loading profile…" />;
  if (error && !profile) return <ErrorView message={error} onRetry={load} />;

  const p = profile || {};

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
        <TouchableOpacity style={styles.editBtn} onPress={() => setEditing((v) => !v)}>
          <Ionicons name={editing ? 'close' : 'create-outline'} size={18} color={Colors.primary} />
        </TouchableOpacity>
      </View>

      {msg ? <Text style={styles.msg}>{msg}</Text> : null}

      <Card>
        <Text style={styles.sectionTitle}>Contact</Text>
        <Divider />
        <InfoRow icon="call-outline" label="Phone" value={user?.phone || '—'} />
        <InfoRow icon="mail-outline" label="Email" value={user?.email || '—'} />
        <InfoRow icon="location-outline" label="Location" value={[p.kebele, p.woreda, p.zone, p.region].filter(Boolean).join(', ') || '—'} />
        {p.farmSizeHectares ? <InfoRow icon="resize-outline" label="Farm size" value={`${p.farmSizeHectares} ha`} /> : null}
      </Card>

      {editing ? (
        <Card>
          <Text style={styles.sectionTitle}>Edit Farm Profile</Text>
          <Divider />
          <Input label="Farm name" value={form.farmName} onChangeText={(v) => setForm({ ...form, farmName: v })} />
          <Input label="Description" value={form.farmDescription} onChangeText={(v) => setForm({ ...form, farmDescription: v })} multiline />
          <Input label="Phone" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" />
          <Input label="Region" value={form.region} onChangeText={(v) => setForm({ ...form, region: v })} />
          <Input label="Woreda" value={form.woreda} onChangeText={(v) => setForm({ ...form, woreda: v })} />
          <Input label="Kebele" value={form.kebele} onChangeText={(v) => setForm({ ...form, kebele: v })} />
          <Button title="Save Changes" onPress={save} loading={saving} />
        </Card>
      ) : null}

      <Card>
        <InfoRow icon="shield-checkmark-outline" label="Account created" value={user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'} />
        <InfoRow icon="key-outline" label="Role" value={user?.role || 'FARMER'} />
      </Card>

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

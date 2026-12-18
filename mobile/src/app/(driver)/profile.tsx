import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { authApi } from '../../services/authApi';
import { workerApi } from '../../services/workerApi';
import { Avatar, Button, Card, Divider, Input, Row } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

export default function DriverProfileScreen() {
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ fullName: user?.fullName || '', phone: user?.phone || '', email: user?.email || '' });
  const [work, setWork] = useState({ vehicleType: '', vehiclePlate: '', licenseNumber: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      await authApi.updateProfile({ fullName: form.fullName || undefined, phone: form.phone || undefined, email: form.email || undefined });
      if (work.vehicleType || work.vehiclePlate || work.licenseNumber) {
        await workerApi.updateProfile(work).catch(() => null);
      }
      await refreshUser();
      setMsg('Profile updated.'); setEditing(false);
    } catch (e: any) { setMsg(e?.message || 'Update failed.'); }
    finally { setSaving(false); }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
        <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
          <Text style={styles.name}>{user?.fullName || 'Driver'}</Text>
          <Text style={styles.sub}>{user?.phone || user?.email || ''}</Text>
        </View>
        <TouchableOpacity style={styles.editBtn} onPress={() => setEditing((v) => !v)}>
          <Ionicons name={editing ? 'close' : 'create-outline'} size={18} color={Colors.primary} />
        </TouchableOpacity>
      </View>

      {msg ? <Text style={styles.msg}>{msg}</Text> : null}

      <Card>
        <Text style={styles.sectionTitle}>Account</Text>
        <Divider />
        <Info icon="call-outline" label="Phone" value={user?.phone || '—'} />
        <Info icon="mail-outline" label="Email" value={user?.email || '—'} />
        <Info icon="shield-checkmark-outline" label="Verified" value={user?.isVerified ? 'Yes' : 'No'} />
        <Info icon="key-outline" label="Role" value={user?.role || 'WORKER'} />
      </Card>

      {editing && (
        <Card>
          <Text style={styles.sectionTitle}>Edit Profile</Text>
          <Divider />
          <Input label="Full name" value={form.fullName} onChangeText={(v) => setForm({ ...form, fullName: v })} />
          <Input label="Phone" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" />
          <Input label="Email" value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} keyboardType="email-address" autoCapitalize="none" />
          <Input label="Vehicle type" value={work.vehicleType} onChangeText={(v) => setWork({ ...work, vehicleType: v })} placeholder="e.g. Bajaj, Truck" />
          <Input label="Plate number" value={work.vehiclePlate} onChangeText={(v) => setWork({ ...work, vehiclePlate: v })} />
          <Input label="License number" value={work.licenseNumber} onChangeText={(v) => setWork({ ...work, licenseNumber: v })} />
          <Button title="Save" onPress={save} loading={saving} />
        </Card>
      )}

      <Card>
        <Text style={styles.sectionTitle}>Quick Links</Text>
        <Divider />
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/(driver)/deliveries' as any)}>
          <Ionicons name="navigate-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Delivery History</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/(driver)/earnings' as any)}>
          <Ionicons name="cash-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Earnings & Reconciliation</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/notifications' as any)}>
          <Ionicons name="notifications-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Notifications</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/support' as any)}>
          <Ionicons name="help-buoy-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Contact Support</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      </Card>

      <Button title="Sign Out" variant="danger" icon="log-out-outline" onPress={() =>
        Alert.alert('Sign out', 'Sign out of AgriMarket?', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
        ])
      } style={{ marginTop: Spacing.lg }} />
      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

function Info({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <Row style={{ paddingVertical: 8, gap: Spacing.md }}>
      <Ionicons name={icon} size={16} color={Colors.primary} />
      <Text style={{ flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: FontSize.sm, fontWeight: '600', color: Colors.text }}>{value}</Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  name: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary },
  editBtn: { width: 38, height: 38, borderRadius: Radius.full, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  msg: { fontSize: FontSize.sm, color: Colors.success, fontWeight: '600', marginBottom: Spacing.md },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  linkText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600', color: Colors.text },
});

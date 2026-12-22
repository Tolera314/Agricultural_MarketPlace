import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { workerApi } from '../../services/workerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Avatar, Button, Card, Divider, Input, LoadingView, Row, StatusBadge } from '../../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { WorkerProfile } from '../../types';

const AVAILABILITIES = ['ONLINE', 'OFFLINE', 'BUSY'] as const;

export default function DriverProfileScreen() {
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [work, setWork] = useState({
    vehicleType: '',
    vehiclePlate: '',
    vehicleCapacityKg: '',
    availability: 'OFFLINE',
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fetchProfile = useCallback(async (): Promise<WorkerProfile | null> => {
    const res = await workerApi.profile();
    const d = unwrapResponse<{ profile?: WorkerProfile } & WorkerProfile>(res);
    return d?.profile ?? d ?? null;
  }, []);

  const { data: workerProfile, loading, reload } = useAsyncResource(
    fetchProfile,
    'Failed to load worker profile.'
  );

  const toggleEdit = () => {
    if (!editing && workerProfile) {
      setWork({
        vehicleType: workerProfile.vehicleType || '',
        vehiclePlate: workerProfile.vehiclePlate || '',
        vehicleCapacityKg:
          workerProfile.vehicleCapacityKg != null ? String(workerProfile.vehicleCapacityKg) : '',
        availability: workerProfile.availability || 'OFFLINE',
      });
    }
    setEditing((v) => !v);
  };

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      let parsedCapacity: number | undefined;
      if (work.vehicleCapacityKg.trim()) {
        const cap = Number(work.vehicleCapacityKg);
        if (!Number.isFinite(cap) || cap <= 0) {
          Alert.alert('Invalid capacity', 'Enter a positive vehicle capacity in kg.');
          setSaving(false);
          return;
        }
        parsedCapacity = cap;
      }
      await workerApi.updateProfile({
        availability: work.availability || undefined,
        vehicleType: work.vehicleType.trim() || undefined,
        vehiclePlate: work.vehiclePlate.trim() || undefined,
        vehicleCapacityKg: parsedCapacity,
      });
      await Promise.all([refreshUser(), Promise.resolve(reload())]);
      setMsg('Worker profile updated.');
      setEditing(false);
    } catch (e: unknown) {
      setMsg(getErrorMessage(e, 'Update failed.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !workerProfile) return <LoadingView label="Loading profile…" />;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
        <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
          <Text style={styles.name}>{user?.fullName || 'Driver'}</Text>
          <Text style={styles.sub}>{user?.phone || user?.email || ''}</Text>
        </View>
        <TouchableOpacity style={styles.editBtn} onPress={toggleEdit}>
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
        <Info icon="key-outline" label="Role" value={user?.role || 'DELIVERY_WORKER'} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Vehicle & Availability</Text>
          {workerProfile?.availability ? <StatusBadge status={workerProfile.availability} /> : null}
        </View>
        <Divider />
        <Info icon="car-outline" label="Vehicle type" value={workerProfile?.vehicleType || '—'} />
        <Info icon="pricetag-outline" label="Plate number" value={workerProfile?.vehiclePlate || '—'} />
        <Info
          icon="scale-outline"
          label="Capacity"
          value={workerProfile?.vehicleCapacityKg != null ? `${workerProfile.vehicleCapacityKg} kg` : '—'}
        />
      </Card>

      {editing && (
        <Card style={{ marginTop: Spacing.md }}>
          <Text style={styles.sectionTitle}>Update Vehicle & Status</Text>
          <Divider />
          <Text style={styles.availLabel}>Availability</Text>
          <View style={styles.availRow}>
            {AVAILABILITIES.map((av) => {
              const active = work.availability === av;
              return (
                <TouchableOpacity
                  key={av}
                  style={[styles.availChip, active && styles.availChipActive]}
                  onPress={() => setWork((w) => ({ ...w, availability: av }))}
                >
                  <Text style={[styles.availText, active && styles.availTextActive]}>{av}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Input label="Vehicle type" value={work.vehicleType} onChangeText={(v) => setWork({ ...work, vehicleType: v })} placeholder="e.g. Bajaj, Van, Truck" />
          <Input label="Plate number" value={work.vehiclePlate} onChangeText={(v) => setWork({ ...work, vehiclePlate: v })} />
          <Input label="Max capacity (kg)" value={work.vehicleCapacityKg} onChangeText={(v) => setWork({ ...work, vehicleCapacityKg: v })} keyboardType="numeric" />
          <Button title="Save Changes" onPress={save} loading={saving} />
        </Card>
      )}

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={styles.sectionTitle}>Quick Links</Text>
        <Divider />
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/account-settings')}>
          <Ionicons name="settings-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Account Settings, Photo & Password</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/(driver)/deliveries')}>
          <Ionicons name="navigate-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Delivery History</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/(driver)/earnings')}>
          <Ionicons name="cash-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Earnings & Reconciliation</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/notifications')}>
          <Ionicons name="notifications-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Notifications</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/support')}>
          <Ionicons name="sparkles-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>AI Assistant & Support</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      </Card>

      <Button
        title="Sign Out"
        variant="danger"
        icon="log-out-outline"
        onPress={() =>
          Alert.alert('Sign out', 'Sign out of AgriMarket?', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
          ])
        }
        style={{ marginTop: Spacing.lg }}
      />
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
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  availLabel: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text, marginBottom: Spacing.xs },
  availRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  availChip: {
    paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full,
    backgroundColor: Colors.surfaceAlt, borderWidth: 1, borderColor: Colors.border,
  },
  availChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  availText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  availTextActive: { color: '#fff' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  linkText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600', color: Colors.text },
});

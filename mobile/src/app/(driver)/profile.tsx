import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { workerApi } from '../../services/workerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { VEHICLE_TYPE_OPTIONS } from '../../utils/driverValidation';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { ChipSelector } from '../../components/ChipSelector';
import { LocationConsentCard } from '../../components/location/LocationConsentCard';
import { Avatar, Button, Card, Divider, Input, LoadingView, Row, StatusBadge } from '../../components/ui';
import { FontSize, Radius, Spacing, ThemeMode, useThemeColors } from '../../constants/theme';
import { WorkerProfile, WorkerProfileUpdateInput } from '../../types';

const AVAILABILITIES = [
  { value: 'ONLINE', label: 'ONLINE' },
  { value: 'OFFLINE', label: 'OFFLINE' },
  { value: 'BUSY', label: 'BUSY' },
] as const;

const THEME_OPTIONS: readonly { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function DriverProfileScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { mode, setThemeMode } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();

  const [editing, setEditing] = useState(false);
  const [work, setWork] = useState({
    vehicleType: 'MOTORCYCLE',
    vehiclePlate: '',
    vehicleCapacityKg: '',
    usableCargoVolumeM3: '',
    hasRefrigeration: false,
    operatingCities: '',
    availability: 'OFFLINE',
  });
  const [saving, setSaving] = useState(false);

  const fetchProfile = useCallback(async (): Promise<WorkerProfile | null> => {
    const res = await workerApi.profile();
    const d = unwrapResponse<{ profile?: WorkerProfile } & WorkerProfile>(res);
    return d?.profile ?? d ?? null;
  }, []);

  const { data: workerProfile, loading, reload } = useAsyncResource(
    fetchProfile,
    'Failed to load worker profile.'
  );

  const isVerified =
    String(workerProfile?.verificationStatus || '').toUpperCase() === 'VERIFIED';

  const toggleEdit = () => {
    if (!editing && workerProfile) {
      setWork({
        vehicleType: workerProfile.vehicleType || 'MOTORCYCLE',
        vehiclePlate: workerProfile.vehiclePlate || '',
        vehicleCapacityKg:
          workerProfile.vehicleCapacityKg != null ? String(workerProfile.vehicleCapacityKg) : '',
        usableCargoVolumeM3:
          workerProfile.usableCargoVolumeM3 != null
            ? String(workerProfile.usableCargoVolumeM3)
            : '',
        hasRefrigeration: Boolean(workerProfile.hasRefrigeration),
        operatingCities: Array.isArray(workerProfile.operatingCities)
          ? workerProfile.operatingCities.join(', ')
          : '',
        availability: workerProfile.availability || 'OFFLINE',
      });
    }
    setEditing((v) => !v);
  };

  const save = async () => {
    setSaving(true);
    try {
      const cities = work.operatingCities
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      const payload: WorkerProfileUpdateInput = {
        availability: work.availability || undefined,
        operatingCities: cities,
      };

      // Backend forbids modifying vehicle specs once VERIFIED (403); send only when unverified
      if (!isVerified) {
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
        let parsedVolume: number | null | undefined;
        if (work.usableCargoVolumeM3.trim()) {
          const vol = Number(work.usableCargoVolumeM3);
          if (!Number.isFinite(vol) || vol <= 0) {
            Alert.alert('Invalid cargo volume', 'Enter a positive cargo volume in m³.');
            setSaving(false);
            return;
          }
          parsedVolume = vol;
        } else {
          parsedVolume = null;
        }
        payload.vehicleType = work.vehicleType.trim() || undefined;
        payload.vehiclePlate = work.vehiclePlate.trim() || undefined;
        payload.vehicleCapacityKg = parsedCapacity;
        payload.usableCargoVolumeM3 = parsedVolume;
        payload.hasRefrigeration = work.hasRefrigeration;
      }

      await workerApi.updateProfile(payload);
      await Promise.all([refreshUser(), Promise.resolve(reload())]);
      showToast('Driver profile updated.', 'success');
      setEditing(false);
    } catch (e: unknown) {
      Alert.alert('Update failed', getErrorMessage(e, 'Could not update worker profile.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !workerProfile) return <LoadingView label="Loading profile…" />;

  const isTruckType = ['PICKUP_TRUCK', 'TRUCK'].includes(
    String(work.vehicleType || '').toUpperCase()
  );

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
      <View style={styles.headerRow}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
        <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
          <Text style={[styles.name, { color: theme.text }]}>{user?.fullName || 'Driver'}</Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            {user?.phone || user?.email || ''}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.editBtn, { backgroundColor: theme.primaryTint }]}
          onPress={toggleEdit}
        >
          <Ionicons name={editing ? 'close' : 'create-outline'} size={18} color={theme.primary} />
        </TouchableOpacity>
      </View>

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Account</Text>
        <Divider />
        <Info icon="call-outline" label="Phone" value={user?.phone || '—'} />
        <Info icon="mail-outline" label="Email" value={user?.email || '—'} />
        <Info
          icon="shield-checkmark-outline"
          label="Fleet Verification"
          value={workerProfile?.verificationStatus || (user?.isVerified ? 'VERIFIED' : 'PENDING')}
        />
        <Info icon="key-outline" label="Role" value={user?.role || 'DELIVERY_WORKER'} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <View style={styles.cardHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Vehicle &amp; Availability</Text>
          {workerProfile?.availability ? <StatusBadge status={workerProfile.availability} /> : null}
        </View>
        <Divider />
        <Info
          icon="car-outline"
          label="Vehicle type"
          value={workerProfile?.vehicleType ? workerProfile.vehicleType.replace(/_/g, ' ') : '—'}
        />
        <Info icon="pricetag-outline" label="Plate number" value={workerProfile?.vehiclePlate || '—'} />
        <Info
          icon="scale-outline"
          label="Capacity"
          value={
            workerProfile?.vehicleCapacityKg != null
              ? `${workerProfile.vehicleCapacityKg} kg`
              : '—'
          }
        />
        <Info
          icon="cube-outline"
          label="Usable cargo volume"
          value={
            workerProfile?.usableCargoVolumeM3 != null
              ? `${workerProfile.usableCargoVolumeM3} m³`
              : '—'
          }
        />
        <Info
          icon="snow-outline"
          label="Refrigeration"
          value={workerProfile?.hasRefrigeration ? 'Reefer Equipped' : 'Standard Dry Cargo'}
        />
        <Info
          icon="map-outline"
          label="Operating cities"
          value={
            Array.isArray(workerProfile?.operatingCities) && workerProfile.operatingCities.length > 0
              ? workerProfile.operatingCities.join(', ')
              : 'Local Zone'
          }
        />
      </Card>

      {editing && (
        <Card style={{ marginTop: Spacing.md }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Update Vehicle &amp; Status</Text>
          <Divider />

          {isVerified ? (
            <View
              style={[
                styles.lockBanner,
                { backgroundColor: theme.infoBg, borderColor: theme.info },
              ]}
            >
              <Ionicons name="lock-closed-outline" size={16} color={theme.info} />
              <Text style={[styles.lockText, { color: theme.info }]}>
                Verified vehicle specs are locked for compliance. Availability and operating cities
                remain editable below.
              </Text>
            </View>
          ) : null}

          <Text style={[styles.availLabel, { color: theme.text }]}>Duty Availability</Text>
          <View style={{ marginBottom: Spacing.md }}>
            <ChipSelector
              options={AVAILABILITIES}
              value={work.availability}
              onChange={(av) => setWork((w) => ({ ...w, availability: av }))}
            />
          </View>

          <Text style={[styles.availLabel, { color: theme.text }]}>Vehicle Type</Text>
          <View style={{ marginBottom: Spacing.md }}>
            <ChipSelector
              options={VEHICLE_TYPE_OPTIONS}
              value={work.vehicleType}
              onChange={(vt) => setWork((w) => ({ ...w, vehicleType: vt }))}
              disabled={isVerified}
            />
          </View>

          <Input
            label="Plate number"
            value={work.vehiclePlate}
            onChangeText={(v) => setWork({ ...work, vehiclePlate: v.toUpperCase() })}
            editable={!isVerified}
          />
          <Input
            label="Max capacity (kg)"
            value={work.vehicleCapacityKg}
            onChangeText={(v) => setWork({ ...work, vehicleCapacityKg: v })}
            keyboardType="numeric"
            editable={!isVerified}
          />
          {isTruckType ? (
            <>
              <Input
                label="Usable cargo volume (m³)"
                value={work.usableCargoVolumeM3}
                onChangeText={(v) => setWork({ ...work, usableCargoVolumeM3: v })}
                keyboardType="decimal-pad"
                editable={!isVerified}
              />
              <View style={styles.switchRow}>
                <Text style={[styles.availLabel, { color: theme.text, marginBottom: 0 }]}>
                  Cold-Chain Refrigeration
                </Text>
                <Switch
                  value={work.hasRefrigeration}
                  disabled={isVerified}
                  onValueChange={(val) => setWork((w) => ({ ...w, hasRefrigeration: val }))}
                  trackColor={{ false: theme.borderStrong, true: theme.primary }}
                />
              </View>
            </>
          ) : null}

          <Input
            label="Operating cities (comma-separated)"
            value={work.operatingCities}
            onChangeText={(v) => setWork({ ...work, operatingCities: v })}
            placeholder="e.g. Addis Ababa, Adama, Hawassa"
          />

          <Button title="Save Changes" onPress={() => void save()} loading={saving} />
        </Card>
      )}

      <Card style={{ marginTop: Spacing.md }}>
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

      <LocationConsentCard source="DRIVER_PROFILE" onUpdated={reload} />

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Operations &amp; Links</Text>
        <Divider />
        <QuickLink
          icon="bus-outline"
          label="Inter-City Bulk Freight Hub"
          onPress={() => router.push('/(driver)/intercity')}
        />
        <QuickLink
          icon="shield-outline"
          label="Support, Incidents & Dispatch Desk"
          onPress={() => router.push('/(driver)/incidents')}
        />
        <QuickLink
          icon="navigate-outline"
          label="Delivery History"
          onPress={() => router.push('/(driver)/deliveries')}
        />
        <QuickLink
          icon="cash-outline"
          label="Earnings & COD Reconciliation"
          onPress={() => router.push('/(driver)/earnings')}
        />
        <QuickLink
          icon="settings-outline"
          label="Account Settings, Photo & Language"
          onPress={() => router.push('/shared/account-settings')}
        />
        <QuickLink
          icon="notifications-outline"
          label="Notifications"
          onPress={() => router.push('/shared/notifications')}
        />
        <QuickLink
          icon="sparkles-outline"
          label="AI Assistant & Support"
          onPress={() => router.push('/shared/support')}
        />
        <QuickLink
          icon="document-text-outline"
          label="Privacy, Terms & About AgriMarket"
          onPress={() => router.push('/shared/legal')}
        />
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
    </KeyboardAvoidingView>
  );
}

function Info({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  const theme = useThemeColors();
  return (
    <Row style={{ paddingVertical: 8, gap: Spacing.md }}>
      <Ionicons name={icon} size={16} color={theme.primary} />
      <Text style={{ flex: 1, fontSize: FontSize.sm, color: theme.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: FontSize.sm, fontWeight: '600', color: theme.text }}>{value}</Text>
    </Row>
  );
}

function QuickLink({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useThemeColors();
  return (
    <TouchableOpacity style={styles.linkRow} onPress={onPress}>
      <Ionicons name={icon} size={18} color={theme.primary} />
      <Text style={[styles.linkText, { color: theme.text }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  name: { fontSize: FontSize.xl, fontWeight: '800' },
  sub: { fontSize: FontSize.sm },
  editBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
  },
  lockText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600', lineHeight: 17 },
  availLabel: { fontSize: FontSize.sm, fontWeight: '600', marginBottom: Spacing.xs },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  linkText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },
});

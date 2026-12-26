import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { farmerApi } from '../../services/farmerApi';
import { locationApi } from '../../services/locationApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Avatar, Button, Card, Divider, ErrorView, Input, LoadingView, Row } from '../../components/ui';
import { LocationPickerModal } from '../../components/map/LocationPickerModal';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerDashboard, FarmerProfileInfo } from '../../types';

export default function FarmerProfileScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [form, setForm] = useState({
    farmName: '',
    farmDescription: '',
    phone: '',
    region: '',
    woreda: '',
  });
  const [saving, setSaving] = useState(false);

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
    try {
      await farmerApi.updateProfile({
        farmName: form.farmName || undefined,
        farmDescription: form.farmDescription || undefined,
        phone: form.phone || undefined,
        region: form.region || undefined,
        woreda: form.woreda || undefined,
      });
      await Promise.all([refreshUser(), Promise.resolve(reload())]);
      showToast('Farm profile updated.', 'success');
      setEditing(false);
    } catch (e: unknown) {
      Alert.alert('Update failed', getErrorMessage(e, 'Could not update profile.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <LoadingView label="Loading profile…" />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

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
          <Text style={[styles.name, { color: theme.text }]}>{user?.fullName || 'Farmer'}</Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>{p.farmName || 'Farm'}</Text>
          <Row style={{ marginTop: 4, gap: 6 }}>
            <Ionicons
              name={p.verificationStatus === 'VERIFIED' ? 'checkmark-circle' : 'time'}
              size={14}
              color={p.verificationStatus === 'VERIFIED' ? theme.success : theme.warning}
            />
            <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary, fontWeight: '600' }}>
              {p.verificationStatus
                ? String(p.verificationStatus).replace(/_/g, ' ')
                : 'Verification pending'}
            </Text>
          </Row>
        </View>
        <TouchableOpacity
          style={[styles.editBtn, { backgroundColor: theme.primaryTint }]}
          onPress={toggleEdit}
        >
          <Ionicons name={editing ? 'close' : 'create-outline'} size={18} color={theme.primary} />
        </TouchableOpacity>
      </View>

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Contact &amp; Farm</Text>
        <Divider />
        <InfoRow icon="call-outline" label="Phone" value={user?.phone || '—'} />
        <InfoRow icon="mail-outline" label="Email" value={user?.email || '—'} />
        <InfoRow
          icon="location-outline"
          label="Location"
          value={[p.woreda, p.region].filter(Boolean).join(', ') || '—'}
        />
        {p.farmSizeHectares ? (
          <InfoRow icon="resize-outline" label="Farm size" value={`${p.farmSizeHectares} ha`} />
        ) : null}
      </Card>

      {editing ? (
        <Card style={{ marginTop: Spacing.md }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Edit Farm Profile</Text>
          <Divider />
          <Input
            label="Farm name"
            value={form.farmName}
            onChangeText={(v) => setForm({ ...form, farmName: v })}
          />
          <Input
            label="Description"
            value={form.farmDescription}
            onChangeText={(v) => setForm({ ...form, farmDescription: v })}
            multiline
          />
          <Input
            label="Phone"
            value={form.phone}
            onChangeText={(v) => setForm({ ...form, phone: v })}
            keyboardType="phone-pad"
          />
          <Input
            label="Region"
            value={form.region}
            onChangeText={(v) => setForm({ ...form, region: v })}
          />
          <Input
            label="Woreda"
            value={form.woreda}
            onChangeText={(v) => setForm({ ...form, woreda: v })}
          />
          <Button title="Save Changes" onPress={() => void save()} loading={saving} />
        </Card>
      ) : null}

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Farm Operations &amp; Tools</Text>
        <Divider />
        <QuickLink
          icon="bicycle-outline"
          label="Deliveries & Inter-City Gate Handovers"
          onPress={() => router.push('/(farmer)/deliveries')}
        />
        <QuickLink
          icon="newspaper-outline"
          label="Farm Activity Posts"
          onPress={() => router.push('/(farmer)/posts')}
        />
        <QuickLink
          icon="star-outline"
          label="Customer Reviews & Replies"
          onPress={() => router.push('/(farmer)/reviews')}
        />
        <QuickLink
          icon="cash-outline"
          label="Earnings & Direct Withdrawals"
          onPress={() => router.push('/(farmer)/earnings')}
        />
        <QuickLink
          icon="options-outline"
          label="Farmer Notification & Payout Settings"
          onPress={() => router.push('/(farmer)/settings')}
        />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Account &amp; Farm Pin</Text>
        <Divider />
        <InfoRow
          icon="shield-checkmark-outline"
          label="Account created"
          value={user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}
        />
        <InfoRow icon="key-outline" label="Role" value={user?.role || 'FARMER'} />
        <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
          <Button
            title="Update Registered Farm GPS / Map Pin"
            variant="secondary"
            icon="location-outline"
            onPress={() => setPickerOpen(true)}
          />
          <Button
            title="Account Settings, Photo & Language"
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
          <Button
            title="Privacy, Terms & About AgriMarket"
            variant="outline"
            icon="document-text-outline"
            onPress={() => router.push('/shared/legal')}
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
            showToast('Registered farm coordinates updated.', 'success');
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

function InfoRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  const theme = useThemeColors();
  return (
    <Row style={{ paddingVertical: 8, gap: Spacing.md }}>
      <Ionicons name={icon} size={16} color={theme.primary} />
      <Text style={{ flex: 1, fontSize: FontSize.sm, color: theme.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: FontSize.sm, fontWeight: '600', color: theme.text, maxWidth: '55%' }} numberOfLines={2}>
        {value}
      </Text>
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
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  linkText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },
});

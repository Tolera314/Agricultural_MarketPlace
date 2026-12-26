import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { authApi } from '../../services/authApi';
import { getLanguageMeta } from '../../lib/i18n';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import {
  inferUploadMetadata,
  MAX_AVATAR_BYTES as SHARED_MAX_AVATAR_BYTES,
  validateMediaAsset,
} from '../../services/mediaUpload';
import { Avatar, Button, Card, Divider, Input, ScreenHeader } from '../../components/ui';
import { ChipSelector } from '../../components/ChipSelector';
import { LanguageSelector } from '../../components/LanguageSelector';
import { GoogleAuthButton } from '../../components/auth/GoogleAuthButton';
import { LocationConsentCard } from '../../components/location/LocationConsentCard';
import { FontSize, Spacing, ThemeMode, useThemeColors } from '../../constants/theme';
import { AuthTokensPayload, AuthUser } from '../../types';

const THEME_OPTIONS: readonly { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export const MAX_AVATAR_BYTES = SHARED_MAX_AVATAR_BYTES;

export function validateAvatarAsset(asset: { fileSize?: number | null; mimeType?: string | null }): string | null {
  return validateMediaAsset(asset, { maxBytes: MAX_AVATAR_BYTES, label: 'Profile photo' });
}

export default function AccountSettingsScreen() {
  const router = useRouter();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { mode: themeMode, setThemeMode } = useTheme();
  const { user, refreshUser, updateUserState, adoptSession, logout } = useAuth();
  const { language: preferredLanguage, t } = useLanguage();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [orderSmsUpdates, setOrderSmsUpdates] = useState<boolean>(
    typeof user?.orderSmsUpdates === 'boolean' ? user.orderSmsUpdates : true
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  const saveSmsPreference = async (nextValue: boolean) => {
    const prevSms = orderSmsUpdates;
    setOrderSmsUpdates(nextValue);
    setSavingPrefs(true);
    try {
      const res = await authApi.updatePreferences({ orderSmsUpdates: nextValue });
      const updated = unwrapResponse<{ user?: AuthUser }>(res)?.user;
      if (updated) await updateUserState(updated);
      Alert.alert('Saved', t('settings.saved'));
    } catch (e: unknown) {
      setOrderSmsUpdates(prevSms);
      Alert.alert('Save failed', getErrorMessage(e, 'Could not save preferences.'));
    } finally {
      setSavingPrefs(false);
    }
  };

  const pickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to upload your profile picture.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (res.canceled || !res.assets[0]) return;

    const asset = res.assets[0];
    const validationErr = validateAvatarAsset({ fileSize: asset.fileSize, mimeType: asset.mimeType });
    if (validationErr) {
      Alert.alert('Invalid photo', validationErr);
      return;
    }

    setAvatarBusy(true);
    try {
      await authApi.uploadAvatar(inferUploadMetadata(asset, 'avatar'));
      await refreshUser();
      Alert.alert('Updated', 'Profile photo updated.');
    } catch (e: unknown) {
      Alert.alert('Upload failed', getErrorMessage(e, 'Could not upload avatar.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeAvatar = async () => {
    setAvatarBusy(true);
    try {
      await authApi.deleteAvatar();
      await refreshUser();
      Alert.alert('Removed', 'Profile photo removed.');
    } catch (e: unknown) {
      Alert.alert('Error', getErrorMessage(e, 'Could not remove avatar.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const saveProfile = async () => {
    if (fullName.trim().length < 2) {
      Alert.alert('Invalid name', 'Full name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await authApi.updateProfile({
        fullName: fullName.trim(),
        email: email.trim() || null,
        phone: phone.trim() || null,
      });
      const updated = unwrapResponse<{ user?: AuthUser }>(res)?.user;
      if (updated) {
        await updateUserState(updated);
      } else {
        await refreshUser();
      }
      Alert.alert('Profile updated', 'Your account details have been saved.');
    } catch (e: unknown) {
      Alert.alert('Update failed', getErrorMessage(e, 'Could not update profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
      Alert.alert('Weak password', 'Use at least 8 characters with 1 uppercase letter, 1 digit, and 1 special symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Mismatch', 'New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await authApi.changePassword({
        currentPassword: currentPassword || undefined,
        newPassword,
      });
      const data = unwrapResponse<AuthTokensPayload>(res);
      if (data) await adoptSession(data);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert('Password changed', 'Your password was updated and all other active sessions were signed out.');
    } catch (e: unknown) {
      Alert.alert('Password update failed', getErrorMessage(e, 'Could not update password.'));
    } finally {
      setSavingPassword(false);
    }
  };

  const signOutAllDevices = () => {
    Alert.alert(
      'Sign out everywhere',
      'Sign out all active web and mobile sessions for your account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out All',
          style: 'destructive',
          onPress: async () => {
            try {
              await authApi.logoutAll();
            } finally {
              await logout();
              router.replace('/(auth)/login');
            }
          },
        },
      ]
    );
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
          paddingBottom: insets.bottom + 48,
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <ScreenHeader title="Account Settings" subtitle="Photo, contact identity, and security" />

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Profile Photo</Text>
        <Divider />
        <View style={styles.avatarRow}>
          <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
          <View style={styles.avatarBtns}>
            <Button title={avatarBusy ? 'Uploading…' : 'Upload Photo'} loading={avatarBusy} onPress={() => void pickAvatar()} />
            {user?.avatarUrl ? (
              <Button title="Remove Photo" variant="outline" loading={avatarBusy} onPress={() => void removeAvatar()} />
            ) : null}
          </View>
        </View>
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Personal Details</Text>
        <Divider />
        <Input label="Full Name *" value={fullName} onChangeText={setFullName} placeholder="Full name" />
        <Input label="Phone Number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+2519..." />
        <Input label="Email Address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="you@example.com" />
        <Button title="Save Profile" loading={savingProfile} onPress={() => void saveProfile()} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('settings.preferencesTitle')}</Text>
        <Divider />
        <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary, marginBottom: Spacing.sm }}>
          {t('settings.languageHint')}
        </Text>
        <View style={{ marginBottom: Spacing.sm }}>
          <LanguageSelector
            variant="pills"
            disabled={savingPrefs}
            onResult={(res) => {
              if (res.success) {
                Alert.alert('Saved', t('settings.saved'));
              } else {
                Alert.alert('Save failed', res.error || 'Could not save preferences.');
              }
            }}
          />
        </View>
        {getLanguageMeta(preferredLanguage).notice ? (
          <Text style={{ fontSize: FontSize.xs, color: theme.warning, marginBottom: Spacing.sm }}>
            {getLanguageMeta(preferredLanguage).notice}
          </Text>
        ) : null}
        <Divider />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
          <View style={{ flex: 1, paddingRight: Spacing.sm }}>
            <Text style={{ fontSize: FontSize.sm, fontWeight: '700', color: theme.text }}>
              {t('settings.smsTitle')}
            </Text>
            <Text style={{ fontSize: FontSize.xs, color: theme.textSecondary }}>
              {t('settings.smsHint')}
            </Text>
          </View>
          <Switch
            value={orderSmsUpdates}
            disabled={savingPrefs}
            onValueChange={(val) => void saveSmsPreference(val)}
          />
        </View>
        <Divider />
        <Text style={{ fontSize: FontSize.sm, fontWeight: '700', color: theme.text, marginBottom: Spacing.xs }}>
          Appearance
        </Text>
        <ChipSelector
          options={THEME_OPTIONS}
          value={themeMode}
          onChange={(next) => void setThemeMode(next)}
        />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Change Password</Text>
        <Divider />
        <Input label="Current Password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry placeholder="Required for password accounts" />
        <Input label="New Password *" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="8+ chars, uppercase, digit, symbol" />
        <Input label="Confirm New Password *" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="Re-enter new password" />
        <Button title="Update Password" variant="secondary" loading={savingPassword} onPress={() => void savePassword()} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Connected Sign-In</Text>
        <Divider />
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Link your Google account so you can also sign in with Google using the same verified email.
        </Text>
        <GoogleAuthButton mode="link" onLinked={() => void refreshUser()} />
      </Card>

      <LocationConsentCard source="ACCOUNT_SETTINGS" onUpdated={() => void refreshUser()} />

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Legal &amp; Platform Trust</Text>
        <Divider />
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Review how AgriMarket protects location data, governs trade, and operates across Ethiopia.
        </Text>
        <View style={{ flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' }}>
          <Button
            title="Privacy Policy"
            variant="outline"
            icon="shield-checkmark-outline"
            onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'privacy' } })}
            style={{ flex: 1 }}
          />
          <Button
            title="Terms"
            variant="outline"
            icon="document-text-outline"
            onPress={() => router.push({ pathname: '/shared/legal', params: { tab: 'terms' } })}
            style={{ flex: 1 }}
          />
        </View>
      </Card>

      <Button
        title="Sign Out All Devices"
        variant="danger"
        icon="shield-outline"
        onPress={signOutAllDevices}
        style={{ marginTop: Spacing.lg }}
      />
      <View style={{ height: 48 }} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  avatarBtns: { flex: 1, gap: Spacing.sm },
  hint: { fontSize: FontSize.xs, marginBottom: Spacing.md },
});

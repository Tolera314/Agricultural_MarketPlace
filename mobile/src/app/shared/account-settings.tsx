import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../contexts/AuthContext';
import { authApi } from '../../services/authApi';
import { SUPPORTED_LANGUAGES, getLanguageMeta, normalizeLanguage, t, type SupportedLanguage } from '../../lib/i18n';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { Avatar, Button, Card, Divider, Input, ScreenHeader } from '../../components/ui';
import { GoogleAuthButton } from '../../components/auth/GoogleAuthButton';
import { Colors, FontSize, Spacing } from '../../constants/theme';
import { AuthTokensPayload, AuthUser } from '../../types';

export const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export function validateAvatarAsset(asset: { fileSize?: number | null; mimeType?: string | null }): string | null {
  if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_AVATAR_BYTES) {
    return 'Profile photo must be 3 MB or smaller.';
  }
  if (asset.mimeType && !ALLOWED_AVATAR_MIMES.has(asset.mimeType.toLowerCase())) {
    return 'Only JPEG, PNG, or WebP images are supported.';
  }
  return null;
}

export default function AccountSettingsScreen() {
  const router = useRouter();
  const { user, refreshUser, updateUserState, adoptSession, logout } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(
    normalizeLanguage(user?.preferredLanguage)
  );
  const [orderSmsUpdates, setOrderSmsUpdates] = useState<boolean>(
    typeof user?.orderSmsUpdates === 'boolean' ? user.orderSmsUpdates : true
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  const savePreferences = async (patch: { preferredLanguage?: SupportedLanguage; orderSmsUpdates?: boolean }) => {
    const prevLang = preferredLanguage;
    const prevSms = orderSmsUpdates;
    if (patch.preferredLanguage) setPreferredLanguage(patch.preferredLanguage);
    if (typeof patch.orderSmsUpdates === 'boolean') setOrderSmsUpdates(patch.orderSmsUpdates);
    setSavingPrefs(true);
    try {
      const res = await authApi.updatePreferences(patch);
      const updated = unwrapResponse<{ user?: AuthUser }>(res)?.user;
      if (updated) await updateUserState(updated);
      Alert.alert('Saved', t(patch.preferredLanguage ?? preferredLanguage, 'settings.saved'));
    } catch (e: unknown) {
      setPreferredLanguage(prevLang);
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
      await authApi.uploadAvatar({
        uri: asset.uri,
        name: asset.fileName || `avatar-${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      });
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
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Account Settings" subtitle="Photo, contact identity, and security" />

      <Card>
        <Text style={styles.sectionTitle}>Profile Photo</Text>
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
        <Text style={styles.sectionTitle}>Personal Details</Text>
        <Divider />
        <Input label="Full Name *" value={fullName} onChangeText={setFullName} placeholder="Full name" />
        <Input label="Phone Number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+2519..." />
        <Input label="Email Address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="you@example.com" />
        <Button title="Save Profile" loading={savingProfile} onPress={() => void saveProfile()} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={styles.sectionTitle}>{t(preferredLanguage, 'settings.preferencesTitle')}</Text>
        <Divider />
        <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, marginBottom: Spacing.sm }}>
          {t(preferredLanguage, 'settings.languageHint')}
        </Text>
        <View style={{ flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap', marginBottom: Spacing.sm }}>
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = preferredLanguage === lang.code;
            return (
              <TouchableOpacity
                key={lang.code}
                disabled={savingPrefs}
                onPress={() => void savePreferences({ preferredLanguage: lang.code })}
                style={{
                  paddingHorizontal: Spacing.md,
                  paddingVertical: 8,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: active ? Colors.primary : Colors.border,
                  backgroundColor: active ? Colors.primaryLight : Colors.surfaceAlt,
                }}
              >
                <Text style={{ fontSize: FontSize.xs, fontWeight: '700', color: active ? Colors.primary : Colors.text }}>
                  {lang.nativeLabel} ({lang.coverage === 'complete' ? 'Full' : 'Preview'})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {getLanguageMeta(preferredLanguage).notice ? (
          <Text style={{ fontSize: FontSize.xs, color: '#92400E', marginBottom: Spacing.sm }}>
            {getLanguageMeta(preferredLanguage).notice}
          </Text>
        ) : null}
        <Divider />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
          <View style={{ flex: 1, paddingRight: Spacing.sm }}>
            <Text style={{ fontSize: FontSize.sm, fontWeight: '700', color: Colors.text }}>
              {t(preferredLanguage, 'settings.smsTitle')}
            </Text>
            <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary }}>
              {t(preferredLanguage, 'settings.smsHint')}
            </Text>
          </View>
          <Switch
            value={orderSmsUpdates}
            disabled={savingPrefs}
            onValueChange={(val) => void savePreferences({ orderSmsUpdates: val })}
          />
        </View>
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={styles.sectionTitle}>Change Password</Text>
        <Divider />
        <Input label="Current Password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry placeholder="Required for password accounts" />
        <Input label="New Password *" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="8+ chars, uppercase, digit, symbol" />
        <Input label="Confirm New Password *" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="Re-enter new password" />
        <Button title="Update Password" variant="secondary" loading={savingPassword} onPress={() => void savePassword()} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={styles.sectionTitle}>Connected Sign-In</Text>
        <Divider />
        <Text style={styles.hint}>
          Link your Google account so you can also sign in with Google using the same verified email.
        </Text>
        <GoogleAuthButton mode="link" onLinked={() => void refreshUser()} />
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
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  avatarBtns: { flex: 1, gap: Spacing.sm },
  hint: { fontSize: FontSize.xs, color: Colors.textSecondary, marginBottom: Spacing.md },
});

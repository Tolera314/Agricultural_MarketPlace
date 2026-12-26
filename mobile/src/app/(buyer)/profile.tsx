import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar, Button, Card, Divider, Row } from '../../components/ui';
import { LanguageSelector } from '../../components/LanguageSelector';
import { FontSize, Spacing, useThemeColors } from '../../constants/theme';

export default function BuyerProfileScreen() {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuth();

  if (!user) {
    return (
      <ScrollView
        style={[styles.screen, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm), paddingBottom: insets.bottom + 80 },
        ]}
      >
        <View style={styles.headerRow}>
          <Avatar name="Guest" size={64} />
          <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
            <Text style={[styles.name, { color: theme.text }]}>Guest Shopper</Text>
            <Text style={[styles.sub, { color: theme.textSecondary }]}>Sign in to track orders, save farms, and manage preferences</Text>
          </View>
        </View>
        <Card style={{ gap: Spacing.sm }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Join AgriMarket</Text>
          <Divider />
          <Button title="Sign In" onPress={() => router.push('/(auth)/login')} />
          <Button title="Create Account" variant="outline" onPress={() => router.push('/(auth)/register')} />
          <Button title="Ask AI Assistant" variant="outline" onPress={() => router.push('/shared/support')} />
          <Button title="Privacy, Terms & About" variant="ghost" onPress={() => router.push('/shared/legal')} />
        </Card>
        <Card style={{ marginTop: Spacing.md, gap: Spacing.sm }}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Preferred Language</Text>
          <Divider />
          <LanguageSelector variant="pills" />
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(Spacing.lg, insets.top + Spacing.sm), paddingBottom: insets.bottom + 80 },
      ]}
    >
      <View style={styles.headerRow}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
        <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
          <Text style={[styles.name, { color: theme.text }]}>{user?.fullName || 'Buyer'}</Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>{user?.phone || user?.email || ''}</Text>
        </View>
      </View>

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Account</Text>
        <Divider />
        <Info icon="call-outline" label="Phone" value={user?.phone || '—'} />
        <Info icon="mail-outline" label="Email" value={user?.email || '—'} />
        <Info icon="shield-checkmark-outline" label="Verified" value={user?.isVerified ? 'Yes' : 'No'} />
        <Info icon="key-outline" label="Role" value={user?.role || 'BUYER'} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Quick Links</Text>
        <Divider />
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/account-settings')}>
          <Ionicons name="settings-outline" size={18} color={theme.primary} />
          <Text style={[styles.linkText, { color: theme.text }]}>Account Settings, Photo &amp; Password</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/(buyer)/favorites')}>
          <Ionicons name="heart-outline" size={18} color={theme.primary} />
          <Text style={[styles.linkText, { color: theme.text }]}>Saved Produce &amp; Favorite Farms</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/messages')}>
          <Ionicons name="chatbubbles-outline" size={18} color={theme.primary} />
          <Text style={[styles.linkText, { color: theme.text }]}>Messages</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/addresses')}>
          <Ionicons name="map-outline" size={18} color={theme.primary} />
          <Text style={[styles.linkText, { color: theme.text }]}>Delivery Addresses</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/notifications')}>
          <Ionicons name="notifications-outline" size={18} color={theme.primary} />
          <Text style={[styles.linkText, { color: theme.text }]}>Notifications</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/support')}>
          <Ionicons name="sparkles-outline" size={18} color={theme.primary} />
          <Text style={[styles.linkText, { color: theme.text }]}>AI Assistant &amp; Support</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/legal')}>
          <Ionicons name="document-text-outline" size={18} color={theme.primary} />
          <Text style={[styles.linkText, { color: theme.text }]}>Privacy, Terms &amp; About AgriMarket</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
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
  const theme = useThemeColors();
  return (
    <Row style={{ paddingVertical: 8, gap: Spacing.md }}>
      <Ionicons name={icon} size={16} color={theme.primary} />
      <Text style={{ flex: 1, fontSize: FontSize.sm, color: theme.textSecondary }}>{label}</Text>
      <Text style={{ fontSize: FontSize.sm, fontWeight: '600', color: theme.text }}>{value}</Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  name: { fontSize: FontSize.xl, fontWeight: '800' },
  sub: { fontSize: FontSize.sm },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  linkText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600' },
});

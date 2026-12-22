import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar, Button, Card, Divider, Row } from '../../components/ui';
import { LanguageSelector } from '../../components/LanguageSelector';
import { Colors, FontSize, Spacing } from '../../constants/theme';

export default function BuyerProfileScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();

  if (!user) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <Avatar name="Guest" size={64} />
          <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
            <Text style={styles.name}>Guest Shopper</Text>
            <Text style={styles.sub}>Sign in to track orders, save farms, and manage preferences</Text>
          </View>
        </View>
        <Card style={{ gap: Spacing.sm }}>
          <Text style={styles.sectionTitle}>Join AgriMarket</Text>
          <Divider />
          <Button title="Sign In" onPress={() => router.push('/(auth)/login')} />
          <Button title="Create Account" variant="outline" onPress={() => router.push('/(auth)/register')} />
          <Button title="Ask AI Assistant" variant="outline" onPress={() => router.push('/shared/support')} />
        </Card>
        <Card style={{ marginTop: Spacing.md, gap: Spacing.sm }}>
          <Text style={styles.sectionTitle}>Preferred Language</Text>
          <Divider />
          <LanguageSelector variant="pills" />
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <Avatar uri={user?.avatarUrl} name={user?.fullName} size={64} />
        <View style={{ marginLeft: Spacing.lg, flex: 1 }}>
          <Text style={styles.name}>{user?.fullName || 'Buyer'}</Text>
          <Text style={styles.sub}>{user?.phone || user?.email || ''}</Text>
        </View>
      </View>

      <Card>
        <Text style={styles.sectionTitle}>Account</Text>
        <Divider />
        <Info icon="call-outline" label="Phone" value={user?.phone || '—'} />
        <Info icon="mail-outline" label="Email" value={user?.email || '—'} />
        <Info icon="shield-checkmark-outline" label="Verified" value={user?.isVerified ? 'Yes' : 'No'} />
        <Info icon="key-outline" label="Role" value={user?.role || 'BUYER'} />
      </Card>

      <Card style={{ marginTop: Spacing.md }}>
        <Text style={styles.sectionTitle}>Quick Links</Text>
        <Divider />
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/account-settings')}>
          <Ionicons name="settings-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Account Settings, Photo & Password</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/messages')}>
          <Ionicons name="chatbubbles-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Messages</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/shared/addresses')}>
          <Ionicons name="map-outline" size={18} color={Colors.primary} />
          <Text style={styles.linkText}>Delivery Addresses</Text>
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
  sectionTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 10 },
  linkText: { flex: 1, fontSize: FontSize.sm, fontWeight: '600', color: Colors.text },
});

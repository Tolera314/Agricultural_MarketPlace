import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

export default function AdminBlocked() {
  const { logout } = useAuth();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top + Spacing.xl,
          paddingBottom: insets.bottom + Spacing.xl,
        },
      ]}
    >
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.iconWrap, { backgroundColor: theme.primaryTint }]}>
          <Ionicons name="desktop-outline" size={36} color={theme.primary} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>Admin access</Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          Admin and Superadmin accounts are managed on the AgriMarket web dashboard.
          This mobile app is for farmers, buyers, and delivery drivers.
        </Text>
        <Button title="Sign Out" variant="outline" onPress={() => logout()} style={{ marginTop: Spacing.lg }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  card: {
    borderRadius: Radius.xxl, borderWidth: 1,
    padding: Spacing.xxxl, alignItems: 'center', maxWidth: 380, width: '100%',
  },
  iconWrap: {
    width: 72, height: 72, borderRadius: Radius.full,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg,
  },
  title: { fontSize: FontSize.xxl, fontWeight: '800' },
  body: { fontSize: FontSize.sm, textAlign: 'center', marginTop: Spacing.sm, lineHeight: 20 },
});

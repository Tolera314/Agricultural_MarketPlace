import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/ui';
import { Colors, FontSize, Radius, Spacing } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

export default function AdminBlocked() {
  const { logout } = useAuth();
  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="desktop-outline" size={36} color={Colors.primary} />
        </View>
        <Text style={styles.title}>Admin access</Text>
        <Text style={styles.body}>
          Admin and Superadmin accounts are managed on the AgriMarket web dashboard.
          This mobile app is for farmers, buyers, and delivery drivers.
        </Text>
        <Button title="Sign Out" variant="outline" onPress={() => logout()} style={{ marginTop: Spacing.lg }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  card: {
    backgroundColor: Colors.surface, borderRadius: Radius.xxl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.xxxl, alignItems: 'center', maxWidth: 380, width: '100%',
  },
  iconWrap: {
    width: 72, height: 72, borderRadius: Radius.full, backgroundColor: Colors.primaryLight,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg,
  },
  title: { fontSize: FontSize.xxl, fontWeight: '800', color: Colors.text },
  body: { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.sm, lineHeight: 20 },
});

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { farmerApi } from '../../services/farmerApi';
import { Avatar, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { StatCard, OrderCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { FarmerDashboard } from '../../types';

function unwrap(res: any): any {
  return res?.data ?? res;
}

export default function FarmerDashboardScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<FarmerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await farmerApi.dashboard();
      setData(unwrap(res));
    } catch (err: any) {
      setError(err?.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingView label="Loading your farm…" />;
  if (error && !data) return <ErrorView message={error} onRetry={load} />;

  const stats = data?.stats || {};
  const recentOrders: any[] = data?.recentOrders || [];
  const profile = data?.profile || {};
  const verification = profile.verificationStatus;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
    >
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <Avatar uri={user?.avatarUrl} name={user?.fullName} size={44} />
          <View style={{ marginLeft: Spacing.md, flex: 1 }}>
            <Text style={styles.greeting}>Hello, {user?.fullName?.split(' ')[0] || 'Farmer'}</Text>
            <Text style={styles.farmName} numberOfLines={1}>{profile.farmName || 'Your Farm'}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/shared/notifications' as any)}>
          <Ionicons name="notifications-outline" size={20} color={Colors.text} />
        </TouchableOpacity>
      </View>

      {/* Verification banner */}
      {verification && verification !== 'VERIFIED' ? (
        <TouchableOpacity style={styles.verifyBanner} onPress={() => router.push('/(farmer)/profile' as any)}>
          <Ionicons name="shield-checkmark-outline" size={18} color={Colors.warning} />
          <Text style={styles.verifyText}>
            Verification: {String(verification).replace(/_/g, ' ')} — tap to view status
          </Text>
        </TouchableOpacity>
      ) : null}

      <ScreenHeader title="Farm Overview" subtitle="Real-time snapshot of your marketplace activity" />

      {/* Stats grid */}
      <View style={styles.statsGrid}>
        <StatCard label="Products" value={stats.totalProducts ?? stats.products ?? 0} icon="leaf" />
        <StatCard label="Active" value={stats.activeProducts ?? 0} icon="checkmark-circle" tint="#DCFCE7" />
        <StatCard label="Pending Orders" value={stats.pendingOrders ?? 0} icon="time" tint="#FEF3C7" />
        <StatCard label="Completed" value={stats.completedOrders ?? stats.totalOrders ?? 0} icon="trophy" tint="#DBEAFE" />
      </View>

      {(stats.totalSales ?? stats.sales ?? 0) ? (
        <View style={styles.salesCard}>
          <Ionicons name="cash" size={20} color={Colors.primary} />
          <View style={{ marginLeft: Spacing.md }}>
            <Text style={styles.salesLabel}>Total Sales</Text>
            <Text style={styles.salesValue}>ETB {Number(stats.totalSales ?? stats.sales ?? 0).toLocaleString()}</Text>
          </View>
        </View>
      ) : null}

      {/* Quick actions */}
      <View style={styles.quickRow}>
        <TouchableOpacity style={styles.quickBtn} onPress={() => router.push('/(farmer)/products' as any)}>
          <Ionicons name="add-circle" size={20} color="#fff" />
          <Text style={styles.quickText}>Add Product</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickBtnSecondary} onPress={() => router.push('/(farmer)/orders' as any)}>
          <Ionicons name="cart-outline" size={18} color={Colors.primary} />
          <Text style={[styles.quickText, { color: Colors.primary }]}>View Orders</Text>
        </TouchableOpacity>
      </View>

      {/* Recent orders */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Orders</Text>
        <TouchableOpacity onPress={() => router.push('/(farmer)/orders' as any)}>
          <Text style={styles.seeAll}>See all</Text>
        </TouchableOpacity>
      </View>
      {recentOrders.length === 0 ? (
        <View style={styles.emptyInline}>
          <Ionicons name="receipt-outline" size={28} color={Colors.textMuted} />
          <Text style={styles.emptyInlineText}>No orders yet — they will appear here when buyers purchase your produce.</Text>
        </View>
      ) : (
        recentOrders.slice(0, 3).map((o: any) => (
          <OrderCard key={o.id} order={o} onPress={() => router.push(`/shared/order/${o.id}` as any)} />
        ))
      )}

      <View style={{ height: 100 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  greeting: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  farmName: { fontSize: FontSize.sm, color: Colors.textSecondary },
  iconBtn: {
    width: 40, height: 40, borderRadius: Radius.full,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  verifyBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.warningBg, borderRadius: Radius.lg,
    padding: Spacing.md, marginBottom: Spacing.md,
  },
  verifyText: { flex: 1, fontSize: FontSize.xs, fontWeight: '600', color: '#92400E' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  salesCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: Radius.xl,
    borderWidth: 1, borderColor: Colors.border, padding: Spacing.lg, marginBottom: Spacing.md,
  },
  salesLabel: { fontSize: FontSize.xs, color: Colors.textSecondary },
  salesValue: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.primary },
  quickRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.xl },
  quickBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: Colors.primary, borderRadius: Radius.lg, paddingVertical: 12,
  },
  quickBtnSecondary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: Colors.surface, borderRadius: Radius.lg, paddingVertical: 12,
    borderWidth: 1, borderColor: Colors.primary,
  },
  quickText: { color: '#fff', fontWeight: '700', fontSize: FontSize.sm },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  seeAll: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  emptyInline: {
    backgroundColor: Colors.surface, borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    padding: Spacing.xl, alignItems: 'center', gap: Spacing.sm,
  },
  emptyInlineText: { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center' },
});

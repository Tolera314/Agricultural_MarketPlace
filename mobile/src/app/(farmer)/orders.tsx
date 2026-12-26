import React, { useCallback, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { farmerApi } from '../../services/farmerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, getErrorMessage } from '../../utils/format';
import { Button, EmptyState, ErrorView, LoadingView, ScreenHeader } from '../../components/ui';
import { OrderCard } from '../../components/cards';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { Order } from '../../types';

type FarmerTransition = 'PREPARING' | 'READY_FOR_PICKUP';

const NEXT: Record<string, { status: FarmerTransition; label: string }[]> = {
  APPROVED: [{ status: 'PREPARING', label: 'Mark Preparing' }],
  CONFIRMED: [
    { status: 'PREPARING', label: 'Mark Preparing' },
    { status: 'READY_FOR_PICKUP', label: 'Ready for Pickup' },
  ],
  PREPARING: [{ status: 'READY_FOR_PICKUP', label: 'Ready for Pickup' }],
};

export default function FarmerOrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const params = useLocalSearchParams<{ status?: string }>();
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
  const filter = selectedFilter ?? params.status ?? 'ALL';

  const fetchOrders = useCallback(async (): Promise<Order[]> => {
    const res = await farmerApi.orders();
    return extractList<Order>(res, 'orders', 'items');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchOrders,
    'Failed to load orders.'
  );
  const items = data ?? [];
  const filtered = filter === 'ALL' ? items : items.filter((o) => o.status === filter);

  const advance = (o: Order, status: FarmerTransition, label: string) => {
    Alert.alert(label, `Change order ${o.orderNumber || o.id} to ${status.replace(/_/g, ' ')}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: label,
        onPress: async () => {
          try {
            await farmerApi.updateOrderStatus(o.id, status);
            reload();
          } catch (e: unknown) {
            Alert.alert('Error', getErrorMessage(e, 'Status update failed.'));
          }
        },
      },
    ]);
  };

  if (loading && !data) return <LoadingView label="Loading orders…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.headerPad}>
        <ScreenHeader title="Orders" subtitle="Orders placed for your produce" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {['ALL', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'].map((f) => {
            const active = filter === f;
            return (
              <TouchableOpacity
                key={f}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.chip,
                  { backgroundColor: active ? theme.primary : theme.surface, borderColor: active ? theme.primary : theme.border },
                ]}
                onPress={() => setSelectedFilter(f)}
              >
                <Text style={[styles.chipText, { color: active ? theme.primaryOnDarkText : theme.textSecondary }]}>
                  {f.replace(/_/g, ' ')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, paddingBottom: insets.bottom + 110 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        ListEmptyComponent={<EmptyState icon="receipt-outline" title="No orders" subtitle="Incoming orders will appear here." />}
        renderItem={({ item }) => (
          <View>
            <OrderCard
              order={item}
              subtitle={item.buyerName || 'Buyer'}
              onPress={() => router.push(`/shared/order/${item.id}` as any)}
            />
            {(NEXT[item.status] || []).length > 0 && (
              <View style={styles.actionsRow}>
                {(NEXT[item.status] || []).map((a) => (
                  <Button
                    key={a.status}
                    title={a.label}
                    variant="secondary"
                    onPress={() => advance(item, a.status, a.label)}
                    style={styles.actionBtn}
                  />
                ))}
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  chips: { gap: Spacing.sm, paddingBottom: Spacing.md },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.full, borderWidth: 1 },
  chipText: { fontSize: FontSize.xs, fontWeight: '700' },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, marginBottom: Spacing.xs },
  actionBtn: { flex: 1, paddingVertical: 8 },
});

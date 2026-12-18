import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buyerApi } from '../../services/buyerApi';
import { ScreenHeader, ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';

export default function AllFarmersScreen() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: any = await buyerApi.farmers();
      const d = res?.data ?? res;
      setItems(Array.isArray(d) ? d : d?.farmers || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load farmers.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (loading) return <LoadingView label="Loading farmers…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={load} />;

  const filtered = query.trim()
    ? items.filter((f) =>
        [f.name, f.farmName, f.locationName, f.productsSummary]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()))
    : items;

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader title="All Farmers" subtitle={`${filtered.length} verified farmers`} />
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search farmers, farms, locations…"
            placeholderTextColor={Colors.textMuted}
            value={query}
            onChangeText={setQuery}
          />
        </View>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(f) => f.id || f.userId}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
        renderItem={({ item }) => (
          <FarmerCard
            farmer={item}
            onPress={() => router.push(`/shared/farmer/${item.id || item.userId}` as any)}
            onSave={async () => {
              try { await buyerApi.toggleSavedFarmer(item.id || item.userId); load(); } catch {}
            }}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  headerPad: { padding: Spacing.lg, paddingBottom: 0 },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.surface,
    borderRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.lg, paddingVertical: 4, marginBottom: Spacing.md,
  },
  searchInput: { flex: 1, fontSize: FontSize.md, color: Colors.text, paddingVertical: 10 },
});

import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buyerApi } from '../../services/buyerApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList } from '../../utils/format';
import { ScreenHeader, ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard } from '../../components/cards';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { FarmerSummary } from '../../types';

export default function AllFarmersScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');

  const fetchFarmers = useCallback(async (): Promise<FarmerSummary[]> => {
    const res = await buyerApi.farmers();
    return extractList<FarmerSummary>(res, 'farmers');
  }, []);

  const { data, loading, refreshing, error, reload, refresh } = useAsyncResource(
    fetchFarmers,
    'Failed to load farmers.'
  );
  const items = data ?? [];

  if (loading && !data) return <LoadingView label="Loading farmers…" />;
  if (error && items.length === 0) return <ErrorView message={error} onRetry={reload} />;

  const filtered = query.trim()
    ? items.filter((f) =>
        [f.name, f.fullName, f.farmName, f.locationName, f.productsSummary]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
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
        keyExtractor={(f) => f.id || f.userId || f.farmName || 'farmer'}
        contentContainerStyle={{ padding: Spacing.lg, paddingTop: 0, gap: Spacing.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
        renderItem={({ item }) => {
          const farmerId = item.id || item.userId || '';
          return (
            <FarmerCard
              farmer={item}
              onPress={() =>
                farmerId && router.push({ pathname: '/shared/farmer/[id]', params: { id: farmerId } })
              }
              onSave={async () => {
                if (!farmerId) return;
                try {
                  await buyerApi.toggleSavedFarmer(farmerId);
                  reload();
                } catch {}
              }}
            />
          );
        }}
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

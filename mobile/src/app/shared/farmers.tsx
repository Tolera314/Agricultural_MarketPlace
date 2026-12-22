import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { buyerApi } from '../../services/buyerApi';
import { locationApi } from '../../services/locationApi';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { extractList, unwrapResponse } from '../../utils/format';
import { ScreenHeader, ErrorView, LoadingView } from '../../components/ui';
import { FarmerCard } from '../../components/cards';
import { LocationMap, MapMarkerItem } from '../../components/map/LocationMap';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { FarmerSummary, NearbyFarmersGeoResponse } from '../../types';

const RADII = [5, 10, 20] as const;

export default function AllFarmersScreen() {
  const theme = useThemeColors();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [showMap, setShowMap] = useState(false);
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerSummary | null>(null);

  const fetchFarmers = useCallback(async (): Promise<FarmerSummary[]> => {
    if (gps) {
      const geoRes = await locationApi.nearbyFarmers({
        latitude: gps.latitude,
        longitude: gps.longitude,
        radiusKm,
        limit: 30,
      }).catch(() => null);
      const geo = unwrapResponse<NearbyFarmersGeoResponse>(geoRes);
      if (geo?.farmers) {
        return geo.farmers.map((f) => ({
          id: f.farmerId,
          fullName: f.fullName,
          farmName: f.farmName ?? undefined,
          locationName: f.farmLocation ?? undefined,
          isVerified: f.isVerified,
          rating: f.ratingAverage ?? undefined,
          productCount: f.activeProductCount,
          distanceKm: f.straightLineDistanceKm,
          latitude: f.farmLatitude,
          longitude: f.farmLongitude,
        }));
      }
    }
    const res = await buyerApi.farmers();
    return extractList<FarmerSummary>(res, 'farmers');
  }, [gps, radiusKm]);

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

  const detectGps = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setGps({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      setShowMap(true);
    } catch {
      // Ignore transient GPS read failure
    }
  };

  const mapMarkers: MapMarkerItem[] = [
    ...(gps
      ? [{ id: 'buyer-me', latitude: gps.latitude, longitude: gps.longitude, title: 'Your Position', role: 'BUYER' as const }]
      : []),
    ...filtered
      .filter((f) => typeof f.latitude === 'number' && typeof f.longitude === 'number')
      .map((f) => ({
        id: f.id || f.userId || f.farmName || 'f',
        latitude: f.latitude!,
        longitude: f.longitude!,
        title: f.farmName || f.fullName || f.name || 'Farmer',
        subtitle: f.distanceKm != null ? `${f.distanceKm.toFixed(1)} km away` : undefined,
        role: 'FARMER' as const,
        onPress: () => setSelectedFarmer(f),
      })),
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.headerPad}>
        <ScreenHeader
          title="All Farmers"
          subtitle={`${filtered.length} verified farmers`}
          right={
            <TouchableOpacity style={styles.mapToggle} onPress={() => (gps ? setShowMap((v) => !v) : detectGps())}>
              <Ionicons name={showMap ? 'list-outline' : 'map-outline'} size={16} color={Colors.primary} />
              <Text style={styles.mapToggleText}>{gps ? (showMap ? 'List' : 'Map') : 'Near Me'}</Text>
            </TouchableOpacity>
          }
        />
        {gps && (
          <View style={styles.radiusRow}>
            <Text style={styles.radiusLabel}>Radius:</Text>
            {RADII.map((r) => (
              <TouchableOpacity
                key={r}
                style={[styles.radiusChip, radiusKm === r && { backgroundColor: theme.primary, borderColor: theme.primary }]}
                onPress={() => setRadiusKm(r)}
              >
                <Text style={[styles.radiusText, radiusKm === r && { color: theme.primaryOnDarkText }]}>{r} km</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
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
        {showMap && (
          <View style={{ marginBottom: Spacing.md }}>
            <LocationMap
              height={220}
              markers={mapMarkers}
              radiusCircle={gps ? { center: gps, radiusKm } : null}
            />
            {selectedFarmer && (
              <View style={[styles.previewCard, { backgroundColor: theme.surface, borderColor: theme.primary + '55' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.previewTitle, { color: theme.text }]} numberOfLines={1}>
                    {selectedFarmer.farmName || selectedFarmer.fullName || selectedFarmer.name || 'Farmer'}
                  </Text>
                  <Text style={[styles.previewSub, { color: theme.textSecondary }]} numberOfLines={1}>
                    {selectedFarmer.locationName || 'Verified farmer'}
                    {selectedFarmer.distanceKm != null ? ` · ${selectedFarmer.distanceKm.toFixed(1)} km` : ''}
                    {selectedFarmer.rating != null ? ` · ★ ${Number(selectedFarmer.rating).toFixed(1)}` : ''}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.previewCta, { backgroundColor: theme.primary }]}
                  onPress={() => {
                    const farmerId = selectedFarmer.id || selectedFarmer.userId || '';
                    if (farmerId) router.push({ pathname: '/shared/farmer/[id]', params: { id: farmerId } });
                  }}
                >
                  <Text style={[styles.previewCtaText, { color: theme.primaryOnDarkText }]}>Open Farm</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setSelectedFarmer(null)} style={{ padding: 4 }}>
                  <Ionicons name="close" size={16} color={theme.textMuted} />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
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
  mapToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: Radius.full,
    backgroundColor: Colors.primaryLight,
  },
  mapToggleText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.primary },
  radiusRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm },
  radiusLabel: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  radiusChip: {
    paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  radiusChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  radiusText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  radiusTextActive: { color: '#fff' },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  previewTitle: { fontSize: FontSize.sm, fontWeight: '800' },
  previewSub: { fontSize: FontSize.xs, marginTop: 2 },
  previewCta: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  previewCtaText: { fontSize: FontSize.xs, fontWeight: '800' },
});

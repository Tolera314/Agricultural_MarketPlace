import React, { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  MapView,
  Circle,
  Marker,
  Polyline,
  UrlTile,
  type MapViewType,
} from './NativeMapsModule';
import { Ionicons } from '@expo/vector-icons';
import { computeMapRegion, isValidCoordinate, LatLngPoint } from '../../utils/location';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';

export type MapPinRole = 'FARMER' | 'BUYER' | 'DRIVER' | 'PICKUP' | 'DROPOFF' | 'USER';
export type MobileMapLayerMode = 'standard' | 'satellite';

export interface MapMarkerItem {
  id: string;
  latitude: number;
  longitude: number;
  title: string;
  subtitle?: string;
  role: MapPinRole;
  heading?: number | null;
  onPress?: () => void;
}

export interface LocationMapProps {
  markers: MapMarkerItem[];
  routePoints?: LatLngPoint[];
  radiusCircle?: { center: LatLngPoint; radiusKm: number } | null;
  height?: number;
  interactive?: boolean;
  onMapPress?: (coords: LatLngPoint) => void;
  fallbackCenter?: LatLngPoint;
  defaultMapMode?: MobileMapLayerMode;
  showMapTypeToggle?: boolean;
}

const PIN_META: Record<MapPinRole, { color: string; icon: keyof typeof Ionicons.glyphMap; label: string }> = {
  FARMER: { color: '#15803D', icon: 'leaf', label: 'Farmer' },
  PICKUP: { color: '#15803D', icon: 'cube', label: 'Pickup' },
  BUYER: { color: '#1D4ED8', icon: 'person', label: 'Customer' },
  DROPOFF: { color: '#DC2626', icon: 'flag', label: 'Drop-off' },
  DRIVER: { color: '#075C3B', icon: 'bicycle', label: 'Driver' },
  USER: { color: '#0F766E', icon: 'locate', label: 'You' },
};

const CONFIGURED_TILE_URL = process.env.EXPO_PUBLIC_MAP_TILE_URL?.trim() || '';
const CONFIGURED_SATELLITE_TILE_URL =
  process.env.EXPO_PUBLIC_MAP_SATELLITE_TILE_URL?.trim() || '';

const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#0e1f17' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0e1f17' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8ab89f' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1b3629' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#091610' }] },
];

export function LocationMap({
  markers,
  routePoints = [],
  radiusCircle = null,
  height = 240,
  interactive = true,
  onMapPress,
  fallbackCenter,
  defaultMapMode = 'standard',
  showMapTypeToggle = true,
}: LocationMapProps) {
  const theme = useThemeColors();
  const mapRef = useRef<MapViewType | null>(null);
  const [mapMode, setMapMode] = useState<MobileMapLayerMode>(defaultMapMode);

  const validMarkers = useMemo(
    () => markers.filter((m) => isValidCoordinate(m.latitude, m.longitude)),
    [markers]
  );

  const initialRegion = useMemo(() => {
    const allPts: LatLngPoint[] = [
      ...validMarkers.map((m) => ({ latitude: m.latitude, longitude: m.longitude })),
      ...routePoints,
    ];
    if (radiusCircle && isValidCoordinate(radiusCircle.center.latitude, radiusCircle.center.longitude)) {
      allPts.push(radiusCircle.center);
    }
    return computeMapRegion(allPts, fallbackCenter);
  }, [validMarkers, routePoints, radiusCircle, fallbackCenter]);

  const fitBounds = () => {
    const pts: LatLngPoint[] = [
      ...validMarkers.map((m) => ({ latitude: m.latitude, longitude: m.longitude })),
      ...routePoints,
    ];
    if (pts.length === 0 || !mapRef.current) return;
    if (pts.length === 1) {
      mapRef.current.animateToRegion(computeMapRegion(pts, fallbackCenter), 350);
      return;
    }
    mapRef.current.fitToCoordinates(pts, {
      edgePadding: { top: 48, right: 48, bottom: 48, left: 48 },
      animated: true,
    });
  };

  const legendRoles = useMemo(() => {
    const seen = new Set<MapPinRole>();
    for (const m of validMarkers) seen.add(m.role);
    return Array.from(seen);
  }, [validMarkers]);

  if (Platform.OS === 'web' || !MapView) {
    return (
      <View style={[styles.webBox, { minHeight: height, backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
        <View style={styles.webHeader}>
          <Ionicons name="map-outline" size={18} color={theme.primary} />
          <Text style={[styles.webTitle, { color: theme.primary }]}>Interactive Map (Android / iOS)</Text>
        </View>
        {validMarkers.length === 0 ? (
          <Text style={[styles.webMeta, { color: theme.textSecondary }]}>No map pins available yet.</Text>
        ) : (
          validMarkers.map((m) => (
            <TouchableOpacity
              key={m.id}
              style={styles.webRow}
              disabled={!m.onPress}
              onPress={m.onPress}
              activeOpacity={0.75}
            >
              <Text style={[styles.webPinRole, { color: theme.text }]}>{PIN_META[m.role]?.label || m.role}</Text>
              <Text style={[styles.webMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                {m.title}{m.subtitle ? ` · ${m.subtitle}` : ''}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </View>
    );
  }

  const activeTileUrl =
    mapMode === 'satellite' ? CONFIGURED_SATELLITE_TILE_URL : CONFIGURED_TILE_URL;
  const nativeMapType = mapMode === 'satellite' ? 'hybrid' : 'standard';

  return (
    <View style={[styles.container, { height, borderColor: theme.border, backgroundColor: theme.surfaceAlt }]}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        mapType={nativeMapType}
        customMapStyle={mapMode === 'standard' && theme.isDark ? DARK_MAP_STYLE : undefined}
        scrollEnabled={interactive}
        zoomEnabled={interactive}
        rotateEnabled={false}
        pitchEnabled={false}
        onPress={
          onMapPress
            ? (e) => {
                const { latitude, longitude } = e.nativeEvent.coordinate;
                if (isValidCoordinate(latitude, longitude)) {
                  onMapPress({ latitude, longitude });
                }
              }
            : undefined
        }
      >
        {activeTileUrl ? (
          <UrlTile urlTemplate={activeTileUrl} maximumZ={19} flipY={false} />
        ) : null}

        {radiusCircle && isValidCoordinate(radiusCircle.center.latitude, radiusCircle.center.longitude) ? (
          <Circle
            center={radiusCircle.center}
            radius={Math.max(200, radiusCircle.radiusKm * 1000)}
            fillColor={theme.isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(7, 92, 59, 0.10)'}
            strokeColor={theme.isDark ? 'rgba(16, 185, 129, 0.65)' : 'rgba(7, 92, 59, 0.55)'}
            strokeWidth={1.5}
          />
        ) : null}

        {routePoints.length >= 2 ? (
          <Polyline
            coordinates={routePoints}
            strokeColor={theme.primary}
            strokeWidth={4}
          />
        ) : null}

        {validMarkers.map((m) => {
          const meta = PIN_META[m.role] ?? PIN_META.USER;
          const pinBg = m.role === 'DRIVER' ? theme.primary : meta.color;
          const hasHeading = typeof m.heading === 'number' && Number.isFinite(m.heading);
          return (
            <Marker
              key={m.id}
              coordinate={{ latitude: m.latitude, longitude: m.longitude }}
              title={m.title}
              description={m.subtitle}
              rotation={hasHeading ? m.heading! : undefined}
              flat={hasHeading}
              onPress={m.onPress}
              tracksViewChanges={false}
            >
              <View style={[styles.markerBubble, { backgroundColor: pinBg }]}>
                <Ionicons name={meta.icon} size={14} color="#fff" />
              </View>
            </Marker>
          );
        })}
      </MapView>

      {legendRoles.length > 0 && (
        <View style={[styles.legendBar, { backgroundColor: theme.surface + 'EA', borderColor: theme.border }]}>
          {legendRoles.map((role) => {
            const meta = PIN_META[role] ?? PIN_META.USER;
            const dotColor = role === 'DRIVER' ? theme.primary : meta.color;
            return (
              <View key={role} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: dotColor }]} />
                <Text style={[styles.legendText, { color: theme.textSecondary }]}>{meta.label}</Text>
              </View>
            );
          })}
        </View>
      )}

      {showMapTypeToggle && (
        <View
          style={[
            styles.layerSwitch,
            { backgroundColor: theme.surface + 'F2', borderColor: theme.border },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.layerBtn,
              mapMode === 'standard' && { backgroundColor: theme.primary },
            ]}
            onPress={() => setMapMode('standard')}
            accessibilityRole="button"
            accessibilityLabel="Street map view"
            accessibilityState={{ selected: mapMode === 'standard' }}
          >
            <Ionicons
              name="map-outline"
              size={12}
              color={mapMode === 'standard' ? theme.primaryOnDarkText : theme.textSecondary}
            />
            <Text
              style={[
                styles.layerBtnText,
                { color: mapMode === 'standard' ? theme.primaryOnDarkText : theme.textSecondary },
              ]}
            >
              Street
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.layerBtn,
              mapMode === 'satellite' && { backgroundColor: theme.primary },
            ]}
            onPress={() => setMapMode('satellite')}
            accessibilityRole="button"
            accessibilityLabel="Satellite map view"
            accessibilityState={{ selected: mapMode === 'satellite' }}
          >
            <Ionicons
              name="planet-outline"
              size={12}
              color={mapMode === 'satellite' ? theme.primaryOnDarkText : theme.textSecondary}
            />
            <Text
              style={[
                styles.layerBtnText,
                { color: mapMode === 'satellite' ? theme.primaryOnDarkText : theme.textSecondary },
              ]}
            >
              Satellite
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {validMarkers.length > 0 && (
        <TouchableOpacity
          style={[styles.recenterBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={fitBounds}
          accessibilityLabel="Fit map markers"
        >
          <Ionicons name="scan-outline" size={16} color={theme.primary} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: Radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceAlt,
  },
  markerBubble: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 4,
  },
  recenterBtn: {
    position: 'absolute',
    right: Spacing.sm,
    bottom: Spacing.sm,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  layerSwitch: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: Radius.full,
    borderWidth: 1,
    elevation: 4,
    zIndex: 5,
    gap: 2,
  },
  layerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  layerBtnText: {
    fontSize: 10,
    fontWeight: '800',
  },
  legendBar: {
    position: 'absolute',
    left: Spacing.sm,
    bottom: Spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10, fontWeight: '700' },
  webBox: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceAlt,
    padding: Spacing.md,
    justifyContent: 'center',
    gap: 6,
  },
  webHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  webTitle: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  webRow: { flexDirection: 'row', gap: Spacing.xs, alignItems: 'center' },
  webPinRole: { fontSize: FontSize.xs, fontWeight: '800', color: Colors.text, width: 64 },
  webMeta: { fontSize: FontSize.xs, color: Colors.textSecondary, flex: 1 },
});

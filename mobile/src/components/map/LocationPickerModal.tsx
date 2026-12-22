import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { PlaceSearchResponse, PlaceSearchResult, ReverseGeocodeResponse } from '../../types';
import { isValidCoordinate, LatLngPoint } from '../../utils/location';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import { locationApi } from '../../services/locationApi';
import { Button } from '../ui';
import { Colors, FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';
import { LocationMap } from './LocationMap';

export interface LocationSelection {
  latitude: number;
  longitude: number;
  label?: string;
}

export interface LocationPickerModalProps {
  visible: boolean;
  title?: string;
  initialCoords?: LatLngPoint | null;
  onClose: () => void;
  onSelect: (selection: LocationSelection) => void;
}

export function LocationPickerModal({
  visible,
  title = 'Select Location on Map',
  initialCoords = null,
  onClose,
  onSelect,
}: LocationPickerModalProps) {
  const theme = useThemeColors();
  const [selected, setSelected] = useState<LatLngPoint | null>(
    initialCoords && isValidCoordinate(initialCoords.latitude, initialCoords.longitude)
      ? initialCoords
      : { latitude: 9.032, longitude: 38.746 }
  );
  const [label, setLabel] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolvingLabel, setResolvingLabel] = useState(false);
  const reverseReqRef = useRef(0);

  const resolveReadableLabel = async (lat: number, lng: number, defaultLabel: string) => {
    const reqId = ++reverseReqRef.current;
    setResolvingLabel(true);
    setLabel(defaultLabel);
    try {
      const geo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
      if (reqId !== reverseReqRef.current) return;
      if (geo && geo.length > 0) {
        const g = geo[0];
        const resolved = [g.name || g.street, g.district || g.subregion, g.city || g.region]
          .filter(Boolean)
          .slice(0, 2)
          .join(', ');
        if (resolved) {
          setLabel(resolved);
          return;
        }
      }
      const res = await locationApi.reverseGeocode(lat, lng).catch(() => null);
      if (reqId !== reverseReqRef.current) return;
      const payload = unwrapResponse<ReverseGeocodeResponse>(res);
      if (payload?.label) {
        setLabel(payload.label);
      }
    } finally {
      if (reqId === reverseReqRef.current) {
        setResolvingLabel(false);
      }
    }
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      locationApi
        .searchPlaces(trimmed, 5)
        .then((res) => {
          if (!active) return;
          const payload = unwrapResponse<PlaceSearchResponse>(res);
          setResults(payload?.results ?? []);
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const handleQueryChange = (text: string) => {
    setQuery(text);
    if (text.trim().length < 2) {
      setResults([]);
    }
  };

  const useGps = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Allow location access to detect your GPS coordinates.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setSelected({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      void resolveReadableLabel(pos.coords.latitude, pos.coords.longitude, 'Current GPS Position');
    } catch (e: unknown) {
      Alert.alert('GPS failed', getErrorMessage(e, 'Could not detect GPS location.'));
    } finally {
      setLocating(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.topBar}>
          <Text style={styles.title}>{title}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={20} color={Colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.controls}>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={Colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search Ethiopian city, market, area…"
              placeholderTextColor={Colors.textMuted}
              value={query}
              onChangeText={handleQueryChange}
            />
            {searching ? <ActivityIndicator size="small" color={Colors.primary} /> : null}
          </View>

          <Button
            title={locating ? 'Detecting GPS…' : 'Use Current GPS'}
            variant="secondary"
            loading={locating}
            onPress={useGps}
          />

          {results.length > 0 && (
            <FlatList
              data={results}
              keyExtractor={(item) => item.id}
              style={styles.resultsList}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.resultRow}
                  onPress={() => {
                    setSelected({ latitude: item.latitude, longitude: item.longitude });
                    setLabel(item.label);
                    setResults([]);
                    setQuery(item.label);
                  }}
                >
                  <Ionicons name="location-outline" size={16} color={Colors.primary} />
                  <View style={{ flex: 1, marginLeft: Spacing.sm }}>
                    <Text style={styles.resultTitle}>{item.label}</Text>
                    {item.region ? <Text style={styles.resultSub}>{item.region}</Text> : null}
                  </View>
                </TouchableOpacity>
              )}
            />
          )}
        </View>

        <View style={styles.mapWrap}>
          <LocationMap
            height={320}
            markers={
              selected
                ? [
                    {
                      id: 'picked',
                      latitude: selected.latitude,
                      longitude: selected.longitude,
                      title: label || 'Selected Location',
                      role: 'DROPOFF',
                    },
                  ]
                : []
            }
            onMapPress={(coords) => {
              setSelected(coords);
              void resolveReadableLabel(coords.latitude, coords.longitude, 'Selected Pin Location');
            }}
          />
          <Text style={[styles.hint, { color: theme.textMuted }]}>
            {resolvingLabel
              ? 'Resolving place name…'
              : label
              ? `Selected: ${label}`
              : 'Tap anywhere on the map or search an Ethiopian city/area'}
          </Text>
        </View>

        <View style={styles.footer}>
          <Button
            title="Confirm Location"
            onPress={() => {
              if (!selected || !isValidCoordinate(selected.latitude, selected.longitude)) {
                Alert.alert('Select a location', 'Tap the map, search a place, or use GPS.');
                return;
              }
              onSelect({
                latitude: selected.latitude,
                longitude: selected.longitude,
                label: label || undefined,
              });
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, paddingTop: 48 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  title: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: FontSize.sm, color: Colors.text },
  resultsList: {
    maxHeight: 160,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  resultTitle: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  resultSub: { fontSize: FontSize.xs, color: Colors.textMuted },
  mapWrap: { flex: 1, padding: Spacing.lg },
  hint: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: Spacing.sm, textAlign: 'center' },
  footer: { padding: Spacing.lg, paddingBottom: Spacing.xl },
});

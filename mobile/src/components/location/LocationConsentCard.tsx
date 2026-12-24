import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../../contexts/ToastContext';
import { locationApi } from '../../services/locationApi';
import { getErrorMessage, unwrapResponse } from '../../utils/format';
import {
  FreshnessState,
  LatestUserLocation,
  RegisteredLocationsPayload,
} from '../../types';
import { LocationStatusBadge } from '../map/LocationStatusBadge';
import { Button, Card, Divider, Row } from '../ui';
import { FontSize, Radius, Spacing, useThemeColors } from '../../constants/theme';

export interface LocationConsentCardProps {
  source?: string;
  onUpdated?: () => void;
}

export function LocationConsentCard({
  source = 'ACCOUNT_SETTINGS',
  onUpdated,
}: LocationConsentCardProps) {
  const theme = useThemeColors();
  const { showToast } = useToast();

  const [statePayload, setStatePayload] = useState<RegisteredLocationsPayload | null>(null);
  const [latestLocation, setLatestLocation] = useState<LatestUserLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, latestRes] = await Promise.allSettled([
        locationApi.getMyLocationState(),
        locationApi.getMyLatestLocation(),
      ]);

      let nextLatest: LatestUserLocation | null = null;
      if (meRes.status === 'fulfilled') {
        const me = unwrapResponse<RegisteredLocationsPayload>(meRes.value);
        setStatePayload(me ?? null);
        nextLatest = me?.latestLocation ?? null;
      }
      if (latestRes.status === 'fulfilled') {
        const latestWrap = unwrapResponse<{ latestLocation?: LatestUserLocation | null }>(
          latestRes.value
        );
        if (latestWrap?.latestLocation !== undefined) {
          nextLatest = latestWrap.latestLocation;
        }
      }
      setLatestLocation(nextLatest);
    } catch {
      // Leave card interactive even when network is offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleUpdateGps = async () => {
    setUpdating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(
          'Location Permission Required',
          'Enable location access in device settings to capture your current GPS position.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Open Settings',
              onPress: () => {
                void Linking.openSettings();
              },
            },
          ]
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      await locationApi.updateLocation({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? undefined,
        altitude: pos.coords.altitude ?? undefined,
        heading: pos.coords.heading ?? undefined,
        speed: pos.coords.speed ?? undefined,
        recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
        source,
      });

      await loadState();
      onUpdated?.();
      showToast('GPS position updated with active consent.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to update GPS position.'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const confirmRevoke = () => {
    Alert.alert(
      'Revoke Location History?',
      'This pauses live GPS sharing and marks your previously recorded coordinates as revoked. You can grant consent again at any time.',
      [
        { text: 'Keep Active', style: 'cancel' },
        {
          text: 'Revoke & Clear',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setRevoking(true);
              try {
                const res = await locationApi.revokeConsent();
                const d = unwrapResponse<{ revokedRecordsCount?: number }>(res);
                const count = Number(d?.revokedRecordsCount ?? 0);
                await loadState();
                onUpdated?.();
                showToast(
                  count > 0
                    ? `Location consent revoked (${count} record${count === 1 ? '' : 's'} cleared).`
                    : 'Location sharing paused and consent revoked.',
                  'info'
                );
              } catch (err) {
                showToast(getErrorMessage(err, 'Failed to revoke location consent.'), 'error');
              } finally {
                setRevoking(false);
              }
            })();
          },
        },
      ]
    );
  };

  const consentGranted =
    statePayload?.registered?.worker?.locationConsentGranted ??
    latestLocation?.isSharing ??
    Boolean(latestLocation?.latitude != null && latestLocation?.longitude != null);

  const freshness: FreshnessState =
    latestLocation?.freshnessStatus ??
    (consentGranted === false && !latestLocation ? 'REVOKED' : latestLocation ? 'STALE' : 'UNAVAILABLE');

  const coordsText =
    latestLocation &&
    typeof latestLocation.latitude === 'number' &&
    typeof latestLocation.longitude === 'number'
      ? `${latestLocation.latitude.toFixed(4)}, ${latestLocation.longitude.toFixed(4)}`
      : 'No active GPS coordinate stored';

  const registeredLabel =
    statePayload?.registered?.buyer?.preferredDeliveryAddress ||
    statePayload?.registered?.farmer?.farmName ||
    statePayload?.registered?.farmer?.region ||
    null;

  return (
    <Card style={{ marginTop: Spacing.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Row style={{ gap: Spacing.xs }}>
          <Ionicons name="navigate-circle-outline" size={20} color={theme.primary} />
          <Text style={[styles.title, { color: theme.text }]}>Location &amp; Privacy Control</Text>
        </Row>
        <Text style={[styles.statusTag, { color: consentGranted ? theme.success : theme.textMuted }]}>
          {loading ? 'Syncing…' : consentGranted ? 'Consent Active' : 'Sharing Paused'}
        </Text>
      </Row>

      <Divider />

      <LocationStatusBadge
        freshness={freshness}
        accuracyMeters={latestLocation?.accuracy ?? null}
        recordedAt={latestLocation?.recordedAt || latestLocation?.capturedAt || null}
      />

      <View style={[styles.coordBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
        <Text style={[styles.coordLabel, { color: theme.textMuted }]}>Latest Stored Coordinate</Text>
        <Text style={[styles.coordValue, { color: theme.text }]}>{coordsText}</Text>
        {registeredLabel ? (
          <Text style={[styles.registeredSub, { color: theme.textSecondary }]}>
            Registered anchor: {registeredLabel}
          </Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Button
          title="Update GPS Position"
          icon="locate-outline"
          loading={updating}
          disabled={revoking}
          onPress={() => void handleUpdateGps()}
        />
        <Button
          title="Revoke Location History"
          variant="outline"
          icon="eye-off-outline"
          loading={revoking}
          disabled={updating}
          onPress={confirmRevoke}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: FontSize.md, fontWeight: '800' },
  statusTag: { fontSize: FontSize.xs, fontWeight: '700' },
  coordBox: {
    marginTop: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    gap: 3,
  },
  coordLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  coordValue: { fontSize: FontSize.sm, fontWeight: '700' },
  registeredSub: { fontSize: FontSize.xs, marginTop: 2 },
  actions: {
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
});

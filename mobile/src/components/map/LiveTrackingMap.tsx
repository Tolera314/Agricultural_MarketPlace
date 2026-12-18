import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DeliveryTrackingSnapshot, TrackingCoordinate } from '../../types';
import { extractDistanceKm, geoJsonToMapCoordinates, isValidCoordinate } from '../../utils/location';
import { unwrapResponse } from '../../utils/format';
import { locationApi } from '../../services/locationApi';
import {
  joinTrackingRoom,
  leaveTrackingRoom,
  SocketConnectionState,
  subscribeTrackingEvents,
} from '../../services/socketClient';
import { Card, Divider, StatusBadge } from '../ui';
import { Colors, FontSize, Radius, Spacing } from '../../constants/theme';
import { LocationMap, MapMarkerItem } from './LocationMap';
import { LocationStatusBadge } from './LocationStatusBadge';

export interface LiveTrackingMapProps {
  deliveryId?: string | null;
  orderId?: string | null;
  initialSnapshot?: DeliveryTrackingSnapshot | null;
  height?: number;
}

export function LiveTrackingMap({
  deliveryId,
  orderId,
  initialSnapshot = null,
  height = 250,
}: LiveTrackingMapProps) {
  const [remoteSnapshot, setRemoteSnapshot] = useState<DeliveryTrackingSnapshot | null>(null);
  const [liveWorker, setLiveWorker] = useState<TrackingCoordinate | null>(null);
  const [socketState, setSocketState] = useState<SocketConnectionState>('disconnected');

  const snapshot = remoteSnapshot ?? initialSnapshot;

  // Fetch authoritative `/api/deliveries/:deliveryId/tracking` snapshot when deliveryId exists.
  useEffect(() => {
    if (!deliveryId) return;
    let active = true;

    locationApi
      .getDeliveryTracking(deliveryId)
      .then((res) => {
        if (!active) return;
        const data = unwrapResponse<DeliveryTrackingSnapshot>(res);
        if (data) {
          setRemoteSnapshot(data);
          setLiveWorker(data.workerLocation ?? null);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [deliveryId]);

  // Join Socket.IO private tracking room for real-time coordinate updates.
  useEffect(() => {
    const target = deliveryId ? { deliveryId } : orderId ? { orderId } : null;
    if (!target) return;

    let active = true;
    const unsubscribe = subscribeTrackingEvents({
      onConnectionChange: (s) => {
        if (active) setSocketState(s);
      },
      onSnapshot: (ev) => {
        if (!active) return;
        if (ev.currentLocation) {
          setLiveWorker(ev.currentLocation);
        }
        if (ev.status || ev.trackingActive !== undefined) {
          setRemoteSnapshot((prev) => {
            const base = prev ?? initialSnapshot;
            return base
              ? {
                  ...base,
                  deliveryStatus: ev.status ?? base.deliveryStatus,
                  trackingActive: ev.trackingActive ?? base.trackingActive,
                }
              : base;
          });
        }
      },
      onLocation: (ev) => {
        if (!active) return;
        setLiveWorker({
          latitude: ev.latitude,
          longitude: ev.longitude,
          accuracy: ev.accuracy ?? null,
          heading: ev.heading ?? null,
          recordedAt: ev.recordedAt,
          freshnessStatus: ev.freshnessStatus ?? 'LIVE',
        });
      },
      onStatus: (ev) => {
        if (!active) return;
        setRemoteSnapshot((prev) => {
          const base = prev ?? initialSnapshot;
          return base
            ? {
                ...base,
                deliveryStatus: ev.status ?? base.deliveryStatus,
                trackingActive: ev.trackingActive ?? base.trackingActive,
              }
            : base;
        });
      },
      onStopped: () => {
        if (!active) return;
        setRemoteSnapshot((prev) => {
          const base = prev ?? initialSnapshot;
          return base
            ? {
                ...base,
                trackingActive: false,
                trackingStopped: true,
              }
            : base;
        });
        setLiveWorker(null);
      },
    });

    void joinTrackingRoom(target).then((ack) => {
      if (!active) return;
      if (ack.ok && ack.currentLocation) {
        setLiveWorker(ack.currentLocation);
      }
    });

    return () => {
      active = false;
      unsubscribe();
      leaveTrackingRoom(target);
    };
  }, [deliveryId, orderId, initialSnapshot]);

  const effectiveWorker = liveWorker ?? snapshot?.workerLocation ?? null;

  const markers = useMemo<MapMarkerItem[]>(() => {
    const out: MapMarkerItem[] = [];
    if (snapshot?.pickup && isValidCoordinate(snapshot.pickup.latitude, snapshot.pickup.longitude)) {
      out.push({
        id: 'pickup',
        latitude: snapshot.pickup.latitude,
        longitude: snapshot.pickup.longitude,
        title: 'Farm Pickup',
        subtitle: snapshot.pickup.address || snapshot.pickupAddress || undefined,
        role: 'PICKUP',
      });
    }
    if (snapshot?.dropoff && isValidCoordinate(snapshot.dropoff.latitude, snapshot.dropoff.longitude)) {
      out.push({
        id: 'dropoff',
        latitude: snapshot.dropoff.latitude,
        longitude: snapshot.dropoff.longitude,
        title: 'Delivery Destination',
        subtitle: snapshot.dropoff.address || snapshot.destinationAddress || undefined,
        role: 'DROPOFF',
      });
    }
    if (
      effectiveWorker &&
      snapshot?.trackingActive !== false &&
      isValidCoordinate(effectiveWorker.latitude, effectiveWorker.longitude)
    ) {
      out.push({
        id: 'driver',
        latitude: effectiveWorker.latitude,
        longitude: effectiveWorker.longitude,
        title: snapshot?.courier?.name || 'Delivery Driver',
        subtitle: snapshot?.courier?.vehicleType || 'Live position',
        role: 'DRIVER',
        heading: effectiveWorker.heading,
      });
    }
    return out;
  }, [snapshot, effectiveWorker]);

  const routePoints = useMemo(() => {
    const geo = geoJsonToMapCoordinates(snapshot?.route?.geometry);
    if (geo.length >= 2) return geo;
    const pts: { latitude: number; longitude: number }[] = [];
    if (effectiveWorker && isValidCoordinate(effectiveWorker.latitude, effectiveWorker.longitude)) {
      pts.push({ latitude: effectiveWorker.latitude, longitude: effectiveWorker.longitude });
    } else if (snapshot?.pickup && isValidCoordinate(snapshot.pickup.latitude, snapshot.pickup.longitude)) {
      pts.push({ latitude: snapshot.pickup.latitude, longitude: snapshot.pickup.longitude });
    }
    if (snapshot?.dropoff && isValidCoordinate(snapshot.dropoff.latitude, snapshot.dropoff.longitude)) {
      pts.push({ latitude: snapshot.dropoff.latitude, longitude: snapshot.dropoff.longitude });
    }
    return pts;
  }, [snapshot, effectiveWorker]);

  const straightKm =
    extractDistanceKm(snapshot?.distances?.workerToCustomer) ??
    extractDistanceKm(snapshot?.distances?.farmerToCustomer);
  const roadKm = snapshot?.route?.roadDistanceKm ?? snapshot?.route?.distanceKm ?? null;
  const etaMins = snapshot?.route?.estimatedDurationMinutes ?? null;
  const etaAvailable = Boolean(snapshot?.route?.etaAvailable && etaMins != null);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Live Delivery Map</Text>
          <Text style={styles.sub}>
            Socket: {socketState}
            {snapshot?.trackingStopped ? ' · Tracking ended' : ''}
          </Text>
        </View>
        {snapshot?.deliveryStatus || snapshot?.orderStatus ? (
          <StatusBadge status={snapshot.deliveryStatus || snapshot.orderStatus || 'ASSIGNED'} />
        ) : null}
      </View>

      <View style={{ marginVertical: Spacing.sm }}>
        <LocationStatusBadge
          freshness={
            snapshot?.trackingStopped
              ? 'REVOKED'
              : effectiveWorker?.freshnessStatus ?? (socketState === 'connected' ? 'UNAVAILABLE' : 'OFFLINE')
          }
          accuracyMeters={effectiveWorker?.accuracy}
          recordedAt={effectiveWorker?.recordedAt}
        />
      </View>

      <LocationMap markers={markers} routePoints={routePoints} height={height} />

      <Divider />

      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Ionicons name="time-outline" size={16} color={Colors.primary} />
          <View style={{ marginLeft: Spacing.xs }}>
            <Text style={styles.metricLabel}>Road ETA</Text>
            <Text style={styles.metricValue}>
              {etaAvailable
                ? `${Math.round(etaMins!)} min${roadKm != null ? ` (${roadKm.toFixed(1)} km road)` : ''}`
                : 'ETA unavailable'}
            </Text>
          </View>
        </View>
        <View style={styles.metricBox}>
          <Ionicons name="navigate-outline" size={16} color={Colors.textSecondary} />
          <View style={{ marginLeft: Spacing.xs }}>
            <Text style={styles.metricLabel}>Direct Distance</Text>
            <Text style={styles.metricValue}>
              {straightKm != null ? `${straightKm.toFixed(1)} km straight-line` : 'Pending coordinates'}
            </Text>
          </View>
        </View>
      </View>

      {snapshot?.courier ? (
        <View style={styles.courierBar}>
          <Ionicons name="bicycle-outline" size={16} color={Colors.primary} />
          <Text style={styles.courierText} numberOfLines={1}>
            {snapshot.courier.name}
            {snapshot.courier.vehicleType ? ` · ${snapshot.courier.vehicleType}` : ''}
            {snapshot.courier.vehiclePlate ? ` (${snapshot.courier.vehiclePlate})` : ''}
            {snapshot.courier.phone ? ` · ${snapshot.courier.phone}` : ''}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: Spacing.md, borderColor: Colors.primary + '33' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  metricsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    justifyContent: 'space-between',
  },
  metricBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceAlt,
    padding: Spacing.sm,
    borderRadius: Radius.md,
  },
  metricLabel: { fontSize: 10, fontWeight: '700', color: Colors.textMuted, textTransform: 'uppercase' },
  metricValue: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.text, marginTop: 2 },
  courierBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
    paddingTop: Spacing.xs,
  },
  courierText: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textSecondary, flex: 1 },
});

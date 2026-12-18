import { DistanceValue, RouteLineStringGeometry } from '../types';

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

export interface MapRegionRect {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface GpsFilterOptions {
  lastFix?: (LatLngPoint & { recordedAtMs: number }) | null;
  nowMs: number;
  accuracyMeters?: number | null;
  maxAccuracyMeters?: number;
  minMovementMeters?: number;
  minIntervalMs?: number;
}

const EARTH_RADIUS_M = 6_371_000;

export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return false;
  if (latitude === 0 && longitude === 0) return false;
  return true;
}

export function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Filter noisy or redundant GPS updates before emitting over Socket.IO / HTTP.
 * Returns accepted=true when there is no previous fix, or when BOTH min interval
 * has passed AND movement exceeds threshold (or 3x interval has elapsed as a heartbeat).
 */
export function shouldAcceptGpsFix(
  nextPoint: LatLngPoint,
  opts: GpsFilterOptions
): { accepted: boolean; reason?: 'INVALID_COORDS' | 'LOW_ACCURACY' | 'THROTTLED' } {
  if (!isValidCoordinate(nextPoint.latitude, nextPoint.longitude)) {
    return { accepted: false, reason: 'INVALID_COORDS' };
  }

  const maxAcc = opts.maxAccuracyMeters ?? 80;
  if (
    typeof opts.accuracyMeters === 'number' &&
    Number.isFinite(opts.accuracyMeters) &&
    opts.accuracyMeters > maxAcc
  ) {
    return { accepted: false, reason: 'LOW_ACCURACY' };
  }

  if (!opts.lastFix) {
    return { accepted: true };
  }

  const elapsedMs = opts.nowMs - opts.lastFix.recordedAtMs;
  const minInterval = opts.minIntervalMs ?? 5000;
  const minMove = opts.minMovementMeters ?? 10;

  if (elapsedMs < minInterval) {
    return { accepted: false, reason: 'THROTTLED' };
  }

  const movedMeters = haversineMeters(opts.lastFix, nextPoint);
  // Allow periodic freshness heartbeat at 3x interval even when stationary at traffic/pickup.
  if (movedMeters < minMove && elapsedMs < minInterval * 3) {
    return { accepted: false, reason: 'THROTTLED' };
  }

  return { accepted: true };
}

/** Extract distance in km whether backend returned a raw number or PostGIS StraightLineDistance object. */
export function extractDistanceKm(value?: DistanceValue): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && typeof value.distanceKm === 'number' && Number.isFinite(value.distanceKm)) {
    return value.distanceKm;
  }
  return null;
}

/** Convert GeoJSON [lng, lat] LineString coordinates to react-native-maps LatLng[]. */
export function geoJsonToMapCoordinates(geometry?: RouteLineStringGeometry | null): LatLngPoint[] {
  if (!geometry?.coordinates || !Array.isArray(geometry.coordinates)) return [];
  const points: LatLngPoint[] = [];
  for (const pair of geometry.coordinates) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const [lng, lat] = pair;
    if (isValidCoordinate(lat, lng)) {
      points.push({ latitude: lat, longitude: lng });
    }
  }
  return points;
}

/** Compute balanced bounding MapRegion around a set of points, defaulting to Addis Ababa. */
export function computeMapRegion(
  points: LatLngPoint[],
  fallbackCenter: LatLngPoint = { latitude: 9.032, longitude: 38.746 }
): MapRegionRect {
  const valid = points.filter((p) => isValidCoordinate(p.latitude, p.longitude));
  if (valid.length === 0) {
    return {
      latitude: fallbackCenter.latitude,
      longitude: fallbackCenter.longitude,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    };
  }
  if (valid.length === 1) {
    return {
      latitude: valid[0].latitude,
      longitude: valid[0].longitude,
      latitudeDelta: 0.035,
      longitudeDelta: 0.035,
    };
  }

  let minLat = valid[0].latitude;
  let maxLat = valid[0].latitude;
  let minLng = valid[0].longitude;
  let maxLng = valid[0].longitude;

  for (const p of valid) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }

  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.025, (maxLat - minLat) * 1.45),
    longitudeDelta: Math.max(0.025, (maxLng - minLng) * 1.45),
  };
}

export function formatFreshnessLabel(iso?: string | null): string {
  if (!iso) return 'Unknown time';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Unknown time';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return `${hrs}h ago`;
}

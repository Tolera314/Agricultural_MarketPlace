import { ROUTING_CONFIG, getLocationConfig } from '../config/location.js';
import { cacheService } from '../config/redis.js';
import {
  assertValidCoordinatePair,
  geospatialService,
  type Coordinates,
} from './geospatial.service.js';

export interface RouteLineStringGeometry {
  type: 'LineString';
  coordinates: Array<[number, number]>;
}

export interface RouteCalculationResult {
  available: boolean;
  etaAvailable: boolean;
  provider: 'osrm' | 'openrouteservice' | 'none';
  roadDistanceKm: number | null;
  roadDistanceMeters: number | null;
  estimatedDurationMinutes: number | null;
  estimatedDurationSeconds: number | null;
  straightLineDistanceKm: number;
  geometry: RouteLineStringGeometry;
  isStraightLineFallbackGeometry: boolean;
  cached: boolean;
  unavailableReason: string | null;
}

export interface IRoutingProvider {
  readonly name: 'osrm' | 'openrouteservice';
  calculateRoute(waypoints: Coordinates[]): Promise<{
    distanceMeters: number;
    durationSeconds: number;
    geometry: RouteLineStringGeometry;
  }>;
}

export function resolveOsrmEndpoint(baseUrl: string, coordPath: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '');
  if (normalized.includes('/route/v1/')) {
    return `${normalized}/${coordPath}?overview=full&geometries=geojson`;
  }
  return `${normalized}/route/v1/driving/${coordPath}?overview=full&geometries=geojson`;
}

export function resolveOrsEndpoint(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '');
  if (/\/geojson$/i.test(normalized)) {
    return normalized;
  }
  if (/\/driving-car$/i.test(normalized)) {
    return `${normalized}/geojson`;
  }
  if (/\/(?:v2\/)?directions$/i.test(normalized)) {
    return `${normalized}/driving-car/geojson`;
  }
  return `${normalized}/v2/directions/driving-car/geojson`;
}

class OsrmRoutingProvider implements IRoutingProvider {
  public readonly name = 'osrm' as const;

  public async calculateRoute(waypoints: Coordinates[]) {
    const baseUrl = ROUTING_CONFIG.apiUrl;
    if (!baseUrl) {
      throw new Error('ROUTING_PROVIDER_UNCONFIGURED');
    }

    const coordPath = waypoints.map((p) => `${p.longitude},${p.latitude}`).join(';');
    const endpoint = resolveOsrmEndpoint(baseUrl, coordPath);

    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(ROUTING_CONFIG.timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`OSRM_HTTP_${res.status}`);
    }

    const body = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { type?: string; coordinates?: Array<[number, number]> };
      }>;
    };

    const route = body.routes?.[0];
    if (!route || body.code !== 'Ok' || !route.geometry?.coordinates?.length) {
      throw new Error(`OSRM_INVALID_RESPONSE_${body.code || 'EMPTY'}`);
    }

    return {
      distanceMeters: Number(route.distance ?? 0),
      durationSeconds: Number(route.duration ?? 0),
      geometry: {
        type: 'LineString' as const,
        coordinates: route.geometry.coordinates,
      },
    };
  }
}

class OpenRouteServiceProvider implements IRoutingProvider {
  public readonly name = 'openrouteservice' as const;

  public async calculateRoute(waypoints: Coordinates[]) {
    const baseUrl = ROUTING_CONFIG.apiUrl;
    const apiKey = ROUTING_CONFIG.apiKey;
    if (!baseUrl || !apiKey) {
      throw new Error('ROUTING_PROVIDER_UNCONFIGURED');
    }

    const endpoint = resolveOrsEndpoint(baseUrl);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json, application/geo+json',
      },
      body: JSON.stringify({
        coordinates: waypoints.map((p) => [p.longitude, p.latitude]),
      }),
      signal: AbortSignal.timeout(ROUTING_CONFIG.timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`ORS_HTTP_${res.status}`);
    }

    const body = (await res.json()) as {
      features?: Array<{
        geometry?: { type?: string; coordinates?: Array<[number, number]> };
        properties?: { summary?: { distance?: number; duration?: number } };
      }>;
    };

    const feature = body.features?.[0];
    const summary = feature?.properties?.summary;
    const coords = feature?.geometry?.coordinates;
    if (!feature || !summary || !coords?.length) {
      throw new Error('ORS_INVALID_RESPONSE');
    }

    return {
      distanceMeters: Number(summary.distance ?? 0),
      durationSeconds: Number(summary.duration ?? 0),
      geometry: {
        type: 'LineString' as const,
        coordinates: coords,
      },
    };
  }
}

export class RoutingService {
  private osrm = new OsrmRoutingProvider();
  private ors = new OpenRouteServiceProvider();

  private selectProvider(): IRoutingProvider | null {
    const mode = ROUTING_CONFIG.provider;
    if (mode === 'none') return null;
    if (mode === 'openrouteservice') return this.ors;
    return this.osrm;
  }

  /**
   * Computes actual road distance, geometry, and ETA from configurable OSRM or OpenRouteService.
   * Never fabricates driving ETA when routing service is disabled, unconfigured, or unreachable.
   * Always separates straightLineDistanceKm from roadDistanceKm.
   */
  public async calculateRoute(
    origin: Coordinates,
    destination: Coordinates,
    waypoints: Coordinates[] = []
  ): Promise<RouteCalculationResult> {
    const validOrigin = assertValidCoordinatePair(origin.latitude, origin.longitude, 'origin');
    const validDest = assertValidCoordinatePair(destination.latitude, destination.longitude, 'destination');
    const validWaypoints = waypoints.map((w, idx) =>
      assertValidCoordinatePair(w.latitude, w.longitude, `waypoint_${idx}`)
    );

    const allPoints = [validOrigin, ...validWaypoints, validDest];

    // Calculate straight-line total across consecutive legs via PostGIS/Haversine
    let totalStraightKm = 0;
    for (let i = 0; i < allPoints.length - 1; i++) {
      const leg = await geospatialService.calculateStraightLineDistance(allPoints[i]!, allPoints[i + 1]!);
      totalStraightKm += leg.distanceKm;
    }
    const straightLineDistanceKm = Number(totalStraightKm.toFixed(2));

    const fallbackGeometry: RouteLineStringGeometry = {
      type: 'LineString',
      coordinates: allPoints.map((p) => [p.longitude, p.latitude]),
    };

    const providerMode = ROUTING_CONFIG.provider;
    const provider = this.selectProvider();
    if (!provider || !ROUTING_CONFIG.apiUrl || (providerMode === 'openrouteservice' && !ROUTING_CONFIG.apiKey)) {
      return {
        available: false,
        etaAvailable: false,
        provider: providerMode,
        roadDistanceKm: null,
        roadDistanceMeters: null,
        estimatedDurationMinutes: null,
        estimatedDurationSeconds: null,
        straightLineDistanceKm,
        geometry: fallbackGeometry,
        isStraightLineFallbackGeometry: true,
        cached: false,
        unavailableReason: providerMode === 'none' ? 'ROUTING_DISABLED' : 'ROUTING_PROVIDER_UNCONFIGURED',
      };
    }

    const cacheKey =
      `geo:route:${provider.name}:` +
      allPoints.map((p) => `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`).join('->');

    const cached = await cacheService.get<RouteCalculationResult>(cacheKey);
    if (cached && cached.available) {
      return { ...cached, cached: true };
    }

    try {
      const routed = await provider.calculateRoute(allPoints);
      const roadMeters = Math.round(routed.distanceMeters);
      const roadKm = Number((roadMeters / 1000).toFixed(2));
      const durSeconds = Math.round(routed.durationSeconds);
      const durMinutes = Math.max(1, Math.round(durSeconds / 60));

      const result: RouteCalculationResult = {
        available: true,
        etaAvailable: true,
        provider: provider.name,
        roadDistanceKm: roadKm,
        roadDistanceMeters: roadMeters,
        estimatedDurationMinutes: durMinutes,
        estimatedDurationSeconds: durSeconds,
        straightLineDistanceKm,
        geometry: routed.geometry,
        isStraightLineFallbackGeometry: false,
        cached: false,
        unavailableReason: null,
      };

      const cfg = getLocationConfig();
      await cacheService.set(cacheKey, result, cfg.routeCacheTtlSeconds);
      return result;
    } catch (err: any) {
      return {
        available: false,
        etaAvailable: false,
        provider: provider.name,
        roadDistanceKm: null,
        roadDistanceMeters: null,
        estimatedDurationMinutes: null,
        estimatedDurationSeconds: null,
        straightLineDistanceKm,
        geometry: fallbackGeometry,
        isStraightLineFallbackGeometry: true,
        cached: false,
        unavailableReason: err?.message || 'ROUTING_PROVIDER_UNREACHABLE',
      };
    }
  }
}

export const routingService = new RoutingService();
export default routingService;

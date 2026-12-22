import { ROUTING_CONFIG, getLocationConfig } from '../config/location.js';
import prisma from '../config/prisma.js';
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

export interface PlaceSearchResult {
  id: string;
  label: string;
  region: string | null;
  latitude: number;
  longitude: number;
  source: 'database' | 'osm' | 'openrouteservice';
}

export interface PlaceSearchResponse {
  query: string;
  results: PlaceSearchResult[];
  providerAvailable: boolean;
}

export interface ReverseGeocodeResult {
  latitude: number;
  longitude: number;
  label: string;
  streetAddress: string | null;
  subcity: string | null;
  city: string | null;
  region: string | null;
  source: 'database' | 'osm' | 'openrouteservice' | 'coordinates';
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

  /**
   * Resolves a human-readable town, market, neighborhood, or landmark name into validated coordinates.
   * Combines registered Ethiopian platform hubs/markets first, then queries OpenStreetMap Nominatim
   * or OpenRouteService Pelias so users never have to type latitude/longitude manually.
   */
  public async searchPlaces(rawQuery: string, limit = 5): Promise<PlaceSearchResponse> {
    const query = rawQuery.trim().slice(0, 120);
    if (query.length < 2) {
      return { query, results: [], providerAvailable: true };
    }

    const clampedLimit = Math.min(8, Math.max(1, Number(limit) || 5));
    const cfg = getLocationConfig();
    const countryCode = cfg.defaultCountryCode.toLowerCase();
    const cacheKey = `geo:place-search:${countryCode}:${query.toLowerCase()}:${clampedLimit}`;

    const cached = await cacheService.get<PlaceSearchResponse>(cacheKey);
    if (cached) {
      return cached;
    }

    const collected: PlaceSearchResult[] = [];
    const pushUnique = (item: PlaceSearchResult) => {
      try {
        const valid = assertValidCoordinatePair(item.latitude, item.longitude, 'geocode_result');
        const duplicate = collected.some(
          (existing) =>
            (existing.label.toLowerCase() === item.label.toLowerCase() &&
              Math.abs(existing.latitude - valid.latitude) < 0.02 &&
              Math.abs(existing.longitude - valid.longitude) < 0.02) ||
            (Math.abs(existing.latitude - valid.latitude) < 0.004 &&
              Math.abs(existing.longitude - valid.longitude) < 0.004)
        );
        if (!duplicate) {
          collected.push({
            ...item,
            latitude: Number(valid.latitude.toFixed(6)),
            longitude: Number(valid.longitude.toFixed(6)),
          });
        }
      } catch {
        // Ignore out-of-range coordinates from upstream providers
      }
    };

    // 1. Registered Ethiopian Cities & Markets (works reliably even offline)
    const [dbCities, dbMarkets] = await Promise.all([
      prisma.city.findMany({
        where: {
          isActive: true,
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { regionName: { contains: query, mode: 'insensitive' } },
          ],
        },
        orderBy: { name: 'asc' },
        take: clampedLimit,
        select: { id: true, name: true, regionName: true, latitude: true, longitude: true },
      }),
      prisma.market.findMany({
        where: {
          isActive: true,
          name: { contains: query, mode: 'insensitive' },
        },
        orderBy: { name: 'asc' },
        take: clampedLimit,
        select: {
          id: true,
          name: true,
          latitude: true,
          longitude: true,
          city: { select: { name: true, regionName: true } },
        },
      }),
    ]);

    for (const c of dbCities) {
      pushUnique({
        id: `city:${c.id}`,
        label: c.name,
        region: c.regionName || 'Ethiopia',
        latitude: c.latitude,
        longitude: c.longitude,
        source: 'database',
      });
    }

    for (const m of dbMarkets) {
      pushUnique({
        id: `market:${m.id}`,
        label: m.city?.name ? `${m.name}, ${m.city.name}` : m.name,
        region: m.city?.regionName || m.city?.name || 'Ethiopia',
        latitude: m.latitude,
        longitude: m.longitude,
        source: 'database',
      });
    }

    // 2. External geocoding lookup when additional candidates are helpful
    let providerAvailable = true;
    const geocodingMode = (process.env.GEOCODING_PROVIDER || 'nominatim').trim().toLowerCase();
    if (collected.length < clampedLimit && geocodingMode !== 'none') {
      try {
        if (ROUTING_CONFIG.provider === 'openrouteservice' && ROUTING_CONFIG.apiKey) {
          let orsOrigin = 'https://api.openrouteservice.org';
          if (ROUTING_CONFIG.apiUrl && ROUTING_CONFIG.apiUrl.startsWith('http')) {
            orsOrigin = new URL(ROUTING_CONFIG.apiUrl).origin;
          }
          const orsUrl =
            `${orsOrigin}/geocode/search?api_key=${encodeURIComponent(ROUTING_CONFIG.apiKey)}` +
            `&text=${encodeURIComponent(query)}&boundary.country=${countryCode.toUpperCase()}&size=${clampedLimit}`;
          const res = await fetch(orsUrl, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(3500),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              features?: Array<{
                properties?: { id?: string; label?: string; name?: string; region?: string; locality?: string };
                geometry?: { coordinates?: [number, number] };
              }>;
            };
            for (const f of payload.features || []) {
              const coords = f.geometry?.coordinates;
              const props = f.properties;
              if (!coords || coords.length < 2) continue;
              pushUnique({
                id: `ors:${props?.id || `${coords[1]},${coords[0]}`}`,
                label: props?.label || props?.name || query,
                region: props?.region || props?.locality || null,
                latitude: Number(coords[1]),
                longitude: Number(coords[0]),
                source: 'openrouteservice',
              });
              if (collected.length >= clampedLimit) break;
            }
          } else {
            providerAvailable = false;
          }
        }

        if (collected.length < clampedLimit) {
          const nominatimBase = (
            process.env.GEOCODING_API_URL || 'https://nominatim.openstreetmap.org/search'
          ).replace(/\/+$/, '');
          const nominatimUrl =
            `${nominatimBase}?format=jsonv2&q=${encodeURIComponent(query)}` +
            `&countrycodes=${encodeURIComponent(countryCode)}&limit=${clampedLimit}&addressdetails=1`;
          const res = await fetch(nominatimUrl, {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'AgriMarket-Platform/1.0',
            },
            signal: AbortSignal.timeout(3500),
          });
          if (res.ok) {
            const rows = (await res.json()) as Array<{
              place_id?: number | string;
              display_name?: string;
              lat?: string;
              lon?: string;
              address?: { state?: string; city?: string; town?: string; county?: string };
            }>;
            for (const r of rows) {
              const parts = (r.display_name || '').split(',').map((s) => s.trim()).filter(Boolean);
              const shortLabel = parts.slice(0, 2).join(', ') || r.display_name || query;
              const regionLabel =
                r.address?.state || r.address?.city || r.address?.county || parts.slice(2, 4).join(', ') || null;
              pushUnique({
                id: `osm:${r.place_id || `${r.lat},${r.lon}`}`,
                label: shortLabel,
                region: regionLabel,
                latitude: Number(r.lat),
                longitude: Number(r.lon),
                source: 'osm',
              });
              if (collected.length >= clampedLimit) break;
            }
            providerAvailable = true;
          } else if (collected.length === 0) {
            providerAvailable = false;
          }
        }
      } catch {
        providerAvailable = collected.length > 0;
      }
    }

    const result: PlaceSearchResponse = {
      query,
      results: collected.slice(0, clampedLimit),
      providerAvailable,
    };

    if (result.results.length > 0 || providerAvailable) {
      await cacheService.set(cacheKey, result, 600);
    }

    return result;
  }

  /**
   * Reverse-geocodes coordinates into a human-readable Ethiopian neighborhood, street, city, and region.
   * Resolves local platform hubs first, then external geocoder if configured/available, gracefully falling back.
   */
  public async reverseGeocode(rawLat: number, rawLng: number): Promise<ReverseGeocodeResult> {
    const valid = assertValidCoordinatePair(rawLat, rawLng, 'reverse_geocode');
    const cacheKey = `geo:reverse:${valid.latitude.toFixed(4)}:${valid.longitude.toFixed(4)}`;
    const cached = await cacheService.get<ReverseGeocodeResult>(cacheKey);
    if (cached) return cached;

    let nearestCity: { name: string; region: string | null; distKm: number } | null = null;
    try {
      const cities = await prisma.city.findMany({
        where: { isActive: true },
        select: { name: true, regionName: true, latitude: true, longitude: true },
        take: 40,
      });
      for (const c of cities) {
        if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) continue;
        const d = await geospatialService.calculateStraightLineDistance(valid, {
          latitude: c.latitude,
          longitude: c.longitude,
        });
        if (!nearestCity || d.distanceKm < nearestCity.distKm) {
          nearestCity = { name: c.name, region: c.regionName ?? null, distKm: d.distanceKm };
        }
      }
    } catch {
      // Non-blocking city fallback lookup
    }

    const nominatimReverseUrl = (
      process.env.REVERSE_GEOCODING_API_URL || 'https://nominatim.openstreetmap.org/reverse'
    ).replace(/\/+$/, '');

    try {
      const url = `${nominatimReverseUrl}?format=jsonv2&lat=${valid.latitude}&lon=${valid.longitude}&addressdetails=1`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'AgriMarket-Platform/1.0',
        },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const body = (await res.json()) as {
          display_name?: string;
          address?: {
            road?: string;
            neighbourhood?: string;
            suburb?: string;
            city_district?: string;
            district?: string;
            city?: string;
            town?: string;
            state?: string;
          };
        };
        const a = body.address || {};
        const streetAddress = a.road || a.neighbourhood || null;
        const subcity = a.suburb || a.city_district || a.district || null;
        const city = a.city || a.town || nearestCity?.name || null;
        const region = a.state || nearestCity?.region || null;
        const shortParts = [streetAddress, subcity, city].filter(Boolean);
        const label =
          shortParts.length > 0
            ? shortParts.join(', ')
            : (body.display_name || '').split(',').slice(0, 2).join(', ').trim() ||
              (city ? `${city}${region ? `, ${region}` : ''}` : 'Pinned Location');

        const result: ReverseGeocodeResult = {
          latitude: valid.latitude,
          longitude: valid.longitude,
          label,
          streetAddress,
          subcity,
          city,
          region,
          source: 'osm',
        };
        await cacheService.set(cacheKey, result, 1800);
        return result;
      }
    } catch {
      // Graceful fallback to local Ethiopian City proximity when external geocoding is offline
    }

    const fallbackLabel =
      nearestCity && nearestCity.distKm <= 60
        ? `Near ${nearestCity.name}${nearestCity.region ? `, ${nearestCity.region}` : ''}`
        : 'Selected Ethiopia Location';

    return {
      latitude: valid.latitude,
      longitude: valid.longitude,
      label: fallbackLabel,
      streetAddress: null,
      subcity: null,
      city: nearestCity && nearestCity.distKm <= 60 ? nearestCity.name : null,
      region: nearestCity && nearestCity.distKm <= 60 ? nearestCity.region : null,
      source: nearestCity && nearestCity.distKm <= 60 ? 'database' : 'coordinates',
    };
  }
}

export const routingService = new RoutingService();
export default routingService;

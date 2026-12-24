import { type Coordinates } from './geospatial.service.js';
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
export declare function resolveOsrmEndpoint(baseUrl: string, coordPath: string): string;
export declare function resolveOrsEndpoint(baseUrl: string): string;
export declare class RoutingService {
    private osrm;
    private ors;
    private selectProvider;
    /**
     * Computes actual road distance, geometry, and ETA from configurable OSRM or OpenRouteService.
     * Never fabricates driving ETA when routing service is disabled, unconfigured, or unreachable.
     * Always separates straightLineDistanceKm from roadDistanceKm.
     */
    calculateRoute(origin: Coordinates, destination: Coordinates, waypoints?: Coordinates[]): Promise<RouteCalculationResult>;
    /**
     * Resolves a human-readable town, market, neighborhood, or landmark name into validated coordinates.
     * Combines registered Ethiopian platform hubs/markets first, then queries OpenStreetMap Nominatim
     * or OpenRouteService Pelias so users never have to type latitude/longitude manually.
     */
    searchPlaces(rawQuery: string, limit?: number): Promise<PlaceSearchResponse>;
    /**
     * Reverse-geocodes coordinates into a human-readable Ethiopian neighborhood, street, city, and region.
     * Resolves local platform hubs first, then external geocoder if configured/available, gracefully falling back.
     */
    reverseGeocode(rawLat: number, rawLng: number): Promise<ReverseGeocodeResult>;
}
export declare const routingService: RoutingService;
export default routingService;
//# sourceMappingURL=routing.service.d.ts.map
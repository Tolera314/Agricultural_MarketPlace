export interface MobileCoords {
  latitude: number;
  longitude: number;
  accuracy?: number;
  timestamp: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedSessionCoords: MobileCoords | null = null;

export function getFreshCachedMobileCoords(): MobileCoords | null {
  if (cachedSessionCoords && Date.now() - cachedSessionCoords.timestamp <= CACHE_TTL_MS) {
    return cachedSessionCoords;
  }
  return null;
}

export function setCachedMobileCoords(coords: MobileCoords | null): void {
  cachedSessionCoords = coords;
}

export function resetMobileAutoLocationSession(): void {
  cachedSessionCoords = null;
}

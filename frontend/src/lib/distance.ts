/**
 * Formats an exact kilometer figure into an approximate privacy-preserving range between bounds
 * so product cards and public farmer listings communicate proximity without pinpointing exact farms.
 */
export function formatDistanceRangeKm(
  distanceKm?: number | null,
  explicitRange?: string | null
): string {
  if (explicitRange && /\d+\s*[–-]\s*\d+\s*km/i.test(explicitRange)) {
    return explicitRange;
  }
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return 'Regional supply';
  }
  if (distanceKm < 1) return '0–1 km';
  if (distanceKm < 2) return '1–2 km';
  if (distanceKm < 5) return '2–5 km';
  if (distanceKm < 10) return '5–10 km';
  if (distanceKm < 25) return '10–25 km';
  if (distanceKm < 50) return '25–50 km';
  if (distanceKm < 100) return '50–100 km';
  const bandStart = Math.floor(distanceKm / 50) * 50;
  return `${bandStart}–${bandStart + 50} km`;
}

export function formatProductLocationRange(options: {
  originCity?: string | null;
  distanceKm?: number | null;
  distanceRangeDisplay?: string | null;
}): string {
  const range = formatDistanceRangeKm(options.distanceKm, options.distanceRangeDisplay);
  const city = options.originCity?.trim();
  if (city) {
    return `${city} (${range})`;
  }
  return `${range} away`;
}

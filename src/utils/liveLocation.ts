import { LOCATION_DIRECTORY, type GeoPoint, type RideLifecycleStatus } from '../types/mobilink.ts';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two coordinates.
 */
export function haversineDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * Estimate urban travel ETA in minutes from distance and traffic level.
 */
export function estimateEtaMinutes(
  distanceKm: number,
  trafficLevel: 'light' | 'moderate' | 'heavy' = 'moderate'
): number {
  const km = Math.max(0, distanceKm);
  if (km < 0.08) return 0;
  const avgSpeedKmh = trafficLevel === 'heavy' ? 16 : trafficLevel === 'moderate' ? 24 : 32;
  return Math.max(1, Math.round((km / avgSpeedKmh) * 60));
}

export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function formatAccuracy(accuracy?: number): string {
  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy)) return 'Accuracy unknown';
  if (accuracy < 10) return `±${Math.round(accuracy)} m (High)`;
  if (accuracy <= 50) return `±${Math.round(accuracy)} m (Good)`;
  return `±${Math.round(accuracy)} m (Low)`;
}

export function formatRelativeAge(iso?: string, nowMs: number = Date.now()): string {
  if (!iso) return 'Not updated yet';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Not updated yet';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ago`;
}

export function getLocationErrorMessage(code?: number, fallback?: string): string {
  const lower = (fallback || '').toLowerCase();
  if (lower.includes('permissions policy') || lower.includes('permission policy')) {
    return 'Live location is blocked by this preview frame. Open the app in a new browser tab or allow location access in site settings.';
  }
  if (lower.includes('secure origin') || lower.includes('https')) {
    return 'Live location requires HTTPS (or localhost). Open the app over a secure link to use GPS.';
  }
  switch (code) {
    case 1:
      return 'Location permission denied. Allow location access in your browser settings and try again.';
    case 2:
      return 'Your device could not determine your current GPS position. Ensure location services are enabled.';
    case 3:
      return 'Location request timed out. Move to an area with a clearer GPS signal and try again.';
    default:
      return fallback || 'Unable to detect your live GPS location.';
  }
}

export function isActiveTrackingStatus(status: RideLifecycleStatus): boolean {
  return (
    status === 'ACCEPTED' ||
    status === 'CAPTAIN_ARRIVING' ||
    status === 'ARRIVED' ||
    status === 'IN_PROGRESS'
  );
}

/**
 * Look up coordinates ONLY for known landmark strings from LOCATION_DIRECTORY.
 * Never use this as a user's live GPS location.
 */
export function resolveDirectoryCoords(label: string): { lat: number; lng: number } | undefined {
  const clean = label.trim().toLowerCase();
  if (!clean) return undefined;
  const exact = LOCATION_DIRECTORY.find((l) => l.name.toLowerCase() === clean);
  if (exact) return { lat: exact.lat, lng: exact.lng };
  const partial = LOCATION_DIRECTORY.find(
    (l) => clean.includes(l.name.toLowerCase()) || l.name.toLowerCase().includes(clean)
  );
  if (partial) return { lat: partial.lat, lng: partial.lng };
  return undefined;
}

/**
 * Strictly validate an untrusted lat/lng coordinate object from client/server payloads.
 */
export function sanitizeGeoPoint(raw: unknown): GeoPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  const accuracyNum = obj.accuracy !== undefined ? Number(obj.accuracy) : undefined;
  const headingNum = obj.heading !== undefined && obj.heading !== null ? Number(obj.heading) : null;
  const speedNum = obj.speed !== undefined && obj.speed !== null ? Number(obj.speed) : null;

  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    ...(accuracyNum !== undefined && Number.isFinite(accuracyNum) && accuracyNum >= 0
      ? { accuracy: Number(accuracyNum.toFixed(1)) }
      : {}),
    heading: headingNum !== null && Number.isFinite(headingNum) ? Number(headingNum.toFixed(1)) : null,
    speed: speedNum !== null && Number.isFinite(speedNum) && speedNum >= 0 ? Number(speedNum.toFixed(2)) : null,
    updatedAt:
      typeof obj.updatedAt === 'string' && !Number.isNaN(new Date(obj.updatedAt).getTime())
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

/**
 * Strip noisy Plus Codes (e.g. "C9XR+C8M, ") and trailing country suffix for clean address labels.
 */
export function cleanGeocodeAddress(raw: string): string {
  return raw
    .replace(/^[A-Z0-9]{4}\+[A-Z0-9]{2,4}[,\s]*/i, '')
    .replace(/,\s*India$/i, '')
    .trim();
}

/**
 * Return true if two coordinate pairs differ by at least minMeters (prevents noisy reverse-geocoding).
 */
export function coordsMovedBeyondThreshold(
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined,
  minMeters = 10
): boolean {
  if (!a || !b) return Boolean(a || b);
  return haversineDistanceKm(a, b) * 1000 >= minMeters;
}


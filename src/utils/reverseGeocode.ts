/**
 * Geocoding helpers backed by the server-side Google Geocoding REST API proxy
 * (/api/geocode/reverse and /api/geocode/forward) to avoid legacy JS Geocoder
 * runtime errors (LegacyApiNotActivatedMapError) and keep the key server-side.
 *
 * Docs: https://developers.google.com/maps/documentation/geocoding/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 */

import { cleanGeocodeAddress } from './liveLocation';

function notifyQuotaIfNeeded(status: number, body?: { quotaExceeded?: boolean; error?: string } | null): void {
  const msg = String(body?.error ?? '');
  if (
    status === 429 ||
    body?.quotaExceeded === true ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT')
  ) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }
}

export async function reverseGeocodeCoords(lat: number, lng: number): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  try {
    const params = new URLSearchParams({
      lat: lat.toFixed(6),
      lng: lng.toFixed(6),
    });
    const res = await fetch(`/api/geocode/reverse?${params.toString()}`);
    const data = (await res.json().catch(() => null)) as
      | { address?: string | null; quotaExceeded?: boolean; error?: string }
      | null;
    notifyQuotaIfNeeded(res.status, data);
    if (!res.ok || !data?.address) return null;
    return cleanGeocodeAddress(data.address) || data.address;
  } catch {
    return null;
  }
}

export async function forwardGeocodeText(
  query: string,
  biasCoords?: { lat: number; lng: number } | null
): Promise<{ address: string; coords: { lat: number; lng: number } } | null> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return null;
  try {
    const params = new URLSearchParams({ q: trimmed });
    if (biasCoords && Number.isFinite(biasCoords.lat) && Number.isFinite(biasCoords.lng)) {
      params.set('lat', biasCoords.lat.toFixed(6));
      params.set('lng', biasCoords.lng.toFixed(6));
    }
    const res = await fetch(`/api/geocode/forward?${params.toString()}`);
    const data = (await res.json().catch(() => null)) as
      | {
          address?: string | null;
          coords?: { lat: number; lng: number } | null;
          quotaExceeded?: boolean;
          error?: string;
        }
      | null;
    notifyQuotaIfNeeded(res.status, data);
    if (!res.ok || !data?.address || !data?.coords) return null;
    return {
      address: cleanGeocodeAddress(data.address) || trimmed,
      coords: {
        lat: Number(data.coords.lat.toFixed(6)),
        lng: Number(data.coords.lng.toFixed(6)),
      },
    };
  } catch {
    return null;
  }
}

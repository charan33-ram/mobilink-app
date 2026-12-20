import type { RideRecord } from '../types/mobilink.ts';

export type AppPortal = 'rider' | 'captain';

export interface PortalMeta {
  id: AppPortal;
  appName: string;
  badge: string;
  tagline: string;
  accentHex: string;
  primaryNavLabel: string;
  primaryShortLabel: string;
  historyNavLabel: string;
  historyShortLabel: string;
  historyPageTitle: string;
  historyPageSubtitle: string;
}

const PORTAL_META: Record<AppPortal, PortalMeta> = {
  rider: {
    id: 'rider',
    appName: 'MOBILINK Rider',
    badge: 'RIDER',
    tagline: 'Book bike, car, or shared rides with live GPS pickup and movable drop pins.',
    accentHex: '#D4AF37',
    primaryNavLabel: 'Book Ride',
    primaryShortLabel: 'Book',
    historyNavLabel: 'My Rides & Profile',
    historyShortLabel: 'My Rides',
    historyPageTitle: 'My Rides, Trust & Profile',
    historyPageSubtitle: 'Your Rider receipts, 100-point Rider trust score, saved routes, and SOS contacts.',
  },
  captain: {
    id: 'captain',
    appName: 'MOBILINK Captain',
    badge: 'CAPTAIN',
    tagline: 'Go online, accept nearby rides, verify pickup PINs, and track live ₹ earnings.',
    accentHex: '#22C55E',
    primaryNavLabel: 'Captain Hub',
    primaryShortLabel: 'Hub',
    historyNavLabel: 'Trips & Earnings',
    historyShortLabel: 'Earnings',
    historyPageTitle: 'Trips, Earnings & Profile',
    historyPageSubtitle: 'Your completed Captain trips, ₹ payouts, Captain trust score, and SOS contacts.',
  },
};

export function getPortalMeta(portal: AppPortal): PortalMeta {
  return PORTAL_META[portal];
}

export function resolvePortalFromSearch(search: string): AppPortal | null {
  try {
    const params = new URLSearchParams(search);
    const raw = (params.get('portal') || params.get('app') || '').trim().toLowerCase();
    if (raw === 'rider') return 'rider';
    if (raw === 'captain' || raw === 'driver') return 'captain';
    return null;
  } catch {
    return null;
  }
}

export function buildPortalUrl(pathname: string, search: string, portal: AppPortal | null): string {
  const params = new URLSearchParams(search);
  params.delete('app');
  if (portal) {
    params.set('portal', portal);
  } else {
    params.delete('portal');
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function filterRidesForPortal(rides: RideRecord[], userId: string, portal: AppPortal): RideRecord[] {
  if (portal === 'rider') {
    return rides.filter((r) => r.riderId === userId);
  }
  return rides.filter((r) => r.captainId === userId);
}

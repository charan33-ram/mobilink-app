import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPortalUrl,
  filterRidesForPortal,
  getPortalMeta,
  resolvePortalFromSearch,
} from './portal.ts';
import type { RideRecord } from '../types/mobilink.ts';

function makeRide(partial: Partial<RideRecord> & { id: string; riderId: string }): RideRecord {
  return {
    riderName: 'Test Rider',
    riderAvatar: '',
    riderPhone: '+91 90000 00000',
    riderTrustScore: 90,
    riderRating: 4.8,
    pickup: 'A',
    drop: 'B',
    vehicleType: 'car',
    rideType: 'car',
    passengers: 1,
    scheduledAt: 'Now',
    distanceKm: 5,
    durationMinutes: 12,
    trafficLevel: 'moderate',
    weather: 'clear',
    status: 'COMPLETED',
    confirmationWindowSeconds: 300,
    confirmationDeadlineIso: '',
    rejectedCaptainIds: [],
    reassignmentCount: 0,
    fareBreakdown: {
      distanceKm: 5,
      baseFirst10KmRate: 10,
      beyond10KmRate: 12,
      distanceCharge: 50,
      vehicleMultiplier: 1,
      sharedDiscountPct: 0,
      surgeMultiplier: 1,
      surgeReasons: [],
      subtotal: 50,
      platformFee: 5,
      totalFare: 55,
      perPassengerFare: 55,
      captainEarnings: 48,
    },
    paymentStatus: 'paid',
    isCustomRouteMatch: false,
    messages: [],
    createdAt: '',
    updatedAt: '',
    ...partial,
  };
}

test('resolvePortalFromSearch parses rider and captain query parameters safely', () => {
  assert.equal(resolvePortalFromSearch('?portal=rider'), 'rider');
  assert.equal(resolvePortalFromSearch('?portal=captain'), 'captain');
  assert.equal(resolvePortalFromSearch('?app=driver'), 'captain');
  assert.equal(resolvePortalFromSearch('?portal=invalid'), null);
  assert.equal(resolvePortalFromSearch(''), null);
});

test('buildPortalUrl sets or removes portal while preserving unrelated params', () => {
  assert.equal(buildPortalUrl('/', '', 'rider'), '/?portal=rider');
  assert.equal(buildPortalUrl('/', '?foo=1&app=driver', 'captain'), '/?foo=1&portal=captain');
  assert.equal(buildPortalUrl('/', '?portal=rider&foo=1', null), '/?foo=1');
  assert.equal(buildPortalUrl('/', '?portal=captain', null), '/');
});

test('filterRidesForPortal separates Rider trips from Captain trips cleanly', () => {
  const rides: RideRecord[] = [
    makeRide({ id: 'R1', riderId: 'u-1', captainId: 'c-other' }),
    makeRide({ id: 'R2', riderId: 'r-other', captainId: 'u-1' }),
    makeRide({ id: 'R3', riderId: 'r-other', captainId: 'c-other' }),
  ];
  assert.deepEqual(
    filterRidesForPortal(rides, 'u-1', 'rider').map((r) => r.id),
    ['R1']
  );
  assert.deepEqual(
    filterRidesForPortal(rides, 'u-1', 'captain').map((r) => r.id),
    ['R2']
  );
});

test('getPortalMeta returns distinct branding and accent colors for Rider and Captain', () => {
  const rider = getPortalMeta('rider');
  const captain = getPortalMeta('captain');
  assert.notEqual(rider.appName, captain.appName);
  assert.notEqual(rider.badge, captain.badge);
  assert.notEqual(rider.accentHex, captain.accentHex);
  assert.equal(rider.badge, 'RIDER');
  assert.equal(captain.badge, 'CAPTAIN');
});

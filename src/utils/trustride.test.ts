import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFareAdjustment,
  calculateReliabilityScore,
  categorizeCancellation,
  computeBaselineRisk,
  computeGroupFallbackPlan,
  rankBackupDrivers,
  verifyRideOtp,
} from './trustride';
import type { BackupDriverCandidate, CommuteGroup, ReliabilityRecord } from '../types/trustride';

test('calculateReliabilityScore differentiates early, emergency, late, no-show, and excused records', () => {
  const records: ReliabilityRecord[] = [
    {
      id: '1',
      userId: 'u1',
      userName: 'Maya',
      rideId: 'r1',
      routeLabel: 'A -> B',
      date: '2026-12-10',
      type: 'completed_ontime',
      reason: 'On time',
      scoreDelta: 1,
    },
    {
      id: '2',
      userId: 'u1',
      userName: 'Maya',
      rideId: 'r2',
      routeLabel: 'A -> B',
      date: '2026-12-11',
      type: 'early',
      reason: 'Schedule change',
      scoreDelta: -2,
    },
    {
      id: '3',
      userId: 'u1',
      userName: 'Maya',
      rideId: 'r3',
      routeLabel: 'A -> B',
      date: '2026-12-12',
      type: 'emergency',
      reason: 'Medical appointment',
      scoreDelta: 0,
    },
    {
      id: '4',
      userId: 'u1',
      userName: 'Maya',
      rideId: 'r4',
      routeLabel: 'A -> B',
      date: '2026-12-13',
      type: 'late',
      reason: 'Traffic delay',
      scoreDelta: -8,
      excusedByAppeal: true,
    },
    {
      id: '5',
      userId: 'u1',
      userName: 'Maya',
      rideId: 'r5',
      routeLabel: 'A -> B',
      date: '2026-12-14',
      type: 'no_show',
      reason: 'Did not arrive',
      scoreDelta: -15,
    },
  ];

  const result = calculateReliabilityScore(records, 'u1');
  // 86 + 1 (completed on time) - 2 (early) - 0 (emergency) - 0 (excused late) - 15 (no-show) = 70
  assert.equal(result.score, 70);
  assert.equal(result.earlyCount, 1);
  assert.equal(result.emergencyCount, 1);
  assert.equal(result.lateCount, 0);
  assert.equal(result.excusedCount, 1);
  assert.equal(result.noShowCount, 1);
  assert.equal(result.punctualityRate, 100);
  assert.equal(result.tierLabel, 'Watch');
});

test('calculateReliabilityScore clamps scores within 0 to 100', () => {
  const manyNoShows: ReliabilityRecord[] = Array.from({ length: 10 }, (_, i) => ({
    id: `n-${i}`,
    userId: 'u2',
    userName: 'Driver',
    rideId: `r-${i}`,
    routeLabel: 'X -> Y',
    date: '2026-12-10',
    type: 'no_show',
    reason: 'Missed pickup',
    scoreDelta: -15,
  }));
  assert.equal(calculateReliabilityScore(manyNoShows, 'u2').score, 0);

  const manyOnTime: ReliabilityRecord[] = Array.from({ length: 25 }, (_, i) => ({
    id: `c-${i}`,
    userId: 'u3',
    userName: 'Driver',
    rideId: `rc-${i}`,
    routeLabel: 'X -> Y',
    date: '2026-12-10',
    type: 'completed_ontime',
    reason: 'On time',
    scoreDelta: 1,
  }));
  assert.equal(calculateReliabilityScore(manyOnTime, 'u3').score, 100);
});

test('categorizeCancellation applies transparent timing and emergency rules', () => {
  assert.equal(
    categorizeCancellation({ minutesBeforePickup: 180, isEmergency: false }).category,
    'early'
  );
  assert.equal(
    categorizeCancellation({ minutesBeforePickup: 40, isEmergency: false }).category,
    'late'
  );
  assert.equal(
    categorizeCancellation({ minutesBeforePickup: 15, isEmergency: true }).scoreDelta,
    0
  );
  assert.equal(
    categorizeCancellation({ minutesBeforePickup: -12, isEmergency: false }).category,
    'no_show'
  );
});

test('rankBackupDrivers filters seats, rejects excluded drivers, and prioritizes group fallback', () => {
  const candidates: BackupDriverCandidate[] = [
    {
      id: 'ext-1',
      name: 'External Low Seat',
      community: 'Open Network',
      isGroupFallback: false,
      reliabilityScore: 99,
      completedRides: 100,
      onTimeRate: 99,
      routeOverlapPct: 98,
      etaMinutes: 3,
      distanceKm: 0.8,
      availableSeats: 1,
      timeDeltaMinutes: 0,
      vehicleLabel: 'Honda Civic',
      plateNumber: 'ABC-1',
      fareEstimate: 6,
    },
    {
      id: 'grp-1',
      name: 'Group Backup',
      community: 'Apex Tech',
      isGroupFallback: true,
      groupName: 'Apex Morning Loop',
      reliabilityScore: 95,
      completedRides: 80,
      onTimeRate: 96,
      routeOverlapPct: 92,
      etaMinutes: 5,
      distanceKm: 1.4,
      availableSeats: 3,
      timeDeltaMinutes: 2,
      vehicleLabel: 'Toyota Prius',
      plateNumber: 'XYZ-2',
      fareEstimate: 5.5,
    },
    {
      id: 'ext-2',
      name: 'External Solid',
      community: 'Downtown Corridor',
      isGroupFallback: false,
      reliabilityScore: 88,
      completedRides: 40,
      onTimeRate: 90,
      routeOverlapPct: 78,
      etaMinutes: 10,
      distanceKm: 3.1,
      availableSeats: 3,
      timeDeltaMinutes: 6,
      vehicleLabel: 'Hyundai Ioniq',
      plateNumber: 'DEF-3',
      fareEstimate: 6.5,
    },
  ];

  const ranked = rankBackupDrivers(candidates, {
    seatsNeeded: 2,
    preferGroupName: 'Apex Morning Loop',
  });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'grp-1');
  assert.ok((ranked[0].matchScore ?? 0) > (ranked[1].matchScore ?? 0));

  const afterReject = rankBackupDrivers(candidates, {
    seatsNeeded: 2,
    rejectedIds: ['grp-1'],
  });
  assert.equal(afterReject.length, 1);
  assert.equal(afterReject[0].id, 'ext-2');
});

test('computeBaselineRisk escalates unconfirmed rides with historical disruptions', () => {
  const highRisk = computeBaselineRisk({
    passengerConfirmed: true,
    driverConfirmed: false,
    driverScore: 79,
    minutesUntilPickup: 35,
    historicalLateCount: 3,
    historicalCancelCount: 2,
    weatherCondition: 'rain',
  });
  assert.equal(highRisk.level, 'High');
  assert.ok(highRisk.probability >= 55);

  const lowRisk = computeBaselineRisk({
    passengerConfirmed: true,
    driverConfirmed: true,
    driverScore: 96,
    minutesUntilPickup: 60,
    historicalLateCount: 0,
    historicalCancelCount: 0,
    weatherCondition: 'clear',
  });
  assert.equal(lowRisk.level, 'Low');
  assert.ok(lowRisk.probability < 28);
});

test('verifyRideOtp enforces strict 4-digit match and tolerates surrounding spaces', () => {
  assert.equal(verifyRideOtp('4829', ' 4829 '), true);
  assert.equal(verifyRideOtp('4829', '4820'), false);
  assert.equal(verifyRideOtp('4829', '482'), false);
});

test('computeGroupFallbackPlan cascades primary -> group backup -> external', () => {
  const baseGroup: CommuteGroup = {
    id: 'g1',
    name: 'Test Loop',
    organization: 'Org',
    type: 'office',
    corridor: 'A to B',
    schedule: '08:00 AM',
    cadence: 'daily',
    primaryDriverName: 'Arjun',
    primaryDriverScore: 96,
    backupDriverName: 'Carlos',
    backupDriverScore: 94,
    primaryAvailable: true,
    backupAvailable: true,
    externalFallbackTriggered: false,
    members: [],
  };

  assert.equal(computeGroupFallbackPlan(baseGroup).tier, 'primary');
  assert.equal(
    computeGroupFallbackPlan({ ...baseGroup, primaryAvailable: false }).tier,
    'group_backup'
  );
  assert.equal(
    computeGroupFallbackPlan({ ...baseGroup, primaryAvailable: false, backupAvailable: false })
      .tier,
    'external_network'
  );
});

test('calculateFareAdjustment computes transparent refund and net charge', () => {
  assert.deepEqual(calculateFareAdjustment(8.5, 100), { refundAmount: 8.5, netCharge: 0 });
  assert.deepEqual(calculateFareAdjustment(10, 50), { refundAmount: 5, netCharge: 5 });
});

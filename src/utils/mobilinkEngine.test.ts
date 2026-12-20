import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateConfirmationWindowSeconds,
  calculateSmartFare,
  calculateTrustScore,
  extractPinFromMessage,
  getPassengerLimitsForRide,
  getRidePickupOtp,
  isDuplicateActiveRide,
  isLegitimateCancellationReason,
  normalizeRideOtp,
  rankCaptains,
  validateBookingLocations,
  verifyRideStartPin,
} from './mobilinkEngine';
import type { PublicCaptainProfile } from '../types/mobilink';

test('calculateTrustScore uses exact 30/20/50 weighting and marks new accounts provisional', () => {
  const veteran = calculateTrustScore({
    acceptedRides: 50,
    completedRides: 50,
    legitimateCancellations: 0,
    unjustifiedCancellations: 0,
    onTimeEvents: 48,
    totalTrackedEvents: 50,
    verifiedRatingsSum: 245,
    verifiedRatingsCount: 50,
    systemDefaultRatingsCount: 2,
  });
  assert.equal(veteran.completionPoints, 30);
  assert.equal(veteran.punctualityPoints, 19);
  assert.ok(veteran.feedbackPoints >= 48);
  assert.equal(veteran.isProvisional, false);
  assert.equal(veteran.tier, 'Gold Elite');

  const novice = calculateTrustScore({
    acceptedRides: 1,
    completedRides: 1,
    legitimateCancellations: 0,
    unjustifiedCancellations: 0,
    onTimeEvents: 1,
    totalTrackedEvents: 1,
    verifiedRatingsSum: 0,
    verifiedRatingsCount: 0,
    systemDefaultRatingsCount: 1,
  });
  assert.equal(novice.isProvisional, true);
  assert.equal(novice.verifiedStarAverage, 0);
  assert.ok(novice.total >= 75 && novice.total <= 95);
});

test('calculateSmartFare applies ₹10/km first 10km, configurable beyond rate, and surge breakdown', () => {
  const carNormal = calculateSmartFare({
    distanceKm: 14,
    vehicleType: 'car',
    rideType: 'car',
    passengers: 1,
    trafficLevel: 'light',
    weather: 'clear',
    hourOfDay: 13,
    config: {
      first10KmRate: 10,
      beyond10KmRate: 12,
      peakHourSurge: 1.2,
      rainSurge: 1.15,
      nightSurge: 1.18,
      heavyTrafficSurge: 1.12,
      platformFeePct: 12,
    },
  });
  // First 10km * 10 = 100, next 4km * 12 = 48 => 148 * 1.35 = 199.8 => 200
  assert.equal(carNormal.distanceCharge, 148);
  assert.equal(carNormal.surgeMultiplier, 1);
  assert.equal(carNormal.totalFare, 200);
  assert.equal(carNormal.captainEarnings + carNormal.platformFee, carNormal.totalFare);

  const bikeRainPeak = calculateSmartFare({
    distanceKm: 8,
    vehicleType: 'bike',
    rideType: 'bike',
    passengers: 1,
    trafficLevel: 'heavy',
    weather: 'rain',
    hourOfDay: 18,
  });
  assert.ok(bikeRainPeak.surgeMultiplier > 1.2);
  assert.ok(bikeRainPeak.surgeReasons.includes('Peak office hours'));
  assert.ok(bikeRainPeak.surgeReasons.includes('Rainy weather'));
});

test('calculateConfirmationWindowSeconds scales dynamically between 5 and 10 minutes', () => {
  const shortClear = calculateConfirmationWindowSeconds({
    pickupDistanceKm: 1.2,
    trafficLevel: 'light',
  });
  assert.equal(shortClear, 300);

  const longHeavy = calculateConfirmationWindowSeconds({
    pickupDistanceKm: 6.5,
    trafficLevel: 'heavy',
    demandHigh: true,
  });
  assert.equal(longHeavy, 570);
  assert.ok(longHeavy <= 600);
});

test('rankCaptains prioritizes high trust while keeping new captains visible and excluding rejected IDs', () => {
  const baseStats = {
    acceptedRides: 40,
    completedRides: 40,
    legitimateCancellations: 0,
    unjustifiedCancellations: 0,
    onTimeEvents: 39,
    totalTrackedEvents: 40,
    verifiedRatingsSum: 196,
    verifiedRatingsCount: 40,
    systemDefaultRatingsCount: 0,
  };
  const captains: PublicCaptainProfile[] = [
    {
      id: 'c-high',
      fullName: 'High Trust',
      phone: '9999900001',
      avatarUrl: '',
      vehicleType: 'car',
      vehicleModel: 'Honda City',
      registrationNumber: 'TS09AA1111',
      seatsAvailable: 4,
      preferredLocations: ['Hitech City'],
      workingHours: '08:00 - 20:00',
      maxPickupDistanceKm: 8,
      online: true,
      verificationStatus: 'verified',
      pickupDistanceKm: 1.4,
      etaMinutes: 4,
      routeCompatibilityPct: 95,
      trustScore: calculateTrustScore(baseStats),
      recentReviews: [],
    },
    {
      id: 'c-new',
      fullName: 'New Captain',
      phone: '9999900002',
      avatarUrl: '',
      vehicleType: 'car',
      vehicleModel: 'Hyundai Aura',
      registrationNumber: 'TS09BB2222',
      seatsAvailable: 3,
      preferredLocations: ['Gachibowli'],
      workingHours: '09:00 - 18:00',
      maxPickupDistanceKm: 8,
      online: true,
      verificationStatus: 'verified',
      pickupDistanceKm: 2.0,
      etaMinutes: 6,
      routeCompatibilityPct: 86,
      trustScore: calculateTrustScore({
        acceptedRides: 1,
        completedRides: 1,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 1,
        totalTrackedEvents: 1,
        verifiedRatingsSum: 0,
        verifiedRatingsCount: 0,
        systemDefaultRatingsCount: 1,
      }),
      recentReviews: [],
    },
    {
      id: 'c-offline',
      fullName: 'Offline Captain',
      phone: '9999900003',
      avatarUrl: '',
      vehicleType: 'car',
      vehicleModel: 'Skoda Slavia',
      registrationNumber: 'TS09CC3333',
      seatsAvailable: 4,
      preferredLocations: [],
      workingHours: '08:00 - 12:00',
      maxPickupDistanceKm: 8,
      online: false,
      verificationStatus: 'verified',
      pickupDistanceKm: 1.0,
      etaMinutes: 3,
      routeCompatibilityPct: 99,
      trustScore: calculateTrustScore(baseStats),
      recentReviews: [],
    },
  ];

  const ranked = rankCaptains(captains, {
    vehicleType: 'car',
    passengersNeeded: 1,
    distanceKm: 12,
    rideType: 'car',
    trafficLevel: 'moderate',
    weather: 'clear',
  });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'c-high');
  assert.equal(ranked[1].isNewCaptain, true);

  const afterReject = rankCaptains(captains, {
    vehicleType: 'car',
    passengersNeeded: 1,
    rejectedIds: ['c-high'],
    distanceKm: 12,
    rideType: 'car',
    trafficLevel: 'moderate',
    weather: 'clear',
  });
  assert.equal(afterReject.length, 1);
  assert.equal(afterReject[0].id, 'c-new');
});

test('isLegitimateCancellationReason exempts emergencies and vehicle/traffic problems', () => {
  assert.equal(isLegitimateCancellationReason('Personal emergency'), true);
  assert.equal(isLegitimateCancellationReason('Vehicle problem'), true);
  assert.equal(isLegitimateCancellationReason('Price is too high'), false);
});

test('ride pickup OTP helpers normalize, resolve, verify, and extract PINs consistently', () => {
  assert.equal(normalizeRideOtp(' 9 1-0 4 '), '9104');
  assert.equal(normalizeRideOtp(9104), '9104');
  assert.equal(normalizeRideOtp('123456'), '1234');
  assert.equal(getRidePickupOtp({ id: 'ML-9104', rideOtp: '4821' }), '4821');
  assert.equal(getRidePickupOtp({ id: 'ML-8236' }), '8236');
  assert.equal(getRidePickupOtp({ id: 'ML-42' }), '0042');
  assert.equal(verifyRideStartPin('9104', ' 91 04 '), true);
  assert.equal(verifyRideStartPin('9104', '8236'), false);
  assert.equal(verifyRideStartPin('9104', '910'), false);
  assert.equal(extractPinFromMessage('Sure! My pickup PIN is 9104.'), '9104');
  assert.equal(extractPinFromMessage('OTP: 8236'), '8236');
  assert.equal(extractPinFromMessage('9104'), '9104');
  assert.equal(extractPinFromMessage('Waiting near Cyber Towers gate 2.'), null);
});

test('validateBookingLocations rejects missing, identical, and too-close points', () => {
  assert.equal(validateBookingLocations({ pickup: '', drop: 'Gachibowli' }).ok, false);
  assert.equal(validateBookingLocations({ pickup: 'Hitech City', drop: '' }).ok, false);
  assert.equal(validateBookingLocations({ pickup: 'Hitech City', drop: 'hitech city' }).ok, false);
  assert.equal(
    validateBookingLocations({
      pickup: 'Point A',
      drop: 'Point B',
      pickupCoords: { lat: 17.4486, lng: 78.3908 },
      dropCoords: { lat: 17.44865, lng: 78.39085 },
    }).ok,
    false
  );
  assert.equal(
    validateBookingLocations({
      pickup: 'Madhapur',
      drop: 'Gachibowli',
      pickupCoords: { lat: 17.4486, lng: 78.3908 },
      dropCoords: { lat: 17.4401, lng: 78.3489 },
    }).ok,
    true
  );
});

test('isDuplicateActiveRide detects duplicate active bookings only', () => {
  const rides = [
    { riderId: 'u1', pickup: 'Madhapur', drop: 'Gachibowli', status: 'ACCEPTED' as const },
    { riderId: 'u1', pickup: 'Banjara Hills', drop: 'Airport', status: 'COMPLETED' as const },
  ];
  assert.equal(isDuplicateActiveRide(rides, 'u1', 'madhapur', 'gachibowli'), true);
  assert.equal(isDuplicateActiveRide(rides, 'u1', 'Banjara Hills', 'Airport'), false);
  assert.equal(isDuplicateActiveRide(rides, 'u2', 'Madhapur', 'Gachibowli'), false);
});

test('getPassengerLimitsForRide enforces seat caps per ride type', () => {
  assert.deepEqual(getPassengerLimitsForRide('bike', 'bike'), { min: 1, max: 1 });
  assert.deepEqual(getPassengerLimitsForRide('shared', 'car'), { min: 1, max: 2 });
  assert.deepEqual(getPassengerLimitsForRide('car', 'car'), { min: 1, max: 4 });
});



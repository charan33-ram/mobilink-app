import type {
  FareBreakdown,
  PricingConfig,
  PublicCaptainProfile,
  RideKind,
  RideLifecycleStatus,
  TrustScoreResult,
  TrustStats,
  VehicleKind,
} from '../types/mobilink.ts';

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  first10KmRate: 10,
  beyond10KmRate: 12,
  peakHourSurge: 1.2,
  rainSurge: 1.15,
  nightSurge: 1.18,
  heavyTrafficSurge: 1.12,
  platformFeePct: 12,
};

/**
 * 100-Point Independent Trust Score System
 * - Ride Completion Rate: 30 points
 * - Punctuality: 20 points
 * - Verified Customer/Captain Feedback: 50 points
 */
export function calculateTrustScore(stats: TrustStats): TrustScoreResult {
  const effectiveAccepted = Math.max(0, stats.acceptedRides - stats.legitimateCancellations);
  const totalInteractions = stats.completedRides + stats.unjustifiedCancellations;
  const isProvisional = stats.completedRides < 3;

  // 1. Ride completion rate (30 pts)
  let completionPoints = 24; // neutral provisional baseline for new users
  if (effectiveAccepted > 0) {
    const ratio = Math.min(1, Math.max(0, stats.completedRides / effectiveAccepted));
    completionPoints = Math.round(ratio * 30);
    // Repeated unjustified cancellations dampen completion reliability
    const penalty = Math.min(10, stats.unjustifiedCancellations * 2.5);
    completionPoints = Math.max(0, Math.round(completionPoints - penalty));
  } else if (totalInteractions === 0) {
    completionPoints = 24;
  }

  // 2. Punctuality (20 pts)
  let punctualityPoints = 16; // neutral provisional baseline
  if (stats.totalTrackedEvents > 0) {
    const onTimeRatio = Math.min(1, Math.max(0, stats.onTimeEvents / stats.totalTrackedEvents));
    punctualityPoints = Math.round(onTimeRatio * 20);
  }

  // 3. Verified Feedback (50 pts) — uses Bayesian smoothing toward 4.2★ for new accounts
  const priorCount = 3;
  const priorMean = 4.2;
  const verifiedCount = Math.max(0, stats.verifiedRatingsCount);
  const verifiedStarAverage =
    verifiedCount === 0
      ? 0
      : Number((stats.verifiedRatingsSum / verifiedCount).toFixed(2));

  const smoothedStar =
    (stats.verifiedRatingsSum + priorMean * priorCount) / (verifiedCount + priorCount);
  const feedbackPoints = Math.round(Math.min(50, Math.max(0, (smoothedStar / 5) * 50)));

  const total = Math.max(0, Math.min(100, completionPoints + punctualityPoints + feedbackPoints));

  let tier: TrustScoreResult['tier'] = 'Standard';
  if (total >= 88 && !isProvisional) tier = 'Gold Elite';
  else if (total >= 78) tier = 'Trusted';
  else if (total >= 62) tier = 'Standard';
  else tier = 'Review Watch';

  return {
    total,
    completionPoints,
    punctualityPoints,
    feedbackPoints,
    verifiedStarAverage,
    isProvisional,
    tier,
  };
}

/**
 * Dynamic Smart Pricing System (₹10/km first 10 km, configurable ₹8–₹15/km beyond)
 */
export function calculateSmartFare(params: {
  distanceKm: number;
  vehicleType: VehicleKind;
  rideType: RideKind;
  passengers: number;
  trafficLevel?: 'light' | 'moderate' | 'heavy';
  weather?: 'clear' | 'rain';
  hourOfDay?: number;
  demandHigh?: boolean;
  config?: PricingConfig;
}): FareBreakdown {
  const cfg = params.config ?? DEFAULT_PRICING_CONFIG;
  const dist = Math.max(1, Number(params.distanceKm.toFixed(1)));
  const clampedBeyondRate = Math.max(8, Math.min(15, cfg.beyond10KmRate));

  const first10 = Math.min(dist, 10);
  const extraKm = Math.max(0, dist - 10);
  const distanceCharge = Number(
    (first10 * cfg.first10KmRate + extraKm * clampedBeyondRate).toFixed(2)
  );

  // Bike rides are 25% more economical than base car rate; cars are 1.35x for full private cabin
  const vehicleMultiplier = params.vehicleType === 'bike' ? 0.75 : 1.35;
  const sharedDiscountPct = params.rideType === 'shared' ? 28 : 0;

  let surgeMultiplier = 1.0;
  const surgeReasons: string[] = [];
  const hour = params.hourOfDay ?? 12;

  if ((hour >= 8 && hour <= 10) || (hour >= 17 && hour <= 20)) {
    surgeMultiplier *= cfg.peakHourSurge;
    surgeReasons.push('Peak office hours');
  } else if (hour >= 22 || hour <= 5) {
    surgeMultiplier *= cfg.nightSurge;
    surgeReasons.push('Night-time travel');
  }

  if (params.trafficLevel === 'heavy') {
    surgeMultiplier *= cfg.heavyTrafficSurge;
    surgeReasons.push('Heavy traffic');
  }

  if (params.weather === 'rain') {
    surgeMultiplier *= cfg.rainSurge;
    surgeReasons.push('Rainy weather');
  }

  if (params.demandHigh) {
    surgeMultiplier *= 1.1;
    surgeReasons.push('High route demand');
  }

  // Cap surge cleanly so pricing stays fair and transparent
  surgeMultiplier = Number(Math.min(1.85, surgeMultiplier).toFixed(2));

  const rawSubtotal = distanceCharge * vehicleMultiplier * (1 - sharedDiscountPct / 100);
  const subtotal = Math.round(rawSubtotal);
  const passengerCount = Math.max(1, params.passengers);
  const extraPassengerFactor =
    params.rideType === 'shared' ? 1 : 1 + Math.max(0, passengerCount - 1) * 0.08;
  const totalFare = Math.max(30, Math.round(rawSubtotal * surgeMultiplier * extraPassengerFactor));
  const perPassengerFare = Math.round(totalFare / passengerCount);
  const platformFee = Math.round((totalFare * cfg.platformFeePct) / 100);
  const captainEarnings = totalFare - platformFee;

  return {
    distanceKm: dist,
    baseFirst10KmRate: cfg.first10KmRate,
    beyond10KmRate: clampedBeyondRate,
    distanceCharge,
    vehicleMultiplier,
    sharedDiscountPct,
    surgeMultiplier,
    surgeReasons,
    subtotal,
    totalFare,
    perPassengerFare,
    captainEarnings,
    platformFee,
  };
}

/**
 * Dynamic confirmation window between 5 and 10 minutes (300–600s)
 * Short trips get tighter windows; heavy traffic or longer pickup grants extra response time.
 */
export function calculateConfirmationWindowSeconds(params: {
  pickupDistanceKm: number;
  trafficLevel: 'light' | 'moderate' | 'heavy';
  demandHigh?: boolean;
}): number {
  let seconds = 300; // 5 min baseline
  if (params.pickupDistanceKm >= 5) seconds += 150;
  else if (params.pickupDistanceKm >= 2.5) seconds += 90;

  if (params.trafficLevel === 'heavy') seconds += 90;
  else if (params.trafficLevel === 'moderate') seconds += 45;

  if (params.demandHigh) seconds += 30;
  return Math.max(300, Math.min(600, seconds));
}

/**
 * Smart Captain Ranking System
 * Prioritizes Trust Score, Completion, Punctuality, Reviews, Pickup Distance, Route Compatibility & ETA
 * While guaranteeing fair visibility floor for new Captains (`isNewCaptain`).
 */
export function rankCaptains(
  captains: PublicCaptainProfile[],
  options: {
    vehicleType?: VehicleKind;
    passengersNeeded: number;
    rejectedIds?: string[];
    distanceKm: number;
    rideType: RideKind;
    trafficLevel: 'light' | 'moderate' | 'heavy';
    weather: 'clear' | 'rain';
    pricingConfig?: PricingConfig;
  }
): PublicCaptainProfile[] {
  const rejected = new Set(options.rejectedIds ?? []);
  const eligible = captains.filter((c) => {
    if (!c.online) return false;
    if (rejected.has(c.id)) return false;
    if (options.vehicleType && c.vehicleType !== options.vehicleType) return false;
    if (c.seatsAvailable < options.passengersNeeded) return false;
    if (c.pickupDistanceKm > c.maxPickupDistanceKm) return false;
    return true;
  });

  const ranked = eligible.map((c) => {
    const isNewCaptain = c.trustScore.isProvisional;
    const trustWeight = c.trustScore.total * 0.34;
    const compatWeight = c.routeCompatibilityPct * 0.24;
    const distWeight = Math.max(0, 100 - c.pickupDistanceKm * 14) * 0.2;
    const etaWeight = Math.max(0, 100 - c.etaMinutes * 5) * 0.12;
    const starVal = c.trustScore.verifiedStarAverage || 4.3;
    const reviewWeight = (starVal / 5) * 100 * 0.1;

    // Fair exposure boost for new captains so they can build reputation
    const fairStartBoost = isNewCaptain ? 8 : 0;

    const matchScore = Math.min(
      100,
      Math.round(trustWeight + compatWeight + distWeight + etaWeight + reviewWeight + fairStartBoost)
    );

    const fare = calculateSmartFare({
      distanceKm: options.distanceKm,
      vehicleType: c.vehicleType,
      rideType: options.rideType,
      passengers: options.passengersNeeded,
      trafficLevel: options.trafficLevel,
      weather: options.weather,
      config: options.pricingConfig,
    });

    return {
      ...c,
      isNewCaptain,
      matchScore,
      estimatedFare: fare.totalFare,
    };
  });

  return ranked.sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));
}

export function isLegitimateCancellationReason(reason: string): boolean {
  const legit = new Set(['Personal emergency', 'Vehicle problem', 'Traffic problem']);
  return legit.has(reason);
}

export function getNextLifecycleStatus(current: RideLifecycleStatus): RideLifecycleStatus | null {
  const order: RideLifecycleStatus[] = [
    'REQUESTED',
    'MATCHING',
    'OFFERED',
    'ACCEPTED',
    'CAPTAIN_ARRIVING',
    'ARRIVED',
    'IN_PROGRESS',
    'COMPLETED',
  ];
  const idx = order.indexOf(current);
  if (idx === -1 || idx >= order.length - 1) return null;
  return order[idx + 1];
}

export function estimateRouteDistanceKm(pickup: string, drop: string): number {
  const key = `${pickup.trim().toLowerCase()}|${drop.trim().toLowerCase()}`;
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) % 10000;
  }
  // Produce a realistic urban corridor distance between 4.2 km and 21.8 km
  return Number((4.2 + (hash % 176) / 10).toFixed(1));
}

export function normalizeRideOtp(input: unknown): string {
  if (typeof input !== 'string' && typeof input !== 'number') return '';
  return String(input).replace(/\D/g, '').slice(0, 4);
}

export function getRidePickupOtp(ride: { id: string; rideOtp?: string | null }): string {
  const explicit = normalizeRideOtp(ride.rideOtp);
  if (explicit.length === 4) return explicit;
  const fromId = ride.id.replace(/\D/g, '') || '4829';
  return fromId.slice(-4).padStart(4, '0');
}

export function verifyRideStartPin(expectedOtp: string, submittedOtp: unknown): boolean {
  const expected = normalizeRideOtp(expectedOtp);
  const submitted = normalizeRideOtp(submittedOtp);
  return expected.length === 4 && submitted.length === 4 && submitted === expected;
}

export function extractPinFromMessage(text: string): string | null {
  const match = text.match(/\b(?:pin|otp|code)\s*(?:is|:|=|-)?\s*(\d{4})\b/i);
  if (match?.[1]) return match[1];
  const bare = text.match(/^\s*(\d{4})\s*$/);
  return bare?.[1] ?? null;
}

function approxMetersBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function validateBookingLocations(input: {
  pickup: string;
  drop: string;
  pickupCoords?: { lat: number; lng: number } | null;
  dropCoords?: { lat: number; lng: number } | null;
}): { ok: true } | { ok: false; field: 'pickup' | 'drop' | 'both'; error: string } {
  const cleanPickup = input.pickup.trim();
  const cleanDrop = input.drop.trim();

  if (!input.pickupCoords && cleanPickup.length < 3) {
    return {
      ok: false,
      field: 'pickup',
      error: 'Allow GPS, pin pickup on the map, or enter a pickup location first.',
    };
  }
  if (!input.dropCoords && cleanDrop.length < 3) {
    return {
      ok: false,
      field: 'drop',
      error: 'Search a drop location or move the drop pin on the map.',
    };
  }
  if (cleanPickup && cleanDrop && cleanPickup.toLowerCase() === cleanDrop.toLowerCase()) {
    return {
      ok: false,
      field: 'both',
      error: 'Pickup and drop locations cannot be the same. Move or choose a different destination.',
    };
  }
  if (input.pickupCoords && input.dropCoords) {
    if (approxMetersBetween(input.pickupCoords, input.dropCoords) < 50) {
      return {
        ok: false,
        field: 'both',
        error: 'Pickup and drop pins are too close together (< 50 m). Choose a different destination.',
      };
    }
  }
  return { ok: true };
}

export function isDuplicateActiveRide(
  rides: ReadonlyArray<{
    riderId: string;
    pickup: string;
    drop: string;
    status: RideLifecycleStatus;
  }>,
  riderId: string,
  pickup: string,
  drop: string
): boolean {
  const p = pickup.trim().toLowerCase();
  const d = drop.trim().toLowerCase();
  if (!p || !d) return false;
  return rides.some(
    (r) =>
      r.riderId === riderId &&
      !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(r.status) &&
      r.pickup.trim().toLowerCase() === p &&
      r.drop.trim().toLowerCase() === d
  );
}

export function getPassengerLimitsForRide(
  rideType: RideKind,
  vehicleType: VehicleKind
): { min: number; max: number } {
  if (vehicleType === 'bike' || rideType === 'bike') return { min: 1, max: 1 };
  if (rideType === 'shared') return { min: 1, max: 2 };
  return { min: 1, max: 4 };
}



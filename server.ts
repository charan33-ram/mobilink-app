import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { getDb, saveDb, pushNotification, AVATAR_MAYA } from './server/store.ts';
import {
  calculateConfirmationWindowSeconds,
  calculateSmartFare,
  calculateTrustScore,
  estimateRouteDistanceKm,
  getRidePickupOtp,
  isDuplicateActiveRide,
  isLegitimateCancellationReason,
  normalizeRideOtp,
  rankCaptains,
  validateBookingLocations,
  verifyRideStartPin,
} from './src/utils/mobilinkEngine.ts';
import {
  cleanGeocodeAddress,
  estimateEtaMinutes,
  haversineDistanceKm,
  isActiveTrackingStatus,
  resolveDirectoryCoords,
  sanitizeGeoPoint,
} from './src/utils/liveLocation.ts';
import type { GeoPoint, PublicCaptainProfile, RideKind, RideLifecycleStatus, RideRecord, UserAccount, VehicleKind } from './src/types/mobilink.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const TOKEN_SECRET = process.env.MOBILINK_JWT_SECRET || crypto.randomBytes(32).toString('hex');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Shared server-side client for Gemini Interactions API
const ai = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Live Speech-to-Speech Translation (gemini-4-live-translate)
export const liveAi = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// In-memory captain booking locks to prevent duplicate simultaneous confirmed rides
const captainBookingLock = new Set<string>();

function signToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    return typeof parsed.uid === 'string' ? parsed.uid : null;
  } catch {
    return null;
  }
}

function resolveUser(req: express.Request): UserAccount {
  const db = getDb();
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const uid = verifyToken(bearer);
  const found = uid ? db.users.find((u) => u.id === uid) : undefined;
  return found ?? db.users[0];
}

function serializeUser(user: UserAccount) {
  return {
    ...user,
    riderTrust: calculateTrustScore(user.riderStats),
    captainTrust: calculateTrustScore(user.captainStats),
  };
}

function buildCaptainProfiles(
  excludeUserId?: string,
  pickup = '',
  drop = '',
  pickupCoords?: { lat: number; lng: number }
): PublicCaptainProfile[] {
  const db = getDb();
  const seedDistances = [1.3, 2.2, 3.1, 1.8, 2.6, 4.0];
  const seedEtas = [4, 7, 9, 5, 8, 12];
  const seedCompat = [95, 89, 84, 92, 87, 78];

  return db.users
    .filter((u) => u.captain && u.id !== excludeUserId && !u.suspended)
    .map((u, idx) => {
      const cap = u.captain!;
      const matchesPickup =
        pickup && cap.preferredLocations.some((l) => l.toLowerCase().includes(pickup.toLowerCase().split(' ')[0]));
      const matchesDrop =
        drop && cap.preferredLocations.some((l) => l.toLowerCase().includes(drop.toLowerCase().split(' ')[0]));
      const compatBoost = (matchesPickup ? 4 : 0) + (matchesDrop ? 4 : 0);

      const hasRealDist = Boolean(pickupCoords && cap.lastLocation);
      const realDist =
        hasRealDist && pickupCoords && cap.lastLocation
          ? haversineDistanceKm(cap.lastLocation, pickupCoords)
          : undefined;
      const pickupDistanceKm =
        typeof realDist === 'number' ? Number(realDist.toFixed(1)) : seedDistances[idx % seedDistances.length];
      const etaMinutes =
        typeof realDist === 'number'
          ? estimateEtaMinutes(realDist, 'moderate')
          : seedEtas[idx % seedEtas.length];

      return {
        id: u.id,
        fullName: u.fullName,
        phone: u.phone,
        avatarUrl: u.avatarUrl,
        vehicleType: cap.vehicleType,
        vehicleModel: cap.vehicleModel,
        registrationNumber: cap.registrationNumber,
        seatsAvailable: cap.seatsAvailable,
        preferredLocations: cap.preferredLocations,
        workingHours: cap.workingHours,
        maxPickupDistanceKm: cap.maxPickupDistanceKm,
        online: cap.online,
        verificationStatus: cap.verificationStatus,
        pickupDistanceKm,
        etaMinutes,
        routeCompatibilityPct: Math.min(99, seedCompat[idx % seedCompat.length] + compatBoost),
        trustScore: calculateTrustScore(u.captainStats),
        recentReviews: db.reviews.filter((r) => r.toUserId === u.id && r.targetRole === 'captain').slice(0, 3),
        lastLocation: cap.lastLocation,
      };
    });
}

// Active WebSocket subscribers for live location streaming, keyed by userId
const liveLocationClients = new Map<string, Set<WebSocket>>();

function broadcastToUsers(userIds: Array<string | undefined>, payload: Record<string, unknown>) {
  const uniqueIds = new Set(userIds.filter((id): id is string => Boolean(id)));
  const serialized = JSON.stringify(payload);
  for (const uid of uniqueIds) {
    const sockets = liveLocationClients.get(uid);
    if (!sockets) continue;
    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(serialized);
      }
    }
  }
}

function broadcastRideLocationUpdate(ride: RideRecord, type: 'ride_location' | 'location_stopped', role?: 'rider' | 'captain', point?: GeoPoint) {
  broadcastToUsers([ride.riderId, ride.captainId], {
    type,
    rideId: ride.id,
    status: ride.status,
    role,
    point,
    locationSharingActive: Boolean(ride.locationSharingActive),
    liveDistanceKm: ride.liveDistanceKm,
    etaMinutesLive: ride.etaMinutesLive,
    updatedAt: ride.updatedAt,
  });
}

function getExpectedRideOtp(ride: RideRecord): string {
  return getRidePickupOtp(ride);
}

function serializeRideForUser(ride: RideRecord, user: UserAccount): RideRecord {
  return user.id === ride.captainId && user.id !== ride.riderId
    ? { ...ride, rideOtp: undefined }
    : ride;
}

function isRideParticipant(user: UserAccount, ride: RideRecord): boolean {
  return Boolean(user.isAdmin || user.id === ride.riderId || (ride.captainId && user.id === ride.captainId));
}

const app = express();
app.use(express.json({ limit: '4mb' }));

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    mapsConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY),
    liveLocationWsPath: '/ws/live-location',
    otpMode: 'development',
  });
});

// ---------------- GOOGLE GEOCODING REST PROXY ----------------
// Avoids legacy browser google.maps.Geocoder (LegacyApiNotActivatedMapError) and CORS blocks,
// and keeps the Maps API key server-side for REST calls.
function getServerMapsApiKey(): string {
  return (process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
}

function parseFiniteCoord(raw: unknown, min: number, max: number): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Number(n.toFixed(6));
}

function isGeocodeQuotaPayload(httpStatus: number, status?: unknown, message?: unknown): boolean {
  const s = String(status ?? '');
  const m = String(message ?? '');
  return (
    httpStatus === 429 ||
    s === 'OVER_QUERY_LIMIT' ||
    s === 'RESOURCE_EXHAUSTED' ||
    m.includes('RESOURCE_EXHAUSTED') ||
    m.includes('OVER_QUERY_LIMIT')
  );
}

app.get('/api/geocode/reverse', async (req, res) => {
  const apiKey = getServerMapsApiKey();
  if (!apiKey) {
    res.status(503).json({ error: 'Google Maps API key is not configured.' });
    return;
  }
  const lat = parseFiniteCoord(req.query.lat, -90, 90);
  const lng = parseFiniteCoord(req.query.lng, -180, 180);
  if (lat === null || lng === null) {
    res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
    return;
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${lat},${lng}`);
    url.searchParams.set('language', 'en');
    url.searchParams.set('key', apiKey);

    const upstream = await fetch(url.toString());
    const data = (await upstream.json().catch(() => ({}))) as {
      status?: string;
      error_message?: string;
      results?: Array<{ formatted_address?: string }>;
    };

    if (isGeocodeQuotaPayload(upstream.status, data.status, data.error_message)) {
      res.status(429).json({ error: 'Google Maps geocoding quota reached.', quotaExceeded: true });
      return;
    }

    if (data.status === 'ZERO_RESULTS') {
      res.json({ address: null, coords: { lat, lng } });
      return;
    }

    if (!upstream.ok || data.status !== 'OK') {
      res.status(502).json({ error: data.error_message || `Geocoding failed (${data.status || upstream.status}).` });
      return;
    }

    const best = data.results?.[0]?.formatted_address;
    if (!best) {
      res.json({ address: null, coords: { lat, lng } });
      return;
    }
    const cleaned = cleanGeocodeAddress(best) || best;
    res.json({ address: cleaned, coords: { lat, lng } });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to reach geocoding service.' });
  }
});

app.get('/api/geocode/forward', async (req, res) => {
  const apiKey = getServerMapsApiKey();
  if (!apiKey) {
    res.status(503).json({ error: 'Google Maps API key is not configured.' });
    return;
  }
  const query = String(req.query.q || '').trim();
  if (query.length < 3 || query.length > 200) {
    res.status(400).json({ error: 'Query parameter q must be between 3 and 200 characters.' });
    return;
  }

  const biasLat = parseFiniteCoord(req.query.lat, -90, 90);
  const biasLng = parseFiniteCoord(req.query.lng, -180, 180);

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', query);
    url.searchParams.set('region', 'in');
    url.searchParams.set('language', 'en');
    if (biasLat !== null && biasLng !== null) {
      const delta = 0.25;
      url.searchParams.set(
        'bounds',
        `${(biasLat - delta).toFixed(4)},${(biasLng - delta).toFixed(4)}|${(biasLat + delta).toFixed(4)},${(biasLng + delta).toFixed(4)}`
      );
    }
    url.searchParams.set('key', apiKey);

    const upstream = await fetch(url.toString());
    const data = (await upstream.json().catch(() => ({}))) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };

    if (isGeocodeQuotaPayload(upstream.status, data.status, data.error_message)) {
      res.status(429).json({ error: 'Google Maps geocoding quota reached.', quotaExceeded: true });
      return;
    }

    if (data.status === 'ZERO_RESULTS') {
      res.json({ address: null, coords: null });
      return;
    }

    if (!upstream.ok || data.status !== 'OK') {
      res.status(502).json({ error: data.error_message || `Geocoding failed (${data.status || upstream.status}).` });
      return;
    }

    const best = data.results?.[0];
    const loc = best?.geometry?.location;
    if (!best || typeof loc?.lat !== 'number' || typeof loc?.lng !== 'number') {
      res.json({ address: null, coords: null });
      return;
    }
    const cleaned = cleanGeocodeAddress(best.formatted_address || query) || query;
    res.json({
      address: cleaned,
      coords: {
        lat: Number(loc.lat.toFixed(6)),
        lng: Number(loc.lng.toFixed(6)),
      },
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to reach geocoding service.' });
  }
});

// ---------------- AUTH & OTP ----------------
app.post('/api/auth/request-otp', (req, res) => {
  const db = getDb();
  const { phone, fullName, avatarUrl, currentLocation, locationPermission, notificationPermission, emergencyName, emergencyPhone } =
    req.body ?? {};
  const cleanPhone = String(phone || '').trim();
  if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 8) {
    res.status(400).json({ error: 'Please enter a valid mobile number (at least 8 digits).' });
    return;
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  db.otps[cleanPhone] = {
    phone: cleanPhone,
    otp,
    fullName: fullName ? String(fullName).trim() : undefined,
    avatarUrl: typeof avatarUrl === 'string' && avatarUrl ? avatarUrl : undefined,
    currentLocation: currentLocation ? String(currentLocation).trim() : 'Hitech City Cyber Towers',
    locationPermission: Boolean(locationPermission),
    notificationPermission: Boolean(notificationPermission),
    emergencyName: emergencyName ? String(emergencyName).trim() : undefined,
    emergencyPhone: emergencyPhone ? String(emergencyPhone).trim() : undefined,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  saveDb(db);

  res.json({
    sent: true,
    phone: cleanPhone,
    devOtp: otp, // Development-mode OTP clearly labeled in UI
    message: 'Development-mode OTP generated. Enter it to verify your mobile number.',
  });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const db = getDb();
  const { phone, otp } = req.body ?? {};
  const cleanPhone = String(phone || '').trim();
  const challenge = db.otps[cleanPhone];

  if (!challenge || challenge.otp !== String(otp || '').trim() || Date.now() > challenge.expiresAt) {
    res.status(400).json({ error: 'Invalid or expired OTP. Please check the 6-digit code.' });
    return;
  }

  let user = db.users.find((u) => u.phone.replace(/\D/g, '') === cleanPhone.replace(/\D/g, ''));
  if (!user) {
    const newId = `user-${Date.now()}`;
    user = {
      id: newId,
      fullName: challenge.fullName || 'MOBILINK Commuter',
      phone: cleanPhone,
      avatarUrl: challenge.avatarUrl || AVATAR_MAYA,
      currentLocation: challenge.currentLocation || 'Hitech City Cyber Towers',
      locationPermission: Boolean(challenge.locationPermission),
      notificationPermission: Boolean(challenge.notificationPermission),
      activeMode: 'rider',
      createdAt: new Date().toISOString(),
      preferredLanguage: 'hi',
      emergencyContacts: challenge.emergencyPhone
        ? [
            {
              id: `ec-${Date.now()}`,
              name: challenge.emergencyName || 'Emergency Contact',
              relation: 'Primary',
              phone: challenge.emergencyPhone,
            },
          ]
        : [],
      favouriteCaptainIds: [],
      riderStats: {
        acceptedRides: 0,
        completedRides: 0,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 0,
        totalTrackedEvents: 0,
        verifiedRatingsSum: 0,
        verifiedRatingsCount: 0,
        systemDefaultRatingsCount: 0,
      },
      captainStats: {
        acceptedRides: 0,
        completedRides: 0,
        legitimateCancellations: 0,
        unjustifiedCancellations: 0,
        onTimeEvents: 0,
        totalTrackedEvents: 0,
        verifiedRatingsSum: 0,
        verifiedRatingsCount: 0,
        systemDefaultRatingsCount: 0,
      },
    };
    db.users.push(user);
    pushNotification(
      db,
      user.id,
      'Welcome to MOBILINK',
      'Your account is verified. Choose Captain or Rider mode to begin.',
      'system'
    );
  } else {
    if (challenge.fullName) user.fullName = challenge.fullName;
    if (challenge.avatarUrl) user.avatarUrl = challenge.avatarUrl;
    if (challenge.currentLocation) user.currentLocation = challenge.currentLocation;
    user.locationPermission = Boolean(challenge.locationPermission);
    user.notificationPermission = Boolean(challenge.notificationPermission);
  }

  delete db.otps[cleanPhone];
  saveDb(db);

  res.json({
    token: signToken(user.id),
    user: serializeUser(user),
  });
});

// Quick demo login for seamless exploration
app.post('/api/auth/demo', (_req, res) => {
  const db = getDb();
  const demo = db.users[0];
  res.json({
    token: signToken(demo.id),
    user: serializeUser(demo),
  });
});

app.get('/api/bootstrap', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  res.json({
    user: serializeUser(user),
    pricingConfig: db.pricingConfig,
    savedRoutes: db.savedRoutes.filter((r) => r.userId === user.id || user.id === db.users[0].id),
    notifications: db.notifications.filter((n) => n.userId === user.id || n.userId === db.users[0].id),
    reviews: db.reviews.slice(0, 30),
    rides: db.rides.map((r) => serializeRideForUser(r, user)),
    captains: buildCaptainProfiles(undefined),
  });
});

app.post('/api/auth/switch-role', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const { mode } = req.body ?? {};
  if (!['rider', 'captain', 'admin'].includes(mode)) {
    res.status(400).json({ error: 'Invalid mode.' });
    return;
  }
  user.activeMode = mode;
  saveDb(db);
  res.json({ user: serializeUser(user) });
});

app.put('/api/auth/profile', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const { fullName, currentLocation, avatarUrl, emergencyContacts, preferredLanguage, locationPermission, notificationPermission } =
    req.body ?? {};

  if (typeof fullName === 'string' && fullName.trim()) user.fullName = fullName.trim();
  if (typeof currentLocation === 'string' && currentLocation.trim()) user.currentLocation = currentLocation.trim();
  if (typeof avatarUrl === 'string') user.avatarUrl = avatarUrl;
  if (Array.isArray(emergencyContacts)) user.emergencyContacts = emergencyContacts;
  if (typeof preferredLanguage === 'string') user.preferredLanguage = preferredLanguage;
  if (typeof locationPermission === 'boolean') user.locationPermission = locationPermission;
  if (typeof notificationPermission === 'boolean') user.notificationPermission = notificationPermission;
  saveDb(db);

  res.json({ user: serializeUser(user) });
});

app.post('/api/auth/captain-register', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const {
    vehicleType,
    registrationNumber,
    vehicleModel,
    licenceNumber,
    seatsAvailable,
    preferredLocations,
    workingHours,
    maxPickupDistanceKm,
  } = req.body ?? {};

  if (!registrationNumber?.trim() || !vehicleModel?.trim() || !licenceNumber?.trim()) {
    res.status(400).json({ error: 'Vehicle model, registration number, and driving licence are required.' });
    return;
  }

  user.captain = {
    vehicleType: vehicleType === 'bike' ? 'bike' : 'car',
    registrationNumber: String(registrationNumber).trim().toUpperCase(),
    vehicleModel: String(vehicleModel).trim(),
    licenceNumber: String(licenceNumber).trim().toUpperCase(),
    seatsAvailable: Math.max(1, Math.min(6, Number(seatsAvailable) || (vehicleType === 'bike' ? 1 : 3))),
    preferredLocations: Array.isArray(preferredLocations)
      ? preferredLocations.filter(Boolean).map(String)
      : [user.currentLocation],
    workingHours: String(workingHours || '08:00 AM – 08:00 PM'),
    maxPickupDistanceKm: Math.max(2, Math.min(20, Number(maxPickupDistanceKm) || 8)),
    online: user.captain?.online ?? true,
    verificationStatus: user.captain?.verificationStatus === 'verified' ? 'verified' : 'pending',
    earningsToday: user.captain?.earningsToday ?? 0,
    earningsWeek: user.captain?.earningsWeek ?? 0,
    earningsMonth: user.captain?.earningsMonth ?? 0,
    pendingPayout: user.captain?.pendingPayout ?? 0,
  };
  user.activeMode = 'captain';
  pushNotification(
    db,
    user.id,
    'Captain Profile Updated',
    `${user.captain.vehicleModel} (${user.captain.registrationNumber}) saved. Status: ${user.captain.verificationStatus}.`,
    'system'
  );
  saveDb(db);
  res.json({ user: serializeUser(user) });
});

app.post('/api/captain/availability', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  if (!user.captain) {
    res.status(400).json({ error: 'Register your vehicle first before updating Captain availability.' });
    return;
  }
  const { online, workingHours, maxPickupDistanceKm, preferredLocations } = req.body ?? {};
  if (typeof online === 'boolean') user.captain.online = online;
  if (typeof workingHours === 'string' && workingHours.trim()) user.captain.workingHours = workingHours.trim();
  if (typeof maxPickupDistanceKm === 'number') {
    user.captain.maxPickupDistanceKm = Math.max(2, Math.min(20, maxPickupDistanceKm));
  }
  if (Array.isArray(preferredLocations)) {
    user.captain.preferredLocations = preferredLocations.map(String).filter(Boolean);
  }
  saveDb(db);
  res.json({ user: serializeUser(user) });
});

app.post('/api/location/me', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const point = sanitizeGeoPoint(req.body);
  if (!point) {
    res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    return;
  }

  user.currentLat = point.lat;
  user.currentLng = point.lng;
  user.locationAccuracy = point.accuracy;
  user.locationUpdatedAt = point.updatedAt;
  user.locationPermission = true;
  if (typeof req.body?.currentLocation === 'string' && req.body.currentLocation.trim()) {
    user.currentLocation = req.body.currentLocation.trim();
  }
  if (user.captain) {
    user.captain.lastLocation = point;
  }
  saveDb(db);
  res.json({ ok: true, location: point, user: serializeUser(user) });
});

app.post('/api/rides/:id/location', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  if (!isRideParticipant(user, ride)) {
    res.status(403).json({ error: 'You are not authorized to share location on this ride.' });
    return;
  }
  if (!isActiveTrackingStatus(ride.status)) {
    res.status(409).json({ error: 'Live location sharing is only available while a ride is active.' });
    return;
  }
  const point = sanitizeGeoPoint(req.body);
  if (!point) {
    res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    return;
  }

  const requestedRole = req.body?.role === 'captain' || req.body?.role === 'rider' ? req.body.role : undefined;
  const role: 'rider' | 'captain' =
    requestedRole ??
    (user.id === ride.captainId ? 'captain' : user.id === ride.riderId ? 'rider' : user.activeMode === 'captain' ? 'captain' : 'rider');

  if (role === 'captain') {
    ride.captainLiveLocation = point;
    if (user.captain) user.captain.lastLocation = point;
  } else {
    ride.riderLiveLocation = point;
    user.currentLat = point.lat;
    user.currentLng = point.lng;
    user.locationAccuracy = point.accuracy;
    user.locationUpdatedAt = point.updatedAt;
    user.locationPermission = true;
  }

  ride.locationSharingActive = true;
  ride.updatedAt = new Date().toISOString();

  // Compute live distance and ETA relative to pickup (before boarding) or drop (during trip)
  const capPt = ride.captainLiveLocation;
  const targetPt =
    ride.status === 'IN_PROGRESS'
      ? ride.dropCoords ?? resolveDirectoryCoords(ride.drop)
      : ride.riderLiveLocation ?? ride.pickupCoords ?? resolveDirectoryCoords(ride.pickup);

  if (capPt && targetPt) {
    const dist = haversineDistanceKm(capPt, targetPt);
    ride.liveDistanceKm = Number(dist.toFixed(2));
    ride.etaMinutesLive = estimateEtaMinutes(dist, ride.trafficLevel);
  }

  saveDb(db);
  broadcastRideLocationUpdate(ride, 'ride_location', role, point);
  res.json({ ok: true, ride, role, point });
});

app.post('/api/rides/:id/location/stop', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  if (!isRideParticipant(user, ride)) {
    res.status(403).json({ error: 'You are not authorized to modify location sharing on this ride.' });
    return;
  }
  ride.locationSharingActive = false;
  ride.updatedAt = new Date().toISOString();
  saveDb(db);
  broadcastRideLocationUpdate(ride, 'location_stopped');
  res.json({ ok: true, ride });
});

// ---------------- SMART MATCHING & PRICING ----------------
app.post('/api/pricing/estimate', (req, res) => {
  const db = getDb();
  const { pickup, drop, pickupCoords, dropCoords, vehicleType, rideType, passengers, trafficLevel, weather } = req.body ?? {};
  const pPt = sanitizeGeoPoint(pickupCoords) ?? resolveDirectoryCoords(String(pickup || ''));
  const dPt = sanitizeGeoPoint(dropCoords) ?? resolveDirectoryCoords(String(drop || ''));
  const distanceKm =
    pPt && dPt
      ? Math.max(1, Number((haversineDistanceKm(pPt, dPt) * 1.22).toFixed(1)))
      : estimateRouteDistanceKm(String(pickup || 'A'), String(drop || 'B'));
  const fare = calculateSmartFare({
    distanceKm,
    vehicleType: vehicleType === 'bike' ? 'bike' : 'car',
    rideType: (rideType as RideKind) || 'car',
    passengers: Math.max(1, Number(passengers) || 1),
    trafficLevel: trafficLevel || 'moderate',
    weather: weather || 'clear',
    hourOfDay: new Date().getHours(),
    config: db.pricingConfig,
  });
  const durationMinutes = Math.round(
    distanceKm * (trafficLevel === 'heavy' ? 3.8 : trafficLevel === 'moderate' ? 2.8 : 2.1)
  );
  res.json({ distanceKm, durationMinutes, fare });
});

app.post('/api/captains/match', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const {
    pickup,
    drop,
    pickupCoords,
    dropCoords,
    vehicleType,
    rideType,
    passengers,
    trafficLevel,
    weather,
    rejectedIds,
    routeDistanceKm,
    routeDurationMinutes,
  } = req.body ?? {};
  const pickupText = String(pickup || '').trim();
  const dropText = String(drop || '').trim();
  const pPt = sanitizeGeoPoint(pickupCoords) ?? resolveDirectoryCoords(pickupText);
  const dPt = sanitizeGeoPoint(dropCoords) ?? resolveDirectoryCoords(dropText);
  const hasBothEndpoints = Boolean((pPt || pickupText.length >= 3) && (dPt || dropText.length >= 3));
  const endpointsDiffer =
    !hasBothEndpoints
      ? false
      : validateBookingLocations({
          pickup: pickupText,
          drop: dropText,
          pickupCoords: pPt,
          dropCoords: dPt,
        }).ok;
  const rawRouteKm = Number(routeDistanceKm);
  const validRouteKm =
    Number.isFinite(rawRouteKm) && rawRouteKm >= 0.1 && rawRouteKm <= 500 ? Number(rawRouteKm.toFixed(1)) : null;
  const distanceKm =
    hasBothEndpoints && endpointsDiffer
      ? validRouteKm ??
        (pPt && dPt
          ? Math.max(0.5, Number((haversineDistanceKm(pPt, dPt) * 1.22).toFixed(1)))
          : estimateRouteDistanceKm(pickupText, dropText))
      : 0;
  const rawRouteMin = Number(routeDurationMinutes);
  const validRouteMin =
    Number.isFinite(rawRouteMin) && rawRouteMin >= 1 && rawRouteMin <= 1440 ? Math.round(rawRouteMin) : null;
  const durationMinutes =
    distanceKm > 0
      ? validRouteMin ??
        Math.max(1, Math.round(distanceKm * (trafficLevel === 'heavy' ? 3.8 : trafficLevel === 'moderate' ? 2.8 : 2.1)))
      : 0;

  const candidates = buildCaptainProfiles(
    user.id,
    pickupText,
    dropText,
    pPt ? { lat: pPt.lat, lng: pPt.lng } : undefined
  );

  const ranked = rankCaptains(candidates, {
    vehicleType: vehicleType === 'bike' || vehicleType === 'car' ? vehicleType : undefined,
    passengersNeeded: Math.max(1, Number(passengers) || 1),
    rejectedIds: Array.isArray(rejectedIds) ? rejectedIds : [],
    distanceKm: distanceKm > 0 ? distanceKm : 1,
    rideType: (rideType as RideKind) || 'car',
    trafficLevel: trafficLevel || 'moderate',
    weather: weather || 'clear',
    pricingConfig: db.pricingConfig,
  });

  const fare =
    distanceKm > 0
      ? calculateSmartFare({
          distanceKm,
          vehicleType: vehicleType === 'bike' ? 'bike' : 'car',
          rideType: (rideType as RideKind) || 'car',
          passengers: Math.max(1, Number(passengers) || 1),
          trafficLevel: trafficLevel || 'moderate',
          weather: weather || 'clear',
          hourOfDay: new Date().getHours(),
          config: db.pricingConfig,
        })
      : null;

  res.json({ distanceKm, durationMinutes, fare, captains: ranked });
});

// ---------------- RIDES LIFECYCLE ----------------
app.get('/api/rides', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  res.json({ rides: db.rides.map((r) => serializeRideForUser(r, user)) });
});

app.post('/api/rides/request', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const {
    pickup,
    drop,
    pickupCoords,
    dropCoords,
    vehicleType,
    rideType,
    passengers,
    scheduledAt,
    preferredCaptainId,
    trafficLevel,
    weather,
  } = req.body ?? {};

  const pickupText = String(pickup || '').trim();
  const dropText = String(drop || '').trim();
  const pPt = sanitizeGeoPoint(pickupCoords) ?? resolveDirectoryCoords(pickupText);
  const dPt = sanitizeGeoPoint(dropCoords) ?? resolveDirectoryCoords(dropText);

  const locCheck = validateBookingLocations({
    pickup: pickupText,
    drop: dropText,
    pickupCoords: pPt,
    dropCoords: dPt,
  });
  if (!locCheck.ok) {
    res.status(400).json({ error: locCheck.error });
    return;
  }

  if (isDuplicateActiveRide(db.rides, user.id, pickupText, dropText)) {
    res.status(409).json({
      error: 'You already have an active ride for this exact pickup and drop. Track or cancel it before rebooking.',
    });
    return;
  }

  const vType: VehicleKind = vehicleType === 'bike' ? 'bike' : 'car';
  const rType: RideKind = ['bike', 'car', 'shared', 'custom'].includes(rideType) ? rideType : vType;
  const maxPax = vType === 'bike' ? 1 : rType === 'shared' ? 2 : 4;
  const pax = Math.max(1, Math.min(maxPax, Number(passengers) || 1));
  const tLevel = ['light', 'moderate', 'heavy'].includes(trafficLevel) ? trafficLevel : 'moderate';
  const wx = weather === 'rain' ? 'rain' : 'clear';
  const distanceKm =
    pPt && dPt
      ? Math.max(1, Number((haversineDistanceKm(pPt, dPt) * 1.22).toFixed(1)))
      : estimateRouteDistanceKm(pickup, drop);
  const durationMinutes = Math.round(distanceKm * (tLevel === 'heavy' ? 3.8 : tLevel === 'moderate' ? 2.8 : 2.1));

  const ranked = rankCaptains(
    buildCaptainProfiles(user.id, pickup, drop, pPt ? { lat: pPt.lat, lng: pPt.lng } : undefined),
    {
    vehicleType: vType,
    passengersNeeded: pax,
    distanceKm,
    rideType: rType,
    trafficLevel: tLevel,
    weather: wx,
    pricingConfig: db.pricingConfig,
  });

  const chosen =
    (preferredCaptainId && ranked.find((c) => c.id === preferredCaptainId)) || ranked[0];

  if (!chosen) {
    res.status(409).json({ error: 'No matching online captains are available for this vehicle type and seat count.' });
    return;
  }

  if (captainBookingLock.has(chosen.id)) {
    res.status(409).json({ error: `${chosen.fullName} just received another lock. Please pick the next captain.` });
    return;
  }

  const fareBreakdown = calculateSmartFare({
    distanceKm,
    vehicleType: vType,
    rideType: rType,
    passengers: pax,
    trafficLevel: tLevel,
    weather: wx,
    hourOfDay: new Date().getHours(),
    config: db.pricingConfig,
  });

  const windowSec = calculateConfirmationWindowSeconds({
    pickupDistanceKm: chosen.pickupDistanceKm,
    trafficLevel: tLevel,
    demandHigh: tLevel === 'heavy',
  });

  const savedMatch = db.savedRoutes.find(
    (rt) =>
      rt.pickup.toLowerCase().includes(pickup.toLowerCase().split(' ')[0]) &&
      rt.drop.toLowerCase().includes(drop.toLowerCase().split(' ')[0])
  );

  const now = new Date().toISOString();
  const ride: RideRecord = {
    id: `ML-${Math.floor(1000 + Math.random() * 8999)}`,
    riderId: user.id,
    riderName: user.fullName,
    riderAvatar: user.avatarUrl,
    riderPhone: user.phone,
    riderTrustScore: calculateTrustScore(user.riderStats).total,
    riderRating: calculateTrustScore(user.riderStats).verifiedStarAverage || 4.8,
    captainId: chosen.id,
    captainName: chosen.fullName,
    captainAvatar: chosen.avatarUrl,
    captainPhone: chosen.phone,
    captainVehicleModel: chosen.vehicleModel,
    captainPlate: chosen.registrationNumber,
    captainTrustScore: chosen.trustScore.total,
    captainRating: chosen.trustScore.verifiedStarAverage || 4.8,
    pickup: String(pickup).trim(),
    drop: String(drop).trim(),
    ...(pPt ? { pickupCoords: { lat: pPt.lat, lng: pPt.lng } } : {}),
    ...(dPt ? { dropCoords: { lat: dPt.lat, lng: dPt.lng } } : {}),
    ...(chosen.lastLocation ? { captainLiveLocation: chosen.lastLocation } : {}),
    locationSharingActive: Boolean(chosen.lastLocation),
    rideOtp: String(Math.floor(1000 + Math.random() * 9000)),
    vehicleType: vType,
    rideType: rType,
    passengers: pax,
    scheduledAt: String(scheduledAt || 'Today · Now'),
    distanceKm,
    durationMinutes,
    trafficLevel: tLevel,
    weather: wx,
    status: 'ACCEPTED',
    confirmationWindowSeconds: windowSec,
    confirmationDeadlineIso: new Date(Date.now() + windowSec * 1000).toISOString(),
    rejectedCaptainIds: [],
    reassignmentCount: 0,
    fareBreakdown,
    paymentStatus: 'pending',
    isCustomRouteMatch: Boolean(savedMatch),
    routeLabel: savedMatch?.label,
    messages: [
      {
        id: `msg-${Date.now()}`,
        senderId: 'system',
        senderName: 'MOBILINK Dispatch',
        senderRole: 'system',
        text: `Matched with ${chosen.fullName} (Trust ${chosen.trustScore.total}/100 · ${chosen.vehicleModel}). Dynamic confirmation window: ${Math.round(windowSec / 60)} min.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  captainBookingLock.add(chosen.id);
  setTimeout(() => captainBookingLock.delete(chosen.id), 4000);

  db.rides.unshift(ride);
  pushNotification(
    db,
    user.id,
    `Captain Assigned · ${ride.id}`,
    `${chosen.fullName} (${chosen.registrationNumber}) matched for ₹${fareBreakdown.totalFare}. ETA ${chosen.etaMinutes} min.`,
    'ride'
  );
  saveDb(db);

  res.status(201).json({ ride });
});

app.post('/api/rides/:id/accept', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  if (ride.status !== 'OFFERED' && ride.status !== 'MATCHING' && ride.status !== 'REQUESTED') {
    res.status(409).json({ error: `Ride cannot be accepted in status ${ride.status}.` });
    return;
  }
  ride.status = 'ACCEPTED';
  ride.captainId = user.id;
  ride.captainName = user.fullName;
  ride.captainAvatar = user.avatarUrl;
  ride.captainPhone = user.phone;
  ride.captainVehicleModel = user.captain?.vehicleModel || 'Verified Vehicle';
  ride.captainPlate = user.captain?.registrationNumber || 'TS09 ML 8042';
  if (!ride.rideOtp) ride.rideOtp = getExpectedRideOtp(ride);
  ride.updatedAt = new Date().toISOString();
  user.captainStats.acceptedRides += 1;

  ride.messages.push({
    id: `msg-${Date.now()}`,
    senderId: 'system',
    senderName: 'MOBILINK',
    senderRole: 'system',
    text: `${user.fullName} accepted this ride. Expected earnings: ₹${ride.fareBreakdown.captainEarnings}.`,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  });

  pushNotification(db, user.id, `Ride Accepted · ${ride.id}`, `Pickup ${ride.pickup} → ${ride.drop}.`, 'ride');
  saveDb(db);
  res.json({ ride, user: serializeUser(user) });
});

app.post('/api/rides/:id/reject', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  if (ride.captainId && !ride.rejectedCaptainIds.includes(ride.captainId)) {
    ride.rejectedCaptainIds.push(ride.captainId);
  }
  const ranked = rankCaptains(buildCaptainProfiles(ride.riderId, ride.pickup, ride.drop), {
    vehicleType: ride.vehicleType,
    passengersNeeded: ride.passengers,
    rejectedIds: ride.rejectedCaptainIds,
    distanceKm: ride.distanceKm,
    rideType: ride.rideType,
    trafficLevel: ride.trafficLevel,
    weather: ride.weather,
    pricingConfig: db.pricingConfig,
  });
  const next = ranked[0];
  if (next) {
    ride.captainId = next.id;
    ride.captainName = next.fullName;
    ride.captainAvatar = next.avatarUrl;
    ride.captainPhone = next.phone;
    ride.captainVehicleModel = next.vehicleModel;
    ride.captainPlate = next.registrationNumber;
    ride.captainTrustScore = next.trustScore.total;
    ride.status = 'OFFERED';
    ride.reassignmentCount += 1;
    pushNotification(db, user.id, `Ride Reassigned · ${ride.id}`, `Automatically passed to next match ${next.fullName}.`, 'reassign');
  } else {
    ride.status = 'EXPIRED';
  }
  ride.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json({ ride });
});

app.post('/api/rides/:id/status', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  const { status, rideOtp } = req.body ?? {};
  const valid: RideLifecycleStatus[] = [
    'REQUESTED',
    'MATCHING',
    'OFFERED',
    'ACCEPTED',
    'CAPTAIN_ARRIVING',
    'ARRIVED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'EXPIRED',
  ];
  if (!valid.includes(status)) {
    res.status(400).json({ error: 'Invalid ride status.' });
    return;
  }

  // Require Rider's 4-digit pickup PIN when Captain starts the ride (even for seeded rides)
  const needsPinVerification =
    status === 'IN_PROGRESS' &&
    ride.status !== 'IN_PROGRESS' &&
    (user.activeMode === 'captain' || typeof rideOtp === 'string');

  if (needsPinVerification) {
    const expectedOtp = getExpectedRideOtp(ride);
    const submittedOtp = normalizeRideOtp(rideOtp);
    if (!verifyRideStartPin(expectedOtp, submittedOtp)) {
      const otherRideMatch = submittedOtp.length === 4
        ? db.rides.find(
            (r) =>
              r.id !== ride.id &&
              isActiveTrackingStatus(r.status) &&
              (r.riderId === user.id || r.captainId === user.id) &&
              verifyRideStartPin(getExpectedRideOtp(r), submittedOtp)
          )
        : undefined;
      const errorMsg = otherRideMatch
        ? `PIN ${submittedOtp} belongs to ride ${otherRideMatch.id} (${otherRideMatch.riderId === user.id ? 'your Rider trip' : otherRideMatch.riderName}), not ${ride.id} (${ride.riderName}). Tap "Ask Rider" to get the PIN for ${ride.id}.`
        : `Invalid 4-digit PIN for ride ${ride.id} (${ride.riderName}). Tap "Ask Rider" to confirm their pickup OTP.`;
      res.status(400).json({ error: errorMsg });
      return;
    }
    ride.rideOtp = expectedOtp;
  }

  const wasAlreadyCompleted = ride.status === 'COMPLETED';
  ride.status = status;
  ride.updatedAt = new Date().toISOString();

  if (needsPinVerification) {
    ride.messages.push({
      id: `msg-${Date.now()}`,
      senderId: 'system',
      senderName: 'MOBILINK',
      senderRole: 'system',
      text: 'Pickup PIN verified. Ride started!',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }

  if (status === 'COMPLETED' || status === 'CANCELLED' || status === 'EXPIRED') {
    ride.locationSharingActive = false;
  }

  if (status === 'COMPLETED' && !wasAlreadyCompleted) {
    ride.paymentStatus = 'paid';
    const rider = db.users.find((u) => u.id === ride.riderId);
    const captain = db.users.find((u) => u.id === ride.captainId);
    if (rider) {
      rider.riderStats.acceptedRides += 1;
      rider.riderStats.completedRides += 1;
      rider.riderStats.onTimeEvents += 1;
      rider.riderStats.totalTrackedEvents += 1;
    }
    if (captain) {
      if (captain.captainStats.acceptedRides < captain.captainStats.completedRides + 1) {
        captain.captainStats.acceptedRides += 1;
      }
      captain.captainStats.completedRides += 1;
      captain.captainStats.onTimeEvents += 1;
      captain.captainStats.totalTrackedEvents += 1;
      if (captain.captain) {
        captain.captain.earningsToday += ride.fareBreakdown.captainEarnings;
        captain.captain.earningsWeek += ride.fareBreakdown.captainEarnings;
        captain.captain.earningsMonth += ride.fareBreakdown.captainEarnings;
        captain.captain.pendingPayout += ride.fareBreakdown.captainEarnings;
      }
    }
    pushNotification(
      db,
      user.id,
      `Ride Completed · ${ride.id}`,
      `Receipt ready for ₹${ride.fareBreakdown.totalFare}. Please rate your ride.`,
      'rating'
    );
  }
  saveDb(db);
  if (!isActiveTrackingStatus(status)) {
    broadcastRideLocationUpdate(ride, 'location_stopped');
  }
  res.json({ ride, user: serializeUser(user) });
});

// Automatic Reassignment when Captain cancels or Rider cancels with reason
app.post('/api/rides/:id/cancel', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  const { reason, note, cancelledBy } = req.body ?? {};
  const cleanReason = String(reason || 'Other');
  const actor: 'rider' | 'captain' = cancelledBy === 'captain' ? 'captain' : 'rider';
  const isEmergency = isLegitimateCancellationReason(cleanReason);

  ride.cancellationReason = cleanReason;
  ride.cancellationNote = note ? String(note).trim() : undefined;
  ride.cancelledBy = actor;
  ride.isEmergencyCancellation = isEmergency;
  ride.updatedAt = new Date().toISOString();

  if (actor === 'captain') {
    const prevCaptainName = ride.captainName || 'Captain';
    if (ride.captainId) {
      if (!ride.rejectedCaptainIds.includes(ride.captainId)) {
        ride.rejectedCaptainIds.push(ride.captainId);
      }
      const capUser = db.users.find((u) => u.id === ride.captainId);
      if (capUser) {
        if (isEmergency) capUser.captainStats.legitimateCancellations += 1;
        else capUser.captainStats.unjustifiedCancellations += 1;
      }
    }

    // Automatically search and assign the next best available captain!
    const nextMatches = rankCaptains(
      buildCaptainProfiles(
        ride.riderId,
        ride.pickup,
        ride.drop,
        ride.pickupCoords ? { lat: ride.pickupCoords.lat, lng: ride.pickupCoords.lng } : undefined
      ),
      {
        vehicleType: ride.vehicleType,
        passengersNeeded: ride.passengers,
        rejectedIds: ride.rejectedCaptainIds,
        distanceKm: ride.distanceKm,
        rideType: ride.rideType,
        trafficLevel: ride.trafficLevel,
        weather: ride.weather,
        pricingConfig: db.pricingConfig,
      }
    );

    if (nextMatches.length > 0) {
      const replacement = nextMatches[0];
      ride.captainId = replacement.id;
      ride.captainName = replacement.fullName;
      ride.captainAvatar = replacement.avatarUrl;
      ride.captainPhone = replacement.phone;
      ride.captainVehicleModel = replacement.vehicleModel;
      ride.captainPlate = replacement.registrationNumber;
      ride.captainTrustScore = replacement.trustScore.total;
      ride.captainRating = replacement.trustScore.verifiedStarAverage || 4.8;
      ride.status = 'ACCEPTED';
      ride.reassignmentCount += 1;
      ride.confirmationDeadlineIso = new Date(Date.now() + ride.confirmationWindowSeconds * 1000).toISOString();

      ride.messages.push({
        id: `msg-${Date.now()}`,
        senderId: 'system',
        senderName: 'MOBILINK Reassign',
        senderRole: 'system',
        text: `${prevCaptainName} cancelled (${cleanReason}). Automatically reassigned to ${replacement.fullName} (Trust ${replacement.trustScore.total}/100 · ${replacement.vehicleModel}). Pickup & drop preserved.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });

      pushNotification(
        db,
        ride.riderId,
        `Replacement Captain Assigned · ${ride.id}`,
        `${prevCaptainName} cancelled (${cleanReason}). Reassigned automatically to ${replacement.fullName} (${replacement.etaMinutes} min ETA).`,
        'reassign'
      );
      saveDb(db);
      res.json({ ride, reassigned: true, replacement });
      return;
    }

    ride.status = 'CANCELLED';
    ride.paymentStatus = 'refunded';
    ride.locationSharingActive = false;
    saveDb(db);
    broadcastRideLocationUpdate(ride, 'location_stopped');
    res.json({ ride, reassigned: false });
    return;
  }

  // Rider cancelled
  ride.status = 'CANCELLED';
  ride.paymentStatus = 'refunded';
  ride.locationSharingActive = false;
  if (isEmergency) user.riderStats.legitimateCancellations += 1;
  else user.riderStats.unjustifiedCancellations += 1;
  pushNotification(
    db,
    ride.riderId,
    `Ride Cancelled · ${ride.id}`,
    `Reason: ${cleanReason}. ${isEmergency ? 'Legitimate emergency — zero trust penalty.' : 'Updated in cancellation history.'}`,
    'ride'
  );
  saveDb(db);
  broadcastRideLocationUpdate(ride, 'location_stopped');
  res.json({ ride, user: serializeUser(user), reassigned: false });
});

// Route Change Notification & Rider Approval
app.post('/api/rides/:id/route-change', (req, res) => {
  const db = getDb();
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  const { proposedRouteName, reason, newEtaMinutes, fareDelta } = req.body ?? {};
  ride.routeChange = {
    proposedRouteName: String(proposedRouteName || 'Outer Ring Road Bypass'),
    reason: String(reason || 'Traffic congestion ahead on primary road'),
    newEtaMinutes: Math.max(4, Number(newEtaMinutes) || ride.durationMinutes + 3),
    newDistanceKm: Number((ride.distanceKm + 1.4).toFixed(1)),
    fareDelta: Math.round(Number(fareDelta) || 0),
    status: 'pending',
    proposedAt: new Date().toISOString(),
  };
  ride.messages.push({
    id: `msg-${Date.now()}`,
    senderId: 'system',
    senderName: 'Route Advisory',
    senderRole: 'system',
    text: `Route change proposed: ${ride.routeChange.proposedRouteName} (${ride.routeChange.reason}). Fare change: ₹${ride.routeChange.fareDelta}.`,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  });
  pushNotification(
    db,
    ride.riderId,
    `Route Change Alert · ${ride.id}`,
    `${ride.routeChange.proposedRouteName}: ${ride.routeChange.reason}. Approval required.`,
    'route'
  );
  saveDb(db);
  res.json({ ride });
});

app.post('/api/rides/:id/route-change/respond', (req, res) => {
  const db = getDb();
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride || !ride.routeChange) {
    res.status(404).json({ error: 'Route change proposal not found.' });
    return;
  }
  const decision = req.body?.decision === 'accepted' ? 'accepted' : 'rejected';
  ride.routeChange.status = decision;
  if (decision === 'accepted') {
    ride.durationMinutes = ride.routeChange.newEtaMinutes;
    ride.distanceKm = ride.routeChange.newDistanceKm;
    ride.fareBreakdown.totalFare = Math.max(30, ride.fareBreakdown.totalFare + ride.routeChange.fareDelta);
    const feePct = db.pricingConfig.platformFeePct;
    ride.fareBreakdown.platformFee = Math.round((ride.fareBreakdown.totalFare * feePct) / 100);
    ride.fareBreakdown.captainEarnings = ride.fareBreakdown.totalFare - ride.fareBreakdown.platformFee;
  }
  ride.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json({ ride });
});

// In-App Messaging
app.post('/api/rides/:id/message', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  const text = String(req.body?.text || '').trim();
  if (!text) {
    res.status(400).json({ error: 'Message text is required.' });
    return;
  }
  const senderRole: 'captain' | 'rider' =
    user.activeMode === 'captain' || user.id === ride.captainId ? 'captain' : 'rider';
  const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  ride.messages.push({
    id: `msg-${Date.now()}`,
    senderId: user.id,
    senderName: user.fullName,
    senderRole,
    text,
    timestamp: nowLabel,
  });

  // For simulated/seeded external riders (no second device), reply with the pickup PIN when asked by the Captain
  const askingForPin =
    senderRole === 'captain' &&
    /\b(pin|otp|code)\b/i.test(text) &&
    ['OFFERED', 'ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED'].includes(ride.status) &&
    ride.riderId.startsWith('r-ext-');

  if (askingForPin) {
    const expectedOtp = getExpectedRideOtp(ride);
    ride.rideOtp = expectedOtp;
    ride.messages.push({
      id: `msg-${Date.now() + 1}`,
      senderId: ride.riderId,
      senderName: ride.riderName,
      senderRole: 'rider',
      text: `Sure! My pickup PIN is ${expectedOtp}.`,
      timestamp: nowLabel,
    });
  }

  saveDb(db);
  res.json({ ride });
});

// Rating & Review System (with neutral 5-star system default option)
app.post('/api/rides/:id/rate', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) {
    res.status(404).json({ error: 'Ride not found.' });
    return;
  }
  const { targetRole, stars, behaviour, punctuality, communication, safety, overall, comment, isSystemDefault } =
    req.body ?? {};
  const role: 'captain' | 'rider' = targetRole === 'rider' ? 'rider' : 'captain';
  const clampedStars = isSystemDefault ? 5 : Math.max(1, Math.min(5, Math.round(Number(stars) || 5)));

  const targetUserId = role === 'captain' ? ride.captainId : ride.riderId;
  const targetUser = db.users.find((u) => u.id === targetUserId);

  db.reviews.unshift({
    id: `rev-${Date.now()}`,
    rideId: ride.id,
    fromUserId: user.id,
    fromName: isSystemDefault ? 'MOBILINK System Default' : user.fullName,
    toUserId: targetUserId || 'unknown',
    targetRole: role,
    stars: clampedStars,
    behaviour: Number(behaviour) || clampedStars,
    punctuality: Number(punctuality) || clampedStars,
    communication: Number(communication) || clampedStars,
    safety: Number(safety) || clampedStars,
    overall: Number(overall) || clampedStars,
    comment: isSystemDefault
      ? 'System default 5★ assigned automatically because no manual rating was submitted within the window.'
      : String(comment || '').trim(),
    isSystemDefault: Boolean(isSystemDefault),
    createdAt: new Date().toISOString(),
  });

  if (targetUser) {
    const bucket = role === 'captain' ? targetUser.captainStats : targetUser.riderStats;
    if (isSystemDefault) {
      bucket.systemDefaultRatingsCount += 1;
    } else {
      bucket.verifiedRatingsSum += clampedStars;
      bucket.verifiedRatingsCount += 1;
    }
  }

  if (role === 'captain') ride.riderReviewed = true;
  else ride.captainReviewed = true;

  saveDb(db);
  res.json({ ride, reviews: db.reviews.slice(0, 20), user: serializeUser(user) });
});

app.post('/api/rides/:id/sos', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const ride = db.rides.find((r) => r.id === req.params.id);
  const gps = sanitizeGeoPoint(req.body?.location);
  if (ride) {
    ride.sosTriggered = true;
    ride.updatedAt = new Date().toISOString();
    if (gps && isActiveTrackingStatus(ride.status)) {
      if (user.id === ride.captainId) ride.captainLiveLocation = gps;
      else ride.riderLiveLocation = gps;
    }
  }
  const coordsSummary = gps
    ? `Live GPS: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} (±${Math.round(gps.accuracy ?? 0)}m)`
    : 'GPS location unavailable on device.';
  pushNotification(
    db,
    user.id,
    'SOS Emergency Triggered',
    `Shared ride details with ${user.emergencyContacts.length} emergency contacts. ${coordsSummary}`,
    'safety'
  );
  saveDb(db);
  res.json({ triggered: true, ride, coordinates: gps });
});

// ---------------- SAVED CUSTOM ROUTES & NOTIFICATIONS ----------------
app.get('/api/routes', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  res.json({ routes: db.savedRoutes.filter((r) => r.userId === user.id || user.id === db.users[0].id) });
});

app.post('/api/routes', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const { label, pickup, drop, preferredTime, recurrence, vehicleType, notifyOnMatch } = req.body ?? {};
  if (!label?.trim() || !pickup?.trim() || !drop?.trim()) {
    res.status(400).json({ error: 'Route label, pickup, and drop are required.' });
    return;
  }
  const route = {
    id: `rt-${Date.now()}`,
    userId: user.id,
    label: String(label).trim(),
    pickup: String(pickup).trim(),
    drop: String(drop).trim(),
    preferredTime: String(preferredTime || '08:30 AM'),
    recurrence: (['daily', 'weekly', 'once'].includes(recurrence) ? recurrence : 'daily') as 'daily' | 'weekly' | 'once',
    vehicleType: (vehicleType === 'bike' ? 'bike' : 'car') as VehicleKind,
    notifyOnMatch: Boolean(notifyOnMatch),
  };
  db.savedRoutes.unshift(route);
  saveDb(db);
  res.status(201).json({ route });
});

app.delete('/api/routes/:id', (req, res) => {
  const db = getDb();
  db.savedRoutes = db.savedRoutes.filter((r) => r.id !== req.params.id);
  saveDb(db);
  res.json({ deleted: true });
});

app.post('/api/notifications/read', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  for (const n of db.notifications) {
    if (n.userId === user.id || n.userId === db.users[0].id) n.read = true;
  }
  saveDb(db);
  res.json({ ok: true });
});

// ---------------- COMPLAINTS & ADMIN ----------------
app.post('/api/complaints', (req, res) => {
  const db = getDb();
  const user = resolveUser(req);
  const { rideId, targetName, category, description } = req.body ?? {};
  if (!description?.trim()) {
    res.status(400).json({ error: 'Complaint description is required.' });
    return;
  }
  const complaint = {
    id: `cmp-${Date.now()}`,
    rideId: rideId ? String(rideId) : undefined,
    reporterName: user.fullName,
    targetName: String(targetName || 'Platform Review'),
    category: String(category || 'Safety / Behaviour'),
    description: String(description).trim(),
    status: 'open' as const,
    createdAt: new Date().toISOString(),
  };
  db.complaints.unshift(complaint);
  saveDb(db);
  res.status(201).json({ complaint });
});

app.get('/api/admin/overview', (_req, res) => {
  const db = getDb();
  const captains = db.users
    .filter((u) => u.captain)
    .map((u) => ({
      ...serializeUser(u),
    }));
  const riders = db.users.filter((u) => !u.captain || u.activeMode === 'rider').map((u) => serializeUser(u));
  res.json({
    captains,
    riders,
    rides: db.rides,
    complaints: db.complaints,
    reviews: db.reviews.slice(0, 20),
    pricingConfig: db.pricingConfig,
    stats: {
      totalUsers: db.users.length,
      totalCaptains: captains.length,
      completedRides: db.rides.filter((r) => r.status === 'COMPLETED').length,
      activeRides: db.rides.filter((r) => !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(r.status)).length,
      reassignments: db.rides.reduce((acc, r) => acc + r.reassignmentCount, 0),
      openComplaints: db.complaints.filter((c) => c.status !== 'resolved').length,
    },
  });
});

app.post('/api/admin/verify-captain', (req, res) => {
  const db = getDb();
  const { userId, status } = req.body ?? {};
  const target = db.users.find((u) => u.id === userId && u.captain);
  if (!target || !target.captain) {
    res.status(404).json({ error: 'Captain not found.' });
    return;
  }
  target.captain.verificationStatus = status === 'verified' ? 'verified' : 'rejected';
  saveDb(db);
  res.json({ ok: true, user: serializeUser(target) });
});

app.post('/api/admin/suspend', (req, res) => {
  const db = getDb();
  const { userId, suspended } = req.body ?? {};
  const target = db.users.find((u) => u.id === userId);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  target.suspended = Boolean(suspended);
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/admin/surge', (req, res) => {
  const db = getDb();
  const { beyond10KmRate, peakHourSurge, rainSurge, nightSurge, heavyTrafficSurge } = req.body ?? {};
  if (typeof beyond10KmRate === 'number') {
    db.pricingConfig.beyond10KmRate = Math.max(8, Math.min(15, beyond10KmRate));
  }
  if (typeof peakHourSurge === 'number') db.pricingConfig.peakHourSurge = Math.max(1, Math.min(2, peakHourSurge));
  if (typeof rainSurge === 'number') db.pricingConfig.rainSurge = Math.max(1, Math.min(2, rainSurge));
  if (typeof nightSurge === 'number') db.pricingConfig.nightSurge = Math.max(1, Math.min(2, nightSurge));
  if (typeof heavyTrafficSurge === 'number') {
    db.pricingConfig.heavyTrafficSurge = Math.max(1, Math.min(2, heavyTrafficSurge));
  }
  saveDb(db);
  res.json({ pricingConfig: db.pricingConfig });
});

app.post('/api/admin/complaints/:id/resolve', (req, res) => {
  const db = getDb();
  const target = db.complaints.find((c) => c.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  target.status = 'resolved';
  saveDb(db);
  res.json({ complaint: target });
});

// ---------------- EXISTING GEMINI RISK FORECAST ----------------
app.post('/api/risk-analysis', async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  const { rideId, routeLabel, driverScore, driverConfirmed, trafficLevel, weather } = req.body ?? {};
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a transit reliability risk analyst for MOBILINK. Return concise, fair disruption risk assessments.',
      input: `Ride: ${rideId || 'N/A'}, Route: ${routeLabel || 'Urban'}, Captain Trust: ${driverScore ?? 90}/100, Confirmed: ${Boolean(driverConfirmed)}, Traffic: ${trafficLevel || 'moderate'}, Weather: ${weather || 'clear'}.`,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            probability: { type: 'integer' },
            level: { type: 'string' },
            summary: { type: 'string' },
          },
          required: ['probability', 'level', 'summary'],
        },
      },
    });
    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json(parsed);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Risk analysis error.' });
  }
});

// ---------------- WEBSOCKET: LIVE TRANSLATE & LIVE LOCATION ----------------
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const liveLocationWss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/ws/live-translate') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
    return;
  }
  if (url.pathname === '/ws/live-location') {
    liveLocationWss.handleUpgrade(req, socket, head, (ws) => {
      liveLocationWss.emit('connection', ws, req);
    });
    return;
  }
  socket.destroy();
});

liveLocationWss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/ws/live-location', `http://${req.headers.host || 'localhost'}`);
  const token = url.searchParams.get('token') || undefined;
  const uid = verifyToken(token);
  const db = getDb();
  const user = uid ? db.users.find((u) => u.id === uid) : undefined;

  if (!user) {
    sendJson(ws, { type: 'error', message: 'Authentication required for live location updates.' });
    ws.close(1008, 'Unauthorized');
    return;
  }

  let bucket = liveLocationClients.get(user.id);
  if (!bucket) {
    bucket = new Set();
    liveLocationClients.set(user.id, bucket);
  }
  bucket.add(ws);
  sendJson(ws, { type: 'connected', userId: user.id });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }
      if (msg.type === 'location_update' && typeof msg.rideId === 'string') {
        const currentDb = getDb();
        const ride = currentDb.rides.find((r) => r.id === msg.rideId);
        if (!ride || !isRideParticipant(user, ride) || !isActiveTrackingStatus(ride.status)) return;
        const point = sanitizeGeoPoint(msg.location);
        if (!point) return;

        const role: 'rider' | 'captain' =
          msg.role === 'captain' || msg.role === 'rider'
            ? msg.role
            : user.id === ride.captainId
              ? 'captain'
              : 'rider';

        if (role === 'captain') {
          ride.captainLiveLocation = point;
          const capUser = currentDb.users.find((u) => u.id === user.id);
          if (capUser?.captain) capUser.captain.lastLocation = point;
        } else {
          ride.riderLiveLocation = point;
          const riderUser = currentDb.users.find((u) => u.id === user.id);
          if (riderUser) {
            riderUser.currentLat = point.lat;
            riderUser.currentLng = point.lng;
            riderUser.locationAccuracy = point.accuracy;
            riderUser.locationUpdatedAt = point.updatedAt;
          }
        }
        ride.locationSharingActive = true;
        ride.updatedAt = new Date().toISOString();

        const targetPt =
          ride.status === 'IN_PROGRESS'
            ? ride.dropCoords ?? resolveDirectoryCoords(ride.drop)
            : ride.riderLiveLocation ?? ride.pickupCoords ?? resolveDirectoryCoords(ride.pickup);
        if (ride.captainLiveLocation && targetPt) {
          const dist = haversineDistanceKm(ride.captainLiveLocation, targetPt);
          ride.liveDistanceKm = Number(dist.toFixed(2));
          ride.etaMinutesLive = estimateEtaMinutes(dist, ride.trafficLevel);
        }

        saveDb(currentDb);
        broadcastRideLocationUpdate(ride, 'ride_location', role, point);
      }
    } catch {
      // Ignore malformed frame
    }
  });

  ws.on('close', () => {
    const set = liveLocationClients.get(user.id);
    if (set) {
      set.delete(ws);
      if (set.size === 0) liveLocationClients.delete(user.id);
    }
  });
});

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

const VALID_PRESET_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir', 'Fola']);

wss.on('connection', async (clientWs, req) => {
  const url = new URL(req.url || '/ws/live-translate', `http://${req.headers.host || 'localhost'}`);
  const targetLanguageCode = (url.searchParams.get('targetLang') || 'hi').slice(0, 10);
  const voiceName = url.searchParams.get('voice') || '';

  if (!process.env.GEMINI_API_KEY) {
    sendJson(clientWs, {
      type: 'error',
      message: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use Live Translation.',
    });
    clientWs.close(1011, 'Missing API key');
    return;
  }

  let closed = false;
  let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

  try {
    const config: {
      responseModalities: Modality[];
      inputAudioTranscription: Record<string, never>;
      outputAudioTranscription: Record<string, never>;
      translationConfig: { targetLanguageCode: string; echoTargetLanguage: boolean };
      speechConfig?: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } };
    } = {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      translationConfig: { targetLanguageCode, echoTargetLanguage: false },
    };

    if (voiceName && VALID_PRESET_VOICES.has(voiceName)) {
      config.speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName } } };
    }

    session = await liveAi.live.connect({
      model: 'gemini-4-live-translate',
      config,
      callbacks: {
        onopen: () => sendJson(clientWs, { type: 'ready', targetLanguageCode, voiceName: voiceName || 'Mirror' }),
        onmessage: (message: LiveServerMessage) => {
          const content = message.serverContent;
          if (!content) return;
          if (content.inputTranscription?.text) {
            sendJson(clientWs, { type: 'inputTranscript', text: content.inputTranscription.text });
          }
          if (content.outputTranscription?.text) {
            sendJson(clientWs, { type: 'outputTranscript', text: content.outputTranscription.text });
          }
          for (const part of content.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) sendJson(clientWs, { type: 'audio', audio: part.inlineData.data });
          }
          if (content.interrupted) sendJson(clientWs, { type: 'interrupted' });
        },
        onerror: (err: ErrorEvent) => {
          sendJson(clientWs, { type: 'error', message: err?.message || 'Live translation error.' });
        },
        onclose: () => {
          if (!closed) sendJson(clientWs, { type: 'closed' });
        },
      },
    });

    clientWs.on('message', (data) => {
      if (closed || !session) return;
      try {
        const parsed = JSON.parse(data.toString());
        if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
          session.sendRealtimeInput({ audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' } });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try { session?.close(); } catch { /* noop */ }
    });
  } catch (err) {
    sendJson(clientWs, { type: 'error', message: err instanceof Error ? err.message : 'Unable to start translation.' });
    clientWs.close(1011, 'Connect failed');
  }
});

async function start() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
    }
  }
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MOBILINK server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});

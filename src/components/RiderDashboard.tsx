import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bike,
  CarFront,
  Users,
  Route,
  Star,
  ShieldCheck,
  Search,
  Clock,
  Bookmark,
  Crosshair,
  Loader2,
  MapPin,
  ArrowUpDown,
  SlidersHorizontal,
  Move,
  Check,
  WifiOff,
  Calendar,
} from 'lucide-react';
import type {
  FareBreakdown,
  GeoPoint,
  PricingConfig,
  PublicCaptainProfile,
  RideKind,
  RideRecord,
  SavedRoute,
  TrustScoreResult,
  UserAccount,
  VehicleKind,
} from '../types/mobilink';
import { LOCATION_DIRECTORY } from '../types/mobilink';
import { apiRequest } from '../utils/api';
import {
  calculateSmartFare,
  getPassengerLimitsForRide,
  isDuplicateActiveRide,
  validateBookingLocations,
} from '../utils/mobilinkEngine';
import { coordsMovedBeyondThreshold, formatAccuracy, formatCoords, resolveDirectoryCoords } from '../utils/liveLocation';
import { forwardGeocodeText, reverseGeocodeCoords } from '../utils/reverseGeocode';
import type { UseBrowserGeolocationResult } from '../hooks/useBrowserGeolocation';
import { GoogleLiveMap } from './GoogleLiveMap';
import { PlaceSearchInput } from './PlaceSearchInput';
import { Avatar } from './Avatar';
import { ActiveRidePanel } from './ActiveRidePanel';
import { AnimatedNumber, EASE_LUXURY, SPRING_SNAPPY } from './MotionPrimitives';

interface RiderDashboardProps {
  user: UserAccount & { riderTrust?: TrustScoreResult };
  rides: RideRecord[];
  captains: PublicCaptainProfile[];
  savedRoutes: SavedRoute[];
  pricingConfig?: PricingConfig;
  mapsApiKeyConfigured: boolean;
  wsStatus: 'connected' | 'connecting' | 'disconnected';
  geo: UseBrowserGeolocationResult;
  onSaveMyLocation: (point: GeoPoint, label?: string) => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
  onRideCreated: (ride: RideRecord) => void;
  onShowToast: (msg: string) => void;
  onSaveRoute: (route: Omit<SavedRoute, 'id' | 'userId'>) => Promise<void>;
  activeRideHandlers: {
    onAdvanceStatus: (rideId: string, nextStatus: RideRecord['status'], rideOtp?: string) => Promise<void>;
    onCancelRide: (rideId: string, reason: string, note: string, cancelledBy: 'rider' | 'captain') => Promise<void>;
    onSendMessage: (rideId: string, text: string) => Promise<void>;
    onProposeRouteChange: (rideId: string, payload: { proposedRouteName: string; reason: string; newEtaMinutes: number; fareDelta: number }) => Promise<void>;
    onRespondRouteChange: (rideId: string, decision: 'accepted' | 'rejected') => Promise<void>;
    onSubmitRating: (rideId: string, payload: {
      targetRole: 'captain' | 'rider';
      stars: number;
      behaviour: number;
      punctuality: number;
      communication: number;
      safety: number;
      overall: number;
      comment: string;
      isSystemDefault?: boolean;
    }) => Promise<void>;
    onTriggerSos: (rideId: string, location?: GeoPoint | null) => Promise<void>;
    onReportSuspicious: (rideId: string, description: string) => Promise<void>;
    onShareLocationUpdate: (rideId: string, role: 'rider' | 'captain', point: GeoPoint) => Promise<void>;
    onStopLocationSharing: (rideId: string) => Promise<void>;
    onSaveMyLocation: (point: GeoPoint, label?: string) => Promise<void>;
  };
}

const RIDE_OPTIONS: ReadonlyArray<{
  id: RideKind;
  label: string;
  tagline: string;
  vehicleType: VehicleKind;
  seatLabel: string;
  etaFallback: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'bike', label: 'Bike', tagline: 'Fastest through traffic', vehicleType: 'bike', seatLabel: '1 seat', etaFallback: '3 min', icon: Bike },
  { id: 'car', label: 'Car', tagline: 'Private AC cabin', vehicleType: 'car', seatLabel: '4 seats', etaFallback: '5 min', icon: CarFront },
  { id: 'shared', label: 'Shared', tagline: 'Split fare · eco', vehicleType: 'car', seatLabel: '1–2 seats', etaFallback: '6 min', icon: Users },
  { id: 'custom', label: 'Custom', tagline: 'Preferred corridor', vehicleType: 'car', seatLabel: 'Flex', etaFallback: '7 min', icon: Route },
];

export const RiderDashboard: React.FC<RiderDashboardProps> = ({
  user,
  rides,
  captains,
  savedRoutes,
  pricingConfig,
  mapsApiKeyConfigured,
  wsStatus,
  geo,
  onSaveMyLocation,
  onRideCreated,
  onShowToast,
  onSaveRoute,
  activeRideHandlers,
}) => {
  const [pickup, setPickup] = useState(() =>
    geo.position ? `My GPS (${formatCoords(geo.position.lat, geo.position.lng)})` : ''
  );
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number } | null>(() =>
    geo.position ? { lat: geo.position.lat, lng: geo.position.lng } : null
  );
  const [drop, setDrop] = useState('');
  const [dropCoords, setDropCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [vehicleType, setVehicleType] = useState<VehicleKind>('bike');
  const [rideType, setRideType] = useState<RideKind>('bike');
  const [scheduledAt, setScheduledAt] = useState('Today · Now');
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [passengers, setPassengers] = useState(1);
  const [trafficLevel, setTrafficLevel] = useState<'light' | 'moderate' | 'heavy'>('moderate');
  const [weather, setWeather] = useState<'clear' | 'rain'>('clear');
  const [showOptions, setShowOptions] = useState(false);
  const [mapPickMode, setMapPickMode] = useState<'pickup' | 'drop' | null>(null);
  const [mapViewMode, setMapViewMode] = useState<'booking' | 'tracking'>('booking');
  const [suppressAutoFit, setSuppressAutoFit] = useState(false);
  const [centerPinBusy, setCenterPinBusy] = useState(false);
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const [distanceKm, setDistanceKm] = useState<number>(0);
  const [routeDurationMin, setRouteDurationMin] = useState<number>(0);
  const [fare, setFare] = useState<FareBreakdown | null>(null);
  const [matches, setMatches] = useState<PublicCaptainProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [routeTab, setRouteTab] = useState<'custom' | 'all'>('all');
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [swapCount, setSwapCount] = useState(0);
  const [farePulse, setFarePulse] = useState(0);

  const dropInputRef = useRef<HTMLInputElement | null>(null);
  const pickupInputRef = useRef<HTMLInputElement | null>(null);
  const hasAutoDetectedRef = useRef(false);
  const pickupIsLiveGpsRef = useRef(true);
  const [pickupIsLiveGps, setPickupIsLiveGps] = useState(true);
  const googleRouteRef = useRef<{ key: string; distanceKm: number; durationMinutes: number } | null>(null);
  const lastGeocodedKeyRef = useRef<string>('');
  const pickupGeocodeReqIdRef = useRef(0);
  const dropGeocodeReqIdRef = useRef(0);
  const lastPickupMoveRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastDropMoveRef = useRef<{ lat: number; lng: number } | null>(null);
  const dropDebounceTimerRef = useRef<number | null>(null);

  const makeRouteKey = (
    p: { lat: number; lng: number } | null | undefined,
    d: { lat: number; lng: number } | null | undefined
  ) => (p && d ? `${p.lat.toFixed(4)},${p.lng.toFixed(4)}|${d.lat.toFixed(4)},${d.lng.toFixed(4)}` : '');

  const hasValidDrop = Boolean(dropCoords || drop.trim().length >= 3);
  const hasValidPickup = Boolean(pickupCoords || pickup.trim().length >= 3);
  const locationValidation = validateBookingLocations({ pickup, drop, pickupCoords, dropCoords });
  const isDuplicateBooking =
    hasValidPickup && hasValidDrop && isDuplicateActiveRide(rides, user.id, pickup, drop);
  const paxLimits = getPassengerLimitsForRide(rideType, vehicleType);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    if (passengers > paxLimits.max) setPassengers(paxLimits.max);
    if (passengers < paxLimits.min) setPassengers(paxLimits.min);
  }, [paxLimits.min, paxLimits.max, passengers]);

  const riderTrust = user.riderTrust;
  const activeRide =
    rides.find((r) => r.riderId === user.id && !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(r.status)) ??
    rides.find((r) => r.riderId === user.id);
  const hasLiveRide = Boolean(
    activeRide && !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(activeRide.status)
  );
  const isTrackingMap = hasLiveRide && mapViewMode === 'tracking';
  const savedFallbackCenter =
    typeof user.currentLat === 'number' &&
    typeof user.currentLng === 'number' &&
    Number.isFinite(user.currentLat) &&
    Number.isFinite(user.currentLng)
      ? { lat: user.currentLat, lng: user.currentLng }
      : null;
  const activeRidePickupCoords = activeRide
    ? (activeRide.pickupCoords ?? resolveDirectoryCoords(activeRide.pickup) ?? null)
    : null;
  const activeRideDropCoords = activeRide
    ? (activeRide.dropCoords ?? resolveDirectoryCoords(activeRide.drop) ?? null)
    : null;

  const searchMatches = async (
    overridePickupCoords?: { lat: number; lng: number } | null,
    overrideDropCoords?: { lat: number; lng: number } | null,
    overridePickupLabel?: string,
    overrideDropLabel?: string
  ) => {
    const resolvedPickupCoords = overridePickupCoords !== undefined ? overridePickupCoords : pickupCoords;
    const resolvedDropCoords = overrideDropCoords !== undefined ? overrideDropCoords : dropCoords;
    const resolvedPickupLabel = overridePickupLabel !== undefined ? overridePickupLabel : pickup;
    const resolvedDropLabel = overrideDropLabel !== undefined ? overrideDropLabel : drop;
    const hasDrop = Boolean(resolvedDropCoords || resolvedDropLabel.trim().length >= 3);
    const hasPickup = Boolean(resolvedPickupCoords || resolvedPickupLabel.trim().length >= 3);

    const routeKey = makeRouteKey(resolvedPickupCoords, resolvedDropCoords);
    const cachedGoogleRoute =
      routeKey && googleRouteRef.current?.key === routeKey ? googleRouteRef.current : null;

    setSearching(true);
    try {
      const res = await apiRequest<{
        distanceKm: number;
        durationMinutes?: number;
        fare: FareBreakdown | null;
        captains: PublicCaptainProfile[];
      }>('/api/captains/match', {
        method: 'POST',
        body: JSON.stringify({
          pickup: resolvedPickupLabel,
          drop: resolvedDropLabel,
          pickupCoords: resolvedPickupCoords ?? undefined,
          dropCoords: resolvedDropCoords ?? undefined,
          vehicleType,
          rideType,
          passengers,
          trafficLevel,
          weather,
          routeDistanceKm: cachedGoogleRoute?.distanceKm,
          routeDurationMinutes: cachedGoogleRoute?.durationMinutes,
        }),
      });
      if (hasPickup && hasDrop && res.distanceKm > 0) {
        setDistanceKm(cachedGoogleRoute?.distanceKm ?? res.distanceKm);
        setRouteDurationMin(
          cachedGoogleRoute?.durationMinutes ??
            (typeof res.durationMinutes === 'number' && res.durationMinutes > 0
              ? res.durationMinutes
              : Math.max(1, Math.round(res.distanceKm * (trafficLevel === 'heavy' ? 3.8 : trafficLevel === 'moderate' ? 2.8 : 2.1))))
        );
        setFare(res.fare);
        setFarePulse((n) => n + 1);
      } else {
        setDistanceKm(0);
        setRouteDurationMin(0);
        setFare(null);
      }
      setMatches(res.captains);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to fetch matching captains.');
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    void searchMatches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicleType, rideType, passengers, trafficLevel, weather]);

  const applyLiveGpsPoint = async (pt: GeoPoint, options?: { silent?: boolean; forceRecenter?: boolean }) => {
    const coordKey = `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`;
    const coordLabel = `My GPS (${formatCoords(pt.lat, pt.lng)})`;
    pickupIsLiveGpsRef.current = true;
    setPickupIsLiveGps(true);
    setPickupCoords({ lat: pt.lat, lng: pt.lng });
    setPickup((prev) => (prev && !prev.startsWith('My GPS (') && lastGeocodedKeyRef.current === coordKey ? prev : coordLabel));
    if (options?.forceRecenter) {
      setRecenterTrigger((n) => n + 1);
    }

    let finalLabel = coordLabel;
    if (lastGeocodedKeyRef.current !== coordKey) {
      lastGeocodedKeyRef.current = coordKey;
      const address = await reverseGeocodeCoords(pt.lat, pt.lng);
      if (address && pickupIsLiveGpsRef.current) {
        finalLabel = address;
        setPickup(address);
      }
    }

    try {
      await onSaveMyLocation(pt, finalLabel);
    } catch {
      // Non-fatal: keep live GPS usable locally even if saving fails temporarily
    }
    await searchMatches({ lat: pt.lat, lng: pt.lng }, dropCoords, finalLabel, drop);
    if (!options?.silent) {
      onShowToast(`Live location set: ${finalLabel} (${formatAccuracy(pt.accuracy)})`);
    }
  };

  const handleDetectMyLocation = async (options?: { silent?: boolean }) => {
    const pt = await geo.detectOnce();
    if (!pt) {
      if (!options?.silent) {
        onShowToast('Could not detect GPS location. Check browser permission or pin pickup manually.');
      }
      return;
    }
    setMapPickMode(null);
    await applyLiveGpsPoint(pt, { silent: options?.silent, forceRecenter: true });
    if (!hasLiveRide) {
      geo.startWatching((livePt) => {
        if (!pickupIsLiveGpsRef.current) return;
        setPickupCoords({ lat: livePt.lat, lng: livePt.lng });
        const movedKey = `${livePt.lat.toFixed(4)},${livePt.lng.toFixed(4)}`;
        if (movedKey !== lastGeocodedKeyRef.current) {
          void applyLiveGpsPoint(livePt, { silent: true });
        }
      });
    }
  };

  // Auto-detect real browser GPS once when RiderDashboard mounts
  useEffect(() => {
    if (hasAutoDetectedRef.current) return;
    hasAutoDetectedRef.current = true;
    if (geo.position) {
      void applyLiveGpsPoint(geo.position, { silent: true, forceRecenter: true });
      return;
    }
    void handleDetectMyLocation({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSwapLocations = () => {
    if (!pickup.trim() && !drop.trim()) {
      onShowToast('Enter a pickup or drop location first.');
      return;
    }
    pickupIsLiveGpsRef.current = false;
    setPickupIsLiveGps(false);
    setBookingError(null);
    setLocationConfirmed(false);
    setSuppressAutoFit(false);
    const nextPickup = drop;
    const nextDrop = pickup;
    const nextPickupCoords = dropCoords;
    const nextDropCoords = pickupCoords;
    lastPickupMoveRef.current = nextPickupCoords;
    lastDropMoveRef.current = nextDropCoords;
    setSwapCount((c) => c + 1);
    setPickup(nextPickup);
    setDrop(nextDrop);
    setPickupCoords(nextPickupCoords);
    setDropCoords(nextDropCoords);
    void searchMatches(nextPickupCoords, nextDropCoords, nextPickup, nextDrop);
    onShowToast('Swapped pickup and drop locations.');
  };

  useEffect(() => {
    return () => {
      if (dropDebounceTimerRef.current) {
        window.clearTimeout(dropDebounceTimerRef.current);
      }
    };
  }, []);

  const handlePickupMoved = (coords: { lat: number; lng: number }, source: 'drag' | 'center-pin') => {
    if (
      source === 'center-pin' &&
      lastPickupMoveRef.current &&
      !coordsMovedBeyondThreshold(lastPickupMoveRef.current, coords, 8)
    ) {
      return;
    }
    lastPickupMoveRef.current = coords;
    pickupIsLiveGpsRef.current = false;
    setPickupIsLiveGps(false);
    setBookingError(null);
    setLocationConfirmed(false);
    setSuppressAutoFit(true);
    setPickupCoords(coords);

    const fallbackLabel = `Pinned (${formatCoords(coords.lat, coords.lng)})`;
    const reqId = ++pickupGeocodeReqIdRef.current;

    const runResolve = async () => {
      setCenterPinBusy(true);
      try {
        const address = await reverseGeocodeCoords(coords.lat, coords.lng);
        if (reqId !== pickupGeocodeReqIdRef.current) return;
        const label = address || fallbackLabel;
        setPickup(label);
        await searchMatches(coords, dropCoords, label, drop);
        if (source === 'drag') {
          onShowToast(`Pickup updated: ${label}`);
        }
      } finally {
        if (reqId === pickupGeocodeReqIdRef.current) {
          setCenterPinBusy(false);
        }
      }
    };

    setPickup((prev) => (source === 'drag' || !prev || prev.startsWith('Pinned (') ? fallbackLabel : prev));
    void runResolve();
  };

  const handleDropMoved = (coords: { lat: number; lng: number }, source: 'drag' | 'center-pin') => {
    if (
      source === 'center-pin' &&
      lastDropMoveRef.current &&
      !coordsMovedBeyondThreshold(lastDropMoveRef.current, coords, 8)
    ) {
      return;
    }
    lastDropMoveRef.current = coords;
    setBookingError(null);
    setLocationConfirmed(false);
    setSuppressAutoFit(true);
    setDropCoords(coords);

    const fallbackLabel = `Pinned (${formatCoords(coords.lat, coords.lng)})`;
    const reqId = ++dropGeocodeReqIdRef.current;

    const runResolve = async () => {
      setCenterPinBusy(true);
      try {
        const address = await reverseGeocodeCoords(coords.lat, coords.lng);
        if (reqId !== dropGeocodeReqIdRef.current) return;
        const label = address || fallbackLabel;
        setDrop(label);
        await searchMatches(pickupCoords, coords, pickup, label);
        if (source === 'drag') {
          onShowToast(`Drop updated: ${label}`);
        }
      } finally {
        if (reqId === dropGeocodeReqIdRef.current) {
          setCenterPinBusy(false);
        }
      }
    };

    if (dropDebounceTimerRef.current) {
      window.clearTimeout(dropDebounceTimerRef.current);
      dropDebounceTimerRef.current = null;
    }

    setDrop((prev) => (source === 'drag' || !prev || prev.startsWith('Pinned (') ? fallbackLabel : prev));

    if (source === 'center-pin') {
      dropDebounceTimerRef.current = window.setTimeout(() => {
        void runResolve();
      }, 220);
    } else {
      void runResolve();
    }
  };

  const handleConfirmLocation = () => {
    if (!locationValidation.ok) {
      setBookingError(locationValidation.error);
      onShowToast(locationValidation.error);
      if (locationValidation.field === 'pickup') pickupInputRef.current?.focus();
      else dropInputRef.current?.focus();
      return;
    }
    setBookingError(null);
    setMapPickMode(null);
    setSuppressAutoFit(false);
    setLocationConfirmed(true);
    void searchMatches(pickupCoords, dropCoords, pickup, drop);
    onShowToast(`Locations confirmed · ${distanceKm > 0 ? `${distanceKm} km` : 'route ready'}.`);
  };

  const handleConfirmCenterPin = async (coords: { lat: number; lng: number }) => {
    const mode = mapPickMode;
    setMapPickMode(null);
    if (dropDebounceTimerRef.current) {
      window.clearTimeout(dropDebounceTimerRef.current);
      dropDebounceTimerRef.current = null;
    }
    const fallbackLabel = `Pinned (${formatCoords(coords.lat, coords.lng)})`;

    if (mode === 'pickup') {
      pickupIsLiveGpsRef.current = false;
      setPickupIsLiveGps(false);
      setSuppressAutoFit(false);
      setPickup(fallbackLabel);
      setPickupCoords(coords);
      const address = await reverseGeocodeCoords(coords.lat, coords.lng);
      const label = address || fallbackLabel;
      setPickup(label);
      void searchMatches(coords, dropCoords, label, drop);
      onShowToast(`Pickup pinned: ${label}`);
      return;
    }

    lastDropMoveRef.current = coords;
    setSuppressAutoFit(false);
    setDropCoords(coords);
    const reqId = ++dropGeocodeReqIdRef.current;
    setCenterPinBusy(true);
    try {
      const address = await reverseGeocodeCoords(coords.lat, coords.lng);
      if (reqId !== dropGeocodeReqIdRef.current) return;
      const label = address || fallbackLabel;
      setDrop(label);
      await searchMatches(pickupCoords, coords, pickup, label);
      onShowToast(`Drop set: ${label}`);
    } finally {
      if (reqId === dropGeocodeReqIdRef.current) setCenterPinBusy(false);
    }
  };

  const handleMapPick = async (coords: { lat: number; lng: number }) => {
    if (!mapPickMode) return;
    await handleConfirmCenterPin(coords);
  };

  const openDropPinPicker = () => {
    setMapViewMode('booking');
    setMapPickMode((m) => (m === 'drop' ? null : 'drop'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBookCaptain = async (captainId?: string) => {
    if (!isOnline) {
      const msg = 'You appear to be offline. Reconnect to the internet to book a ride.';
      setBookingError(msg);
      onShowToast(msg);
      return;
    }
    if (!locationValidation.ok) {
      setBookingError(locationValidation.error);
      onShowToast(locationValidation.error);
      if (locationValidation.field === 'pickup') {
        pickupInputRef.current?.focus();
        void handleDetectMyLocation({ silent: true });
      } else {
        dropInputRef.current?.focus();
      }
      return;
    }
    if (isDuplicateBooking) {
      const msg = 'You already have an active ride for this exact pickup and drop. Track it below or pick a new destination.';
      setBookingError(msg);
      onShowToast(msg);
      setMapViewMode('tracking');
      return;
    }

    setBookingError(null);
    setBookingId(captainId || 'auto');
    try {
      let resolvedPickupCoords = pickupCoords ?? resolveDirectoryCoords(pickup) ?? null;
      let resolvedDropCoords = dropCoords ?? resolveDirectoryCoords(drop) ?? null;
      let resolvedPickupLabel = pickup;
      let resolvedDropLabel = drop;

      if (!resolvedPickupCoords && pickup.trim().length >= 3) {
        const g = await forwardGeocodeText(pickup, geo.position);
        if (g) {
          resolvedPickupCoords = g.coords;
          resolvedPickupLabel = g.address;
          setPickupCoords(g.coords);
          setPickup(g.address);
        }
      }

      if (!resolvedDropCoords && drop.trim().length >= 3) {
        const g = await forwardGeocodeText(drop, resolvedPickupCoords ?? geo.position);
        if (g) {
          resolvedDropCoords = g.coords;
          resolvedDropLabel = g.address;
          setDropCoords(g.coords);
          setDrop(g.address);
        }
      }

      const finalValidation = validateBookingLocations({
        pickup: resolvedPickupLabel,
        drop: resolvedDropLabel,
        pickupCoords: resolvedPickupCoords,
        dropCoords: resolvedDropCoords,
      });
      if (!finalValidation.ok) {
        setBookingError(finalValidation.error);
        onShowToast(finalValidation.error);
        return;
      }

      const formattedSchedule =
        scheduleMode === 'later' && scheduleDateTime
          ? new Date(scheduleDateTime).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : scheduledAt || 'Today · Now';

      const res = await apiRequest<{ ride: RideRecord }>('/api/rides/request', {
        method: 'POST',
        body: JSON.stringify({
          pickup: resolvedPickupLabel,
          drop: resolvedDropLabel,
          pickupCoords: resolvedPickupCoords ?? undefined,
          dropCoords: resolvedDropCoords ?? undefined,
          vehicleType,
          rideType,
          passengers,
          scheduledAt: formattedSchedule,
          preferredCaptainId: captainId,
          trafficLevel,
          weather,
        }),
      });
      onRideCreated(res.ride);
      setMapPickMode(null);
      setLocationConfirmed(false);
      setMapViewMode('tracking');
      onShowToast(`Ride ${res.ride.id} booked with ${res.ride.captainName} · OTP ${res.ride.rideOtp || 'ready'}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Booking failed.';
      setBookingError(msg);
      onShowToast(msg);
    } finally {
      setBookingId(null);
    }
  };

  const nearbyMapCaptains = (matches.length > 0 ? matches : captains)
    .filter((c): c is PublicCaptainProfile & { lastLocation: GeoPoint } => Boolean(c.online && c.lastLocation))
    .map((c) => ({
      id: c.id,
      fullName: c.fullName,
      vehicleModel: c.vehicleModel,
      vehicleType: c.vehicleType,
      trustTotal: c.trustScore.total,
      etaMinutes: c.etaMinutes,
      location: c.lastLocation,
    }));

  const currentHour = new Date().getHours();
  const getOptionFare = (opt: (typeof RIDE_OPTIONS)[number]) =>
    calculateSmartFare({
      distanceKm,
      vehicleType: opt.vehicleType,
      rideType: opt.id,
      passengers: opt.vehicleType === 'bike' ? 1 : Math.min(passengers, getPassengerLimitsForRide(opt.id, opt.vehicleType).max),
      trafficLevel,
      weather,
      hourOfDay: currentHour,
      config: pricingConfig,
    });

  const activeOption = RIDE_OPTIONS.find((o) => o.id === rideType) ?? RIDE_OPTIONS[0];
  const activeOptionFare = getOptionFare(activeOption).totalFare;
  const onlineCount = captains.filter((c) => c.online).length;

  return (
    <div className="space-y-6">
      {/* Compact Trust Header Strip (MOBILINK's slight difference) */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar src={user.avatarUrl} name={user.fullName} size="md" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#F5F2EB] truncate">
              Hi, {user.fullName.split(' ')[0]}
            </div>
            <div className="text-[11px] text-[#A1A1AA] flex flex-wrap items-center gap-2 tabular-nums">
              <span className="text-[#F0CE68] font-mono">Trust {riderTrust?.total ?? 88}/100</span>
              <span>·</span>
              <span>★ {(riderTrust?.verifiedStarAverage || 4.8).toFixed(2)}</span>
              <span>·</span>
              <span>{user.riderStats.completedRides} rides</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!hasValidPickup || !hasValidDrop) {
              onShowToast('Set both pickup and drop before saving a route.');
              return;
            }
            if (!locationValidation.ok) {
              onShowToast(locationValidation.error);
              return;
            }
            void onSaveRoute({
              label: `${pickup.split(',')[0].slice(0, 18)} → ${drop.split(',')[0].slice(0, 18)}`,
              pickup,
              drop,
              preferredTime: scheduledAt,
              recurrence: 'daily',
              vehicleType,
              notifyOnMatch: true,
            }).catch((err) => {
              onShowToast(err instanceof Error ? err.message : 'Could not save route.');
            });
          }}
          className="h-8 px-3 rounded-full btn-obsidian-gloss text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Bookmark className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
          Save Route
        </button>
      </div>

      {/* Rapido-Style Full-Map-First Booking Card (unclipped so Places autocomplete floats freely) */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="surface-obsidian rounded-3xl shadow-2xl"
      >
        {/* Single Unified Live Map Hero (switches smoothly between Booking & Active Ride Tracking) */}
        <div className="rounded-t-3xl overflow-hidden">
        <GoogleLiveMap
          mapsApiKeyConfigured={mapsApiKeyConfigured}
          userLocation={geo.position}
          fallbackCenter={savedFallbackCenter}
          pickupCoords={isTrackingMap ? activeRidePickupCoords : pickupCoords}
          pickupLabel={isTrackingMap ? activeRide?.pickup : (pickup || undefined)}
          dropCoords={isTrackingMap ? activeRideDropCoords : (hasValidDrop ? dropCoords : null)}
          dropLabel={isTrackingMap ? activeRide?.drop : (hasValidDrop ? drop : undefined)}
          captainLocation={isTrackingMap ? activeRide?.captainLiveLocation : null}
          captainLabel={isTrackingMap ? (activeRide?.captainName || 'Captain') : undefined}
          riderLiveLocation={isTrackingMap ? (activeRide?.riderLiveLocation ?? geo.position) : null}
          riderLabel={isTrackingMap ? (activeRide?.riderName || 'Rider') : undefined}
          nearbyCaptains={isTrackingMap ? [] : nearbyMapCaptains}
          wsStatus={wsStatus}
          locationSharingActive={Boolean(isTrackingMap && (activeRide?.locationSharingActive || geo.watching))}
          rideEnded={false}
          liveDistanceKm={isTrackingMap ? activeRide?.liveDistanceKm : undefined}
          etaMinutesLive={isTrackingMap ? activeRide?.etaMinutesLive : undefined}
          trafficLevel={isTrackingMap ? activeRide?.trafficLevel : trafficLevel}
          heightClassName="h-[310px] sm:h-[380px]"
          hideChromeBar
          mapPickMode={isTrackingMap ? null : mapPickMode}
          draggablePickup={!isTrackingMap}
          draggableDrop={!isTrackingMap}
          suppressAutoFit={!isTrackingMap && suppressAutoFit}
          centerPinLabel={mapPickMode === 'pickup' ? pickup : drop}
          centerPinBusy={centerPinBusy}
          gpsLoading={geo.loading}
          searchingCaptain={
            isTrackingMap
              ? ['REQUESTED', 'MATCHING', 'OFFERED'].includes(activeRide?.status || '')
              : bookingId !== null
          }
          recenterTrigger={recenterTrigger}
          onMapPickCoords={isTrackingMap ? undefined : (c) => void handleMapPick(c)}
          onPickupCoordsChange={isTrackingMap ? undefined : handlePickupMoved}
          onDropCoordsChange={isTrackingMap ? undefined : handleDropMoved}
          onConfirmCenterPin={isTrackingMap ? undefined : (c) => void handleConfirmCenterPin(c)}
          onCancelCenterPin={isTrackingMap ? undefined : () => setMapPickMode(null)}
          onCenterOnUser={() => {
            setMapViewMode('booking');
            void handleDetectMyLocation();
          }}
          onRouteSummary={(sum) => {
            if (!isTrackingMap && hasValidDrop && hasValidPickup) {
              const key = makeRouteKey(pickupCoords, dropCoords);
              if (key) {
                googleRouteRef.current = {
                  key,
                  distanceKm: sum.distanceKm,
                  durationMinutes: sum.durationMinutes,
                };
              }
              setDistanceKm(sum.distanceKm);
              setRouteDurationMin(sum.durationMinutes);
              setFarePulse((n) => n + 1);
            }
          }}
          onRouteError={(msg) => setRouteError(msg)}
          floatingTopLeft={
            hasLiveRide && activeRide ? (
              <div className="flex items-center gap-1 p-1 rounded-full bg-[#09090B]/92 border border-[#2C2C35] shadow-xl backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setMapViewMode('booking')}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    !isTrackingMap
                      ? 'bg-[#F0CE68] text-[#09090B]'
                      : 'text-[#D4D4D8] hover:text-white'
                  }`}
                >
                  New Ride
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMapPickMode(null);
                    setMapViewMode('tracking');
                  }}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isTrackingMap
                      ? 'bg-[#22C55E] text-[#052E16]'
                      : 'text-[#D4D4D8] hover:text-white'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isTrackingMap ? 'bg-[#052E16]' : 'bg-[#22C55E]'} animate-pulse`} />
                  Track {activeRide.id}
                </button>
              </div>
            ) : (
              <div className="rounded-full bg-[#09090B]/90 border border-[#2C2C35] px-3 py-1.5 text-[11px] font-medium text-[#F5F2EB] shadow-xl backdrop-blur-md inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#F0CE68] animate-pulse" />
                <span>{onlineCount} trusted captains nearby</span>
              </div>
            )
          }
          floatingTopRight={
            isTrackingMap && activeRide ? (
              <div className="rounded-full bg-[#09090B]/90 border border-[#5C4918] px-3 py-1.5 text-[11px] font-medium text-[#F0CE68] shadow-xl backdrop-blur-md">
                {activeRide.status === 'ARRIVED'
                  ? 'Captain arrived'
                  : activeRide.status === 'IN_PROGRESS'
                    ? typeof activeRide.etaMinutesLive === 'number'
                      ? `Trip · ${activeRide.etaMinutesLive} min`
                      : 'In progress'
                    : typeof activeRide.etaMinutesLive === 'number'
                      ? `ETA ${activeRide.etaMinutesLive} min`
                      : activeRide.status.replace(/_/g, ' ')}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMapPickMode((m) => (m === 'pickup' ? null : 'pickup'))}
                  className={`h-8 px-2 sm:px-2.5 rounded-full text-[10px] sm:text-[11px] font-medium border backdrop-blur-md transition-colors whitespace-nowrap ${
                    mapPickMode === 'pickup'
                      ? 'bg-[#22C55E] border-[#22C55E] text-[#09090B]'
                      : 'bg-[#09090B]/90 border-[#2C2C35] text-[#F5F2EB] hover:border-[#22C55E]'
                  }`}
                >
                  <span className="sm:hidden">Pickup</span>
                  <span className="hidden sm:inline">Pin Pickup</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMapPickMode((m) => (m === 'drop' ? null : 'drop'))}
                  className={`h-8 px-2.5 sm:px-3 rounded-full text-[10px] sm:text-[11px] font-semibold border backdrop-blur-md transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                    mapPickMode === 'drop'
                      ? 'bg-[#F0CE68] border-[#F0CE68] text-[#09090B]'
                      : 'bg-[#191509]/92 border-[#D4AF37]/80 text-[#F0CE68] hover:bg-[#F0CE68] hover:text-[#09090B]'
                  }`}
                >
                  <Move className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">{mapPickMode === 'drop' ? 'Drop Mode' : 'Move Drop'}</span>
                  <span className="hidden sm:inline">{mapPickMode === 'drop' ? 'Moving Drop…' : 'Move Drop Pin'}</span>
                </button>
              </div>
            )
          }
        />
        </div>

        {/* Rapido-Style Connected Bottom Sheet Booking Panel */}
        <div className="p-4 sm:p-5 space-y-4 bg-[#111116] rounded-b-3xl">
          {/* Connected From → To Input Box */}
          <div className="rounded-2xl bg-[#09090B] border border-[#27272E] p-3 sm:p-3.5 relative">
            <div className="flex gap-3 items-stretch">
              {/* Vertical Connector Track with live flowing pulse dot */}
              <div className="flex flex-col items-center py-4 shrink-0" aria-hidden="true">
                <span className="relative flex h-3 w-3 items-center justify-center">
                  <span className="absolute inset-0 rounded-full bg-[#22C55E]/50 animate-radar-ripple" />
                  <span className="relative w-2.5 h-2.5 rounded-full bg-[#22C55E]" />
                </span>
                <span className="relative w-px flex-1 bg-[#32323D] my-1.5 overflow-hidden">
                  <span className="absolute left-1/2 -translate-x-1/2 w-1.5 h-3 rounded-full bg-gradient-to-b from-[#22C55E] to-[#F0CE68] animate-dot-flow" />
                </span>
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F0CE68] ring-4 ring-[#F0CE68]/20 animate-gold-breathe" />
              </div>

              {/* Inputs */}
              <div className="flex-1 min-w-0 space-y-2.5">
                <PlaceSearchInput
                  id="bk-pickup"
                  label={pickupIsLiveGps ? 'Pickup (Live GPS)' : 'Pickup Location'}
                  value={pickup}
                  inputRef={pickupInputRef}
                  biasCoords={geo.position}
                  mapsEnabled={mapsApiKeyConfigured}
                  placeholder={geo.loading ? 'Detecting live GPS…' : 'Detect GPS or search pickup…'}
                  onChange={(val, coords) => {
                    pickupIsLiveGpsRef.current = false;
                    setPickupIsLiveGps(false);
                    setPickup(val);
                    const nextCoords = coords ?? null;
                    setPickupCoords(nextCoords);
                    if (nextCoords || val.trim().length === 0) {
                      void searchMatches(nextCoords, dropCoords, val, drop);
                    }
                  }}
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => void handleDetectMyLocation()}
                      disabled={geo.loading}
                      className="text-[11px] font-medium text-[#F0CE68] hover:text-[#F5E096] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      {geo.loading ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Crosshair className="w-3 h-3" aria-hidden="true" />
                      )}
                      {geo.loading ? 'Locating…' : 'Use My Location'}
                    </button>
                  }
                />

                <div className="border-t border-[#1F1F27] pt-2.5">
                  <PlaceSearchInput
                    id="bk-drop"
                    label="Drop Location"
                    value={drop}
                    inputRef={dropInputRef}
                    biasCoords={pickupCoords ?? geo.position}
                    mapsEnabled={mapsApiKeyConfigured}
                    placeholder="Where are you going? Search or pin drop…"
                    onChange={(val, coords) => {
                      setSuppressAutoFit(false);
                      setDrop(val);
                      const nextCoords = coords ?? null;
                      setDropCoords(nextCoords);
                      lastDropMoveRef.current = nextCoords;
                      if (nextCoords || val.trim().length === 0) {
                        void searchMatches(pickupCoords, nextCoords, pickup, val);
                      }
                    }}
                    rightSlot={
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={openDropPinPicker}
                          className="text-[11px] font-medium text-[#F0CE68] hover:text-[#F5E096] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                        >
                          <Move className="w-3 h-3" aria-hidden="true" />
                          {mapPickMode === 'drop' ? 'Confirm on Map' : 'Move on Map'}
                        </button>
                        <button
                          type="button"
                          onClick={handleSwapLocations}
                          aria-label="Swap pickup and drop locations"
                          className="text-[11px] text-[#A1A1AA] hover:text-[#F0CE68] inline-flex items-center gap-1 transition-colors"
                        >
                          <motion.span
                            animate={{ rotate: swapCount * 180 }}
                            transition={SPRING_SNAPPY}
                            className="inline-flex"
                          >
                            <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                          </motion.span>
                          Swap
                        </button>
                      </div>
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Offline / Booking Error / Route Error Alert Banner */}
          <AnimatePresence>
            {(!isOnline || bookingError || routeError) && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                role="alert"
                className="rounded-xl px-3.5 py-2.5 text-xs bg-[#1F0F0F] border border-[#7F1D1D] text-[#FCA5A5] flex flex-wrap items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2">
                  {!isOnline && <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  {!isOnline
                    ? 'You are offline. Reconnect to search live places, calculate routes, or book rides.'
                    : bookingError || routeError}
                </span>
                {bookingError && (
                  <button
                    type="button"
                    onClick={() => setBookingError(null)}
                    className="underline text-[#F0CE68] hover:text-white"
                  >
                    Dismiss
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Honest Live GPS Status Bar */}
          {(geo.loading || geo.position || geo.error) && (
            <div
              role={geo.error ? 'alert' : 'status'}
              className={`rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                geo.error
                  ? 'bg-[#1F0F0F] border border-[#7F1D1D] text-[#FCA5A5]'
                  : geo.loading
                    ? 'bg-[#16140D] border border-[#5C4918] text-[#F0CE68]'
                    : 'bg-[#0C1D1B] border border-[#134E4A] text-[#5EEAD4]'
              }`}
            >
              {geo.error ? (
                <>
                  <span>{geo.error}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleDetectMyLocation()}
                      className="underline font-medium text-[#FCA5A5] hover:text-white whitespace-nowrap"
                    >
                      Retry GPS
                    </button>
                    <button
                      type="button"
                      onClick={() => pickupInputRef.current?.focus()}
                      className="underline font-medium text-[#F0CE68] hover:text-white whitespace-nowrap"
                    >
                      Enter Manually
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMapViewMode('booking');
                        setMapPickMode('pickup');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="underline font-medium text-[#86EFAC] hover:text-white whitespace-nowrap"
                    >
                      Pin on Map
                    </button>
                  </div>
                </>
              ) : geo.loading ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  Requesting live GPS location…
                </span>
              ) : geo.position ? (
                <span className="inline-flex items-center gap-2 font-mono tabular-nums">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Live GPS: {formatCoords(geo.position.lat, geo.position.lng)} · {formatAccuracy(geo.position.accuracy)}
                </span>
              ) : null}
            </div>
          )}

          {/* Rapido-Style Vehicle Tier Fare Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {RIDE_OPTIONS.map((opt, idx) => {
              const Icon = opt.icon;
              const selected = rideType === opt.id;
              const optFare = getOptionFare(opt);
              const optMatch = matches.find((m) => m.vehicleType === opt.vehicleType);
              return (
                <motion.button
                  key={opt.id}
                  type="button"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: idx * 0.05, ease: EASE_LUXURY }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    setRideType(opt.id);
                    setVehicleType(opt.vehicleType);
                    if (opt.vehicleType === 'bike') setPassengers(1);
                  }}
                  className={`relative text-left rounded-2xl p-3 border transition-colors ${
                    selected
                      ? 'bg-[#1B170B] border-transparent'
                      : 'bg-[#0B0B0F] border-[#27272E] hover:border-[#3F3F4C]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="selectedTierBorder"
                      transition={SPRING_SNAPPY}
                      className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-[#D4AF37] shadow-[0_0_24px_rgba(212,175,55,0.22)]"
                    />
                  )}
                  <div className="relative z-10 flex items-start justify-between gap-1">
                    <motion.div
                      animate={selected ? { y: [0, -3, 0], scale: [1, 1.07, 1] } : { y: 0, scale: 1 }}
                      transition={selected ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.2 }}
                      className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                        selected ? 'bg-gradient-to-br from-[#F0CE68] to-[#D4AF37] text-[#09090B] shadow-lg' : 'bg-[#18181F] text-[#F0CE68]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </motion.div>
                    {hasValidDrop && distanceKm > 0 ? (
                      <AnimatedNumber
                        value={optFare.totalFare}
                        prefix="₹"
                        duration={0.35}
                        className="font-mono text-sm font-bold text-[#F5F2EB]"
                      />
                    ) : (
                      <span className="font-mono text-xs text-[#71717A]">—</span>
                    )}
                  </div>
                  <div className="relative z-10 mt-2.5">
                    <div className="text-xs font-semibold text-[#F5F2EB] flex items-center justify-between gap-2">
                      <span>{opt.label}</span>
                      <span className="text-[10px] font-mono text-[#F0CE68] font-normal whitespace-nowrap">
                        {optMatch ? `${optMatch.etaMinutes} min` : opt.etaFallback}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#71717A] mt-0.5 truncate">
                      {opt.seatLabel} · {opt.tagline}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Expandable Smart Conditions & Quick Schedule/Passengers Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
            <motion.div
              key={farePulse}
              initial={farePulse > 0 ? { scale: 1.04, color: '#F0CE68' } : false}
              animate={{ scale: 1, color: '#A1A1AA' }}
              transition={{ duration: 0.35 }}
              className="flex flex-wrap items-center gap-2 tabular-nums"
            >
              {hasValidDrop && hasValidPickup && distanceKm > 0 ? (
                <>
                  <span className="font-mono text-[#F5F2EB]">{distanceKm} km</span>
                  {routeDurationMin > 0 && (
                    <>
                      <span>·</span>
                      <span className="font-mono text-[#F0CE68]">{routeDurationMin} min ETA</span>
                    </>
                  )}
                  <span>·</span>
                  <span>₹{pricingConfig?.first10KmRate ?? fare?.baseFirst10KmRate ?? 10}/km first 10km</span>
                  {fare && fare.surgeMultiplier > 1 && (
                    <span className="text-[#F59E0B]">
                      · {fare.surgeMultiplier}× ({fare.surgeReasons.join(', ')})
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[#A1A1AA]">
                  {!locationValidation.ok && hasValidPickup && hasValidDrop
                    ? locationValidation.error
                    : hasValidPickup
                      ? 'Live pickup ready · Select a drop location to see exact route & fare'
                      : 'Tap Use My Location or search pickup, then choose your drop location'}
                </span>
              )}
            </motion.div>
            <div className="flex items-center gap-3">
              {hasValidPickup && hasValidDrop && (
                <button
                  type="button"
                  onClick={handleConfirmLocation}
                  className={`text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                    locationConfirmed ? 'text-[#22C55E]' : 'text-[#F0CE68] hover:underline'
                  }`}
                >
                  <Check className="w-3 h-3" aria-hidden="true" />
                  {locationConfirmed ? 'Location Confirmed' : 'Confirm Location'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowOptions((v) => !v)}
                className="text-[11px] font-medium text-[#F0CE68] inline-flex items-center gap-1 hover:underline"
              >
                <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                {showOptions ? 'Hide Options' : 'Schedule & Options'}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {showOptions && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1">
                  <div className="text-[11px] text-[#A1A1AA] space-y-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                      Date & Time
                    </span>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Schedule mode"
                        value={scheduleMode}
                        onChange={(e) => {
                          const mode = e.target.value as 'now' | 'later';
                          setScheduleMode(mode);
                          if (mode === 'now') {
                            setScheduledAt('Today · Now');
                          }
                        }}
                        className="h-9 px-2 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                      >
                        <option value="now">Now</option>
                        <option value="later">Later</option>
                      </select>
                      {scheduleMode === 'later' ? (
                        <input
                          id="bk-time"
                          type="datetime-local"
                          aria-label="Pickup date and time"
                          value={scheduleDateTime}
                          onChange={(e) => {
                            setScheduleDateTime(e.target.value);
                            if (e.target.value) {
                              setScheduledAt(
                                new Date(e.target.value).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              );
                            }
                          }}
                          className="flex-1 min-w-0 h-9 px-2 rounded-xl bg-[#09090B] border border-[#2C2C35] text-[11px] text-[#F5F2EB]"
                        />
                      ) : (
                        <input
                          id="bk-time"
                          value={scheduledAt}
                          onChange={(e) => setScheduledAt(e.target.value)}
                          className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                        />
                      )}
                    </div>
                  </div>
                  <label className="text-[11px] text-[#A1A1AA] space-y-1">
                    <span>Passengers ({paxLimits.max === 1 ? '1 max' : `1–${paxLimits.max}`})</span>
                    <select
                      id="bk-pax"
                      value={passengers}
                      disabled={paxLimits.max === 1}
                      onChange={(e) => setPassengers(Number(e.target.value))}
                      className="w-full h-9 px-2 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB] disabled:opacity-60"
                    >
                      {Array.from({ length: paxLimits.max }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>{n} {n === 1 ? 'Rider' : 'Riders'}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] text-[#A1A1AA] space-y-1">
                    <span>Traffic</span>
                    <select
                      value={trafficLevel}
                      onChange={(e) => setTrafficLevel(e.target.value as 'light' | 'moderate' | 'heavy')}
                      className="w-full h-9 px-2 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                    >
                      <option value="light">Light</option>
                      <option value="moderate">Moderate</option>
                      <option value="heavy">Heavy (+Surge)</option>
                    </select>
                  </label>
                  <label className="text-[11px] text-[#A1A1AA] space-y-1">
                    <span>Weather</span>
                    <select
                      value={weather}
                      onChange={(e) => setWeather(e.target.value as 'clear' | 'rain')}
                      className="w-full h-9 px-2 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                    >
                      <option value="clear">Clear</option>
                      <option value="rain">Rain (+Surge)</option>
                    </select>
                  </label>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Primary Instant Book Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <motion.button
              type="button"
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.985 }}
              onClick={() => handleBookCaptain()}
              disabled={bookingId !== null || (!isOnline)}
              className="flex-1 h-12 px-6 rounded-2xl btn-gold-gloss btn-sheen-loop animate-gold-breathe text-sm font-bold tracking-tight inline-flex items-center justify-center gap-2 shadow-xl disabled:opacity-60"
            >
              {bookingId === 'auto' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Finding Best Captain…
                </>
              ) : !hasValidPickup ? (
                'Use My Location'
              ) : !hasValidDrop ? (
                'Select a Drop Location'
              ) : !locationValidation.ok ? (
                'Choose Different Drop'
              ) : isDuplicateBooking ? (
                'Already Booked · Track Ride'
              ) : (
                <>
                  Book {activeOption.label} ·{' '}
                  <AnimatedNumber value={activeOptionFare} prefix="₹" duration={0.35} className="font-mono" />
                </>
              )}
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => void searchMatches()}
              disabled={searching}
              className="h-12 px-4 rounded-2xl btn-obsidian-gloss text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Search className={`w-3.5 h-3.5 text-[#D4AF37] ${searching ? 'animate-pulse' : ''}`} aria-hidden="true" />
              {searching ? 'Matching…' : 'Refresh'}
            </motion.button>
          </div>
        </div>
      </motion.section>

      {/* Active Ride Tracker (reuses the single top map above) */}
      {activeRide && (
        <ActiveRidePanel
          ride={activeRide}
          viewerRole="rider"
          geo={geo}
          mapsApiKeyConfigured={mapsApiKeyConfigured}
          wsStatus={wsStatus}
          emergencyContacts={user.emergencyContacts}
          hideMap
          {...activeRideHandlers}
        />
      )}

      {/* MOBILINK's Slight Difference: Pick Your Specific Trusted Captain */}
      <section className="surface-obsidian rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#27272E] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#F5F2EB]">
              Choose a Trusted Captain ({matches.length})
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Unlike standard apps, MOBILINK lets you compare Trust Scores, ratings & reviews before booking.
            </p>
          </div>
        </div>

        {matches.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#A1A1AA]">
            No online captains match this vehicle & seat count right now. Try switching between Bike and Car.
          </div>
        ) : (
          <div className="divide-y divide-[#27272E]">
            {matches.map((cap, idx) => (
              <motion.div
                key={cap.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.04 }}
                className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#16161C]/60 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Avatar src={cap.avatarUrl} name={cap.fullName} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[#D4AF37]">#{idx + 1}</span>
                      <span className="text-sm font-semibold text-[#F5F2EB]">{cap.fullName}</span>
                      {cap.isNewCaptain && (
                        <span className="text-xs font-medium text-[#F59E0B]">· New</span>
                      )}
                      {cap.verificationStatus === 'verified' && (
                        <span className="text-xs text-[#22C55E] inline-flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      {cap.vehicleModel} · <span className="font-mono">{cap.registrationNumber}</span> · {cap.seatsAvailable} seats
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#A1A1AA] tabular-nums">
                      <span className="text-[#F0CE68] font-medium">Trust {cap.trustScore.total}/100</span>
                      <span className="inline-flex items-center gap-1">
                        <Star className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]" aria-hidden="true" />
                        {cap.trustScore.verifiedStarAverage > 0 ? cap.trustScore.verifiedStarAverage.toFixed(1) : 'New'}
                      </span>
                      <span>{cap.pickupDistanceKm} km away</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {cap.etaMinutes} min ETA
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="text-[11px] text-[#71717A]">{hasValidDrop ? 'Fare' : 'Estimate'}</div>
                    <div className="text-lg font-mono font-semibold text-[#F0CE68] tabular-nums">
                      {hasValidDrop && distanceKm > 0 ? `₹${cap.estimatedFare ?? fare?.totalFare ?? 0}` : '—'}
                    </div>
                    <div className="text-[10px] font-mono text-[#A1A1AA]">
                      {hasValidDrop ? `Match ${cap.matchScore}%` : `${cap.etaMinutes} min away`}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={bookingId !== null}
                    onClick={() => handleBookCaptain(cap.id)}
                    className="h-9 px-4 rounded-xl btn-gold-gloss text-xs whitespace-nowrap"
                  >
                    {bookingId === cap.id ? 'Booking…' : 'Select'}
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* Saved Commutes & Popular Drops */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-[#F5F2EB]">Quick Destinations</h3>
          <div className="flex items-center gap-1 p-1 bg-[#141419] border border-[#27272E] rounded-xl">
            {(
              [
                { id: 'custom', label: `Saved (${savedRoutes.length})` },
                { id: 'all', label: 'Popular' },
              ] as const
            ).map((tab) => {
              const active = routeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRouteTab(tab.id)}
                  className={`relative px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    active ? 'text-[#0B0B0D]' : 'text-[#A1A1AA] hover:text-[#F5F2EB]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="quickRouteTabGold"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-lg bg-[#D4AF37]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={routeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_LUXURY }}
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            {routeTab === 'custom'
              ? savedRoutes.map((rt, idx) => (
                  <motion.button
                    key={rt.id}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05, ease: EASE_LUXURY }}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      const pCoords = resolveDirectoryCoords(rt.pickup) ?? null;
                      const dCoords = resolveDirectoryCoords(rt.drop) ?? null;
                      setSuppressAutoFit(false);
                      setPickup(rt.pickup);
                      setPickupCoords(pCoords);
                      setDrop(rt.drop);
                      setDropCoords(dCoords);
                      lastDropMoveRef.current = dCoords;
                      setVehicleType(rt.vehicleType);
                      setRideType('custom');
                      void searchMatches(pCoords, dCoords, rt.pickup, rt.drop);
                      onShowToast(`Loaded saved route: ${rt.label}`);
                    }}
                    className="text-left p-4 rounded-2xl bg-[#16140D] border border-[#5C4918] hover:border-[#D4AF37] transition-colors"
                  >
                    <div className="text-xs font-mono text-[#F0CE68]">{rt.label}</div>
                    <div className="text-sm font-medium text-[#F5F2EB] mt-1">
                      {rt.pickup} → {rt.drop}
                    </div>
                    <div className="text-xs text-[#A1A1AA] mt-2 capitalize">
                      {rt.recurrence} · {rt.preferredTime} · {rt.vehicleType}
                    </div>
                  </motion.button>
                ))
              : LOCATION_DIRECTORY.slice(0, 3).map((loc, idx) => (
                  <motion.button
                    key={loc.name}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05, ease: EASE_LUXURY }}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      const dCoords = { lat: loc.lat, lng: loc.lng };
                      setSuppressAutoFit(false);
                      setDrop(loc.name);
                      setDropCoords(dCoords);
                      lastDropMoveRef.current = dCoords;
                      void searchMatches(pickupCoords, dCoords, pickup, loc.name);
                      onShowToast(`Destination set to ${loc.name}`);
                    }}
                    className="text-left p-4 rounded-2xl bg-[#111115] border border-[#27272E] hover:border-[#5C4918] transition-colors"
                  >
                    <div className="text-xs text-[#71717A]">{loc.area}</div>
                    <div className="text-sm font-medium text-[#D4D4D8] mt-1">
                      To {loc.name}
                    </div>
                    <div className="text-xs text-[#71717A] mt-2">Tap to set drop</div>
                  </motion.button>
                ))}
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { motion, AnimatePresence } from 'framer-motion';
import { Navigation, Radio, WifiOff, AlertTriangle, Crosshair, Bike, CarFront, Loader2, Check, X, Move } from 'lucide-react';
import type { GeoPoint } from '../types/mobilink';
import { formatAccuracy, formatCoords, formatRelativeAge } from '../utils/liveLocation';

export interface MapNearbyCaptain {
  id: string;
  fullName: string;
  vehicleModel: string;
  vehicleType: 'bike' | 'car';
  trustTotal: number;
  etaMinutes: number;
  location: GeoPoint;
}

export interface GoogleLiveMapProps {
  mapsApiKeyConfigured: boolean;
  userLocation?: GeoPoint | null;
  pickupCoords?: { lat: number; lng: number } | null;
  pickupLabel?: string;
  dropCoords?: { lat: number; lng: number } | null;
  dropLabel?: string;
  captainLocation?: GeoPoint | null;
  captainLabel?: string;
  riderLiveLocation?: GeoPoint | null;
  riderLabel?: string;
  nearbyCaptains?: MapNearbyCaptain[];
  wsStatus?: 'connected' | 'connecting' | 'disconnected';
  locationSharingActive?: boolean;
  rideEnded?: boolean;
  liveDistanceKm?: number;
  etaMinutesLive?: number;
  trafficLevel?: 'light' | 'moderate' | 'heavy';
  fallbackCenter?: { lat: number; lng: number } | null;
  heightClassName?: string;
  hideChromeBar?: boolean;
  mapPickMode?: 'pickup' | 'drop' | null;
  draggablePickup?: boolean;
  draggableDrop?: boolean;
  suppressAutoFit?: boolean;
  centerPinLabel?: string;
  centerPinBusy?: boolean;
  gpsLoading?: boolean;
  searchingCaptain?: boolean;
  recenterTrigger?: number;
  floatingTopLeft?: React.ReactNode;
  floatingTopRight?: React.ReactNode;
  floatingBottomLeft?: React.ReactNode;
  onMapPickCoords?: (coords: { lat: number; lng: number }) => void;
  onPickupCoordsChange?: (coords: { lat: number; lng: number }, source: 'drag' | 'center-pin') => void;
  onDropCoordsChange?: (coords: { lat: number; lng: number }, source: 'drag' | 'center-pin') => void;
  onConfirmCenterPin?: (coords: { lat: number; lng: number }) => void;
  onCancelCenterPin?: () => void;
  onCenterOnUser?: () => void;
  onRouteSummary?: (summary: { distanceKm: number; durationMinutes: number }) => void;
  onRouteError?: (message: string | null) => void;
}

function extractEventCoords(raw: unknown): { lat: number; lng: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { lat?: unknown; lng?: unknown };
  const lat = typeof candidate.lat === 'function' ? Number((candidate.lat as () => number)()) : Number(candidate.lat);
  const lng = typeof candidate.lng === 'function' ? Number((candidate.lng as () => number)()) : Number(candidate.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function isQuotaError(err: unknown): boolean {
  const msg = String((err as { message?: unknown; status?: unknown })?.message ?? err ?? '');
  const status = String((err as { status?: unknown })?.status ?? '');
  return (
    status === 'RESOURCE_EXHAUSTED' ||
    status === 'OVER_QUERY_LIMIT' ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('429')
  );
}

interface RouteOverlayProps {
  origin?: { lat: number; lng: number } | null;
  destination?: { lat: number; lng: number } | null;
  suppressAutoFit?: boolean;
  onRouteSummary?: (summary: { distanceKm: number; durationMinutes: number }) => void;
  onRouteError?: (message: string | null) => void;
}

function RoutePolylineOverlay({ origin, destination, suppressAutoFit = false, onRouteSummary, onRouteError }: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const onSummaryRef = useRef(onRouteSummary);
  const onRouteErrorRef = useRef(onRouteError);
  const suppressAutoFitRef = useRef(suppressAutoFit);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    onSummaryRef.current = onRouteSummary;
    onRouteErrorRef.current = onRouteError;
  });

  useEffect(() => {
    suppressAutoFitRef.current = suppressAutoFit;
  }, [suppressAutoFit]);

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : '';

  useEffect(() => {
    if (!originKey || !destKey) {
      (polylinesRef.current as google.maps.Polyline[] & { _cleanupTimers?: () => void })._cleanupTimers?.();
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      setRouteError(null);
      setRouteLoading(false);
      onRouteErrorRef.current?.(null);
      return;
    }

    if (!routesLib || !map) return;

    const requestKey = `${originKey}->${destKey}:DRIVING:${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      (polylinesRef.current as google.maps.Polyline[] & { _cleanupTimers?: () => void })._cleanupTimers?.();
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      const [oLat, oLng] = originKey.split(',').map(Number);
      const [dLat, dLng] = destKey.split(',').map(Number);

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: oLat, lng: oLng },
        destination: { lat: dLat, lng: dLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    setRouteError(null);
    setRouteLoading(true);
    onRouteErrorRef.current?.(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        setRouteLoading(false);
        const primary = routes?.[0];
        if (!primary) {
          const msg = 'No driving route found between these two points.';
          setRouteError(msg);
          onRouteErrorRef.current?.(msg);
          return;
        }
        lastFetchedKeyRef.current = requestKey;

        const lines = primary.createPolylines();
        const animTimers: number[] = [];
        const createdExtras: google.maps.Polyline[] = [];

        lines.forEach((polyline: google.maps.Polyline) => {
          const path = polyline.getPath();
          // Outer soft gold glow polyline underneath
          const glowLine = new google.maps.Polyline({
            path,
            strokeColor: '#D4AF37',
            strokeOpacity: 0.24,
            strokeWeight: 12,
            zIndex: 1,
          });
          glowLine.setMap(map);
          createdExtras.push(glowLine);

          polyline.setOptions({
            strokeColor: '#F0CE68',
            strokeOpacity: 0.96,
            strokeWeight: 4.5,
            zIndex: 2,
            icons: [
              {
                icon: {
                  path: google.maps.SymbolPath.CIRCLE,
                  scale: 5.5,
                  fillColor: '#FFF8DC',
                  fillOpacity: 1,
                  strokeColor: '#D4AF37',
                  strokeWeight: 2,
                },
                offset: '0%',
              },
              {
                icon: {
                  path: google.maps.SymbolPath.CIRCLE,
                  scale: 3.5,
                  fillColor: '#F0CE68',
                  fillOpacity: 0.9,
                  strokeWeight: 0,
                },
                offset: '50%',
              },
            ],
          });
          polyline.setMap(map);

          // Respect reduced motion
          const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          if (!prefersReduced) {
            let step = 0;
            const timer = window.setInterval(() => {
              step = (step + 0.65) % 100;
              const icons = polyline.get('icons') as google.maps.IconSequence[] | undefined;
              if (icons && icons.length >= 2) {
                icons[0].offset = `${step}%`;
                icons[1].offset = `${(step + 50) % 100}%`;
                polyline.set('icons', icons);
              }
            }, 40);
            animTimers.push(timer);
          }
        });

        polylinesRef.current = [...createdExtras, ...lines];
        // Attach timer cleanup onto ref array via dataset-like closure
        const cleanupTimers = () => animTimers.forEach((t) => window.clearInterval(t));
        (polylinesRef.current as google.maps.Polyline[] & { _cleanupTimers?: () => void })._cleanupTimers = cleanupTimers;

        if (primary.viewport && !suppressAutoFitRef.current) {
          map.fitBounds(primary.viewport, { top: 68, right: 44, bottom: 52, left: 44 });
        }

        if (typeof primary.distanceMeters === 'number' && typeof primary.durationMillis === 'number') {
          onSummaryRef.current?.({
            distanceKm: Number((primary.distanceMeters / 1000).toFixed(1)),
            durationMinutes: Math.max(1, Math.round(primary.durationMillis / 60000)),
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        setRouteLoading(false);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const msg = 'Route calculation failed. Check connection or retry.';
        setRouteError(msg);
        onRouteErrorRef.current?.(msg);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey, retryCount]);

  useEffect(() => {
    return () => {
      const refWithCleanup = polylinesRef.current as google.maps.Polyline[] & { _cleanupTimers?: () => void };
      refWithCleanup._cleanupTimers?.();
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  if (routeLoading) {
    return (
      <div className="pointer-events-none absolute bottom-20 left-3 z-20 rounded-full bg-[#09090B]/92 border border-[#5C4918] px-2.5 py-1 text-[10px] text-[#F0CE68] shadow-lg inline-flex items-center gap-1.5">
        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
        Calculating route…
      </div>
    );
  }
  if (!routeError) return null;
  return (
    <div className="pointer-events-auto absolute bottom-20 left-3 z-20 rounded-lg bg-[#1F0F0F]/95 border border-[#7F1D1D] px-2.5 py-1 text-[10px] text-[#FCA5A5] shadow-lg inline-flex items-center gap-2">
      <span>{routeError}</span>
      <button
        type="button"
        onClick={() => {
          lastFetchedKeyRef.current = null;
          setRetryCount((c) => c + 1);
        }}
        className="underline font-semibold text-[#F0CE68] hover:text-white"
      >
        Retry
      </button>
    </div>
  );
}

function MapViewportFitter({ pointsKey, suppressAutoFit = false }: { pointsKey: string; suppressAutoFit?: boolean }) {
  const map = useMap();
  const fittedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map || !pointsKey || fittedKeyRef.current === pointsKey) return;
    if (suppressAutoFit) {
      fittedKeyRef.current = pointsKey;
      return;
    }
    const pts = pointsKey
      .split('|')
      .filter(Boolean)
      .map((pair) => {
        const [lat, lng] = pair.split(',').map(Number);
        return { lat, lng };
      })
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

    if (pts.length === 0) return;
    fittedKeyRef.current = pointsKey;

    if (pts.length === 1) {
      map.panTo(pts[0]);
      map.setZoom(14);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    pts.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, { top: 68, right: 44, bottom: 52, left: 44 });
  }, [map, pointsKey, suppressAutoFit]);

  return null;
}

function MapCenterPinController({
  activeMode,
  initialTarget,
  centerRef,
  onCenterChange,
  onPanningChange,
}: {
  activeMode: 'pickup' | 'drop' | null;
  initialTarget?: { lat: number; lng: number } | null;
  centerRef: React.MutableRefObject<{ lat: number; lng: number } | null>;
  onCenterChange: (mode: 'pickup' | 'drop', coords: { lat: number; lng: number }) => void;
  onPanningChange: (panning: boolean) => void;
}) {
  const map = useMap();
  const userInteractedRef = useRef(false);
  const prevModeRef = useRef<'pickup' | 'drop' | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const onCenterChangeRef = useRef(onCenterChange);
  const onPanningChangeRef = useRef(onPanningChange);

  useEffect(() => {
    onCenterChangeRef.current = onCenterChange;
    onPanningChangeRef.current = onPanningChange;
  });

  // When entering center-pin mode, gently focus the current target without firing a spurious move event
  useEffect(() => {
    if (!map) return;
    if (activeMode && prevModeRef.current !== activeMode) {
      userInteractedRef.current = false;
      if (initialTarget) {
        map.panTo(initialTarget);
        if ((map.getZoom() ?? 0) < 14) map.setZoom(15);
        centerRef.current = {
          lat: Number(initialTarget.lat.toFixed(6)),
          lng: Number(initialTarget.lng.toFixed(6)),
        };
      } else {
        const c = extractEventCoords(map.getCenter());
        if (c) centerRef.current = c;
      }
    }
    if (!activeMode) {
      userInteractedRef.current = false;
      onPanningChangeRef.current(false);
    }
    prevModeRef.current = activeMode;
  }, [map, activeMode, initialTarget, centerRef]);

  useEffect(() => {
    if (!map || !activeMode) return;

    const dragListener = map.addListener('dragstart', () => {
      userInteractedRef.current = true;
      onPanningChangeRef.current(true);
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    });

    const clickListener = map.addListener('click', (e: google.maps.MapMouseEvent) => {
      const clicked = extractEventCoords(e.latLng);
      if (!clicked) return;
      userInteractedRef.current = true;
      centerRef.current = clicked;
      map.panTo(clicked);
    });

    const idleListener = map.addListener('idle', () => {
      onPanningChangeRef.current(false);
      const center = extractEventCoords(map.getCenter());
      if (!center) return;
      centerRef.current = center;
      if (!userInteractedRef.current) return;
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        onCenterChangeRef.current(activeMode, center);
      }, 240);
    });

    return () => {
      dragListener.remove();
      clickListener.remove();
      idleListener.remove();
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [map, activeMode, centerRef]);

  return null;
}

function MapRecenterController({
  target,
  trigger,
}: {
  target?: { lat: number; lng: number } | null;
  trigger?: number;
}) {
  const map = useMap();
  const prevTriggerRef = useRef<number>(0);

  useEffect(() => {
    if (!map || !target || !trigger || trigger === prevTriggerRef.current) return;
    prevTriggerRef.current = trigger;
    map.panTo({ lat: target.lat, lng: target.lng });
    if ((map.getZoom() ?? 0) < 13 || (map.getZoom() ?? 0) > 15) {
      map.setZoom(14);
    }
  }, [map, target, trigger]);

  return null;
}

function CaptainLiveMarker({
  location,
  label,
  etaMinutes,
  vehicleType,
}: {
  location: GeoPoint;
  label: string;
  etaMinutes?: number;
  vehicleType?: 'bike' | 'car';
}) {
  const [open, setOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: location.lat, lng: location.lng }}
        onClick={() => setOpen((v) => !v)}
        title={label}
      >
        <div className="relative flex flex-col items-center cursor-pointer transition-transform duration-300 hover:scale-110">
          <div className="px-2 py-0.5 mb-1 rounded-full bg-[#09090B]/95 border border-[#D4AF37] text-[10px] font-mono font-semibold text-[#F0CE68] whitespace-nowrap shadow-xl">
            {label}
            {typeof etaMinutes === 'number' ? ` · ${etaMinutes}m` : ''}
          </div>
          <div className="relative w-9 h-9 flex items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-[#D4AF37]/35 animate-radar-ripple" />
            <span className="absolute inset-0 rounded-full bg-[#F0CE68]/25 animate-radar-ripple-delayed" />
            <span className="relative w-7 h-7 rounded-full bg-gradient-to-br from-[#F0CE68] to-[#B5891C] border-2 border-[#09090B] shadow-lg flex items-center justify-center">
              {vehicleType === 'bike' ? (
                <Bike className="w-3.5 h-3.5 text-[#09090B]" />
              ) : vehicleType === 'car' ? (
                <CarFront className="w-3.5 h-3.5 text-[#09090B]" />
              ) : (
                <Navigation className="w-3 h-3 text-[#09090B]" />
              )}
            </span>
          </div>
        </div>
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)}>
          <div className="text-xs text-[#09090B] space-y-0.5 p-0.5">
            <div className="font-semibold">{label}</div>
            <div className="font-mono text-[11px]">{formatCoords(location.lat, location.lng)}</div>
            <div>{formatAccuracy(location.accuracy)}</div>
            <div className="text-[#52525B]">Updated {formatRelativeAge(location.updatedAt)}</div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export const GoogleLiveMap: React.FC<GoogleLiveMapProps> = ({
  mapsApiKeyConfigured,
  userLocation,
  pickupCoords,
  pickupLabel = 'Pickup',
  dropCoords,
  dropLabel = 'Drop',
  captainLocation,
  captainLabel = 'Captain',
  riderLiveLocation,
  riderLabel = 'Rider',
  nearbyCaptains = [],
  wsStatus = 'disconnected',
  locationSharingActive = false,
  rideEnded = false,
  liveDistanceKm,
  etaMinutesLive,
  trafficLevel,
  fallbackCenter,
  heightClassName = 'h-[280px] sm:h-[340px]',
  hideChromeBar = false,
  mapPickMode = null,
  draggablePickup = false,
  draggableDrop = false,
  suppressAutoFit = false,
  centerPinLabel,
  centerPinBusy = false,
  gpsLoading = false,
  searchingCaptain = false,
  recenterTrigger = 0,
  floatingTopLeft,
  floatingTopRight,
  floatingBottomLeft,
  onMapPickCoords,
  onPickupCoordsChange,
  onDropCoordsChange,
  onConfirmCenterPin,
  onCancelCenterPin,
  onCenterOnUser,
  onRouteSummary,
  onRouteError,
}) => {
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMinutes: number } | null>(null);
  const [isPanningCenterPin, setIsPanningCenterPin] = useState(false);
  const [isDraggingPickup, setIsDraggingPickup] = useState(false);
  const [isDraggingDrop, setIsDraggingDrop] = useState(false);
  const centerPinCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

  const visibleCaptainLoc = rideEnded ? null : captainLocation;
  const visibleRiderLoc = rideEnded ? null : riderLiveLocation;

  const focusPoint =
    visibleCaptainLoc ??
    userLocation ??
    visibleRiderLoc ??
    pickupCoords ??
    dropCoords ??
    fallbackCenter ??
    nearbyCaptains[0]?.location ??
    null;

  const centerPinTarget =
    mapPickMode === 'drop'
      ? (dropCoords ?? pickupCoords ?? focusPoint)
      : (pickupCoords ?? userLocation ?? focusPoint);

  const pointsKey = [
    userLocation ? `${userLocation.lat.toFixed(4)},${userLocation.lng.toFixed(4)}` : '',
    pickupCoords ? `${pickupCoords.lat.toFixed(4)},${pickupCoords.lng.toFixed(4)}` : '',
    dropCoords ? `${dropCoords.lat.toFixed(4)},${dropCoords.lng.toFixed(4)}` : '',
    visibleCaptainLoc ? `${visibleCaptainLoc.lat.toFixed(4)},${visibleCaptainLoc.lng.toFixed(4)}` : '',
    visibleRiderLoc ? `${visibleRiderLoc.lat.toFixed(4)},${visibleRiderLoc.lng.toFixed(4)}` : '',
  ]
    .filter(Boolean)
    .join('|');

  const routeOrigin = visibleCaptainLoc ?? pickupCoords ?? userLocation ?? null;
  const routeDest = dropCoords ?? (visibleCaptainLoc ? visibleRiderLoc ?? pickupCoords : null) ?? null;

  const handleRouteSummary = (sum: { distanceKm: number; durationMinutes: number }) => {
    setRouteSummary(sum);
    onRouteSummary?.(sum);
  };

  return (
    <div className="bg-[#0B0B0E] overflow-hidden">
      {/* Optional Compact Top Chrome Bar */}
      {!hideChromeBar && (
        <div className="px-4 py-2.5 bg-[#0D0D12] border-b border-[#22222A] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2.5">
            {rideEnded ? (
              <span className="inline-flex items-center gap-1.5 text-[#A1A1AA]">
                <Radio className="w-3.5 h-3.5 text-[#71717A]" aria-hidden="true" />
                Location sharing ended
              </span>
            ) : wsStatus === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 text-[#22C55E] font-medium">
                <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse" />
                {locationSharingActive ? 'Live tracking active' : 'Live channel connected'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#F59E0B] font-medium">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                {wsStatus === 'connecting' ? 'Connecting live tracking…' : 'Live tracking not connected'}
              </span>
            )}

            {trafficLevel && (
              <span className="text-[#A1A1AA] font-mono uppercase">Traffic: {trafficLevel}</span>
            )}

            {(typeof liveDistanceKm === 'number' || routeSummary) && (
              <span className="text-[#F0CE68] font-mono tabular-nums">
                {typeof liveDistanceKm === 'number'
                  ? `${liveDistanceKm} km away`
                  : `${routeSummary?.distanceKm} km`}
                {typeof etaMinutesLive === 'number'
                  ? ` · ETA ${etaMinutesLive} min`
                  : routeSummary
                    ? ` · Est. ${routeSummary.durationMinutes} min`
                    : ''}
              </span>
            )}
          </div>

          {userLocation && (
            <span className="font-mono text-[#D4D4D8] tabular-nums hidden sm:inline">
              {formatCoords(userLocation.lat, userLocation.lng)} ({formatAccuracy(userLocation.accuracy)})
            </span>
          )}
        </div>
      )}

      {/* Interactive Map Container with Rapido-Style Floating Controls */}
      <div className={`relative w-full overflow-hidden ${heightClassName}`}>
        {/* Floating Top Pills */}
        {(floatingTopLeft || floatingTopRight || mapPickMode) && (
          <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
              {floatingTopLeft}
              {mapPickMode && (
                <div className={`${floatingTopLeft ? 'hidden md:inline-flex' : 'inline-flex'} rounded-full bg-[#171308]/95 border border-[#D4AF37] px-3 py-1.5 text-[11px] font-medium text-[#F0CE68] shadow-xl backdrop-blur-md items-center gap-1.5`}>
                  <Move className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Move map to set {mapPickMode === 'pickup' ? 'Pickup' : 'Drop'}</span>
                </div>
              )}
            </div>
            {floatingTopRight && (
              <div className="pointer-events-auto shrink-0 max-w-full">{floatingTopRight}</div>
            )}
          </div>
        )}

        {/* Rapido-Style Live Radar Sweep Overlay (while detecting GPS or finding captain) */}
        <AnimatePresence>
          {(gpsLoading || searchingCaptain) && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
            >
              <div className="relative w-40 h-40 flex items-center justify-center">
                <span className="absolute inset-0 rounded-full border border-[#D4AF37]/40 animate-radar-ripple" />
                <span className="absolute inset-0 rounded-full border border-[#F0CE68]/30 animate-radar-ripple-delayed" />
                <span
                  className="absolute inset-2 rounded-full animate-radar-sweep"
                  style={{
                    background:
                      'conic-gradient(from 0deg, rgba(212,175,55,0.28) 0deg, rgba(212,175,55,0) 90deg)',
                  }}
                />
                <span className="px-3 py-1 rounded-full bg-[#09090B]/92 border border-[#D4AF37]/70 text-[10px] font-mono text-[#F0CE68] shadow-xl whitespace-nowrap">
                  {gpsLoading ? 'Locking live GPS…' : 'Finding nearby Captain…'}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Uber/Rapido-Style Fixed Center-Pin Picker when moving map to choose Drop or Pickup */}
        <AnimatePresence>
          {mapPickMode && !gpsLoading && !searchingCaptain && (
            <>
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
              >
                <div className="relative flex flex-col items-center -translate-y-7">
                  <div
                    className={`px-3 py-1 rounded-full text-[10px] font-semibold mb-1.5 border shadow-2xl max-w-[230px] truncate backdrop-blur-md ${
                      mapPickMode === 'pickup'
                        ? 'bg-[#052E16]/95 border-[#22C55E] text-[#86EFAC]'
                        : 'bg-[#191509]/95 border-[#F0CE68] text-[#F0CE68]'
                    }`}
                  >
                    {isPanningCenterPin
                      ? `Move map to aim ${mapPickMode === 'pickup' ? 'Pickup' : 'Drop'}…`
                      : centerPinBusy
                        ? 'Finding address…'
                        : centerPinLabel?.trim()
                          ? centerPinLabel
                          : mapPickMode === 'pickup'
                            ? 'Pickup here'
                            : 'Drop here'}
                  </div>
                  {/* Pin stem + head */}
                  <motion.div
                    animate={{ y: isPanningCenterPin ? -8 : 0 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="flex flex-col items-center"
                  >
                    <span
                      className={`w-6 h-6 rounded-full border-2 border-[#09090B] shadow-2xl flex items-center justify-center ${
                        mapPickMode === 'pickup' ? 'bg-[#22C55E]' : 'bg-[#F0CE68]'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-[#09090B]" />
                    </span>
                    <span
                      className={`w-0.5 h-4 ${
                        mapPickMode === 'pickup' ? 'bg-[#22C55E]' : 'bg-[#F0CE68]'
                      }`}
                    />
                  </motion.div>
                  {/* Ground contact dot */}
                  <span
                    className={`w-2.5 h-1 rounded-full bg-black/70 transition-transform duration-150 ${
                      isPanningCenterPin ? 'scale-125 opacity-60' : 'scale-100 opacity-90'
                    }`}
                  />
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                className="pointer-events-auto absolute bottom-10 left-3 right-16 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 flex items-center justify-start sm:justify-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    const target =
                      centerPinCoordsRef.current ??
                      (mapPickMode === 'drop' ? dropCoords : pickupCoords) ??
                      (focusPoint ? { lat: focusPoint.lat, lng: focusPoint.lng } : null);
                    if (target && onConfirmCenterPin) {
                      onConfirmCenterPin(target);
                    } else if (target && onMapPickCoords) {
                      onMapPickCoords(target);
                    }
                  }}
                  className={`h-9 px-4 rounded-full text-xs font-bold shadow-2xl inline-flex items-center gap-1.5 whitespace-nowrap ${
                    mapPickMode === 'pickup'
                      ? 'bg-[#22C55E] hover:bg-[#4ADE80] text-[#052E16]'
                      : 'btn-gold-gloss text-[#09090B]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Confirm {mapPickMode === 'pickup' ? 'Pickup' : 'Drop'} Location
                </button>
                {onCancelCenterPin && (
                  <button
                    type="button"
                    aria-label={`Cancel ${mapPickMode} pin selection`}
                    onClick={onCancelCenterPin}
                    className="h-9 w-9 rounded-full bg-[#09090B]/95 border border-[#3F3F4C] hover:border-[#F0CE68] text-[#D4D4D8] hover:text-white flex items-center justify-center shadow-2xl shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Floating Bottom-Left Route/Live Pill (clears Google logo watermark; hidden while Confirm bar is active) */}
        {!mapPickMode && (
        <div className="pointer-events-none absolute bottom-10 left-3 z-20 flex flex-wrap items-center gap-2">
          {floatingBottomLeft}
          {hideChromeBar && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="rounded-full bg-[#09090B]/92 border border-[#2C2C35] px-3 py-1 text-[10px] font-medium backdrop-blur-md shadow-lg inline-flex items-center gap-2"
            >
              {rideEnded ? (
                <span className="text-[#A1A1AA]">Sharing ended</span>
              ) : wsStatus === 'connected' ? (
                <span className="inline-flex items-center gap-1.5 text-[#22C55E]">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#22C55E] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#22C55E]" />
                  </span>
                  {locationSharingActive ? 'Sharing Live' : 'Live'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#F59E0B]">
                  <WifiOff className="w-3 h-3" aria-hidden="true" />
                  Offline
                </span>
              )}
              {(typeof liveDistanceKm === 'number' || routeSummary) && (
                <>
                  <span className="text-[#52525B]">·</span>
                  <span className="font-mono text-[#F0CE68] tabular-nums">
                    {typeof liveDistanceKm === 'number'
                      ? `${liveDistanceKm} km`
                      : `${routeSummary?.distanceKm} km`}
                    {typeof etaMinutesLive === 'number'
                      ? ` · ${etaMinutesLive} min`
                      : routeSummary
                        ? ` · ${routeSummary.durationMinutes} min`
                        : ''}
                  </span>
                </>
              )}
            </motion.div>
          )}
        </div>
        )}

        {/* Rapido-Style Floating Circular My GPS Button */}
        {onCenterOnUser && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.07 }}
            whileTap={{ scale: 0.92 }}
            onClick={onCenterOnUser}
            disabled={gpsLoading}
            aria-label="Use my live GPS location"
            title="Use My Location"
            className="absolute bottom-10 right-3 z-20 w-11 h-11 rounded-full bg-[#0D0D12]/95 border border-[#5C4918] hover:border-[#F0CE68] text-[#F0CE68] shadow-2xl backdrop-blur-md flex items-center justify-center transition-colors"
          >
            {userLocation && !gpsLoading && (
              <span className="pointer-events-none absolute inset-0 rounded-full border border-[#2DD4BF]/50 animate-radar-ripple" />
            )}
            {gpsLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-[#F0CE68]" aria-hidden="true" />
            ) : (
              <Crosshair className="w-5 h-5" aria-hidden="true" />
            )}
          </motion.button>
        )}

        {!mapsApiKeyConfigured ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#09090B] space-y-2">
            <AlertTriangle className="w-6 h-6 text-[#F59E0B]" aria-hidden="true" />
            <p className="text-xs font-medium text-[#F5F2EB]">Google Maps display key is not configured in this environment.</p>
            <p className="text-[11px] text-[#A1A1AA] max-w-md">
              Real browser GPS detection and live coordinate sharing still work below. Add{' '}
              <span className="font-mono text-[#F0CE68]">VITE_GOOGLE_MAPS_API_KEY</span> to render the interactive map.
            </p>
            {userLocation && (
              <div className="mt-2 rounded-xl bg-[#141419] border border-[#2C2C35] px-3 py-2 text-[11px] font-mono text-[#F0CE68]">
                Your GPS: {formatCoords(userLocation.lat, userLocation.lng)} · {formatAccuracy(userLocation.accuracy)}
              </div>
            )}
          </div>
        ) : !focusPoint ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#09090B] space-y-2">
            <Crosshair className="w-6 h-6 text-[#D4AF37]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F5F2EB]">No location selected yet</p>
            <p className="text-xs text-[#A1A1AA] max-w-sm">
              Tap the GPS crosshair button to read your real browser coordinates, or choose pickup and drop landmarks.
            </p>
          </div>
        ) : (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={{ lat: focusPoint.lat, lng: focusPoint.lng }}
            defaultZoom={13}
            colorScheme="DARK"
            gestureHandling="greedy"
            disableDefaultUI={true}
            zoomControl={false}
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={false}
            className="w-full h-full"
            onClick={(e) => {
              if (!mapPickMode) return;
              // Handled smoothly via MapCenterPinController panTo; keep legacy fallback if callback provided
              if (!onDropCoordsChange && onMapPickCoords) {
                const latLng = e.detail?.latLng;
                if (latLng) {
                  onMapPickCoords({
                    lat: Number(latLng.lat.toFixed(6)),
                    lng: Number(latLng.lng.toFixed(6)),
                  });
                }
              }
            }}
          >
            <MapViewportFitter pointsKey={pointsKey} suppressAutoFit={suppressAutoFit || Boolean(mapPickMode) || isDraggingPickup || isDraggingDrop} />
            <MapCenterPinController
              activeMode={mapPickMode}
              initialTarget={centerPinTarget}
              centerRef={centerPinCoordsRef}
              onPanningChange={setIsPanningCenterPin}
              onCenterChange={(mode, coords) => {
                if (mode === 'drop' && onDropCoordsChange) {
                  onDropCoordsChange(coords, 'center-pin');
                } else if (mode === 'pickup' && onPickupCoordsChange) {
                  onPickupCoordsChange(coords, 'center-pin');
                } else if (onMapPickCoords) {
                  onMapPickCoords(coords);
                }
              }}
            />
            <MapRecenterController
              target={userLocation ?? pickupCoords ?? focusPoint}
              trigger={recenterTrigger}
            />

            {routeOrigin && routeDest && !rideEnded && (
              <RoutePolylineOverlay
                origin={routeOrigin}
                destination={routeDest}
                suppressAutoFit={suppressAutoFit || Boolean(mapPickMode) || isDraggingPickup || isDraggingDrop}
                onRouteSummary={handleRouteSummary}
                onRouteError={onRouteError}
              />
            )}

            {/* User live GPS marker (Rapido-style dual teal radar rings) */}
            {userLocation && (
              <AdvancedMarker
                position={{ lat: userLocation.lat, lng: userLocation.lng }}
                title="Your Live GPS Location"
              >
                <div className="relative flex flex-col items-center">
                  <span className="px-2 py-0.5 mb-1 rounded-full bg-[#042F2E]/95 border border-[#14B8A6] text-[10px] font-medium text-[#5EEAD4] whitespace-nowrap shadow-lg">
                    You · {userLocation.accuracy ? `±${Math.round(userLocation.accuracy)}m` : 'GPS'}
                  </span>
                  <div className="relative w-7 h-7 flex items-center justify-center">
                    <span className="absolute inset-0 rounded-full bg-[#14B8A6]/45 animate-radar-ripple" />
                    <span className="absolute inset-0 rounded-full bg-[#2DD4BF]/30 animate-radar-ripple-delayed" />
                    <span className="relative w-3.5 h-3.5 rounded-full bg-[#2DD4BF] border-2 border-[#09090B] shadow-md" />
                  </div>
                </div>
              </AdvancedMarker>
            )}

            {/* Pickup pin (draggable emerald radar beacon; hidden while center-pin picking pickup) */}
            {pickupCoords && mapPickMode !== 'pickup' && (
              <AdvancedMarker
                position={pickupCoords}
                zIndex={35}
                draggable={Boolean(draggablePickup && onPickupCoordsChange && !rideEnded)}
                title={
                  draggablePickup && onPickupCoordsChange
                    ? `Pickup: ${pickupLabel} (Drag pin to move)`
                    : `Pickup: ${pickupLabel}`
                }
                onDragStart={() => setIsDraggingPickup(true)}
                onDragEnd={(e) => {
                  setIsDraggingPickup(false);
                  const next = extractEventCoords(e.latLng);
                  if (next && onPickupCoordsChange) {
                    onPickupCoordsChange(next, 'drag');
                  }
                }}
              >
                <div
                  className={`flex flex-col items-center transition-transform duration-150 ${
                    draggablePickup && onPickupCoordsChange
                      ? 'cursor-grab active:cursor-grabbing hover:scale-105'
                      : ''
                  } ${isDraggingPickup ? 'scale-110 -translate-y-2' : ''}`}
                >
                  <span className="px-2.5 py-0.5 mb-1 rounded-full bg-[#09090B]/95 border border-[#22C55E] text-[10px] font-semibold text-[#86EFAC] whitespace-nowrap max-w-[160px] truncate shadow-xl inline-flex items-center gap-1">
                    {draggablePickup && onPickupCoordsChange ? (
                      <>
                        <Move className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>{isDraggingPickup ? 'Release Pickup' : 'Pickup · Drag'}</span>
                      </>
                    ) : (
                      'Pickup'
                    )}
                  </span>
                  <span className="relative w-6 h-6 flex items-center justify-center">
                    <span className="absolute inset-0 rounded-full bg-[#22C55E]/40 animate-radar-ripple" />
                    <span className="relative w-3.5 h-3.5 rounded-full bg-[#22C55E] border-2 border-[#09090B] shadow-md" />
                  </span>
                </div>
              </AdvancedMarker>
            )}

            {/* Rapido-style Drop pin (draggable gold beacon; hidden while center-pin picking drop) */}
            {dropCoords && mapPickMode !== 'drop' && (
              <AdvancedMarker
                position={dropCoords}
                zIndex={40}
                draggable={Boolean(draggableDrop && onDropCoordsChange && !rideEnded)}
                title={
                  draggableDrop && onDropCoordsChange
                    ? `Drop: ${dropLabel} (Drag pin to change)`
                    : `Drop: ${dropLabel}`
                }
                onDragStart={() => setIsDraggingDrop(true)}
                onDragEnd={(e) => {
                  setIsDraggingDrop(false);
                  const next = extractEventCoords(e.latLng);
                  if (next && onDropCoordsChange) {
                    onDropCoordsChange(next, 'drag');
                  }
                }}
              >
                <div
                  className={`flex flex-col items-center transition-transform duration-150 ${
                    draggableDrop && onDropCoordsChange
                      ? 'cursor-grab active:cursor-grabbing hover:scale-105'
                      : ''
                  } ${isDraggingDrop ? 'scale-110 -translate-y-2' : ''}`}
                >
                  <span className="px-2.5 py-0.5 mb-1 rounded-full bg-[#191509]/95 border border-[#F0CE68] text-[10px] font-semibold text-[#F0CE68] whitespace-nowrap max-w-[160px] truncate shadow-xl inline-flex items-center gap-1">
                    {draggableDrop && onDropCoordsChange ? (
                      <>
                        <Move className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>{isDraggingDrop ? 'Release Drop' : 'Drop · Drag'}</span>
                      </>
                    ) : (
                      'Drop'
                    )}
                  </span>
                  <span className="relative w-5 h-5 rounded-sm bg-[#F0CE68] border-2 border-[#09090B] shadow-xl flex items-center justify-center animate-gold-breathe">
                    <span className="w-1.5 h-1.5 bg-[#09090B]" />
                  </span>
                </div>
              </AdvancedMarker>
            )}

            {/* Active ride rider live marker (when distinct from local user) */}
            {visibleRiderLoc &&
              (!userLocation ||
                visibleRiderLoc.lat !== userLocation.lat ||
                visibleRiderLoc.lng !== userLocation.lng) && (
                <AdvancedMarker
                  position={{ lat: visibleRiderLoc.lat, lng: visibleRiderLoc.lng }}
                  title={`${riderLabel} Live Location`}
                >
                  <div className="flex flex-col items-center">
                    <span className="px-2 py-0.5 mb-1 rounded-full bg-[#09090B]/95 border border-[#38BDF8] text-[10px] text-[#7DD3FC] whitespace-nowrap">
                      {riderLabel}
                    </span>
                    <span className="w-4 h-4 rounded-full bg-[#38BDF8] border-2 border-[#09090B] shadow-md" />
                  </div>
                </AdvancedMarker>
              )}

            {/* Active ride Captain live marker */}
            {visibleCaptainLoc && (
              <CaptainLiveMarker
                location={visibleCaptainLoc}
                label={captainLabel}
                etaMinutes={etaMinutesLive}
              />
            )}

            {/* Nearby Captains on Rider Booking Map */}
            {nearbyCaptains.map((cap) => (
              <CaptainLiveMarker
                key={cap.id}
                location={cap.location}
                label={`${cap.fullName.split(' ')[0]}`}
                etaMinutes={cap.etaMinutes}
                vehicleType={cap.vehicleType}
              />
            ))}
          </GoogleMap>
        )}
      </div>

      {/* Subtle Coordinate Telemetry Strip (avoid duplicate GPS line on map-first booking card) */}
      {(visibleCaptainLoc || visibleRiderLoc || (!hideChromeBar && userLocation)) && (
        <div className="px-4 py-2 bg-[#0C0C10] border-t border-[#1E1E26] flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#A1A1AA]">
          {userLocation && (
            <span className="font-mono tabular-nums">
              <strong className="text-[#5EEAD4]">GPS:</strong> {formatCoords(userLocation.lat, userLocation.lng)} ·{' '}
              {formatAccuracy(userLocation.accuracy)} · {formatRelativeAge(userLocation.updatedAt)}
            </span>
          )}
          {visibleCaptainLoc && (
            <span className="font-mono tabular-nums">
              <strong className="text-[#F0CE68]">{captainLabel}:</strong>{' '}
              {formatCoords(visibleCaptainLoc.lat, visibleCaptainLoc.lng)} ·{' '}
              {formatRelativeAge(visibleCaptainLoc.updatedAt)}
            </span>
          )}
          {visibleRiderLoc && (
            <span className="font-mono tabular-nums">
              <strong className="text-[#7DD3FC]">{riderLabel}:</strong>{' '}
              {formatCoords(visibleRiderLoc.lat, visibleRiderLoc.lng)} ·{' '}
              {formatRelativeAge(visibleRiderLoc.updatedAt)}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

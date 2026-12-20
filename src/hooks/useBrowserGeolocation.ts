import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoPoint } from '../types/mobilink';
import { getLocationErrorMessage } from '../utils/liveLocation';

export type GeolocationPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported' | 'unknown';

export interface UseBrowserGeolocationResult {
  position: GeoPoint | null;
  loading: boolean;
  watching: boolean;
  error: string | null;
  permissionState: GeolocationPermissionState;
  detectOnce: () => Promise<GeoPoint | null>;
  startWatching: (onUpdate?: (pt: GeoPoint) => void) => void;
  stopWatching: () => void;
  clearError: () => void;
}

function toGeoPoint(pos: GeolocationPosition): GeoPoint {
  return {
    lat: Number(pos.coords.latitude.toFixed(6)),
    lng: Number(pos.coords.longitude.toFixed(6)),
    accuracy: Number.isFinite(pos.coords.accuracy) ? Number(pos.coords.accuracy.toFixed(1)) : undefined,
    heading: pos.coords.heading !== null && Number.isFinite(pos.coords.heading) ? Number(pos.coords.heading.toFixed(1)) : null,
    speed: pos.coords.speed !== null && Number.isFinite(pos.coords.speed) ? Number(pos.coords.speed.toFixed(2)) : null,
    updatedAt: new Date(pos.timestamp || Date.now()).toISOString(),
  };
}

/**
 * Wraps browser Geolocation API cleanly for real GPS detection and live watching.
 * Never fabricates or falls back to a hardcoded location.
 */
export function useBrowserGeolocation(): UseBrowserGeolocationResult {
  const [position, setPosition] = useState<GeoPoint | null>(null);
  const [loading, setLoading] = useState(false);
  const [watching, setWatching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<GeolocationPermissionState>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'unknown' : 'unsupported'
  );

  const watchIdRef = useRef<number | null>(null);
  const onUpdateRef = useRef<((pt: GeoPoint) => void) | undefined>(undefined);
  const inFlightDetectRef = useRef<Promise<GeoPoint | null> | null>(null);
  const watchFallbackUsedRef = useRef(false);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermissionState('unsupported');
      return;
    }
    if (!navigator.permissions?.query) return;

    let cancelled = false;
    let statusRef: PermissionStatus | null = null;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        statusRef = status;
        setPermissionState(status.state as GeolocationPermissionState);
        status.onchange = () => {
          if (!cancelled) setPermissionState(status.state as GeolocationPermissionState);
        };
      })
      .catch(() => {
        // Permissions API unavailable in some browsers
      });

    return () => {
      cancelled = true;
      if (statusRef) statusRef.onchange = null;
    };
  }, []);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    onUpdateRef.current = undefined;
    watchFallbackUsedRef.current = false;
    setWatching(false);
  }, []);

  useEffect(() => {
    return () => {
      stopWatching();
    };
  }, [stopWatching]);

  const detectOnce = useCallback((): Promise<GeoPoint | null> => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      const msg = 'Geolocation is not supported by this browser.';
      setPermissionState('unsupported');
      setError(msg);
      return Promise.resolve(null);
    }

    if (inFlightDetectRef.current) {
      return inFlightDetectRef.current;
    }

    setLoading(true);
    setError(null);

    const readPosition = (opts: PositionOptions) =>
      new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, opts);
      });

    const promise = (async (): Promise<GeoPoint | null> => {
      try {
        // Stage 1: Try high accuracy GPS first
        const pos = await readPosition({
          enableHighAccuracy: true,
          timeout: 7000,
          maximumAge: 10000,
        });
        const pt = toGeoPoint(pos);
        setPosition(pt);
        setPermissionState('granted');
        setError(null);
        return pt;
      } catch (firstErr) {
        const err = firstErr as GeolocationPositionError;
        // Never retry if user/browser explicitly denied permission (code 1)
        if (err?.code === 1) {
          setPermissionState('denied');
          setError(getLocationErrorMessage(err.code, err.message));
          return null;
        }
        // Stage 2: Automatic fallback to Wi-Fi/network positioning for laptops & indoors
        try {
          const fallbackPos = await readPosition({
            enableHighAccuracy: false,
            timeout: 12000,
            maximumAge: 60000,
          });
          const pt = toGeoPoint(fallbackPos);
          setPosition(pt);
          setPermissionState('granted');
          setError(null);
          return pt;
        } catch (secondErr) {
          const finalErr = secondErr as GeolocationPositionError;
          if (finalErr?.code === 1) setPermissionState('denied');
          setError(getLocationErrorMessage(finalErr?.code, finalErr?.message));
          return null;
        }
      } finally {
        setLoading(false);
        inFlightDetectRef.current = null;
      }
    })();

    inFlightDetectRef.current = promise;
    return promise;
  }, []);

  const startWatching = useCallback((onUpdate?: (pt: GeoPoint) => void) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermissionState('unsupported');
      setError('Geolocation is not supported by this browser.');
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    onUpdateRef.current = onUpdate;
    watchFallbackUsedRef.current = false;
    setError(null);
    setLoading(true);
    setWatching(true);

    const subscribe = (highAccuracy: boolean) => {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const pt = toGeoPoint(pos);
          setPosition(pt);
          setPermissionState('granted');
          setLoading(false);
          setError(null);
          onUpdateRef.current?.(pt);
        },
        (err) => {
          if (err.code === 1) {
            setPermissionState('denied');
            setError(getLocationErrorMessage(err.code, err.message));
            setLoading(false);
            stopWatching();
            return;
          }
          if (highAccuracy && !watchFallbackUsedRef.current && (err.code === 2 || err.code === 3)) {
            watchFallbackUsedRef.current = true;
            if (watchIdRef.current !== null) {
              navigator.geolocation.clearWatch(watchIdRef.current);
              watchIdRef.current = null;
            }
            subscribe(false);
            return;
          }
          setError(getLocationErrorMessage(err.code, err.message));
          setLoading(false);
        },
        {
          enableHighAccuracy: highAccuracy,
          timeout: highAccuracy ? 10000 : 15000,
          maximumAge: highAccuracy ? 3000 : 30000,
        }
      );
    };

    subscribe(true);
  }, [stopWatching]);

  const clearError = useCallback(() => setError(null), []);

  return {
    position,
    loading,
    watching,
    error,
    permissionState,
    detectOnce,
    startWatching,
    stopWatching,
    clearError,
  };
}

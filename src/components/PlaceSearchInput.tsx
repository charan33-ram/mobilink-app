import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Loader2, X } from 'lucide-react';
import { LOCATION_DIRECTORY } from '../types/mobilink';
import { resolveDirectoryCoords } from '../utils/liveLocation';
import { forwardGeocodeText } from '../utils/reverseGeocode';

interface PlaceSearchInputProps {
  id: string;
  label: string;
  value: string;
  mapsEnabled: boolean;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  biasCoords?: { lat: number; lng: number } | null;
  onChange: (value: string, coords?: { lat: number; lng: number } | null) => void;
  rightSlot?: React.ReactNode;
}

export const PlaceSearchInput: React.FC<PlaceSearchInputProps> = ({
  id,
  label,
  value,
  mapsEnabled,
  placeholder,
  inputRef,
  biasCoords,
  onChange,
  rightSlot,
}) => {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [resolvingEnter, setResolvingEnter] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const resolvedRef = inputRef ?? internalInputRef;
  const justSelectedRef = useRef(false);
  const topPickRef = useRef<(() => Promise<boolean>) | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filteredDirectory = LOCATION_DIRECTORY.filter((l) => {
    const q = value.trim().toLowerCase();
    if (!q) return true;
    return l.name.toLowerCase().includes(q) || l.area.toLowerCase().includes(q);
  }).slice(0, 6);

  const handleSelectValue = useCallback(
    (text: string, coords?: { lat: number; lng: number } | null) => {
      justSelectedRef.current = true;
      onChange(text, coords ?? null);
      setOpen(false);
      window.setTimeout(() => {
        justSelectedRef.current = false;
      }, 250);
    },
    [onChange]
  );

  const handleKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (topPickRef.current) {
        setResolvingEnter(true);
        const picked = await topPickRef.current();
        setResolvingEnter(false);
        if (picked) return;
      }
      const trimmed = value.trim();
      if (trimmed.length >= 3) {
        const dir = resolveDirectoryCoords(trimmed);
        if (dir) {
          handleSelectValue(trimmed, dir);
          return;
        }
        setResolvingEnter(true);
        const geocoded = await forwardGeocodeText(trimmed, biasCoords);
        setResolvingEnter(false);
        if (geocoded) {
          handleSelectValue(geocoded.address, geocoded.coords);
        } else {
          setOpen(false);
        }
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="block text-xs text-[#A1A1AA]">
          {label}
        </label>
        {rightSlot}
      </div>
      <div className="relative">
        <input
          ref={resolvedRef}
          id={id}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => {
            setFocused(true);
            setOpen(true);
          }}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            void handleKeyDown(e);
          }}
          onChange={(e) => {
            const next = e.target.value;
            justSelectedRef.current = false;
            onChange(next, resolveDirectoryCoords(next) ?? null);
            setOpen(true);
          }}
          className={`w-full h-11 pl-3 ${value || resolvingEnter ? 'pr-9' : 'pr-3'} rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB] placeholder:text-[#71717A] focus:outline-none focus-visible:border-[#D4AF37]`}
        />
        {resolvingEnter ? (
          <Loader2
            className="w-3.5 h-3.5 animate-spin text-[#D4AF37] absolute right-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
        ) : value ? (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              justSelectedRef.current = false;
              onChange('', null);
              setOpen(true);
              resolvedRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#1F1F27] hover:bg-[#2C2C35] text-[#A1A1AA] hover:text-[#F5F2EB] flex items-center justify-center transition-colors"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open &&
        (mapsEnabled ? (
          <GooglePlacesSuggestions
            query={value}
            active={focused || open}
            biasCoords={biasCoords}
            suppressFetch={justSelectedRef.current}
            fallbackDirectory={filteredDirectory}
            registerTopPick={(fn) => {
              topPickRef.current = fn;
            }}
            onSelect={handleSelectValue}
          />
        ) : filteredDirectory.length > 0 ? (
          <ul className="absolute left-0 right-0 z-50 mt-1 rounded-xl bg-[#131318] border border-[#2C2C35] shadow-2xl overflow-hidden max-h-56 overflow-y-auto">
            {filteredDirectory.map((loc) => (
              <li key={loc.name}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelectValue(loc.name, { lat: loc.lat, lng: loc.lng })}
                  className="w-full px-3 py-2.5 text-left text-xs text-[#F5F2EB] hover:bg-[#1F1B10] flex items-center gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                  <span className="truncate">{loc.name}</span>
                  <span className="ml-auto text-[10px] text-[#71717A] shrink-0">{loc.area}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null)}
    </div>
  );
};

interface GooglePlacesSuggestionsProps {
  query: string;
  active: boolean;
  biasCoords?: { lat: number; lng: number } | null;
  suppressFetch: boolean;
  fallbackDirectory: ReadonlyArray<{ name: string; area: string; lat: number; lng: number }>;
  registerTopPick: (fn: (() => Promise<boolean>) | null) => void;
  onSelect: (text: string, coords?: { lat: number; lng: number } | null) => void;
}

function GooglePlacesSuggestions({
  query,
  active,
  biasCoords,
  suppressFetch,
  fallbackDirectory,
  registerTopPick,
  onSelect,
}: GooglePlacesSuggestionsProps) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const reqIdRef = useRef(0);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = query.trim();
  const isCoordLabel = trimmed.startsWith('My GPS (') || trimmed.startsWith('Pinned (');
  const biasLat = biasCoords?.lat;
  const biasLng = biasCoords?.lng;

  useEffect(() => {
    if (!active || suppressFetch) return;

    if (!placesLib || trimmed.length < 3 || isCoordLabel) {
      reqIdRef.current += 1;
      setSuggestions([]);
      setError(null);
      setLoading(false);
      return;
    }

    const thisReqId = ++reqIdRef.current;
    let settled = false;

    const timer = window.setTimeout(() => {
      if (thisReqId !== reqIdRef.current) return;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      setLoading(true);
      setError(null);

      // Guard against any slow/hanging autocomplete call so UI never sticks on "Searching places…"
      const timeoutGuard = window.setTimeout(() => {
        if (settled || thisReqId !== reqIdRef.current) return;
        settled = true;
        setLoading(false);
        setError('Places lookup is slow right now.');
      }, 4500);

      const request: google.maps.places.AutocompleteRequest = {
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      };
      if (typeof biasLat === 'number' && typeof biasLng === 'number') {
        request.locationBias = {
          center: { lat: biasLat, lng: biasLng },
          radius: 50000,
        };
      }

      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        .then((res) => {
          if (settled || thisReqId !== reqIdRef.current) return;
          settled = true;
          window.clearTimeout(timeoutGuard);
          setSuggestions(res.suggestions ?? []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (settled || thisReqId !== reqIdRef.current) return;
          settled = true;
          window.clearTimeout(timeoutGuard);
          setSuggestions([]);
          setLoading(false);
          const msg = String((err as { message?: unknown })?.message ?? err ?? '');
          if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError('Live place suggestions unavailable.');
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [placesLib, active, trimmed, isCoordLabel, suppressFetch, biasLat, biasLng, retryCount]);

  const handlePickSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const pred = suggestion.placePrediction;
      if (!pred) return false;
      const labelText = pred.text.text;
      setPicking(true);
      try {
        const place = pred.toPlace();
        await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
        const loc = place.location;
        const formatted = (place.formattedAddress || labelText).replace(/,\s*India$/i, '').trim();
        let coords = loc ? { lat: Number(loc.lat().toFixed(6)), lng: Number(loc.lng().toFixed(6)) } : null;
        if (!coords) {
          const geocoded = await forwardGeocodeText(labelText, biasCoords);
          coords = geocoded?.coords ?? null;
        }
        sessionTokenRef.current = null;
        onSelect(formatted || labelText, coords);
        return true;
      } catch {
        const geocoded = await forwardGeocodeText(labelText, biasCoords);
        sessionTokenRef.current = null;
        onSelect(geocoded?.address || labelText, geocoded?.coords ?? null);
        return true;
      } finally {
        setPicking(false);
      }
    },
    [onSelect, biasCoords]
  );

  useEffect(() => {
    registerTopPick(async () => {
      if (suggestions.length > 0) {
        return handlePickSuggestion(suggestions[0]);
      }
      if (fallbackDirectory.length > 0 && trimmed.length >= 2) {
        const loc = fallbackDirectory[0];
        onSelect(loc.name, { lat: loc.lat, lng: loc.lng });
        return true;
      }
      return false;
    });
    return () => registerTopPick(null);
  }, [suggestions, fallbackDirectory, trimmed, handlePickSuggestion, onSelect, registerTopPick]);

  if (loading || picking) {
    return (
      <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl bg-[#131318] border border-[#2C2C35] px-3 py-2.5 text-xs text-[#A1A1AA] flex items-center gap-2 shadow-2xl">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" aria-hidden="true" />
        {picking ? 'Setting location…' : 'Searching places…'}
      </div>
    );
  }

  if (suggestions.length === 0 && fallbackDirectory.length === 0 && !error) {
    return null;
  }

  return (
    <AnimatePresence>
    <motion.ul
      initial={{ opacity: 0, y: -6, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.18 }}
      className="absolute left-0 right-0 z-50 mt-1 rounded-xl bg-[#131318] border border-[#2C2C35] shadow-2xl overflow-hidden max-h-60 overflow-y-auto"
    >
      {error && (
        <li className="px-3 py-2 text-[11px] text-[#F59E0B] flex items-center justify-between border-b border-[#27272E]">
          <span>{error}</span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setRetryCount((c) => c + 1)}
            className="underline text-[#F0CE68]"
          >
            Retry
          </button>
        </li>
      )}
      {suggestions.map((s) => {
        const pred = s.placePrediction;
        if (!pred) return null;
        return (
          <li key={pred.placeId || pred.text.text}>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handlePickSuggestion(s)}
              className="w-full px-3 py-2.5 text-left text-xs text-[#F5F2EB] hover:bg-[#1F1B10] flex items-center gap-2 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-[#F0CE68] shrink-0" aria-hidden="true" />
              <span className="truncate">{pred.text.text}</span>
            </button>
          </li>
        );
      })}
      {suggestions.length === 0 &&
        fallbackDirectory.map((loc) => (
          <li key={loc.name}>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onSelect(loc.name, { lat: loc.lat, lng: loc.lng })}
              className="w-full px-3 py-2.5 text-left text-xs text-[#F5F2EB] hover:bg-[#1F1B10] flex items-center gap-2 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-[#71717A] shrink-0" aria-hidden="true" />
              <span className="truncate">{loc.name}</span>
              <span className="ml-auto text-[10px] text-[#71717A] shrink-0">{loc.area}</span>
            </button>
          </li>
        ))}
    </motion.ul>
    </AnimatePresence>
  );
}

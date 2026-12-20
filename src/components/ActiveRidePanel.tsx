import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PhoneCall,
  Send,
  ShieldAlert,
  Star,
  AlertTriangle,
  Route,
  RefreshCw,
  CheckCircle2,
  X,
  Clock,
  Crosshair,
  Radio,
  Square,
  Loader2,
  KeyRound,
  ShieldCheck,
  MessageSquare,
} from 'lucide-react';
import type { GeoPoint, RideRecord } from '../types/mobilink';
import { CANCELLATION_REASONS, LIFECYCLE_STEPS, QUICK_MESSAGES } from '../types/mobilink';
import {
  extractPinFromMessage,
  getNextLifecycleStatus,
  getRidePickupOtp,
  normalizeRideOtp,
} from '../utils/mobilinkEngine';
import { formatAccuracy, formatCoords, isActiveTrackingStatus, resolveDirectoryCoords } from '../utils/liveLocation';
import type { UseBrowserGeolocationResult } from '../hooks/useBrowserGeolocation';
import { GoogleLiveMap } from './GoogleLiveMap';
import { Avatar } from './Avatar';

interface ActiveRidePanelProps {
  ride: RideRecord;
  viewerRole: 'rider' | 'captain';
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
  geo: UseBrowserGeolocationResult;
  mapsApiKeyConfigured: boolean;
  wsStatus: 'connected' | 'connecting' | 'disconnected';
  emergencyContacts: { id: string; name: string; relation: string; phone: string }[];
  hideMap?: boolean;
}

export const ActiveRidePanel: React.FC<ActiveRidePanelProps> = ({
  ride,
  viewerRole,
  onAdvanceStatus,
  onCancelRide,
  onSendMessage,
  onProposeRouteChange,
  onRespondRouteChange,
  onSubmitRating,
  onTriggerSos,
  onReportSuspicious,
  onShareLocationUpdate,
  onStopLocationSharing,
  geo,
  mapsApiKeyConfigured,
  wsStatus,
  emergencyContacts,
  hideMap = false,
}) => {
  const [messageInput, setMessageInput] = useState('');
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>(CANCELLATION_REASONS[0]);
  const [cancelNote, setCancelNote] = useState('');
  const [cancelActor, setCancelActor] = useState<'rider' | 'captain'>(viewerRole);

  const [showSosModal, setShowSosModal] = useState(false);
  const [sosNote, setSosNote] = useState('');
  const [showRouteForm, setShowRouteForm] = useState(false);
  const [routeName, setRouteName] = useState('Outer Ring Road Express Bypass');
  const [routeReason, setRouteReason] = useState('Heavy congestion detected on primary corridor');
  const [routeFareDelta, setRouteFareDelta] = useState(18);

  const [stars, setStars] = useState(5);
  const [behaviour, setBehaviour] = useState(5);
  const [punctuality, setPunctuality] = useState(5);
  const [communication, setCommunication] = useState(5);
  const [safety, setSafety] = useState(5);
  const [comment, setComment] = useState('');

  const [secondsLeft, setSecondsLeft] = useState(ride.confirmationWindowSeconds);
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [captainOtpInput, setCaptainOtpInput] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [askingRider, setAskingRider] = useState(false);
  const [pinRequestNotice, setPinRequestNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const otpInputRef = React.useRef<HTMLInputElement | null>(null);
  const chatScrollRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCaptainOtpInput('');
    setOtpError(null);
    setPinRequestNotice(null);
    setActionError(null);
  }, [ride.id, ride.status]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ride.messages.length]);

  useEffect(() => {
    const update = () => {
      const diff = Math.max(0, Math.floor((new Date(ride.confirmationDeadlineIso).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [ride.confirmationDeadlineIso]);

  const currentIdx = LIFECYCLE_STEPS.indexOf(ride.status);
  const nextStatus = getNextLifecycleStatus(ride.status);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const needsRating =
    ride.status === 'COMPLETED' &&
    ((viewerRole === 'rider' && !ride.riderReviewed) || (viewerRole === 'captain' && !ride.captainReviewed));

  const counterpartName = viewerRole === 'rider' ? ride.captainName || 'Finding Captain' : ride.riderName;
  const counterpartAvatar = viewerRole === 'rider' ? ride.captainAvatar : ride.riderAvatar;
  const counterpartPhone = viewerRole === 'rider' ? ride.captainPhone : ride.riderPhone;

  const rideActive = isActiveTrackingStatus(ride.status);
  const rideEnded = !rideActive;
  const wasActiveRef = React.useRef(rideActive);

  // Automatically stop GPS watching when an active ride ends or cancels
  useEffect(() => {
    if (wasActiveRef.current && rideEnded && geo.watching) {
      geo.stopWatching();
    }
    wasActiveRef.current = rideActive;
  }, [rideActive, rideEnded, geo.watching, geo.stopWatching]);

  const pickupCoords = ride.pickupCoords ?? resolveDirectoryCoords(ride.pickup) ?? null;
  const dropCoords = ride.dropCoords ?? resolveDirectoryCoords(ride.drop) ?? null;

  const pickupOtp = getRidePickupOtp(ride);
  const showPickupOtp = ['OFFERED', 'ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED'].includes(ride.status);
  const sharedPinInChat = (() => {
    if (viewerRole !== 'captain') return null;
    for (let i = ride.messages.length - 1; i >= 0; i -= 1) {
      const m = ride.messages[i];
      if (m.senderRole === 'rider') {
        const extracted = extractPinFromMessage(m.text);
        if (extracted) return extracted;
      }
    }
    return null;
  })();

  const liveEtaLabel = (() => {
    if (ride.status === 'COMPLETED') return 'Ride Completed';
    if (ride.status === 'CANCELLED') return 'Ride Cancelled';
    if (ride.status === 'ARRIVED') return 'Captain Arrived';
    if (ride.status === 'IN_PROGRESS') {
      const eta = ride.etaMinutesLive ?? ride.durationMinutes;
      return `On ride · ${eta} min left`;
    }
    if (ride.status === 'CAPTAIN_ARRIVING' || ride.status === 'ACCEPTED') {
      const eta = ride.etaMinutesLive ?? Math.max(2, Math.min(8, Math.round(ride.durationMinutes * 0.35)));
      return `Arriving in ${eta} min`;
    }
    return 'Finding Captain…';
  })();

  const runAction = async (fn: () => Promise<void>, fallbackMessage: string) => {
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : fallbackMessage);
    }
  };

  const handleDetectOnceAndPush = async () => {
    const pt = await geo.detectOnce();
    if (pt) {
      setRecenterTrigger((n) => n + 1);
      if (rideActive) {
        await runAction(
          () => onShareLocationUpdate(ride.id, viewerRole, pt),
          'Unable to share updated GPS location.'
        );
      }
    }
  };

  const handleToggleShareLive = () => {
    if (geo.watching) {
      void runAction(
        () => onStopLocationSharing(ride.id),
        'Unable to stop live location sharing.'
      );
    } else if (rideActive) {
      geo.startWatching((pt) => {
        void onShareLocationUpdate(ride.id, viewerRole, pt).catch((err) => {
          setActionError(err instanceof Error ? err.message : 'Unable to send live GPS update.');
        });
      });
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="surface-obsidian rounded-2xl overflow-hidden"
    >
      {/* Top Active Ride Header */}
      <div className="px-5 py-4 border-b border-[#27272E] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-[#D4AF37]">{ride.id}</span>
            <span className="text-xs text-[#71717A]">·</span>
            <span className="text-xs font-semibold text-[#F5F2EB]">{ride.status.replace('_', ' ')}</span>
            {ride.reassignmentCount > 0 && (
              <span className="text-xs text-[#F0CE68]">
                · Reassigned ×{ride.reassignmentCount}
              </span>
            )}
          </div>
          <h3 className="text-base font-semibold text-[#F5F2EB] mt-0.5">
            {ride.pickup} → {ride.drop}
          </h3>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {['OFFERED', 'ACCEPTED'].includes(ride.status) && (
            <span className="text-xs font-mono tabular-nums text-[#F0CE68] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1C170A] border border-[#5C4918]">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {mins}:{secs}
            </span>
          )}
          <span className="text-xs font-mono font-semibold text-[#F0CE68] tabular-nums">
            ₹{ride.fareBreakdown.totalFare}
          </span>
        </div>
      </div>

      {/* Inline Action Error Banner */}
      <AnimatePresence>
        {actionError && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            role="alert"
            className="px-5 py-2.5 bg-[#1F0F0F] border-b border-[#7F1D1D] flex items-center justify-between gap-3 text-xs text-[#FCA5A5]"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="p-0.5 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Animated Lifecycle Bar */}
      <div className="px-5 py-3.5 bg-[#0C0C10] border-b border-[#27272E] overflow-x-auto">
        <div className="grid grid-cols-8 gap-2 min-w-[520px]">
          {LIFECYCLE_STEPS.map((step, idx) => {
            const done = currentIdx >= idx && currentIdx !== -1;
            const active = currentIdx === idx;
            const labels: Record<string, string> = {
              REQUESTED: 'Request',
              MATCHING: 'Match',
              OFFERED: 'Offer',
              ACCEPTED: 'Accept',
              CAPTAIN_ARRIVING: 'En Route',
              ARRIVED: 'Arrived',
              IN_PROGRESS: 'In Ride',
              COMPLETED: 'Done',
            };
            return (
              <div key={step} className="space-y-1.5">
                <div
                  className={`h-1.5 w-full rounded-full transition-all duration-500 ${
                    done
                      ? active
                        ? 'bg-[#F0CE68] animate-shimmer-bar shadow-[0_0_12px_rgba(240,206,104,0.45)]'
                        : 'bg-[#D4AF37]'
                      : 'bg-[#27272E]'
                  }`}
                />
                <div className={`text-[10px] font-mono text-center whitespace-nowrap transition-colors ${done ? 'text-[#F0CE68] font-semibold' : 'text-[#52525B]'}`}>
                  {labels[step] || step}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Route Change Approval Banner */}
      <AnimatePresence>
        {ride.routeChange && ride.routeChange.status === 'pending' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="px-5 py-3.5 bg-[#231B08] border-b border-[#5C4918] flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F0CE68] inline-flex items-center gap-1.5">
                <Route className="w-3.5 h-3.5" aria-hidden="true" />
                Route Change Proposed: {ride.routeChange.proposedRouteName}
              </div>
              <p className="text-xs text-[#E5E0D5] mt-0.5">
                {ride.routeChange.reason} · New ETA {ride.routeChange.newEtaMinutes} min · Fare delta{' '}
                <span className="font-mono">{ride.routeChange.fareDelta >= 0 ? `+₹${ride.routeChange.fareDelta}` : `-₹${Math.abs(ride.routeChange.fareDelta)}`}</span>
              </p>
            </div>
            {viewerRole === 'rider' && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void runAction(() => onRespondRouteChange(ride.id, 'rejected'), 'Unable to reject route change.')}
                  className="h-8 px-3 rounded-lg btn-obsidian-gloss text-xs"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => void runAction(() => onRespondRouteChange(ride.id, 'accepted'), 'Unable to accept route change.')}
                  className="h-8 px-3 rounded-lg btn-gold-gloss text-xs"
                >
                  Accept Route
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Interactive Google Map (shown when ActiveRidePanel owns the map, omitted when parent shares a single unified map) */}
      {!hideMap && (
        <GoogleLiveMap
          mapsApiKeyConfigured={mapsApiKeyConfigured}
          userLocation={geo.position}
          pickupCoords={pickupCoords}
          pickupLabel={ride.pickup}
          dropCoords={dropCoords}
          dropLabel={ride.drop}
          captainLocation={ride.captainLiveLocation ?? (viewerRole === 'captain' ? geo.position : null)}
          captainLabel={ride.captainName || 'Captain'}
          riderLiveLocation={ride.riderLiveLocation ?? (viewerRole === 'rider' ? geo.position : null)}
          riderLabel={ride.riderName || 'Rider'}
          wsStatus={wsStatus}
          locationSharingActive={Boolean(ride.locationSharingActive || geo.watching)}
          rideEnded={rideEnded}
          liveDistanceKm={ride.liveDistanceKm}
          etaMinutesLive={ride.etaMinutesLive}
          trafficLevel={ride.trafficLevel}
          heightClassName="h-[280px] sm:h-[340px]"
          hideChromeBar
          gpsLoading={geo.loading}
          searchingCaptain={['REQUESTED', 'MATCHING', 'OFFERED'].includes(ride.status)}
          recenterTrigger={recenterTrigger}
          floatingTopLeft={
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#09090B]/90 border border-[#5C4918] backdrop-blur-md shadow-lg">
              <span
                className={`w-2 h-2 rounded-full ${
                  rideActive
                    ? ride.status === 'ARRIVED'
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-[#F0CE68] animate-pulse'
                    : 'bg-[#71717A]'
                }`}
              />
              <span className="text-xs font-semibold text-[#F5F2EB] whitespace-nowrap">
                {liveEtaLabel}
              </span>
            </div>
          }
          floatingTopRight={
            <motion.button
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => setShowSosModal(true)}
              className="h-8 px-3 rounded-full bg-[#DC2626]/95 hover:bg-[#B91C1C] border border-[#FCA5A5]/50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg backdrop-blur-md whitespace-nowrap animate-sos-pulse"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              SOS
            </motion.button>
          }
          onCenterOnUser={handleDetectOnceAndPush}
        />
      )}

      {/* Live Location Sharing Controls */}
      <div className="px-5 py-3 bg-[#0E0E14] border-b border-[#27272E] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {rideActive ? (
            <>
              <button
                type="button"
                onClick={handleToggleShareLive}
                className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                  geo.watching ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white' : 'btn-gold-gloss'
                }`}
              >
                {geo.watching ? (
                  <>
                    <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                    Stop Sharing Location
                  </>
                ) : (
                  <>
                    <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                    Share Live Location
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDetectOnceAndPush}
                disabled={geo.loading}
                className="h-8 px-3 rounded-lg btn-obsidian-gloss text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {geo.loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F0CE68]" aria-hidden="true" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                )}
                {geo.loading ? 'Detecting…' : 'Update GPS Once'}
              </button>

              {hideMap && (
                <button
                  type="button"
                  onClick={() => setShowSosModal(true)}
                  className="h-8 px-3 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] border border-[#FCA5A5]/40 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap animate-sos-pulse"
                >
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  SOS
                </button>
              )}
            </>
          ) : (
            <span className="text-xs text-[#A1A1AA]">
              Live location sharing stopped automatically when this ride ended.
            </span>
          )}
        </div>

        <div className="text-[11px] font-mono text-[#A1A1AA] tabular-nums">
          {geo.position
            ? `${formatCoords(geo.position.lat, geo.position.lng)} · ${formatAccuracy(geo.position.accuracy)}`
            : 'GPS not shared from this device yet'}
        </div>

        {geo.error && (
          <div role="alert" className="w-full text-[11px] text-[#FCA5A5] bg-[#1F0F0F] border border-[#7F1D1D] rounded-lg px-3 py-1.5">
            {geo.error}
          </div>
        )}
      </div>

      {/* Counterpart & Rapido-Style Pickup Verification Card */}
      <div className="p-5 space-y-4">
        <div className="p-4 rounded-2xl bg-[#0D0D12] border border-[#2C2C35] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative shrink-0">
                <Avatar src={counterpartAvatar} name={counterpartName} />
                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#09090B] flex items-center justify-center border border-[#D4AF37]">
                  <ShieldCheck className="w-2.5 h-2.5 text-[#F0CE68]" aria-hidden="true" />
                </span>
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[#F5F2EB] truncate">
                    {counterpartName}
                  </span>
                  <span className="text-[11px] font-mono font-semibold text-[#F0CE68] bg-[#1C170A] border border-[#5C4918] px-2 py-0.5 rounded-full tabular-nums">
                    Trust {viewerRole === 'rider' ? (ride.captainTrustScore ?? 92) : ride.riderTrustScore}/100
                  </span>
                  <span className="text-xs text-[#E5E0D5] tabular-nums">
                    ★ {viewerRole === 'rider' ? (ride.captainRating ?? 4.8).toFixed(1) : ride.riderRating.toFixed(1)}
                  </span>
                </div>

                {viewerRole === 'rider' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {ride.captainPlate && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#F5F2EB] text-[#09090B] border border-[#D4AF37] font-mono text-xs font-extrabold tracking-wider shadow-sm">
                        {ride.captainPlate}
                      </span>
                    )}
                    {ride.captainVehicleModel && (
                      <span className="text-xs text-[#A1A1AA]">{ride.captainVehicleModel}</span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-[#A1A1AA] tabular-nums">
                    Your Earnings: <span className="font-mono font-semibold text-[#F0CE68]">₹{ride.fareBreakdown.captainEarnings}</span>
                    {ride.fareBreakdown.platformFee > 0 && ` · Platform fee ₹${ride.fareBreakdown.platformFee}`}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {counterpartPhone && (
                <a
                  href={`tel:${counterpartPhone}`}
                  className="h-9 px-3.5 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  Call {viewerRole === 'rider' ? 'Captain' : 'Rider'}
                </a>
              )}
              <div className="text-right pl-2">
                <div className="text-[11px] text-[#71717A]">Confirmed Fare</div>
                <div className="text-base font-mono font-semibold text-[#F0CE68] tabular-nums">
                  ₹{ride.fareBreakdown.totalFare}
                </div>
              </div>
            </div>
          </div>

          {showPickupOtp && (
            <div className="pt-3 border-t border-[#27272E] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#1C170A] border border-[#5C4918] flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4 text-[#F0CE68]" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#F5F2EB]">
                      {viewerRole === 'rider'
                        ? `Start ride ${ride.id} with PIN`
                        : `Ask ${ride.riderName} for ${ride.id} PIN`}
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      {viewerRole === 'rider'
                        ? 'Share this 4-digit OTP with your Captain on pickup'
                        : `Enter the 4-digit PIN from ${ride.riderName} to start ride ${ride.id}`}
                    </div>
                  </div>
                </div>

                {viewerRole === 'rider' ? (
                  <div className="flex items-center gap-1.5 shrink-0" aria-label={`Pickup OTP ${pickupOtp}`}>
                    {pickupOtp.split('').map((digit, idx) => (
                      <motion.span
                        key={`${ride.id}-${digit}-${idx}`}
                        initial={{ opacity: 0, y: 10, scale: 0.8 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 22, delay: idx * 0.06 }}
                        className="w-9 h-10 rounded-xl bg-[#09090B] border border-[#D4AF37]/80 text-[#F0CE68] font-mono text-lg font-bold flex items-center justify-center shadow-inner tabular-nums animate-gold-breathe"
                      >
                        {digit}
                      </motion.span>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={askingRider}
                      onClick={async () => {
                        setAskingRider(true);
                        setOtpError(null);
                        try {
                          await onSendMessage(ride.id, 'Please share your 4-digit pickup PIN to start the ride.');
                          setPinRequestNotice(`Asked ${ride.riderName} for their pickup PIN — check chat below.`);
                          otpInputRef.current?.focus();
                        } catch (err) {
                          setOtpError(err instanceof Error ? err.message : 'Unable to send PIN request.');
                        } finally {
                          setAskingRider(false);
                        }
                      }}
                      className="h-10 px-3 rounded-xl btn-obsidian-gloss text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#F0CE68]" aria-hidden="true" />
                      {askingRider ? 'Asking…' : 'Ask Rider'}
                    </button>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const cleaned = normalizeRideOtp(captainOtpInput);
                        if (cleaned.length !== 4) {
                          setOtpError(`Enter the 4-digit PIN provided by ${ride.riderName} for ride ${ride.id}.`);
                          otpInputRef.current?.focus();
                          return;
                        }
                        setVerifyingOtp(true);
                        setOtpError(null);
                        try {
                          await onAdvanceStatus(ride.id, 'IN_PROGRESS', cleaned);
                          setCaptainOtpInput('');
                          setPinRequestNotice(null);
                        } catch (err) {
                          setOtpError(err instanceof Error ? err.message : `Incorrect PIN for ride ${ride.id}. Tap "Ask Rider" to confirm.`);
                        } finally {
                          setVerifyingOtp(false);
                        }
                      }}
                      className="flex items-center gap-2 shrink-0"
                    >
                      <input
                        ref={otpInputRef}
                        id="captain-otp-input"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={captainOtpInput}
                        onChange={(e) => {
                          setCaptainOtpInput(normalizeRideOtp(e.target.value));
                          if (otpError) setOtpError(null);
                        }}
                        placeholder="••••"
                        aria-label={`Enter ${ride.riderName}'s 4-digit pickup PIN for ride ${ride.id}`}
                        className="w-28 h-10 px-3 rounded-xl bg-[#09090B] border border-[#D4AF37]/70 text-center text-lg font-mono font-bold tracking-[0.35em] text-[#F0CE68] placeholder:text-[#52525B] focus:outline-none focus-visible:border-[#F0CE68]"
                      />
                      <button
                        type="submit"
                        disabled={verifyingOtp || captainOtpInput.length !== 4}
                        className="h-10 px-3.5 rounded-xl btn-gold-gloss text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {verifyingOtp ? 'Checking…' : 'Verify & Start'}
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {viewerRole === 'captain' && sharedPinInChat && !otpError && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#F0CE68] bg-[#1C170A] border border-[#5C4918] rounded-lg px-3 py-2">
                  <span>
                    {ride.riderName} replied with pickup PIN{' '}
                    <span className="font-mono font-bold tracking-widest text-[#F5F2EB]">{sharedPinInChat}</span>
                    {' '}for {ride.id}.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCaptainOtpInput(sharedPinInChat);
                      setOtpError(null);
                      otpInputRef.current?.focus();
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#D4AF37] text-[#09090B] font-semibold hover:bg-[#F0CE68] transition-colors whitespace-nowrap"
                  >
                    Use {sharedPinInChat}
                  </button>
                </div>
              )}

              {viewerRole === 'captain' && pinRequestNotice && !sharedPinInChat && !otpError && (
                <p className="text-[11px] text-[#F0CE68] bg-[#1C170A] border border-[#5C4918] rounded-lg px-3 py-1.5">
                  {pinRequestNotice}
                </p>
              )}

              {viewerRole === 'captain' && otpError && (
                <p role="alert" className="text-[11px] text-[#FCA5A5] bg-[#1F0F0F] border border-[#7F1D1D] rounded-lg px-3 py-1.5">
                  {otpError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Lifecycle & Reassignment Action Strip */}
        {ride.status !== 'COMPLETED' && ride.status !== 'CANCELLED' && (
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#27272E]">
            {nextStatus && (
              <button
                type="button"
                disabled={verifyingOtp}
                onClick={async () => {
                  if (viewerRole === 'captain' && nextStatus === 'IN_PROGRESS') {
                    const cleaned = normalizeRideOtp(captainOtpInput);
                    if (cleaned.length !== 4) {
                      setOtpError(`Ask ${ride.riderName} for their 4-digit PIN for ride ${ride.id} and enter it above to start.`);
                      otpInputRef.current?.focus();
                      return;
                    }
                    setVerifyingOtp(true);
                    setOtpError(null);
                    try {
                      await onAdvanceStatus(ride.id, 'IN_PROGRESS', cleaned);
                      setCaptainOtpInput('');
                    } catch (err) {
                      setOtpError(err instanceof Error ? err.message : `Incorrect PIN for ride ${ride.id}. Tap "Ask Rider" to confirm.`);
                    } finally {
                      setVerifyingOtp(false);
                    }
                    return;
                  }
                  await runAction(
                    () => onAdvanceStatus(ride.id, nextStatus),
                    `Unable to advance ride to ${nextStatus.replace('_', ' ')}.`
                  );
                }}
                className="h-9 px-4 rounded-xl btn-gold-gloss text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                {viewerRole === 'captain' && nextStatus === 'IN_PROGRESS'
                  ? 'Enter Rider PIN to Start'
                  : `Advance to ${nextStatus.replace('_', ' ')}`}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCancelActor('captain');
                setCancelReason('Vehicle problem');
                setShowCancelModal(true);
              }}
              className="h-9 px-3.5 rounded-xl btn-obsidian-gloss text-xs text-[#F0CE68] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Simulate Captain Cancel → Reassign
            </button>

            <button
              type="button"
              onClick={() => setShowRouteForm((v) => !v)}
              className="h-9 px-3 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Route className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              Route Change
            </button>

            <button
              type="button"
              onClick={() => {
                setCancelActor(viewerRole);
                setCancelReason(CANCELLATION_REASONS[0]);
                setShowCancelModal(true);
              }}
              className="h-9 px-3 rounded-xl border border-[#7F1D1D] bg-[#1F0F0F] text-[#FCA5A5] text-xs font-medium hover:bg-[#2C1414] whitespace-nowrap"
            >
              Cancel Ride
            </button>
          </div>
        )}

        {/* Propose Route Change Drawer */}
        <AnimatePresence>
          {showRouteForm && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="p-4 rounded-xl bg-[#0B0B0E] border border-[#2C2C35] space-y-3"
            >
              <div className="text-xs font-semibold text-[#F0CE68]">Send Route Change Proposal</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  aria-label="Alternative route name"
                  value={routeName}
                  onChange={(e) => setRouteName(e.target.value)}
                  className="h-9 px-3 rounded-lg bg-[#131318] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                />
                <input
                  aria-label="Reason for route change"
                  value={routeReason}
                  onChange={(e) => setRouteReason(e.target.value)}
                  className="h-9 px-3 rounded-lg bg-[#131318] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                />
                <input
                  aria-label="Fare delta in rupees"
                  type="number"
                  value={routeFareDelta}
                  onChange={(e) => setRouteFareDelta(Number(e.target.value))}
                  className="h-9 px-3 rounded-lg bg-[#131318] border border-[#2C2C35] text-xs font-mono text-[#F5F2EB]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowRouteForm(false)} className="h-8 px-3 rounded-lg btn-obsidian-gloss text-xs">
                  Close
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await runAction(
                      async () => {
                        await onProposeRouteChange(ride.id, {
                          proposedRouteName: routeName,
                          reason: routeReason,
                          newEtaMinutes: Math.max(5, ride.durationMinutes - 2),
                          fareDelta: routeFareDelta,
                        });
                        setShowRouteForm(false);
                      },
                      'Unable to send route change proposal.'
                    );
                  }}
                  className="h-8 px-3 rounded-lg btn-gold-gloss text-xs"
                >
                  Notify Rider
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Messages & In-App Chat */}
        <div className="pt-3 border-t border-[#27272E] space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_MESSAGES.map((qm) => (
              <button
                key={qm}
                type="button"
                onClick={() => void runAction(() => onSendMessage(ride.id, qm), 'Unable to send message.')}
                className="px-2.5 py-1.5 rounded-lg bg-[#18181F] border border-[#2C2C35] hover:border-[#D4AF37] text-[11px] text-[#E5E0D5] transition-colors"
              >
                {qm}
              </button>
            ))}
          </div>

          <div ref={chatScrollRef} className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
            <AnimatePresence initial={false}>
              {ride.messages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.22 }}
                  className={`text-xs px-3 py-2 rounded-lg ${
                    m.senderRole === 'system'
                      ? 'bg-[#17140A] border border-[#3E3213] text-[#F0CE68]'
                      : m.senderRole === viewerRole
                        ? 'bg-[#1D1D24] text-[#F5F2EB] ml-8'
                        : 'bg-[#121216] border border-[#27272E] text-[#E5E0D5] mr-8'
                  }`}
                >
                  <span className="font-semibold">{m.senderName}: </span>
                  <span>{m.text}</span>
                  <span className="ml-2 text-[10px] text-[#71717A] font-mono">{m.timestamp}</span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!messageInput.trim()) return;
              const text = messageInput.trim();
              await runAction(async () => {
                await onSendMessage(ride.id, text);
                setMessageInput('');
              }, 'Unable to send message.');
            }}
            className="flex gap-2"
          >
            <input
              aria-label="Send in-app message"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder="Write a message…"
              className="flex-1 h-9 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
            />
            <button type="submit" aria-label="Send message" className="h-9 px-3.5 rounded-xl btn-gold-gloss text-xs inline-flex items-center gap-1">
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              Send
            </button>
          </form>
        </div>

        {/* Automatic Post-Ride Rating Prompt */}
        {needsRating && (
          <div className="mt-2 p-4 rounded-xl bg-[#16130A] border border-[#5C4918] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-[#F0CE68]">
                  Rate {viewerRole === 'rider' ? ride.captainName : ride.riderName}
                </h4>
                <p className="text-xs text-[#A1A1AA]">
                  Verified reviews power the 50-point feedback portion of the 100-point Trust Score.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void runAction(
                    () =>
                      onSubmitRating(ride.id, {
                        targetRole: viewerRole === 'rider' ? 'captain' : 'rider',
                        stars: 5,
                        behaviour: 5,
                        punctuality: 5,
                        communication: 5,
                        safety: 5,
                        overall: 5,
                        comment: '',
                        isSystemDefault: true,
                      }),
                    'Unable to submit default rating.'
                  )
                }
                className="text-xs text-[#A1A1AA] hover:text-[#F0CE68] underline"
              >
                Skip (System Default 5★)
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setStars(n)}
                  aria-label={`Rate ${n} stars`}
                  className="p-1"
                >
                  <Star
                    className={`w-6 h-6 ${n <= stars ? 'text-[#F0CE68] fill-[#D4AF37]' : 'text-[#3F3F46]'}`}
                  />
                </button>
              ))}
              <span className="ml-2 font-mono text-sm text-[#F0CE68]">{stars}.0 / 5</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                { label: 'Behaviour', val: behaviour, set: setBehaviour },
                { label: 'Punctuality', val: punctuality, set: setPunctuality },
                { label: 'Communication', val: communication, set: setCommunication },
                { label: 'Safety', val: safety, set: setSafety },
              ].map((cat) => (
                <label key={cat.label} className="block text-[#A1A1AA]">
                  {cat.label}: {cat.val}★
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={cat.val}
                    onChange={(e) => cat.set(Number(e.target.value))}
                    className="w-full accent-[#D4AF37]"
                  />
                </label>
              ))}
            </div>

            <textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Optional written review…"
              className="w-full p-2.5 rounded-lg bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
            />

            <button
              type="button"
              onClick={() =>
                void runAction(
                  () =>
                    onSubmitRating(ride.id, {
                      targetRole: viewerRole === 'rider' ? 'captain' : 'rider',
                      stars,
                      behaviour,
                      punctuality,
                      communication,
                      safety,
                      overall: stars,
                      comment,
                    }),
                  'Unable to submit verified rating.'
                )
              }
              className="h-9 px-4 rounded-xl btn-gold-gloss text-xs"
            >
              Submit Verified Rating
            </button>
          </div>
        )}
      </div>

      {/* Cancel Modal */}
      <AnimatePresence>
        {showCancelModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 12 }}
              className="w-full max-w-md surface-obsidian rounded-2xl p-6 space-y-4 border-[#5C4918]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#F5F2EB]">
                  {cancelActor === 'captain'
                    ? 'Captain Cancellation (Auto-Reassign)'
                    : 'Cancel Ride'}
                </h3>
                <button type="button" onClick={() => setShowCancelModal(false)} aria-label="Close modal" className="p-1 text-[#A1A1AA]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                Select a reason. Legitimate emergencies (personal emergency, vehicle or traffic problem) are never automatically penalized.
              </p>
              <select
                aria-label="Cancellation reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB]"
              >
                {CANCELLATION_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <textarea
                rows={2}
                value={cancelNote}
                onChange={(e) => setCancelNote(e.target.value)}
                placeholder="Optional custom note…"
                className="w-full p-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCancelModal(false)} className="h-9 px-4 rounded-xl btn-obsidian-gloss text-xs">
                  Keep Ride
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await runAction(async () => {
                      await onCancelRide(ride.id, cancelReason, cancelNote, cancelActor);
                      setShowCancelModal(false);
                    }, 'Unable to cancel ride.');
                  }}
                  className="h-9 px-4 rounded-xl bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C]"
                >
                  Confirm Cancellation
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SOS Emergency Modal */}
      <AnimatePresence>
        {showSosModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 12 }}
              className="w-full max-w-md rounded-2xl bg-[#160D0D] border border-[#7F1D1D] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#FCA5A5]">
                  <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                  <h3 className="text-base font-semibold">Emergency SOS</h3>
                </div>
                <button type="button" onClick={() => setShowSosModal(false)} aria-label="Close SOS modal" className="p-1 text-[#A1A1AA]">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-[#E5E0D5]">
                Emergency dialing works directly via your device cellular network even without internet. Live location sharing requires connectivity.
              </p>

              <div className="p-3 rounded-xl bg-[#0B0B0E] border border-[#2C2C35] text-xs space-y-1">
                <div><span className="text-[#71717A]">Ride:</span> <span className="font-mono text-[#F5F2EB]">{ride.id}</span></div>
                <div><span className="text-[#71717A]">Captain:</span> {ride.captainName} ({ride.captainPlate})</div>
                <div><span className="text-[#71717A]">Route:</span> {ride.pickup} → {ride.drop}</div>
                <div>
                  <span className="text-[#71717A]">Live GPS:</span>{' '}
                  <span className="font-mono text-[#F0CE68]">
                    {geo.position
                      ? `${formatCoords(geo.position.lat, geo.position.lng)} (${formatAccuracy(geo.position.accuracy)})`
                      : 'Not detected yet — tap Share to detect'}
                  </span>
                </div>
                <div><span className="text-[#71717A]">Contacts ready:</span> {emergencyContacts.map((c) => c.name).join(', ') || 'None added'}</div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href="tel:112"
                  className="h-11 rounded-xl bg-[#DC2626] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#B91C1C]"
                >
                  <PhoneCall className="w-4 h-4" aria-hidden="true" />
                  Call 112 (Offline)
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    await runAction(async () => {
                      const fresh = geo.position ?? (await geo.detectOnce());
                      await onTriggerSos(ride.id, fresh);
                      setShowSosModal(false);
                    }, 'Unable to send SOS alert.');
                  }}
                  className="h-11 rounded-xl btn-gold-gloss text-xs"
                >
                  Share Ride & Alert
                </button>
              </div>

              <div className="pt-2 border-t border-[#3F1D1D] space-y-2">
                <input
                  value={sosNote}
                  onChange={(e) => setSosNote(e.target.value)}
                  placeholder="Report suspicious behaviour (optional)…"
                  className="w-full h-9 px-3 rounded-lg bg-[#09090B] border border-[#3F1D1D] text-xs text-[#F5F2EB]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!sosNote.trim()) return;
                    await runAction(async () => {
                      await onReportSuspicious(ride.id, sosNote.trim());
                      setSosNote('');
                      setShowSosModal(false);
                    }, 'Unable to submit safety report.');
                  }}
                  className="w-full h-9 rounded-lg btn-obsidian-gloss text-xs"
                >
                  Submit Safety Report
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
};

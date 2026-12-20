import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CarFront, Bike, Power, CheckCircle2, X, ShieldCheck, IndianRupee, Crosshair, Radio, Square, Loader2, WifiOff } from 'lucide-react';
import type { GeoPoint, RideRecord, TrustScoreResult, UserAccount, VehicleKind } from '../types/mobilink';
import { apiRequest } from '../utils/api';
import { formatAccuracy, formatCoords, formatRelativeAge } from '../utils/liveLocation';
import type { UseBrowserGeolocationResult } from '../hooks/useBrowserGeolocation';
import { Avatar } from './Avatar';
import { ActiveRidePanel } from './ActiveRidePanel';
import { AnimatedNumber, EASE_LUXURY } from './MotionPrimitives';

interface CaptainDashboardProps {
  user: UserAccount & { captainTrust?: TrustScoreResult };
  rides: RideRecord[];
  mapsApiKeyConfigured: boolean;
  wsStatus: 'connected' | 'connecting' | 'disconnected';
  geo: UseBrowserGeolocationResult;
  onSaveMyLocation: (point: GeoPoint, label?: string) => Promise<void>;
  onUserUpdated: (user: UserAccount) => void;
  onRideUpdated: (ride: RideRecord) => void;
  onShowToast: (msg: string) => void;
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

export const CaptainDashboard: React.FC<CaptainDashboardProps> = ({
  user,
  rides,
  mapsApiKeyConfigured,
  wsStatus,
  geo,
  onSaveMyLocation,
  onUserUpdated,
  onRideUpdated,
  onShowToast,
  activeRideHandlers,
}) => {
  const cap = user.captain;
  const [editingVehicle, setEditingVehicle] = useState(!cap);
  const [vehicleType, setVehicleType] = useState<VehicleKind>(cap?.vehicleType ?? 'car');
  const [vehicleModel, setVehicleModel] = useState(cap?.vehicleModel ?? '');
  const [registrationNumber, setRegistrationNumber] = useState(cap?.registrationNumber ?? '');
  const [licenceNumber, setLicenceNumber] = useState(cap?.licenceNumber ?? '');
  const [seatsAvailable, setSeatsAvailable] = useState(cap?.seatsAvailable ?? 3);
  const [workingHours, setWorkingHours] = useState(cap?.workingHours ?? '08:00 AM – 08:00 PM');
  const [maxRadius, setMaxRadius] = useState(cap?.maxPickupDistanceKm ?? 8);
  const [formError, setFormError] = useState<string | null>(null);
  const announcedWatchFixRef = React.useRef(false);

  const trust = user.captainTrust;
  const incomingRequests = rides.filter(
    (r) => r.status === 'OFFERED' || r.status === 'MATCHING' || r.status === 'REQUESTED'
  );
  const activeRide = rides.find(
    (r) => r.captainId === user.id && ['ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED', 'IN_PROGRESS'].includes(r.status)
  );

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleModel.trim() || !registrationNumber.trim() || !licenceNumber.trim()) {
      setFormError('Vehicle model, registration number, and licence number are required.');
      return;
    }
    setFormError(null);
    try {
      const res = await apiRequest<{ user: UserAccount }>('/api/auth/captain-register', {
        method: 'POST',
        body: JSON.stringify({
          vehicleType,
          vehicleModel,
          registrationNumber,
          licenceNumber,
          seatsAvailable,
          workingHours,
          maxPickupDistanceKm: maxRadius,
        }),
      });
      onUserUpdated(res.user);
      setEditingVehicle(false);
      onShowToast('Captain vehicle & documents saved.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save vehicle details.');
    }
  };

  const handleToggleOnline = async () => {
    if (!cap) {
      setEditingVehicle(true);
      return;
    }
    try {
      const res = await apiRequest<{ user: UserAccount }>('/api/captain/availability', {
        method: 'POST',
        body: JSON.stringify({ online: !cap.online, maxPickupDistanceKm: maxRadius, workingHours }),
      });
      onUserUpdated(res.user);
      onShowToast(res.user.captain?.online ? 'You are now ONLINE for ride requests.' : 'You are now OFFLINE.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to toggle status.');
    }
  };

  const handleAccept = async (rideId: string) => {
    try {
      const res = await apiRequest<{ ride: RideRecord; user: UserAccount }>(`/api/rides/${rideId}/accept`, {
        method: 'POST',
      });
      onRideUpdated(res.ride);
      onUserUpdated(res.user);
      onShowToast(`Accepted ride ${rideId}. Earnings: ₹${res.ride.fareBreakdown.captainEarnings}.`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Accept failed.');
    }
  };

  const handleReject = async (rideId: string) => {
    try {
      const res = await apiRequest<{ ride: RideRecord }>(`/api/rides/${rideId}/reject`, {
        method: 'POST',
      });
      onRideUpdated(res.ride);
      onShowToast(`Request passed to next matching captain.`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Reject failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Captain Profile & Online Toggle */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="surface-obsidian rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3.5">
          <div className="relative shrink-0">
            {cap?.online && (
              <span className="pointer-events-none absolute -inset-1 rounded-full border border-[#D4AF37]/60 animate-radar-ripple" />
            )}
            <Avatar src={user.avatarUrl} name={user.fullName} size="lg" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-[#F5F2EB]">{user.fullName}</h2>
              {cap?.verificationStatus === 'verified' && (
                <span className="text-xs text-[#22C55E] inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Verified Captain
                </span>
              )}
            </div>
            <p className="text-xs text-[#A1A1AA]">
              {cap ? `${cap.vehicleModel} · ${cap.registrationNumber} · ${cap.workingHours}` : 'Register vehicle to go online'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setEditingVehicle((v) => !v)}
            className="h-10 px-3.5 rounded-xl btn-obsidian-gloss text-xs"
          >
            {editingVehicle ? 'Close Vehicle Form' : 'Vehicle & Docs'}
          </button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={handleToggleOnline}
            className={`relative h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap ${
              cap?.online ? 'btn-gold-gloss animate-gold-breathe' : 'btn-obsidian-gloss text-[#A1A1AA]'
            }`}
          >
            {cap?.online && (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#09090B] opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#09090B]" />
              </span>
            )}
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            {cap?.online ? 'ONLINE' : 'OFFLINE'}
          </motion.button>
        </div>
      </motion.section>

      {/* Captain KPI Strip */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, delay: 0.05, ease: EASE_LUXURY }}
        className="surface-obsidian rounded-2xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden"
      >
        <div className="p-5 border-r border-b lg:border-b-0 border-[#27272E]">
          <div className="text-xs text-[#A1A1AA]">Captain Trust Score</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#F0CE68] tabular-nums">
            <AnimatedNumber value={trust?.total ?? 88} />
            <span className="text-xs text-[#71717A]"> / 100</span>
          </div>
          <div className="mt-1 text-xs text-[#A1A1AA]">{trust?.tier ?? 'Trusted'}</div>
        </div>
        <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#27272E]">
          <div className="text-xs text-[#A1A1AA]">Avg Rating</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#F5F2EB] tabular-nums">
            <AnimatedNumber value={trust?.verifiedStarAverage || 4.8} decimals={2} />
            <span className="text-xs text-[#D4AF37]"> ★</span>
          </div>
          <div className="mt-1 text-xs text-[#A1A1AA]">{user.captainStats.completedRides} completed rides</div>
        </div>
        <div className="p-5 border-r border-[#27272E]">
          <div className="text-xs text-[#A1A1AA]">Today’s Earnings</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#22C55E] tabular-nums">
            <AnimatedNumber value={cap?.earningsToday ?? 0} prefix="₹" />
          </div>
          <div className="mt-1 text-xs text-[#A1A1AA] tabular-nums">
            Week: <AnimatedNumber value={cap?.earningsWeek ?? 0} prefix="₹" />
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#A1A1AA]">Monthly Earnings</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#F5F2EB] tabular-nums">
            <AnimatedNumber value={cap?.earningsMonth ?? 0} prefix="₹" />
          </div>
          <div className="mt-1 text-xs text-[#F59E0B] tabular-nums">
            Pending: <AnimatedNumber value={cap?.pendingPayout ?? 0} prefix="₹" />
          </div>
        </div>
      </motion.section>

      {/* Captain Live GPS Broadcasting Control */}
      <section className="surface-obsidian rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#F5F2EB]">Live Driver GPS Sharing</h3>
            {wsStatus === 'connected' ? (
              <span className="text-[11px] text-[#22C55E] inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
                Live channel ready
              </span>
            ) : (
              <span className="text-[11px] text-[#F59E0B] inline-flex items-center gap-1">
                <WifiOff className="w-3 h-3" aria-hidden="true" />
                Not connected
              </span>
            )}
          </div>
          <p className="text-xs text-[#A1A1AA] font-mono tabular-nums">
            {geo.position
              ? `${formatCoords(geo.position.lat, geo.position.lng)} · ${formatAccuracy(geo.position.accuracy)} · ${formatRelativeAge(geo.position.updatedAt)}`
              : 'No live GPS coordinates detected yet. Share location to broadcast to riders.'}
          </p>
          {geo.error && (
            <p role="alert" className="text-xs text-[#FCA5A5]">{geo.error}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={geo.loading}
            onClick={async () => {
              const pt = await geo.detectOnce();
              if (!pt) return;
              try {
                await onSaveMyLocation(pt);
                if (activeRide) {
                  await activeRideHandlers.onShareLocationUpdate(activeRide.id, 'captain', pt);
                }
                onShowToast(`Captain GPS updated: ${formatCoords(pt.lat, pt.lng)}`);
              } catch (err) {
                onShowToast(err instanceof Error ? err.message : 'Unable to save live captain GPS.');
              }
            }}
            className="h-9 px-3.5 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {geo.loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F0CE68]" aria-hidden="true" />
            ) : (
              <Crosshair className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
            )}
            {geo.loading ? 'Locating…' : 'Use My Location'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (geo.watching) {
                announcedWatchFixRef.current = false;
                if (activeRide) {
                  void activeRideHandlers.onStopLocationSharing(activeRide.id).catch((err) => {
                    onShowToast(err instanceof Error ? err.message : 'Unable to stop live sharing.');
                  });
                } else {
                  geo.stopWatching();
                }
                onShowToast('Stopped broadcasting live location.');
              } else {
                announcedWatchFixRef.current = false;
                geo.startWatching((pt) => {
                  void onSaveMyLocation(pt).catch(() => {});
                  if (activeRide) {
                    void activeRideHandlers.onShareLocationUpdate(activeRide.id, 'captain', pt).catch(() => {});
                  }
                  if (!announcedWatchFixRef.current) {
                    announcedWatchFixRef.current = true;
                    onShowToast(
                      activeRide
                        ? `Sharing live GPS with ${activeRide.riderName}.`
                        : `Broadcasting live captain GPS (${formatCoords(pt.lat, pt.lng)}).`
                    );
                  }
                });
                onShowToast('Requesting GPS permission to share live location…');
              }
            }}
            className={`h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
              geo.watching ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white' : 'btn-gold-gloss'
            }`}
          >
            {geo.watching ? (
              <>
                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                Stop Sharing
              </>
            ) : (
              <>
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                Share Live Location
              </>
            )}
          </button>
        </div>
      </section>

      {/* Captain Vehicle Registration Form */}
      <AnimatePresence>
        {editingVehicle && (
          <motion.form
            key="vehicle-form"
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -6 }}
            transition={{ duration: 0.3, ease: EASE_LUXURY }}
            onSubmit={handleSaveVehicle}
            className="surface-obsidian rounded-2xl p-5 sm:p-6 space-y-4 overflow-hidden"
          >
          <h3 className="text-base font-semibold text-[#F5F2EB]">Captain Vehicle & Document Verification</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Vehicle Type</label>
              <div className="flex gap-2">
                {(['car', 'bike'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => {
                      setVehicleType(v);
                      if (v === 'bike') setSeatsAvailable(1);
                    }}
                    className={`flex-1 h-10 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                      vehicleType === v ? 'btn-gold-gloss' : 'btn-obsidian-gloss'
                    }`}
                  >
                    {v === 'bike' ? <Bike className="w-4 h-4" /> : <CarFront className="w-4 h-4" />}
                    {v === 'bike' ? 'Bike' : 'Car'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="cap-model" className="block text-xs text-[#A1A1AA] mb-1">Vehicle Model</label>
              <input id="cap-model" value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} placeholder="e.g. Honda City Black" className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB]" />
            </div>
            <div>
              <label htmlFor="cap-plate" className="block text-xs text-[#A1A1AA] mb-1">Registration Number</label>
              <input id="cap-plate" value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="TS09 ML 8042" className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm font-mono text-[#F5F2EB]" />
            </div>
            <div>
              <label htmlFor="cap-lic" className="block text-xs text-[#A1A1AA] mb-1">Driving Licence No.</label>
              <input id="cap-lic" value={licenceNumber} onChange={(e) => setLicenceNumber(e.target.value)} placeholder="TS09-2019-448912" className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm font-mono text-[#F5F2EB]" />
            </div>
            <div>
              <label htmlFor="cap-hours" className="block text-xs text-[#A1A1AA] mb-1">Working Hours</label>
              <input id="cap-hours" value={workingHours} onChange={(e) => setWorkingHours(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB]" />
            </div>
            <div>
              <label htmlFor="cap-radius" className="block text-xs text-[#A1A1AA] mb-1">Max Pickup Distance ({maxRadius} km)</label>
              <input id="cap-radius" type="range" min={2} max={18} value={maxRadius} onChange={(e) => setMaxRadius(Number(e.target.value))} className="w-full accent-[#D4AF37] mt-2" />
            </div>
          </div>
          {formError && <p role="alert" className="text-xs text-[#FCA5A5]">{formError}</p>}
          <div className="flex justify-end">
            <button type="submit" className="h-10 px-5 rounded-xl btn-gold-gloss text-xs">
              Save Captain Details
            </button>
          </div>
        </motion.form>
        )}
      </AnimatePresence>

      {/* Incoming Ride Requests Queue */}
      <section className="surface-obsidian rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#27272E] flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#F5F2EB]">
            Incoming Ride Requests ({incomingRequests.length})
          </h3>
          <span className="text-xs text-[#A1A1AA] tabular-nums">Radius: {maxRadius} km</span>
        </div>

        {incomingRequests.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#A1A1AA]">
            No pending requests right now. Stay online to receive high-trust rider matches.
          </div>
        ) : (
          <div className="divide-y divide-[#27272E]">
            {incomingRequests.map((req, idx) => (
              <motion.div
                key={req.id}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.06, ease: EASE_LUXURY }}
                className="p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#16161C]/60 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Avatar src={req.riderAvatar} name={req.riderName} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#F5F2EB]">{req.riderName}</span>
                      <span className="text-xs text-[#F0CE68] font-mono">Trust {req.riderTrustScore}/100</span>
                      <span className="text-xs text-[#A1A1AA]">★ {req.riderRating.toFixed(1)}</span>
                    </div>
                    <p className="text-xs text-[#E5E0D5] mt-0.5">
                      {req.pickup} → {req.drop}
                    </p>
                    <p className="text-xs text-[#A1A1AA] mt-1 tabular-nums">
                      {req.distanceKm} km · {req.durationMinutes} min · {req.rideType} · {req.passengers} pax
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right pr-2">
                    <div className="text-[11px] text-[#71717A] inline-flex items-center gap-0.5">
                      <IndianRupee className="w-3 h-3" aria-hidden="true" />
                      Your Earnings
                    </div>
                    <div className="text-lg font-mono font-bold text-[#22C55E] tabular-nums">
                      ₹{req.fareBreakdown.captainEarnings}
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => handleReject(req.id)}
                    className="h-9 px-3 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Reject
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => handleAccept(req.id)}
                    className="h-9 px-4 rounded-xl btn-gold-gloss text-xs inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Accept
                  </motion.button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* Captain Active Ride View */}
      {activeRide && (
        <ActiveRidePanel
          ride={activeRide}
          viewerRole="captain"
          geo={geo}
          mapsApiKeyConfigured={mapsApiKeyConfigured}
          wsStatus={wsStatus}
          emergencyContacts={user.emergencyContacts}
          {...activeRideHandlers}
        />
      )}
    </div>
  );
};

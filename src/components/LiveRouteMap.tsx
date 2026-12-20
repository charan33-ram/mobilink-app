import React from 'react';
import { MapPin, ShieldCheck, Navigation, Clock } from 'lucide-react';
import type { CommuteRide } from '../types/trustride';

interface LiveRouteMapProps {
  ride: CommuteRide;
  onToggleConsent: (rideId: string) => void;
  onConfirmPickup: (rideId: string) => void;
  onConfirmDropoff: (rideId: string) => void;
  onAdvancePosition: (rideId: string) => void;
}

export const LiveRouteMap: React.FC<LiveRouteMapProps> = ({
  ride,
  onToggleConsent,
  onConfirmPickup,
  onConfirmDropoff,
  onAdvancePosition,
}) => {
  // Compute driver coordinate along a smooth cubic bezier-like piecewise path
  const t = Math.max(0, Math.min(1, ride.liveProgressPct / 100));
  const driverX = 68 + t * (512 - 68);
  const driverY =
    t < 0.5
      ? 162 - t * 2 * (162 - 96)
      : 96 - (t - 0.5) * 2 * (96 - 68);

  return (
    <section
      aria-label="Live Location and Arrival Tracking"
      className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">Live Corridor Tracker · {ride.id}</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {ride.pickup} → {ride.destination}
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#334155] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={ride.locationSharingConsent}
            onChange={() => onToggleConsent(ride.id)}
            className="w-4 h-4 rounded border-[#CBD5E1] text-[#0F766E] focus:ring-[#0F766E]"
          />
          Share live location (active ride only)
        </label>
      </div>

      {/* Interactive SVG Corridor Visualization */}
      <div className="relative bg-[#F1F5F8] border-b border-[#E4E7EC]">
        {!ride.locationSharingConsent ? (
          <div className="h-[220px] flex flex-col items-center justify-center px-6 text-center">
            <ShieldCheck className="w-7 h-7 text-[#64748B] mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-[#0F172A]">Location sharing paused</p>
            <p className="text-xs text-[#475569] mt-1 max-w-sm">
              Enable consent above to view real-time driver position and corridor ETA during this confirmed journey.
            </p>
          </div>
        ) : (
          <svg
            viewBox="0 0 580 220"
            className="w-full h-[220px] block"
            role="img"
            aria-label={`Route map from ${ride.pickup} to ${ride.destination}, driver ${ride.liveProgressPct}% along route`}
          >
            {/* Subtle city block grid */}
            <defs>
              <pattern id="streetGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E2E8F0" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="580" height="220" fill="url(#streetGrid)" />

            {/* Secondary arterial roads */}
            <path d="M 0 184 L 580 120" stroke="#CBD5E1" strokeWidth="3" fill="none" opacity="0.55" />
            <path d="M 140 0 L 210 220" stroke="#CBD5E1" strokeWidth="2.5" fill="none" opacity="0.5" />
            <path d="M 390 0 L 420 220" stroke="#CBD5E1" strokeWidth="2.5" fill="none" opacity="0.5" />

            {/* Planned backup overlap corridor (dashed slate) */}
            <path
              d="M 110 190 Q 250 118 512 68"
              stroke="#64748B"
              strokeWidth="2.5"
              strokeDasharray="6 6"
              fill="none"
              opacity="0.7"
            />

            {/* Primary active route */}
            <path
              d="M 68 162 L 290 96 L 512 68"
              stroke="#0F766E"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />

            {/* Backup standby driver pin */}
            <g transform="translate(212, 148)">
              <circle r="10" fill="#FFFFFF" stroke="#475569" strokeWidth="2" />
              <text x="0" y="3.5" textAnchor="middle" fontSize="9" fontWeight="600" fill="#334155">
                B
              </text>
              <text
                x="0"
                y="24"
                textAnchor="middle"
                fontSize="10"
                fill="#334155"
                fontFamily="DM Sans, sans-serif"
                stroke="#F1F5F8"
                strokeWidth="4"
                paintOrder="stroke"
              >
                Backup ({ride.backupDriverName?.split(' ')[0] ?? 'Standby'})
              </text>
            </g>

            {/* Pickup pin */}
            <g transform="translate(68, 162)">
              <circle r="8" fill="#0F172A" />
              <circle r="3" fill="#FFFFFF" />
              <text
                x="0"
                y="24"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="600"
                fill="#0F172A"
                stroke="#F1F5F8"
                strokeWidth="4"
                paintOrder="stroke"
              >
                Pickup
              </text>
            </g>

            {/* Destination pin */}
            <g transform="translate(512, 68)">
              <circle r="8" fill="#0F766E" />
              <circle r="3" fill="#FFFFFF" />
              <text
                x="0"
                y="-15"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="600"
                fill="#0F172A"
                stroke="#F1F5F8"
                strokeWidth="4"
                paintOrder="stroke"
              >
                Drop-off
              </text>
            </g>

            {/* Live Driver Marker */}
            <g transform={`translate(${driverX}, ${driverY})`}>
              <circle r="15" fill="#0F766E" opacity="0.18" />
              <circle r="9" fill="#0F766E" stroke="#FFFFFF" strokeWidth="2.5" />
            </g>

            {/* Route legend text */}
            <text x="16" y="22" fontSize="10.5" fill="#475569" fontFamily="DM Sans, sans-serif">
              Solid teal: Primary route · Dashed slate: Group backup overlap
            </text>
          </svg>
        )}
      </div>

      {/* Live status & actions strip */}
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm tabular-nums">
          <div className="flex items-center gap-1.5 text-[#0F172A]">
            <Clock className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
            <span className="font-semibold">{ride.etaMinutes} min ETA</span>
            {ride.delayMinutes > 0 && (
              <span className="text-xs text-[#B45309] font-medium">
                (+{ride.delayMinutes} min delay advisory)
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[#475569]">
            <MapPin className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
            <span>Progress {ride.liveProgressPct}%</span>
          </div>
          <span className="text-xs text-[#64748B]">
            Driver: {ride.driverName} · {ride.driverPlate}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onAdvancePosition(ride.id)}
            disabled={!ride.locationSharingConsent || ride.dropoffConfirmed}
            className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F1F4F7] disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh GPS Ping
          </button>

          {!ride.pickupConfirmed ? (
            <button
              type="button"
              onClick={() => onConfirmPickup(ride.id)}
              disabled={ride.status === 'cancelled_searching'}
              className="h-9 px-3.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59] disabled:opacity-45 whitespace-nowrap transition-colors"
            >
              Confirm Pickup
            </button>
          ) : !ride.dropoffConfirmed ? (
            <button
              type="button"
              onClick={() => onConfirmDropoff(ride.id)}
              className="h-9 px-3.5 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] whitespace-nowrap transition-colors"
            >
              Confirm Drop-off
            </button>
          ) : (
            <span className="text-xs font-medium text-[#15803D]">Journey completed</span>
          )}
        </div>
      </div>
    </section>
  );
};

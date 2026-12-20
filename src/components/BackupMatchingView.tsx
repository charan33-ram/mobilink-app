import React, { useState } from 'react';
import { Check, Star, X, ShieldCheck, ArrowRightLeft } from 'lucide-react';
import type { BackupDriverCandidate, CommuteRide } from '../types/trustride';
import { calculateFareAdjustment, rankBackupDrivers } from '../utils/trustride';
import { Avatar } from './Avatar';

interface BackupMatchingViewProps {
  rides: CommuteRide[];
  selectedRideId: string;
  onSelectRide: (rideId: string) => void;
  candidates: BackupDriverCandidate[];
  preselectedBackupIds: string[];
  onTogglePreselected: (driverId: string) => void;
  onAcceptBackup: (rideId: string, candidate: BackupDriverCandidate) => void;
  onRejectBackup: (rideId: string, driverId: string) => void;
  onResetRejected: (rideId: string) => void;
}

export const BackupMatchingView: React.FC<BackupMatchingViewProps> = ({
  rides,
  selectedRideId,
  onSelectRide,
  candidates,
  preselectedBackupIds,
  onTogglePreselected,
  onAcceptBackup,
  onRejectBackup,
  onResetRejected,
}) => {
  const [scope, setScope] = useState<'all' | 'external'>('all');
  const activeRide =
    rides.find((r) => r.id === selectedRideId) ??
    rides.find((r) => r.status === 'cancelled_searching') ??
    rides[0];

  if (!activeRide) {
    return (
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-8 text-center text-sm text-[#475569]">
        No scheduled rides available for backup matching.
      </div>
    );
  }

  const ranked = rankBackupDrivers(candidates, {
    seatsNeeded: Math.max(1, activeRide.passengersCount),
    rejectedIds: activeRide.rejectedBackupIds,
    preselectedIds: preselectedBackupIds,
    preferGroupName: activeRide.groupName,
    onlyExternal: scope === 'external',
  });

  const refundCalc = calculateFareAdjustment(activeRide.fare, activeRide.refundPct ?? 100);

  return (
    <div className="space-y-6">
      {/* Ride Selector & Policy Summary */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E4E7EC]">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Smart Backup Matching & Cancellation Policy
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Ranked by route overlap, driver reliability, pickup ETA, seat availability, and daily group fallback priority.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="backup-ride-select" className="text-xs text-[#475569] font-medium">
              Active ride
            </label>
            <select
              id="backup-ride-select"
              value={activeRide.id}
              onChange={(e) => onSelectRide(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              {rides.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.pickup.split(',')[0]} → {r.destination.split(',')[0]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-xs text-[#64748B]">Original Driver</div>
            <div className="mt-1 font-medium text-[#0F172A]">
              {activeRide.driverName} · {activeRide.driverScore}/100
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Required Seats</div>
            <div className="mt-1 font-medium text-[#0F172A] tabular-nums">
              {activeRide.passengersCount} seats · {activeRide.scheduledTime}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Cancellation Category</div>
            <div className="mt-1 font-medium text-[#0F172A]">
              {activeRide.cancellationCategory
                ? activeRide.cancellationCategory.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase())
                : 'Standby (no cancel)'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Refund Adjustment</div>
            <div className="mt-1 font-medium text-[#0F172A] tabular-nums">
              {activeRide.status === 'cancelled_searching'
                ? `$${refundCalc.refundAmount.toFixed(2)} refunded (${activeRide.refundPct ?? 100}%)`
                : 'No charge change'}
            </div>
          </div>
        </div>
      </section>

      {/* Search Scope Toggle + Ranked Drivers */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#0F172A]">
              Ranked Backup Candidates ({ranked.length})
            </h3>
          </div>

          <div className="flex items-center gap-3">
            {activeRide.rejectedBackupIds.length > 0 && (
              <button
                type="button"
                onClick={() => onResetRejected(activeRide.id)}
                className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap"
              >
                Restore {activeRide.rejectedBackupIds.length} rejected
              </button>
            )}
            <div className="flex items-center gap-1 p-1 bg-[#F1F4F7] rounded-lg" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={scope === 'all'}
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  scope === 'all' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Group + External
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scope === 'external'}
                onClick={() => setScope('external')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  scope === 'external' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                External Network Only
              </button>
            </div>
          </div>
        </div>

        {ranked.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-[#475569]">
              No matching backup drivers remain under the current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setScope('all');
                onResetRejected(activeRide.id);
              }}
              className="mt-3 h-9 px-4 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59]"
            >
              Reset Search & Restore Options
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E4E7EC]">
            {ranked.map((candidate, index) => {
              const isPreselected = preselectedBackupIds.includes(candidate.id);
              return (
                <div key={candidate.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Avatar src={candidate.avatarUrl} name={candidate.name} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono text-[#64748B] tabular-nums">
                          #{index + 1}
                        </span>
                        <span className="text-sm font-semibold text-[#0F172A]">{candidate.name}</span>
                        {candidate.isGroupFallback && (
                          <span className="text-xs font-medium text-[#0F766E] inline-flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            Group Fallback
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#475569]">
                        {candidate.vehicleLabel} · {candidate.plateNumber} · {candidate.community}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B] tabular-nums">
                        <span>Reliability {candidate.reliabilityScore}/100</span>
                        <span aria-hidden="true">·</span>
                        <span>On-time {candidate.onTimeRate}%</span>
                        <span aria-hidden="true">·</span>
                        <span>Overlap {candidate.routeOverlapPct}%</span>
                        <span aria-hidden="true">·</span>
                        <span>ETA {candidate.etaMinutes} min ({candidate.distanceKm} km)</span>
                        <span aria-hidden="true">·</span>
                        <span>{candidate.availableSeats} seats</span>
                        <span aria-hidden="true">·</span>
                        <span>Est. ${candidate.fareEstimate.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="text-right pr-2">
                      <div className="text-xs text-[#64748B]">Match Quality</div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-[#0F766E]">
                        {candidate.matchScore ?? 0}%
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onTogglePreselected(candidate.id)}
                      aria-label={
                        isPreselected
                          ? `Remove ${candidate.name} from recurring backup preferences`
                          : `Save ${candidate.name} as recurring backup`
                      }
                      className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        isPreselected
                          ? 'border-[#0F766E] bg-[#ECFDF8] text-[#0F766E]'
                          : 'border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" aria-hidden="true" />
                      {isPreselected ? 'Saved Backup' : 'Pre-select'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onRejectBackup(activeRide.id, candidate.id)}
                      className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#475569] hover:text-[#B91C1C] hover:border-[#FECACA] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Reject
                    </button>

                    <button
                      type="button"
                      onClick={() => onAcceptBackup(activeRide.id, candidate)}
                      className="h-9 px-4 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Accept Backup
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

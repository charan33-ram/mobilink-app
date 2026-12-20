import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import type { CommuteRide, RideStatus } from '../types/trustride';
import { computeBaselineRisk } from '../utils/trustride';
import { Avatar } from './Avatar';
import { LiveRouteMap } from './LiveRouteMap';

interface OverviewViewProps {
  rides: CommuteRide[];
  selectedRideId: string;
  onSelectRide: (rideId: string) => void;
  reliabilityScore: number;
  punctualityRate: number;
  backupsMatchedCount: number;
  avgRecoverySeconds: number;
  onConfirmRide: (rideId: string) => void;
  onCancelRide: (rideId: string, isEmergency: boolean) => void;
  onOpenBackups: (rideId: string) => void;
  onOpenSafetyOtp: (rideId: string) => void;
  onRunAiRiskCheck: (rideId: string) => Promise<void>;
  riskLoadingId: string | null;
  riskError: string | null;
  onToggleConsent: (rideId: string) => void;
  onConfirmPickup: (rideId: string) => void;
  onConfirmDropoff: (rideId: string) => void;
  onAdvancePosition: (rideId: string) => void;
}

const STATUS_META: Record<RideStatus, { label: string; className: string }> = {
  awaiting_confirmation: { label: 'Awaiting Confirmation', className: 'text-[#B45309]' },
  confirmed: { label: 'Confirmed', className: 'text-[#15803D]' },
  in_progress: { label: 'In Progress', className: 'text-[#0F766E]' },
  cancelled_searching: { label: 'Cancelled · Finding Backup', className: 'text-[#B91C1C]' },
  backup_assigned: { label: 'Backup Assigned', className: 'text-[#0F766E]' },
  completed: { label: 'Completed', className: 'text-[#475569]' },
};

export const OverviewView: React.FC<OverviewViewProps> = ({
  rides,
  selectedRideId,
  onSelectRide,
  reliabilityScore,
  punctualityRate,
  backupsMatchedCount,
  avgRecoverySeconds,
  onConfirmRide,
  onCancelRide,
  onOpenBackups,
  onOpenSafetyOtp,
  onRunAiRiskCheck,
  riskLoadingId,
  riskError,
  onToggleConsent,
  onConfirmPickup,
  onConfirmDropoff,
  onAdvancePosition,
}) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'attention'>('all');
  const activeRide = rides.find((r) => r.id === selectedRideId) ?? rides[0];

  const filteredRides = rides.filter((ride) => {
    if (filter === 'active') return ride.status !== 'completed';
    if (filter === 'attention') {
      const baseline = computeBaselineRisk(ride);
      return (
        ride.status === 'cancelled_searching' ||
        ride.status === 'awaiting_confirmation' ||
        baseline.level === 'High' ||
        (ride.aiRiskProbability ?? 0) >= 55
      );
    }
    return true;
  });

  const activeRisk = activeRide ? computeBaselineRisk(activeRide) : null;
  const activeProbability = activeRide?.aiRiskProbability ?? activeRisk?.probability ?? 12;
  const disruptedRide = rides.find((r) => r.status === 'cancelled_searching');
  const unconfirmedCount = rides.filter((r) => !r.driverConfirmed || !r.passengerConfirmed).length;

  return (
    <div className="space-y-6">
      {/* Disruption Alert Banner when a ride cancels */}
      {disruptedRide && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[#7F1D1D]">
                Disruption detected on {disruptedRide.id} · Automatic backup search active
              </h2>
              <p className="text-xs text-[#991B1B] mt-0.5">
                {disruptedRide.pickup} → {disruptedRide.destination}.{' '}
                {disruptedRide.cancellationCategory
                  ? `Categorized as ${disruptedRide.cancellationCategory.replace('_', ' ')} · ${disruptedRide.refundPct ?? 100}% fare refund issued.`
                  : 'Group fallback drivers checked first.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenBackups(disruptedRide.id)}
            className="h-9 px-4 rounded-lg bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            Review Backup Matches
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip with symmetric hairline dividers (no nested boxes) */}
      <section
        aria-label="Commute Reliability Metrics"
        className="bg-white border border-[#E4E7EC] rounded-xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden"
      >
        <div className="p-5 border-r border-b lg:border-b-0 border-[#E4E7EC]">
          <div className="text-xs text-[#64748B]">My Reliability Score</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#0F172A] tabular-nums font-mono">
              {reliabilityScore}
            </span>
            <span className="text-xs text-[#64748B]">/ 100</span>
          </div>
          <div className="mt-1 text-xs text-[#15803D]">Eligible for priority backup</div>
        </div>

        <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#E4E7EC]">
          <div className="text-xs text-[#64748B]">On-Time Punctuality</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#0F172A] tabular-nums font-mono">
              {punctualityRate}%
            </span>
          </div>
          <div className="mt-1 text-xs text-[#475569]">Verified OTP pickups</div>
        </div>

        <div className="p-5 border-r border-[#E4E7EC]">
          <div className="text-xs text-[#64748B]">Backup Matches Saved</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#0F172A] tabular-nums font-mono">
              {backupsMatchedCount}
            </span>
            <span className="text-xs text-[#64748B]">avg {avgRecoverySeconds}s</span>
          </div>
          <div className="mt-1 text-xs text-[#475569]">Group fallback first</div>
        </div>

        <div className="p-5">
          <div className="text-xs text-[#64748B]">Needs Confirmation</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#0F172A] tabular-nums font-mono">
              {unconfirmedCount}
            </span>
            <span className="text-xs text-[#64748B]">scheduled</span>
          </div>
          <div className="mt-1 text-xs text-[#475569]">
            {unconfirmedCount > 0 ? 'Reminders sent automatically' : 'All upcoming rides ready'}
          </div>
        </div>
      </section>

      {/* Main Split: Scheduled Commutes + Active Ride Intelligence */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Scheduled Rides Table */}
        <section className="xl:col-span-7 bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0F172A]">Scheduled Commutes</h2>
              <p className="text-xs text-[#64748B] mt-0.5 truncate">
                Confirm rides, verify OTP, or trigger smart backup matching.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#F1F4F7] rounded-lg shrink-0 self-start sm:self-auto" role="tablist" aria-label="Filter rides">
              {(
                [
                  { id: 'all', label: 'All Rides' },
                  { id: 'active', label: 'Active' },
                  { id: 'attention', label: 'At Risk' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    filter === tab.id
                      ? 'bg-white text-[#0F172A] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredRides.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#475569]">No commutes match this filter right now.</p>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="mt-3 text-xs font-medium text-[#0F766E] hover:underline"
              >
                Show all scheduled rides
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E4E7EC]">
              {filteredRides.map((ride) => {
                const statusMeta = STATUS_META[ride.status];
                const isSelected = activeRide?.id === ride.id;
                const riskScore = ride.aiRiskProbability ?? computeBaselineRisk(ride).probability;
                return (
                  <div
                    key={ride.id}
                    className={`p-5 transition-colors ${
                      isSelected ? 'bg-[#F8FAFB]' : 'hover:bg-[#FAFBFC]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <Avatar src={ride.driverAvatar} name={ride.driverName} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectRide(ride.id)}
                              className="text-sm font-semibold text-[#0F172A] hover:text-[#0F766E] text-left"
                            >
                              {ride.pickup} → {ride.destination}
                            </button>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B] tabular-nums">
                            <span className="font-mono">{ride.id}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ride.scheduledTime}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {ride.driverName} ({ride.driverScore}/100)
                            </span>
                            {ride.groupName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{ride.groupName}</span>
                              </>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span className={`font-medium ${statusMeta.className}`}>{statusMeta.label}</span>
                            <span className="text-[#64748B] tabular-nums">
                              Risk: {riskScore}%
                            </span>
                            <span className="text-[#64748B] tabular-nums">
                              OTP: <span className="font-mono font-medium text-[#0F172A]">{ride.otpCode}</span>
                            </span>
                            <span className="text-[#64748B] tabular-nums">
                              Fare: ${ride.fare.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                      {!ride.driverConfirmed && ride.status !== 'cancelled_searching' && (
                        <button
                          type="button"
                          onClick={() => onConfirmRide(ride.id)}
                          aria-label={`Confirm availability for ${ride.id}`}
                          className="h-8 px-2.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Confirm
                        </button>
                      )}

                      {ride.status === 'cancelled_searching' ? (
                        <button
                          type="button"
                          onClick={() => onOpenBackups(ride.id)}
                          aria-label={`Choose backup driver for ${ride.id}`}
                          className="h-8 px-3 rounded-lg bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          Choose Backup Driver
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenBackups(ride.id)}
                            aria-label={`View backups for ${ride.id}`}
                            className="h-8 px-2.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F1F4F7] whitespace-nowrap transition-colors"
                          >
                            View Backups
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenSafetyOtp(ride.id)}
                            aria-label={`Verify OTP for ${ride.id}`}
                            className="h-8 px-2.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F1F4F7] whitespace-nowrap transition-colors"
                          >
                            {ride.otpVerified ? 'OTP Verified' : 'Verify OTP'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onCancelRide(ride.id, false)}
                            aria-label={`Simulate driver cancellation for ${ride.id}`}
                            className="h-8 px-2.5 rounded-lg border border-[#FECACA] text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] whitespace-nowrap transition-colors"
                          >
                            Simulate Cancel
                          </button>

                          <button
                            type="button"
                            onClick={() => onCancelRide(ride.id, true)}
                            aria-label={`Report emergency cancellation for ${ride.id}`}
                            className="h-8 px-2 rounded-lg text-xs font-medium text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F4F7] whitespace-nowrap transition-colors"
                          >
                            Emergency
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Live Tracker + AI Cancellation Risk Prediction */}
        <div className="xl:col-span-5 space-y-6">
          {activeRide && (
            <>
              <LiveRouteMap
                ride={activeRide}
                onToggleConsent={onToggleConsent}
                onConfirmPickup={onConfirmPickup}
                onConfirmDropoff={onConfirmDropoff}
                onAdvancePosition={onAdvancePosition}
              />

              <section
                aria-label="AI Cancellation Risk Prediction"
                className="bg-white border border-[#E4E7EC] rounded-xl p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#0F766E] shrink-0" aria-hidden="true" />
                      <h2 className="text-base font-semibold text-[#0F172A] whitespace-nowrap">
                        Disruption Risk Forecast
                      </h2>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      <span className="font-mono">{activeRide.id}</span> · Pre-warms backups only; never penalizes users.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRunAiRiskCheck(activeRide.id)}
                    disabled={riskLoadingId === activeRide.id}
                    className="h-8 px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F1F4F7] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${riskLoadingId === activeRide.id ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {riskLoadingId === activeRide.id ? 'Analyzing…' : 'Run AI Forecast'}
                  </button>
                </div>

                <div className="mt-4 flex items-center gap-4">
                  <div className="text-3xl font-semibold font-mono tabular-nums text-[#0F172A]">
                    {activeProbability}%
                  </div>
                  <div className="flex-1">
                    <div className="h-2 rounded-full bg-[#F1F4F7] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          activeProbability >= 55
                            ? 'bg-[#B91C1C]'
                            : activeProbability >= 28
                              ? 'bg-[#B45309]'
                              : 'bg-[#15803D]'
                        }`}
                        style={{ width: `${activeProbability}%` }}
                      />
                    </div>
                    <div className="mt-1 text-xs text-[#475569]">
                      {activeProbability >= 55
                        ? 'High disruption risk — standby backup recommended'
                        : activeProbability >= 28
                          ? 'Moderate risk — confirmation reminders prioritized'
                          : 'Low risk — nominal commute pattern'}
                    </div>
                  </div>
                </div>

                {riskError && (
                  <div
                    role="alert"
                    className="mt-3 p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{riskError}</span>
                  </div>
                )}

                {activeRide.aiRiskSummary && (
                  <p className="mt-3 text-sm text-[#334155]">{activeRide.aiRiskSummary}</p>
                )}

                <ul className="mt-3 space-y-1.5 text-xs text-[#475569]">
                  {(activeRide.aiRiskFactors ?? activeRisk?.factors ?? []).map((factor, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-[#94A3B8] select-none">—</span>
                      <span>{factor}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 pt-3 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#334155]">
                    {activeRide.aiRiskRecommendation ?? activeRisk?.recommendation}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenBackups(activeRide.id)}
                    className="text-[#0F766E] font-medium hover:underline whitespace-nowrap"
                  >
                    Pre-select backup →
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

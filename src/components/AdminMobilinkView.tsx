import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Sliders, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { PricingConfig, RideRecord, SafetyComplaint, UserAccount } from '../types/mobilink';
import { apiRequest } from '../utils/api';
import { AnimatedNumber, EASE_LUXURY } from './MotionPrimitives';

interface AdminMobilinkViewProps {
  onShowToast: (msg: string) => void;
}

export const AdminMobilinkView: React.FC<AdminMobilinkViewProps> = ({ onShowToast }) => {
  const [data, setData] = useState<{
    captains: (UserAccount & { captainTrust?: { total: number } })[];
    rides: RideRecord[];
    complaints: SafetyComplaint[];
    pricingConfig: PricingConfig;
    stats: {
      totalUsers: number;
      totalCaptains: number;
      completedRides: number;
      activeRides: number;
      reassignments: number;
      openComplaints: number;
    };
  } | null>(null);

  const [beyondRate, setBeyondRate] = useState(12);
  const [peakSurge, setPeakSurge] = useState(1.2);
  const [rainSurge, setRainSurge] = useState(1.15);

  const load = async () => {
    try {
      const res = await apiRequest('/api/admin/overview');
      setData(res);
      setBeyondRate(res.pricingConfig.beyond10KmRate);
      setPeakSurge(res.pricingConfig.peakHourSurge);
      setRainSurge(res.pricingConfig.rainSurge);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to load admin overview.');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl skeleton-shimmer border border-[#23232B]" />
          ))}
        </div>
        <div className="h-64 rounded-2xl skeleton-shimmer border border-[#23232B]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: EASE_LUXURY }}
        className="surface-obsidian rounded-2xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden"
      >
        <div className="p-5 border-r border-b lg:border-b-0 border-[#27272E]">
          <div className="text-xs text-[#A1A1AA]">Total Users / Captains</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#F5F2EB] tabular-nums">
            <AnimatedNumber value={data.stats.totalUsers} /> / <AnimatedNumber value={data.stats.totalCaptains} />
          </div>
        </div>
        <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#27272E]">
          <div className="text-xs text-[#A1A1AA]">Active / Completed</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#F0CE68] tabular-nums">
            <AnimatedNumber value={data.stats.activeRides} /> / <AnimatedNumber value={data.stats.completedRides} />
          </div>
        </div>
        <div className="p-5 border-r border-[#27272E]">
          <div className="text-xs text-[#A1A1AA]">Auto Reassignments</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#22C55E] tabular-nums">
            <AnimatedNumber value={data.stats.reassignments} />
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#A1A1AA]">Open Complaints</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#F59E0B] tabular-nums">
            <AnimatedNumber value={data.stats.openComplaints} />
          </div>
        </div>
      </motion.section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Dynamic Surge Pricing Config */}
        <section className="xl:col-span-5 surface-obsidian rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#F5F2EB]">Smart Pricing & Surge Config</h3>
          </div>
          <div className="space-y-3 text-xs">
            <label className="block text-[#A1A1AA]">
              Beyond 10 km rate: <span className="font-mono text-[#F0CE68]">₹{beyondRate}/km</span> (₹8–₹15)
              <input type="range" min={8} max={15} step={1} value={beyondRate} onChange={(e) => setBeyondRate(Number(e.target.value))} className="w-full accent-[#D4AF37] mt-1" />
            </label>
            <label className="block text-[#A1A1AA]">
              Peak hour surge: <span className="font-mono text-[#F0CE68]">{peakSurge.toFixed(2)}×</span>
              <input type="range" min={1} max={1.6} step={0.05} value={peakSurge} onChange={(e) => setPeakSurge(Number(e.target.value))} className="w-full accent-[#D4AF37] mt-1" />
            </label>
            <label className="block text-[#A1A1AA]">
              Rain surge: <span className="font-mono text-[#F0CE68]">{rainSurge.toFixed(2)}×</span>
              <input type="range" min={1} max={1.5} step={0.05} value={rainSurge} onChange={(e) => setRainSurge(Number(e.target.value))} className="w-full accent-[#D4AF37] mt-1" />
            </label>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await apiRequest('/api/admin/surge', {
                  method: 'POST',
                  body: JSON.stringify({ beyond10KmRate: beyondRate, peakHourSurge: peakSurge, rainSurge }),
                });
                onShowToast('Updated platform surge & distance rates.');
                void load();
              } catch (err) {
                onShowToast(err instanceof Error ? err.message : 'Failed to update pricing rules.');
              }
            }}
            className="w-full h-10 rounded-xl btn-gold-gloss text-xs"
          >
            Apply Pricing Rules
          </button>
        </section>

        {/* Captain Verification & Suspension */}
        <section className="xl:col-span-7 surface-obsidian rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#27272E] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#F5F2EB]">Captains & Vehicle Verification</h3>
          </div>
          <div className="divide-y divide-[#27272E]">
            {data.captains.map((cap, idx) => (
              <motion.div
                key={cap.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, ease: EASE_LUXURY }}
                className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#16161C]/60 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F5F2EB]">
                    {cap.fullName}{' '}
                    <span className="text-xs font-mono text-[#F0CE68]">
                      Trust {cap.captainTrust?.total ?? 88}/100
                    </span>
                  </div>
                  <div className="text-xs text-[#A1A1AA]">
                    {cap.captain?.vehicleModel} · {cap.captain?.registrationNumber} · {cap.captain?.verificationStatus}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {cap.captain?.verificationStatus !== 'verified' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiRequest('/api/admin/verify-captain', {
                            method: 'POST',
                            body: JSON.stringify({ userId: cap.id, status: 'verified' }),
                          });
                          onShowToast(`Verified Captain ${cap.fullName}.`);
                          void load();
                        } catch (err) {
                          onShowToast(err instanceof Error ? err.message : 'Failed to verify captain.');
                        }
                      }}
                      className="h-8 px-3 rounded-lg btn-gold-gloss text-xs"
                    >
                      Verify Vehicle
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiRequest('/api/admin/suspend', {
                          method: 'POST',
                          body: JSON.stringify({ userId: cap.id, suspended: !cap.suspended }),
                        });
                        onShowToast(cap.suspended ? `Restored ${cap.fullName}.` : `Suspended ${cap.fullName}.`);
                        void load();
                      } catch (err) {
                        onShowToast(err instanceof Error ? err.message : 'Failed to update account status.');
                      }
                    }}
                    className="h-8 px-3 rounded-lg btn-obsidian-gloss text-xs text-[#FCA5A5]"
                  >
                    {cap.suspended ? 'Restore' : 'Suspend'}
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      </div>

      {/* Complaints & Rating Disputes */}
      <section className="surface-obsidian rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#27272E] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[#F5F2EB]">Safety Reports & Unfair Rating Disputes</h3>
        </div>
        <div className="divide-y divide-[#27272E]">
          {data.complaints.map((cmp) => (
            <div key={cmp.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-[#F5F2EB]">
                  {cmp.category} · <span className="text-xs text-[#A1A1AA]">{cmp.reporterName} → {cmp.targetName}</span>
                </div>
                <p className="text-xs text-[#A1A1AA] mt-0.5">{cmp.description}</p>
              </div>
              {cmp.status !== 'resolved' ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiRequest(`/api/admin/complaints/${cmp.id}/resolve`, { method: 'POST' });
                      onShowToast('Complaint marked resolved.');
                      void load();
                    } catch (err) {
                      onShowToast(err instanceof Error ? err.message : 'Failed to resolve complaint.');
                    }
                  }}
                  className="h-8 px-3.5 rounded-lg btn-gold-gloss text-xs"
                >
                  Resolve
                </button>
              ) : (
                <span className="text-xs text-[#22C55E] inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Resolved
                </span>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

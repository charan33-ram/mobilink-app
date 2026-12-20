import React, { useState } from 'react';
import { Award, CheckCircle2, Copy, Users, ShieldCheck } from 'lucide-react';
import type {
  CommuteRide,
  DisputeAppeal,
  LeaderboardEntry,
  PendingVerificationItem,
  UserProfile,
  UserRole,
} from '../types/trustride';
import { Avatar } from './Avatar';

interface RewardsProfileViewProps {
  user: UserProfile;
  liveScore: number;
  leaderboard: LeaderboardEntry[];
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onSimulateReferral: () => void;
}

export const RewardsProfileView: React.FC<RewardsProfileViewProps> = ({
  user,
  liveScore,
  leaderboard,
  onUpdateProfile,
  onSimulateReferral,
}) => {
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<UserRole>(user.role);
  const [community, setCommunity] = useState(user.community);
  const [makeModel, setMakeModel] = useState(user.vehicle?.makeModel ?? '');
  const [plateNumber, setPlateNumber] = useState(user.vehicle?.plateNumber ?? '');

  const rows = leaderboard
    .filter((l) => l.period === period)
    .map((l) =>
      l.name === user.name
        ? { ...l, reliabilityScore: liveScore, points: l.period === 'monthly' ? user.rewardPoints : l.points }
        : l
    );

  const handleCopy = () => {
    navigator.clipboard?.writeText(user.referralCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      name: name.trim() || user.name,
      role,
      community: community.trim() || user.community,
      vehicle:
        role === 'driver' || makeModel
          ? {
              makeModel: makeModel.trim() || 'Compact Hybrid',
              plateNumber: plateNumber.trim() || 'PENDING',
              color: user.vehicle?.color ?? 'Silver',
              seatsTotal: user.vehicle?.seatsTotal ?? 3,
              licenseVerified: true,
              insuranceVerified: true,
            }
          : user.vehicle,
    });
    setEditing(false);
  };

  const badges = [
    { label: 'Zero-Miss Week', earned: user.streakDays >= 7, note: '7+ consecutive confirmed rides' },
    { label: 'Punctual Commuter', earned: user.onTimeRides / Math.max(1, user.completedRides) >= 0.9, note: '90%+ on-time arrival rate' },
    { label: 'Community Builder', earned: user.referralsVerified >= 2, note: '2+ verified referrals' },
    { label: '30-Day Anchor', earned: user.streakDays >= 30, note: '30 consecutive commute days' },
  ];

  return (
    <div className="space-y-6">
      {/* User Profile & Vehicle Registration */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <Avatar src={user.avatarUrl} name={user.name} size="lg" />
            <div>
              <h2 className="text-lg font-semibold text-[#0F172A]">{user.name}</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {user.role.charAt(0).toUpperCase() + user.role.slice(1)} · {user.community} ·{' '}
                <span className="text-[#15803D] font-medium">
                  {user.verificationStatus === 'verified' ? 'Identity Verified' : 'Verification Pending'}
                </span>
              </p>
              <p className="text-xs text-[#475569] mt-1 tabular-nums">
                {user.completedRides} completed rides · {user.onTimeRides} on time · {user.streakDays}-day streak
              </p>
              {user.vehicle && (
                <p className="text-xs text-[#64748B] mt-1">
                  Vehicle: {user.vehicle.makeModel} · {user.vehicle.plateNumber} · Docs verified
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="h-9 px-4 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F172A] hover:bg-[#F1F4F7] whitespace-nowrap"
          >
            {editing ? 'Cancel Edit' : 'Edit Profile & Vehicle'}
          </button>
        </div>

        {editing && (
          <form onSubmit={handleSaveProfile} className="mt-5 pt-5 border-t border-[#E4E7EC] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-[#475569] mb-1">Full Name</label>
              <input id="prof-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] text-sm" />
            </div>
            <div>
              <label htmlFor="prof-role" className="block text-xs font-medium text-[#475569] mb-1">Primary Role</label>
              <select id="prof-role" value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm">
                <option value="passenger">Passenger</option>
                <option value="driver">Driver</option>
              </select>
            </div>
            <div>
              <label htmlFor="prof-comm" className="block text-xs font-medium text-[#475569] mb-1">Verified Community</label>
              <input id="prof-comm" value={community} onChange={(e) => setCommunity(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] text-sm" />
            </div>
            <div>
              <label htmlFor="prof-veh" className="block text-xs font-medium text-[#475569] mb-1">Vehicle Make & Model</label>
              <input id="prof-veh" value={makeModel} onChange={(e) => setMakeModel(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] text-sm" />
            </div>
            <div>
              <label htmlFor="prof-plate" className="block text-xs font-medium text-[#475569] mb-1">Plate Number</label>
              <input id="prof-plate" value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] text-sm font-mono" />
            </div>
            <div className="flex items-end">
              <button type="submit" className="h-9 px-5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59]">
                Save Profile
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Points, Badges & Referrals */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-[#0F766E]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#0F172A]">Loyalty Rewards</h3>
              </div>
              <span className="text-2xl font-semibold font-mono tabular-nums text-[#0F766E]">
                {user.rewardPoints.toLocaleString()} pts
              </span>
            </div>

            <div className="mt-4 divide-y divide-[#E4E7EC]">
              {badges.map((b) => (
                <div key={b.label} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-[#0F172A]">{b.label}</div>
                    <div className="text-xs text-[#64748B]">{b.note}</div>
                  </div>
                  <span className={`text-xs font-medium ${b.earned ? 'text-[#15803D]' : 'text-[#94A3B8]'}`}>
                    {b.earned ? 'Earned' : 'Locked'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5">
            <h3 className="text-base font-semibold text-[#0F172A]">Refer Verified Commuters</h3>
            <p className="mt-1 text-xs text-[#64748B]">
              Earn +200 reward points for every verified colleague or student who completes their first commute.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <div className="flex-1 h-10 px-3 rounded-lg bg-[#F6F7F9] border border-[#E4E7EC] font-mono text-sm flex items-center justify-between">
                <span>{user.referralCode}</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-xs text-[#0F766E] font-sans font-medium inline-flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <button
                type="button"
                onClick={onSimulateReferral}
                className="h-10 px-3 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59] whitespace-nowrap"
              >
                +200 Verify Demo
              </button>
            </div>
            <p className="mt-2 text-xs text-[#475569] tabular-nums">
              {user.referralsVerified} verified referrals credited.
            </p>
          </section>
        </div>

        {/* Weekly / Monthly Leaderboards */}
        <section className="xl:col-span-7 bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-[#0F172A]">Reliability Leaderboard</h3>
            <div className="flex items-center gap-1 p-1 bg-[#F1F4F7] rounded-lg" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={period === 'weekly'}
                onClick={() => setPeriod('weekly')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  period === 'weekly' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Weekly
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={period === 'monthly'}
                onClick={() => setPeriod('monthly')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  period === 'monthly' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5">Rank</th>
                  <th className="py-3 px-4">Commuter</th>
                  <th className="py-3 px-4">Recognition</th>
                  <th className="py-3 px-4 text-right">Score</th>
                  <th className="py-3 px-5 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] text-sm">
                {rows.map((entry, idx) => (
                  <tr key={entry.id} className="hover:bg-[#FAFBFC]">
                    <td className="py-3 px-5 font-mono tabular-nums text-xs text-[#64748B]">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F172A]">{entry.name}</div>
                      <div className="text-xs text-[#64748B]">
                        {entry.role} · {entry.community}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569]">{entry.badge}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-medium text-[#0F766E]">
                      {entry.reliabilityScore}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-xs text-[#0F172A]">
                      {entry.points.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};

interface AdminDashboardViewProps {
  rides: CommuteRide[];
  disputes: DisputeAppeal[];
  pendingVerifications: PendingVerificationItem[];
  backupsMatchedCount: number;
  avgRecoverySeconds: number;
  onReviewDispute: (disputeId: string, decision: 'approved' | 'rejected') => void;
  onReviewVerification: (itemId: string, status: 'verified' | 'unverified') => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  rides,
  disputes,
  pendingVerifications,
  backupsMatchedCount,
  avgRecoverySeconds,
  onReviewDispute,
  onReviewVerification,
}) => {
  const activeCount = rides.filter((r) => r.status !== 'completed').length;
  const cancelledCount = rides.filter((r) => r.status === 'cancelled_searching').length;
  const pendingDisputes = disputes.filter((d) => d.status === 'pending').length;

  const weeklyChart = [
    { day: 'Mon', completed: 94, recovered: 5, missed: 1 },
    { day: 'Tue', completed: 91, recovered: 7, missed: 2 },
    { day: 'Wed', completed: 96, recovered: 3, missed: 1 },
    { day: 'Thu', completed: 89, recovered: 9, missed: 2 },
    { day: 'Fri', completed: 93, recovered: 6, missed: 1 },
  ];

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E4E7EC] rounded-xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
        <div className="p-5 border-r border-b lg:border-b-0 border-[#E4E7EC]">
          <div className="text-xs text-[#64748B]">Active Commutes</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F172A]">
            {activeCount}
          </div>
          <div className="mt-1 text-xs text-[#475569]">{cancelledCount} seeking backup</div>
        </div>
        <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#E4E7EC]">
          <div className="text-xs text-[#64748B]">Backup Recovery Rate</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F766E]">
            96.4%
          </div>
          <div className="mt-1 text-xs text-[#475569] tabular-nums">{backupsMatchedCount} matched · {avgRecoverySeconds}s avg</div>
        </div>
        <div className="p-5 border-r border-[#E4E7EC]">
          <div className="text-xs text-[#64748B]">No-Show Rate (30d)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F172A]">
            1.2%
          </div>
          <div className="mt-1 text-xs text-[#15803D]">Down from 4.8% baseline</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#64748B]">Pending Disputes</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#B45309]">
            {pendingDisputes}
          </div>
          <div className="mt-1 text-xs text-[#475569]">Requires reviewer decision</div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Stacked SVG Performance Chart */}
        <section className="xl:col-span-6 bg-white border border-[#E4E7EC] rounded-xl p-5">
          <h3 className="text-base font-semibold text-[#0F172A]">Weekly Ride Completion & Backup Recovery</h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Percent of scheduled rides completed on primary driver, recovered via backup, or unfulfilled.
          </p>

          <svg viewBox="0 0 460 190" className="w-full h-[190px] mt-4" role="img" aria-label="Weekly completion and backup recovery bar chart">
            {weeklyChart.map((d, idx) => {
              const x = 42 + idx * 82;
              const hCompleted = (d.completed / 100) * 130;
              const hRecovered = (d.recovered / 100) * 130;
              const hMissed = Math.max(2, (d.missed / 100) * 130);
              return (
                <g key={d.day}>
                  <rect x={x} y={150 - hCompleted} width="42" height={hCompleted} rx="3" fill="#0F766E" />
                  <rect x={x} y={150 - hCompleted - hRecovered} width="42" height={hRecovered} rx="2" fill="#64748B" />
                  <rect x={x} y={150 - hCompleted - hRecovered - hMissed} width="42" height={hMissed} rx="2" fill="#B91C1C" />
                  <text x={x + 21} y="172" textAnchor="middle" fontSize="11" fill="#475569" fontFamily="DM Sans, sans-serif">
                    {d.day}
                  </text>
                  <text x={x + 21} y={142 - hCompleted - hRecovered - hMissed} textAnchor="middle" fontSize="10" fill="#0F172A" fontFamily="JetBrains Mono, monospace">
                    {d.completed + d.recovered}%
                  </text>
                </g>
              );
            })}
            <line x1="20" y1="150" x2="440" y2="150" stroke="#CBD5E1" strokeWidth="1" />
          </svg>

          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" /> Primary completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#64748B]" /> Recovered by backup
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#B91C1C]" /> Unfulfilled / no-show
            </span>
          </div>
        </section>

        {/* User & Community Verification Queue */}
        <section className="xl:col-span-6 bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Users className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#0F172A]">Community Verification Queue</h3>
          </div>

          <div className="divide-y divide-[#E4E7EC]">
            {pendingVerifications.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#0F172A] truncate">
                    {item.userName} · {item.role}
                  </div>
                  <div className="text-xs text-[#64748B] truncate">
                    {item.community} · {item.documentType}
                  </div>
                </div>
                {item.status === 'pending' ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onReviewVerification(item.id, 'unverified')}
                      className="h-8 px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#475569] hover:text-[#B91C1C] whitespace-nowrap"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      onClick={() => onReviewVerification(item.id, 'verified')}
                      className="h-8 px-3 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59] whitespace-nowrap"
                    >
                      Approve
                    </button>
                  </div>
                ) : (
                  <span className="text-xs font-medium text-[#15803D] inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {item.status === 'verified' ? 'Verified' : 'Declined'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Dispute & Appeal Review Queue */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[#0F172A]">Disputes & Appeals Review Queue</h3>
        </div>
        <div className="divide-y divide-[#E4E7EC]">
          {disputes.map((d) => (
            <div key={d.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-[#0F172A]">{d.userName}</span>
                  <span className="text-xs text-[#64748B] font-mono tabular-nums">
                    {d.rideId} · {d.category.replace('_', ' ')} · {d.submittedAt}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#334155]">{d.statement}</p>
                <p className="mt-1 text-xs text-[#64748B]">Evidence: {d.evidenceNote}</p>
                {d.adminNote && <p className="mt-1 text-xs text-[#0F766E]">Decision note: {d.adminNote}</p>}
              </div>

              {d.status === 'pending' ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onReviewDispute(d.id, 'rejected')}
                    className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#475569] hover:text-[#B91C1C]"
                  >
                    Reject Appeal
                  </button>
                  <button
                    type="button"
                    onClick={() => onReviewDispute(d.id, 'approved')}
                    className="h-9 px-4 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#0D5F59]"
                  >
                    Approve Appeal
                  </button>
                </div>
              ) : (
                <span
                  className={`text-xs font-medium ${
                    d.status === 'approved' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {d.status === 'approved' ? 'Approved · Score Restored' : 'Rejected'}
                </span>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

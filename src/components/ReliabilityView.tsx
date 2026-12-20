import React, { useState } from 'react';
import { Scale, ShieldCheck } from 'lucide-react';
import type { DisputeAppeal, ReliabilityRecord } from '../types/trustride';
import { calculateReliabilityScore, SCORE_RULES } from '../utils/trustride';

interface ReliabilityViewProps {
  userId: string;
  records: ReliabilityRecord[];
  disputes: DisputeAppeal[];
  onSubmitDispute: (params: {
    recordId: string;
    statement: string;
    evidenceNote: string;
  }) => void;
}

const TYPE_LABELS: Record<ReliabilityRecord['type'], string> = {
  completed_ontime: 'Completed on time',
  completed_late: 'Completed late',
  early: 'Early cancellation',
  emergency: 'Emergency cancellation',
  late: 'Late cancellation',
  no_show: 'Confirmed no-show',
};

export const ReliabilityView: React.FC<ReliabilityViewProps> = ({
  userId,
  records,
  disputes,
  onSubmitDispute,
}) => {
  const breakdown = calculateReliabilityScore(records, userId);
  const userRecords = records.filter((r) => r.userId === userId);
  const appealableRecords = userRecords.filter(
    (r) =>
      (r.type === 'late' || r.type === 'early' || r.type === 'no_show') &&
      !r.excusedByAppeal &&
      !disputes.some((d) => d.recordId === r.id && d.status === 'pending')
  );

  const [selectedRecordId, setSelectedRecordId] = useState(appealableRecords[0]?.id ?? '');
  const [statement, setStatement] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const recordId = selectedRecordId || appealableRecords[0]?.id;
    if (!recordId || !statement.trim()) {
      setFormError('Select a record and provide an explanation for your appeal.');
      return;
    }
    setFormError(null);
    onSubmitDispute({
      recordId,
      statement: statement.trim(),
      evidenceNote: evidenceNote.trim() || 'Rider statement submitted for review',
    });
    setStatement('');
    setEvidenceNote('');
    setSubmittedNote('Appeal submitted to the TrustRide review queue.');
  };

  return (
    <div className="space-y-6">
      {/* Score Summary Strip */}
      <section className="bg-white border border-[#E4E7EC] rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0F766E]" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-[#0F172A]">Smart Reliability Score</h2>
            </div>
            <p className="mt-1 text-sm text-[#475569] max-w-xl">
              Fair, transparent scoring out of 100 based on verified completions, punctuality, cancellation timing, and confirmed no-shows.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#475569] tabular-nums">
              <span>Base: {breakdown.baseScore}</span>
              <span aria-hidden="true">·</span>
              <span>Completion bonus: {breakdown.completionBonus >= 0 ? `+${breakdown.completionBonus}` : breakdown.completionBonus}</span>
              <span aria-hidden="true">·</span>
              <span>Penalties: -{breakdown.totalPenalty}</span>
              <span aria-hidden="true">·</span>
              <span>Excused by appeal: {breakdown.excusedCount}</span>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-4xl font-semibold font-mono tabular-nums text-[#0F172A]">
              {breakdown.score}
              <span className="text-lg text-[#64748B] font-normal"> / 100</span>
            </div>
            <div className="mt-1 text-xs font-medium text-[#0F766E]">
              Tier: {breakdown.tierLabel} · {breakdown.punctualityRate}% On-Time
            </div>
          </div>
        </div>

        {/* Policy matrix */}
        <div className="mt-6 pt-5 border-t border-[#E4E7EC] grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="font-medium text-[#0F172A]">Early Cancellation</div>
            <div className="text-[#64748B] mt-0.5 tabular-nums">
              2+ hrs prior · {SCORE_RULES.earlyCancelPenalty} pts · 100% refund
            </div>
          </div>
          <div>
            <div className="font-medium text-[#0F172A]">Emergency Cancellation</div>
            <div className="text-[#64748B] mt-0.5 tabular-nums">
              Verified urgency · {SCORE_RULES.emergencyCancelPenalty} pts · 100% refund
            </div>
          </div>
          <div>
            <div className="font-medium text-[#0F172A]">Late Cancellation</div>
            <div className="text-[#64748B] mt-0.5 tabular-nums">
              Under 2 hrs · {SCORE_RULES.lateCancelPenalty} pts · Priority backup
            </div>
          </div>
          <div>
            <div className="font-medium text-[#0F172A]">Confirmed No-Show</div>
            <div className="text-[#64748B] mt-0.5 tabular-nums">
              10+ min past pickup · {SCORE_RULES.noShowPenalty} pts · Appealable
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Ride Reliability Ledger */}
        <section className="xl:col-span-7 bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E7EC]">
            <h3 className="text-base font-semibold text-[#0F172A]">Reliability History</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5">Date / Ride</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-5 text-right">Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] text-sm">
                {userRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#FAFBFC]">
                    <td className="py-3 px-5 whitespace-nowrap">
                      <div className="font-medium text-[#0F172A] tabular-nums">{rec.date}</div>
                      <div className="text-xs text-[#64748B] font-mono">{rec.rideId}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <span
                        className={
                          rec.excusedByAppeal
                            ? 'text-[#0F766E] font-medium'
                            : rec.type === 'completed_ontime'
                              ? 'text-[#15803D]'
                              : rec.type === 'no_show' || rec.type === 'late'
                                ? 'text-[#B91C1C]'
                                : 'text-[#475569]'
                        }
                      >
                        {rec.excusedByAppeal ? 'Excused (Appeal Approved)' : TYPE_LABELS[rec.type]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] max-w-[240px]">
                      {rec.reason}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-xs font-medium whitespace-nowrap">
                      {rec.excusedByAppeal ? (
                        <span className="text-[#0F766E]">0</span>
                      ) : rec.scoreDelta > 0 ? (
                        <span className="text-[#15803D]">+{rec.scoreDelta}</span>
                      ) : rec.scoreDelta < 0 ? (
                        <span className="text-[#B91C1C]">{rec.scoreDelta}</span>
                      ) : (
                        <span className="text-[#64748B]">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Submit Appeal + Appeal Status */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <Scale className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#0F172A]">Dispute or Appeal a Record</h3>
            </div>
            {appealableRecords.length === 0 ? (
              <p className="text-xs text-[#475569]">
                All penalty records have been resolved or are currently under review.
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label htmlFor="appeal-record" className="block text-xs font-medium text-[#475569] mb-1">
                    Select Record
                  </label>
                  <select
                    id="appeal-record"
                    value={selectedRecordId || appealableRecords[0]?.id}
                    onChange={(e) => setSelectedRecordId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    {appealableRecords.map((rec) => (
                      <option key={rec.id} value={rec.id}>
                        {rec.rideId} · {TYPE_LABELS[rec.type]} ({rec.date})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="appeal-statement" className="block text-xs font-medium text-[#475569] mb-1">
                    Explanation
                  </label>
                  <textarea
                    id="appeal-statement"
                    rows={3}
                    value={statement}
                    onChange={(e) => setStatement(e.target.value)}
                    placeholder="Describe why this cancellation or delay should be excused…"
                    className="w-full p-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  />
                </div>

                <div>
                  <label htmlFor="appeal-evidence" className="block text-xs font-medium text-[#475569] mb-1">
                    Supporting Reference (optional)
                  </label>
                  <input
                    id="appeal-evidence"
                    value={evidenceNote}
                    onChange={(e) => setEvidenceNote(e.target.value)}
                    placeholder="e.g. Transit alert ID, clinic receipt ref"
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  />
                </div>

                {formError && (
                  <p role="alert" className="text-xs text-[#B91C1C]">
                    {formError}
                  </p>
                )}
                {submittedNote && (
                  <p className="text-xs text-[#15803D]">{submittedNote}</p>
                )}

                <button
                  type="submit"
                  className="w-full h-10 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#0D5F59] transition-colors"
                >
                  Submit Appeal
                </button>
              </form>
            )}
          </section>

          <section className="bg-white border border-[#E4E7EC] rounded-xl p-5">
            <h3 className="text-sm font-semibold text-[#0F172A] mb-3">Appeal Tracker</h3>
            <div className="space-y-3">
              {disputes.map((d) => (
                <div key={d.id} className="pb-3 border-b border-[#E4E7EC] last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#0F172A] tabular-nums">
                      {d.rideId} · {d.userName}
                    </span>
                    <span
                      className={
                        d.status === 'approved'
                          ? 'text-[#15803D] font-medium'
                          : d.status === 'rejected'
                            ? 'text-[#B91C1C] font-medium'
                            : 'text-[#B45309] font-medium'
                      }
                    >
                      {d.status === 'approved'
                        ? 'Approved'
                        : d.status === 'rejected'
                          ? 'Rejected'
                          : 'Pending Review'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">{d.statement}</p>
                  {d.adminNote && (
                    <p className="mt-1 text-xs text-[#0F766E]">Review note: {d.adminNote}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

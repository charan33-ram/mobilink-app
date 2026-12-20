import React, { useState } from 'react';
import { KeyRound, PhoneCall, Plus, ShieldAlert, Trash2, CheckCircle2, FileWarning } from 'lucide-react';
import type { CommuteRide, EmergencyContact, SafetyReport } from '../types/trustride';
import { verifyRideOtp } from '../utils/trustride';
import { LiveTranslatePanel } from './LiveTranslatePanel';

interface SafetyTranslateViewProps {
  rides: CommuteRide[];
  selectedRideId: string;
  preferredLanguage: string;
  onChangePreferredLang: (code: string) => void;
  onVerifyOtp: (rideId: string) => void;
  emergencyContacts: EmergencyContact[];
  onAddEmergencyContact: (contact: Omit<EmergencyContact, 'id'>) => void;
  onRemoveEmergencyContact: (id: string) => void;
  onTriggerSos: (rideId: string) => void;
  onResolveSos: () => void;
  sosActive: boolean;
  safetyReports: SafetyReport[];
  onSubmitSafetyReport: (report: {
    rideId: string;
    category: SafetyReport['category'];
    description: string;
  }) => void;
}

export const SafetyTranslateView: React.FC<SafetyTranslateViewProps> = ({
  rides,
  selectedRideId,
  preferredLanguage,
  onChangePreferredLang,
  onVerifyOtp,
  emergencyContacts,
  onAddEmergencyContact,
  onRemoveEmergencyContact,
  onTriggerSos,
  onResolveSos,
  sosActive,
  safetyReports,
  onSubmitSafetyReport,
}) => {
  const activeRide = rides.find((r) => r.id === selectedRideId) ?? rides[0];
  const [otpInput, setOtpInput] = useState('');
  const [otpStatus, setOtpStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const [contactName, setContactName] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);

  const [reportCategory, setReportCategory] = useState<SafetyReport['category']>('late_arrival');
  const [reportDesc, setReportDesc] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  const handleOtpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRide) return;
    if (verifyRideOtp(activeRide.otpCode, otpInput)) {
      setOtpStatus('success');
      onVerifyOtp(activeRide.id);
    } else {
      setOtpStatus('error');
    }
  };

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim()) {
      setContactError('Name and phone number are required.');
      return;
    }
    setContactError(null);
    onAddEmergencyContact({
      name: contactName.trim(),
      relation: contactRelation.trim() || 'Emergency Contact',
      phone: contactPhone.trim(),
      autoNotifyOnSos: true,
    });
    setContactName('');
    setContactRelation('');
    setContactPhone('');
  };

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRide || !reportDesc.trim()) return;
    onSubmitSafetyReport({
      rideId: activeRide.id,
      category: reportCategory,
      description: reportDesc.trim(),
    });
    setReportDesc('');
    setReportFeedback('Report logged and routed to authorized TrustRide support.');
  };

  return (
    <div className="space-y-6">
      {/* Live Speech-to-Speech Translation (Gemini Live API) */}
      <LiveTranslatePanel
        defaultTargetLang={preferredLanguage}
        onChangePreferredLang={onChangePreferredLang}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* OTP Ride-Start Verification */}
        <section className="xl:col-span-6 bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#0F766E]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0F172A]">OTP Ride-Start Verification</h2>
          </div>
          {activeRide ? (
            <>
              <p className="mt-1 text-xs text-[#64748B]">
                Ride {activeRide.id} · {activeRide.driverName} ({activeRide.driverPlate}). Ask the driver to confirm the 4-digit boarding OTP before departure.
              </p>
              <div className="mt-4 p-3 rounded-lg bg-[#F6F7F9] border border-[#E4E7EC] flex items-center justify-between">
                <span className="text-xs text-[#475569]">Assigned Boarding Code</span>
                <span className="text-lg font-mono font-semibold tracking-widest text-[#0F172A] tabular-nums">
                  {activeRide.otpCode}
                </span>
              </div>

              <form onSubmit={handleOtpSubmit} className="mt-4 flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[160px]">
                  <label htmlFor="otp-verify-input" className="block text-xs font-medium text-[#475569] mb-1">
                    Enter 4-digit OTP
                  </label>
                  <input
                    id="otp-verify-input"
                    inputMode="numeric"
                    maxLength={4}
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setOtpStatus('idle');
                    }}
                    placeholder="e.g. 4821"
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] font-mono tracking-widest text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  />
                </div>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#0D5F59] whitespace-nowrap"
                >
                  Verify & Start Ride
                </button>
              </form>

              {(otpStatus === 'success' || activeRide.otpVerified) && (
                <p className="mt-3 text-xs font-medium text-[#15803D] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  OTP verified — ride start securely logged.
                </p>
              )}
              {otpStatus === 'error' && (
                <p role="alert" className="mt-3 text-xs font-medium text-[#B91C1C]">
                  Incorrect OTP. Re-check the 4-digit code with your assigned driver before boarding.
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-xs text-[#64748B]">No active ride selected.</p>
          )}
        </section>

        {/* SOS Emergency Panel */}
        <section className="xl:col-span-6 bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-[#B91C1C]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#0F172A]">SOS Emergency Support</h2>
            </div>
            {sosActive && (
              <span className="text-xs font-semibold text-[#B91C1C]">SOS Alert Active</span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            Shares live vehicle plate, corridor coordinates, and ride summary with your emergency contacts and authorized support desk.
          </p>

          {sosActive ? (
            <div className="mt-4 p-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] space-y-3">
              <p className="text-sm font-semibold text-[#7F1D1D]">
                Emergency packet dispatched for {activeRide?.id ?? 'active commute'}
              </p>
              <p className="text-xs text-[#991B1B]">
                Notified {emergencyContacts.filter((c) => c.autoNotifyOnSos).length} emergency contacts with vehicle {activeRide?.driverVehicle} ({activeRide?.driverPlate}).
              </p>
              <button
                type="button"
                onClick={onResolveSos}
                className="h-9 px-4 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B]"
              >
                Mark Safe & Clear SOS
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => activeRide && onTriggerSos(activeRide.id)}
              className="mt-4 w-full h-11 rounded-lg bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <PhoneCall className="w-4 h-4" aria-hidden="true" />
              Trigger SOS Emergency Alert
            </button>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Emergency Contacts */}
        <section className="xl:col-span-6 bg-white border border-[#E4E7EC] rounded-xl p-5">
          <h3 className="text-base font-semibold text-[#0F172A] mb-3">Emergency Contacts</h3>
          <div className="divide-y divide-[#E4E7EC] mb-4">
            {emergencyContacts.map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-[#0F172A]">{c.name}</div>
                  <div className="text-xs text-[#64748B] tabular-nums">
                    {c.relation} · {c.phone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveEmergencyContact(c.id)}
                  aria-label={`Remove ${c.name}`}
                  className="p-2 rounded-lg text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddContact} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              aria-label="Contact name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Contact name"
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
            <input
              aria-label="Contact relation"
              value={contactRelation}
              onChange={(e) => setContactRelation(e.target.value)}
              placeholder="Relation"
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
            <div className="flex gap-2">
              <input
                aria-label="Contact phone"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Phone"
                className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
              <button
                type="submit"
                aria-label="Add emergency contact"
                className="h-9 px-3 rounded-lg bg-[#0F766E] text-white text-xs font-medium inline-flex items-center shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </form>
          {contactError && <p className="mt-2 text-xs text-[#B91C1C]">{contactError}</p>}
        </section>

        {/* Reporting & Complaints */}
        <section className="xl:col-span-6 bg-white border border-[#E4E7EC] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <FileWarning className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#0F172A]">Safety Reports & Complaints</h3>
          </div>
          <form onSubmit={handleReportSubmit} className="space-y-3">
            <select
              aria-label="Report category"
              value={reportCategory}
              onChange={(e) => setReportCategory(e.target.value as SafetyReport['category'])}
              className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <option value="late_arrival">Late arrival</option>
              <option value="no_show">No-show incident</option>
              <option value="unsafe_driving">Unsafe driving</option>
              <option value="route_deviation">Route deviation</option>
              <option value="billing">Refund / billing issue</option>
              <option value="other">Other concern</option>
            </select>
            <textarea
              rows={2}
              value={reportDesc}
              onChange={(e) => setReportDesc(e.target.value)}
              placeholder="Describe the incident or complaint…"
              className="w-full p-2.5 rounded-lg border border-[#CBD5E1] text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
            <div className="flex items-center justify-between gap-2">
              {reportFeedback ? (
                <span className="text-xs text-[#15803D]">{reportFeedback}</span>
              ) : (
                <span className="text-xs text-[#64748B]">Shared only with authorized support.</span>
              )}
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B]"
              >
                Submit Report
              </button>
            </div>
          </form>

          {safetyReports.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[#E4E7EC] space-y-2">
              {safetyReports.slice(0, 3).map((rep) => (
                <div key={rep.id} className="text-xs flex items-start justify-between gap-3">
                  <div>
                    <span className="font-medium text-[#0F172A] font-mono">{rep.rideId}</span>
                    <span className="text-[#64748B]"> · {rep.description}</span>
                  </div>
                  <span className="text-[#475569] capitalize shrink-0">{rep.status}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Receipt,
  ShieldCheck,
  Route,
  User,
  Plus,
  Trash2,
  X,
  Printer,
  Star,
  Phone,
  MapPin,
  CheckCircle2,
} from 'lucide-react';
import type {
  EmergencyContact,
  RideRecord,
  SavedRoute,
  TrustScoreResult,
  UserAccount,
  VehicleKind,
} from '../types/mobilink';
import { LOCATION_DIRECTORY } from '../types/mobilink';
import type { AppPortal } from '../utils/portal';
import { filterRidesForPortal } from '../utils/portal';
import { Avatar } from './Avatar';
import { AnimatedNumber, EASE_LUXURY } from './MotionPrimitives';

interface ProfileHistoryViewProps {
  portal: AppPortal;
  user: UserAccount & { riderTrust?: TrustScoreResult; captainTrust?: TrustScoreResult };
  rides: RideRecord[];
  savedRoutes: SavedRoute[];
  onUpdateProfile: (payload: {
    fullName: string;
    currentLocation: string;
    emergencyContacts: EmergencyContact[];
  }) => Promise<void>;
  onSaveRoute: (route: Omit<SavedRoute, 'id' | 'userId'>) => Promise<void>;
  onDeleteRoute: (routeId: string) => Promise<void>;
  onShowToast: (msg: string) => void;
}

export const ProfileHistoryView: React.FC<ProfileHistoryViewProps> = ({
  portal,
  user,
  rides,
  savedRoutes,
  onUpdateProfile,
  onSaveRoute,
  onDeleteRoute,
  onShowToast,
}) => {
  const isCaptain = portal === 'captain';
  const portalRides = filterRidesForPortal(rides, user.id, portal);
  const [subTab, setSubTab] = useState<'history' | 'trust' | 'routes' | 'profile'>('history');
  const [selectedReceipt, setSelectedReceipt] = useState<RideRecord | null>(null);

  // Profile editor state
  const [fullName, setFullName] = useState(user.fullName);
  const [currentLocation, setCurrentLocation] = useState(user.currentLocation);
  const [contacts, setContacts] = useState<EmergencyContact[]>(user.emergencyContacts);
  const [newContactName, setNewContactName] = useState('');
  const [newContactRelation, setNewContactRelation] = useState('Family');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // New saved route form state
  const [routeLabel, setRouteLabel] = useState('');
  const [routePickup, setRoutePickup] = useState(user.currentLocation || 'Hitech City Cyber Towers');
  const [routeDrop, setRouteDrop] = useState('Gachibowli Financial District');
  const [routeTime, setRouteTime] = useState('08:30 AM');
  const [routeRecurrence, setRouteRecurrence] = useState<'daily' | 'weekly' | 'once'>('daily');
  const [routeVehicle, setRouteVehicle] = useState<VehicleKind>('car');

  const riderTrust = user.riderTrust;
  const captainTrust = user.captainTrust;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      onShowToast('Full name is required.');
      return;
    }
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        fullName: fullName.trim(),
        currentLocation: currentLocation.trim() || 'Hitech City Cyber Towers',
        emergencyContacts: contacts,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddContact = () => {
    if (!newContactName.trim() || newContactPhone.replace(/\D/g, '').length < 8) {
      onShowToast('Enter a valid emergency contact name and phone number.');
      return;
    }
    setContacts((prev) => [
      ...prev,
      {
        id: `ec-${Date.now()}`,
        name: newContactName.trim(),
        relation: newContactRelation.trim() || 'Emergency',
        phone: newContactPhone.trim(),
      },
    ]);
    setNewContactName('');
    setNewContactPhone('');
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routeLabel.trim() || !routePickup.trim() || !routeDrop.trim()) {
      onShowToast('Route label, pickup, and drop are required.');
      return;
    }
    await onSaveRoute({
      label: routeLabel.trim(),
      pickup: routePickup.trim(),
      drop: routeDrop.trim(),
      preferredTime: routeTime.trim() || '08:30 AM',
      recurrence: routeRecurrence,
      vehicleType: routeVehicle,
      notifyOnMatch: true,
    });
    setRouteLabel('');
  };

  const renderTrustCard = (label: string, trust: TrustScoreResult | undefined, completed: number) => {
    const t = trust ?? {
      total: 85,
      completionPoints: 26,
      punctualityPoints: 17,
      feedbackPoints: 42,
      verifiedStarAverage: 4.7,
      isProvisional: false,
      tier: 'Trusted' as const,
    };

    const bars = [
      { name: 'Ride Completion', value: t.completionPoints, max: 30 },
      { name: 'Punctuality', value: t.punctualityPoints, max: 20 },
      { name: 'Verified Feedback', value: t.feedbackPoints, max: 50 },
    ];

    return (
      <div className="surface-obsidian rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-[#D4AF37] uppercase tracking-wider">{label}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <AnimatedNumber value={t.total} className="text-3xl font-mono font-bold text-[#F5F2EB]" />
              <span className="text-sm text-[#71717A] font-mono">/ 100</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
              <span className="text-[#F0CE68] font-medium">{t.tier}</span>
              <span>· {completed} completed {completed === 1 ? 'ride' : 'rides'}</span>
              {t.isProvisional && <span className="text-[#F59E0B]">· Provisional (&lt;3 rides)</span>}
            </div>
          </div>

          <div className="text-right">
            <div className="text-[11px] text-[#71717A]">Avg Verified Rating</div>
            <div className="mt-0.5 text-xl font-mono font-semibold text-[#F5F2EB] inline-flex items-center gap-1 tabular-nums">
              <Star className="w-4 h-4 text-[#D4AF37] fill-[#D4AF37]" aria-hidden="true" />
              {t.verifiedStarAverage > 0 ? t.verifiedStarAverage.toFixed(2) : 'New'}
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-[#27272E]">
          {bars.map((bar) => (
            <div key={bar.name} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#D4D4D8]">{bar.name}</span>
                <span className="font-mono text-[#F0CE68] tabular-nums">
                  {bar.value} / {bar.max}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#1F1F26] overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(1, bar.value / bar.max) }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full bg-gradient-to-r from-[#D4AF37] to-[#F0CE68] origin-left rounded-full"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-[#111115] border border-[#27272E] w-fit max-w-full">
        {(
          [
            { id: 'history', label: isCaptain ? 'Trips & Earnings' : 'Receipts & History', icon: Receipt },
            { id: 'trust', label: isCaptain ? 'Captain Trust' : 'Rider Trust', icon: ShieldCheck },
            ...(isCaptain ? [] : [{ id: 'routes' as const, label: 'Saved Routes', icon: Route }]),
            { id: 'profile', label: 'Profile & SOS', icon: User },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`relative h-9 px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                active ? (isCaptain ? 'text-[#052E16]' : 'text-[#0B0B0D]') : 'text-[#A1A1AA] hover:text-[#F5F2EB]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="historySubTabGold"
                  className={`absolute inset-0 rounded-xl ${
                    isCaptain
                      ? 'bg-gradient-to-r from-[#4ADE80] to-[#22C55E]'
                      : 'bg-gradient-to-r from-[#F0CE68] to-[#D4AF37]'
                  }`}
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" aria-hidden="true" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {subTab === 'history' && (
          <motion.section
            key="history"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="surface-obsidian rounded-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#27272E] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#F5F2EB]">
                  {isCaptain ? 'Captain Trip History & ₹ Earnings' : 'Rider Ride History & ₹ Receipts'}
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  {isCaptain
                    ? 'Click any assigned trip to view your Captain payout breakdown and printable summary.'
                    : 'Click any booked ride to view its transparent fare breakdown and printable receipt.'}
                </p>
              </div>
              <span className={`text-xs font-mono tabular-nums ${isCaptain ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`}>
                {portalRides.length}{' '}
                {isCaptain
                  ? portalRides.length === 1 ? 'trip' : 'trips'
                  : portalRides.length === 1 ? 'ride' : 'rides'}
              </span>
            </div>

            {portalRides.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#A1A1AA]">
                {isCaptain ? 'No Captain trips assigned yet.' : 'No Rider bookings recorded yet.'}
              </div>
            ) : (
              <div className="divide-y divide-[#27272E]">
                {portalRides.map((ride, idx) => (
                  <motion.button
                    key={ride.id}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.25), ease: EASE_LUXURY }}
                    whileHover={{ x: 3 }}
                    onClick={() => setSelectedReceipt(ride)}
                    className="w-full text-left p-5 hover:bg-[#16161C]/80 transition-colors flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-mono text-xs ${isCaptain ? 'text-[#4ADE80]' : 'text-[#D4AF37]'}`}>
                          {ride.id}
                        </span>
                        <span className="text-sm font-semibold text-[#F5F2EB]">
                          {ride.pickup} → {ride.drop}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#A1A1AA] tabular-nums">
                        <span className="capitalize">{ride.rideType} ({ride.vehicleType})</span>
                        <span>{ride.distanceKm} km</span>
                        <span>{isCaptain ? `Rider: ${ride.riderName}` : (ride.captainName || 'Assigning')}</span>
                        <span>{ride.status.replace(/_/g, ' ')}</span>
                        {ride.reassignmentCount > 0 && (
                          <span className="text-[#F59E0B]">Reassigned ×{ride.reassignmentCount}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <div className={`text-lg font-mono font-semibold tabular-nums ${isCaptain ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`}>
                          ₹{isCaptain ? ride.fareBreakdown.captainEarnings : ride.fareBreakdown.totalFare}
                        </div>
                        <div className={`text-[11px] capitalize ${
                          ride.paymentStatus === 'paid'
                            ? 'text-[#22C55E]'
                            : ride.paymentStatus === 'refunded'
                              ? 'text-[#F59E0B]'
                              : 'text-[#A1A1AA]'
                        }`}>
                          {isCaptain ? `Payout · ${ride.paymentStatus}` : ride.paymentStatus}
                        </div>
                      </div>
                      <span className="h-8 px-3 rounded-lg btn-obsidian-gloss text-xs inline-flex items-center">
                        {isCaptain ? 'Details' : 'Receipt'}
                      </span>
                    </div>
                  </motion.button>
                ))}
              </div>
            )}
          </motion.section>
        )}

        {subTab === 'trust' && (
          <motion.div
            key="trust"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="max-w-2xl"
          >
            {isCaptain
              ? renderTrustCard('Captain Trust Score', captainTrust, user.captainStats.completedRides)
              : renderTrustCard('Rider Trust Score', riderTrust, user.riderStats.completedRides)}
          </motion.div>
        )}

        {subTab === 'routes' && !isCaptain && (
          <motion.div
            key="routes"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            <form onSubmit={handleCreateRoute} className="lg:col-span-5 surface-obsidian rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-[#F5F2EB]">Add Custom Commute</h2>
              <div>
                <label htmlFor="rt-label" className="block text-xs text-[#A1A1AA] mb-1">Route Label</label>
                <input
                  id="rt-label"
                  value={routeLabel}
                  onChange={(e) => setRouteLabel(e.target.value)}
                  placeholder="e.g. Morning Office Shuttle"
                  className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="rt-pickup" className="block text-xs text-[#A1A1AA] mb-1">Pickup</label>
                <input
                  id="rt-pickup"
                  list="ph-locs"
                  value={routePickup}
                  onChange={(e) => setRoutePickup(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB]"
                />
              </div>
              <div>
                <label htmlFor="rt-drop" className="block text-xs text-[#A1A1AA] mb-1">Drop</label>
                <input
                  id="rt-drop"
                  list="ph-locs"
                  value={routeDrop}
                  onChange={(e) => setRouteDrop(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB]"
                />
                <datalist id="ph-locs">
                  {LOCATION_DIRECTORY.map((l) => (
                    <option key={l.name} value={l.name} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="rt-time" className="block text-xs text-[#A1A1AA] mb-1">Time</label>
                  <input
                    id="rt-time"
                    value={routeTime}
                    onChange={(e) => setRouteTime(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                  />
                </div>
                <div>
                  <label htmlFor="rt-rec" className="block text-xs text-[#A1A1AA] mb-1">Schedule</label>
                  <select
                    id="rt-rec"
                    value={routeRecurrence}
                    onChange={(e) => setRouteRecurrence(e.target.value as 'daily' | 'weekly' | 'once')}
                    className="w-full h-10 px-2 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="once">Once</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="rt-veh" className="block text-xs text-[#A1A1AA] mb-1">Vehicle</label>
                  <select
                    id="rt-veh"
                    value={routeVehicle}
                    onChange={(e) => setRouteVehicle(e.target.value as VehicleKind)}
                    className="w-full h-10 px-2 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                  >
                    <option value="car">Car</option>
                    <option value="bike">Bike</option>
                  </select>
                </div>
              </div>
              <button type="submit" className="w-full h-10 rounded-xl btn-gold-gloss text-xs inline-flex items-center justify-center gap-1.5">
                <Plus className="w-4 h-4" aria-hidden="true" />
                Save Custom Route
              </button>
            </form>

            <section className="lg:col-span-7 surface-obsidian rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#27272E]">
                <h2 className="text-base font-semibold text-[#F5F2EB]">Your Saved Routes ({savedRoutes.length})</h2>
              </div>
              <div className="divide-y divide-[#27272E]">
                {savedRoutes.map((rt) => (
                  <div key={rt.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#F0CE68]">{rt.label}</div>
                      <div className="text-xs text-[#F5F2EB] mt-0.5">{rt.pickup} → {rt.drop}</div>
                      <div className="text-xs text-[#A1A1AA] mt-0.5 capitalize">
                        {rt.recurrence} · {rt.preferredTime} · {rt.vehicleType}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteRoute(rt.id)}
                      aria-label={`Delete ${rt.label}`}
                      className="h-9 w-9 rounded-xl btn-obsidian-gloss inline-flex items-center justify-center text-[#FCA5A5] shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {savedRoutes.length === 0 && (
                  <div className="p-8 text-center text-sm text-[#A1A1AA]">No saved routes yet.</div>
                )}
              </div>
            </section>
          </motion.div>
        )}

        {subTab === 'profile' && (
          <motion.form
            key="profile"
            onSubmit={handleSaveProfile}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="surface-obsidian rounded-2xl p-5 sm:p-6 space-y-6"
          >
            <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-[#27272E]">
              <Avatar src={user.avatarUrl} name={user.fullName} size="lg" />
              <div>
                <h2 className="text-lg font-semibold text-[#F5F2EB]">{user.fullName}</h2>
                <p className="text-xs text-[#A1A1AA] font-mono inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  {user.phone} · Verified
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-name" className="block text-xs text-[#A1A1AA] mb-1">Full Name</label>
                <input
                  id="prof-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB]"
                />
              </div>
              <div>
                <label htmlFor="prof-loc" className="block text-xs text-[#A1A1AA] mb-1">
                  {isCaptain ? 'Base Operating Zone' : 'Default Pickup Location'}
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[#71717A] absolute left-3 top-3.5" aria-hidden="true" />
                  <input
                    id="prof-loc"
                    list="ph-prof-locs"
                    value={currentLocation}
                    onChange={(e) => setCurrentLocation(e.target.value)}
                    className="w-full h-11 pl-9 pr-3.5 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB]"
                  />
                  <datalist id="ph-prof-locs">
                    {LOCATION_DIRECTORY.map((l) => (
                      <option key={l.name} value={l.name} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#27272E] space-y-3">
              <h3 className="text-sm font-semibold text-[#F5F2EB]">Emergency Contacts (SOS Alerts)</h3>
              <div className="space-y-2">
                {contacts.map((ec) => (
                  <div key={ec.id} className="p-3 rounded-xl bg-[#0B0B0E] border border-[#27272E] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-[#F5F2EB]">
                        {ec.name} <span className="text-xs text-[#A1A1AA]">· {ec.relation}</span>
                      </div>
                      <div className="text-xs font-mono text-[#F0CE68] tabular-nums">{ec.phone}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setContacts((prev) => prev.filter((item) => item.id !== ec.id))}
                      aria-label={`Remove ${ec.name}`}
                      className="h-8 w-8 rounded-lg btn-obsidian-gloss inline-flex items-center justify-center text-[#FCA5A5]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
                <input
                  value={newContactName}
                  onChange={(e) => setNewContactName(e.target.value)}
                  placeholder="Contact name"
                  className="sm:col-span-4 h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                />
                <input
                  value={newContactRelation}
                  onChange={(e) => setNewContactRelation(e.target.value)}
                  placeholder="Relation"
                  className="sm:col-span-3 h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs text-[#F5F2EB]"
                />
                <input
                  value={newContactPhone}
                  onChange={(e) => setNewContactPhone(e.target.value)}
                  placeholder="+91 98480 11223"
                  className="sm:col-span-3 h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-xs font-mono text-[#F5F2EB]"
                />
                <button
                  type="button"
                  onClick={handleAddContact}
                  className="sm:col-span-2 h-10 px-3 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="h-11 px-6 rounded-xl btn-gold-gloss text-xs inline-flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                {savingProfile ? 'Saving…' : 'Save Profile Changes'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Receipt Modal */}
      <AnimatePresence>
        {selectedReceipt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedReceipt(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md surface-obsidian rounded-2xl p-6 space-y-4 border-[#5C4918]"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#27272E]">
                <div>
                  <div className="font-display text-sm font-bold gold-gradient-text">MOBILINK RECEIPT</div>
                  <div className="font-mono text-xs text-[#A1A1AA] mt-0.5">{selectedReceipt.id}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  aria-label="Close receipt"
                  className="h-8 w-8 rounded-lg btn-obsidian-gloss inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="text-[#F5F2EB] font-medium">
                  {selectedReceipt.pickup} → {selectedReceipt.drop}
                </div>
                <div className="text-[#A1A1AA]">
                  Captain: {selectedReceipt.captainName || '—'} · {selectedReceipt.captainPlate || ''}
                </div>
                <div className="text-[#A1A1AA] capitalize">
                  {selectedReceipt.distanceKm} km · {selectedReceipt.durationMinutes} min · {selectedReceipt.rideType}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[#27272E] text-xs tabular-nums">
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Distance charge (first 10 km ₹{selectedReceipt.fareBreakdown.baseFirst10KmRate}/km, beyond ₹{selectedReceipt.fareBreakdown.beyond10KmRate}/km)</span>
                  <span className="font-mono text-[#F5F2EB]">₹{selectedReceipt.fareBreakdown.distanceCharge}</span>
                </div>
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Vehicle multiplier</span>
                  <span className="font-mono text-[#F5F2EB]">{selectedReceipt.fareBreakdown.vehicleMultiplier}×</span>
                </div>
                {selectedReceipt.fareBreakdown.sharedDiscountPct > 0 && (
                  <div className="flex justify-between text-[#22C55E]">
                    <span>Shared ride savings</span>
                    <span className="font-mono">-{selectedReceipt.fareBreakdown.sharedDiscountPct}%</span>
                  </div>
                )}
                {selectedReceipt.fareBreakdown.surgeMultiplier > 1 && (
                  <div className="flex justify-between text-[#F59E0B]">
                    <span>Surge ({selectedReceipt.fareBreakdown.surgeReasons.join(', ')})</span>
                    <span className="font-mono">{selectedReceipt.fareBreakdown.surgeMultiplier}×</span>
                  </div>
                )}
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Platform fee</span>
                  <span className="font-mono text-[#F5F2EB]">₹{selectedReceipt.fareBreakdown.platformFee}</span>
                </div>
                <div className="flex justify-between text-[#A1A1AA]">
                  <span>Captain earnings</span>
                  <span className="font-mono text-[#22C55E]">₹{selectedReceipt.fareBreakdown.captainEarnings}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#27272E] text-base font-semibold">
                  <span className="text-[#F5F2EB]">{isCaptain ? 'Your Payout' : 'Total Fare'}</span>
                  <span className={`font-mono ${isCaptain ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`}>
                    ₹{isCaptain ? selectedReceipt.fareBreakdown.captainEarnings : selectedReceipt.fareBreakdown.totalFare}
                  </span>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 h-10 rounded-xl btn-obsidian-gloss text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  Print Receipt
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="flex-1 h-10 rounded-xl btn-gold-gloss text-xs"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

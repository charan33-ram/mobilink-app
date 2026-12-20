import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MapPin,
  Bell,
  Phone,
  ShieldCheck,
  CarFront,
  Compass,
  ArrowRight,
  Upload,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import type { MobilinkMode, UserAccount } from '../types/mobilink';
import { LOCATION_DIRECTORY } from '../types/mobilink';
import type { AppPortal } from '../utils/portal';
import { apiRequest, setAuthToken } from '../utils/api';
import { Avatar } from './Avatar';
import { AmbientBackdrop, AnimatedNumber } from './MotionPrimitives';

interface AuthScreenProps {
  selectedPortal: AppPortal;
  onAuthenticated: (user: UserAccount, mode: MobilinkMode) => void;
  onBackToPortals: () => void;
}

const PRESET_AVATARS = [
  '/src/assets/images/avatar_passenger_maya_1797675989649.jpg',
  '/src/assets/images/avatar_driver_arjun_1797675989553.jpg',
  '/src/assets/images/avatar_driver_carlos_1797675991240.jpg',
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  selectedPortal,
  onAuthenticated,
  onBackToPortals,
}) => {
  const isCaptain = selectedPortal === 'captain';
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [fullName, setFullName] = useState('Ananya Rao');
  const [phone, setPhone] = useState('+91 98765 43210');
  const [avatarUrl, setAvatarUrl] = useState(PRESET_AVATARS[0]);
  const [currentLocation, setCurrentLocation] = useState('');
  const [locationPermission, setLocationPermission] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(false);
  const [emergencyName, setEmergencyName] = useState('Vikram Rao');
  const [emergencyPhone, setEmergencyPhone] = useState('+91 98480 11223');

  const [otpInput, setOtpInput] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleRequestGps = () => {
    if (!navigator.geolocation) {
      setLocationPermission(false);
      setGpsStatus('GPS is not supported in this browser — enter your pickup area manually.');
      return;
    }
    setGpsStatus('Requesting location permission…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationPermission(true);
        const label = `My GPS (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)})`;
        setCurrentLocation(label);
        setGpsStatus(`Live GPS captured (±${Math.round(pos.coords.accuracy || 0)} m).`);
      },
      (err) => {
        setLocationPermission(false);
        setGpsStatus(
          err.code === 1
            ? 'GPS permission denied — you can allow it later or type your pickup area.'
            : 'Could not read GPS right now — type your pickup area manually.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleRequestNotification = async () => {
    if (!('Notification' in window)) {
      setNotificationPermission(true);
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result === 'granted');
    } catch {
      setNotificationPermission(true);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || phone.replace(/\D/g, '').length < 8) {
      setError('Please enter your full name and a valid mobile number.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ devOtp: string }>('/api/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          avatarUrl,
          currentLocation: currentLocation.trim(),
          locationPermission,
          notificationPermission,
          emergencyName: emergencyName.trim(),
          emergencyPhone: emergencyPhone.trim(),
        }),
      });
      setDevOtpHint(res.devOtp);
      setOtpInput(res.devOtp);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const completePortalLogin = async (signedInUser: UserAccount) => {
    try {
      const switched = await apiRequest<{ user: UserAccount }>('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ mode: selectedPortal }),
      });
      onAuthenticated(switched.user, selectedPortal);
    } catch {
      onAuthenticated(signedInUser, selectedPortal);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpInput.trim().length !== 6) {
      setError('Enter the 6-digit OTP code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), otp: otpInput.trim() }),
      });
      setAuthToken(res.token);
      await completePortalLogin(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/demo', {
        method: 'POST',
      });
      setAuthToken(res.token);
      await completePortalLogin(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F5F2EB] relative overflow-x-clip flex items-center justify-center px-4 py-10">
      {/* Ambient drifting gold radial lighting */}
      <AmbientBackdrop />

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Editorial Brand Hero */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 space-y-5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="font-display text-2xl font-extrabold tracking-tight gold-gradient-text">
              MOBILINK
            </div>
            <span
              className={`font-mono text-[11px] font-bold tracking-widest uppercase px-2 py-0.5 rounded-md border ${
                isCaptain
                  ? 'bg-[#052E16]/80 border-[#22C55E]/60 text-[#4ADE80]'
                  : 'bg-[#1D1708]/80 border-[#D4AF37]/60 text-[#F0CE68]'
              }`}
            >
              {isCaptain ? 'CAPTAIN' : 'RIDER'}
            </span>
          </div>
          <h1 className="text-4xl lg:text-[46px] font-bold leading-[1.08] tracking-tight text-[#F5F2EB] headline-balance">
            {isCaptain
              ? 'Drive safely, accept matched rides & grow ₹ earnings.'
              : 'Smart bike & car pooling built on verified trust.'}
          </h1>
          <p className="text-sm lg:text-base text-[#A1A1AA] leading-relaxed max-w-md">
            {isCaptain
              ? 'Dedicated Captain workspace for online/offline dispatch, live GPS broadcasting, pickup PIN verification, and transparent payouts.'
              : 'Dedicated Rider workspace with live GPS pickup, movable map drop pins, trust-ranked captains, and transparent ₹ receipts.'}
          </p>

          <div className="pt-2 grid grid-cols-3 gap-4 border-t border-[#27272E] max-w-md">
            <div>
              <div className={`text-xl font-semibold font-mono tabular-nums ${isCaptain ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`}>
                <AnimatedNumber value={100} duration={0.9} />
              </div>
              <div className="text-xs text-[#A1A1AA]">{isCaptain ? 'Captain Trust' : 'Point Trust Score'}</div>
            </div>
            <div>
              <div className={`text-xl font-semibold font-mono tabular-nums ${isCaptain ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`}>
                {isCaptain ? '88%' : <AnimatedNumber value={10} prefix="₹" duration={0.8} />}
              </div>
              <div className="text-xs text-[#A1A1AA]">{isCaptain ? 'Captain Payout' : 'Base / first 10 km'}</div>
            </div>
            <div>
              <div className={`text-xl font-semibold font-mono tabular-nums ${isCaptain ? 'text-[#4ADE80]' : 'text-[#F0CE68]'}`}>
                {isCaptain ? 'PIN' : 'Auto'}
              </div>
              <div className="text-xs text-[#A1A1AA]">{isCaptain ? 'Safe Ride Start' : 'Captain Reassign'}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToPortals}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F5F2EB] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Switch to {isCaptain ? 'Rider' : 'Captain'} App
          </button>
        </motion.div>

        {/* Right Interactive Auth Panel */}
        <div className="lg:col-span-7">
          <AnimatePresence mode="wait">
            {step === 'details' && (
              <motion.form
                key="details"
                onSubmit={handleSendOtp}
                initial={{ opacity: 0, x: 22 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -22 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="surface-obsidian rounded-2xl p-6 sm:p-8 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-[#F5F2EB] flex items-center gap-2">
                      {isCaptain ? <CarFront className="w-5 h-5 text-[#4ADE80]" aria-hidden="true" /> : <Compass className="w-5 h-5 text-[#F0CE68]" aria-hidden="true" />}
                      {isCaptain ? 'Captain Sign In' : 'Rider Sign In'}
                    </h2>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      Verify your mobile number via OTP to open {isCaptain ? 'MOBILINK Captain' : 'MOBILINK Rider'}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleQuickDemo}
                    disabled={busy}
                    className={`h-9 px-3.5 rounded-xl btn-obsidian-gloss text-xs font-medium whitespace-nowrap ${
                      isCaptain ? 'text-[#4ADE80]' : 'text-[#F0CE68]'
                    }`}
                  >
                    Instant Demo Entry
                  </button>
                </div>

                {/* Profile Photo Picker */}
                <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-[#27272E]">
                  <Avatar src={avatarUrl} name={fullName || 'User'} size="lg" />
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#F5F2EB]">Profile Photograph</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {PRESET_AVATARS.map((url, i) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setAvatarUrl(url)}
                          aria-label={`Select portrait ${i + 1}`}
                          className={`rounded-full p-0.5 transition-all ${
                            avatarUrl === url ? 'ring-2 ring-[#D4AF37]' : 'opacity-65 hover:opacity-100'
                          }`}
                        >
                          <img src={url} alt="" className="w-8 h-8 rounded-full object-cover object-top" />
                        </button>
                      ))}
                      <label className="h-8 px-3 rounded-lg btn-obsidian-gloss text-xs inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                        Upload
                        <input type="file" accept="image/*" onChange={handlePhotoUpload} className="sr-only" />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-[#A1A1AA] mb-1">
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-phone" className="block text-xs font-medium text-[#A1A1AA] mb-1">
                      Mobile Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#71717A] absolute left-3 top-3.5" aria-hidden="true" />
                      <input
                        id="auth-phone"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full h-11 pl-9 pr-3.5 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm font-mono tabular-nums text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-location" className="block text-xs font-medium text-[#A1A1AA] mb-1">
                    Current Location (manual entry supported)
                  </label>
                  <input
                    id="auth-location"
                    list="mobilink-locations"
                    value={currentLocation}
                    onChange={(e) => setCurrentLocation(e.target.value)}
                    placeholder="Search neighborhood or landmark"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
                  />
                  <datalist id="mobilink-locations">
                    {LOCATION_DIRECTORY.map((loc) => (
                      <option key={loc.name} value={loc.name} />
                    ))}
                  </datalist>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleRequestGps}
                    className={`h-10 px-3.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors border ${
                      locationPermission
                        ? 'bg-[#122618] border-[#22C55E]/50 text-[#86EFAC]'
                        : 'btn-obsidian-gloss text-[#F5F2EB]'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    {locationPermission ? 'GPS Location Enabled' : 'Enable GPS Location'}
                  </button>

                  <button
                    type="button"
                    onClick={handleRequestNotification}
                    className={`h-10 px-3.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors border ${
                      notificationPermission
                        ? 'bg-[#122618] border-[#22C55E]/50 text-[#86EFAC]'
                        : 'btn-obsidian-gloss text-[#F5F2EB]'
                    }`}
                  >
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    {notificationPermission ? 'Notifications Enabled' : 'Enable Notifications'}
                  </button>
                </div>
                {gpsStatus && <p className="text-xs text-[#A1A1AA]">{gpsStatus}</p>}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#27272E]">
                  <div>
                    <label htmlFor="auth-ec-name" className="block text-xs font-medium text-[#A1A1AA] mb-1">
                      Emergency Contact Name
                    </label>
                    <input
                      id="auth-ec-name"
                      value={emergencyName}
                      onChange={(e) => setEmergencyName(e.target.value)}
                      placeholder="Family or friend"
                      className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-ec-phone" className="block text-xs font-medium text-[#A1A1AA] mb-1">
                      Emergency Phone
                    </label>
                    <input
                      id="auth-ec-phone"
                      value={emergencyPhone}
                      onChange={(e) => setEmergencyPhone(e.target.value)}
                      placeholder="+91 98480 11223"
                      className="w-full h-10 px-3 rounded-xl bg-[#09090B] border border-[#2C2C35] text-sm font-mono tabular-nums text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
                    />
                  </div>
                </div>

                {error && (
                  <p role="alert" className="text-xs text-[#FCA5A5] bg-[#2A1111] border border-[#7F1D1D] rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-12 rounded-xl btn-gold-gloss btn-sheen-loop animate-gold-breathe text-sm inline-flex items-center justify-center gap-2"
                >
                  {busy ? 'Sending OTP…' : 'Send OTP & Continue'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </motion.form>
            )}

            {step === 'otp' && (
              <motion.form
                key="otp"
                onSubmit={handleVerifyOtp}
                initial={{ opacity: 0, x: 22 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -22 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="surface-obsidian rounded-2xl p-6 sm:p-8 space-y-5"
              >
                <div className="flex items-center gap-2 text-[#D4AF37]">
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  <h2 className="text-xl font-semibold text-[#F5F2EB]">Verify Mobile OTP</h2>
                </div>
                <p className="text-sm text-[#A1A1AA]">
                  Enter the 6-digit verification code sent to <span className="text-[#F5F2EB] font-mono">{phone}</span>.
                </p>

                {devOtpHint && (
                  <div className="p-3.5 rounded-xl bg-[#1C1709] border border-[#5C4918] text-xs text-[#F0CE68] flex items-center justify-between">
                    <span>Development-mode OTP</span>
                    <span className="font-mono text-base font-bold tracking-widest tabular-nums">{devOtpHint}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="otp-code" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    6-Digit OTP Code
                  </label>
                  <input
                    id="otp-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full h-14 px-4 rounded-xl bg-[#09090B] border border-[#5C4918] text-center text-2xl font-mono font-semibold tracking-[0.45em] text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-xs text-[#FCA5A5] bg-[#2A1111] border border-[#7F1D1D] rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('details')}
                    className="h-12 px-5 rounded-xl btn-obsidian-gloss text-sm"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className={`flex-1 h-12 rounded-xl text-sm inline-flex items-center justify-center gap-2 font-bold ${
                      isCaptain
                        ? 'bg-gradient-to-r from-[#22C55E] to-[#16A34A] hover:from-[#4ADE80] hover:to-[#22C55E] text-[#052E16]'
                        : 'btn-gold-gloss'
                    }`}
                  >
                    {busy ? 'Verifying…' : `Open ${isCaptain ? 'Captain' : 'Rider'} App`}
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </motion.form>
            )}

          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CarFront, Compass, LogOut, ShieldCheck } from 'lucide-react';
import type { UserAccount } from '../types/mobilink';
import type { AppPortal } from '../utils/portal';
import { Avatar } from './Avatar';
import { AmbientBackdrop, EASE_LUXURY } from './MotionPrimitives';

interface PortalChooserProps {
  user?: UserAccount | null;
  onSelectPortal: (portal: AppPortal) => void;
  onSignOut?: () => void;
}

export const PortalChooser: React.FC<PortalChooserProps> = ({
  user,
  onSelectPortal,
  onSignOut,
}) => {
  return (
    <div className="min-h-screen bg-[#09090B] text-[#F5F2EB] relative overflow-x-clip flex items-center justify-center px-4 py-10">
      <AmbientBackdrop />

      <div className="relative z-10 w-full max-w-4xl space-y-8">
        {/* Top brand bar */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_LUXURY }}
          className="text-center space-y-3"
        >
          <div className="font-display text-3xl font-extrabold tracking-tight gold-gradient-text">
            MOBILINK
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F2EB] headline-balance">
            Choose your dedicated workspace
          </h1>
          <p className="text-sm text-[#A1A1AA] max-w-xl mx-auto">
            Rider and Captain run as separate apps with focused tools, separate trip histories, and independent trust dashboards.
          </p>
          {user && (
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <div className="inline-flex items-center gap-2.5 rounded-full bg-[#141419] border border-[#2C2C35] pl-1.5 pr-3.5 py-1">
                <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
                <span className="text-xs font-medium text-[#F5F2EB]">{user.fullName}</span>
                <span className="text-[11px] text-[#71717A] font-mono">{user.phone}</span>
              </div>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="h-9 px-3.5 rounded-full btn-obsidian-gloss text-xs text-[#A1A1AA] hover:text-[#F5F2EB] inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              )}
            </div>
          )}
        </motion.div>

        {/* Two Completely Separate App Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* RIDER APP */}
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.48, delay: 0.06, ease: EASE_LUXURY }}
            whileHover={{ y: -5, transition: { duration: 0.22 } }}
            whileTap={{ scale: 0.985 }}
            onClick={() => onSelectPortal('rider')}
            className="text-left surface-obsidian rounded-3xl p-7 sm:p-8 border border-[#5C4918] hover:border-[#F0CE68] hover:shadow-[0_20px_50px_rgba(212,175,55,0.16)] transition-all flex flex-col justify-between gap-6 group shadow-2xl"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#F0CE68] to-[#D4AF37] text-[#09090B] flex items-center justify-center shadow-lg animate-float-gentle">
                  <Compass className="w-6 h-6" aria-hidden="true" />
                </div>
                <span className="font-mono text-[11px] font-semibold tracking-widest uppercase text-[#F0CE68]">
                  RIDER APP
                </span>
              </div>

              <div>
                <h2 className="text-2xl font-bold text-[#F5F2EB]">MOBILINK Rider</h2>
                <p className="text-sm text-[#A1A1AA] mt-2 leading-relaxed">
                  Book bike, car, or shared rides with automatic live GPS pickup, movable pickup &amp; drop pins on Google Maps, and live captain tracking.
                </p>
              </div>

              <ul className="space-y-2 text-xs text-[#D4D4D8] pt-1 border-t border-[#27272E]">
                {[
                  'Live GPS pickup & draggable map pins',
                  'Compare verified Captain trust scores & ₹ fares',
                  'Rider-only trip receipts, pickup OTP & saved routes',
                ].map((item, idx) => (
                  <motion.li
                    key={item}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.18 + idx * 0.06, duration: 0.32, ease: EASE_LUXURY }}
                  >
                    {item}
                  </motion.li>
                ))}
              </ul>
            </div>

            <div className="w-full h-12 rounded-2xl btn-gold-gloss btn-sheen-loop text-sm font-bold inline-flex items-center justify-center gap-2">
              Open Rider App
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
            </div>
          </motion.button>

          {/* CAPTAIN APP */}
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.48, delay: 0.14, ease: EASE_LUXURY }}
            whileHover={{ y: -5, transition: { duration: 0.22 } }}
            whileTap={{ scale: 0.985 }}
            onClick={() => onSelectPortal('captain')}
            className="text-left surface-obsidian rounded-3xl p-7 sm:p-8 border border-[#14532D] hover:border-[#22C55E] hover:shadow-[0_20px_50px_rgba(34,197,94,0.16)] transition-all flex flex-col justify-between gap-6 group shadow-2xl"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div
                  className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4ADE80] to-[#16A34A] text-[#052E16] flex items-center justify-center shadow-lg animate-float-gentle"
                  style={{ animationDelay: '0.6s' }}
                >
                  <CarFront className="w-6 h-6" aria-hidden="true" />
                </div>
                <span className="font-mono text-[11px] font-semibold tracking-widest uppercase text-[#4ADE80]">
                  CAPTAIN APP
                </span>
              </div>

              <div>
                <h2 className="text-2xl font-bold text-[#F5F2EB]">MOBILINK Captain</h2>
                <p className="text-sm text-[#A1A1AA] mt-2 leading-relaxed">
                  Drive and earn on your own schedule. Go online, accept matched requests, verify rider pickup PINs, and manage vehicle documents.
                </p>
              </div>

              <ul className="space-y-2 text-xs text-[#D4D4D8] pt-1 border-t border-[#27272E]">
                {[
                  'Online/Offline dispatch queue & driver GPS sharing',
                  'Pickup PIN verification & route-change proposals',
                  'Captain-only ₹ earnings, payouts & trust score',
                ].map((item, idx) => (
                  <motion.li
                    key={item}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.24 + idx * 0.06, duration: 0.32, ease: EASE_LUXURY }}
                  >
                    {item}
                  </motion.li>
                ))}
              </ul>
            </div>

            <div className="relative overflow-hidden w-full h-12 rounded-2xl bg-gradient-to-r from-[#22C55E] to-[#16A34A] hover:from-[#4ADE80] hover:to-[#22C55E] text-[#052E16] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg transition-colors">
              Open Captain App
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
            </div>
          </motion.button>
        </div>

        <div className="text-center text-xs text-[#71717A] inline-flex items-center justify-center gap-1.5 w-full">
          <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
          Open <span className="font-mono text-[#A1A1AA]">?portal=rider</span> and <span className="font-mono text-[#A1A1AA]">?portal=captain</span> in separate tabs to run both side by side.
        </div>
      </div>
    </div>
  );
};

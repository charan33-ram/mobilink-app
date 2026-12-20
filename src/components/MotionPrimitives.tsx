import React, { useEffect, useState } from 'react';
import { motion, animate } from 'framer-motion';

export const EASE_LUXURY = [0.16, 1, 0.3, 1] as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.9,
};

export const SPRING_SOFT = {
  type: 'spring' as const,
  stiffness: 280,
  damping: 28,
};

export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.04,
    },
  },
};

export const STAGGER_ITEM = {
  hidden: { opacity: 0, y: 14, scale: 0.985 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.38, ease: EASE_LUXURY },
  },
};

interface AnimatedNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  duration?: number;
  className?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  duration = 0.65,
  className = '',
}) => {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const controls = animate(display, value, {
      duration,
      ease: EASE_LUXURY,
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString();

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

const MOTES = [
  { left: '12%', top: '78%', size: 3, dur: '9s', delay: '0s' },
  { left: '28%', top: '62%', size: 2.5, dur: '11s', delay: '2s' },
  { left: '46%', top: '84%', size: 3.5, dur: '10s', delay: '1.2s' },
  { left: '68%', top: '72%', size: 2.5, dur: '12s', delay: '3.4s' },
  { left: '84%', top: '86%', size: 3, dur: '9.5s', delay: '0.6s' },
  { left: '91%', top: '48%', size: 2, dur: '13s', delay: '4.1s' },
  { left: '19%', top: '38%', size: 2, dur: '11.5s', delay: '2.8s' },
  { left: '74%', top: '34%', size: 2.5, dur: '10.5s', delay: '1.9s' },
];

export const AmbientBackdrop: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
    <div
      className="absolute -top-28 -left-24 w-[520px] h-[520px] rounded-full animate-ambient-drift"
      style={{
        background: 'radial-gradient(circle, rgba(212,175,55,0.16) 0%, rgba(212,175,55,0) 68%)',
      }}
    />
    <div
      className="absolute -bottom-32 -right-24 w-[560px] h-[560px] rounded-full animate-ambient-drift-reverse"
      style={{
        background: 'radial-gradient(circle, rgba(240,206,104,0.13) 0%, rgba(240,206,104,0) 68%)',
      }}
    />
    {MOTES.map((m, idx) => (
      <span
        key={idx}
        className="absolute rounded-full bg-[#F0CE68] animate-mote-rise"
        style={{
          left: m.left,
          top: m.top,
          width: `${m.size}px`,
          height: `${m.size}px`,
          boxShadow: '0 0 8px rgba(240,206,104,0.7)',
          ['--mote-dur' as string]: m.dur,
          ['--mote-delay' as string]: m.delay,
        }}
      />
    ))}
  </div>
);

interface MotionCardProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

export const MotionCard: React.FC<MotionCardProps> = ({
  children,
  delay = 0,
  className = '',
}) => (
  <motion.div
    initial={{ opacity: 0, y: 14 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.42, delay, ease: EASE_LUXURY }}
    className={className}
  >
    {children}
  </motion.div>
);

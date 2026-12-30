import React from 'react';
import {motion} from 'framer-motion';
import type {SplashPhase} from './RopeCurtainIntro';

interface IntroProps {
  phase: SplashPhase;
  reduced: boolean;
}

const TICKS = Array.from({length: 24}, (_, i) => i * 15);

/**
 * Cinema Film Projector & Iris Aperture intro: viewfinder framing brackets,
 * rotating lens ring with calibration ticks, warm amber flare, and smooth
 * circular iris expansion revealing the loaded homepage.
 */
export const CinemaShutterIntro: React.FC<IntroProps> = ({phase, reduced}) => {
  const isAction = phase === 'action' || phase === 'tension' || phase === 'pull';
  const isTension = phase === 'tension';
  const isPulling = phase === 'pull';

  return (
    <motion.div
      initial={{
        clipPath: 'inset(0% 0% 0% 0%)',
        opacity: 1,
      }}
      animate={
        isPulling
          ? {opacity: 0, scale: 1.06}
          : {opacity: 1, scale: 1}
      }
      transition={{duration: isPulling ? 0.9 : 0.2, delay: isPulling ? 0.35 : 0, ease: [0.22, 1, 0.36, 1]}}
      className="fixed inset-0 z-20 will-change-transform"
    >
      {/* Solid full-viewport backdrop behind the lens before iris opens */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[#0B0C10]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 50%, rgba(255,95,31,0.16) 0%, rgba(19,21,27,0.52) 28%, rgba(11,12,16,1) 62%)',
          display: isPulling ? 'none' : 'block',
        }}
      />

      {/* Real hollow circular mask opening cleanly outward during pull */}
      {isPulling && (
        <motion.div
          aria-hidden="true"
          initial={{scale: 0.14}}
          animate={{scale: 14}}
          transition={{duration: 1.18, ease: [0.68, 0, 0.16, 1]}}
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-44 w-44 rounded-full will-change-transform"
          style={{
            boxShadow: '0 0 0 200vmax #0B0C10',
            border: '2px solid rgba(255,95,31,0.75)',
          }}
        />
      )}

      {/* Cinema viewfinder corner brackets */}
      <motion.div
        aria-hidden="true"
        initial={{scale: 1.18, opacity: 0}}
        animate={
          isPulling
            ? {scale: 1.35, opacity: 0}
            : isTension
              ? {scale: 0.96, opacity: 0.95}
              : {scale: 1, opacity: 0.65}
        }
        transition={{duration: 0.65, ease: [0.16, 1, 0.3, 1]}}
        className="pointer-events-none absolute inset-6 sm:inset-12 z-30 will-change-transform"
      >
        <span className="absolute left-0 top-0 h-7 w-7 sm:h-10 sm:w-10 border-l-2 border-t-2 border-white/35 rounded-tl-md" />
        <span className="absolute right-0 top-0 h-7 w-7 sm:h-10 sm:w-10 border-r-2 border-t-2 border-white/35 rounded-tr-md" />
        <span className="absolute left-0 bottom-0 h-7 w-7 sm:h-10 sm:w-10 border-l-2 border-b-2 border-white/35 rounded-bl-md" />
        <span className="absolute right-0 bottom-0 h-7 w-7 sm:h-10 sm:w-10 border-r-2 border-b-2 border-white/35 rounded-br-md" />
      </motion.div>

      {/* Subtle rotating lens calibration iris ring */}
      <motion.div
        aria-hidden="true"
        initial={{scale: 1.3, rotate: -45, opacity: 0}}
        animate={
          isPulling
            ? {scale: 2.8, rotate: 90, opacity: 0}
            : isTension
              ? {scale: 0.92, rotate: reduced ? 0 : 12, opacity: 0.95}
              : isAction
                ? {scale: 1, rotate: reduced ? 0 : 0, opacity: 0.8}
                : {scale: 1.24, rotate: -25, opacity: 0.25}
        }
        transition={{duration: isPulling ? 0.72 : 0.85, ease: [0.22, 1, 0.36, 1]}}
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex h-56 w-56 sm:h-80 sm:w-80 items-center justify-center will-change-transform"
      >
        <svg viewBox="0 0 240 240" className="h-full w-full" fill="none">
          <circle cx="120" cy="120" r="108" stroke="rgba(255,255,255,0.14)" strokeWidth="1.2" />
          <circle
            cx="120"
            cy="120"
            r="96"
            stroke="#FF5F1F"
            strokeWidth="1.6"
            strokeOpacity="0.65"
            strokeDasharray="18 14"
          />
          {TICKS.map((deg) => (
            <line
              key={deg}
              x1="120"
              y1="14"
              x2="120"
              y2={deg % 90 === 0 ? '26' : '20'}
              stroke={deg % 90 === 0 ? '#FF7E42' : 'rgba(255,255,255,0.28)'}
              strokeWidth={deg % 90 === 0 ? '2' : '1'}
              transform={`rotate(${deg} 120 120)`}
            />
          ))}
        </svg>
      </motion.div>

      {/* Center wordmark */}
      <motion.div
        initial={{scale: 0.78, opacity: 0, y: 14}}
        animate={
          isPulling
            ? {scale: 1.18, opacity: 0, y: 0}
            : isTension
              ? {scale: 1.02, opacity: 1, y: 0}
              : {scale: 1, opacity: 1, y: 0}
        }
        transition={{duration: isPulling ? 0.38 : 0.72, ease: [0.16, 1, 0.3, 1]}}
        className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center will-change-transform"
      >
        <span className="font-display text-[2.65rem] sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-none whitespace-nowrap">
          <span className="text-white">Ani</span>
          <span className="text-[#FF5F1F]">Verse</span>
        </span>
      </motion.div>
    </motion.div>
  );
};

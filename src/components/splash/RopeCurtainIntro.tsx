import React from 'react';
import {motion} from 'framer-motion';

export type SplashPhase = 'pop' | 'action' | 'tension' | 'pull' | 'done';

interface IntroProps {
  phase: SplashPhase;
  reduced: boolean;
}

const SPARKS: ReadonlyArray<{x: number; y: number; size: number; color: string; delay: number}> = [
  {x: -24, y: -22, size: 3.5, color: '#FFD6A5', delay: 0},
  {x: -38, y: -8, size: 2.5, color: '#FF7E42', delay: 0.03},
  {x: -28, y: 18, size: 3, color: '#F6D7A7', delay: 0.02},
  {x: -14, y: -32, size: 2.5, color: '#FF5F1F', delay: 0.04},
  {x: -12, y: 28, size: 3, color: '#FFE7C2', delay: 0.03},
  {x: -46, y: 6, size: 2, color: '#FFB38A', delay: 0.01},
  {x: -18, y: -12, size: 2.2, color: '#FFF1D6', delay: 0.05},
];

const CURTAIN_DRAPERY_STYLE: React.CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(90deg, rgba(255,255,255,0.022) 0px, rgba(255,255,255,0.004) 28px, rgba(0,0,0,0.22) 56px, rgba(255,255,255,0.016) 88px)',
};

const SPOTLIGHT_LEFT: React.CSSProperties = {
  backgroundImage:
    'radial-gradient(circle at 100% 50%, rgba(255,95,31,0.18) 0%, rgba(255,95,31,0.05) 38%, rgba(11,12,16,0) 70%)',
};

const SPOTLIGHT_RIGHT: React.CSSProperties = {
  backgroundImage:
    'radial-gradient(circle at 0% 50%, rgba(255,95,31,0.2) 0%, rgba(255,95,31,0.05) 38%, rgba(11,12,16,0) 70%)',
};

/**
 * Lightweight, high-realism 3-strand twisted Manila hemp rope (no SVG filter
 * bottlenecks so it stays locked at 60fps on budget phones and laptops).
 */
const BraidedRope: React.FC<{side: 'left' | 'right'}> = ({side}) => {
  const isRight = side === 'right';
  const s = isRight ? 'r' : 'l';

  return (
    <svg
      viewBox="0 0 420 56"
      fill="none"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      className={`h-10 sm:h-14 w-[52vw] max-w-[940px] shrink-0 overflow-visible ${
        isRight ? 'scale-x-[-1]' : ''
      }`}
    >
      <defs>
        <linearGradient id={`rc-body-${s}`} x1="0" y1="19" x2="0" y2="37" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCE7C3" />
          <stop offset="22%" stopColor="#E0AD6A" />
          <stop offset="56%" stopColor="#AC7234" />
          <stop offset="85%" stopColor="#5D3715" />
          <stop offset="100%" stopColor="#261406" />
        </linearGradient>
        <linearGradient id={`rc-whip-${s}`} x1="0" y1="16" x2="0" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFB891" />
          <stop offset="38%" stopColor="#FF5F1F" />
          <stop offset="82%" stopColor="#B83B0A" />
          <stop offset="100%" stopColor="#541803" />
        </linearGradient>
        <linearGradient id={`rc-knot-${s}`} x1="0" y1="14" x2="0" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8DFB4" />
          <stop offset="40%" stopColor="#C98A42" />
          <stop offset="80%" stopColor="#693E17" />
          <stop offset="100%" stopColor="#2E1806" />
        </linearGradient>
        <pattern id={`rc-twist-${s}`} width="22" height="18" patternUnits="userSpaceOnUse" y="19">
          <rect width="22" height="18" fill={`url(#rc-body-${s})`} />
          <path d="M-4 18 C2 11, 6 6, 10 0 L14 0 C10 6, 6 11, 0 18 Z" fill="#3B200B" fillOpacity="0.58" />
          <path d="M3 18 C8 11, 12 6, 16 0 L20 0 C16 6, 12 11, 7 18 Z" fill="#FFE7C2" fillOpacity="0.34" />
          <path d="M0 3 L22 14" stroke="#4D290D" strokeOpacity="0.34" strokeWidth="1" />
          <path d="M0 8 L22 18" stroke="#FFF2DB" strokeOpacity="0.22" strokeWidth="0.8" />
        </pattern>
      </defs>

      {/* Soft painted contact shadow beneath rope (zero CPU filter cost) */}
      <rect x="0" y="34" width="404" height="10" rx="5" fill="#000000" fillOpacity="0.45" />

      {/* Stray hemp fibers */}
      <g stroke="#D9A86C" strokeOpacity="0.46" strokeWidth="0.9" strokeLinecap="round">
        <path d="M44 19 L50 14.5" />
        <path d="M108 37 L114 41" />
        <path d="M174 19 L179 15" />
        <path d="M238 37 L243 41.5" />
        <path d="M294 19 L300 14.2" />
        <path d="M336 37 L342 41.2" />
      </g>

      {/* Main taut twisted rope shaft */}
      <rect x="0" y="19" width="372" height="18" rx="9" fill={`url(#rc-twist-${s})`} />
      <line x1="0" y1="21.4" x2="368" y2="21.4" stroke="#FFF4DF" strokeOpacity="0.52" strokeWidth="1.3" />
      <line x1="0" y1="35.1" x2="368" y2="35.1" stroke="#1E0E03" strokeOpacity="0.72" strokeWidth="1.8" />

      {/* Orange whipping cord band */}
      <rect x="348" y="16.5" width="15" height="23" rx="3.2" fill={`url(#rc-whip-${s})`} stroke="#451404" strokeWidth="0.9" />
      <line x1="352" y1="17" x2="352" y2="39" stroke="#FFD0B5" strokeOpacity="0.58" strokeWidth="1.1" />
      <line x1="355.5" y1="17" x2="355.5" y2="39" stroke="#5A1A03" strokeOpacity="0.6" strokeWidth="1.1" />
      <line x1="359" y1="17" x2="359" y2="39" stroke="#FFC4A0" strokeOpacity="0.5" strokeWidth="1.1" />

      {/* Hitch knot coils */}
      <ellipse cx="372" cy="28" rx="9.2" ry="14" fill={`url(#rc-knot-${s})`} stroke="#301807" strokeWidth="1.4" />
      <path d="M367 16.5 C374 21, 374 35, 367 39.5" stroke="#FCE7C4" strokeOpacity="0.55" strokeWidth="1.6" />
      <ellipse cx="385" cy="28" rx="8.6" ry="12.8" fill={`url(#rc-knot-${s})`} stroke="#301807" strokeWidth="1.4" />
      <path d="M380.5 17.5 C386.5 22, 386.5 34, 380.5 38.5" stroke="#FFF0D6" strokeOpacity="0.52" strokeWidth="1.5" />

      {/* Frayed tail tuft */}
      <g stroke="#CFA066" strokeWidth="1.4" strokeLinecap="round">
        <path d="M369 40 C366 45, 362 47, 358 49" strokeOpacity="0.72" />
        <path d="M372 41 C370 46, 367 49, 364 51.5" stroke="#EBCFA0" strokeOpacity="0.62" />
        <path d="M375 40 C374 44, 372 47, 370 49.5" stroke="#8C5826" strokeOpacity="0.75" />
      </g>

      {/* Gripping loop clasp hugging outer letter */}
      <path
        d="M391 17 C411 17, 415 28, 415 28 C415 28, 411 39, 391 39"
        stroke="#240C02"
        strokeWidth="6.4"
        strokeLinecap="round"
        fill="none"
        strokeOpacity="0.55"
      />
      <path
        d="M391 17.5 C409 17.5, 413 28, 413 28 C413 28, 409 38.5, 391 38.5"
        stroke="#FF5F1F"
        strokeWidth="4.6"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M391 19.5 C404 19.5, 407.5 28, 407.5 28 C407.5 28, 404 36.5, 391 36.5"
        stroke="#FBE3BC"
        strokeWidth="2.1"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
};

const ClaspSparks: React.FC<{side: 'left' | 'right'; active: boolean}> = ({side, active}) => {
  const dir = side === 'left' ? 1 : -1;
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 ${
        side === 'left' ? 'right-0' : 'left-0'
      }`}
    >
      <motion.span
        initial={{scale: 0.2, opacity: 0}}
        animate={active ? {scale: [0.2, 1.9, 2.3], opacity: [0, 0.9, 0]} : {scale: 0.2, opacity: 0}}
        transition={{duration: 0.56, delay: 0.52, ease: [0.16, 1, 0.3, 1]}}
        className="absolute -left-4 -top-4 h-8 w-8 rounded-full border-2 border-[#FF7E42]"
      />
      {SPARKS.map((sp, i) => (
        <motion.span
          key={i}
          initial={{x: 0, y: 0, scale: 0, opacity: 0}}
          animate={
            active
              ? {x: [0, sp.x * dir * 1.1], y: [0, sp.y * 1.1], scale: [0.4, 1.1, 0], opacity: [0, 0.95, 0]}
              : {x: 0, y: 0, scale: 0, opacity: 0}
          }
          transition={{duration: 0.58, delay: 0.52 + sp.delay, ease: [0.16, 1, 0.3, 1]}}
          style={{width: sp.size, height: sp.size, backgroundColor: sp.color}}
          className="absolute rounded-full"
        />
      ))}
    </div>
  );
};

export const RopeCurtainIntro: React.FC<IntroProps> = ({phase, reduced}) => {
  const isRopesIn = phase === 'action' || phase === 'tension' || phase === 'pull';
  const isTension = phase === 'tension';
  const isPulling = phase === 'pull';

  return (
    <>
      {/* Center seam breakthrough glow */}
      <motion.div
        aria-hidden="true"
        initial={{opacity: 0, scaleY: 0.15}}
        animate={
          isPulling
            ? {opacity: [0.7, 1, 0], scaleY: [0.85, 1.08, 1.08]}
            : isTension
              ? {opacity: [0, 0.65], scaleY: [0.25, 0.78]}
              : {opacity: 0, scaleY: 0.15}
        }
        transition={{duration: isPulling ? 0.8 : 0.48, ease: [0.22, 1, 0.36, 1]}}
        className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-30 w-[3px] bg-gradient-to-b from-transparent via-[#FF7E42] to-transparent"
      />

      {/* LEFT VELVET CURTAIN */}
      <motion.div
        initial={{x: '0%'}}
        animate={isPulling ? {x: ['0%', '-1.2%', '-0.4%', '-108%']} : {x: '0%'}}
        transition={
          isPulling
            ? {duration: 1.48, times: [0, 0.11, 0.21, 1], ease: [0.7, 0, 0.14, 1]}
            : {duration: 0.2}
        }
        style={CURTAIN_DRAPERY_STYLE}
        className="absolute inset-y-0 left-0 w-1/2 bg-[#0B0C10] z-20 will-change-transform shadow-[18px_0_48px_rgba(0,0,0,0.85)]"
      >
        <div aria-hidden="true" style={SPOTLIGHT_LEFT} className="pointer-events-none absolute inset-0" />
        <motion.div
          aria-hidden="true"
          animate={{opacity: isPulling ? 1 : 0}}
          transition={{duration: 0.2, delay: isPulling ? 0.05 : 0}}
          className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-white/30 to-transparent"
        />

        <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-end pr-[1px]">
          <motion.div
            initial={{x: '-115%', y: 12, rotate: -3.2, opacity: 0}}
            animate={
              isPulling
                ? {x: '0%', y: 0, rotate: 0, opacity: 1}
                : isTension
                  ? {
                      x: reduced ? '0%' : ['0%', '-1px', '0.6px', '-0.8px', '0%'],
                      y: 0,
                      rotate: 0,
                      opacity: 1,
                    }
                  : isRopesIn
                    ? {x: ['-115%', '1.1%', '-0.6%', '0%'], y: [12, -2, 0.8, 0], rotate: [-3.2, 1, -0.3, 0], opacity: 1}
                    : {x: '-115%', y: 12, rotate: -3.2, opacity: 0}
            }
            transition={
              isPulling
                ? {duration: 0.05, ease: 'linear'}
                : isTension
                  ? {duration: 0.5, repeat: 1, ease: 'easeInOut'}
                  : {
                      x: {duration: 0.72, times: [0, 0.72, 0.89, 1], ease: [0.22, 1, 0.36, 1]},
                      y: {duration: 0.72, times: [0, 0.72, 0.89, 1], ease: [0.22, 1, 0.36, 1]},
                      rotate: {duration: 0.72, times: [0, 0.72, 0.89, 1], ease: [0.22, 1, 0.36, 1]},
                      opacity: {duration: 0.16, ease: 'easeOut'},
                    }
            }
            className="relative flex items-center -mr-3.5 sm:-mr-5 origin-left will-change-transform"
          >
            <BraidedRope side="left" />
            {!reduced && <ClaspSparks side="left" active={phase === 'action'} />}
          </motion.div>

          <motion.span
            initial={{scale: 0.72, opacity: 0, y: 18}}
            animate={
              isTension && !reduced
                ? {scale: 1, opacity: 1, y: 0, x: [0, -1.2, 0.8, -1, 0]}
                : phase === 'action'
                  ? {scale: 1, opacity: 1, y: 0, x: [0, 4.5, -2, 0]}
                  : {scale: 1, opacity: 1, y: 0, x: 0}
            }
            transition={
              isTension
                ? {x: {duration: 0.44, repeat: 1, ease: 'easeInOut'}}
                : phase === 'action'
                  ? {x: {duration: 0.46, delay: 0.52, ease: [0.22, 1, 0.36, 1]}}
                  : {duration: 0.68, ease: [0.16, 1, 0.3, 1]}
            }
            className="relative z-10 font-display text-[2.55rem] sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white leading-none whitespace-nowrap will-change-transform"
          >
            Ani
          </motion.span>
        </div>
      </motion.div>

      {/* RIGHT VELVET CURTAIN */}
      <motion.div
        initial={{x: '0%'}}
        animate={isPulling ? {x: ['0%', '1.2%', '0.4%', '108%']} : {x: '0%'}}
        transition={
          isPulling
            ? {duration: 1.48, times: [0, 0.11, 0.21, 1], ease: [0.7, 0, 0.14, 1]}
            : {duration: 0.2}
        }
        style={CURTAIN_DRAPERY_STYLE}
        className="absolute inset-y-0 right-0 w-1/2 bg-[#0B0C10] z-20 will-change-transform shadow-[-18px_0_48px_rgba(0,0,0,0.85)]"
      >
        <div aria-hidden="true" style={SPOTLIGHT_RIGHT} className="pointer-events-none absolute inset-0" />
        <motion.div
          aria-hidden="true"
          animate={{opacity: isPulling ? 1 : 0}}
          transition={{duration: 0.2, delay: isPulling ? 0.05 : 0}}
          className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-white/30 to-transparent"
        />

        <div className="absolute left-0 top-1/2 -translate-y-1/2 flex items-center justify-start pl-[1px]">
          <motion.span
            initial={{scale: 0.72, opacity: 0, y: 18}}
            animate={
              isTension && !reduced
                ? {scale: 1, opacity: 1, y: 0, x: [0, 1.2, -0.8, 1, 0]}
                : phase === 'action'
                  ? {scale: 1, opacity: 1, y: 0, x: [0, -4.5, 2, 0]}
                  : {scale: 1, opacity: 1, y: 0, x: 0}
            }
            transition={
              isTension
                ? {x: {duration: 0.44, repeat: 1, ease: 'easeInOut'}}
                : phase === 'action'
                  ? {x: {duration: 0.46, delay: 0.52, ease: [0.22, 1, 0.36, 1]}}
                  : {duration: 0.68, delay: 0.05, ease: [0.16, 1, 0.3, 1]}
            }
            className="relative z-10 font-display text-[2.55rem] sm:text-6xl md:text-7xl font-extrabold tracking-tight text-[#FF5F1F] leading-none whitespace-nowrap will-change-transform"
          >
            Verse
          </motion.span>

          <motion.div
            initial={{x: '115%', y: 12, rotate: 3.2, opacity: 0}}
            animate={
              isPulling
                ? {x: '0%', y: 0, rotate: 0, opacity: 1}
                : isTension
                  ? {
                      x: reduced ? '0%' : ['0%', '1px', '-0.6px', '0.8px', '0%'],
                      y: 0,
                      rotate: 0,
                      opacity: 1,
                    }
                  : isRopesIn
                    ? {x: ['115%', '-1.1%', '0.6%', '0%'], y: [12, -2, 0.8, 0], rotate: [3.2, -1, 0.3, 0], opacity: 1}
                    : {x: '115%', y: 12, rotate: 3.2, opacity: 0}
            }
            transition={
              isPulling
                ? {duration: 0.05, ease: 'linear'}
                : isTension
                  ? {duration: 0.5, repeat: 1, ease: 'easeInOut'}
                  : {
                      x: {duration: 0.72, times: [0, 0.72, 0.89, 1], ease: [0.22, 1, 0.36, 1]},
                      y: {duration: 0.72, times: [0, 0.72, 0.89, 1], ease: [0.22, 1, 0.36, 1]},
                      rotate: {duration: 0.72, times: [0, 0.72, 0.89, 1], ease: [0.22, 1, 0.36, 1]},
                      opacity: {duration: 0.16, ease: 'easeOut'},
                    }
            }
            className="relative flex items-center -ml-3.5 sm:-ml-5 origin-right will-change-transform"
          >
            <BraidedRope side="right" />
            {!reduced && <ClaspSparks side="right" active={phase === 'action'} />}
          </motion.div>
        </div>
      </motion.div>
    </>
  );
};

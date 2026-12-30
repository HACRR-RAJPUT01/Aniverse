import React, {useEffect, useRef, useState} from 'react';
import {motion, useReducedMotion} from 'framer-motion';

type SplashPhase = 'pop' | 'ropes' | 'pull' | 'done';

interface SplashLoaderProps {
  onComplete?: () => void;
}

/**
 * Reusable braided rope SVG pointing toward the center wordmark.
 * Rendered symmetrically for left (default) and right (mirrored) sides.
 */
const BraidedRope: React.FC<{side: 'left' | 'right'}> = ({side}) => {
  const isRight = side === 'right';
  const patternId = isRight ? 'aniverse-rope-braid-r' : 'aniverse-rope-braid-l';
  const gradId = isRight ? 'aniverse-rope-grad-r' : 'aniverse-rope-grad-l';

  return (
    <svg
      viewBox="0 0 360 44"
      fill="none"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      className={`h-8 sm:h-11 w-[50vw] max-w-[900px] shrink-0 overflow-visible drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)] ${
        isRight ? 'scale-x-[-1]' : ''
      }`}
    >
      <defs>
        {/* Warm natural hemp/golden-amber braided rope shading */}
        <linearGradient id={gradId} x1="0" y1="14" x2="0" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F6D7A7" />
          <stop offset="45%" stopColor="#C9924E" />
          <stop offset="100%" stopColor="#6E461F" />
        </linearGradient>
        <pattern id={patternId} width="18" height="16" patternUnits="userSpaceOnUse" y="14">
          <rect width="18" height="16" fill={`url(#${gradId})`} />
          {/* Braided diagonal strands */}
          <path d="M-2 16 L8 0 L13 0 L3 16 Z" fill="#8B5A2B" fillOpacity="0.58" />
          <path d="M6 16 L16 0 L19 0 L11 16 Z" fill="#FFE7C2" fillOpacity="0.32" />
          <path d="M0 4 L18 12" stroke="#5A3615" strokeOpacity="0.38" strokeWidth="1.2" />
          <path d="M0 12 L18 4" stroke="#FFF2DB" strokeOpacity="0.22" strokeWidth="0.9" />
        </pattern>
      </defs>

      {/* Main taut rope shaft extending off-screen */}
      <rect x="0" y="15" width="322" height="14" rx="7" fill={`url(#${patternId})`} />
      {/* Subtle top highlight fiber */}
      <line x1="0" y1="17.2" x2="320" y2="17.2" stroke="#FFF1D6" strokeOpacity="0.45" strokeWidth="1.4" />
      {/* Subtle bottom shadow edge */}
      <line x1="0" y1="27.8" x2="320" y2="27.8" stroke="#3F240C" strokeOpacity="0.6" strokeWidth="1.6" />

      {/* Orange accent whipping band before the knot */}
      <rect x="304" y="13.5" width="9" height="17" rx="2.5" fill="#FF6B24" />
      <line x1="307" y1="14" x2="307" y2="30" stroke="#FFB38A" strokeOpacity="0.6" strokeWidth="1.2" />
      <line x1="310" y1="14" x2="310" y2="30" stroke="#9A3412" strokeOpacity="0.55" strokeWidth="1.2" />

      {/* Gripping knot coils latched onto the wordmark */}
      <ellipse cx="324" cy="22" rx="7.5" ry="11" fill="#B87E3D" stroke="#4D2E12" strokeWidth="1.5" />
      <path d="M320 13 C326 17, 326 27, 320 31" stroke="#F8DFB4" strokeOpacity="0.55" strokeWidth="1.6" />
      <ellipse cx="334" cy="22" rx="7" ry="10" fill="#CE9552" stroke="#4D2E12" strokeWidth="1.5" />
      <path d="M331 13.5 C336 18, 336 26, 331 30.5" stroke="#FFE7C2" strokeOpacity="0.5" strokeWidth="1.4" />

      {/* Front gripping clasp/loop hugging the outer letter */}
      <path
        d="M339 14 C352 14, 354 22, 354 22 C354 22, 352 30, 339 30"
        stroke="#FF6B24"
        strokeWidth="4.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M339 15.5 C348 15.5, 350 22, 350 22 C350 22, 348 28.5, 339 28.5"
        stroke="#F6D7A7"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
};

export const SplashLoader: React.FC<SplashLoaderProps> = ({onComplete}) => {
  const prefersReduced = useReducedMotion();
  const [phase, setPhase] = useState<SplashPhase>('pop');
  const [hidden, setHidden] = useState(false);
  const finishedRef = useRef(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPhase('done');
    setHidden(true);
    onComplete?.();
  };

  useEffect(() => {
    if (prefersReduced) {
      const t = window.setTimeout(finish, 600);
      return () => window.clearTimeout(t);
    }

    // Silky-smooth 4.35s choreographed timeline (non-blocking while app loads underneath):
    // 0.00s - 1.15s: "AniVerse" gently pops up & settles in the center
    // 1.15s - 2.75s: Braided ropes glide in from both sides, latch onto "Ani" & "Verse", and build tension
    // 2.75s - 4.35s: Both ropes smoothly tug & pull the curtains apart to reveal the loaded site
    const tRopes = window.setTimeout(() => setPhase('ropes'), 1150);
    const tPull = window.setTimeout(() => setPhase('pull'), 2750);
    const tDone = window.setTimeout(finish, 4350);

    return () => {
      window.clearTimeout(tRopes);
      window.clearTimeout(tPull);
      window.clearTimeout(tDone);
    };
  }, [prefersReduced]);

  if (hidden) return null;

  const isRopesIn = phase === 'ropes' || phase === 'pull';
  const isPulling = phase === 'pull';

  return (
    <div
      data-testid="splash-loader"
      data-phase={phase}
      role="status"
      aria-live="polite"
      aria-label="Loading AniVerse"
      className={`fixed inset-0 z-[100] overflow-hidden select-none ${
        isPulling ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* Center seam energy glow — only visible right as curtains split */}
      <motion.div
        aria-hidden="true"
        initial={{opacity: 0, scaleY: 0.2}}
        animate={
          isPulling
            ? {opacity: [0, 0.95, 0], scaleY: [0.3, 1.1, 1.1]}
            : {opacity: 0, scaleY: 0.2}
        }
        transition={{duration: 0.85, delay: 0.06, ease: [0.22, 1, 0.36, 1]}}
        className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-30 w-[3px] bg-gradient-to-b from-transparent via-[#FF6B24] to-transparent"
      />

      {/* LEFT CURTAIN HALF — holds left rope + "Ani" */}
      <motion.div
        initial={{x: '0%'}}
        animate={
          prefersReduced
            ? {opacity: 0}
            : isPulling
              ? {x: ['0%', '-1.2%', '-0.4%', '-108%']}
              : {x: '0%'}
        }
        transition={
          prefersReduced
            ? {duration: 0.45, delay: 0.12}
            : isPulling
              ? {duration: 1.48, times: [0, 0.12, 0.22, 1], ease: [0.65, 0, 0.15, 1]}
              : {duration: 0.3}
        }
        className="absolute inset-y-0 left-0 w-1/2 bg-[#101014] z-20 will-change-transform"
      >
        {/* Crisp seam edge revealed only during pull */}
        <motion.div
          aria-hidden="true"
          animate={{opacity: isPulling ? 1 : 0}}
          transition={{duration: 0.25, delay: isPulling ? 0.06 : 0, ease: 'easeOut'}}
          className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-white/25 to-transparent"
        />

        {/* Ambient radial warmth behind the wordmark */}
        <motion.div
          aria-hidden="true"
          animate={{opacity: isPulling ? 0.55 : isRopesIn ? 1 : 0.78, scale: isRopesIn ? 1.08 : 1}}
          transition={{duration: 0.9, ease: 'easeOut'}}
          className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 h-64 w-64 rounded-full bg-[#FF6B24]/12 blur-3xl"
        />

        {/* "Ani" + Left Rope anchored flush to the center seam */}
        <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-end pr-[1px]">
          {/* Left Braided Rope gliding in smoothly from far left and physically gripping "A" */}
          <motion.div
            initial={{x: '-115%', opacity: 0}}
            animate={
              isPulling
                ? {x: ['0%', '-1.2%', '0%'], opacity: 1}
                : isRopesIn
                  ? {x: ['-115%', '1.2%', '-0.8%', '0%'], opacity: 1}
                  : {x: '-115%', opacity: 0}
            }
            transition={
              isPulling
                ? {duration: 0.38, ease: 'easeInOut'}
                  : {
                      x: {duration: 1.05, times: [0, 0.72, 0.88, 1], ease: [0.22, 1, 0.36, 1]},
                      opacity: {duration: 0.22, ease: 'easeOut'},
                    }
            }
            className="relative flex items-center -mr-2.5 sm:-mr-3.5 will-change-transform"
          >
            <BraidedRope side="left" />
            {/* Tension spark burst positioned absolutely right at the clasp point (no flex gap!) */}
            <motion.span
              aria-hidden="true"
              initial={{scale: 0, opacity: 0}}
              animate={
                phase === 'ropes'
                  ? {scale: [0.2, 1.65, 2.0], opacity: [0, 0.95, 0]}
                  : {scale: 0, opacity: 0}
              }
              transition={{duration: 0.65, delay: 0.74, ease: [0.16, 1, 0.3, 1]}}
              className="pointer-events-none absolute -right-1 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full border-2 border-[#FF8747]"
            />
          </motion.div>

          {/* "Ani" pop-up letter block */}
          <motion.span
            initial={{scale: 0.68, opacity: 0, y: 20}}
            animate={
              phase === 'ropes'
                ? {scale: 1, opacity: 1, y: 0, x: [0, 4, -2, 0]}
                : {scale: 1, opacity: 1, y: 0, x: 0}
            }
            transition={
              phase === 'ropes'
                ? {x: {duration: 0.56, delay: 0.74, ease: [0.22, 1, 0.36, 1]}}
                : {duration: 0.85, ease: [0.16, 1, 0.3, 1]}
            }
            className="relative z-10 font-display text-[2.45rem] sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white leading-none whitespace-nowrap drop-shadow-[0_10px_28px_rgba(0,0,0,0.6)] will-change-transform"
          >
            Ani
          </motion.span>
        </div>
      </motion.div>

      {/* RIGHT CURTAIN HALF — holds "Verse" + right rope */}
      <motion.div
        initial={{x: '0%'}}
        animate={
          prefersReduced
            ? {opacity: 0}
            : isPulling
              ? {x: ['0%', '1.2%', '0.4%', '108%']}
              : {x: '0%'}
        }
        transition={
          prefersReduced
            ? {duration: 0.45, delay: 0.12}
            : isPulling
              ? {duration: 1.48, times: [0, 0.12, 0.22, 1], ease: [0.65, 0, 0.15, 1]}
              : {duration: 0.3}
        }
        className="absolute inset-y-0 right-0 w-1/2 bg-[#101014] z-20 will-change-transform"
      >
        {/* Crisp seam edge revealed only during pull */}
        <motion.div
          aria-hidden="true"
          animate={{opacity: isPulling ? 1 : 0}}
          transition={{duration: 0.25, delay: isPulling ? 0.06 : 0, ease: 'easeOut'}}
          className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-white/25 to-transparent"
        />

        {/* Ambient radial warmth behind the wordmark */}
        <motion.div
          aria-hidden="true"
          animate={{opacity: isPulling ? 0.55 : isRopesIn ? 1 : 0.78, scale: isRopesIn ? 1.08 : 1}}
          transition={{duration: 0.9, ease: 'easeOut'}}
          className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 h-64 w-64 rounded-full bg-[#FF6B24]/16 blur-3xl"
        />

        {/* "Verse" + Right Rope anchored flush to the center seam */}
        <div className="absolute left-0 top-1/2 -translate-y-1/2 flex items-center justify-start pl-[1px]">
          {/* "Verse" pop-up letter block */}
          <motion.span
            initial={{scale: 0.68, opacity: 0, y: 20}}
            animate={
              phase === 'ropes'
                ? {scale: 1, opacity: 1, y: 0, x: [0, -4, 2, 0]}
                : {scale: 1, opacity: 1, y: 0, x: 0}
            }
            transition={
              phase === 'ropes'
                ? {x: {duration: 0.56, delay: 0.74, ease: [0.22, 1, 0.36, 1]}}
                : {duration: 0.85, delay: 0.08, ease: [0.16, 1, 0.3, 1]}
            }
            className="relative z-10 font-display text-[2.45rem] sm:text-6xl md:text-7xl font-extrabold tracking-tight text-[#FF6B24] leading-none whitespace-nowrap drop-shadow-[0_10px_28px_rgba(255,107,36,0.28)] will-change-transform"
          >
            Verse
          </motion.span>

          {/* Right Braided Rope gliding in smoothly from far right and physically gripping "e" */}
          <motion.div
            initial={{x: '115%', opacity: 0}}
            animate={
              isPulling
                ? {x: ['0%', '1.2%', '0%'], opacity: 1}
                : isRopesIn
                  ? {x: ['115%', '-1.2%', '0.8%', '0%'], opacity: 1}
                  : {x: '115%', opacity: 0}
            }
            transition={
              isPulling
                ? {duration: 0.38, ease: 'easeInOut'}
                  : {
                      x: {duration: 1.05, times: [0, 0.72, 0.88, 1], ease: [0.22, 1, 0.36, 1]},
                      opacity: {duration: 0.22, ease: 'easeOut'},
                    }
            }
            className="relative flex items-center -ml-2.5 sm:-ml-3.5 will-change-transform"
          >
            <BraidedRope side="right" />
            {/* Tension spark burst positioned absolutely right at the clasp point (no flex gap!) */}
            <motion.span
              aria-hidden="true"
              initial={{scale: 0, opacity: 0}}
              animate={
                phase === 'ropes'
                  ? {scale: [0.2, 1.65, 2.0], opacity: [0, 0.95, 0]}
                  : {scale: 0, opacity: 0}
              }
              transition={{duration: 0.65, delay: 0.74, ease: [0.16, 1, 0.3, 1]}}
              className="pointer-events-none absolute -left-1 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full border-2 border-[#FF8747]"
            />
          </motion.div>
        </div>
      </motion.div>

      {/* Center Play emblem above wordmark (pops in & fades out smoothly when pulled) */}
      <motion.div
        aria-hidden="true"
        initial={{scale: 0.6, opacity: 0, y: 14}}
        animate={
          isPulling
            ? {scale: 1.24, opacity: 0, y: -22}
            : {scale: 1, opacity: 1, y: 0}
        }
        transition={
          isPulling
            ? {duration: 0.55, ease: [0.22, 1, 0.36, 1]}
            : {duration: 0.82, ease: [0.16, 1, 0.3, 1]}
        }
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[5.4rem] sm:-translate-y-[6.8rem] z-30 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-[#18181F] border border-white/10 shadow-xl will-change-transform"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6 sm:h-7 sm:w-7 fill-[#FF6B24] ml-0.5" aria-hidden="true">
          <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
        </svg>
      </motion.div>

      {/* Tagline + sleek loading bar beneath wordmark */}
      <motion.div
        initial={{opacity: 0, y: 12}}
        animate={isPulling ? {opacity: 0, y: 18} : {opacity: 1, y: 0}}
        transition={{duration: isPulling ? 0.45 : 0.72, delay: isPulling ? 0 : 0.28, ease: [0.16, 1, 0.3, 1]}}
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-[3.2rem] sm:translate-y-[4.2rem] z-30 flex flex-col items-center gap-3 will-change-transform"
      >
        <p className="text-[11px] sm:text-xs font-medium tracking-[0.22em] uppercase text-[#A5A5B0] whitespace-nowrap">
          Anime · Anytime · Anywhere
        </p>
        <div className="h-[2px] w-36 sm:w-44 overflow-hidden rounded-full bg-white/10">
          <motion.div
            initial={{scaleX: 0}}
            animate={{scaleX: isPulling ? 1 : isRopesIn ? 0.72 : 0.34}}
            transition={{duration: isPulling ? 0.65 : 1.05, ease: [0.22, 1, 0.36, 1]}}
            className="h-full w-full origin-left bg-[#FF6B24]"
          />
        </div>
      </motion.div>

      {/* Subtle Skip button so users are never stuck */}
      <motion.button
        type="button"
        onClick={finish}
        aria-label="Skip intro animation"
        initial={{opacity: 0}}
        animate={isPulling ? {opacity: 0} : {opacity: 0.72}}
        whileHover={{opacity: 1}}
        transition={{duration: 0.35, delay: isPulling ? 0 : 0.3}}
        className="absolute bottom-6 right-6 z-40 rounded-lg border border-white/15 bg-[#18181F]/80 px-3 py-1.5 text-xs font-medium text-[#D0D0D8] hover:text-white hover:border-white/30 transition-colors cursor-pointer"
      >
        Skip
      </motion.button>
    </div>
  );
};

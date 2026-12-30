import React, {useEffect, useRef, useState} from 'react';
import {MotionConfig, motion, useReducedMotion} from 'framer-motion';
import {
  SPLASH_STORAGE_KEY,
  getSplashTiming,
  resolveSplashVariant,
  type SplashVariant,
} from '../utils/splash';
import {RopeCurtainIntro, type SplashPhase} from './splash/RopeCurtainIntro';
import {KatanaSlashIntro} from './splash/KatanaSlashIntro';
import {CinemaShutterIntro} from './splash/CinemaShutterIntro';

interface SplashLoaderProps {
  onComplete?: () => void;
}

function pickAndRememberVariant(): SplashVariant {
  if (typeof window === 'undefined') return 'ropes';
  let last: string | null = null;
  try {
    last = window.sessionStorage.getItem(SPLASH_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in private mode
  }
  const chosen = resolveSplashVariant(window.location.search, last);
  try {
    window.sessionStorage.setItem(SPLASH_STORAGE_KEY, chosen);
  } catch {
    // Ignore storage access errors
  }
  return chosen;
}

export const SplashLoader: React.FC<SplashLoaderProps> = ({onComplete}) => {
  const prefersReduced = useReducedMotion() ?? false;
  const [variant] = useState<SplashVariant>(() => pickAndRememberVariant());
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
    const timing = getSplashTiming(variant);
    let raf1 = 0;
    let raf2 = 0;
    const timers: number[] = [];

    // Wait for first two painted frames so slow hydration never compresses phases
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        timers.push(window.setTimeout(() => setPhase('action'), timing.actionMs));
        timers.push(window.setTimeout(() => setPhase('tension'), timing.tensionMs));
        timers.push(window.setTimeout(() => setPhase('pull'), timing.pullMs));
        timers.push(window.setTimeout(finish, timing.doneMs));
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [variant]);

  if (hidden) return null;

  const isAction = phase === 'action' || phase === 'tension' || phase === 'pull';
  const isTension = phase === 'tension';
  const isPulling = phase === 'pull';

  return (
    /* Local MotionConfig ensures the signature intro plays smoothly even on
       devices with power-saver animations turned down, while individual intros
       tone down shake/sparks when prefersReduced is true. */
    <MotionConfig reducedMotion="never">
      <div
        data-testid="splash-loader"
        data-variant={variant}
        data-phase={phase}
        role="status"
        aria-live="polite"
        aria-label="Loading AniVerse"
        className={`fixed inset-0 z-[100] overflow-hidden select-none ${
          isPulling ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        {variant === 'ropes' && <RopeCurtainIntro phase={phase} reduced={prefersReduced} />}
        {variant === 'katana' && <KatanaSlashIntro phase={phase} reduced={prefersReduced} />}
        {variant === 'shutter' && <CinemaShutterIntro phase={phase} reduced={prefersReduced} />}

        {/* Shared Center Play emblem above wordmark */}
        <motion.div
          aria-hidden="true"
          initial={{scale: 0.64, opacity: 0, y: 12}}
          animate={
            isPulling
              ? {scale: 1.24, opacity: 0, y: -22}
              : {scale: 1, opacity: 1, y: 0}
          }
          transition={{duration: isPulling ? 0.42 : 0.72, ease: [0.16, 1, 0.3, 1]}}
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[5.6rem] sm:-translate-y-[7rem] z-30 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-[#13151B] border border-white/12 shadow-[0_12px_32px_rgba(0,0,0,0.65)] will-change-transform"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6 sm:h-7 sm:w-7 fill-[#FF5F1F] ml-0.5" aria-hidden="true">
            <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
          </svg>
        </motion.div>

        {/* Shared Tagline + sleek progress bar beneath wordmark */}
        <motion.div
          initial={{opacity: 0, y: 10}}
          animate={isPulling ? {opacity: 0, y: 16} : {opacity: 1, y: 0}}
          transition={{duration: isPulling ? 0.38 : 0.68, delay: isPulling ? 0 : 0.2, ease: [0.16, 1, 0.3, 1]}}
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-[3.4rem] sm:translate-y-[4.4rem] z-30 flex flex-col items-center gap-3 will-change-transform"
        >
          <p className="text-[11px] sm:text-xs font-medium tracking-[0.22em] uppercase text-[#9CA3B4] whitespace-nowrap">
            Anime · Anytime · Anywhere
          </p>
          <div className="h-[2px] w-36 sm:w-44 overflow-hidden rounded-full bg-white/10">
            <motion.div
              initial={{scaleX: 0}}
              animate={{scaleX: isPulling ? 1 : isTension ? 0.82 : isAction ? 0.62 : 0.3}}
              transition={{duration: isPulling ? 0.56 : 0.78, ease: [0.22, 1, 0.36, 1]}}
              className="h-full w-full origin-left bg-[#FF5F1F]"
            />
          </div>
        </motion.div>

        {/* Subtle Skip button so users are never stuck */}
        <motion.button
          type="button"
          onClick={finish}
          aria-label="Skip intro animation"
          initial={{opacity: 0}}
          animate={isPulling ? {opacity: 0} : {opacity: 0.78}}
          whileHover={{opacity: 1}}
          transition={{duration: 0.3, delay: isPulling ? 0 : 0.25}}
          className="absolute bottom-6 right-6 z-40 rounded-lg border border-white/15 bg-[#13151B]/85 px-3 py-1.5 text-xs font-medium text-[#D0D0D8] hover:text-white hover:border-white/30 transition-colors cursor-pointer"
        >
          Skip
        </motion.button>
      </div>
    </MotionConfig>
  );
};

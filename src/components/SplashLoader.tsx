import React, {useEffect, useRef, useState} from 'react';
import {mountAniVerse3DIntro, type AniVerse3DController} from './splash/AniVerse3DScene';
import {clampSplashProgress, type SplashPhase} from '../utils/splash';

interface SplashLoaderProps {
  onComplete?: () => void;
}

export const SplashLoader: React.FC<SplashLoaderProps> = ({onComplete}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AniVerse3DController | null>(null);
  const finishedRef = useRef(false);

  const [phase, setPhase] = useState<SplashPhase>('assemble');
  const [progress, setProgress] = useState(0);
  const [hidden, setHidden] = useState(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPhase('done');
    setHidden(true);
    onComplete?.();
  };

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let ctrl: AniVerse3DController | null = null;
    try {
      ctrl = mountAniVerse3DIntro(el, {
        onPhaseChange: setPhase,
        onProgress: (p) => setProgress(clampSplashProgress(p)),
        onComplete: finish,
      });
      controllerRef.current = ctrl;
    } catch {
      // If WebGL context cannot be created on an older device, dismiss gracefully
      const fallbackTimer = window.setTimeout(finish, 900);
      return () => window.clearTimeout(fallbackTimer);
    }

    return () => {
      ctrl?.dispose();
      controllerRef.current = null;
    };
  }, []);

  if (hidden) return null;

  const isRevealing = phase === 'reveal' || phase === 'done';

  return (
    <div
      data-testid="splash-loader"
      data-variant="3d"
      data-phase={phase}
      role="status"
      aria-live="polite"
      aria-label="Loading AniVerse"
      className={`fixed inset-0 z-[100] overflow-hidden select-none bg-[#07080C] transition-opacity duration-700 ${
        isRevealing ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
    >
      {/* Isolated WebGL canvas host (zero backdrop-filter blur layers above it) */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle cinema edge vignette for legibility without blurring WebGL */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            'linear-gradient(to bottom, rgba(7,8,12,0.42) 0%, rgba(7,8,12,0) 24%, rgba(7,8,12,0) 64%, rgba(7,8,12,0.78) 100%)',
        }}
      />

      {/* Editorial AniVerse wordmark near bottom edge leaving the glowing Torii gate unobstructed */}
      <div className="pointer-events-none absolute inset-x-0 bottom-12 sm:bottom-14 z-20 flex flex-col items-center gap-3 px-4 text-center">
        <div
          className={`transition-all duration-700 ${
            isRevealing ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
          }`}
        >
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[0.06em] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.85)]">
            ANI<span className="text-[#FF5F1F]">VERSE</span>
          </h1>
          <p className="mt-1.5 text-[10px] sm:text-xs font-medium tracking-[0.34em] uppercase text-[#D6D8E0]/85">
            Anime · Anytime · Anywhere
          </p>
        </div>

        <div className="h-[2px] w-44 sm:w-56 overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full origin-left bg-gradient-to-r from-[#FF5F1F] to-[#FF9D5C] transition-transform duration-150 ease-out"
            style={{transform: `scaleX(${Math.max(0.05, progress)})`}}
          />
        </div>
      </div>

      {/* Subtle Skip button so users can enter immediately */}
      <button
        type="button"
        onClick={() => {
          controllerRef.current?.skip();
          finish();
        }}
        aria-label="Skip intro animation"
        className="absolute bottom-6 right-6 z-30 rounded-lg border border-white/20 bg-[#0B0C10]/85 px-3.5 py-1.5 text-xs font-medium text-[#E5E7EF] hover:text-white hover:border-[#FF5F1F]/60 transition-colors cursor-pointer"
      >
        Skip
      </button>
    </div>
  );
};

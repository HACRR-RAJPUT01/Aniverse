import React, {useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {useLocation} from 'react-router-dom';

const LETTERS = [
  {char: 'A', accent: false},
  {char: 'n', accent: false},
  {char: 'i', accent: false},
  {char: 'V', accent: true},
  {char: 'e', accent: true},
  {char: 'r', accent: true},
  {char: 's', accent: true},
  {char: 'e', accent: true},
] as const;

function parseAnimeTarget(pathname: string): {kind: 'anime' | 'watch'; id: string} | null {
  if (pathname.startsWith('/anime/')) {
    const id = pathname.slice('/anime/'.length).split('/')[0];
    return id ? {kind: 'anime', id} : null;
  }
  if (pathname.startsWith('/watch/')) {
    const id = pathname.slice('/watch/'.length).split('/')[0];
    return id ? {kind: 'watch', id} : null;
  }
  return null;
}

/**
 * Inner route transition loader shown when opening an anime page or switching
 * to a different anime in the player. Displays the AniVerse wordmark with each
 * letter bouncing alternating up/down, then snappily reveals the target page.
 * Separate from the initial 3D Torii SplashLoader.
 */
export const AnimeTransitionLoader: React.FC = () => {
  const location = useLocation();
  const [visible, setVisible] = useState(false);
  const [cycleKey, setCycleKey] = useState(0);
  const prevTargetRef = useRef<{kind: 'anime' | 'watch'; id: string} | null>(
    parseAnimeTarget(location.pathname),
  );
  const prevPathRef = useRef<string>(location.pathname);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const prevPath = prevPathRef.current;
    const prevTarget = prevTargetRef.current;
    const nextTarget = parseAnimeTarget(location.pathname);

    prevPathRef.current = location.pathname;
    prevTargetRef.current = nextTarget;

    if (prevPath === location.pathname || !nextTarget) return;

    // Skip overlay when switching episodes of the same anime inside WatchPage
    const isSameAnimeWatchSwitch =
      prevTarget?.kind === 'watch' && nextTarget.kind === 'watch' && prevTarget.id === nextTarget.id;
    // Skip overlay when moving directly from an anime's details page into its own watch player
    const isDetailsToSameWatch =
      prevTarget?.kind === 'anime' && nextTarget.kind === 'watch' && prevTarget.id === nextTarget.id;

    if (isSameAnimeWatchSwitch || isDetailsToSameWatch) return;

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    setCycleKey((k) => k + 1);
    setVisible(true);

    // Play through all 8 letters one by one (2.4s wave + 150ms landing breath)
    timerRef.current = window.setTimeout(() => {
      setVisible(false);
      timerRef.current = null;
    }, 2550);
  }, [location.pathname]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={cycleKey}
          data-testid="anime-transition-loader"
          role="status"
          aria-live="polite"
          aria-label="Opening anime"
          initial={{opacity: 1}}
          exit={{opacity: 0, scale: 1.03}}
          transition={{duration: 0.26, ease: [0.22, 1, 0.36, 1]}}
          className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#07080D] select-none pointer-events-auto overflow-hidden"
        >
          {/* Ambient ember glow behind centered wordmark */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, rgba(255,95,31,0.18) 0%, rgba(255,95,31,0.05) 28%, transparent 62%)',
            }}
          />

          <div className="relative z-10 flex flex-col items-center gap-7">
            {/* Glowing AniVerse play mark */}
            <div className="aniverse-mark-glow flex h-14 w-14 items-center justify-center rounded-2xl bg-[#13151B] border border-[#FF5F1F]/35">
              <svg
                width="28"
                height="28"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M11.6 8.2C11.6 7.3 12.6 6.8 13.4 7.3L24.2 13.8C25 14.3 25 15.4 24.2 15.9L13.4 22.4C12.6 22.9 11.6 22.4 11.6 21.5V8.2Z"
                  fill="#FF5F1F"
                  transform="translate(0 1.2)"
                />
              </svg>
            </div>

            {/* One-letter-at-a-time solo hop AniVerse wordmark */}
            <div
              className="flex items-center gap-[1px] font-display text-4xl sm:text-5xl font-extrabold tracking-tight py-5"
              aria-hidden="true"
            >
              {LETTERS.map((item, idx) => (
                <span
                  key={`${item.char}-${idx}`}
                  className={`aniverse-letter-solo ${
                    item.accent
                      ? 'text-[#FF5F1F] drop-shadow-[0_0_16px_rgba(255,95,31,0.45)]'
                      : 'text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.18)]'
                  }`}
                  style={{animationDelay: `${idx * 0.3}s`}}
                >
                  {item.char}
                </span>
              ))}
            </div>

            {/* Hairline sweeping ember beam */}
            <div className="relative h-[2px] w-44 overflow-hidden rounded-full bg-white/[0.08]">
              <div className="aniverse-beam-track absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#FF5F1F] to-transparent" />
            </div>

            <span className="text-[11px] font-medium uppercase tracking-[0.26em] text-[#9CA3B4]/80">
              Loading anime
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

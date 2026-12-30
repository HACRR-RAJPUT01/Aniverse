import React from 'react';
import {motion} from 'framer-motion';
import type {SplashPhase} from './RopeCurtainIntro';

interface IntroProps {
  phase: SplashPhase;
  reduced: boolean;
}

const SLASH_EMBERS: ReadonlyArray<{left: string; top: string; size: number; dx: number; dy: number; delay: number}> = [
  {left: '18%', top: '76%', size: 4, dx: -16, dy: 20, delay: 0.02},
  {left: '28%', top: '66%', size: 3, dx: 24, dy: -14, delay: 0.05},
  {left: '40%', top: '57%', size: 5, dx: -22, dy: -20, delay: 0.04},
  {left: '50%', top: '50%', size: 4, dx: 30, dy: 18, delay: 0.0},
  {left: '62%', top: '41%', size: 3.5, dx: -18, dy: 26, delay: 0.06},
  {left: '72%', top: '33%', size: 4.5, dx: 26, dy: -22, delay: 0.03},
  {left: '84%', top: '23%', size: 3, dx: 18, dy: 16, delay: 0.07},
];

// Diagonal split geometry matching the slash line from (0%, 88%) to (100%, 12%)
const UPPER_HALF_CLIP = 'polygon(0% 0%, 100% 0%, 100% 12%, 0% 88%)';
const LOWER_HALF_CLIP = 'polygon(0% 88%, 100% 12%, 100% 100%, 0% 100%)';

const STUDIO_SPOTLIGHT: React.CSSProperties = {
  backgroundImage:
    'radial-gradient(circle at 50% 50%, rgba(255,95,31,0.16) 0%, rgba(255,95,31,0.04) 36%, rgba(11,12,16,0) 70%)',
};

const WordmarkHalf: React.FC = () => (
  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
    <span className="font-display text-[2.65rem] sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-none whitespace-nowrap">
      <span className="text-white">Ani</span>
      <span className="text-[#FF5F1F]">Verse</span>
    </span>
  </div>
);

/**
 * Anime Katana Slash intro: crisp diagonal blade streak + hitstop flash
 * + exact diagonal slice parting the dark canvas to reveal the loaded site.
 */
export const KatanaSlashIntro: React.FC<IntroProps> = ({phase, reduced}) => {
  const isAction = phase === 'action' || phase === 'tension' || phase === 'pull';
  const isTension = phase === 'tension';
  const isPulling = phase === 'pull';

  return (
    <>
      {/* Subtle hitstop screen flash right as the katana slices through */}
      <motion.div
        aria-hidden="true"
        initial={{opacity: 0}}
        animate={isTension ? {opacity: [0, 0.22, 0]} : {opacity: 0}}
        transition={{duration: 0.34, ease: 'easeOut'}}
        className="pointer-events-none fixed inset-0 z-30 bg-white"
      />

      {/* UPPER-LEFT SLICED HALF */}
      <motion.div
        initial={{x: '0%', y: '0%'}}
        animate={
          isPulling
            ? {x: ['0%', '-108%'], y: ['0%', '-42%']}
            : isTension && !reduced
              ? {x: [0, -3, 2, -1, 0], y: [0, 2, -1, 0]}
              : {x: '0%', y: '0%'}
        }
        transition={
          isPulling
            ? {duration: 1.32, ease: [0.68, 0, 0.14, 1]}
            : isTension
              ? {duration: 0.28, ease: 'easeInOut'}
              : {duration: 0.2}
        }
        style={{clipPath: UPPER_HALF_CLIP}}
        className="fixed inset-0 bg-[#0B0C10] z-20 will-change-transform"
      >
        <div aria-hidden="true" style={STUDIO_SPOTLIGHT} className="pointer-events-none absolute inset-0" />
        <motion.div
          initial={{scale: 0.74, opacity: 0, y: 16}}
          animate={{scale: 1, opacity: 1, y: 0}}
          transition={{duration: 0.68, ease: [0.16, 1, 0.3, 1]}}
          className="absolute inset-0"
        >
          <WordmarkHalf />
        </motion.div>
      </motion.div>

      {/* LOWER-RIGHT SLICED HALF */}
      <motion.div
        initial={{x: '0%', y: '0%'}}
        animate={
          isPulling
            ? {x: ['0%', '108%'], y: ['0%', '42%']}
            : isTension && !reduced
              ? {x: [0, 3, -2, 1, 0], y: [0, -2, 1, 0]}
              : {x: '0%', y: '0%'}
        }
        transition={
          isPulling
            ? {duration: 1.32, ease: [0.68, 0, 0.14, 1]}
            : isTension
              ? {duration: 0.28, ease: 'easeInOut'}
              : {duration: 0.2}
        }
        style={{clipPath: LOWER_HALF_CLIP}}
        className="fixed inset-0 bg-[#0B0C10] z-20 will-change-transform"
      >
        <div aria-hidden="true" style={STUDIO_SPOTLIGHT} className="pointer-events-none absolute inset-0" />
        <motion.div
          initial={{scale: 0.74, opacity: 0, y: 16}}
          animate={{scale: 1, opacity: 1, y: 0}}
          transition={{duration: 0.68, ease: [0.16, 1, 0.3, 1]}}
          className="absolute inset-0"
        >
          <WordmarkHalf />
        </motion.div>
      </motion.div>

      {/* Glowing diagonal katana blade streak SVG matching exact (0,88)->(100,12) line */}
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full z-30"
      >
        {/* Soft orange energy edge */}
        <motion.line
          x1="-40"
          y1="910"
          x2="1040"
          y2="90"
          stroke="#FF5F1F"
          strokeWidth="12"
          strokeLinecap="round"
          initial={{pathLength: 0, opacity: 0}}
          animate={
            isPulling
              ? {pathLength: 1, opacity: 0}
              : isTension
                ? {pathLength: 1, opacity: 0.95}
                : isAction
                  ? {pathLength: [0, 1], opacity: [0, 1, 0.9]}
                  : {pathLength: 0, opacity: 0}
          }
          transition={{
            duration: isPulling ? 0.32 : isTension ? 0.22 : 0.48,
            ease: [0.16, 1, 0.3, 1],
          }}
        />
        {/* Crisp white-hot razor core */}
        <motion.line
          x1="-40"
          y1="910"
          x2="1040"
          y2="90"
          stroke="#FFFFFF"
          strokeWidth="3.5"
          strokeLinecap="round"
          initial={{pathLength: 0, opacity: 0}}
          animate={
            isPulling
              ? {pathLength: 1, opacity: 0}
              : isTension
                ? {pathLength: 1, opacity: 1}
                : isAction
                  ? {pathLength: [0, 1], opacity: [0, 1, 0.95]}
                  : {pathLength: 0, opacity: 0}
          }
          transition={{
            duration: isPulling ? 0.28 : isTension ? 0.2 : 0.44,
            ease: [0.16, 1, 0.3, 1],
          }}
        />
      </svg>

      {/* Embers drifting off the diagonal cut line */}
      {!reduced &&
        SLASH_EMBERS.map((e, idx) => (
          <motion.span
            key={idx}
            aria-hidden="true"
            initial={{x: 0, y: 0, scale: 0, opacity: 0}}
            animate={
              isAction && !isPulling
                ? {x: [0, e.dx], y: [0, e.dy], scale: [0.5, 1.1, 0], opacity: [0, 1, 0]}
                : {scale: 0, opacity: 0}
            }
            transition={{duration: 0.72, delay: 0.28 + e.delay, ease: [0.16, 1, 0.3, 1]}}
            style={{left: e.left, top: e.top, width: e.size, height: e.size}}
            className="pointer-events-none fixed z-30 rounded-full bg-[#FFB38A]"
          />
        ))}
    </>
  );
};

export type SplashPhase = 'assemble' | 'ignite' | 'reveal' | 'done';

export interface SplashTiming {
  igniteMs: number;
  revealMs: number;
  doneMs: number;
}

const DEFAULT_TIMING: SplashTiming = {
  igniteMs: 1300,
  revealMs: 3050,
  doneMs: 4150,
};

export function getSplashTiming(): SplashTiming {
  return DEFAULT_TIMING;
}

export function clampSplashProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

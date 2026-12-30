export type SplashVariant = 'ropes' | 'katana' | 'shutter';

export const SPLASH_VARIANTS: readonly SplashVariant[] = ['ropes', 'katana', 'shutter'] as const;

export const SPLASH_STORAGE_KEY = 'aniverse_last_splash_variant';

export interface SplashTiming {
  actionMs: number;
  tensionMs: number;
  pullMs: number;
  doneMs: number;
}

const TIMINGS: Record<SplashVariant, SplashTiming> = {
  ropes: {
    actionMs: 850,
    tensionMs: 2050,
    pullMs: 2680,
    doneMs: 4250,
  },
  katana: {
    actionMs: 820,
    tensionMs: 1850,
    pullMs: 2380,
    doneMs: 3850,
  },
  shutter: {
    actionMs: 860,
    tensionMs: 1980,
    pullMs: 2560,
    doneMs: 4050,
  },
};

export function isValidSplashVariant(value: string | null | undefined): value is SplashVariant {
  return value === 'ropes' || value === 'katana' || value === 'shutter';
}

export function getSplashTiming(variant: SplashVariant): SplashTiming {
  return TIMINGS[variant];
}

/**
 * Picks a random splash animation variant, avoiding repeating `lastVariant`
 * whenever possible so consecutive reloads feel fresh.
 */
export function pickRandomSplashVariant(
  lastVariant?: string | null,
  randomFn: () => number = Math.random,
): SplashVariant {
  const pool = isValidSplashVariant(lastVariant)
    ? SPLASH_VARIANTS.filter((v) => v !== lastVariant)
    : SPLASH_VARIANTS;
  const r = randomFn();
  const clamped = Number.isFinite(r) ? Math.min(0.999999, Math.max(0, r)) : 0;
  const idx = Math.floor(clamped * pool.length);
  return pool[idx] ?? 'ropes';
}

/**
 * Resolves the active splash variant, honouring an optional `?intro=` query
 * override (useful for previewing a specific intro) and falling back to a
 * non-repeating random pick.
 */
export function resolveSplashVariant(
  search?: string,
  lastVariant?: string | null,
  randomFn: () => number = Math.random,
): SplashVariant {
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const override = params.get('intro')?.trim().toLowerCase();
      if (isValidSplashVariant(override)) {
        return override;
      }
    } catch {
      // Ignore malformed query string
    }
  }
  return pickRandomSplashVariant(lastVariant, randomFn);
}

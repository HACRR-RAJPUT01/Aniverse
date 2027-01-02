import type {AnimeSummary, EpisodeItem, LibraryStatus, WatchlistItem} from '../types/aniverse';

export function sanitizeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  // Allow root-relative asset paths (e.g. /src/assets/...)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

export function formatDurationLabel(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins} min`;
}

export function calculateProgressPercent(positionSeconds: number, durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  const pct = (Math.max(0, positionSeconds) / durationSeconds) * 100;
  return Math.min(100, Math.max(0, Math.round(pct)));
}

export function formatScore(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score) || score <= 0) return '—';
  // Normalize 0–100 scores to 0–10 if upstream sends percentage
  const normalized = score > 10 ? score / 10 : score;
  return normalized.toFixed(1);
}

export interface CatalogFilterOptions {
  query?: string;
  genre?: string;
  year?: string;
  studio?: string;
  language?: string;
  type?: 'all' | 'series' | 'movie';
  sort?: 'popular' | 'rating' | 'newest' | 'title';
}

export function filterAndSortAnime(
  items: AnimeSummary[],
  opts: CatalogFilterOptions,
): AnimeSummary[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const genre = (opts.genre ?? '').trim().toLowerCase();
  const yearNum = opts.year ? Number(opts.year) : NaN;
  const lang = (opts.language ?? '').trim().toLowerCase();
  const studio = (opts.studio ?? '').trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (opts.type && opts.type !== 'all' && item.mediaType !== opts.type) return false;
    if (genre && !item.genres.some((g) => g.toLowerCase() === genre)) return false;
    if (Number.isFinite(yearNum) && yearNum > 1900 && item.year !== yearNum) return false;
    if (lang && lang !== 'all') {
      const langText = `${item.languages ?? ''} ${(item.dubs ?? []).join(' ')}`.toLowerCase();
      if (lang === 'hindi' && !langText.includes('hi') && !langText.includes('hindi')) {
        // ANAYA anime supports Hindi check at watch time too; allow anime through only if tagged or keep permissive if unknown
        if (item.sourceKind !== 'anime') return false;
      } else if (lang !== 'sub' && lang !== 'dub' && !langText.includes(lang)) {
        return false;
      }
    }
    if (q) {
      const haystack = `${item.title} ${item.titleJapanese ?? ''} ${item.genres.join(' ')} ${item.synopsis ?? ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (studio && !`${item.synopsis ?? ''} ${item.title}`.toLowerCase().includes(studio)) {
      return false;
    }
    return true;
  });

  const sorted = [...filtered];
  switch (opts.sort) {
    case 'rating':
      sorted.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      break;
    case 'newest':
      sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
      break;
    case 'title':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      break;
  }
  return sorted;
}

export function synthesizeEpisodes(
  count: number | null | undefined,
  durationMinutes: number | null | undefined,
  thumbnailUrl: string | null | undefined,
  mediaType: 'series' | 'movie' = 'series',
  cap = 120,
): EpisodeItem[] {
  const safeDuration = Math.max(60, (durationMinutes ?? (mediaType === 'movie' ? 110 : 24)) * 60);
  const total = mediaType === 'movie' ? 1 : Math.max(1, Math.min(cap, count && count > 0 ? count : 12));
  return Array.from({length: total}, (_, idx) => {
    const epNum = idx + 1;
    return {
      number: epNum,
      seasonNumber: 1,
      title: mediaType === 'movie' ? 'Full Feature' : `Episode ${epNum}`,
      description: '',
      thumbnailUrl: sanitizeHttpUrl(thumbnailUrl),
      durationSeconds: safeDuration,
      releaseDate: null,
      isAvailable: true,
    };
  });
}

export function groupLibraryByStatus(items: WatchlistItem[]): Record<LibraryStatus, WatchlistItem[]> {
  const buckets: Record<LibraryStatus, WatchlistItem[]> = {
    watchlist: [],
    watching: [],
    completed: [],
    plan_to_watch: [],
    favourite: [],
  };
  for (const item of items) {
    if (item.status in buckets) {
      buckets[item.status].push(item);
    } else {
      buckets.watchlist.push(item);
    }
    if (item.isFavourite && item.status !== 'favourite') {
      buckets.favourite.push(item);
    }
  }
  return buckets;
}

export function summarizeStorageMb(sizesMb: number[], quotaMb = 4096): {
  usedMb: number;
  quotaMb: number;
  percentUsed: number;
  formattedUsed: string;
  formattedQuota: string;
} {
  const usedMb = sizesMb.reduce((sum, n) => sum + (Number.isFinite(n) && n > 0 ? n : 0), 0);
  const percentUsed = Math.min(100, Math.round((usedMb / Math.max(1, quotaMb)) * 100));
  const fmt = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);
  return {
    usedMb,
    quotaMb,
    percentUsed,
    formattedUsed: fmt(usedMb),
    formattedQuota: fmt(quotaMb),
  };
}

export function stripHtmlTags(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildInstantShonenEmbedUrl(
  animeId: string | null | undefined,
  episode: number,
  subOrDub: string,
  options?: {autoplay?: boolean; parentOrigin?: string},
): string | null {
  if (!animeId) return null;
  const match = /^al:(\d{1,12})$/.exec(animeId.trim());
  if (!match) return null;
  const lang = subOrDub.toLowerCase();
  if (lang !== 'sub' && lang !== 'dub') return null;

  const ep = Math.max(1, Math.floor(Number.isFinite(episode) ? episode : 1));
  const url = new URL(`https://shonen.to/embed/anilist/${match[1]}/${ep}`);
  url.searchParams.set('language', lang);
  url.searchParams.set('autoplay', options?.autoplay ? '1' : '0');
  url.searchParams.set('captions', 'en');
  url.searchParams.set('accent', 'ff5f1f');
  if (options?.parentOrigin) {
    url.searchParams.set('parentOrigin', options.parentOrigin);
  }
  return url.toString();
}

const ALWAYS_UNEMBEDDABLE_HOSTS = ['vidfast.vc'];

const NESTED_FRAME_BLOCKED_HOSTS = [
  'shonen.to',
  'vidsrc.su',
  'vidnest.org',
  'vidlink.pro',
  'blakiteapi.xyz',
];

function matchesHostList(host: string, list: string[]): boolean {
  return list.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

export type EmbedBlockReason = 'none' | 'xfo_deny' | 'nested_sandbox';

export function getEmbedBlockReason(
  embedUrl: string | null | undefined,
  env?: {
    selfOrigin: string;
    isFramed: boolean;
    ancestorOrigins?: string[];
    referrer?: string;
  },
): EmbedBlockReason {
  if (!embedUrl) return 'none';
  let host = '';
  try {
    host = new URL(embedUrl).hostname.toLowerCase();
  } catch {
    return 'none';
  }

  // vidfast.vc sends X-Frame-Options: DENY / frame-ancestors 'none', so it cannot render in any iframe.
  if (matchesHostList(host, ALWAYS_UNEMBEDDABLE_HOSTS)) {
    return 'xfo_deny';
  }

  // These third-party anime players reject sandboxed or cross-origin nested ancestor iframes
  // (such as AI Studio's preview frame) even when our own app iframe has no sandbox attribute.
  if (!matchesHostList(host, NESTED_FRAME_BLOCKED_HOSTS)) {
    return 'none';
  }

  const win = typeof window !== 'undefined' ? window : undefined;
  const isFramed = env ? env.isFramed : Boolean(win && win.self !== win.top);
  if (!isFramed) return 'none';

  const selfOrigin = env ? env.selfOrigin : win?.location.origin ?? '';
  if (!selfOrigin || selfOrigin === 'null') {
    return 'nested_sandbox';
  }

  const ancestors =
    env?.ancestorOrigins ??
    (win && 'ancestorOrigins' in win.location && win.location.ancestorOrigins
      ? Array.from(win.location.ancestorOrigins)
      : undefined);

  if (ancestors && ancestors.length > 0) {
    return ancestors.some((origin) => !origin || origin === 'null' || origin !== selfOrigin)
      ? 'nested_sandbox'
      : 'none';
  }

  const referrer = env?.referrer ?? (typeof document !== 'undefined' ? document.referrer : '');
  if (referrer) {
    try {
      const refOrigin = new URL(referrer).origin;
      return !refOrigin || refOrigin === 'null' || refOrigin !== selfOrigin
        ? 'nested_sandbox'
        : 'none';
    } catch {
      return 'nested_sandbox';
    }
  }

  return 'nested_sandbox';
}

export function isEmbedBlockedByParentFrame(
  embedUrl: string | null | undefined,
  env?: {
    selfOrigin: string;
    isFramed: boolean;
    ancestorOrigins?: string[];
    referrer?: string;
  },
): boolean {
  return getEmbedBlockReason(embedUrl, env) !== 'none';
}

import type {
  AnimeDetail,
  AnimeSeason,
  AnimeSummary,
  EpisodeItem,
  HomeFeed,
  SubOrDub,
  WatchResponse,
  WatchSource,
} from '../src/types/aniverse.ts';
import {buildInstantShonenEmbedUrl, sanitizeHttpUrl, stripHtmlTags, synthesizeEpisodes} from '../src/utils/catalog.ts';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlightFetches = new Map<string, Promise<unknown>>();
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const WATCH_TTL_MS = 5 * 60 * 1000;

function getConfig() {
  const baseUrl = (process.env['ANAYA_API_BASE_URL'] || 'https://anime-api.anayamusics.com').replace(/\/+$/, '');
  const apiKey = (process.env['ANAYA_API_KEY'] || '').trim();
  return {baseUrl, apiKey};
}

export function isAnayaConfigured(): boolean {
  return Boolean(getConfig().apiKey);
}

function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = DEFAULT_TTL_MS): void {
  if (memoryCache.size > 200) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, {value, expiresAt: Date.now() + ttlMs});
}

async function anayaFetch<T>(pathWithQuery: string, ttlMs = DEFAULT_TTL_MS, timeoutMs = 10000): Promise<T> {
  const cached = getCached<T>(pathWithQuery);
  if (cached !== null) return cached;

  const existing = inFlightFetches.get(pathWithQuery);
  if (existing) return existing as Promise<T>;

  const {baseUrl, apiKey} = getConfig();
  if (!apiKey) {
    throw new Error('ANAYA_API_KEY is not configured on the server.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const requestPromise = fetch(`${baseUrl}${pathWithQuery}`, {
    headers: {
      'X-API-Key': apiKey,
      Accept: 'application/json',
    },
    signal: controller.signal,
  })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Upstream API returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as T;
      setCached(pathWithQuery, data, ttlMs);
      return data;
    })
    .finally(() => {
      clearTimeout(timeout);
      inFlightFetches.delete(pathWithQuery);
    });

  inFlightFetches.set(pathWithQuery, requestPromise);
  return requestPromise;
}

function mapRawItem(raw: Record<string, unknown>): AnimeSummary {
  const rawFormat = String(raw['format'] ?? 'TV').toUpperCase();
  const rawMedia = String(raw['mediaType'] ?? '').toLowerCase();
  const isMovie = rawMedia === 'movie' || rawFormat === 'MOVIE';
  const sourceKind =
    raw['sourceKind'] === 'cinema'
      ? 'cinema'
      : raw['sourceKind'] === 'custom'
        ? 'custom'
        : 'anime';

  const scoreVal = typeof raw['score'] === 'number' ? raw['score'] : null;
  const normalizedScore = scoreVal && scoreVal > 10 ? Number((scoreVal / 10).toFixed(1)) : scoreVal;

  return {
    id: String(raw['id'] ?? ''),
    anilistId: raw['anilistId'] ? String(raw['anilistId']) : null,
    malId: raw['malId'] ? String(raw['malId']) : null,
    subjectId: raw['subjectId'] ? String(raw['subjectId']) : null,
    title: String(raw['title'] ?? 'Untitled'),
    titleJapanese: raw['titleJapanese'] ? String(raw['titleJapanese']) : null,
    posterUrl: sanitizeHttpUrl(typeof raw['posterUrl'] === 'string' ? raw['posterUrl'] : null),
    bannerUrl: sanitizeHttpUrl(typeof raw['bannerUrl'] === 'string' ? raw['bannerUrl'] : null),
    synopsis: stripHtmlTags(typeof raw['synopsis'] === 'string' ? raw['synopsis'] : ''),
    genres: Array.isArray(raw['genres']) ? raw['genres'].map(String) : [],
    format: rawFormat,
    mediaType: isMovie ? 'movie' : 'series',
    year: typeof raw['year'] === 'number' ? raw['year'] : null,
    score: normalizedScore,
    status: raw['status'] ? String(raw['status']) : undefined,
    episodesCount: typeof raw['episodesCount'] === 'number' ? raw['episodesCount'] : null,
    duration: typeof raw['duration'] === 'string' ? raw['duration'] : null,
    durationMinutes: typeof raw['durationMinutes'] === 'number' ? raw['durationMinutes'] : null,
    languages: typeof raw['languages'] === 'string' ? raw['languages'] : null,
    dubs: Array.isArray(raw['dubs']) ? raw['dubs'].map(String) : undefined,
    sourceKind,
    nextAiringEpisode:
      raw['nextAiringEpisode'] && typeof raw['nextAiringEpisode'] === 'object'
        ? {
            airingAt: Number((raw['nextAiringEpisode'] as Record<string, unknown>)['airingAt'] ?? 0),
            episode: Number((raw['nextAiringEpisode'] as Record<string, unknown>)['episode'] ?? 1),
          }
        : null,
  };
}

export async function fetchAnayaHome(): Promise<Omit<HomeFeed, 'customCatalog'>> {
  const [homeRaw, cinemaRaw] = await Promise.all([
    anayaFetch<Record<string, unknown>>('/v1/anime/home'),
    anayaFetch<Record<string, unknown>>('/v1/cinema/featured').catch(() => ({results: []})),
  ]);

  const mapList = (key: string) =>
    Array.isArray(homeRaw[key])
      ? (homeRaw[key] as Record<string, unknown>[]).map(mapRawItem).filter((i) => Boolean(i.id))
      : [];

  const cinemaList = Array.isArray(cinemaRaw['results'])
    ? (cinemaRaw['results'] as Record<string, unknown>[]).map(mapRawItem).filter((i) => Boolean(i.id))
    : [];

  const genres = Array.isArray(homeRaw['genres'])
    ? (homeRaw['genres'] as unknown[]).map(String)
    : ['Action', 'Adventure', 'Romance', 'Comedy', 'Fantasy', 'Thriller', 'Mystery', 'Sci-Fi', 'Sports', 'Slice of Life'];

  return {
    hero: mapList('hero'),
    trending: mapList('trending'),
    popular: mapList('popular'),
    airing: mapList('airing'),
    genres,
    cinemaFeatured: cinemaList,
  };
}

export async function fetchAnayaBrowse(params: {
  page?: number;
  limit?: number;
  genre?: string;
  sort?: string;
  format?: string;
  year?: string;
  status?: string;
}): Promise<{results: AnimeSummary[]; hasMore: boolean}> {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page ?? 1));
  qs.set('limit', String(params.limit ?? 24));
  if (params.genre) qs.set('genre', params.genre);
  if (params.sort) qs.set('sort', params.sort);
  if (params.format) qs.set('format', params.format);
  if (params.year) qs.set('year', params.year);
  if (params.status) qs.set('status', params.status);

  const raw = await anayaFetch<Record<string, unknown>>(`/v1/anime/browse?${qs.toString()}`);
  const results = Array.isArray(raw['results'])
    ? (raw['results'] as Record<string, unknown>[]).map(mapRawItem).filter((i) => Boolean(i.id))
    : [];

  return {
    results,
    hasMore: results.length >= (params.limit ?? 24),
  };
}

export async function fetchAnayaSearch(query: string, type: 'all' | 'anime' | 'cinema' = 'all'): Promise<AnimeSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const qs = new URLSearchParams({q: trimmed, type});
  const raw = await anayaFetch<Record<string, unknown>>(`/v1/search?${qs.toString()}`, 2 * 60 * 1000);
  const rawResults = Array.isArray(raw['results'])
    ? (raw['results'] as Record<string, unknown>[])
    : [
        ...(Array.isArray(raw['anime']) ? (raw['anime'] as Record<string, unknown>[]) : []),
        ...(Array.isArray(raw['cinema']) ? (raw['cinema'] as Record<string, unknown>[]) : []),
      ];
  const mapped = rawResults.map(mapRawItem).filter((i) => Boolean(i.id));
  // Put AniList anime entries first and deduplicate identical cinema titles when anime version exists
  const animeItems = mapped.filter((i) => i.sourceKind === 'anime');
  const seenAnimeTitles = new Set(
    animeItems.map((i) => i.title.toLowerCase().replace(/\s*\[[^\]]*\]/g, '').trim()),
  );
  const cinemaItems = mapped.filter((i) => {
    if (i.sourceKind !== 'cinema') return false;
    const norm = i.title.toLowerCase().replace(/\s*\[[^\]]*\]/g, '').replace(/\bs\d+\s*-\s*s\d+\b/gi, '').trim();
    return type === 'cinema' || !seenAnimeTitles.has(norm);
  });
  return [...animeItems, ...cinemaItems];
}

export async function fetchAnayaDetail(id: string): Promise<AnimeDetail> {
  const isCinema = id.startsWith('cinema:');
  const safeId = encodeURIComponent(id);

  if (isCinema) {
    const raw = await anayaFetch<Record<string, unknown>>(`/v1/cinema/${safeId}`);
    const base = mapRawItem({...raw, id, sourceKind: 'cinema'});
    let episodes: EpisodeItem[] = [];
    if (base.mediaType === 'series') {
      const epRaw = await anayaFetch<Record<string, unknown>>(`/v1/cinema/${safeId}/episodes`).catch(() => null);
      if (epRaw && Array.isArray(epRaw['episodes'])) {
        episodes = (epRaw['episodes'] as Record<string, unknown>[]).map((ep, idx) => ({
          number: Number(ep['episode'] ?? ep['number'] ?? idx + 1),
          seasonNumber: Number(ep['season'] ?? 1),
          title: String(ep['title'] ?? `Episode ${idx + 1}`),
          description: stripHtmlTags(typeof ep['description'] === 'string' ? ep['description'] : ''),
          thumbnailUrl: sanitizeHttpUrl(typeof ep['thumbnailUrl'] === 'string' ? ep['thumbnailUrl'] : base.posterUrl),
          durationSeconds: Number(ep['durationSeconds'] ?? 2400),
          releaseDate: typeof ep['releaseDate'] === 'string' ? ep['releaseDate'] : null,
          isAvailable: true,
        }));
      }
    }
    if (!episodes.length) {
      episodes = synthesizeEpisodes(base.episodesCount ?? 1, base.durationMinutes ?? 120, base.bannerUrl ?? base.posterUrl, base.mediaType, 60);
    }
    return {
      ...base,
      studios: typeof raw['country'] === 'string' ? [raw['country']] : [],
      recommendations: [],
      relations: [],
      seasons: [{id, seasonNumber: 1, label: 'S1', title: base.title, episodesCount: episodes.length, year: base.year}],
      episodes,
      contentRating: 'PG-13',
      availableSubtitles: ['English', 'Hindi'],
    };
  }

  const [detailRaw, seasonsRaw, episodesRaw] = await Promise.all([
    anayaFetch<Record<string, unknown>>(`/v1/anime/${safeId}`, DEFAULT_TTL_MS, 7000),
    anayaFetch<Record<string, unknown>>(`/v1/anime/${safeId}/seasons`, DEFAULT_TTL_MS, 2500).catch(() => ({seasons: []})),
    anayaFetch<Record<string, unknown>>(`/v1/anime/${safeId}/episodes`, DEFAULT_TTL_MS, 2500).catch(() => null),
  ]);

  const base = mapRawItem({...detailRaw, id, sourceKind: 'anime'});

  const studios = Array.isArray(detailRaw['studios'])
    ? (detailRaw['studios'] as unknown[])
        .map((s) => (typeof s === 'string' ? s : typeof s === 'object' && s ? String((s as Record<string, unknown>)['name'] ?? '') : ''))
        .filter(Boolean)
    : [];

  const recommendations = Array.isArray(detailRaw['recommendations'])
    ? (detailRaw['recommendations'] as Record<string, unknown>[]).map((rec) =>
        mapRawItem({...rec, sourceKind: 'anime'}),
      )
    : [];

  const relations = Array.isArray(detailRaw['relations'])
    ? (detailRaw['relations'] as Record<string, unknown>[]).slice(0, 8).map((rel) => ({
        id: String(rel['id'] ?? ''),
        title: String(rel['title'] ?? 'Related'),
        relationType: typeof rel['relationType'] === 'string' ? rel['relationType'] : undefined,
        posterUrl: sanitizeHttpUrl(typeof rel['posterUrl'] === 'string' ? rel['posterUrl'] : null),
        format: typeof rel['format'] === 'string' ? rel['format'] : undefined,
        year: typeof rel['year'] === 'number' ? rel['year'] : null,
      })).filter((r) => Boolean(r.id))
    : [];

  const seasons: AnimeSeason[] = Array.isArray(seasonsRaw['seasons']) && (seasonsRaw['seasons'] as unknown[]).length > 0
    ? (seasonsRaw['seasons'] as Record<string, unknown>[]).map((s, idx) => ({
        id: String(s['id'] ?? id),
        seasonNumber: Number(s['seasonNumber'] ?? idx + 1),
        label: String(s['label'] ?? `S${idx + 1}`),
        title: String(s['title'] ?? base.title),
        episodesCount: typeof s['episodesCount'] === 'number' ? s['episodesCount'] : null,
        year: typeof s['year'] === 'number' ? s['year'] : null,
        format: typeof s['format'] === 'string' ? s['format'] : undefined,
        status: typeof s['status'] === 'string' ? s['status'] : undefined,
      }))
    : [{id, seasonNumber: 1, label: 'S1', title: base.title, episodesCount: base.episodesCount, year: base.year}];

  let episodes: EpisodeItem[] = [];
  const rawEpList = episodesRaw && Array.isArray(episodesRaw['episodes']) ? (episodesRaw['episodes'] as Record<string, unknown>[]) : [];
  if (rawEpList.length > 0) {
    episodes = rawEpList.map((ep, idx) => ({
      number: Number(ep['number'] ?? ep['episode'] ?? idx + 1),
      seasonNumber: 1,
      title: String(ep['title'] ?? `Episode ${idx + 1}`),
      description: stripHtmlTags(typeof ep['description'] === 'string' ? ep['description'] : ''),
      thumbnailUrl: sanitizeHttpUrl(typeof ep['thumbnailUrl'] === 'string' ? ep['thumbnailUrl'] : typeof ep['image'] === 'string' ? ep['image'] : base.bannerUrl ?? base.posterUrl),
      durationSeconds: Number(ep['durationSeconds'] ?? (base.durationMinutes ?? 24) * 60),
      releaseDate: typeof ep['releaseDate'] === 'string' ? ep['releaseDate'] : null,
      isAvailable: true,
      isFiller: Boolean(ep['isFiller']),
    }));
  } else {
    const airedCap = base.nextAiringEpisode?.episode
      ? Math.max(1, base.nextAiringEpisode.episode - 1)
      : base.episodesCount;
    episodes = synthesizeEpisodes(
      airedCap,
      base.durationMinutes,
      base.bannerUrl ?? base.posterUrl,
      base.mediaType,
      100,
    );
  }

  return {
    ...base,
    studios,
    season: typeof detailRaw['season'] === 'string' ? detailRaw['season'] : null,
    trailerUrl: sanitizeHttpUrl(typeof detailRaw['trailerUrl'] === 'string' ? detailRaw['trailerUrl'] : null),
    recommendations,
    relations,
    seasons,
    episodes,
    contentRating: base.genres.includes('Horror') || base.genres.includes('Thriller') ? 'TV-MA' : 'TV-14',
    availableSubtitles: ['English', 'Spanish', 'Portuguese'],
  };
}

export async function fetchAnayaWatch(
  id: string,
  episode: number,
  subOrDub: SubOrDub,
  season = 0,
): Promise<WatchResponse> {
  const safeId = encodeURIComponent(id);
  const {baseUrl} = getConfig();

  if (id.startsWith('cinema:')) {
    // Use documented lang names (hindi | sub | dub) and season=1 for series when omitted
    const effectiveSeason = season > 0 ? season : 0;
    const effectiveEpisode = effectiveSeason === 0 ? 0 : episode;
    const raw = await anayaFetch<Record<string, unknown>>(
      `/v1/cinema/${safeId}/streams?season=${effectiveSeason}&episode=${effectiveEpisode}&lang=${subOrDub}`,
      WATCH_TTL_MS,
      7000,
    ).catch(() => ({} as Record<string, unknown>));

    const sources: WatchSource[] = [];
    const list = Array.isArray(raw['streams'])
      ? (raw['streams'] as Record<string, unknown>[])
      : Array.isArray(raw['sources'])
        ? (raw['sources'] as Record<string, unknown>[])
        : [];

    for (const [idx, s] of list.entries()) {
      let url =
        typeof s['url'] === 'string'
          ? s['url']
          : typeof s['proxyUrl'] === 'string'
            ? s['proxyUrl']
            : typeof s['streamUrl'] === 'string'
              ? s['streamUrl']
              : typeof s['hlsUrl'] === 'string'
                ? s['hlsUrl']
                : '';
      if (url.startsWith('/')) url = `${baseUrl}${url}`;
      const safe = sanitizeHttpUrl(url);
      if (!safe) continue;
      sources.push({
        id: String(s['id'] ?? `cinema-${idx}`),
        serverName: String(s['label'] ?? s['quality'] ?? `Direct Server ${idx + 1}`),
        type: String(s['type'] ?? (safe.includes('.mpd') ? 'dash' : safe.includes('.m3u8') ? 'hls' : 'mp4')),
        url: safe,
        quality: String(s['quality'] ?? 'auto'),
        subOrDub,
      });
    }

    // If cinema series returns no streams (e.g., upstream moviebox_web 404), auto-retry with season=1
    if (sources.length === 0 && effectiveSeason === 0) {
      const s1Raw = await anayaFetch<Record<string, unknown>>(
        `/v1/cinema/${safeId}/streams?season=1&episode=${episode}&lang=${subOrDub}`,
        WATCH_TTL_MS,
        5000,
      ).catch(() => ({} as Record<string, unknown>));
      const s1List = Array.isArray(s1Raw['streams']) ? (s1Raw['streams'] as Record<string, unknown>[]) : [];
      for (const [idx, s] of s1List.entries()) {
        let url = typeof s['url'] === 'string' ? s['url'] : typeof s['proxyUrl'] === 'string' ? s['proxyUrl'] : '';
        if (url.startsWith('/')) url = `${baseUrl}${url}`;
        const safe = sanitizeHttpUrl(url);
        if (!safe) continue;
        sources.push({
          id: String(s['id'] ?? `cinema-s1-${idx}`),
          serverName: String(s['label'] ?? s['quality'] ?? `Direct Server ${idx + 1}`),
          type: String(s['type'] ?? (safe.includes('.mpd') ? 'dash' : safe.includes('.m3u8') ? 'hls' : 'mp4')),
          url: safe,
          quality: String(s['quality'] ?? 'auto'),
          subOrDub,
        });
      }
    }

    // Final fallback: if cinema entry matches an AniList anime, return its working embed stream
    if (sources.length === 0) {
      try {
        const meta = await anayaFetch<Record<string, unknown>>(`/v1/cinema/${safeId}`, DEFAULT_TTL_MS, 4000);
        const cleanTitle = String(meta['title'] ?? '')
          .replace(/\[[^\]]*\]/g, '')
          .replace(/\bs\d+\s*-\s*s\d+\b/gi, '')
          .trim();
        if (cleanTitle) {
          const matches = await fetchAnayaSearch(cleanTitle, 'anime');
          const bestAnime = matches.find((m) => m.sourceKind === 'anime');
          if (bestAnime) {
            const fallbackLang: SubOrDub = subOrDub === 'hindi' ? 'sub' : subOrDub;
            const fb = await fetchAnayaWatch(bestAnime.id, episode, fallbackLang);
            if (fb.sources.length > 0) {
              return {
                ...fb,
                animeId: id,
                subOrDub: fallbackLang,
                note:
                  subOrDub === 'hindi'
                    ? 'MovieBox Hindi direct stream is temporarily unavailable upstream. Playing matched anime Sub stream instead.'
                    : 'Direct MovieBox stream is temporarily unavailable upstream. Playing matched anime stream instead.',
              };
            }
          }
        }
      } catch {
        // Return clean empty message below
      }
    }

    return {
      animeId: id,
      episode,
      subOrDub,
      defaultServerIdx: 0,
      sources,
      subtitles: [],
      availableLanguages: ['sub', 'dub', 'hindi'],
      offlinePermitted: false,
      note:
        sources.length === 0
          ? 'Direct streaming is temporarily unavailable for this title. Please try an anime series from Home or Explore.'
          : undefined,
    };
  }

  const raw = await anayaFetch<Record<string, unknown>>(
    `/v1/anime/${safeId}/watch?episode=${episode}&subOrDub=${subOrDub}`,
    WATCH_TTL_MS,
    subOrDub === 'hindi' ? 7000 : 3500,
  ).catch(() => ({sources: [], defaultServerIdx: 0, moviebox: null} as Record<string, unknown>));

  const sources: WatchSource[] = [];
  if (Array.isArray(raw['sources'])) {
    for (const [idx, s] of (raw['sources'] as Record<string, unknown>[]).entries()) {
      let url = typeof s['url'] === 'string' ? s['url'] : '';
      if (url.startsWith('/')) url = `${baseUrl}${url}`;
      const safe = sanitizeHttpUrl(url);
      if (!safe) continue;
      sources.push({
        id: String(s['id'] ?? `srv-${idx + 1}`),
        serverName: String(s['serverName'] ?? `Server ${idx + 1}`),
        type: String(s['type'] ?? 'iframe'),
        url: safe,
        quality: String(s['quality'] ?? 'auto'),
        subOrDub: String(s['subOrDub'] ?? subOrDub),
        sandboxMode: typeof s['sandboxMode'] === 'string' ? s['sandboxMode'] : undefined,
      });
    }
  }

  // Prioritize direct MP4/HLS sources first (so SUB/DUB use our custom HTML5/HLS player
  // whenever upstream provides them), embeddable iframes second, and XFO-denied hosts last.
  if (sources.length > 1) {
    const direct: WatchSource[] = [];
    const embeddable: WatchSource[] = [];
    const newTabOnly: WatchSource[] = [];
    for (const s of sources) {
      const t = s.type.toLowerCase();
      if (t === 'mp4' || t === 'hls' || t === 'm3u8') {
        direct.push(s);
        continue;
      }
      let isDenied = false;
      try {
        const h = new URL(s.url).hostname.toLowerCase();
        isDenied = h === 'vidfast.vc' || h.endsWith('.vidfast.vc');
      } catch {
        isDenied = false;
      }
      if (isDenied) newTabOnly.push(s);
      else embeddable.push(s);
    }
    const reordered = [...direct, ...embeddable, ...newTabOnly];
    sources.length = 0;
    for (let i = 0; i < reordered.length; i++) {
      const s = reordered[i];
      sources.push({
        ...s,
        serverName: /^Server \d+$/i.test(s.serverName) ? `Server ${i + 1}` : s.serverName,
      });
    }
  }

  // Fast fallback if upstream /watch timed out or failed for al:<id> sub/dub
  if (sources.length === 0) {
    const instantUrl = buildInstantShonenEmbedUrl(id, episode, subOrDub, {autoplay: true});
    if (instantUrl) {
      sources.push({
        id: 'srv-instant',
        serverName: 'Server 1',
        type: 'iframe',
        url: instantUrl,
        quality: 'auto',
        subOrDub,
        sandboxMode: 'compatible',
      });
    }
  }

  // Surface auto-matched direct moviebox streams when provided by gateway
  const moviebox = raw['moviebox'];
  if (moviebox && typeof moviebox === 'object') {
    const mbObj = moviebox as Record<string, unknown>;
    const mbStreams = Array.isArray(mbObj['streams']) ? (mbObj['streams'] as Record<string, unknown>[]) : [];
    for (const [idx, s] of mbStreams.entries()) {
      let url = typeof s['url'] === 'string' ? s['url'] : typeof s['proxyUrl'] === 'string' ? s['proxyUrl'] : '';
      if (url.startsWith('/')) url = `${baseUrl}${url}`;
      const safe = sanitizeHttpUrl(url);
      if (!safe) continue;
      sources.push({
        id: `direct-${idx + 1}`,
        serverName: `Direct HD ${s['quality'] ? String(s['quality']) : idx + 1}`,
        type: String(s['type'] ?? 'mp4'),
        url: safe,
        quality: String(s['quality'] ?? 'auto'),
        subOrDub,
      });
    }
  }

  let hindiCatalogAvailable = false;
  let hindiStatus: WatchResponse['hindiStatus'];
  if (subOrDub === 'hindi') {
    if (sources.length > 0) {
      hindiCatalogAvailable = true;
      hindiStatus = 'available';
    } else {
      try {
        const meta = await anayaFetch<Record<string, unknown>>(`/v1/anime/${safeId}`, DEFAULT_TTL_MS, 2500);
        const title = String(meta['title'] ?? '').trim();
        if (title) {
          const match = await anayaFetch<Record<string, unknown>>(
            `/v1/cinema/match?title=${encodeURIComponent(title)}`,
            DEFAULT_TTL_MS,
            2500,
          );
          const tracks = Array.isArray(match['audioTracks'])
            ? (match['audioTracks'] as Record<string, unknown>[])
            : [];
          hindiCatalogAvailable = tracks.some((t) => String(t['lang'] ?? '').toLowerCase() === 'hindi');
        }
      } catch {
        // Leave hindiCatalogAvailable false if match endpoint times out
      }
      hindiStatus = hindiCatalogAvailable ? 'upstream_offline' : 'not_listed';
    }
  }

  return {
    animeId: id,
    episode,
    subOrDub,
    defaultServerIdx: Number(raw['defaultServerIdx'] ?? 0),
    sources,
    subtitles: [],
    availableLanguages: ['sub', 'dub', 'hindi'],
    offlinePermitted: false,
    hindiCatalogAvailable,
    hindiStatus,
    note:
      sources.length === 0 && subOrDub === 'hindi'
        ? hindiCatalogAvailable
          ? 'Hindi audio is listed for this anime, but the Hindi stream server is temporarily unavailable right now. Switch to Sub or English Dub to keep watching.'
          : 'No Hindi audio stream is currently available for this episode. Switch to Sub or English Dub to keep watching.'
        : sources.length === 0
          ? 'No stream is currently available for this episode and audio track.'
          : undefined,
  };
}

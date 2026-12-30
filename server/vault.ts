import {and, desc, eq, ilike, inArray, or, sql} from 'drizzle-orm';
import {db} from '../src/db/index.ts';
import {anime, animeGenres, episodes, genres} from '../src/db/schema.ts';
import type {AnimeDetail, AnimeSummary, HomeFeed} from '../src/types/aniverse.ts';
import {sanitizeHttpUrl, slugify, synthesizeEpisodes} from '../src/utils/catalog.ts';

function normalizeScore(score: number | null | undefined): number {
  if (typeof score !== 'number' || !Number.isFinite(score) || score <= 0) return 0;
  return score > 10 ? Number((score / 10).toFixed(1)) : Number(score.toFixed(1));
}

function buildVaultSlug(externalId: string, title: string): string {
  const base = slugify(title) || 'title';
  const idPart = externalId.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
  return `${base.slice(0, 80)}-${idPart.slice(0, 32)}`;
}

async function ensureGenresLinked(animeDbId: number, genreNames: string[]): Promise<void> {
  const unique = Array.from(
    new Set(genreNames.map((g) => g.trim()).filter((g) => g.length > 0 && g.length <= 40)),
  ).slice(0, 12);

  for (const name of unique) {
    const gSlug = slugify(name);
    if (!gSlug) continue;
    await db
      .insert(genres)
      .values({name, slug: gSlug})
      .onConflictDoNothing({target: genres.slug});

    const [gRow] = await db.select({id: genres.id}).from(genres).where(eq(genres.slug, gSlug));
    if (gRow) {
      await db
        .insert(animeGenres)
        .values({animeId: animeDbId, genreId: gRow.id})
        .onConflictDoNothing({target: [animeGenres.animeId, animeGenres.genreId]});
    }
  }
}

export async function upsertAnimeSummariesToVault(
  items: AnimeSummary[],
  opts?: {featuredIds?: Set<string>},
): Promise<number> {
  let savedCount = 0;
  for (const item of items) {
    if (!item.id || !item.title || item.id.startsWith('custom:')) continue;
    try {
      const slug = buildVaultSlug(item.id, item.title);
      const isFeatured = Boolean(opts?.featuredIds?.has(item.id) || item.isFeatured);
      const [row] = await db
        .insert(anime)
        .values({
          externalId: item.id,
          slug,
          title: item.title.slice(0, 200),
          altTitle: item.titleJapanese ? item.titleJapanese.slice(0, 200) : null,
          synopsis: (item.synopsis ?? '').slice(0, 3000),
          posterUrl: sanitizeHttpUrl(item.posterUrl),
          bannerUrl: sanitizeHttpUrl(item.bannerUrl),
          studio: '',
          releaseYear: item.year ?? null,
          contentRating: item.genres.includes('Thriller') ? 'TV-MA' : 'TV-14',
          mediaType: item.mediaType === 'movie' ? 'movie' : 'series',
          format: (item.format ?? (item.mediaType === 'movie' ? 'MOVIE' : 'TV')).slice(0, 20),
          status: (item.status ?? 'RELEASING').slice(0, 30),
          episodesCount: item.episodesCount ?? 0,
          durationMinutes: item.durationMinutes ?? 24,
          score: normalizeScore(item.score),
          languages: (item.languages ?? 'Japanese, English').slice(0, 200),
          subtitlesAvailable: 'English',
          isFeatured,
          isPublished: true,
          isFreeTier: true,
          sourceProvider: item.sourceKind === 'cinema' ? 'anaya-cinema' : 'anaya',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: anime.externalId,
          set: {
            title: item.title.slice(0, 200),
            altTitle: item.titleJapanese ? item.titleJapanese.slice(0, 200) : null,
            synopsis: sql`CASE WHEN LENGTH(${item.synopsis ?? ''}) > 0 THEN ${(item.synopsis ?? '').slice(0, 3000)} ELSE ${anime.synopsis} END`,
            posterUrl: sanitizeHttpUrl(item.posterUrl),
            bannerUrl: sanitizeHttpUrl(item.bannerUrl),
            releaseYear: item.year ?? null,
            mediaType: item.mediaType === 'movie' ? 'movie' : 'series',
            format: (item.format ?? (item.mediaType === 'movie' ? 'MOVIE' : 'TV')).slice(0, 20),
            status: (item.status ?? 'RELEASING').slice(0, 30),
            episodesCount: item.episodesCount ?? 0,
            score: normalizeScore(item.score),
            isFeatured: isFeatured ? true : sql`${anime.isFeatured}`,
            updatedAt: new Date(),
          },
        })
        .returning({id: anime.id});

      if (row) {
        savedCount++;
        if (item.genres.length > 0) {
          await ensureGenresLinked(row.id, item.genres);
        }
      }
    } catch (err) {
      console.error(`Vault upsert failed for ${item.id}:`, err);
    }
  }
  return savedCount;
}

export async function upsertAnimeDetailToVault(detail: AnimeDetail): Promise<{animeSaved: boolean; episodesSaved: number}> {
  if (!detail.id || detail.id.startsWith('custom:')) {
    return {animeSaved: false, episodesSaved: 0};
  }
  try {
    const slug = buildVaultSlug(detail.id, detail.title);
    const [row] = await db
      .insert(anime)
      .values({
        externalId: detail.id,
        slug,
        title: detail.title.slice(0, 200),
        altTitle: detail.titleJapanese ? detail.titleJapanese.slice(0, 200) : null,
        synopsis: (detail.synopsis ?? '').slice(0, 3000),
        posterUrl: sanitizeHttpUrl(detail.posterUrl),
        bannerUrl: sanitizeHttpUrl(detail.bannerUrl),
        studio: detail.studios.join(', ').slice(0, 120),
        releaseYear: detail.year ?? null,
        contentRating: (detail.contentRating ?? 'TV-14').slice(0, 20),
        mediaType: detail.mediaType === 'movie' ? 'movie' : 'series',
        format: (detail.format ?? 'TV').slice(0, 20),
        status: (detail.status ?? 'RELEASING').slice(0, 30),
        episodesCount: detail.episodesCount ?? detail.episodes.length,
        durationMinutes: detail.durationMinutes ?? 24,
        score: normalizeScore(detail.score),
        languages: (detail.languages ?? 'Japanese, English').slice(0, 200),
        subtitlesAvailable: (detail.availableSubtitles ?? ['English']).join(', ').slice(0, 200),
        isFeatured: Boolean(detail.isFeatured),
        isPublished: true,
        isFreeTier: true,
        sourceProvider: detail.sourceKind === 'cinema' ? 'anaya-cinema' : 'anaya',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: anime.externalId,
        set: {
          title: detail.title.slice(0, 200),
          altTitle: detail.titleJapanese ? detail.titleJapanese.slice(0, 200) : null,
          synopsis: (detail.synopsis ?? '').slice(0, 3000),
          posterUrl: sanitizeHttpUrl(detail.posterUrl),
          bannerUrl: sanitizeHttpUrl(detail.bannerUrl),
          studio: detail.studios.join(', ').slice(0, 120),
          releaseYear: detail.year ?? null,
          contentRating: (detail.contentRating ?? 'TV-14').slice(0, 20),
          episodesCount: detail.episodesCount ?? detail.episodes.length,
          score: normalizeScore(detail.score),
          subtitlesAvailable: (detail.availableSubtitles ?? ['English']).join(', ').slice(0, 200),
          updatedAt: new Date(),
        },
      })
      .returning({id: anime.id});

    if (!row) return {animeSaved: false, episodesSaved: 0};

    if (detail.genres.length > 0) {
      await ensureGenresLinked(row.id, detail.genres);
    }

    let episodesSaved = 0;
    const epSlice = detail.episodes.slice(0, 150);
    for (const ep of epSlice) {
      const safeStream = sanitizeHttpUrl(ep.directStreamUrl ?? null);
      await db
        .insert(episodes)
        .values({
          animeId: row.id,
          episodeNumber: ep.number,
          title: ep.title.slice(0, 200),
          description: (ep.description ?? '').slice(0, 1000),
          thumbnailUrl: sanitizeHttpUrl(ep.thumbnailUrl ?? detail.bannerUrl ?? detail.posterUrl),
          durationSeconds: Math.max(60, ep.durationSeconds || 1440),
          releaseDate: ep.releaseDate ?? null,
          isAvailable: ep.isAvailable,
          streamUrl: safeStream,
        })
        .onConflictDoUpdate({
          target: [episodes.animeId, episodes.episodeNumber],
          set: {
            title: ep.title.slice(0, 200),
            description: (ep.description ?? '').slice(0, 1000),
            thumbnailUrl: sanitizeHttpUrl(ep.thumbnailUrl ?? detail.bannerUrl ?? detail.posterUrl),
            durationSeconds: Math.max(60, ep.durationSeconds || 1440),
            releaseDate: ep.releaseDate ?? null,
            // Preserve admin-attached direct streamUrl when refreshing metadata from API
            streamUrl: safeStream ?? sql`${episodes.streamUrl}`,
          },
        });
      episodesSaved++;
    }

    return {animeSaved: true, episodesSaved};
  } catch (err) {
    console.error(`Vault detail upsert failed for ${detail.id}:`, err);
    return {animeSaved: false, episodesSaved: 0};
  }
}

export function mapVaultRowToSummary(
  row: typeof anime.$inferSelect,
  genreNames: string[] = [],
): AnimeSummary {
  const sourceKind =
    row.sourceProvider === 'custom'
      ? 'custom'
      : row.sourceProvider === 'anaya-cinema'
        ? 'cinema'
        : 'anime';
  return {
    id: row.externalId,
    title: row.title,
    titleJapanese: row.altTitle,
    posterUrl: sanitizeHttpUrl(row.posterUrl),
    bannerUrl: sanitizeHttpUrl(row.bannerUrl),
    synopsis: row.synopsis,
    genres: genreNames.length > 0 ? genreNames : row.format ? [row.format] : [],
    format: row.format,
    mediaType: row.mediaType === 'movie' ? 'movie' : 'series',
    year: row.releaseYear,
    score: row.score,
    status: row.status,
    episodesCount: row.episodesCount,
    durationMinutes: row.durationMinutes,
    languages: row.languages,
    sourceKind,
    isFeatured: row.isFeatured,
    isFreeTier: row.isFreeTier,
  };
}

async function getGenresMap(animeIds: number[]): Promise<Map<number, string[]>> {
  const map = new Map<number, string[]>();
  if (animeIds.length === 0) return map;
  const rows = await db
    .select({
      animeId: animeGenres.animeId,
      name: genres.name,
    })
    .from(animeGenres)
    .innerJoin(genres, eq(animeGenres.genreId, genres.id))
    .where(inArray(animeGenres.animeId, animeIds));
  for (const r of rows) {
    const list = map.get(r.animeId) ?? [];
    list.push(r.name);
    map.set(r.animeId, list);
  }
  return map;
}

export async function getVaultHomeFeed(): Promise<HomeFeed> {
  const allRows = await db
    .select()
    .from(anime)
    .where(eq(anime.isPublished, true))
    .orderBy(desc(anime.isFeatured), desc(anime.score), desc(anime.updatedAt))
    .limit(80);

  const gMap = await getGenresMap(allRows.map((r) => r.id));
  const mapped = allRows.map((r) => mapVaultRowToSummary(r, gMap.get(r.id) ?? []));

  const customCatalog = mapped.filter((m) => m.sourceKind === 'custom');
  const hero = mapped.filter((m) => m.isFeatured).slice(0, 6);
  const movies = mapped.filter((m) => m.mediaType === 'movie' || m.sourceKind === 'cinema');
  const series = mapped.filter((m) => m.mediaType !== 'movie');
  const genreRows = await db.select({name: genres.name}).from(genres).limit(16);

  return {
    hero: hero.length > 0 ? hero : mapped.slice(0, 6),
    trending: series.slice(0, 14),
    popular: [...series].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 12),
    airing: series.filter((s) => (s.status ?? '').toUpperCase().includes('RELEASING')).slice(0, 8),
    genres:
      genreRows.length > 0
        ? genreRows.map((g) => g.name)
        : ['Action', 'Adventure', 'Romance', 'Comedy', 'Fantasy', 'Thriller', 'Mystery', 'Sci-Fi', 'Sports', 'Slice of Life'],
    cinemaFeatured: movies.slice(0, 14),
    customCatalog,
    servingFromVault: true,
  };
}

export async function getVaultBrowse(params: {
  page: number;
  limit: number;
  genre?: string;
  format?: string;
  year?: string;
}): Promise<{results: AnimeSummary[]; hasMore: boolean; servingFromVault: boolean}> {
  const offset = (params.page - 1) * params.limit;
  const conditions = [eq(anime.isPublished, true)];
  if (params.format === 'MOVIE') {
    conditions.push(eq(anime.mediaType, 'movie'));
  }
  if (params.year && Number.isInteger(Number(params.year))) {
    conditions.push(eq(anime.releaseYear, Number(params.year)));
  }

  let rows = await db
    .select()
    .from(anime)
    .where(and(...conditions))
    .orderBy(desc(anime.score), desc(anime.updatedAt))
    .limit(params.limit + 1)
    .offset(offset);

  const gMap = await getGenresMap(rows.map((r) => r.id));
  let mapped = rows.map((r) => mapVaultRowToSummary(r, gMap.get(r.id) ?? []));
  if (params.genre) {
    const gLower = params.genre.toLowerCase();
    mapped = mapped.filter((m) => m.genres.some((g) => g.toLowerCase() === gLower));
  }

  return {
    results: mapped.slice(0, params.limit),
    hasMore: rows.length > params.limit,
    servingFromVault: true,
  };
}

export async function getVaultDetail(externalId: string): Promise<AnimeDetail | null> {
  const [row] = await db
    .select()
    .from(anime)
    .where(and(eq(anime.externalId, externalId), eq(anime.isPublished, true)));
  if (!row) return null;

  const [epRows, gMap] = await Promise.all([
    db
      .select()
      .from(episodes)
      .where(and(eq(episodes.animeId, row.id), eq(episodes.isAvailable, true)))
      .orderBy(episodes.episodeNumber),
    getGenresMap([row.id]),
  ]);

  const base = mapVaultRowToSummary(row, gMap.get(row.id) ?? []);
  return {
    ...base,
    studios: row.studio ? row.studio.split(',').map((s) => s.trim()).filter(Boolean) : [],
    contentRating: row.contentRating,
    availableSubtitles: row.subtitlesAvailable.split(',').map((s) => s.trim()).filter(Boolean),
    recommendations: [],
    relations: [],
    seasons: [
      {
        id: row.externalId,
        seasonNumber: 1,
        label: 'S1',
        title: row.title,
        episodesCount: epRows.length || row.episodesCount,
        year: row.releaseYear,
      },
    ],
    episodes:
      epRows.length > 0
        ? epRows.map((e) => ({
            number: e.episodeNumber,
            seasonNumber: 1,
            title: e.title,
            description: e.description,
            thumbnailUrl: sanitizeHttpUrl(e.thumbnailUrl ?? row.bannerUrl ?? row.posterUrl),
            durationSeconds: e.durationSeconds,
            releaseDate: e.releaseDate,
            isAvailable: e.isAvailable,
            directStreamUrl: sanitizeHttpUrl(e.streamUrl),
          }))
        : synthesizeEpisodes(
            row.episodesCount,
            row.durationMinutes,
            row.bannerUrl ?? row.posterUrl,
            row.mediaType === 'movie' ? 'movie' : 'series',
          ),
  };
}

export async function findVaultEpisodeStream(
  externalId: string,
  episodeNumber: number,
): Promise<string | null> {
  const [row] = await db
    .select({id: anime.id})
    .from(anime)
    .where(and(eq(anime.externalId, externalId), eq(anime.isPublished, true)));
  if (!row) return null;
  const [ep] = await db
    .select({streamUrl: episodes.streamUrl})
    .from(episodes)
    .where(
      and(
        eq(episodes.animeId, row.id),
        eq(episodes.episodeNumber, episodeNumber),
        eq(episodes.isAvailable, true),
      ),
    );
  return sanitizeHttpUrl(ep?.streamUrl ?? null);
}

export async function searchVaultAnime(params: {
  search?: string;
  source?: string;
  limit?: number;
}) {
  const conditions = [];
  if (params.search?.trim()) {
    const pattern = `%${params.search.trim()}%`;
    conditions.push(or(ilike(anime.title, pattern), ilike(anime.studio, pattern)));
  }
  if (params.source === 'custom') {
    conditions.push(eq(anime.sourceProvider, 'custom'));
  } else if (params.source === 'anaya') {
    conditions.push(or(eq(anime.sourceProvider, 'anaya'), eq(anime.sourceProvider, 'anaya-cinema')));
  }

  return db
    .select()
    .from(anime)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(anime.isFeatured), desc(anime.updatedAt))
    .limit(Math.min(200, params.limit ?? 100));
}

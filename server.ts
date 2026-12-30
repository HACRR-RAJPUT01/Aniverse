import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'path';
import {and, desc, eq, isNull, or, sql} from 'drizzle-orm';
import {z} from 'zod';
import {createServer as createViteServer} from 'vite';
import {db} from './src/db/index.ts';
import {
  adminRoles,
  anime,
  contentLicences,
  downloads,
  episodes,
  notifications,
  profiles,
  ratings,
  streamingProviders,
  users,
  watchHistory,
  watchlist,
} from './src/db/schema.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  fetchAnayaBrowse,
  fetchAnayaDetail,
  fetchAnayaHome,
  fetchAnayaSearch,
  fetchAnayaWatch,
  isAnayaConfigured,
} from './server/anaya.ts';
import {
  findVaultEpisodeStream,
  getVaultBrowse,
  getVaultDetail,
  getVaultHomeFeed,
  searchVaultAnime,
  upsertAnimeDetailToVault,
  upsertAnimeSummariesToVault,
} from './server/vault.ts';
import {sanitizeHttpUrl, slugify, synthesizeEpisodes} from './src/utils/catalog.ts';
import {
  adminAnimeCreateSchema,
  adminAnimeUpdateSchema,
  buildCspDirectives,
  checkAdminUserUpdate,
  stripUndefinedFields,
} from './src/utils/security.ts';
import type {AnimeDetail, AnimeSummary, SubOrDub} from './src/types/aniverse.ts';

const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  const allowPreviewIframe = process.env['ALLOW_PREVIEW_IFRAME'] === 'true';
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: buildCspDirectives({isProduction, allowPreviewIframe}),
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: {policy: 'cross-origin'},
      frameguard: isProduction && !allowPreviewIframe ? {action: 'sameorigin'} : false,
    }),
  );

  app.use(express.json({limit: '1mb'}));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: {error: 'Too many requests. Please slow down.'},
  });
  app.use('/api', apiLimiter);

  // Health endpoint (zero secrets leaked)
  app.get('/api/health', (_req, res) => {
    res.json({status: 'ok', service: 'aniverse'});
  });

  // Safely decode route params without crashing on malformed '%' sequences
  function safeDecodeParam(value: unknown): string | null {
    const raw = String(value ?? '');
    if (!raw) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }

  function escapeLikePattern(input: string): string {
    return input.replace(/[\\%_]/g, '\\$&');
  }

  // Helper to convert PostgreSQL anime row to AnimeSummary while preserving source kind
  function mapDbAnime(row: typeof anime.$inferSelect): AnimeSummary {
    const sourceKind: AnimeSummary['sourceKind'] =
      row.sourceProvider === 'anaya-cinema'
        ? 'cinema'
        : row.sourceProvider === 'anaya'
          ? 'anime'
          : 'custom';
    return {
      id: row.externalId,
      title: row.title,
      titleJapanese: row.altTitle,
      posterUrl: sanitizeHttpUrl(row.posterUrl),
      bannerUrl: sanitizeHttpUrl(row.bannerUrl),
      synopsis: row.synopsis,
      genres: row.format ? [row.format] : [],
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

  // ---- PUBLIC CATALOG ROUTES (Proxied via backend — API key never leaves server) ----

  app.get('/api/anime/home', async (_req: Request, res: Response) => {
    try {
      const [anayaData, customRows] = await Promise.all([
        isAnayaConfigured()
          ? fetchAnayaHome().catch((err) => {
              console.error('ANAYA home error:', err);
              return null;
            })
          : Promise.resolve(null),
        db
          .select()
          .from(anime)
          .where(and(eq(anime.isPublished, true), eq(anime.sourceProvider, 'custom')))
          .orderBy(desc(anime.isFeatured), desc(anime.updatedAt))
          .limit(20)
          .catch(() => []),
      ]);

      // If ANAYA API is down or unconfigured, seamlessly serve from our stored PostgreSQL Vault!
      if (!anayaData || (anayaData.hero.length === 0 && anayaData.trending.length === 0)) {
        const vaultFeed = await getVaultHomeFeed().catch(() => null);
        if (vaultFeed && (vaultFeed.hero.length > 0 || vaultFeed.trending.length > 0)) {
          res.json(vaultFeed);
          return;
        }
      }

      const safeAnaya = anayaData ?? {hero: [], trending: [], popular: [], airing: [], genres: [], cinemaFeatured: []};
      const customCatalog = customRows.map(mapDbAnime);

      // Fire-and-forget background mirror into PostgreSQL Vault so covers/descriptions persist
      if (anayaData && (anayaData.hero.length > 0 || anayaData.trending.length > 0)) {
        const featuredIds = new Set(anayaData.hero.map((h) => h.id));
        const allToMirror = [
          ...anayaData.hero,
          ...anayaData.trending.slice(0, 14),
          ...anayaData.popular.slice(0, 12),
          ...anayaData.airing.slice(0, 8),
          ...anayaData.cinemaFeatured.slice(0, 10),
        ];
        void upsertAnimeSummariesToVault(allToMirror, {featuredIds}).catch(() => undefined);
      }

      res.json({
        ...safeAnaya,
        customCatalog,
        hero: safeAnaya.hero.length > 0 ? safeAnaya.hero : customCatalog.slice(0, 5),
        genres:
          safeAnaya.genres.length > 0
            ? safeAnaya.genres
            : ['Action', 'Adventure', 'Romance', 'Comedy', 'Fantasy', 'Thriller', 'Mystery', 'Sci-Fi', 'Sports', 'Slice of Life'],
        servingFromVault: !anayaData,
      });
    } catch (error) {
      console.error('Home feed error:', error);
      res.status(500).json({error: 'Unable to load home feed right now.'});
    }
  });

  app.get('/api/anime/browse', async (req: Request, res: Response) => {
    try {
      const page = Math.max(1, Number(req.query['page'] ?? 1) || 1);
      const limit = Math.min(48, Math.max(1, Number(req.query['limit'] ?? 24) || 24));
      const genre = typeof req.query['genre'] === 'string' ? req.query['genre'] : undefined;
      const sort = typeof req.query['sort'] === 'string' ? req.query['sort'] : undefined;
      const format = typeof req.query['format'] === 'string' ? req.query['format'] : undefined;
      const year = typeof req.query['year'] === 'string' ? req.query['year'] : undefined;
      const status = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;

      try {
        const data = await fetchAnayaBrowse({page, limit, genre, sort, format, year, status});
        if (data.results.length > 0) {
          void upsertAnimeSummariesToVault(data.results.slice(0, 24)).catch(() => undefined);
        }
        res.json(data);
      } catch {
        const fallback = await getVaultBrowse({page, limit, genre, format, year});
        res.json(fallback);
      }
    } catch (error) {
      console.error('Browse error:', error);
      res.status(502).json({error: 'Unable to browse anime catalog right now.'});
    }
  });

  app.get('/api/search', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const typeParam = typeof req.query['type'] === 'string' ? req.query['type'] : 'all';
      const type = typeParam === 'anime' || typeParam === 'cinema' ? typeParam : 'all';

      if (!q) {
        res.json({query: '', results: []});
        return;
      }

      const escapedPattern = `%${escapeLikePattern(q.toLowerCase())}%`;
      const [remoteResults, localRows, unpublishedRows] = await Promise.all([
        isAnayaConfigured() ? fetchAnayaSearch(q, type).catch(() => []) : Promise.resolve([]),
        db
          .select()
          .from(anime)
          .where(and(eq(anime.isPublished, true), sql`LOWER(${anime.title}) LIKE ${escapedPattern} ESCAPE '\\'`))
          .limit(10)
          .catch(() => []),
        db
          .select({externalId: anime.externalId})
          .from(anime)
          .where(eq(anime.isPublished, false))
          .catch(() => []),
      ]);

      const hiddenIds = new Set(unpublishedRows.map((r) => r.externalId));

      // Deduplicate by ID, hide unpublished titles, and prefer live remote metadata over Vault fallback
      const seen = new Set<string>();
      const merged: AnimeSummary[] = [];
      for (const item of [...remoteResults, ...localRows.map(mapDbAnime)]) {
        if (!item.id || seen.has(item.id) || hiddenIds.has(item.id)) continue;
        if (type === 'anime' && item.sourceKind === 'cinema') continue;
        if (type === 'cinema' && item.sourceKind !== 'cinema') continue;
        seen.add(item.id);
        merged.push(item);
      }
      res.json({query: q, results: merged});
    } catch (error) {
      console.error('Search error:', error);
      res.status(500).json({error: 'Search is temporarily unavailable.'});
    }
  });

  app.get('/api/anime/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = safeDecodeParam(req.params['id']);
      if (!id) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }

      // Check local PostgreSQL catalog first for custom entries and unpublished suppression
      let detail: AnimeDetail | null = null;
      if (id.startsWith('custom:')) {
        const [row] = await db
          .select()
          .from(anime)
          .where(and(eq(anime.externalId, id), eq(anime.isPublished, true)));
        if (!row) {
          res.status(404).json({error: 'Anime not found.'});
          return;
        }
        const epRows = await db
          .select()
          .from(episodes)
          .where(and(eq(episodes.animeId, row.id), eq(episodes.isAvailable, true)))
          .orderBy(episodes.episodeNumber);

        detail = {
          ...mapDbAnime(row),
          studios: row.studio ? [row.studio] : [],
          contentRating: row.contentRating,
          availableSubtitles: row.subtitlesAvailable.split(',').map((s) => s.trim()).filter(Boolean),
          recommendations: [],
          relations: [],
          seasons: [{id, seasonNumber: 1, label: 'S1', title: row.title, episodesCount: epRows.length || row.episodesCount, year: row.releaseYear}],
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
              : synthesizeEpisodes(row.episodesCount, row.durationMinutes, row.bannerUrl ?? row.posterUrl, row.mediaType === 'movie' ? 'movie' : 'series'),
        };
      } else {
        const [dbMeta] = await db
          .select({id: anime.id, isPublished: anime.isPublished})
          .from(anime)
          .where(eq(anime.externalId, id))
          .catch(() => []);
        if (dbMeta && !dbMeta.isPublished) {
          res.status(404).json({error: 'Anime not found.'});
          return;
        }
        try {
          detail = await fetchAnayaDetail(id);
          // Filter out any episodes marked unavailable in DB
          if (dbMeta) {
            const unavailableRows = await db
              .select({episodeNumber: episodes.episodeNumber})
              .from(episodes)
              .where(and(eq(episodes.animeId, dbMeta.id), eq(episodes.isAvailable, false)))
              .catch(() => []);
            if (unavailableRows.length > 0) {
              const hiddenEps = new Set(unavailableRows.map((u) => u.episodeNumber));
              detail = {...detail, episodes: detail.episodes.filter((e) => !hiddenEps.has(e.number))};
            }
          }
          // Persist full metadata + episodes into PostgreSQL Vault asynchronously
          void upsertAnimeDetailToVault(detail).catch(() => undefined);
        } catch {
          detail = await getVaultDetail(id);
          if (!detail) {
            res.status(404).json({error: 'Anime not found in catalog or vault.'});
            return;
          }
        }
      }

      // Attach AniVerse platform rating and current user rating
      const [agg] = await db
        .select({avg: sql<number>`AVG(${ratings.score})`})
        .from(ratings)
        .where(eq(ratings.animeExternalId, id))
        .catch(() => [{avg: null}]);

      let userRating: number | null = null;
      if (req.authUser) {
        const [mine] = await db
          .select({score: ratings.score})
          .from(ratings)
          .where(and(eq(ratings.userId, req.authUser.id), eq(ratings.animeExternalId, id)))
          .catch(() => []);
        userRating = mine?.score ?? null;
      }

      res.json({
        ...detail,
        averagePlatformRating: agg?.avg ? Number(Number(agg.avg).toFixed(1)) : null,
        userRating,
      });
    } catch (error) {
      console.error('Detail error:', error);
      res.status(502).json({error: 'Unable to load anime details right now.'});
    }
  });

  app.get('/api/anime/:id/watch', async (req: Request, res: Response) => {
    try {
      const id = safeDecodeParam(req.params['id']);
      if (!id) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }
      const episodeNum = Math.max(1, Number(req.query['episode'] ?? 1) || 1);
      const seasonNum = Math.max(0, Number(req.query['season'] ?? 0) || 0);
      const langRaw = String(req.query['subOrDub'] ?? 'sub').toLowerCase();
      const subOrDub: SubOrDub = langRaw === 'dub' ? 'dub' : langRaw === 'hindi' ? 'hindi' : 'sub';

      // Custom DB anime direct stream check (published anime & available episode only)
      if (id.startsWith('custom:')) {
        const [row] = await db
          .select()
          .from(anime)
          .where(and(eq(anime.externalId, id), eq(anime.isPublished, true)));
        if (!row) {
          res.status(404).json({error: 'Anime not found.'});
          return;
        }
        const [ep] = await db
          .select()
          .from(episodes)
          .where(
            and(
              eq(episodes.animeId, row.id),
              eq(episodes.episodeNumber, episodeNum),
              eq(episodes.isAvailable, true),
            ),
          );
        if (!ep) {
          res.status(404).json({error: 'Episode not available.'});
          return;
        }
        const directUrl = sanitizeHttpUrl(ep.streamUrl);
        res.json({
          animeId: id,
          episode: episodeNum,
          subOrDub,
          defaultServerIdx: 0,
          sources: directUrl
            ? [{id: 'custom-1', serverName: 'AniVerse Direct', type: directUrl.includes('.m3u8') ? 'hls' : 'mp4', url: directUrl, quality: 'auto', subOrDub}]
            : [],
          subtitles: [],
          availableLanguages: ['sub', 'dub'],
          offlinePermitted: Boolean(directUrl),
          note: directUrl ? undefined : 'No authorised stream URL is attached to this episode yet.',
        });
        return;
      }

      // Block watch access if this title is unpublished or this episode is marked unavailable in DB
      const [dbAnime] = await db
        .select({id: anime.id, isPublished: anime.isPublished})
        .from(anime)
        .where(eq(anime.externalId, id))
        .catch(() => []);
      if (dbAnime && !dbAnime.isPublished) {
        res.status(404).json({error: 'Anime not found.'});
        return;
      }
      if (dbAnime) {
        const [dbEp] = await db
          .select({isAvailable: episodes.isAvailable})
          .from(episodes)
          .where(and(eq(episodes.animeId, dbAnime.id), eq(episodes.episodeNumber, episodeNum)))
          .catch(() => []);
        if (dbEp && !dbEp.isAvailable) {
          res.status(404).json({error: 'Episode is currently unavailable.'});
          return;
        }
      }

      // Check stored direct authorised stream URL in PostgreSQL Vault first (plays even if API is down)
      const vaultDirectUrl = await findVaultEpisodeStream(id, episodeNum).catch(() => null);
      if (vaultDirectUrl) {
        res.json({
          animeId: id,
          episode: episodeNum,
          subOrDub,
          defaultServerIdx: 0,
          sources: [
            {
              id: 'vault-direct-1',
              serverName: 'AniVerse Vault HD',
              type: vaultDirectUrl.includes('.m3u8') ? 'hls' : 'mp4',
              url: vaultDirectUrl,
              quality: 'auto',
              subOrDub,
            },
          ],
          subtitles: [],
          availableLanguages: ['sub', 'dub', 'hindi'],
          offlinePermitted: true,
        });
        return;
      }

      const data = await fetchAnayaWatch(id, episodeNum, subOrDub, seasonNum);
      res.json(data);
    } catch (error) {
      console.error('Watch endpoint error:', error);
      res.status(502).json({error: 'Unable to fetch playback sources right now.'});
    }
  });

  // Public global announcements (or merged with personal notifications if signed in)
  app.get('/api/notifications', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = req.authUser
        ? await db
            .select()
            .from(notifications)
            .where(or(isNull(notifications.userId), eq(notifications.userId, req.authUser.id)))
            .orderBy(desc(notifications.createdAt))
            .limit(40)
        : await db
            .select()
            .from(notifications)
            .where(isNull(notifications.userId))
            .orderBy(desc(notifications.createdAt))
            .limit(20);

      res.json({
        notifications: rows.map((n) => ({
          id: n.id,
          category: n.category,
          title: n.title,
          body: n.body,
          targetPath: n.targetPath,
          isRead: n.isRead,
          isGlobal: n.userId === null,
          createdAt: n.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error('Notifications error:', error);
      res.status(500).json({error: 'Failed to load notifications.'});
    }
  });

  // ---- AUTH & PROFILE ROUTES ----

  app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const [prof] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, req.authUser!.id));

      res.json({
        user: {
          ...req.authUser!,
          bio: prof?.bio ?? '',
          preferredLanguage: prof?.preferredLanguage ?? 'sub',
          preferredQuality: prof?.preferredQuality ?? 'auto',
          autoplayNext: prof?.autoplayNext ?? true,
          notifyNewEpisodes: prof?.notifyNewEpisodes ?? true,
          notifyFollowedUpdates: prof?.notifyFollowedUpdates ?? true,
          notifyAnnouncements: prof?.notifyAnnouncements ?? true,
          notifyAccount: prof?.notifyAccount ?? true,
        },
      });
    } catch (error) {
      console.error('Get me error:', error);
      res.status(500).json({error: 'Failed to load profile.'});
    }
  });

  const profileSchema = z.object({
    username: z.string().min(2).max(40).optional(),
    bio: z.string().max(280).optional(),
    preferredLanguage: z.enum(['sub', 'dub', 'hindi']).optional(),
    preferredQuality: z.enum(['auto', '1080p', '720p', '480p']).optional(),
    autoplayNext: z.boolean().optional(),
    notifyNewEpisodes: z.boolean().optional(),
    notifyFollowedUpdates: z.boolean().optional(),
    notifyAnnouncements: z.boolean().optional(),
    notifyAccount: z.boolean().optional(),
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = profileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid profile fields.'});
        return;
      }
      const {username, ...prefs} = parsed.data;
      if (username) {
        await db
          .update(users)
          .set({username: username.trim(), updatedAt: new Date()})
          .where(eq(users.id, req.authUser!.id));
      }
      if (Object.keys(prefs).length > 0) {
        await db
          .insert(profiles)
          .values({userId: req.authUser!.id, ...prefs})
          .onConflictDoUpdate({
            target: profiles.userId,
            set: {...prefs, updatedAt: new Date()},
          });
      }
      res.json({ok: true});
    } catch (error) {
      console.error('Update profile error:', error);
      res.status(500).json({error: 'Failed to update profile.'});
    }
  });

  // ---- USER LIBRARY / WATCHLIST ----

  app.get('/api/library', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(watchlist)
        .where(eq(watchlist.userId, req.authUser!.id))
        .orderBy(desc(watchlist.updatedAt));
      res.json({items: rows});
    } catch (error) {
      console.error('Get library error:', error);
      res.status(500).json({error: 'Failed to load library.'});
    }
  });

  const watchlistSchema = z.object({
    animeExternalId: z.string().min(1).max(120),
    title: z.string().min(1).max(200),
    posterUrl: z.string().max(1000).nullable().optional(),
    mediaType: z.enum(['series', 'movie']).default('series'),
    status: z.enum(['watchlist', 'watching', 'completed', 'plan_to_watch', 'favourite']).default('watchlist'),
    isFavourite: z.boolean().optional(),
    episodesTotal: z.number().int().min(0).max(5000).nullable().optional(),
    year: z.number().int().min(1900).max(2100).nullable().optional(),
    score: z.number().min(0).max(100).nullable().optional(),
  });

  app.post('/api/library', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = watchlistSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid library payload.'});
        return;
      }
      const d = parsed.data;
      const [row] = await db
        .insert(watchlist)
        .values({
          userId: req.authUser!.id,
          animeExternalId: d.animeExternalId,
          title: d.title,
          posterUrl: sanitizeHttpUrl(d.posterUrl ?? null),
          mediaType: d.mediaType,
          status: d.status,
          isFavourite: d.isFavourite ?? d.status === 'favourite',
          episodesTotal: d.episodesTotal ?? 0,
          year: d.year ?? null,
          score: d.score ?? 0,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [watchlist.userId, watchlist.animeExternalId],
          set: {
            title: d.title,
            posterUrl: sanitizeHttpUrl(d.posterUrl ?? null),
            status: d.status,
            isFavourite: d.isFavourite ?? d.status === 'favourite',
            updatedAt: new Date(),
          },
        })
        .returning();

      res.json({item: row});
    } catch (error) {
      console.error('Upsert library error:', error);
      res.status(500).json({error: 'Failed to update library.'});
    }
  });

  app.delete('/api/library/:animeId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const animeId = safeDecodeParam(req.params['animeId']);
      if (!animeId) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }
      await db
        .delete(watchlist)
        .where(and(eq(watchlist.userId, req.authUser!.id), eq(watchlist.animeExternalId, animeId)));
      res.json({ok: true});
    } catch (error) {
      console.error('Delete library error:', error);
      res.status(500).json({error: 'Failed to remove item from library.'});
    }
  });

  // ---- WATCH HISTORY ----

  app.get('/api/history', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(watchHistory)
        .where(eq(watchHistory.userId, req.authUser!.id))
        .orderBy(desc(watchHistory.watchedAt))
        .limit(40);
      res.json({items: rows});
    } catch (error) {
      console.error('Get history error:', error);
      res.status(500).json({error: 'Failed to load watch history.'});
    }
  });

  const historySchema = z.object({
    animeExternalId: z.string().min(1).max(120),
    title: z.string().min(1).max(200),
    posterUrl: z.string().max(1000).nullable().optional(),
    seasonNumber: z.number().int().min(1).max(50).default(1),
    episodeNumber: z.number().int().min(1).max(5000).default(1),
    episodeTitle: z.string().min(1).max(200).default('Episode 1'),
    positionSeconds: z.number().int().min(0).max(86400).default(0),
    durationSeconds: z.number().int().min(1).max(86400).default(1440),
    subOrDub: z.enum(['sub', 'dub', 'hindi']).default('sub'),
    completed: z.boolean().optional(),
  });

  app.post('/api/history', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = historySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid watch history payload.'});
        return;
      }
      const d = parsed.data;
      const isCompleted = d.completed ?? d.positionSeconds / Math.max(1, d.durationSeconds) >= 0.9;
      const [row] = await db
        .insert(watchHistory)
        .values({
          userId: req.authUser!.id,
          animeExternalId: d.animeExternalId,
          title: d.title,
          posterUrl: sanitizeHttpUrl(d.posterUrl ?? null),
          seasonNumber: d.seasonNumber,
          episodeNumber: d.episodeNumber,
          episodeTitle: d.episodeTitle,
          positionSeconds: d.positionSeconds,
          durationSeconds: d.durationSeconds,
          subOrDub: d.subOrDub,
          completed: isCompleted,
          watchedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [watchHistory.userId, watchHistory.animeExternalId, watchHistory.episodeNumber],
          set: {
            positionSeconds: d.positionSeconds,
            durationSeconds: d.durationSeconds,
            subOrDub: d.subOrDub,
            completed: isCompleted,
            watchedAt: new Date(),
          },
        })
        .returning();

      res.json({item: row});
    } catch (error) {
      console.error('Save history error:', error);
      res.status(500).json({error: 'Failed to save watch progress.'});
    }
  });

  // ---- USER RATINGS ----

  const ratingSchema = z.object({
    score: z.number().int().min(1).max(10),
    review: z.string().max(600).optional(),
  });

  app.post('/api/anime/:id/rate', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = safeDecodeParam(req.params['id']);
      if (!id) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }
      const parsed = ratingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Rating must be between 1 and 10.'});
        return;
      }
      await db
        .insert(ratings)
        .values({
          userId: req.authUser!.id,
          animeExternalId: id,
          score: parsed.data.score,
          review: parsed.data.review ?? '',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [ratings.userId, ratings.animeExternalId],
          set: {score: parsed.data.score, review: parsed.data.review ?? '', updatedAt: new Date()},
        });
      res.json({ok: true, score: parsed.data.score});
    } catch (error) {
      console.error('Rate error:', error);
      res.status(500).json({error: 'Failed to save rating.'});
    }
  });

  // ---- DOWNLOADS (Authorised offline queue architecture) ----

  app.get('/api/downloads', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(downloads)
        .where(eq(downloads.userId, req.authUser!.id))
        .orderBy(desc(downloads.createdAt));
      res.json({items: rows});
    } catch (error) {
      console.error('Get downloads error:', error);
      res.status(500).json({error: 'Failed to load downloads.'});
    }
  });

  const downloadSchema = z.object({
    animeExternalId: z.string().min(1).max(120),
    title: z.string().min(1).max(200),
    posterUrl: z.string().max(1000).nullable().optional(),
    episodeNumber: z.number().int().min(1).max(5000).default(1),
    episodeTitle: z.string().min(1).max(200).default('Episode 1'),
    quality: z.enum(['480p', '720p', '1080p']).default('720p'),
    language: z.enum(['sub', 'dub', 'hindi']).default('sub'),
  });

  app.post('/api/downloads', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = downloadSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid download request.'});
        return;
      }
      const d = parsed.data;
      // Only permit offline downloads when provider/licence explicitly allows them
      const isPermitted = d.animeExternalId.startsWith('custom:');
      const sizeMb = d.quality === '1080p' ? 420 : d.quality === '720p' ? 240 : 120;

      const [row] = await db
        .insert(downloads)
        .values({
          userId: req.authUser!.id,
          animeExternalId: d.animeExternalId,
          title: d.title,
          posterUrl: sanitizeHttpUrl(d.posterUrl ?? null),
          episodeNumber: d.episodeNumber,
          episodeTitle: d.episodeTitle,
          quality: d.quality,
          language: d.language,
          sizeMb: isPermitted ? sizeMb : 0,
          progressPct: 0,
          status: isPermitted ? 'queued' : 'restricted',
          licensePermitted: isPermitted,
        })
        .onConflictDoUpdate({
          target: [downloads.userId, downloads.animeExternalId, downloads.episodeNumber],
          set: {quality: d.quality, language: d.language},
        })
        .returning();

      res.json({item: row});
    } catch (error) {
      console.error('Create download error:', error);
      res.status(500).json({error: 'Failed to queue download.'});
    }
  });

  app.delete('/api/downloads/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({error: 'Invalid download ID.'});
        return;
      }
      await db.delete(downloads).where(and(eq(downloads.id, id), eq(downloads.userId, req.authUser!.id)));
      res.json({ok: true});
    } catch (error) {
      console.error('Delete download error:', error);
      res.status(500).json({error: 'Failed to remove download.'});
    }
  });

  // ---- NOTIFICATIONS READ ----

  app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({error: 'Invalid notification ID.'});
        return;
      }
      await db
        .update(notifications)
        .set({isRead: true})
        .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));
      res.json({ok: true});
    } catch (error) {
      console.error('Mark notification read error:', error);
      res.status(500).json({error: 'Failed to update notification.'});
    }
  });

  // ---- PROTECTED ADMIN DASHBOARD ROUTES ----

  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [
        userCount,
        activeUserCount,
        animeCount,
        episodeCount,
        directCount,
        watchCount,
        wlCount,
        providerCount,
      ] = await Promise.all([
        db.select({c: sql<number>`COUNT(*)`}).from(users),
        db.select({c: sql<number>`COUNT(*)`}).from(users).where(eq(users.isSuspended, false)),
        db.select({c: sql<number>`COUNT(*)`}).from(anime),
        db.select({c: sql<number>`COUNT(*)`}).from(episodes),
        db.select({c: sql<number>`COUNT(*)`}).from(episodes).where(sql`${episodes.streamUrl} IS NOT NULL AND ${episodes.streamUrl} <> ''`),
        db.select({c: sql<number>`COUNT(*)`}).from(watchHistory),
        db.select({c: sql<number>`COUNT(*)`}).from(watchlist),
        db.select({c: sql<number>`COUNT(*)`}).from(streamingProviders).where(eq(streamingProviders.isActive, true)),
      ]);

      res.json({
        overview: {
          totalUsers: Number(userCount[0]?.c ?? 0),
          activeUsers: Number(activeUserCount[0]?.c ?? 0),
          totalAnime: Number(animeCount[0]?.c ?? 0),
          totalEpisodes: Number(episodeCount[0]?.c ?? 0),
          directStreamsCount: Number(directCount[0]?.c ?? 0),
          totalWatchEvents: Number(watchCount[0]?.c ?? 0),
          totalWatchlistEntries: Number(wlCount[0]?.c ?? 0),
          activeProviders: Number(providerCount[0]?.c ?? 0),
          anayaConfigured: isAnayaConfigured(),
        },
      });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({error: 'Failed to load admin overview.'});
    }
  });

  app.get('/api/admin/anime', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const search = typeof req.query['search'] === 'string' ? req.query['search'] : '';
      const source = typeof req.query['source'] === 'string' ? req.query['source'] : 'all';
      const rows = await searchVaultAnime({search, source, limit: 150});
      res.json({items: rows});
    } catch (error) {
      console.error('Admin list anime error:', error);
      res.status(500).json({error: 'Failed to load anime catalog.'});
    }
  });

  // Protected Vault Sync: pulls Home + Featured Cinema + Browse titles & metadata into PostgreSQL
  app.post('/api/admin/sync', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      if (!isAnayaConfigured()) {
        res.status(400).json({error: 'ANAYA_API_KEY is not configured on the server.'});
        return;
      }

      const [homeData, browseP1, browseP2] = await Promise.all([
        fetchAnayaHome(),
        fetchAnayaBrowse({page: 1, limit: 24, sort: 'trending'}).catch(() => ({results: []})),
        fetchAnayaBrowse({page: 2, limit: 24, sort: 'trending'}).catch(() => ({results: []})),
      ]);

      const featuredIds = new Set(homeData.hero.map((h) => h.id));
      const uniqueMap = new Map<string, AnimeSummary>();
      for (const item of [
        ...homeData.hero,
        ...homeData.trending,
        ...homeData.popular,
        ...homeData.airing,
        ...homeData.cinemaFeatured,
        ...browseP1.results,
        ...browseP2.results,
      ]) {
        if (item.id && !uniqueMap.has(item.id)) {
          uniqueMap.set(item.id, item);
        }
      }

      const allItems = Array.from(uniqueMap.values());
      const syncedAnime = await upsertAnimeSummariesToVault(allItems, {featuredIds});

      // Mirror full episode lists for top 10 featured/trending titles
      let syncedEpisodes = 0;
      const topIds = [...homeData.hero, ...homeData.trending].slice(0, 10).map((i) => i.id);
      const uniqueTopIds = Array.from(new Set(topIds));
      for (const extId of uniqueTopIds) {
        try {
          const detail = await fetchAnayaDetail(extId);
          const r = await upsertAnimeDetailToVault(detail);
          syncedEpisodes += r.episodesSaved;
        } catch {
          // Skip transient upstream detail failure
        }
      }

      const [totalRow] = await db.select({c: sql<number>`COUNT(*)`}).from(anime);
      res.json({
        syncedAnime,
        syncedEpisodes,
        totalStored: Number(totalRow?.c ?? 0),
      });
    } catch (error) {
      console.error('Admin vault sync error:', error);
      res.status(500).json({error: 'Vault sync failed. Please retry in a moment.'});
    }
  });

  app.get('/api/admin/anime/:id/episodes', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const animeId = Number(req.params['id']);
      if (!Number.isInteger(animeId)) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }
      const rows = await db
        .select()
        .from(episodes)
        .where(eq(episodes.animeId, animeId))
        .orderBy(episodes.episodeNumber)
        .limit(200);
      res.json({episodes: rows});
    } catch (error) {
      console.error('Admin list episodes error:', error);
      res.status(500).json({error: 'Failed to load stored episodes.'});
    }
  });

  app.get('/api/admin/export', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [allAnime, allEpisodes] = await Promise.all([
        db.select().from(anime).orderBy(desc(anime.updatedAt)).limit(500),
        db.select().from(episodes).orderBy(episodes.animeId, episodes.episodeNumber).limit(2000),
      ]);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="aniverse-vault-backup.json"');
      res.send(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            totalAnime: allAnime.length,
            totalEpisodes: allEpisodes.length,
            anime: allAnime,
            episodes: allEpisodes,
          },
          null,
          2,
        ),
      );
    } catch (error) {
      console.error('Admin export error:', error);
      res.status(500).json({error: 'Failed to export vault backup.'});
    }
  });

  app.post('/api/admin/anime', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = adminAnimeCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid anime data.'});
        return;
      }
      const d = parsed.data;
      const slug = `${slugify(d.title) || 'anime'}-${Date.now().toString(36)}`;
      const externalId = `custom:${slug}`;
      const [created] = await db
        .insert(anime)
        .values({
          externalId,
          slug,
          title: d.title,
          altTitle: d.altTitle ?? null,
          synopsis: d.synopsis,
          posterUrl: sanitizeHttpUrl(d.posterUrl ?? null),
          bannerUrl: sanitizeHttpUrl(d.bannerUrl ?? null),
          studio: d.studio,
          releaseYear: d.releaseYear ?? null,
          contentRating: d.contentRating,
          mediaType: d.mediaType,
          format: d.format,
          status: d.status,
          episodesCount: d.episodesCount,
          durationMinutes: d.durationMinutes,
          score: d.score,
          languages: d.languages,
          subtitlesAvailable: d.subtitlesAvailable,
          isFeatured: d.isFeatured,
          isPublished: d.isPublished,
          isFreeTier: d.isFreeTier,
          sourceProvider: 'custom',
        })
        .returning();

      res.status(201).json({item: created});
    } catch (error) {
      console.error('Admin create anime error:', error);
      res.status(500).json({error: 'Failed to create anime.'});
    }
  });

  app.patch('/api/admin/anime/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }
      // Separate schema without .default() prevents Zod 4 from overwriting omitted fields
      const parsed = adminAnimeUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid update data.'});
        return;
      }
      const updates = stripUndefinedFields({
        ...parsed.data,
        ...(parsed.data.posterUrl !== undefined ? {posterUrl: sanitizeHttpUrl(parsed.data.posterUrl)} : {}),
        ...(parsed.data.bannerUrl !== undefined ? {bannerUrl: sanitizeHttpUrl(parsed.data.bannerUrl)} : {}),
        updatedAt: new Date(),
      });
      if (Object.keys(updates).length <= 1) {
        res.status(400).json({error: 'No fields provided to update.'});
        return;
      }
      const [updated] = await db
        .update(anime)
        .set(updates)
        .where(eq(anime.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({error: 'Anime not found.'});
        return;
      }
      res.json({item: updated});
    } catch (error) {
      console.error('Admin update anime error:', error);
      res.status(500).json({error: 'Failed to update anime.'});
    }
  });

  app.delete('/api/admin/anime/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }
      await db.delete(anime).where(eq(anime.id, id));
      res.json({ok: true});
    } catch (error) {
      console.error('Admin delete anime error:', error);
      res.status(500).json({error: 'Failed to delete anime.'});
    }
  });

  const adminEpisodeSchema = z.object({
    episodeNumber: z.number().int().min(1).max(5000),
    title: z.string().min(1).max(200),
    description: z.string().max(1000).default(''),
    streamUrl: z.string().max(1000).nullable().optional(),
    durationSeconds: z.number().int().min(60).max(20000).default(1440),
    releaseDate: z.string().max(40).nullable().optional(),
  });

  app.post('/api/admin/anime/:id/episodes', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const animeId = Number(req.params['id']);
      const parsed = adminEpisodeSchema.safeParse(req.body);
      if (!Number.isInteger(animeId) || !parsed.success) {
        res.status(400).json({error: 'Invalid episode data.'});
        return;
      }
      const d = parsed.data;
      const rawStreamUrl = (d.streamUrl ?? '').trim();
      const safeStreamUrl = rawStreamUrl ? sanitizeHttpUrl(rawStreamUrl) : null;
      if (rawStreamUrl && !safeStreamUrl) {
        res.status(400).json({error: 'Stream URL must be a valid http(s) link.'});
        return;
      }
      const [ep] = await db
        .insert(episodes)
        .values({
          animeId,
          episodeNumber: d.episodeNumber,
          title: d.title,
          description: d.description,
          streamUrl: safeStreamUrl,
          durationSeconds: d.durationSeconds,
          releaseDate: d.releaseDate ?? null,
        })
        .onConflictDoUpdate({
          target: [episodes.animeId, episodes.episodeNumber],
          set: {
            title: d.title,
            description: d.description,
            streamUrl: safeStreamUrl,
            durationSeconds: d.durationSeconds,
          },
        })
        .returning();
      res.status(201).json({episode: ep});
    } catch (error) {
      console.error('Admin add episode error:', error);
      res.status(500).json({error: 'Failed to add episode.'});
    }
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          username: users.username,
          avatarUrl: users.avatarUrl,
          isSuspended: users.isSuspended,
          createdAt: users.createdAt,
          role: adminRoles.role,
        })
        .from(users)
        .leftJoin(adminRoles, eq(users.id, adminRoles.userId))
        .orderBy(desc(users.createdAt))
        .limit(100);

      res.json({
        users: rows.map((r) => ({...r, role: r.role ?? 'user'})),
      });
    } catch (error) {
      console.error('Admin list users error:', error);
      res.status(500).json({error: 'Failed to load users.'});
    }
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({error: 'Invalid user ID.'});
        return;
      }
      const parsed = z.object({isSuspended: z.boolean().optional(), role: z.enum(['user', 'moderator', 'admin']).optional()}).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid user update.'});
        return;
      }

      const [targetUser] = await db
        .select({id: users.id, role: adminRoles.role})
        .from(users)
        .leftJoin(adminRoles, eq(users.id, adminRoles.userId))
        .where(eq(users.id, id));
      if (!targetUser) {
        res.status(404).json({error: 'User not found.'});
        return;
      }

      const check = checkAdminUserUpdate({
        actorId: req.authUser!.id,
        actorRole: req.authUser!.role,
        targetId: targetUser.id,
        targetRole: targetUser.role ?? 'user',
        nextRole: parsed.data.role,
        nextSuspended: parsed.data.isSuspended,
      });
      if (!check.allowed) {
        res.status(check.status).json({error: check.error});
        return;
      }

      if (typeof parsed.data.isSuspended === 'boolean') {
        await db.update(users).set({isSuspended: parsed.data.isSuspended, updatedAt: new Date()}).where(eq(users.id, id));
      }
      if (parsed.data.role) {
        await db
          .insert(adminRoles)
          .values({userId: id, role: parsed.data.role, grantedBy: req.authUser!.email})
          .onConflictDoUpdate({target: adminRoles.userId, set: {role: parsed.data.role}});
      }
      res.json({ok: true});
    } catch (error) {
      console.error('Admin update user error:', error);
      res.status(500).json({error: 'Failed to update user.'});
    }
  });

  app.get('/api/admin/providers', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [providerRows, licenceRows] = await Promise.all([
        db.select().from(streamingProviders).orderBy(streamingProviders.id),
        db.select().from(contentLicences).orderBy(desc(contentLicences.createdAt)).limit(50),
      ]);
      res.json({providers: providerRows, licences: licenceRows});
    } catch (error) {
      console.error('Admin providers error:', error);
      res.status(500).json({error: 'Failed to load providers.'});
    }
  });

  app.patch('/api/admin/providers/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({error: 'Invalid provider ID.'});
        return;
      }
      const parsed = z
        .object({
          isActive: z.boolean().optional(),
          supportsOfflineDownload: z.boolean().optional(),
          supportsHindi: z.boolean().optional(),
          supportsDub: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid provider update.'});
        return;
      }
      const [updated] = await db
        .update(streamingProviders)
        .set(parsed.data)
        .where(eq(streamingProviders.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({error: 'Provider not found.'});
        return;
      }
      res.json({provider: updated});
    } catch (error) {
      console.error('Admin update provider error:', error);
      res.status(500).json({error: 'Failed to update provider.'});
    }
  });

  app.post('/api/admin/announcements', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          title: z.string().min(2).max(140),
          body: z.string().min(2).max(500),
          targetPath: z.string().max(120).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid announcement.'});
        return;
      }
      const [note] = await db
        .insert(notifications)
        .values({
          userId: null,
          category: 'announcement',
          title: parsed.data.title,
          body: parsed.data.body,
          targetPath: parsed.data.targetPath ?? '/explore',
        })
        .returning();
      res.status(201).json({notification: note});
    } catch (error) {
      console.error('Create announcement error:', error);
      res.status(500).json({error: 'Failed to publish announcement.'});
    }
  });

  // Return JSON 404 for unknown /api/* routes instead of SPA index.html
  app.all('/api/*', (_req, res) => {
    res.status(404).json({error: 'API route not found.'});
  });

  // ---- FRONTEND SERVING ----
  if (!isProduction) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AniVerse server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'path';
import {createServer as createViteServer} from 'vite';
import {
  fetchAnayaBrowse,
  fetchAnayaDetail,
  fetchAnayaHome,
  fetchAnayaSearch,
  fetchAnayaWatch,
  isAnayaConfigured,
} from './server/anaya.ts';
import {buildCspDirectives} from './src/utils/security.ts';
import type {SubOrDub} from './src/types/aniverse.ts';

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
    res.json({
      status: 'ok',
      service: 'aniverse',
      storage: 'firebase-firestore',
      catalogConfigured: isAnayaConfigured(),
    });
  });

  function safeDecodeParam(value: unknown): string | null {
    const raw = String(value ?? '');
    if (!raw) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }

  // ---- PUBLIC CATALOG PROXY ROUTES (ANAYA_API_KEY never leaves the server) ----
  // All user accounts, watchlists, history, downloads, ratings, Vault titles,
  // announcements, and provider toggles live in Firebase Cloud Firestore.

  app.get('/api/anime/home', async (_req: Request, res: Response) => {
    try {
      const anayaData = isAnayaConfigured()
        ? await fetchAnayaHome().catch((err) => {
            console.error('ANAYA home error:', err);
            return null;
          })
        : null;

      const safeAnaya = anayaData ?? {
        hero: [],
        trending: [],
        popular: [],
        airing: [],
        genres: [],
        cinemaFeatured: [],
      };

      res.json({
        ...safeAnaya,
        customCatalog: [],
        genres:
          safeAnaya.genres.length > 0
            ? safeAnaya.genres
            : [
                'Action',
                'Adventure',
                'Romance',
                'Comedy',
                'Fantasy',
                'Thriller',
                'Mystery',
                'Sci-Fi',
                'Sports',
                'Slice of Life',
              ],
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

      const data = await fetchAnayaBrowse({page, limit, genre, sort, format, year, status});
      res.json(data);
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

      const results = isAnayaConfigured()
        ? await fetchAnayaSearch(q, type).catch(() => [])
        : [];
      res.json({query: q, results});
    } catch (error) {
      console.error('Search error:', error);
      res.status(500).json({error: 'Search is temporarily unavailable.'});
    }
  });

  app.get('/api/anime/:id', async (req: Request, res: Response) => {
    try {
      const id = safeDecodeParam(req.params['id']);
      if (!id) {
        res.status(400).json({error: 'Invalid anime ID.'});
        return;
      }
      if (id.startsWith('custom:')) {
        res.status(404).json({error: 'Custom title is stored in Firestore.'});
        return;
      }
      const detail = await fetchAnayaDetail(id);
      res.json({...detail, averagePlatformRating: null, userRating: null});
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

      if (id.startsWith('custom:')) {
        res.json({
          animeId: id,
          episode: episodeNum,
          subOrDub,
          defaultServerIdx: 0,
          sources: [],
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

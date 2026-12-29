import 'dotenv/config';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import {
  handleAuthProviders,
  handleDeleteAccount,
  handleGitHubCallback,
  handleGitHubStart,
  handleGoogleCallback,
  handleGoogleStart,
  handleLogin,
  handleLogout,
  handleMe,
  handleRegister,
  handleUpdateFavorites,
  handleUpdateHistory,
} from './auth.js';
import { fetchAniListMangaFallback } from './fallback.js';
import {
  type CatalogCategory,
  type ChapterSummary,
  type MangaStatusFilter,
  fetchChapterPageImage,
  fetchChapterPages,
  fetchCoverImage,
  fetchGenreTags,
  fetchHomeShelves,
  fetchMangaChapters,
  fetchMangaDetail,
  fetchMangaList,
  fetchMangaRecommendations,
} from './mangadex.js';
import {
  fetchExternalSpanishChapters,
  fetchExternalSpanishPages,
  hasExternalSpanishProvider,
} from './providers/externalEs.js';
import { fetchMangaPillChapters, fetchMangaPillPages } from './providers/mangapill.js';
import { fetchWeebCentralChapters, fetchWeebCentralPages } from './providers/weebcentral.js';
import { createRateLimiter, securityHeaders } from './security.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders);

const authStrictLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 15,
  message: 'Too many authentication attempts. Please try again later.',
});
const oauthLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 30,
  message: 'Too many auth requests. Please try again later.',
});
const favoritesLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 60,
  message: 'Too many favorites updates. Please slow down.',
});
const historyLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 120,
  message: 'Too many history updates. Please slow down.',
});
const imageLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 400,
  message: 'Too many image requests.',
});
const apiGeneralLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 240,
  message: 'Too many requests. Please slow down.',
});

const VALID_CATEGORIES = new Set<CatalogCategory>([
  'popular',
  'hits',
  'latest',
  'featured',
  'ranking',
]);

const VALID_STATUSES = new Set<MangaStatusFilter>(['ongoing', 'completed', 'hiatus']);

const ALLOWED_IMAGE_HOST_SUFFIXES = [
  'readdetectiveconan.com',
  'mangapill.com',
  'mangadex.org',
  'mangadex.network',
  'planeptune.us',
  'lowee.us',
  'leanbox.us',
  'lastation.us',
  'weebcentral.com',
  'compsci88.com',
  'ongoing.pm',
  'imgchest.com',
];

function isAllowedImageHost(hostname: string): boolean {
  return ALLOWED_IMAGE_HOST_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
  );
}

const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
  : true;

app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

app.get('/api/auth/providers', handleAuthProviders);
app.get('/api/auth/google/start', oauthLimiter, handleGoogleStart);
app.get('/api/auth/google/callback', oauthLimiter, handleGoogleCallback);
app.get('/api/auth/github/start', oauthLimiter, handleGitHubStart);
app.get('/api/auth/github/callback', oauthLimiter, handleGitHubCallback);
app.post('/api/auth/register', authStrictLimiter, handleRegister);
app.post('/api/auth/login', authStrictLimiter, handleLogin);
app.post('/api/auth/logout', handleLogout);
app.get('/api/auth/me', handleMe);
app.put('/api/auth/favorites', favoritesLimiter, handleUpdateFavorites);
app.put('/api/auth/history', historyLimiter, handleUpdateHistory);
app.delete('/api/auth/account', oauthLimiter, handleDeleteAccount);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'koma-backend' });
});

app.get('/api/home', apiGeneralLimiter, async (_req, res) => {
  try {
    const shelves = await fetchHomeShelves();
    res.json({ data: shelves });
  } catch (error) {
    console.error('Error fetching home shelves:', error);
    res.status(502).json({ error: 'Failed to fetch home shelves' });
  }
});

app.get('/api/genres', apiGeneralLimiter, async (_req, res) => {
  try {
    const genres = await fetchGenreTags();
    res.json({ data: genres });
  } catch (error) {
    console.error('Error fetching genres:', error);
    res.status(502).json({ error: 'Failed to fetch genres from MangaDex' });
  }
});

app.get('/api/manga', apiGeneralLimiter, async (req, res) => {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
    const categoryRaw = typeof req.query.category === 'string' ? req.query.category : 'popular';
    const statusRaw = typeof req.query.status === 'string' ? req.query.status : undefined;
    const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
    const letter = typeof req.query.letter === 'string' ? req.query.letter : undefined;

    const category = VALID_CATEGORIES.has(categoryRaw as CatalogCategory)
      ? (categoryRaw as CatalogCategory)
      : 'popular';
    const status =
      statusRaw && VALID_STATUSES.has(statusRaw as MangaStatusFilter)
        ? (statusRaw as MangaStatusFilter)
        : undefined;

    const result = await fetchMangaList({
      query,
      page,
      limit,
      category,
      status,
      genre,
      letter,
    });
    res.json(result);
  } catch (error) {
    console.error('MangaDex catalog failed, trying AniList fallback:', error);
    try {
      const query = typeof req.query.q === 'string' ? req.query.q : undefined;
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
      const fallback = await fetchAniListMangaFallback(query, page, limit);
      res.json({ ...fallback, source: 'anilist-fallback' });
    } catch (fallbackError) {
      console.error('Fallback catalog also failed:', fallbackError);
      res.status(502).json({ error: 'Failed to fetch manga from all sources' });
    }
  }
});

app.get('/api/manga/:id', apiGeneralLimiter, async (req, res) => {
  try {
    const mangaId = String(req.params.id);
    const uiLang = req.query.uiLang === 'es' ? 'es' : 'en';
    const detail = await fetchMangaDetail(mangaId, uiLang);
    res.json({ data: detail });
  } catch (error) {
    console.error('Error fetching manga detail:', error);
    res.status(502).json({ error: 'Failed to fetch manga detail from MangaDex' });
  }
});

app.get('/api/manga/:id/recommendations', apiGeneralLimiter, async (req, res) => {
  try {
    const recs = await fetchMangaRecommendations(String(req.params.id));
    res.json({ data: recs });
  } catch (error) {
    console.error('Error fetching manga recommendations:', error);
    res.status(502).json({ error: 'Failed to fetch recommendations' });
  }
});

function mergeChapters(
  primary: ChapterSummary[],
  backups: ChapterSummary[][],
  order: 'asc' | 'desc'
): ChapterSummary[] {
  const byNumber = new Map<string, ChapterSummary>();

  const consider = (ch: ChapterSummary) => {
    const key = ch.chapter ? `ch:${Number(ch.chapter)}` : `id:${ch.id}`;
    const existing = byNumber.get(key);
    if (!existing) {
      byNumber.set(key, ch);
      return;
    }
    const existingReadable = !existing.externalUrl;
    const currentReadable = !ch.externalUrl;
    if (currentReadable && !existingReadable) {
      byNumber.set(key, ch);
    }
  };

  for (const ch of primary) consider(ch);
  for (const list of backups) {
    for (const ch of list) consider(ch);
  }

  const merged = Array.from(byNumber.values());
  merged.sort((a, b) => {
    const na = Number(a.chapter ?? 0);
    const nb = Number(b.chapter ?? 0);
    return order === 'asc' ? na - nb : nb - na;
  });
  return merged;
}

app.get('/api/manga/:id/chapters', apiGeneralLimiter, async (req, res) => {
  try {
    const mangaId = String(req.params.id);
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';
    const order = req.query.order === 'desc' ? 'desc' : 'asc';
    const queryTitle = typeof req.query.title === 'string' ? req.query.title.trim() : '';

    // 1. Primary provider: MangaDex
    let mdResult = await fetchMangaChapters(mangaId, lang, order, 500, false);
    if (mdResult.data.length === 0 && lang !== 'all') {
      mdResult = await fetchMangaChapters(mangaId, lang, order, 500, true);
    }

    const mdReadable = mdResult.data.filter((ch) => !ch.externalUrl && ch.pages > 0);
    const hasMissingOrExternal =
      mdReadable.length === 0 ||
      mdResult.data.some((ch) => Boolean(ch.externalUrl)) ||
      lang === 'en' ||
      lang === 'es' ||
      lang === 'all';

    // 2. Complement missing chapters from WeebCentral + MangaPill
    if (hasMissingOrExternal) {
      const candidateTitles: string[] = [];
      if (queryTitle) candidateTitles.push(queryTitle);
      let defaultThumb = mdResult.data[0]?.thumbnailUrl ?? null;

      try {
        const detail = await fetchMangaDetail(mangaId);
        if (detail.title) candidateTitles.push(detail.title);
        candidateTitles.push(...detail.altTitles);
        defaultThumb = defaultThumb ?? detail.coverUrl;
      } catch {
        // Ignore detail lookup failure
      }

      const uniqueTitles = [...new Set(candidateTitles)];
      const backupLists: ChapterSummary[][] = [];
      let esMatched = false;

      // Try external Spanish provider first if configured and user wants ES or All
      if (hasExternalSpanishProvider() && (lang === 'es' || lang === 'all')) {
        for (const candidate of uniqueTitles) {
          try {
            const esChapters = await fetchExternalSpanishChapters(
              candidate,
              order,
              defaultThumb
            );
            if (esChapters.length > 0) {
              backupLists.push(esChapters);
              esMatched = true;
              break;
            }
          } catch {
            // Try next title
          }
        }
      }

      const hasAnySpanish =
        esMatched ||
        mdResult.data.some(
          (ch) =>
            (ch.language === 'es' || ch.language === 'es-la') &&
            !ch.externalUrl &&
            ch.pages > 0
        );

      // Try WeebCentral first, then MangaPill (skip when Spanish-only already has ES chapters)
      if (!(lang === 'es' && hasAnySpanish)) {
        for (const loader of [fetchWeebCentralChapters, fetchMangaPillChapters]) {
          for (const candidate of uniqueTitles) {
            try {
              const chapters = await loader(candidate, order, defaultThumb);
              if (chapters.length > 0) {
                backupLists.push(chapters);
                break;
              }
            } catch {
              // Try next title / provider
            }
          }
        }
      }

      if (backupLists.length > 0) {
        const merged = mergeChapters(mdResult.data, backupLists, order);
        const hasSpanish = merged.some((ch) => ch.language === 'es' || ch.language === 'es-la');
        const hasEnglish = merged.some((ch) => ch.language === 'en');
        const stillNeedsEsFallbackNote =
          lang === 'es' && !hasSpanish && merged.length > 0;
        const resolvedActiveLang =
          lang === 'en' && hasEnglish
            ? 'en'
            : stillNeedsEsFallbackNote
              ? 'en'
              : hasSpanish
                ? 'es'
                : mdResult.activeLanguage;
        const resolvedFallbackFrom =
          lang === 'en' && hasEnglish
            ? null
            : stillNeedsEsFallbackNote
              ? 'es'
              : lang === 'es' && hasSpanish
                ? null
                : mdResult.fallbackFrom;
        res.json({
          data: merged,
          activeLanguage: resolvedActiveLang,
          fallbackFrom: resolvedFallbackFrom,
        });
        return;
      }
    }

    res.json(mdResult);
  } catch (error) {
    console.error('Error fetching manga chapters:', error);
    res.status(502).json({ error: 'Failed to fetch chapters' });
  }
});

app.get('/api/chapter/:id/pages', apiGeneralLimiter, async (req, res) => {
  try {
    const chapterId = String(req.params.id);
    if (chapterId.startsWith('es:')) {
      const pages = await fetchExternalSpanishPages(chapterId);
      res.json({ data: pages });
      return;
    }
    if (chapterId.startsWith('wc:')) {
      const pages = await fetchWeebCentralPages(chapterId);
      res.json({ data: pages });
      return;
    }
    if (chapterId.startsWith('mp:')) {
      const pages = await fetchMangaPillPages(chapterId);
      res.json({ data: pages });
      return;
    }

    const pages = await fetchChapterPages(chapterId);
    res.json({ data: pages });
  } catch (error) {
    console.error('Error fetching chapter pages:', error);
    res.status(502).json({ error: 'Failed to fetch chapter pages' });
  }
});

app.get('/api/chapter/:id/page/:quality/:index', imageLimiter, async (req, res) => {
  try {
    const quality = req.params.quality === 'data' ? 'data' : 'data-saver';
    const index = Number.parseInt(String(req.params.index), 10);
    if (!Number.isFinite(index) || index < 0) {
      res.status(400).end();
      return;
    }

    const upstream = await fetchChapterPageImage(String(req.params.id), quality, index);
    if (!upstream || !upstream.ok) {
      res.status(upstream?.status ?? 404).end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      res.status(502).end();
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buffer);
  } catch (error) {
    console.error('Error proxying chapter page:', error);
    res.status(502).end();
  }
});

app.get('/api/image-proxy', imageLimiter, async (req, res) => {
  try {
    const targetUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const referer = typeof req.query.ref === 'string' ? req.query.ref : '';

    if (!targetUrl) {
      res.status(400).end();
      return;
    }

    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:' || !isAllowedImageHost(parsed.hostname)) {
      res.status(403).end();
      return;
    }

    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        ...(referer ? { Referer: referer } : {}),
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok) {
      res.status(upstream.status).end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      res.status(502).end();
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (error) {
    console.error('Error proxying external chapter image:', error);
    res.status(502).end();
  }
});

app.get('/api/cover/:mangaId/:fileName', imageLimiter, async (req, res) => {
  try {
    const mangaId = String(req.params.mangaId);
    const fileName = String(req.params.fileName);
    if (
      !mangaId ||
      !fileName ||
      mangaId.includes('..') ||
      mangaId.includes('/') ||
      fileName.includes('..') ||
      fileName.includes('/')
    ) {
      res.status(400).end();
      return;
    }
    const size = req.query.size === '512' ? '512' : '256';
    const upstream = await fetchCoverImage(mangaId, fileName, size);

    if (!upstream.ok) {
      res.status(upstream.status).end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      res.status(502).end();
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (error) {
    console.error('Error proxying cover image:', error);
    res.status(502).end();
  }
});

app.listen(PORT, () => {
  console.log(`Koma backend running on http://localhost:${PORT}`);
});

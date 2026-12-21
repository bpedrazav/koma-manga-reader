import cors from 'cors';
import express from 'express';
import { fetchAniListMangaFallback } from './fallback.js';
import {
  type CatalogCategory,
  type MangaStatusFilter,
  fetchChapterPageImage,
  fetchChapterPages,
  fetchCoverImage,
  fetchGenreTags,
  fetchHomeShelves,
  fetchMangaChapters,
  fetchMangaDetail,
  fetchMangaList,
} from './mangadex.js';

const app = express();
const PORT = process.env.PORT || 3001;

const VALID_CATEGORIES = new Set<CatalogCategory>([
  'popular',
  'hits',
  'latest',
  'featured',
  'ranking',
]);

const VALID_STATUSES = new Set<MangaStatusFilter>(['ongoing', 'completed', 'hiatus']);

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'koma-backend' });
});

app.get('/api/home', async (_req, res) => {
  try {
    const shelves = await fetchHomeShelves();
    res.json({ data: shelves });
  } catch (error) {
    console.error('Error fetching home shelves:', error);
    res.status(502).json({ error: 'Failed to fetch home shelves' });
  }
});

app.get('/api/genres', async (_req, res) => {
  try {
    const genres = await fetchGenreTags();
    res.json({ data: genres });
  } catch (error) {
    console.error('Error fetching genres:', error);
    res.status(502).json({ error: 'Failed to fetch genres from MangaDex' });
  }
});

app.get('/api/manga', async (req, res) => {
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

app.get('/api/manga/:id', async (req, res) => {
  try {
    const detail = await fetchMangaDetail(req.params.id);
    res.json({ data: detail });
  } catch (error) {
    console.error('Error fetching manga detail:', error);
    res.status(502).json({ error: 'Failed to fetch manga detail from MangaDex' });
  }
});

app.get('/api/manga/:id/chapters', async (req, res) => {
  try {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';
    const order = req.query.order === 'desc' ? 'desc' : 'asc';
    const allowFallback = req.query.fallback !== '0';
    const result = await fetchMangaChapters(req.params.id, lang, order, 500, allowFallback);
    res.json(result);
  } catch (error) {
    console.error('Error fetching manga chapters:', error);
    res.status(502).json({ error: 'Failed to fetch chapters from MangaDex' });
  }
});

app.get('/api/chapter/:id/pages', async (req, res) => {
  try {
    const pages = await fetchChapterPages(req.params.id);
    res.json({ data: pages });
  } catch (error) {
    console.error('Error fetching chapter pages:', error);
    res.status(502).json({ error: 'Failed to fetch chapter pages from MangaDex' });
  }
});

app.get('/api/chapter/:id/page/:quality/:index', async (req, res) => {
  try {
    const quality = req.params.quality === 'data' ? 'data' : 'data-saver';
    const index = Number.parseInt(req.params.index, 10);
    if (!Number.isFinite(index) || index < 0) {
      res.status(400).end();
      return;
    }

    const upstream = await fetchChapterPageImage(req.params.id, quality, index);
    if (!upstream || !upstream.ok) {
      res.status(upstream?.status ?? 404).end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const buffer = Buffer.from(await upstream.arrayBuffer());

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buffer);
  } catch (error) {
    console.error('Error proxying chapter page:', error);
    res.status(502).end();
  }
});

app.get('/api/cover/:mangaId/:fileName', async (req, res) => {
  try {
    const { mangaId, fileName } = req.params;
    const size = req.query.size === '512' ? '512' : '256';
    const upstream = await fetchCoverImage(mangaId, fileName, size);

    if (!upstream.ok) {
      res.status(upstream.status).end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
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

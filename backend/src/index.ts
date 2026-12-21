import cors from 'cors';
import express from 'express';
import {
  type CatalogCategory,
  type MangaStatusFilter,
  fetchCoverImage,
  fetchGenreTags,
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
    console.error('Error fetching manga list:', error);
    res.status(502).json({ error: 'Failed to fetch manga from MangaDex' });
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
    const order = req.query.order === 'asc' ? 'asc' : 'desc';
    const chapters = await fetchMangaChapters(req.params.id, lang, order);
    res.json({ data: chapters });
  } catch (error) {
    console.error('Error fetching manga chapters:', error);
    res.status(502).json({ error: 'Failed to fetch chapters from MangaDex' });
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

import type { ChapterPagesResult, ChapterSummary } from '../mangadex.js';

const BASE_URL = 'https://weebcentral.com';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function normalizeTitle(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseChapterNumber(label: string): string | null {
  const cleaned = label.replace(/Last Read.*$/i, '').trim();
  const match = cleaned.match(/(\d+(?:\.\d+)?)\s*$/) ?? cleaned.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? String(num) : match[1];
}

function pickBestSeriesId(html: string, query: string): string | null {
  const matches = [...html.matchAll(/href="https:\/\/weebcentral\.com\/series\/([A-Z0-9]+)\/([^"]+)"/g)].map(
    (m) => ({ id: m[1], slug: m[2] })
  );
  if (matches.length === 0) return null;

  const unique = new Map<string, string>();
  for (const m of matches) {
    if (!unique.has(m.id)) unique.set(m.id, m.slug);
  }

  const target = normalizeTitle(query);
  const targetWords = target.split(' ').filter((w) => w.length >= 2);

  for (const [id, slug] of unique.entries()) {
    if (normalizeTitle(slug) === target) return id;
  }

  let bestId: string | null = null;
  let bestScore = 0;

  for (const [id, slug] of unique.entries()) {
    const slugWords = new Set(normalizeTitle(slug).split(' '));
    const matched = targetWords.filter((w) => slugWords.has(w)).length;
    const ratio = targetWords.length > 0 ? matched / targetWords.length : 0;
    if (ratio >= 0.7 && matched > bestScore) {
      bestScore = matched;
      bestId = id;
    }
  }

  return bestId;
}

export async function fetchWeebCentralChapters(
  title: string,
  order: 'asc' | 'desc',
  defaultThumb: string | null
): Promise<ChapterSummary[]> {
  const searchUrl = `${BASE_URL}/search/data?author=&text=${encodeURIComponent(
    title
  )}&sort=Best+Match&order=Descending&official=Any&anime=Any&adult=Any&display_mode=Full+Display`;

  const searchRes = await fetch(searchUrl, {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!searchRes.ok) {
    throw new Error(`WeebCentral search failed: ${searchRes.status}`);
  }

  const searchHtml = await searchRes.text();
  if (searchHtml.includes('Just a moment')) {
    throw new Error('WeebCentral blocked by Cloudflare');
  }

  const seriesId = pickBestSeriesId(searchHtml, title);
  if (!seriesId) return [];

  const listRes = await fetch(`${BASE_URL}/series/${seriesId}/full-chapter-list`, {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!listRes.ok) {
    throw new Error(`WeebCentral chapter list failed: ${listRes.status}`);
  }

  const listHtml = await listRes.text();
  const blocks = [...listHtml.matchAll(/<a href="(\/chapters\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];

  const seen = new Set<string>();
  const chapters: ChapterSummary[] = [];

  for (const m of blocks) {
    const path = m[1];
    const chId = path.split('/chapters/')[1]?.split('/')[0];
    if (!chId || seen.has(chId)) continue;
    seen.add(chId);

    const rawLabel = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const chNum = parseChapterNumber(rawLabel);

    chapters.push({
      id: `wc:${chId}`,
      chapter: chNum,
      volume: null,
      title: chNum ? `Chapter ${chNum}` : rawLabel.replace(/Last Read.*$/i, '').trim(),
      language: 'en',
      pages: 0,
      publishedAt: '',
      scanlationGroup: null,
      externalUrl: null,
      thumbnailUrl: defaultThumb,
    });
  }

  chapters.sort((a, b) => {
    const na = Number(a.chapter ?? 0);
    const nb = Number(b.chapter ?? 0);
    return order === 'asc' ? na - nb : nb - na;
  });

  return chapters;
}

export async function fetchWeebCentralPages(encodedId: string): Promise<ChapterPagesResult> {
  const chId = encodedId.replace(/^wc:/, '');
  const res = await fetch(
    `${BASE_URL}/chapters/${encodeURIComponent(chId)}/images?is_prev=False&current_page=1&reading_style=long_strip`,
    {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!res.ok) {
    throw new Error(`WeebCentral chapter failed: ${res.status}`);
  }

  const html = await res.text();
  const imageUrls = [
    ...new Set(
      [...html.matchAll(/src="(https:\/\/[^"]+)"/g)]
        .map((m) => m[1])
        .filter((u) => !u.includes('/static/'))
    ),
  ];

  return {
    chapterId: encodedId,
    mangaId: null,
    mangaTitle: null,
    chapter: null,
    title: null,
    language: 'en',
    pageCount: imageUrls.length,
    pages: imageUrls.map((url, index) => {
      const proxied = `/api/image-proxy?url=${encodeURIComponent(url)}&ref=${encodeURIComponent(`${BASE_URL}/`)}`;
      return {
        index,
        dataUrl: proxied,
        dataSaverUrl: proxied,
      };
    }),
  };
}

import type { ChapterPagesResult, ChapterSummary } from '../mangadex.js';

const BASE_URL = 'https://mangapill.com';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function normalizeTitle(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseChapterNumber(text: string): string | null {
  const chapterMatch = text.match(/chapter[\s_-]+(\d+(?:\.\d+)?)/i);
  if (chapterMatch) return chapterMatch[1];
  const allNumbers = [...text.matchAll(/(\d+(?:\.\d+)?)/g)];
  return allNumbers.length > 0 ? allNumbers[allNumbers.length - 1][1] : null;
}

function pickBestMangaPath(html: string, query: string): string | null {
  const matches = [...html.matchAll(/href="(\/manga\/\d+\/[^"]+)"/g)].map((m) => m[1]);
  const unique = [...new Set(matches)];
  if (unique.length === 0) return null;

  const target = normalizeTitle(query);
  const targetWords = target.split(' ').filter((w) => w.length >= 2);

  const exact = unique.find((path) => {
    const slug = path.split('/').pop() ?? '';
    return normalizeTitle(slug) === target;
  });
  if (exact) return exact;

  // Require at least all significant words (or >= 60% of them) to match the slug
  let bestPath: string | null = null;
  let bestScore = 0;

  for (const path of unique) {
    const slugNorm = normalizeTitle(path.split('/').pop() ?? '');
    const slugWords = new Set(slugNorm.split(' '));
    const matched = targetWords.filter((w) => slugWords.has(w)).length;
    const ratio = targetWords.length > 0 ? matched / targetWords.length : 0;
    if (ratio >= 0.7 && matched > bestScore) {
      bestScore = matched;
      bestPath = path;
    }
  }

  return bestPath;
}

export async function fetchMangaPillChapters(
  title: string,
  order: 'asc' | 'desc',
  defaultThumb: string | null
): Promise<ChapterSummary[]> {
  const searchUrl = `${BASE_URL}/search?q=${encodeURIComponent(title)}`;
  const searchRes = await fetch(searchUrl, {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!searchRes.ok) {
    throw new Error(`MangaPill search failed: ${searchRes.status}`);
  }

  const searchHtml = await searchRes.text();
  if (searchHtml.includes('Just a moment')) {
    throw new Error('MangaPill blocked by Cloudflare');
  }

  const mangaPath = pickBestMangaPath(searchHtml, title);
  if (!mangaPath) return [];

  const detailRes = await fetch(`${BASE_URL}${mangaPath}`, {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!detailRes.ok) {
    throw new Error(`MangaPill detail failed: ${detailRes.status}`);
  }

  const detailHtml = await detailRes.text();
  const rawChapters = [...detailHtml.matchAll(/href="(\/chapters\/[^"]+)"[^>]*>([^<]+)</g)].map(
    (m) => ({
      path: m[1],
      label: m[2].trim(),
    })
  );

  const seen = new Set<string>();
  const chapters: ChapterSummary[] = [];

  for (const item of rawChapters) {
    if (seen.has(item.path)) continue;
    seen.add(item.path);

    chapters.push({
      id: `mp:${encodeURIComponent(item.path)}`,
      chapter: parseChapterNumber(item.label),
      volume: null,
      title: item.label,
      language: 'en',
      pages: 0,
      publishedAt: '',
      scanlationGroup: 'MangaPill',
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

export async function fetchMangaPillPages(encodedId: string): Promise<ChapterPagesResult> {
  const path = decodeURIComponent(encodedId.replace(/^mp:/, ''));
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`MangaPill chapter failed: ${res.status}`);
  }

  const html = await res.text();
  const imageUrls = [...html.matchAll(/data-src="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => u.startsWith('http'));

  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  const rawTitle = titleMatch ? titleMatch[1].replace(/\s*-\s*Mangapill.*$/i, '').trim() : null;
  const chapterNum = parseChapterNumber(path) ?? (rawTitle ? parseChapterNumber(rawTitle) : null);
  const cleanedMangaTitle = rawTitle
    ? rawTitle.replace(/\s+chapter[\s_-]+[\d.]+.*$/i, '').trim() || rawTitle
    : null;

  return {
    chapterId: encodedId,
    mangaId: null,
    mangaTitle: cleanedMangaTitle,
    chapter: chapterNum,
    title: chapterNum ? `Chapter ${chapterNum}` : null,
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

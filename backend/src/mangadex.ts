const MANGADEX_API = 'https://api.mangadex.org';
const USER_AGENT = 'KomaMangaReader/1.0';

export type CatalogCategory = 'popular' | 'hits' | 'latest' | 'featured' | 'ranking';
export type MangaStatusFilter = 'ongoing' | 'completed' | 'hiatus';

export interface MangaSummary {
  id: string;
  title: string;
  description: string;
  status: string;
  year: number | null;
  coverUrl: string | null;
  tags: string[];
}

export interface MangaListResult {
  data: MangaSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface MangaQueryOptions {
  query?: string;
  page?: number;
  limit?: number;
  category?: CatalogCategory;
  status?: MangaStatusFilter;
  genre?: string;
  letter?: string;
  safeOnly?: boolean;
  excludeTags?: string[];
}

export interface GenreTag {
  id: string;
  name: string;
}

export interface MangaDetail extends MangaSummary {
  author: string | null;
  artist: string | null;
  originalLanguage: string;
  altTitles: string[];
  descriptionNeedsTranslation?: boolean;
}

export interface ChapterSummary {
  id: string;
  chapter: string | null;
  volume: string | null;
  title: string | null;
  language: string;
  pages: number;
  publishedAt: string;
  scanlationGroup: string | null;
  externalUrl: string | null;
  thumbnailUrl: string | null;
}

export interface ChapterFeedResult {
  data: ChapterSummary[];
  activeLanguage: string;
  fallbackFrom: string | null;
}

interface MangaDexRelationship {
  id: string;
  type: string;
  attributes?: {
    fileName?: string;
    name?: string;
  };
}

interface MangaDexManga {
  id: string;
  attributes: {
    title: Record<string, string>;
    altTitles?: Array<Record<string, string>>;
    description: Record<string, string>;
    status: string;
    year: number | null;
    originalLanguage: string;
    tags: Array<{
      attributes: {
        name: Record<string, string>;
      };
    }>;
  };
  relationships: MangaDexRelationship[];
}

interface MangaDexChapter {
  id: string;
  attributes: {
    volume: string | null;
    chapter: string | null;
    title: string | null;
    translatedLanguage: string;
    pages: number;
    publishAt: string;
    externalUrl: string | null;
  };
  relationships: MangaDexRelationship[];
}

let cachedGenres: GenreTag[] | null = null;

function pickLocalizedText(
  map: Record<string, string> | undefined,
  preferredLang: 'en' | 'es' = 'en'
): string {
  if (!map) return '';
  if (preferredLang === 'es') {
    return map.es || map['es-la'] || map.en || map['ja-ro'] || Object.values(map)[0] || '';
  }
  return map.en || map['ja-ro'] || map.es || Object.values(map)[0] || '';
}

function cleanDescription(raw: string): string {
  return raw
    .split(/\r?\n\s*---[\s\S]*|\r?\n\s*\*\*(?:Links|Official|Note|Awards)[\s\S]*/i)[0]
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function buildCoverUrl(mangaId: string, fileName: string | undefined, size: 256 | 512 = 256): string | null {
  if (!fileName) return null;
  const suffix = size === 512 ? '?size=512' : '';
  return `/api/cover/${encodeURIComponent(mangaId)}/${encodeURIComponent(fileName)}${suffix}`;
}

function mapMangaItem(item: MangaDexManga): MangaSummary {
  const coverRel = item.relationships.find((rel) => rel.type === 'cover_art');

  return {
    id: item.id,
    title: pickLocalizedText(item.attributes.title) || 'Untitled',
    description: cleanDescription(
      pickLocalizedText(item.attributes.description)
    ),
    status: item.attributes.status || 'unknown',
    year: item.attributes.year ?? null,
    coverUrl: buildCoverUrl(item.id, coverRel?.attributes?.fileName, 256),
    tags: item.attributes.tags
      .slice(0, 3)
      .map((tag) => pickLocalizedText(tag.attributes.name))
      .filter(Boolean),
  };
}

export async function fetchGenreTags(): Promise<GenreTag[]> {
  if (cachedGenres) return cachedGenres;

  const response = await fetch(`${MANGADEX_API}/manga/tag`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`MangaDex API error: ${response.status} ${response.statusText}`);
  }

  const json = (await response.json()) as {
    data: Array<{
      id: string;
      attributes: {
        group: string;
        name: Record<string, string>;
      };
    }>;
  };

  cachedGenres = json.data
    .filter((tag) => tag.attributes.group === 'genre')
    .map((tag) => ({
      id: tag.id,
      name: pickLocalizedText(tag.attributes.name),
    }))
    .filter((tag) => Boolean(tag.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  return cachedGenres;
}

const rankingCache = new Map<string, { result: MangaListResult; expiresAt: number }>();

async function fetchMainstreamRanking(
  page: number,
  limit: number,
  status?: MangaStatusFilter,
  genre?: string
): Promise<MangaListResult | null> {
  if (status || genre || page > 3) return null;

  const cacheKey = `${page}:${limit}`;
  const cached = rankingCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  try {
    const query = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { total lastPage }
          media(type: MANGA, sort: POPULARITY_DESC, isAdult: false) {
            title { english romaji }
          }
        }
      }
    `;
    const aniRes = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables: { page, perPage: limit } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!aniRes.ok) return null;

    const aniJson = (await aniRes.json()) as {
      data?: {
        Page?: {
          pageInfo?: { total: number; lastPage: number };
          media?: Array<{ title: { english: string | null; romaji: string | null } }>;
        };
      };
    };

    const titles = (aniJson.data?.Page?.media ?? [])
      .map((m) => m.title.english || m.title.romaji)
      .filter((t): t is string => Boolean(t));

    if (titles.length === 0) return null;

    const resolved: MangaSummary[] = [];
    const seenIds = new Set<string>();

    // Resolve in batches of 6 to stay gentle on MangaDex rate limits
    for (let i = 0; i < titles.length; i += 6) {
      const batch = titles.slice(i, i + 6);
      const batchResults = await Promise.all(
        batch.map(async (title) => {
          try {
            const p = new URLSearchParams();
            p.set('title', title);
            p.set('limit', '1');
            p.append('includes[]', 'cover_art');
            p.append('contentRating[]', 'safe');
            p.append('contentRating[]', 'suggestive');
            p.set('hasAvailableChapters', 'true');
            p.set('order[followedCount]', 'desc');

            const r = await fetch(`${MANGADEX_API}/manga?${p.toString()}`, {
              headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
              signal: AbortSignal.timeout(6000),
            });
            if (!r.ok) return null;
            const j = (await r.json()) as { data: MangaDexManga[] };
            return j.data[0] ? mapMangaItem(j.data[0]) : null;
          } catch {
            return null;
          }
        })
      );

      for (const item of batchResults) {
        if (item && !seenIds.has(item.id)) {
          seenIds.add(item.id);
          resolved.push(item);
        }
      }
    }

    if (resolved.length === 0) return null;

    const rawTotal = aniJson.data?.Page?.pageInfo?.total ?? 5000;
    const result: MangaListResult = {
      data: resolved,
      pagination: {
        page,
        limit,
        total: rawTotal,
        totalPages: Math.min(aniJson.data?.Page?.pageInfo?.lastPage ?? 100, 100),
      },
    };
    rankingCache.set(cacheKey, { result, expiresAt: Date.now() + 30 * 60 * 1000 });
    return result;
  } catch {
    return null;
  }
}

export async function fetchMangaList(options: MangaQueryOptions = {}): Promise<MangaListResult> {
  const safeLimit = Math.min(Math.max(Math.floor(options.limit ?? 30) || 30, 1), 100);
  const safePage = Math.max(Math.floor(options.page ?? 1) || 1, 1);
  const maxOffset = Math.max(0, 10000 - safeLimit);
  const offset = Math.min((safePage - 1) * safeLimit, maxOffset);

  if (
    options.category === 'ranking' &&
    !options.query?.trim() &&
    !options.letter?.trim()
  ) {
    const mainstream = await fetchMainstreamRanking(
      safePage,
      safeLimit,
      options.status,
      options.genre
    );
    if (mainstream) return mainstream;
  }

  const params = new URLSearchParams();
  params.append('includes[]', 'cover_art');
  params.append('contentRating[]', 'safe');
  if (!options.safeOnly) {
    params.append('contentRating[]', 'suggestive');
  }
  params.set('hasAvailableChapters', 'true');

  if (options.excludeTags?.length) {
    for (const tagId of options.excludeTags) {
      params.append('excludedTags[]', tagId);
    }
  }

  if (options.status) {
    params.append('status[]', options.status);
  }

  if (options.genre) {
    params.append('includedTags[]', options.genre);
  }

  const trimmedQuery = options.query?.trim();
  const cleanLetter = options.letter?.trim().toUpperCase();
  const hasLetterFilter = Boolean(cleanLetter && /^[A-Z]$/.test(cleanLetter));

  if (trimmedQuery) {
    params.set('title', trimmedQuery);
    params.set('order[relevance]', 'desc');
  } else if (hasLetterFilter && cleanLetter) {
    params.set('title', cleanLetter);
    params.set('order[followedCount]', 'desc');
  } else {
    switch (options.category) {
      case 'hits':
        params.set('order[rating]', 'desc');
        break;
      case 'latest':
        params.set('order[latestUploadedChapter]', 'desc');
        break;
      case 'featured': {
        const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 19);
        params.set('createdAtSince', since);
        params.set('order[followedCount]', 'desc');
        break;
      }
      case 'ranking':
      case 'popular':
      default:
        params.set('order[followedCount]', 'desc');
        break;
    }
  }

  if (hasLetterFilter && cleanLetter && !trimmedQuery) {
    params.set('limit', '100');
    params.set('offset', '0');

    const response = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`MangaDex API error: ${response.status} ${response.statusText}`);
    }

    const json = (await response.json()) as { data: MangaDexManga[] };
    const matched = json.data
      .map(mapMangaItem)
      .filter((m) => m.title.toUpperCase().startsWith(cleanLetter));

    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const pageClamped = Math.min(safePage, totalPages);
    const start = (pageClamped - 1) * safeLimit;

    return {
      data: matched.slice(start, start + safeLimit),
      pagination: {
        page: pageClamped,
        limit: safeLimit,
        total,
        totalPages,
      },
    };
  }

  params.set('limit', String(safeLimit));
  params.set('offset', String(offset));

  const response = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`MangaDex API error: ${response.status} ${response.statusText}`);
  }

  const json = (await response.json()) as {
    data: MangaDexManga[];
    total?: number;
  };

  const rawTotal = typeof json.total === 'number' ? json.total : json.data.length;
  const cappedTotal = Math.min(rawTotal, 10000);
  const totalPages = Math.max(1, Math.ceil(cappedTotal / safeLimit));

  return {
    data: json.data.map(mapMangaItem),
    pagination: {
      page: Math.min(safePage, totalPages),
      limit: safeLimit,
      total: rawTotal,
      totalPages,
    },
  };
}

const esDescriptionCache = new Map<string, string>();
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function isDifferentTranslation(original: string, translated: string): boolean {
  const cleanOrig = original.trim().toLowerCase();
  const cleanTrans = translated.trim().toLowerCase();
  return Boolean(cleanTrans) && cleanTrans !== cleanOrig;
}

function splitIntoChunks(text: string, maxLen = 450): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    if (trimmed.length <= maxLen) {
      chunks.push(trimmed);
      continue;
    }
    const sentences = trimmed.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [trimmed];
    let current = '';
    for (const sentence of sentences) {
      const part = sentence.trim();
      if (!part) continue;
      if (!current) {
        current = part;
      } else if (current.length + 1 + part.length <= maxLen) {
        current = `${current} ${part}`;
      } else {
        chunks.push(current);
        current = part;
      }
    }
    if (current) chunks.push(current);
  }

  return chunks;
}

async function translateViaGtx(snippet: string): Promise<string | null> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(snippet)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json) || !Array.isArray(json[0])) return null;
    const translated = (json[0] as Array<[string?]>).map((part) => part?.[0] ?? '').join('').trim();
    return isDifferentTranslation(snippet, translated) ? translated : null;
  } catch {
    return null;
  }
}

async function translateViaClients5(snippet: string): Promise<string | null> {
  try {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=es&q=${encodeURIComponent(snippet)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json)) return null;
    const translated = json
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (Array.isArray(entry) && typeof entry[0] === 'string') return entry[0];
        return '';
      })
      .join('')
      .trim();
    return isDifferentTranslation(snippet, translated) ? translated : null;
  } catch {
    return null;
  }
}

async function translateViaMyMemory(snippet: string): Promise<string | null> {
  try {
    const chunks = splitIntoChunks(snippet, 450);
    if (chunks.length === 0) return null;
    const results = await Promise.all(
      chunks.map(async (chunk) => {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=en|es`;
        const res = await fetch(url, {
          headers: { 'User-Agent': BROWSER_UA },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return null;
        const json = (await res.json()) as {
          responseStatus?: number;
          responseData?: { translatedText?: string };
        };
        if (json.responseStatus && json.responseStatus >= 400) return null;
        const text = json.responseData?.translatedText?.trim();
        return text || null;
      })
    );
    if (results.some((part) => !part)) return null;
    const joined = (results as string[]).join('\n\n').trim();
    return isDifferentTranslation(snippet, joined) ? joined : null;
  } catch {
    return null;
  }
}

async function translateToSpanish(text: string): Promise<string | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const snippet = trimmed.length > 1500 ? `${trimmed.slice(0, 1500)}...` : trimmed;

  const gtx = await translateViaGtx(snippet);
  if (gtx) return gtx;

  const c5 = await translateViaClients5(snippet);
  if (c5) return c5;

  return translateViaMyMemory(snippet);
}

export async function fetchMangaDetail(
  mangaId: string,
  preferredLang: 'en' | 'es' = 'en'
): Promise<MangaDetail> {
  const params = new URLSearchParams();
  params.append('includes[]', 'cover_art');
  params.append('includes[]', 'author');
  params.append('includes[]', 'artist');

  const response = await fetch(`${MANGADEX_API}/manga/${encodeURIComponent(mangaId)}?${params.toString()}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`MangaDex API error: ${response.status} ${response.statusText}`);
  }

  const json = (await response.json()) as { data: MangaDexManga };
  const item = json.data;
  const coverRel = item.relationships.find((rel) => rel.type === 'cover_art');
  const authorRel = item.relationships.find((rel) => rel.type === 'author');
  const artistRel = item.relationships.find((rel) => rel.type === 'artist');

  const altTitles = (item.attributes.altTitles ?? [])
    .map((entry) => entry.en || entry.es || entry['es-la'])
    .filter((t): t is string => Boolean(t));

  let description = cleanDescription(
    pickLocalizedText(item.attributes.description, preferredLang)
  );
  const hasNativeEsDesc = Boolean(
    item.attributes.description?.es?.trim() || item.attributes.description?.['es-la']?.trim()
  );
  let descriptionNeedsTranslation = false;

  if (preferredLang === 'es' && !hasNativeEsDesc && description) {
    const cachedDesc = esDescriptionCache.get(item.id);
    if (cachedDesc) {
      description = cachedDesc;
    } else {
      const translated = await translateToSpanish(description);
      if (translated) {
        description = translated;
        esDescriptionCache.set(item.id, translated);
      } else {
        descriptionNeedsTranslation = true;
      }
    }
  }

  return {
    id: item.id,
    title: pickLocalizedText(item.attributes.title) || 'Untitled',
    description,
    descriptionNeedsTranslation,
    status: item.attributes.status || 'unknown',
    year: item.attributes.year ?? null,
    originalLanguage: item.attributes.originalLanguage || 'ja',
    author: authorRel?.attributes?.name ?? null,
    artist: artistRel?.attributes?.name ?? null,
    coverUrl: buildCoverUrl(item.id, coverRel?.attributes?.fileName, 512),
    altTitles: [...new Set(altTitles)],
    tags: item.attributes.tags
      .slice(0, 8)
      .map((tag) => pickLocalizedText(tag.attributes.name))
      .filter(Boolean),
  };
}

async function fetchVolumeCoverMap(mangaId: string): Promise<{
  byVolume: Map<string, string>;
  defaultCover: string | null;
}> {
  const byVolume = new Map<string, string>();
  let defaultCover: string | null = null;

  try {
    const res = await fetch(
      `${MANGADEX_API}/cover?manga[]=${encodeURIComponent(mangaId)}&limit=100&order[volume]=desc`,
      {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
      }
    );
    if (!res.ok) return { byVolume, defaultCover };

    const json = (await res.json()) as {
      data: Array<{
        attributes: {
          volume: string | null;
          fileName: string;
        };
      }>;
    };

    for (const cover of json.data) {
      const url = buildCoverUrl(mangaId, cover.attributes.fileName, 256);
      if (!url) continue;
      if (!defaultCover) defaultCover = url;
      if (cover.attributes.volume && !byVolume.has(cover.attributes.volume)) {
        byVolume.set(cover.attributes.volume, url);
      }
    }
  } catch {
    // Non-critical cover lookup
  }

  return { byVolume, defaultCover };
}

async function queryChapterFeed(
  mangaId: string,
  lang: string,
  order: 'asc' | 'desc',
  limit: number
): Promise<MangaDexChapter[]> {
  const buildParams = (offset: number) => {
    const params = new URLSearchParams();
    params.set('limit', String(limit));
    params.set('offset', String(offset));
    params.set('order[chapter]', order);
    params.append('includes[]', 'scanlation_group');
    params.append('contentRating[]', 'safe');
    params.append('contentRating[]', 'suggestive');

    if (lang === 'all') {
      params.append('translatedLanguage[]', 'en');
      params.append('translatedLanguage[]', 'es');
      params.append('translatedLanguage[]', 'es-la');
    } else if (lang === 'es') {
      params.append('translatedLanguage[]', 'es');
      params.append('translatedLanguage[]', 'es-la');
    } else if (lang) {
      params.append('translatedLanguage[]', lang);
    }
    return params;
  };

  const response = await fetch(
    `${MANGADEX_API}/manga/${encodeURIComponent(mangaId)}/feed?${buildParams(0).toString()}`,
    {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    }
  );

  if (!response.ok) {
    throw new Error(`MangaDex API error: ${response.status} ${response.statusText}`);
  }

  const json = (await response.json()) as { data: MangaDexChapter[]; total?: number };
  const results = [...json.data];

  if ((json.total ?? 0) > limit) {
    try {
      const page2 = await fetch(
        `${MANGADEX_API}/manga/${encodeURIComponent(mangaId)}/feed?${buildParams(limit).toString()}`,
        {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/json',
          },
        }
      );
      if (page2.ok) {
        const json2 = (await page2.json()) as { data: MangaDexChapter[] };
        results.push(...json2.data);
      }
    } catch {
      // Ignore second page failure
    }
  }

  return results;
}

export async function fetchMangaChapters(
  mangaId: string,
  lang = 'en',
  order: 'asc' | 'desc' = 'asc',
  limit = 500,
  allowFallback = true
): Promise<ChapterFeedResult> {
  const safeLimit = Math.min(Math.max(limit, 1), 500);
  const [initialChapters, coverMap] = await Promise.all([
    queryChapterFeed(mangaId, lang, order, safeLimit),
    fetchVolumeCoverMap(mangaId),
  ]);

  let rawChapters = initialChapters;
  let activeLanguage = lang;
  let fallbackFrom: string | null = null;

  if (rawChapters.length === 0 && allowFallback && lang !== 'all') {
    const candidates = ['es-la', 'es', 'en', 'all'].filter((c) => c !== lang);
    for (const candidate of candidates) {
      const next = await queryChapterFeed(mangaId, candidate, order, safeLimit);
      if (next.length > 0) {
        rawChapters = next;
        activeLanguage = candidate;
        fallbackFrom = lang;
        break;
      }
    }
  }

  const mapped: ChapterSummary[] = rawChapters.map((ch) => {
    const groupRel = ch.relationships.find((rel) => rel.type === 'scanlation_group');
    const vol = ch.attributes.volume;
    const thumbnailUrl =
      (vol ? coverMap.byVolume.get(vol) : undefined) ?? coverMap.defaultCover;

    return {
      id: ch.id,
      chapter: ch.attributes.chapter,
      volume: vol,
      title: ch.attributes.title || null,
      language: ch.attributes.translatedLanguage,
      pages: ch.attributes.pages,
      publishedAt: ch.attributes.publishAt,
      scanlationGroup: groupRel?.attributes?.name ?? null,
      externalUrl: ch.attributes.externalUrl ?? null,
      thumbnailUrl,
    };
  });

  // Deduplicate chapters with the same number, preferring readable (non-external) chapters
  const dedupedMap = new Map<string, ChapterSummary>();
  for (const ch of mapped) {
    const key = ch.chapter ? `ch:${ch.chapter}` : `id:${ch.id}`;
    const existing = dedupedMap.get(key);
    if (!existing) {
      dedupedMap.set(key, ch);
      continue;
    }

    const existingReadable = !existing.externalUrl && existing.pages > 0;
    const currentReadable = !ch.externalUrl && ch.pages > 0;

    if (currentReadable && !existingReadable) {
      dedupedMap.set(key, ch);
    } else if (currentReadable === existingReadable && ch.pages > existing.pages) {
      dedupedMap.set(key, ch);
    }
  }

  return {
    data: Array.from(dedupedMap.values()),
    activeLanguage,
    fallbackFrom,
  };
}

export interface HomeShelf {
  id: string;
  title: string;
  viewAllTo: string;
  items: MangaSummary[];
}

const ACTION_GENRE_ID = '391b0423-d847-456f-aff0-8b0cfc03066b';
const ROMANCE_GENRE_ID = '423e2eae-a7a2-4a8b-ac03-a8351462d71d';
const FANTASY_GENRE_ID = 'cdc58593-87dd-415e-bbc0-2ec27bf404cc';
const COMEDY_GENRE_ID = '4d32cc48-9f00-4cca-9b5a-a839f0764984';
const PSYCHOLOGICAL_GENRE_ID = '3b60b75c-a2d7-4860-ab56-05f391bb889c';
const SCIFI_GENRE_ID = '256c8bd9-4904-4360-bf4f-508a76d67183';
const SPORTS_GENRE_ID = '69964a64-2f90-4d33-beeb-f3ed2875eb4c';
const ADVENTURE_GENRE_ID = '87cc87cd-a395-47af-b27a-93258283bbc6';
const HORROR_GENRE_ID = 'cdad7e68-1419-41dd-bdce-27753074a640';
const MYSTERY_GENRE_ID = 'ee968100-4191-4968-93d3-f82d72be7e46';
const HISTORICAL_GENRE_ID = '33771934-028e-4cb3-8744-691e866a923e';
const HAREM_TAG_ID = 'aafb99c1-7f60-43fa-b75f-fc9502ce29c7';
const REVERSE_HAREM_TAG_ID = '65761a2a-415e-47f3-bef2-a9dababba7a6';

const HOME_EXCLUDED_TAGS = [HAREM_TAG_ID, REVERSE_HAREM_TAG_ID];
const HOME_POOLS_CACHE_TTL_MS = 25 * 60 * 1000;

interface ShelfDefinition {
  id: string;
  title: string;
  viewAllTo: string;
  load: () => Promise<MangaSummary[]>;
}

let homePoolsCache: {
  expiresAt: number;
  pools: Map<string, MangaSummary[]>;
} | null = null;

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickUniqueItems(items: MangaSummary[], seen: Set<string>, max = 15): MangaSummary[] {
  const picked: MangaSummary[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    picked.push(item);
    if (picked.length >= max) break;
  }
  return picked;
}

const HOME_POPULAR_DEF: ShelfDefinition = {
  id: 'popular',
  title: 'Popular Now',
  viewAllTo: '/?category=ranking',
  load: async () => {
    const mainstream = await fetchMainstreamRanking(1, 36);
    if (mainstream && mainstream.data.length > 0) return mainstream.data;
    const fallback = await fetchMangaList({
      category: 'popular',
      limit: 45,
      safeOnly: true,
      excludeTags: HOME_EXCLUDED_TAGS,
    });
    return fallback.data;
  },
};

const HOME_HITS_DEF: ShelfDefinition = {
  id: 'hits',
  title: 'Top Rated',
  viewAllTo: '/?category=hits',
  load: async () =>
    (
      await fetchMangaList({
        category: 'hits',
        limit: 45,
        safeOnly: true,
        excludeTags: HOME_EXCLUDED_TAGS,
      })
    ).data,
};

const HOME_ROTATING_DEFS: ShelfDefinition[] = [
  {
    id: 'shonen',
    title: 'Action & Shōnen',
    viewAllTo: `/?discover=1&genre=${ACTION_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: ACTION_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'psychological',
    title: 'Psychological & Thriller',
    viewAllTo: `/?discover=1&genre=${PSYCHOLOGICAL_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: PSYCHOLOGICAL_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'scifi',
    title: 'Sci-Fi',
    viewAllTo: `/?discover=1&genre=${SCIFI_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: SCIFI_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'sports',
    title: 'Sports',
    viewAllTo: `/?discover=1&genre=${SPORTS_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: SPORTS_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'adventure',
    title: 'Adventure',
    viewAllTo: `/?discover=1&genre=${ADVENTURE_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: ADVENTURE_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'horror',
    title: 'Horror',
    viewAllTo: `/?discover=1&genre=${HORROR_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: HORROR_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'mystery',
    title: 'Mystery',
    viewAllTo: `/?discover=1&genre=${MYSTERY_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: MYSTERY_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'historical',
    title: 'Historical',
    viewAllTo: `/?discover=1&genre=${HISTORICAL_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: HISTORICAL_GENRE_ID,
          limit: 50,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'fantasy',
    title: 'Fantasy',
    viewAllTo: `/?discover=1&genre=${FANTASY_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: FANTASY_GENRE_ID,
          limit: 60,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'romance',
    title: 'Romance',
    viewAllTo: `/?discover=1&genre=${ROMANCE_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: ROMANCE_GENRE_ID,
          limit: 60,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'comedy',
    title: 'Comedy',
    viewAllTo: `/?discover=1&genre=${COMEDY_GENRE_ID}`,
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          genre: COMEDY_GENRE_ID,
          limit: 60,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'completed',
    title: 'Completed Series',
    viewAllTo: '/?discover=1&status=completed',
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          status: 'completed',
          limit: 60,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
  {
    id: 'ongoing',
    title: 'Ongoing Hits',
    viewAllTo: '/?discover=1&status=ongoing',
    load: async () =>
      (
        await fetchMangaList({
          category: 'popular',
          status: 'ongoing',
          limit: 60,
          safeOnly: true,
          excludeTags: HOME_EXCLUDED_TAGS,
        })
      ).data,
  },
];

async function getHomePools(): Promise<Map<string, MangaSummary[]>> {
  if (homePoolsCache && homePoolsCache.expiresAt > Date.now()) {
    return homePoolsCache.pools;
  }

  const allDefs = [HOME_POPULAR_DEF, HOME_HITS_DEF, ...HOME_ROTATING_DEFS];
  const pools = new Map<string, MangaSummary[]>();

  // Batch requests in groups of 4 to stay gentle on MangaDex rate limits
  for (let i = 0; i < allDefs.length; i += 4) {
    const batch = allDefs.slice(i, i + 4);
    const results = await Promise.allSettled(
      batch.map(async (def) => ({ id: def.id, items: await def.load() }))
    );
    for (const settled of results) {
      if (settled.status === 'fulfilled' && settled.value.items.length > 0) {
        pools.set(settled.value.id, settled.value.items);
      }
    }
  }

  if (pools.size > 0) {
    homePoolsCache = {
      expiresAt: Date.now() + HOME_POOLS_CACHE_TTL_MS,
      pools,
    };
  }
  return pools;
}

export async function fetchHomeShelves(): Promise<HomeShelf[]> {
  const pools = await getHomePools();
  const seen = new Set<string>();
  const shelves: HomeShelf[] = [];

  const pushShelf = (def: ShelfDefinition, candidateItems: MangaSummary[]) => {
    const items = pickUniqueItems(shuffleArray(candidateItems), seen, 15);
    if (items.length === 0) return false;
    shelves.push({
      id: def.id,
      title: def.title,
      viewAllTo: def.viewAllTo,
      items,
    });
    return true;
  };

  const popPool = pools.get(HOME_POPULAR_DEF.id);
  if (popPool) {
    pushShelf(HOME_POPULAR_DEF, popPool.slice(0, 30));
  }

  const hitsPool = pools.get(HOME_HITS_DEF.id);
  if (hitsPool) {
    pushShelf(HOME_HITS_DEF, hitsPool);
  }

  const rotatedDefs = shuffleArray(HOME_ROTATING_DEFS);
  let addedRotating = 0;
  for (const def of rotatedDefs) {
    if (addedRotating >= 10) break;
    const pool = pools.get(def.id);
    if (!pool || pool.length === 0) continue;
    if (pushShelf(def, pool)) {
      addedRotating += 1;
    }
  }

  return shelves;
}

export async function fetchCoverImage(
  mangaId: string,
  fileName: string,
  size: '256' | '512' = '256'
): Promise<Response> {
  const url = `https://uploads.mangadex.org/covers/${encodeURIComponent(mangaId)}/${encodeURIComponent(fileName)}.${size}.jpg`;
  return fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
    },
  });
}

export interface ChapterPagesResult {
  chapterId: string;
  mangaId: string | null;
  mangaTitle: string | null;
  chapter: string | null;
  title: string | null;
  language: string;
  pageCount: number;
  pages: Array<{
    index: number;
    dataUrl: string;
    dataSaverUrl: string;
  }>;
}

interface AtHomeCacheEntry {
  baseUrl: string;
  hash: string;
  data: string[];
  dataSaver: string[];
  expiresAt: number;
}

const atHomeCache = new Map<string, AtHomeCacheEntry>();

async function getAtHomeEntry(chapterId: string): Promise<AtHomeCacheEntry> {
  const cached = atHomeCache.get(chapterId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const response = await fetch(
    `${MANGADEX_API}/at-home/server/${encodeURIComponent(chapterId)}`,
    {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    }
  );

  if (!response.ok) {
    throw new Error(`MangaDex at-home error: ${response.status} ${response.statusText}`);
  }

  const json = (await response.json()) as {
    baseUrl: string;
    chapter: {
      hash: string;
      data: string[];
      dataSaver: string[];
    };
  };

  const entry: AtHomeCacheEntry = {
    baseUrl: json.baseUrl,
    hash: json.chapter.hash,
    data: json.chapter.data,
    dataSaver: json.chapter.dataSaver,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };

  atHomeCache.set(chapterId, entry);
  return entry;
}

export async function fetchChapterPages(chapterId: string): Promise<ChapterPagesResult> {
  const [atHome, metaRes] = await Promise.all([
    getAtHomeEntry(chapterId),
    fetch(`${MANGADEX_API}/chapter/${encodeURIComponent(chapterId)}?includes[]=manga`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    }),
  ]);

  let mangaId: string | null = null;
  let mangaTitle: string | null = null;
  let chapterNum: string | null = null;
  let chapterTitle: string | null = null;
  let language = 'en';

  if (metaRes.ok) {
    const metaJson = (await metaRes.json()) as {
      data: {
        attributes: {
          chapter: string | null;
          title: string | null;
          translatedLanguage: string;
        };
        relationships: Array<{
          id: string;
          type: string;
          attributes?: {
            title?: Record<string, string>;
          };
        }>;
      };
    };
    chapterNum = metaJson.data.attributes.chapter;
    chapterTitle = metaJson.data.attributes.title || null;
    language = metaJson.data.attributes.translatedLanguage || 'en';
    const mangaRel = metaJson.data.relationships.find((r) => r.type === 'manga');
    if (mangaRel) {
      mangaId = mangaRel.id;
      mangaTitle = pickLocalizedText(mangaRel.attributes?.title) || null;
    }
  }

  const total = Math.max(atHome.dataSaver.length, atHome.data.length);
  const pages = Array.from({ length: total }, (_, index) => ({
    index,
    dataUrl: `/api/chapter/${encodeURIComponent(chapterId)}/page/data/${index}`,
    dataSaverUrl: `/api/chapter/${encodeURIComponent(chapterId)}/page/data-saver/${index}`,
  }));

  return {
    chapterId,
    mangaId,
    mangaTitle,
    chapter: chapterNum,
    title: chapterTitle,
    language,
    pageCount: total,
    pages,
  };
}

export async function fetchChapterPageImage(
  chapterId: string,
  quality: 'data' | 'data-saver',
  index: number
): Promise<Response | null> {
  const entry = await getAtHomeEntry(chapterId);
  const list = quality === 'data' ? entry.data : entry.dataSaver;
  const fileName = list[index];
  if (!fileName) return null;

  const folder = quality === 'data' ? 'data' : 'data-saver';
  const url = `${entry.baseUrl}/${folder}/${entry.hash}/${encodeURIComponent(fileName)}`;

  return fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
    },
  });
}

const RECOMMENDATIONS_CACHE_TTL_MS = 30 * 60 * 1000;
const recommendationsCache = new Map<
  string,
  { expiresAt: number; data: MangaSummary[] }
>();

const ANILIST_REC_QUERY = `
query ($search: String) {
  Media(search: $search, type: MANGA) {
    recommendations(sort: RATING_DESC, perPage: 16) {
      nodes {
        rating
        mediaRecommendation {
          title { romaji english }
          format
        }
      }
    }
  }
}`;

async function fetchAniListRecommendedTitles(title: string): Promise<string[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query: ANILIST_REC_QUERY,
        variables: { search: title },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: {
        Media?: {
          recommendations?: {
            nodes?: Array<{
              rating?: number | null;
              mediaRecommendation?: {
                title?: { romaji?: string | null; english?: string | null } | null;
                format?: string | null;
              } | null;
            }> | null;
          } | null;
        } | null;
      };
    };

    const nodes = json.data?.Media?.recommendations?.nodes ?? [];
    const titles: string[] = [];
    for (const node of nodes) {
      if ((node.rating ?? 0) <= 0) continue;
      const rec = node.mediaRecommendation;
      if (!rec) continue;
      if (rec.format && rec.format !== 'MANGA' && rec.format !== 'ONE_SHOT') {
        continue;
      }
      const bestTitle = rec.title?.english || rec.title?.romaji;
      if (bestTitle) titles.push(bestTitle);
    }
    return titles;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeRecTitle(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function resolveMangaDexByTitle(title: string): Promise<MangaSummary | null> {
  const params = new URLSearchParams();
  params.set('title', title);
  params.set('limit', '8');
  params.append('includes[]', 'cover_art');
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');
  params.set('hasAvailableChapters', 'true');
  params.set('order[followedCount]', 'desc');

  try {
    const res = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: MangaDexManga[] };
    const candidates = json.data ?? [];
    if (candidates.length === 0) return null;

    const targetNorm = normalizeRecTitle(title);
    let bestItem: MangaDexManga | null = null;
    let bestScore = -1;

    for (const item of candidates) {
      const allTitles = [
        ...Object.values(item.attributes.title ?? {}),
        ...(item.attributes.altTitles ?? []).flatMap((alt) => Object.values(alt)),
      ];
      let score = 0;
      for (const t of allTitles) {
        const norm = normalizeRecTitle(t);
        if (!norm) continue;
        if (norm === targetNorm) {
          score = Math.max(score, 100);
        } else if (
          norm.startsWith(`${targetNorm} `) &&
          targetNorm.split(' ').length >= 2
        ) {
          score = Math.max(score, 65);
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (!bestItem || bestScore < 60) return null;
    return mapMangaItem(bestItem);
  } catch {
    return null;
  }
}

interface MangaDexDetailedItem extends Omit<MangaDexManga, 'attributes'> {
  attributes: Omit<MangaDexManga['attributes'], 'tags'> & {
    publicationDemographic?: string | null;
    tags: Array<{
      id: string;
      attributes: {
        name: Record<string, string>;
        group?: string;
      };
    }>;
  };
}

export async function fetchMangaRecommendations(
  mangaId: string,
  limit = 12
): Promise<MangaSummary[]> {
  const cached = recommendationsCache.get(mangaId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data.slice(0, limit);
  }

  const mangaRes = await fetch(
    `${MANGADEX_API}/manga/${encodeURIComponent(mangaId)}`,
    {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    }
  );
  if (!mangaRes.ok) return [];

  const mangaJson = (await mangaRes.json()) as {
    data: MangaDexDetailedItem;
  };
  const sourceAttrs = mangaJson.data.attributes;
  const sourceTitle = mapMangaItem(mangaJson.data).title;
  const sourceTagIds = new Set(sourceAttrs.tags.map((t) => t.id));
  const sourceDemographic = sourceAttrs.publicationDemographic ?? null;
  const sourceLang = sourceAttrs.originalLanguage;
  const isSourceIsekai = sourceAttrs.tags.some(
    (t) => t.attributes.name.en?.toLowerCase() === 'isekai'
  );

  const collected: MangaSummary[] = [];
  const seenIds = new Set<string>([mangaId]);

  // 1. Primary: AniList community recommendations resolved on MangaDex
  if (sourceTitle) {
    const recTitles = await fetchAniListRecommendedTitles(sourceTitle);
    const resolved = await Promise.all(
      recTitles.slice(0, limit).map((t) => resolveMangaDexByTitle(t))
    );
    for (const item of resolved) {
      if (item && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        collected.push(item);
      }
    }
  }

  // 2. Fallback: Strict MangaDex similarity by shared tags + demographic + language
  if (collected.length < limit) {
    const specificTags = sourceAttrs.tags
      .filter((t) => t.attributes.group === 'theme' || t.attributes.group === 'genre')
      .sort((a, b) => {
        // Prefer specific themes (Historical, Psychological, Gore, etc.) before broad genres
        if (a.attributes.group !== b.attributes.group) {
          return a.attributes.group === 'theme' ? -1 : 1;
        }
        return 0;
      })
      .slice(0, 2)
      .map((t) => t.id);

    const params = new URLSearchParams();
    params.set('limit', '35');
    params.append('includes[]', 'cover_art');
    params.append('contentRating[]', 'safe');
    params.append('contentRating[]', 'suggestive');
    params.set('hasAvailableChapters', 'true');
    params.set('order[followedCount]', 'desc');

    if (sourceDemographic) {
      params.append('publicationDemographic[]', sourceDemographic);
    }
    if (specificTags.length > 0) {
      params.set('includedTagsMode', 'AND');
      for (const tagId of specificTags) {
        params.append('includedTags[]', tagId);
      }
    }

    try {
      const listRes = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
      });
      if (listRes.ok) {
        const listJson = (await listRes.json()) as { data: MangaDexDetailedItem[] };
        const scored = listJson.data
          .filter((item) => !seenIds.has(item.id))
          .filter((item) => {
            if (isSourceIsekai) return true;
            return !item.attributes.tags.some(
              (t) => t.attributes.name.en?.toLowerCase() === 'isekai'
            );
          })
          .map((item) => {
            let score = 0;
            for (const tag of item.attributes.tags) {
              if (sourceTagIds.has(tag.id)) {
                score += tag.attributes.group === 'theme' ? 3 : 2;
              }
            }
            if (
              sourceDemographic &&
              item.attributes.publicationDemographic === sourceDemographic
            ) {
              score += 3;
            }
            if (sourceLang && item.attributes.originalLanguage === sourceLang) {
              score += 2;
            }
            return { item, score };
          })
          .sort((a, b) => b.score - a.score);

        for (const entry of scored) {
          if (collected.length >= limit) break;
          seenIds.add(entry.item.id);
          collected.push(mapMangaItem(entry.item));
        }
      }
    } catch {
      // Ignore fallback error
    }
  }

  recommendationsCache.set(mangaId, {
    expiresAt: Date.now() + RECOMMENDATIONS_CACHE_TTL_MS,
    data: collected,
  });

  return collected.slice(0, limit);
}

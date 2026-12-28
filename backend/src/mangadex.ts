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
  params.append('contentRating[]', 'suggestive');
  params.set('hasAvailableChapters', 'true');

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

  return {
    id: item.id,
    title: pickLocalizedText(item.attributes.title) || 'Untitled',
    description: cleanDescription(
      pickLocalizedText(item.attributes.description, preferredLang)
    ),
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

export async function fetchHomeShelves(): Promise<HomeShelf[]> {
  const [popular, topRated, shonen, romance, fantasy, comedy, completed, ongoing] =
    await Promise.all([
      fetchMangaList({ category: 'popular', limit: 25 }),
      fetchMangaList({ category: 'hits', limit: 35 }),
      fetchMangaList({ category: 'popular', genre: ACTION_GENRE_ID, limit: 50 }),
      fetchMangaList({ category: 'popular', genre: ROMANCE_GENRE_ID, limit: 60 }),
      fetchMangaList({ category: 'popular', genre: FANTASY_GENRE_ID, limit: 70 }),
      fetchMangaList({ category: 'popular', genre: COMEDY_GENRE_ID, limit: 90 }),
      fetchMangaList({ category: 'popular', status: 'completed', limit: 90 }),
      fetchMangaList({ category: 'popular', status: 'ongoing', limit: 90 }),
    ]);

  const seen = new Set<string>();

  return [
    {
      id: 'popular',
      title: 'Popular Now',
      viewAllTo: '/?category=ranking',
      items: pickUniqueItems(popular.data, seen, 15),
    },
    {
      id: 'hits',
      title: 'Top Rated',
      viewAllTo: '/?category=hits',
      items: pickUniqueItems(topRated.data, seen, 15),
    },
    {
      id: 'shonen',
      title: 'Action & Shōnen',
      viewAllTo: `/?discover=1&genre=${ACTION_GENRE_ID}`,
      items: pickUniqueItems(shonen.data, seen, 15),
    },
    {
      id: 'romance',
      title: 'Romance',
      viewAllTo: `/?discover=1&genre=${ROMANCE_GENRE_ID}`,
      items: pickUniqueItems(romance.data, seen, 15),
    },
    {
      id: 'fantasy',
      title: 'Fantasy',
      viewAllTo: `/?discover=1&genre=${FANTASY_GENRE_ID}`,
      items: pickUniqueItems(fantasy.data, seen, 15),
    },
    {
      id: 'comedy',
      title: 'Comedy',
      viewAllTo: `/?discover=1&genre=${COMEDY_GENRE_ID}`,
      items: pickUniqueItems(comedy.data, seen, 15),
    },
    {
      id: 'completed',
      title: 'Completed Series',
      viewAllTo: '/?discover=1&status=completed',
      items: pickUniqueItems(completed.data, seen, 15),
    },
    {
      id: 'ongoing',
      title: 'Ongoing Hits',
      viewAllTo: '/?discover=1&status=ongoing',
      items: pickUniqueItems(ongoing.data, seen, 15),
    },
  ];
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

export async function fetchMangaRecommendations(
  mangaId: string,
  limit = 12
): Promise<MangaSummary[]> {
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
    data: {
      attributes: {
        tags: Array<{ id: string; attributes: { group: string } }>;
      };
    };
  };

  const genreTagIds = mangaJson.data.attributes.tags
    .filter((t) => t.attributes.group === 'genre')
    .slice(0, 3)
    .map((t) => t.id);

  const params = new URLSearchParams();
  params.set('limit', String(limit + 4));
  params.append('includes[]', 'cover_art');
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');
  params.set('hasAvailableChapters', 'true');
  params.set('order[followedCount]', 'desc');

  if (genreTagIds.length > 0) {
    params.set('includedTagsMode', 'OR');
    for (const tagId of genreTagIds) {
      params.append('includedTags[]', tagId);
    }
  }

  const listRes = await fetch(`${MANGADEX_API}/manga?${params.toString()}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (!listRes.ok) return [];

  const listJson = (await listRes.json()) as { data: MangaDexManga[] };
  return listJson.data
    .filter((item) => item.id !== mangaId)
    .slice(0, limit)
    .map(mapMangaItem);
}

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

function pickLocalizedText(map: Record<string, string> | undefined): string {
  if (!map) return '';
  return map.en || map['ja-ro'] || map.es || Object.values(map)[0] || '';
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
    description: pickLocalizedText(item.attributes.description),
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

export async function fetchMangaList(options: MangaQueryOptions = {}): Promise<MangaListResult> {
  const safeLimit = Math.min(Math.max(Math.floor(options.limit ?? 30) || 30, 1), 100);
  const safePage = Math.max(Math.floor(options.page ?? 1) || 1, 1);
  const maxOffset = Math.max(0, 10000 - safeLimit);
  const offset = Math.min((safePage - 1) * safeLimit, maxOffset);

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

export async function fetchMangaDetail(mangaId: string): Promise<MangaDetail> {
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

  return {
    id: item.id,
    title: pickLocalizedText(item.attributes.title) || 'Untitled',
    description: pickLocalizedText(item.attributes.description),
    status: item.attributes.status || 'unknown',
    year: item.attributes.year ?? null,
    originalLanguage: item.attributes.originalLanguage || 'ja',
    author: authorRel?.attributes?.name ?? null,
    artist: artistRel?.attributes?.name ?? null,
    coverUrl: buildCoverUrl(item.id, coverRel?.attributes?.fileName, 512),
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
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  params.set('order[chapter]', order);
  params.append('includes[]', 'scanlation_group');
  params.append('contentRating[]', 'safe');
  params.append('contentRating[]', 'suggestive');

  if (lang && lang !== 'all') {
    params.append('translatedLanguage[]', lang);
  }

  const response = await fetch(
    `${MANGADEX_API}/manga/${encodeURIComponent(mangaId)}/feed?${params.toString()}`,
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

  const json = (await response.json()) as { data: MangaDexChapter[] };
  return json.data;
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

export async function fetchHomeShelves(): Promise<HomeShelf[]> {
  const [popular, topRated, shonen, completed, ongoing] = await Promise.all([
    fetchMangaList({ category: 'popular', limit: 15 }),
    fetchMangaList({ category: 'hits', limit: 15 }),
    fetchMangaList({ category: 'popular', genre: ACTION_GENRE_ID, limit: 15 }),
    fetchMangaList({ category: 'popular', status: 'completed', limit: 15 }),
    fetchMangaList({ category: 'popular', status: 'ongoing', limit: 15 }),
  ]);

  return [
    {
      id: 'popular',
      title: 'Popular Now',
      viewAllTo: '/?category=ranking',
      items: popular.data,
    },
    {
      id: 'hits',
      title: 'Top Rated',
      viewAllTo: '/?category=hits',
      items: topRated.data,
    },
    {
      id: 'shonen',
      title: 'Action & Shōnen',
      viewAllTo: `/?discover=1&genre=${ACTION_GENRE_ID}`,
      items: shonen.data,
    },
    {
      id: 'completed',
      title: 'Completed Series',
      viewAllTo: '/?discover=1&status=completed',
      items: completed.data,
    },
    {
      id: 'ongoing',
      title: 'Ongoing Hits',
      viewAllTo: '/?discover=1&status=ongoing',
      items: ongoing.data,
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

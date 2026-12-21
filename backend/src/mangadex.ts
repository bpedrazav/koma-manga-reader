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

export async function fetchMangaChapters(
  mangaId: string,
  lang = 'en',
  order: 'asc' | 'desc' = 'desc',
  limit = 100
): Promise<ChapterSummary[]> {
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

  return json.data.map((ch) => {
    const groupRel = ch.relationships.find((rel) => rel.type === 'scanlation_group');
    return {
      id: ch.id,
      chapter: ch.attributes.chapter,
      volume: ch.attributes.volume,
      title: ch.attributes.title || null,
      language: ch.attributes.translatedLanguage,
      pages: ch.attributes.pages,
      publishedAt: ch.attributes.publishAt,
      scanlationGroup: groupRel?.attributes?.name ?? null,
      externalUrl: ch.attributes.externalUrl ?? null,
    };
  });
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

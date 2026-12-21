import type { MangaListResult, MangaSummary } from './mangadex.js';

const ANILIST_API = 'https://graphql.anilist.co';

interface AniListMedia {
  id: number;
  title: {
    english: string | null;
    romaji: string | null;
    native: string | null;
  };
  description: string | null;
  status: string | null;
  startDate: { year: number | null } | null;
  coverImage: { large: string | null; medium: string | null } | null;
  genres: string[];
}

function mapAniListStatus(status: string | null): string {
  switch (status) {
    case 'RELEASING':
      return 'ongoing';
    case 'FINISHED':
      return 'completed';
    case 'HIATUS':
      return 'hiatus';
    default:
      return 'unknown';
  }
}

export async function fetchAniListMangaFallback(
  query?: string,
  page = 1,
  limit = 30
): Promise<MangaListResult> {
  const safeLimit = Math.min(Math.max(limit, 1), 50);
  const safePage = Math.max(page, 1);

  const graphqlQuery = `
    query ($page: Int, $perPage: Int, $search: String, $sort: [MediaSort]) {
      Page(page: $page, perPage: $perPage) {
        pageInfo {
          total
          currentPage
          lastPage
        }
        media(type: MANGA, search: $search, sort: $sort, isAdult: false) {
          id
          title {
            english
            romaji
            native
          }
          description(asHtml: false)
          status
          startDate {
            year
          }
          coverImage {
            large
            medium
          }
          genres
        }
      }
    }
  `;

  const response = await fetch(ANILIST_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      query: graphqlQuery,
      variables: {
        page: safePage,
        perPage: safeLimit,
        search: query?.trim() || undefined,
        sort: query?.trim() ? ['SEARCH_MATCH'] : ['POPULARITY_DESC'],
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`AniList fallback error: ${response.status}`);
  }

  const json = (await response.json()) as {
    data?: {
      Page?: {
        pageInfo?: { total: number; currentPage: number; lastPage: number };
        media?: AniListMedia[];
      };
    };
  };

  const pageData = json.data?.Page;
  const media = pageData?.media ?? [];
  const pageInfo = pageData?.pageInfo;

  const data: MangaSummary[] = media.map((item) => ({
    id: `anilist:${item.id}`,
    title:
      item.title.english || item.title.romaji || item.title.native || 'Untitled',
    description: item.description || '',
    status: mapAniListStatus(item.status),
    year: item.startDate?.year ?? null,
    coverUrl: item.coverImage?.large || item.coverImage?.medium || null,
    tags: item.genres.slice(0, 3),
  }));

  return {
    data,
    pagination: {
      page: pageInfo?.currentPage ?? safePage,
      limit: safeLimit,
      total: pageInfo?.total ?? data.length,
      totalPages: pageInfo?.lastPage ?? 1,
    },
  };
}

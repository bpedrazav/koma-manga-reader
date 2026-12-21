export type CatalogCategory = 'popular' | 'hits' | 'latest' | 'featured' | 'ranking';
export type MangaStatusFilter = 'ongoing' | 'completed' | 'hiatus';

export interface GenreTag {
  id: string;
  name: string;
}

export interface MangaSummary {
  id: string;
  title: string;
  description: string;
  status: string;
  year: number | null;
  coverUrl: string | null;
  tags: string[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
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

export interface HomeShelf {
  id: string;
  title: string;
  viewAllTo: string;
  items: MangaSummary[];
}

export interface ChapterPageItem {
  index: number;
  dataUrl: string;
  dataSaverUrl: string;
}

export interface ChapterPagesResult {
  chapterId: string;
  mangaId: string | null;
  mangaTitle: string | null;
  chapter: string | null;
  title: string | null;
  language: string;
  pageCount: number;
  pages: ChapterPageItem[];
}

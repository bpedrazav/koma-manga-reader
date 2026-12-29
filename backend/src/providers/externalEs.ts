import type { ChapterPagesResult, ChapterSummary } from '../mangadex.js';

const PROVIDER_URL = (process.env.SPANISH_PROVIDER_URL || '').replace(/\/+$/, '');

export function hasExternalSpanishProvider(): boolean {
  return Boolean(PROVIDER_URL);
}

export async function fetchExternalSpanishChapters(
  title: string,
  order: 'asc' | 'desc',
  defaultThumb: string | null
): Promise<ChapterSummary[]> {
  if (!PROVIDER_URL) return [];

  const params = new URLSearchParams({ title, order });
  const res = await fetch(`${PROVIDER_URL}/chapters?${params.toString()}`, {
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) return [];

  const json = (await res.json()) as {
    data?: Array<{
      id: string;
      chapter: string | null;
      title?: string | null;
      thumbnailUrl?: string | null;
    }>;
  };

  return (json.data ?? []).map((ch) => ({
    id: `es:${encodeURIComponent(ch.id)}`,
    chapter: ch.chapter,
    volume: null,
    title: ch.title ?? (ch.chapter ? `Capítulo ${ch.chapter}` : null),
    language: 'es',
    pages: 0,
    publishedAt: '',
    scanlationGroup: null,
    externalUrl: null,
    thumbnailUrl: ch.thumbnailUrl ?? defaultThumb,
  }));
}

export async function fetchExternalSpanishPages(
  encodedId: string
): Promise<ChapterPagesResult> {
  if (!PROVIDER_URL) {
    throw new Error('SPANISH_PROVIDER_URL is not configured');
  }

  const rawId = decodeURIComponent(encodedId.replace(/^es:/, ''));
  const res = await fetch(
    `${PROVIDER_URL}/pages?id=${encodeURIComponent(rawId)}`,
    { signal: AbortSignal.timeout(25000) }
  );
  if (!res.ok) {
    throw new Error(`External Spanish provider failed: ${res.status}`);
  }

  const json = (await res.json()) as {
    chapter?: string | null;
    title?: string | null;
    pages: string[];
  };

  const pages = (json.pages ?? []).map((url, index) => ({
    index,
    dataUrl: url,
    dataSaverUrl: url,
  }));

  return {
    chapterId: encodedId,
    mangaId: null,
    mangaTitle: null,
    chapter: json.chapter ?? null,
    title: json.title ?? null,
    language: 'es',
    pageCount: pages.length,
    pages,
  };
}

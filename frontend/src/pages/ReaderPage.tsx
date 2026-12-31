import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ScrollText,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useReadingHistory } from "../hooks/useReadingHistory";
import { useUiLang } from "../i18n";
import { apiUrl } from "../lib/api";
import type { ChapterPagesResult, ChapterSummary } from "../types/manga";

interface ReaderImageProps {
  page: { index: number; dataUrl: string; dataSaverUrl: string };
  quality: "data-saver" | "data";
  single?: boolean;
  uiLang: "en" | "es";
}

function appendRetryParam(url: string, nonce: number): string {
  if (nonce <= 0) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_r=${nonce}`;
}

function ReaderImage({ page, quality, single = false, uiLang }: ReaderImageProps) {
  const [attempt, setAttempt] = useState(0);
  const [useFallbackUrl, setUseFallbackUrl] = useState(false);
  const [failed, setFailed] = useState(false);
  const [manualNonce, setManualNonce] = useState(0);

  useEffect(() => {
    setAttempt(0);
    setUseFallbackUrl(false);
    setFailed(false);
    setManualNonce(0);
  }, [page.dataUrl, page.dataSaverUrl, quality]);

  const [retryReady, setRetryReady] = useState(0);
  useEffect(() => {
    if (attempt === 0) {
      setRetryReady(0);
      return;
    }
    const delay = attempt === 1 ? 600 : 1600;
    const timer = setTimeout(() => {
      setRetryReady(attempt);
    }, delay);
    return () => clearTimeout(timer);
  }, [attempt]);

  const baseUrl = useFallbackUrl
    ? apiUrl(page.dataUrl)
    : apiUrl(quality === "data" ? page.dataUrl : page.dataSaverUrl);

  const src = appendRetryParam(baseUrl, retryReady + manualNonce);

  function handleError() {
    if (!useFallbackUrl && quality === "data-saver" && page.dataUrl !== page.dataSaverUrl) {
      setUseFallbackUrl(true);
      return;
    }
    if (attempt < 2) {
      setAttempt((prev) => prev + 1);
      return;
    }
    setFailed(true);
  }

  function handleManualRetry(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    setFailed(false);
    setAttempt(0);
    setRetryReady(0);
    setManualNonce((prev) => prev + 1);
  }

  if (failed) {
    return (
      <div
        className={`reader-img-fallback ${single ? "single" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <p>
          {uiLang === "es"
            ? `Página ${page.index + 1} no pudo cargarse`
            : `Page ${page.index + 1} failed to load`}
        </p>
        <button
          type="button"
          className="reader-retry-btn"
          onClick={handleManualRetry}
        >
          {uiLang === "es" ? "Reintentar" : "Retry"}
        </button>
      </div>
    );
  }

  return (
    <img
      key={`${src}-${useFallbackUrl ? "fb" : "main"}`}
      className={`reader-page-img ${single ? "single" : ""}`}
      src={src}
      alt={`Page ${page.index + 1}`}
      loading={single ? undefined : "lazy"}
      decoding="async"
      onError={handleError}
    />
  );
}

function normalizeLangCode(raw?: string | null): "en" | "es" | "all" | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === "es" || lower === "es-la") return "es";
  if (lower === "en") return "en";
  if (lower === "all") return "all";
  return null;
}

interface ReaderLocationState {
  chapters?: ChapterSummary[];
  mangaId?: string;
  mangaTitle?: string;
  mangaCoverUrl?: string | null;
  mangaStatus?: string;
  chapterNumber?: string | null;
  lang?: string;
}

export function ReaderPage() {
  const { chapterId } = useParams<{ chapterId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { uiLang, t } = useUiLang();
  const { recordRead } = useReadingHistory();
  const state = (location.state as ReaderLocationState | null) ?? null;

  const [data, setData] = useState<ChapterPagesResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [chapterList, setChapterList] = useState<ChapterSummary[]>(
    state?.chapters ?? []
  );
  const [mode, setMode] = useState<"scroll" | "single">("scroll");
  const [quality, setQuality] = useState<"data-saver" | "data">("data-saver");
  const [currentPage, setCurrentPage] = useState(0);
  const [hudVisible, setHudVisible] = useState(true);
  const lastRecordedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!chapterId) return;
    const controller = new AbortController();

    async function loadPages() {
      setLoading(true);
      setError(null);
      setCurrentPage(0);
      window.scrollTo({ top: 0 });

      try {
        const res = await fetch(
          apiUrl(`/api/chapter/${encodeURIComponent(chapterId!)}/pages`),
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Failed to load chapter pages.");
        const json = (await res.json()) as { data: ChapterPagesResult };
        setData(json.data);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError("Could not load chapter pages. Try another chapter or refresh.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadPages();
    return () => controller.abort();
  }, [chapterId]);

  const effectiveMangaId = data?.mangaId ?? state?.mangaId ?? null;
  const effectiveLang = chapterId?.startsWith("es:")
    ? "es"
    : chapterId?.startsWith("wc:") || chapterId?.startsWith("mp:")
      ? "en"
      : normalizeLangCode(data?.language) ?? normalizeLangCode(state?.lang) ?? "en";

  useEffect(() => {
    if (chapterList.length > 0 || !effectiveMangaId) return;
    const controller = new AbortController();

    fetch(
      apiUrl(
        `/api/manga/${encodeURIComponent(effectiveMangaId)}/chapters?lang=${encodeURIComponent(effectiveLang)}&order=asc`
      ),
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: ChapterSummary[] } | null) => {
        if (json?.data) setChapterList(json.data);
      })
      .catch(() => {
        // Non-critical chapter list fallback
      });

    return () => controller.abort();
  }, [chapterList.length, effectiveMangaId, effectiveLang]);

  useEffect(() => {
    if (mode !== "single" || !data) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowRight") {
        setCurrentPage((p) => Math.min(data!.pages.length - 1, p + 1));
      } else if (e.key === "ArrowLeft") {
        setCurrentPage((p) => Math.max(0, p - 1));
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, data]);

  const readableChapters = [...chapterList]
    .filter((ch) => !ch.externalUrl)
    .sort((a, b) => Number(a.chapter ?? 0) - Number(b.chapter ?? 0));

  const normalizeChapterId = (raw: string) => {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  };

  const normalizedCurrentId = chapterId ? normalizeChapterId(chapterId) : "";
  const currentIdx = readableChapters.findIndex(
    (ch) => ch.id === chapterId || normalizeChapterId(ch.id) === normalizedCurrentId
  );
  const currentChapterObj = currentIdx >= 0 ? readableChapters[currentIdx] : null;
  const prevChapter = currentIdx > 0 ? readableChapters[currentIdx - 1] : null;
  const nextChapter =
    currentIdx >= 0 && currentIdx < readableChapters.length - 1
      ? readableChapters[currentIdx + 1]
      : null;

  const mangaId = effectiveMangaId ?? undefined;
  const mangaTitle = state?.mangaTitle ?? data?.mangaTitle ?? "Manga";
  const effectiveChapterNum =
    currentChapterObj?.chapter ?? state?.chapterNumber ?? data?.chapter ?? null;
  const effectiveChapterTitle =
    data?.title ?? currentChapterObj?.title ?? null;
  const chapterLabel = effectiveChapterNum
    ? `${t("chapterShort")} ${effectiveChapterNum}`
    : t("chapterWord");

  const isSeriesFinished = state?.mangaStatus?.toLowerCase() === "completed";
  const reachedEnd =
    readableChapters.length > 0 &&
    currentIdx === readableChapters.length - 1 &&
    (isSeriesFinished || readableChapters.length === 1);

  useEffect(() => {
    if (loading || error || !data || !effectiveMangaId || !chapterId) return;
    const recordKey = `${effectiveMangaId}::${chapterId}::${readableChapters.length}::${reachedEnd ? 1 : 0}`;
    if (lastRecordedKeyRef.current === recordKey) return;
    lastRecordedKeyRef.current = recordKey;

    recordRead({
      mangaId: effectiveMangaId,
      title: mangaTitle,
      coverUrl: state?.mangaCoverUrl ?? null,
      mangaStatus: state?.mangaStatus,
      chapterId,
      chapterNumber: effectiveChapterNum,
      chapterTitle: effectiveChapterTitle,
      lang: effectiveLang,
      totalChapters: readableChapters.length,
      reachedEnd,
    });
  }, [
    loading,
    error,
    data,
    effectiveMangaId,
    chapterId,
    mangaTitle,
    state?.mangaCoverUrl,
    state?.mangaStatus,
    effectiveChapterNum,
    effectiveChapterTitle,
    effectiveLang,
    readableChapters.length,
    reachedEnd,
    recordRead,
  ]);

  function goToChapter(target: ChapterSummary) {
    navigate(`/read/${encodeURIComponent(target.id)}`, {
      state: {
        chapters: chapterList,
        mangaId,
        mangaTitle,
        mangaCoverUrl: state?.mangaCoverUrl ?? null,
        mangaStatus: state?.mangaStatus,
        chapterNumber: target.chapter,
        lang: effectiveLang,
      },
    });
  }

  return (
    <div className="reader-page">
      <header className={`reader-hud top ${hudVisible ? "visible" : "hidden"}`}>
        <div className="reader-hud-inner">
          <div className="reader-title-group">
            {mangaId ? (
              <Link to={`/manga/${mangaId}`} className="reader-back-btn">
                <ArrowLeft size={16} />
                <span>{t("back")}</span>
              </Link>
            ) : (
              <button
                type="button"
                className="reader-back-btn"
                onClick={() => navigate(-1)}
              >
                <ArrowLeft size={16} />
                <span>{t("back")}</span>
              </button>
            )}

            <div className="reader-titles">
              <span className="reader-manga-name">{mangaTitle}</span>
              <span className="reader-chapter-name">
                {chapterLabel}
                {effectiveChapterTitle ? ` · ${effectiveChapterTitle}` : ""}
              </span>
            </div>
          </div>

          <div className="reader-controls">
            <button
              type="button"
              className="reader-chip"
              onClick={() =>
                setQuality((q) => (q === "data-saver" ? "data" : "data-saver"))
              }
              title="Toggle image quality"
            >
              {quality === "data-saver" ? t("dataSaver") : t("original")}
            </button>

            <button
              type="button"
              className="reader-chip"
              onClick={() =>
                setMode((m) => (m === "scroll" ? "single" : "scroll"))
              }
              title="Switch reading mode"
            >
              {mode === "scroll" ? <ScrollText size={14} /> : <Columns2 size={14} />}
              <span>{mode === "scroll" ? t("scrollMode") : t("pageMode")}</span>
            </button>
          </div>
        </div>
      </header>

      <main
        className="reader-stage"
        onClick={() => setHudVisible((prev) => !prev)}
      >
        {loading && <p className="reader-feedback">{t("loadingPages")}</p>}
        {error && <p className="reader-feedback error">{error}</p>}

        {!loading && !error && data && data.pages.length === 0 && (
          <p className="reader-feedback">{t("noPagesAvailable")}</p>
        )}

        {!loading && !error && data && data.pages.length > 0 && mode === "scroll" && (
          <div className="reader-scroll-list">
            {data.pages.map((page) => (
              <ReaderImage
                key={page.index}
                page={page}
                quality={quality}
                uiLang={uiLang}
              />
            ))}
          </div>
        )}

        {!loading && !error && data && data.pages.length > 0 && mode === "single" && (
          <div className="reader-single-view">
            <ReaderImage
              page={data.pages[currentPage]}
              quality={quality}
              single
              uiLang={uiLang}
            />

            {currentPage + 1 < data.pages.length && (
              <link
                rel="prefetch"
                href={apiUrl(
                  quality === "data"
                    ? data.pages[currentPage + 1].dataUrl
                    : data.pages[currentPage + 1].dataSaverUrl
                )}
              />
            )}

            <button
              type="button"
              className="tap-zone left"
              aria-label="Previous page"
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPage((p) => Math.max(0, p - 1));
              }}
            />
            <button
              type="button"
              className="tap-zone right"
              aria-label="Next page"
              onClick={(e) => {
                e.stopPropagation();
                setCurrentPage((p) => Math.min(data.pages.length - 1, p + 1));
              }}
            />
          </div>
        )}
      </main>

      <footer className={`reader-hud bottom ${hudVisible ? "visible" : "hidden"}`}>
        <div className="reader-hud-inner bottom-inner">
          <button
            type="button"
            className="reader-nav-btn"
            disabled={!prevChapter}
            onClick={() => prevChapter && goToChapter(prevChapter)}
          >
            <ChevronLeft size={16} />
            <span>{t("prevChapter")}</span>
          </button>

          {data && data.pages.length > 0 && mode === "single" ? (
            <div className="reader-slider-wrap">
              <span className="reader-page-counter">
                {currentPage + 1} / {data.pages.length}
              </span>
              <input
                type="range"
                min={0}
                max={data.pages.length - 1}
                value={currentPage}
                onChange={(e) => setCurrentPage(Number(e.target.value))}
                className="reader-slider"
                aria-label="Page slider"
              />
            </div>
          ) : (
            <span className="reader-page-counter">
              {data ? `${data.pageCount} ${t("pagesWord")}` : ""}
            </span>
          )}

          <button
            type="button"
            className="reader-nav-btn"
            disabled={!nextChapter}
            onClick={() => nextChapter && goToChapter(nextChapter)}
          >
            <span>{t("nextChapter")}</span>
            <ChevronRight size={16} />
          </button>
        </div>
      </footer>
    </div>
  );
}
